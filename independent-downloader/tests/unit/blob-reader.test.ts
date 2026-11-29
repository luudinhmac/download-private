import { describe, expect, it } from 'vitest';
import { BlobReader, CLIENT_BLOB_LIMIT } from '../../src/core/blob-reader';
import { CHUNK_BYTES } from '../../src/shared/protocol';

describe('bounded client Blob fallback', () => {
  it('slices the complete selected Blob in order with exact output bytes', async () => {
    const input = Uint8Array.from({ length: CHUNK_BYTES + 17 }, (_, i) => i * 19 % 256);
    const reader = new BlobReader(new Blob([input], { type: 'video/mp4' }));
    const first = await reader.read();
    expect(first.bytes).toEqual(input.slice(0, CHUNK_BYTES));
    expect(first.done).toBe(false);
    await expect(reader.read()).rejects.toMatchObject({ code: 'BACKPRESSURE' });
    reader.ack(first.nextOffset);
    const last = await reader.read();
    expect(last.bytes).toEqual(input.slice(CHUNK_BYTES));
    expect(last.done).toBe(true);
    reader.ack(last.nextOffset);
    await expect(reader.read()).rejects.toMatchObject({ code: 'FINISHED' });
    expect(reader.metrics.peakChunkBytes).toBe(CHUNK_BYTES);
    expect(reader.metrics.requests).toBe(0);
  });

  it('requires an exact acknowledgement', async () => {
    const reader = new BlobReader(new Blob(['test']));
    await reader.read();
    expect(() => reader.ack(3)).toThrow('Unexpected committed offset');
  });

  it('rejects empty files', () => {
    expect(() => new BlobReader(new Blob())).toThrow('size budget');
  });

  it('rejects a complete Blob larger than the fallback budget', () => {
    expect(() => new BlobReader(new Blob([new Uint8Array(CLIENT_BLOB_LIMIT + 1)]))).toThrow('size budget');
  });

  it('cancels a read while awaiting its bounded slice', async () => {
    const reader = new BlobReader(new Blob(['test']));
    const pending = reader.read();
    reader.cancel();
    await expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(() => reader.ack(4)).toThrow('cancelled');
  });
});
