import { browser, type Browser } from 'wxt/browser';
import { CHUNK_BYTES, isRecord } from '../shared/protocol';
import { PLAYBACK_PATH, PLAYBACK_PORT, byteRange, playbackBytes, validPlaybackInfo, type PlaybackInfo } from '../shared/playback';

interface Pending { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }
interface PreviewFetchEvent extends Event { request: Request; respondWith(response: Response | Promise<Response>): void }

/** Private, temporary HTTP facade for the native player. Downloads bypass it. */
class RelaySession {
  readonly token: string;
  readonly info: PlaybackInfo;
  private readonly port: Browser.runtime.Port;
  private readonly pending = new Map<string, Pending>();
  private readonly streams = new Map<string, () => void>();
  private closed = false;

  constructor(token: string, info: PlaybackInfo, port: Browser.runtime.Port) {
    this.token = token; this.info = info; this.port = port;
  }
  reply(message: unknown) {
    if (!isRecord(message) || typeof message.id !== 'string') return;
    const pending = this.pending.get(message.id); if (!pending) return;
    clearTimeout(pending.timer); this.pending.delete(message.id);
    if (message.ok === true) pending.resolve(message.value);
    else pending.reject(new Error(typeof message.error === 'string' ? message.error : 'Video read failed'));
  }
  close() {
    this.closed = true;
    for (const stop of this.streams.values()) stop();
    for (const id of this.pending.keys()) this.abort(id);
  }
  private abort(id: string) {
    const pending = this.pending.get(id); if (!pending) return;
    clearTimeout(pending.timer); this.pending.delete(id); pending.reject(new Error('Video request closed'));
    try { this.port.postMessage({ action: 'abort', token: this.token, id }); } catch { /* Port is already closed. */ }
  }
  private read(id: string, offset: number, length: number): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error('Video review closed'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.abort(id), 20_000);
      this.pending.set(id, { resolve, reject, timer });
      try { this.port.postMessage({ action: 'read', token: this.token, id, offset, length }); }
      catch { this.abort(id); }
    });
  }
  response(request: Request): Response {
    if (this.closed) return new Response(null, { status: 410 });
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const range = byteRange(request.headers.get('Range'), this.info.total);
    if (!range) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${this.info.total}` } });
    const headers = {
      'Content-Type': this.info.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
      'Content-Length': String(range.end - range.start + 1),
      ...(range.status === 206 ? { 'Content-Range': `bytes ${range.start}-${range.end}/${this.info.total}` } : {}),
    };
    if (request.method === 'HEAD') return new Response(null, { status: range.status, headers });
    if (this.streams.size >= 2) return new Response(null, { status: 503 });
    const session = this;
    const streamId = crypto.randomUUID();
    let offset = range.start;
    let pendingId = '';
    let stopped = false;
    let controller: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>;
    const finish = () => {
      if (stopped) return;
      stopped = true; session.streams.delete(streamId);
      request.signal.removeEventListener('abort', abort);
      if (pendingId) session.abort(pendingId);
    };
    const abort = () => { if (!stopped) { finish(); controller.error(new Error('Video request closed')); } };
    const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(value) { controller = value; },
      async pull(value) {
        if (stopped) return;
        pendingId = crypto.randomUUID();
        try {
          const length = Math.min(CHUNK_BYTES, range.end - offset + 1);
          const raw = await session.read(pendingId, offset, length);
          pendingId = '';
          if (stopped) return;
          const bytes = playbackBytes(raw, offset, length, session.info.total);
          offset += bytes.length; value.enqueue(bytes);
          if (offset > range.end) { finish(); value.close(); }
        } catch (error) {
          if (stopped) return;
          finish(); value.error(error);
          try { session.port.postMessage({ action: 'error', token: session.token, error: error instanceof Error ? error.message : 'Video read failed' }); } catch { /* Disconnected. */ }
        }
      },
      cancel() { finish(); },
    }, { highWaterMark: 0 });
    this.streams.set(streamId, abort);
    request.signal.addEventListener('abort', abort, { once: true });
    if (request.signal.aborted) abort();
    return new Response(body, { status: range.status, headers });
  }
}

export function installPlaybackRelay() {
  const sessions = new Map<string, RelaySession>();
  browser.runtime.onConnect.addListener(port => {
    if (port.name !== PLAYBACK_PORT) return;
    if (port.sender?.id !== browser.runtime.id || !port.sender.url || new URL(port.sender.url).pathname !== '/manager.html'
      || !port.sender.url.startsWith(browser.runtime.getURL('/'))) { port.disconnect(); return; }
    let session: RelaySession | undefined;
    port.onMessage.addListener(message => {
      if (isRecord(message) && message.action === 'register' && !session && typeof message.token === 'string'
        && /^[0-9a-f-]{36}$/.test(message.token) && !sessions.has(message.token) && validPlaybackInfo(message.info)) {
        session = new RelaySession(message.token, message.info, port); sessions.set(message.token, session);
        port.postMessage({ action: 'ready', token: message.token });
      } else session?.reply(message);
    });
    port.onDisconnect.addListener(() => { if (session) { session.close(); sessions.delete(session.token); } });
  });
  self.addEventListener('fetch', ((event: PreviewFetchEvent) => {
    const url = new URL(event.request.url);
    if (!url.href.startsWith(new URL(PLAYBACK_PATH, browser.runtime.getURL('/')).href)) return;
    const token = url.pathname.slice(PLAYBACK_PATH.length);
    event.respondWith(sessions.get(token)?.response(event.request) || new Response(null, { status: 410 }));
  }) as EventListener);
}
