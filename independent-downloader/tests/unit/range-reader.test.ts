import { describe, expect, it, vi } from 'vitest';
import { boundedBody, RangeReader } from '../../src/core/range-reader';
import { decodeBytes, encodeBytes, safeFilename, validRequest } from '../../src/shared/protocol';
import { validateChunk } from '../../src/manager/transfer';

const input = Uint8Array.from({ length: 29 }, (_, i) => i * 7 % 256);
const noWait = async (_ms: number, _signal: AbortSignal) => {};

function ranged(start: number, end: number, data = input, overrides: Record<string, string> = {}): Response {
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: { 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Type': 'video/mp4', ETag: '"fixture-1"', ...overrides },
  });
}

function fixtureFetcher(failAt = -1) {
  let failed = false;
  const offsets: number[] = [];
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const value = new Headers(init.headers).get('Range') || '';
    const match = /^bytes=(\d+)-(\d+)$/.exec(value);
    if (!match) throw new Error('Missing range');
    const start = Number(match[1]);
    offsets.push(start);
    if (start === failAt && !failed) { failed = true; return new Response('retry', { status: 408 }); }
    return ranged(start, Math.min(Number(match[2]), input.length - 1));
  });
  return { fetcher, offsets };
}

describe('bounded range transfer', () => {
  it.each([-1, 0, 8, 24])('keeps all bytes when retrying at offset %s', async failAt => {
    const { fetcher, offsets } = fixtureFetcher(failAt);
    const reader = new RangeReader('https://web.telegram.org/k/stream/test', 'video', fetcher, noWait, 8);
    const output: number[] = [];
    while (true) {
      const chunk = await reader.read();
      output.push(...chunk.bytes);
      reader.ack(chunk.nextOffset);
      if (chunk.done) break;
    }
    expect(Uint8Array.from(output)).toEqual(input);
    expect(reader.metrics.peakChunkBytes).toBeLessThanOrEqual(8);
    expect(offsets).toEqual(failAt < 0 ? [0, 8, 16, 24] : [0, 8, 16, 24].flatMap(offset => offset === failAt ? [offset, offset] : [offset]));
    await expect(reader.read()).rejects.toMatchObject({ code: 'FINISHED' });
  });

  it('requires the exact writer acknowledgement before the next read', async () => {
    const { fetcher } = fixtureFetcher();
    const reader = new RangeReader('https://web.telegram.org/k/stream/test', 'video', fetcher, noWait, 8);
    await reader.read();
    await expect(reader.read()).rejects.toMatchObject({ code: 'BACKPRESSURE' });
    expect(() => reader.ack(7)).toThrow('Unexpected committed offset');
    reader.ack(8);
    expect((await reader.read()).offset).toBe(8);
  });

  it.each([403, 404, 416])('rejects permanent HTTP %s without retry', async status => {
    const fetcher = vi.fn(async () => new Response('failure', { status }));
    const reader = new RangeReader('unused', 'video', fetcher, noWait, 8);
    await expect(reader.read()).rejects.toMatchObject({ code: 'HTTP_ERROR' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([408, 429, 500, 503])('bounds retries for HTTP %s', async status => {
    const fetcher = vi.fn(async () => new Response('retry', { status }));
    const reader = new RangeReader('unused', 'video', fetcher, noWait, 8);
    await expect(reader.read()).rejects.toMatchObject({ code: 'RETRYABLE' });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('respects a bounded Retry-After delay', async () => {
    const sleep = vi.fn(noWait);
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('retry', { status: 429, headers: { 'Retry-After': '3' } })).mockResolvedValueOnce(ranged(0, 7));
    await new RangeReader('unused', 'video', fetcher, sleep, 8).read();
    expect(sleep.mock.calls[0]?.[0]).toBe(3000);
  });

  it('does not retry earlier than a server cooldown longer than the automatic budget', async () => {
    const fetcher = vi.fn(async () => new Response('cooldown', { status: 429, headers: { 'Retry-After': '120' } }));
    const reader = new RangeReader('unused', 'video', fetcher, noWait, 8);
    await expect(reader.read()).rejects.toMatchObject({ code: 'RETRY_LATER' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(['bytes 1-8/29', 'bytes 0-8/29', 'bytes 0-7/*', 'bytes 0-7/7', 'invalid'])('rejects range %s', async range => {
    const reader = new RangeReader('unused', 'video', async () => ranged(0, 7, input, { 'Content-Range': range }), noWait, 8);
    await expect(reader.read()).rejects.toMatchObject({ code: 'BAD_RANGE' });
  });

  it('rejects truncated chunk bodies', async () => {
    const response = new Response(input.slice(0, 3), { status: 206, headers: { 'Content-Range': 'bytes 0-7/29' } });
    await expect(new RangeReader('unused', 'video', async () => response, noWait, 8).read()).rejects.toMatchObject({ code: 'TRUNCATED' });
  });

  it('rejects changing media validators', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(ranged(0, 7)).mockResolvedValueOnce(ranged(8, 15, input, { ETag: '"different"' }));
    const reader = new RangeReader('unused', 'video', fetcher, noWait, 8);
    reader.ack((await reader.read()).nextOffset);
    await expect(reader.read()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  });

  it('does not append a full 200 response to an existing range download', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(ranged(0, 7)).mockResolvedValueOnce(new Response(input, { headers: { 'Content-Length': '29', ETag: '"fixture-1"' } }));
    const reader = new RangeReader('unused', 'video', fetcher, noWait, 8);
    reader.ack((await reader.read()).nextOffset);
    await expect(reader.read()).rejects.toMatchObject({ code: 'RANGE_UNSUPPORTED' });
  });

  it('allows a small complete 200 response', async () => {
    const reader = new RangeReader('unused', 'image', async () => new Response(input.slice(0, 3), { headers: { 'Content-Length': '3' } }), noWait, 8);
    const chunk = await reader.read();
    expect(chunk.done).toBe(true);
    expect(chunk.bytes.length).toBe(3);
  });

  it.each(['text/html', 'application/json', 'image/jpeg'])('rejects video content with MIME %s', async mime => {
    await expect(new RangeReader('unused', 'video', async () => ranged(0, 7, input, { 'Content-Type': mime }), noWait, 8).read()).rejects.toMatchObject({ code: 'WRONG_MEDIA' });
  });

  it('stops reading oversized streamed bodies without collecting the whole response', async () => {
    const cancelled = vi.fn();
    const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(20)); }, cancel: cancelled }));
    await expect(boundedBody(response, 8)).rejects.toMatchObject({ code: 'TOO_LARGE' });
    expect(cancelled).toHaveBeenCalled();
  });

  it('aborts an in-flight fetch', async () => {
    const fetcher = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason))));
    const reader = new RangeReader('unused', 'video', fetcher, noWait, 8);
    const pending = reader.read();
    reader.cancel();
    await expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });
  });
});

describe('transport and writer boundary', () => {
  it('round trips binary bytes through JSON-safe base64', () => {
    expect(decodeBytes(encodeBytes(input))).toEqual(input);
  });
  it('validates the byte offset after decoding the transport envelope', () => {
    expect(() => validateChunk({ offset: 0, nextOffset: 4, total: 29, done: false, base64: encodeBytes(input.slice(0, 3)) }, 0)).toThrow('sequence mismatch');
  });
  it('rejects a forged completion flag', () => {
    expect(() => validateChunk({ offset: 0, nextOffset: 3, total: 29, done: true, base64: encodeBytes(input.slice(0, 3)) }, 0)).toThrow('sequence mismatch');
  });
  it('does not allow page-provided arbitrary fetch commands', () => {
    expect(validRequest({ id: 1, command: { action: 'fetch', url: 'https://example.com' } })).toBe(false);
    expect(validRequest({ id: 1, command: { action: 'open', mediaId: 'known', url: 'https://example.com' } })).toBe(false);
    expect(validRequest({ id: 2, command: { action: 'ack', offset: -1 } })).toBe(false);
    expect(validRequest({ id: 3, command: { action: 'scan' } })).toBe(true);
  });
  it.each(['../../video.mp4', 'CON.mp4', 'a/b:c.mp4', ''])('normalizes filename %s', name => {
    const result = safeFilename(name);
    expect(result).not.toMatch(/[<>:"/\\|?*]/);
    expect(result).not.toMatch(/^CON\./i);
    expect(result.length).toBeGreaterThan(0);
  });
});
