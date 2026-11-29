import { decodeBytes, isRecord } from '../shared/protocol';

export interface Writer {
  write(data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

export interface ChunkEnvelope {
  bytes: Uint8Array<ArrayBuffer>;
  nextOffset: number;
  total: number;
  done: boolean;
  requests: number;
  retries: number;
}

export function validateChunk(raw: unknown, expectedOffset: number, expectedTotal?: number): ChunkEnvelope {
  if (!isRecord(raw) || raw.offset !== expectedOffset || !Number.isSafeInteger(raw.total) || Number(raw.total) < 1 || !Number.isSafeInteger(raw.nextOffset)) {
    throw new Error('Invalid chunk metadata');
  }
  const bytes = decodeBytes(raw.base64);
  const total = Number(raw.total);
  const nextOffset = Number(raw.nextOffset);
  if (!bytes.length || nextOffset !== expectedOffset + bytes.length || nextOffset > total || expectedTotal !== undefined && total !== expectedTotal || raw.done !== (nextOffset === total)) {
    throw new Error('Chunk length or sequence mismatch');
  }
  const metrics = isRecord(raw.metrics) ? raw.metrics : {};
  return { bytes, nextOffset, total, done: nextOffset === total, requests: Number(metrics.requests || 0), retries: Number(metrics.retries || 0) };
}
