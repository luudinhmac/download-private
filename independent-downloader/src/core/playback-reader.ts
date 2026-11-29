import { CHUNK_BYTES } from '../shared/protocol';
import type { PlaybackInfo } from '../shared/playback';
import { CLIENT_BLOB_LIMIT } from './blob-reader';
import { RangeReader, type ReadChunk } from './range-reader';

/** Random access for native video seeks; never shares the download reader. */
export class PlaybackReader {
  private readonly source: string | Blob;
  private readonly assertCurrent: () => void;
  private readonly authorize: () => Promise<void>;
  private readonly active = new Map<string, RangeReader>();
  private closed = false;
  private first: ReadChunk | undefined;
  private validator: string | null | undefined;
  private info: PlaybackInfo | undefined;

  constructor(source: string | Blob, assertCurrent: () => void, authorize: () => Promise<void> = async () => {}) { this.source = source; this.assertCurrent = assertCurrent; this.authorize = authorize; }
  private fetch = async (input: string, init: RequestInit): Promise<Response> => { await this.authorize(); this.check(); return fetch(input, init); };

  async initialize(): Promise<PlaybackInfo> {
    this.check();
    if (this.source instanceof Blob) {
      if (!this.source.size || this.source.size > CLIENT_BLOB_LIMIT || !this.source.type.startsWith('video/')) throw new Error('Nguồn dự phòng không phải video hợp lệ trong giới hạn 16 MiB.');
      this.info = { total: this.source.size, mime: this.source.type.split(';')[0] || '', sourceMode: 'client-blob' };
    } else {
      const reader = new RangeReader(this.source, 'video', this.fetch);
      this.active.set('probe', reader);
      try {
        this.first = await reader.read(); this.check();
        this.validator = reader.sourceValidator;
        const mime = reader.mimeType === 'application/octet-stream' || !reader.mimeType ? 'video/mp4' : reader.mimeType;
        if (!mime.startsWith('video/')) throw new Error('Nguồn trả về không phải video.');
        this.info = { total: this.first.total, mime, sourceMode: 'range' };
      } finally { this.active.delete('probe'); }
    }
    this.check(); return this.info;
  }

  abort(id: string) { this.active.get(id)?.cancel(); }
  close() { this.closed = true; for (const reader of this.active.values()) reader.cancel(); this.first = undefined; }

  async read(id: string, offset: number, length: number): Promise<ReadChunk> {
    this.check();
    const info = this.info;
    if (!info || !Number.isSafeInteger(offset) || offset < 0 || offset >= info.total || !Number.isSafeInteger(length) || length < 1 || length > CHUNK_BYTES) throw new Error('Invalid playback range');
    const end = Math.min(info.total, offset + length);
    let bytes: Uint8Array<ArrayBuffer>;
    if (this.first && offset >= this.first.offset && end <= this.first.nextOffset) {
      bytes = this.first.bytes.slice(offset, end);
    } else if (this.source instanceof Blob) {
      bytes = new Uint8Array(await this.source.slice(offset, end).arrayBuffer());
    } else {
      if (this.active.size >= 2 || this.active.has(id)) throw new Error('Too many playback reads');
      const reader = new RangeReader(this.source, 'video', this.fetch, undefined, length, offset);
      this.active.set(id, reader);
      try {
        const chunk = await reader.read(); this.check();
        if (chunk.total !== info.total || reader.sourceValidator !== this.validator) throw new Error('Video source changed; scan again');
        bytes = chunk.bytes;
      } finally { this.active.delete(id); }
    }
    this.check();
    return { offset, bytes, total: info.total, nextOffset: offset + bytes.length, done: offset + bytes.length === info.total };
  }

  private check() { if (this.closed) throw new Error('Video review closed'); this.assertCurrent(); }
}
