import { CHUNK_BYTES } from '../shared/protocol';

export class DownloadError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DownloadError';
    this.code = code;
  }
}

export interface ReadChunk {
  offset: number;
  nextOffset: number;
  total: number;
  done: boolean;
  bytes: Uint8Array<ArrayBuffer>;
}

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

const wait: Wait = (ms, signal) => new Promise((resolve, reject) => {
  signal.throwIfAborted();
  const abort = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
  signal.addEventListener('abort', abort, { once: true });
});

export async function boundedBody(response: Response, maximum: number): Promise<Uint8Array<ArrayBuffer>> {
  const length = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(length) && length > maximum) {
    await response.body?.cancel();
    throw new DownloadError('TOO_LARGE', 'Response exceeds the chunk budget');
  }
  if (!response.body) throw new DownloadError('EMPTY_BODY', 'Missing response body');
  const reader = response.body.getReader();
  const buffer = new Uint8Array(maximum);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return buffer.slice(0, used);
      if (used + value.byteLength > maximum) {
        await reader.cancel();
        throw new DownloadError('TOO_LARGE', 'Response exceeded the chunk budget while streaming');
      }
      buffer.set(value, used);
      used += value.byteLength;
    }
  } finally { reader.releaseLock(); }
}

/** One pending chunk; offsets advance only after the writer acknowledges a commit. */
export class RangeReader {
  private offset = 0;
  private total: number | undefined;
  private validator: string | null | undefined;
  private pendingOffset: number | undefined;
  private reading = false;
  private readonly controller = new AbortController();
  private readonly url: string;
  private readonly kind: 'video' | 'image' | 'audio';
  private readonly fetcher: Fetcher;
  private readonly sleep: Wait;
  private readonly chunkBytes: number;
  private mime = '';
  get mimeType(): string { return this.mime; }
  get sourceValidator(): string | null | undefined { return this.validator; }
  readonly metrics = { requests: 0, retries: 0, peakChunkBytes: 0 };

  constructor(
    url: string,
    kind: 'video' | 'image' | 'audio',
    fetcher: Fetcher = (input, init) => fetch(input, init),
    sleep: Wait = wait,
    chunkBytes = CHUNK_BYTES,
    startOffset = 0,
  ) {
    this.url = url; this.kind = kind; this.fetcher = fetcher; this.sleep = sleep; this.chunkBytes = chunkBytes;
    if (!Number.isSafeInteger(startOffset) || startOffset < 0) throw new Error('Invalid initial range offset');
    this.offset = startOffset;
  }

  cancel() { this.controller.abort(new DownloadError('CANCELLED', 'Download cancelled')); }

  ack(offset: number) {
    if (this.pendingOffset === undefined || offset !== this.pendingOffset) throw new DownloadError('BAD_ACK', 'Unexpected committed offset');
    this.offset = offset;
    this.pendingOffset = undefined;
  }

  async read(): Promise<ReadChunk> {
    if (this.pendingOffset !== undefined || this.reading) throw new DownloadError('BACKPRESSURE', 'Commit the previous chunk first');
    this.controller.signal.throwIfAborted();
    if (this.total !== undefined && this.offset === this.total) throw new DownloadError('FINISHED', 'All bytes have been committed');
    this.reading = true;
    try {
      for (let attempt = 0; ; attempt++) {
        try { return await this.requestChunk(); }
        catch (error) {
          this.controller.signal.throwIfAborted();
          const retryable = error instanceof TypeError || error instanceof DownloadError && error.code === 'RETRYABLE';
          if (!retryable || attempt >= 3) throw error;
          this.metrics.retries++;
          const delay = error instanceof RetryableError ? error.delayMs : 500 * 2 ** attempt;
          await this.sleep(Math.min(30_000, Math.max(delay, 500 * 2 ** attempt)), this.controller.signal);
        }
      }
    } finally { this.reading = false; }
  }

  private async requestChunk(): Promise<ReadChunk> {
    this.metrics.requests++;
    const response = await this.fetcher(this.url, {
      headers: { Range: `bytes=${this.offset}-${this.offset + this.chunkBytes - 1}` },
      credentials: 'same-origin', redirect: 'error', signal: this.controller.signal,
    });
    if ([408, 429, 500, 502, 503, 504].includes(response.status)) {
      const retryAfter = response.headers.get('Retry-After');
      const seconds = Number(retryAfter);
      const delay = retryAfter === null ? 0 : Number.isFinite(seconds) ? seconds * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now());
      await response.body?.cancel();
      if (delay > 30_000) throw new DownloadError('RETRY_LATER', 'Server requested a longer cooldown; try again later');
      throw new RetryableError(Number.isFinite(delay) ? delay : 0);
    }
    const fail = async (code: string, message: string): Promise<never> => {
      await response.body?.cancel();
      throw new DownloadError(code, message);
    };
    if (![200, 206].includes(response.status)) return fail('HTTP_ERROR', `HTTP ${response.status}`);
    const mime = (response.headers.get('Content-Type') || '').split(';')[0] || '';
    if (/^(text\/|application\/json)/i.test(mime) || this.kind === 'video' && mime.startsWith('image/')) {
      return fail('WRONG_MEDIA', 'Received an error page or preview instead of the selected file');
    }
    const validator = response.headers.get('ETag') || response.headers.get('Last-Modified');
    if (this.validator !== undefined && validator !== this.validator) return fail('SOURCE_CHANGED', 'Media validator changed');
    let end: number;
    let total: number;
    if (response.status === 206) {
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('Content-Range') || '');
      if (!match) return fail('BAD_RANGE', 'Missing or invalid Content-Range');
      const start = Number(match[1]);
      end = Number(match[2]);
      total = Number(match[3]);
      if (![start, end, total].every(Number.isSafeInteger) || start !== this.offset || end < start || end >= total || end - start + 1 > this.chunkBytes) {
        return fail('BAD_RANGE', 'Range does not match the requested position');
      }
    } else {
      const raw = response.headers.get('Content-Length');
      total = raw === null ? NaN : Number(raw);
      if (this.offset !== 0 || !Number.isSafeInteger(total) || total < 1 || total > this.chunkBytes) {
        return fail('RANGE_UNSUPPORTED', 'Full-body fallback is limited to one bounded chunk');
      }
      end = total - 1;
    }
    if (this.total !== undefined && total !== this.total) return fail('SOURCE_CHANGED', 'Media length changed');
    const bytes = await boundedBody(response, end - this.offset + 1);
    this.controller.signal.throwIfAborted();
    if (bytes.length !== end - this.offset + 1) throw new DownloadError('TRUNCATED', 'Chunk body is shorter than its range');
    this.total = total;
    this.validator = validator;
    this.mime = mime;
    this.pendingOffset = end + 1;
    this.metrics.peakChunkBytes = Math.max(this.metrics.peakChunkBytes, bytes.length);
    return { offset: this.offset, nextOffset: end + 1, total, done: end + 1 === total, bytes };
  }
}

class RetryableError extends DownloadError {
  readonly delayMs: number;
  constructor(delayMs: number) { super('RETRYABLE', 'Temporary response failure'); this.delayMs = delayMs; }
}
