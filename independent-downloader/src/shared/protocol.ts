export const PROTOCOL = 'independent-media/v1';
export const CHUNK_BYTES = 256 * 1024;
export const MAX_BASE64_LENGTH = Math.ceil(CHUNK_BYTES / 3) * 4;
export const PORT_NAME = 'independent-media-manager';

export interface MediaItem {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  version: 'a' | 'k';
  messageId: string;
  peerId: string;
  eligibility?: 'allowed' | 'denied' | 'unknown';
}

export type Command =
  | { action: 'scan' }
  | { action: 'history'; reset: boolean }
  | { action: 'history-close' }
  | { action: 'open'; mediaId: string }
  | { action: 'preview'; mediaId: string }
  | { action: 'playback-open'; mediaId: string; playbackId: string }
  | { action: 'playback-read'; playbackId: string; requestId: string; offset: number; length: number }
  | { action: 'playback-abort'; playbackId: string; requestId: string }
  | { action: 'playback-close'; playbackId: string }
  | { action: 'read' }
  | { action: 'ack'; offset: number }
  | { action: 'cancel' };

export interface RpcRequest { id: number; command: Command }
export interface RpcResponse { id: number; ok: boolean; value?: unknown; error?: string; errorCode?: string }
export class SourceError extends Error {
  readonly code: string;
  constructor(message: string, code = 'operation') { super(message); this.name = 'SourceError'; this.code = code; }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validRequest(value: unknown): value is RpcRequest {
  if (!isRecord(value) || !Number.isSafeInteger(value.id) || Number(value.id) < 1) return false;
  const c = value.command;
  if (!isRecord(c)) return false;
  switch (c.action) {
    case 'history': return Object.keys(c).length === 2 && typeof c.reset === 'boolean';
    case 'playback-open': return Object.keys(c).length === 3 && validId(c.mediaId) && validId(c.playbackId);
    case 'playback-close': return Object.keys(c).length === 2 && validId(c.playbackId);
    case 'playback-abort': return Object.keys(c).length === 3 && validId(c.playbackId) && validId(c.requestId);
    case 'playback-read': return Object.keys(c).length === 5 && validId(c.playbackId) && validId(c.requestId)
      && Number.isSafeInteger(c.offset) && Number(c.offset) >= 0 && Number.isSafeInteger(c.length) && Number(c.length) >= 1 && Number(c.length) <= CHUNK_BYTES;
    case 'scan': case 'read': case 'cancel': case 'history-close': return Object.keys(c).length === 1;
    case 'open': case 'preview': return Object.keys(c).length === 2 && typeof c.mediaId === 'string' && c.mediaId.length > 0 && c.mediaId.length <= 100;
    case 'ack': return Object.keys(c).length === 2 && Number.isSafeInteger(c.offset) && Number(c.offset) >= 0;
    default: return false;
  }
}

function validId(value: unknown): value is string { return typeof value === 'string' && value.length > 0 && value.length <= 100; }

export function encodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(binary);
}

export function decodeBytes(value: unknown): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || value.length > MAX_BASE64_LENGTH) throw new Error('Invalid chunk payload');
  const decoded = atob(value);
  if (decoded.length > CHUNK_BYTES) throw new Error('Chunk exceeds buffer budget');
  return Uint8Array.from(decoded, character => character.charCodeAt(0));
}

export function safeFilename(name: string): string {
  const clean = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0, 160);
  return !clean || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(clean) ? `media-${clean || 'file'}` : clean;
}
