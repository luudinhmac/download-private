import { isRecord, type MediaItem } from '../shared/protocol';

export function kManager(): Record<string, unknown> {
  const root = (window as unknown as { rootScope?: unknown }).rootScope;
  if (!isRecord(root) || !isRecord(root.managers) || !isRecord(root.managers.appMessagesManager)) throw new Error('Telegram K manager unavailable');
  return root.managers.appMessagesManager;
}
export function kAccount(): string {
  const root = (window as unknown as { rootScope?: unknown }).rootScope;
  return isRecord(root) ? String(root.myId || '') : '';
}
export async function kMessage(item: Pick<MediaItem, 'peerId' | 'messageId'>, requireMedia = true): Promise<Record<string, unknown>> {
  const manager = kManager(); const getMessage = manager.getMessageByPeer;
  if (typeof getMessage !== 'function') throw new Error('Telegram K message identity unavailable');
  const peer = Number(item.peerId); const mid = Number(item.messageId);
  if (!/^-?\d+$/.test(item.peerId) || !/^\d+$/.test(item.messageId) || !Number.isSafeInteger(peer) || !Number.isSafeInteger(mid) || !peer || mid < 1) throw new Error('Invalid Telegram K message identity');
  let message: unknown = await getMessage.call(manager, peer, mid);
  if (requireMedia && (!isRecord(message) || !isRecord(message.media)) && typeof manager.reloadMessage === 'function') {
    message = await manager.reloadMessage.call(manager, peer, mid);
  }
  if (!isRecord(message)) { if (!requireMedia) return {}; throw new Error('Telegram K document unavailable'); }
  if (requireMedia && !isRecord(message.media)) throw new Error('Telegram K document unavailable');
  return message;
}
export function messageMedia(message: Record<string, unknown>): { media: Record<string, unknown>; photo: boolean } | null {
  if (!isRecord(message.media)) return null;
  const webpage = isRecord(message.media.webpage) ? message.media.webpage : {};
  const photo = message.media.photo || webpage.photo;
  if (isRecord(photo) && photo.id) return { media: photo, photo: true };
  const document = message.media.document || webpage.document;
  return isRecord(document) && document.id ? { media: document, photo: false } : null;
}
export function mediaKind(media: Record<string, unknown>, photo: boolean): 'image' | 'video' | null {
  if (photo) return 'image';
  const mime = String(media.mime_type || '');
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/') || Array.isArray(media.attributes) && media.attributes.some(value => isRecord(value) && value._ === 'documentAttributeVideo')) return 'video';
  return null;
}
export function photoVariant(media: Record<string, unknown>, thumbnail = false): Record<string, unknown> | undefined {
  const values = thumbnail && Array.isArray(media.thumbs) ? media.thumbs : media.sizes;
  if (!Array.isArray(values)) return;
  const original = thumbnail && values === media.sizes ? photoVariant(media) : undefined;
  return values.filter((value): value is Record<string, unknown> => {
    if (value === original) return false;
    if (!isRecord(value) || !['photoSize', 'photoSizeProgressive'].includes(String(value._)) || typeof value.type !== 'string' || !/^[a-zA-Z0-9]{1,8}$/.test(value.type)) return false;
    const size = variantBytes(value);
    return Number.isSafeInteger(size) && size > 0 && (!thumbnail || size <= 64 * 1024 && Number(value.w) <= 480 && Number(value.h) <= 480);
  }).sort((a, b) => thumbnail ? Number(b.w) * Number(b.h) - Number(a.w) * Number(a.h) : variantBytes(b) - variantBytes(a))[0];
}
export function variantBytes(value: Record<string, unknown>): number {
  return Number(value.size || (Array.isArray(value.sizes) ? value.sizes[value.sizes.length - 1] : 0));
}
export function downloadMedia(options: { media: Record<string, unknown>; thumb?: Record<string, unknown> }): Promise<unknown> {
  const manager = (window as unknown as { appDownloadManager?: unknown }).appDownloadManager;
  if (!isRecord(manager) || typeof manager.downloadMedia !== 'function') return Promise.reject(new Error('Telegram client download manager is unavailable'));
  return Promise.resolve(manager.downloadMedia.call(manager, options));
}
