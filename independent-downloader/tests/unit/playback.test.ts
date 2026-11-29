import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlaybackReader } from '../../src/core/playback-reader';
import { CHUNK_BYTES, encodeBytes, validRequest } from '../../src/shared/protocol';
import { byteRange, playbackBytes, validPlaybackInfo } from '../../src/shared/playback';

afterEach(() => vi.unstubAllGlobals());

describe('native video byte ranges', () => {
  it('supports full, bounded, open-ended and suffix requests', () => {
    expect(byteRange(null, 1000)).toEqual({ start: 0, end: 999, status: 200 });
    expect(byteRange('bytes=123-456', 1000)).toEqual({ start: 123, end: 456, status: 206 });
    expect(byteRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999, status: 206 });
    expect(byteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999, status: 206 });
    expect(byteRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999, status: 206 });
  });
  it.each(['bytes=1000-', 'bytes=99-1', 'bytes=-0', 'bytes=-', 'bytes=0-1,4-9', 'bytes=0-9007199254740999', 'bytes=-9007199254740999'])('rejects invalid or unbounded numeric input: %s', header => {
    expect(byteRange(header, 1000)).toBeNull();
  });
  it('validates MIME and total before creating a player resource', () => {
    expect(validPlaybackInfo({ total: 123, mime: 'video/mp4', sourceMode: 'range' })).toBe(true);
    for (const patch of [{ total: 0 }, { total: Infinity }, { mime: 'image/jpeg' }, { mime: 'video/mp4\r\nX: value' }, { sourceMode: 'url' }]) {
      expect(validPlaybackInfo({ total: 123, mime: 'video/mp4', sourceMode: 'range', ...patch })).toBe(false);
    }
  });
  it('checks bytes against the requested position and bounded length', () => {
    const envelope = { offset: 10, total: 100, nextOffset: 13, base64: encodeBytes(new Uint8Array([1, 2, 3])) };
    expect(playbackBytes(envelope, 10, 3, 100)).toEqual(new Uint8Array([1, 2, 3]));
    expect(() => playbackBytes(envelope, 11, 3, 100)).toThrow();
    expect(() => playbackBytes(envelope, 10, 2, 100)).toThrow();
    expect(() => playbackBytes(envelope, 10, 3, 99)).toThrow();
  });
  it('allows only scoped playback commands and bounded reads', () => {
    expect(validRequest({ id: 1, command: { action: 'playback-open', mediaId: 'media', playbackId: 'session' } })).toBe(true);
    const command = { action: 'playback-read', playbackId: 'session', requestId: 'request', offset: 0, length: CHUNK_BYTES };
    expect(validRequest({ id: 1, command })).toBe(true);
    expect(validRequest({ id: 1, command: { ...command, length: CHUNK_BYTES + 1 } })).toBe(false);
    expect(validRequest({ id: 1, command: { ...command, offset: -1 } })).toBe(false);
    expect(validRequest({ id: 1, command: { ...command, url: 'https://example.invalid/' } })).toBe(false);
  });
});

describe('independent playback reader', () => {
  it('slices a small complete video Blob and checks context before and after reads', async () => {
    let current = true;
    const reader = new PlaybackReader(new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'video/mp4' }), () => { if (!current) throw new Error('context changed'); });
    expect(await reader.initialize()).toEqual({ total: 5, mime: 'video/mp4', sourceMode: 'client-blob' });
    expect((await reader.read('one', 2, 2)).bytes).toEqual(new Uint8Array([3, 4]));
    current = false;
    await expect(reader.read('two', 0, 2)).rejects.toThrow('context changed');
  });
  it('rejects image previews and oversized client Blobs', async () => {
    const image = new PlaybackReader(new Blob(['jpeg'], { type: 'image/jpeg' }), () => {});
    await expect(image.initialize()).rejects.toThrow();
    const large = new PlaybackReader(new Blob([new Uint8Array(16 * 1024 * 1024 + 1)], { type: 'video/mp4' }), () => {});
    await expect(large.initialize()).rejects.toThrow('16 MiB');
  });
  it('probes once, caches the first chunk and reads a later offset without changing the download cursor', async () => {
    const starts: number[] = []; const total = CHUNK_BYTES * 3;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init.headers).get('Range') || '');
      if (!range) throw new Error('Missing range');
      const start = Number(range[1]); const end = Math.min(total - 1, Number(range[2])); starts.push(start);
      return new Response(new Uint8Array(end - start + 1).fill(start === 0 ? 1 : 2), { status: 206, headers: {
        'Content-Type': 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${total}`, ETag: '"same"',
      } });
    }));
    const reader = new PlaybackReader('https://web.telegram.org/k/stream/synthetic', () => {});
    expect((await reader.initialize()).total).toBe(total);
    expect((await reader.read('cached', 10, 4)).bytes).toEqual(new Uint8Array([1, 1, 1, 1]));
    const seek = await reader.read('seek', CHUNK_BYTES * 2, 100);
    expect(seek.offset).toBe(CHUNK_BYTES * 2); expect(seek.bytes.length).toBe(100);
    expect(starts).toEqual([0, CHUNK_BYTES * 2]);
    reader.close(); await expect(reader.read('closed', 0, 1)).rejects.toThrow('closed');
  });
  it('rejects validator changes between native seek requests', async () => {
    let calls = 0; const total = CHUNK_BYTES * 2;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init.headers).get('Range') || '');
      if (!range) throw new Error('Missing range');
      const start = Number(range[1]); const end = Math.min(total - 1, Number(range[2]));
      return new Response(new Uint8Array(end - start + 1), { status: 206, headers: {
        'Content-Type': 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${total}`, ETag: `"version-${calls++}"`,
      } });
    }));
    const reader = new PlaybackReader('https://web.telegram.org/k/stream/synthetic', () => {});
    await reader.initialize(); await expect(reader.read('seek', CHUNK_BYTES, 10)).rejects.toThrow('source changed');
  });
});
