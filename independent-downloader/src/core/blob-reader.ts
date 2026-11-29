import { CHUNK_BYTES } from '../shared/protocol';
import { DownloadError, type ReadChunk } from './range-reader';

// This fallback bounds the complete Blob prepared by Telegram, not just our chunks.
export const CLIENT_BLOB_LIMIT = 16 * 1024 * 1024;

export class BlobReader {
  private readonly blob: Blob;
  private offset = 0;
  private pendingOffset: number | undefined;
  private reading = false;
  private cancelled = false;
  readonly metrics = { requests: 0, retries: 0, peakChunkBytes: 0 };

  constructor(blob: Blob) {
    if (!blob.size || blob.size > CLIENT_BLOB_LIMIT) throw new DownloadError('TOO_LARGE', 'Client Blob fallback exceeds its size budget');
    this.blob = blob;
  }

  cancel() { this.cancelled = true; }

  ack(offset: number) {
    if (this.cancelled) throw new DownloadError('CANCELLED', 'Download cancelled');
    if (this.pendingOffset === undefined || offset !== this.pendingOffset) throw new DownloadError('BAD_ACK', 'Unexpected committed offset');
    this.offset = offset;
    this.pendingOffset = undefined;
  }

  async read(): Promise<ReadChunk> {
    if (this.cancelled) throw new DownloadError('CANCELLED', 'Download cancelled');
    if (this.reading || this.pendingOffset !== undefined) throw new DownloadError('BACKPRESSURE', 'Commit the previous chunk first');
    if (this.offset === this.blob.size) throw new DownloadError('FINISHED', 'All bytes have been committed');
    this.reading = true;
    try {
      const nextOffset = Math.min(this.offset + CHUNK_BYTES, this.blob.size);
      const bytes = new Uint8Array(await this.blob.slice(this.offset, nextOffset).arrayBuffer());
      if (this.cancelled) throw new DownloadError('CANCELLED', 'Download cancelled');
      if (bytes.length !== nextOffset - this.offset) throw new DownloadError('TRUNCATED', 'Incomplete Blob chunk');
      this.pendingOffset = nextOffset;
      this.metrics.peakChunkBytes = Math.max(this.metrics.peakChunkBytes, bytes.length);
      return { offset: this.offset, nextOffset, total: this.blob.size, done: nextOffset === this.blob.size, bytes };
    } finally { this.reading = false; }
  }
}
