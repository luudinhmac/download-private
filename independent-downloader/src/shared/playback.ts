import { CHUNK_BYTES, decodeBytes, isRecord } from './protocol';

export const PLAYBACK_PORT = 'independent-video-review';
export const PLAYBACK_PATH = '/__video_review__/';
export interface PlaybackInfo { total: number; mime: string; sourceMode: 'range' | 'client-blob' }
export function validPlaybackInfo(value: unknown): value is PlaybackInfo {
  return isRecord(value) && Number.isSafeInteger(value.total) && Number(value.total) > 0
    && typeof value.mime === 'string' && /^video\/[a-z0-9.+-]+$/i.test(value.mime)
    && (value.sourceMode === 'range' || value.sourceMode === 'client-blob');
}
export function playbackBytes(value: unknown, offset: number, length: number, total: number): Uint8Array<ArrayBuffer> {
  if (!isRecord(value) || value.offset !== offset || value.total !== total) throw new Error('Invalid video range metadata');
  const bytes = decodeBytes(value.base64);
  if (!bytes.length || bytes.length > length || bytes.length > CHUNK_BYTES || offset + bytes.length > total
    || value.nextOffset !== offset + bytes.length) throw new Error('Invalid video range length');
  return bytes;
}
export function byteRange(header: string | null, total: number): { start: number; end: number; status: 200 | 206 } | null {
  if (!Number.isSafeInteger(total) || total < 1) return null;
  if (!header) return { start: 0, end: total - 1, status: 200 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || !match[1] && !match[2]) return null;
  if (match[1] && !Number.isSafeInteger(Number(match[1])) || match[2] && !Number.isSafeInteger(Number(match[2]))) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
  if (![start, end].every(Number.isSafeInteger) || start < 0 || start >= total || end < start || !match[1] && Number(match[2]) < 1) return null;
  return { start, end, status: 206 };
}
