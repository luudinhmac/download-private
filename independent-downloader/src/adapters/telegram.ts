import { isRecord, safeFilename, type MediaItem } from '../shared/protocol';
import { CLIENT_BLOB_LIMIT } from '../core/blob-reader';
import { aState } from './telegram-state';
import { assertImageBudget } from '../shared/image-budget';
import { downloadMedia, kAccount, kManager, kMessage, mediaKind, messageMedia, photoVariant, variantBytes } from './telegram-media';

export interface Candidate {
  item: MediaItem; element?: Element; scope: string;
  account?: string;
  history?: { manager: Record<string, unknown>; account: string; mediaId: string };
}

export function currentPeerId(): string {
  // A selector list follows DOM order, not selector priority. Inactive chats can
  // keep an older header before the active chat in Telegram's DOM.
  const active = document.querySelector('#column-center .chat.active, .chat.active');
  if (active) {
    return active.querySelector('.chat-info[data-peer-id], .chat-info [data-peer-id]')?.getAttribute('data-peer-id')
      || active.querySelector('.bubble[data-peer-id]')?.getAttribute('data-peer-id') || '';
  }
  for (const selector of ['#column-center .chat-info [data-peer-id]', '#MiddleColumn [data-peer-id]', 'body[data-peer-id]']) {
    const peer = document.querySelector(selector)?.getAttribute('data-peer-id');
    if (peer) return peer;
  }
  return '';
}

export function pageScope(): string {
  return `${location.href}|${currentPeerId()}`;
}

function messageIdentity(element: Element): { messageId: string; peerId: string } {
  const host = element.closest('[data-message-id], [data-mid]');
  return {
    messageId: host?.getAttribute('data-message-id') || host?.getAttribute('data-mid') || '',
    peerId: host?.closest('[data-peer-id]')?.getAttribute('data-peer-id') || currentPeerId(),
  };
}

export function assertCandidateCurrent(candidate: Candidate): void {
  if (candidate.item.version === 'k' && candidate.account && candidate.account !== kAccount()) throw new Error('Chat or account changed; scan again');
  if (candidate.history) {
    if (candidate.scope !== pageScope() || candidate.history.manager !== kManager() || candidate.history.account !== kAccount()) throw new Error('Chat or account changed; scan history again');
    return;
  }
  if (!candidate.element) throw new Error('Selected media is unavailable');
  const identity = messageIdentity(candidate.element);
  if (!candidate.element.isConnected || candidate.scope !== pageScope() || identity.messageId !== candidate.item.messageId || identity.peerId !== candidate.item.peerId) {
    throw new Error('Chat or selected message changed; scan again');
  }
}

export function scanMedia(): Candidate[] {
  const version = location.pathname.startsWith('/k') ? 'k' : location.pathname.startsWith('/a') ? 'a' : null;
  if (!version) throw new Error('Open Telegram Web A or K first');
  const scope = pageScope();
  const root = document.querySelector('#column-center .chat.active, .chat.active') || document.querySelector('#MiddleColumn') || document;
  const nodes = root.querySelectorAll('video, audio, img.full-media, img.media-photo');
  const currentPeer = currentPeerId();
  const results = new Map<string, Candidate>();
  const nodeIds = new WeakMap<Element, number>();
  let nextNodeId = 0;
  const nodeId = (node: Element): number => {
    let id = nodeIds.get(node);
    if (id === undefined) { id = ++nextNodeId; nodeIds.set(node, id); }
    return id;
  };
  for (const element of nodes) {
    const host = element.closest('[data-message-id], [data-mid]');
    if (!host) continue;
    const { messageId, peerId } = messageIdentity(element);
    if (currentPeer && peerId !== currentPeer) continue;
    if (element.closest('[hidden], [aria-hidden="true"]') || element.getClientRects().length === 0) continue;
    const album = element.closest('.album-item, .album-media');
    const albumSlot = album && host.contains(album) ? album : null;
    const attachment = element.closest('.attachment, .media-container, .video-container');
    const localAttachment = attachment && host.contains(attachment) ? attachment : null;
    const mediaScope = albumSlot || localAttachment || host;
    const videoPreview = element.tagName === 'IMG' && (Boolean(mediaScope.querySelector('video'))
      || mediaScope.matches('.video') || !albumSlot && version === 'k' && Boolean(element.closest('.bubble.video')));
    const kind = videoPreview ? 'video' : element.tagName === 'IMG' ? 'image' : element.tagName === 'AUDIO' ? 'audio' : 'video';
    // Player and poster URLs differ, so video identity must not be keyed by src.
    // Album slots take precedence to preserve distinct files in one message.
    const slot = albumSlot && albumSlot !== host ? `album:${nodeId(albumSlot)}`
      : kind !== 'image' ? 'message'
      : localAttachment && localAttachment !== host ? `attachment:${nodeId(localAttachment)}`
      : element.getAttribute('src') || `element:${nodeId(element)}`;
    const key = JSON.stringify([version, peerId, messageId, kind, slot]);
    const previous = results.get(key);
    if (!previous && results.size >= 200) continue;
    const extension = kind === 'image' ? 'jpg' : kind === 'audio' ? 'mp3' : 'mp4';
    const candidate: Candidate = {
      item: {
        id: crypto.randomUUID(), kind, version, messageId, peerId,
        name: safeFilename(element.getAttribute('data-file-name') || `telegram-${messageId}.${extension}`),
      },
      element, scope,
    };
    if (!previous || representationQuality(candidate) > representationQuality(previous)) results.set(key, candidate);
  }
  return [...results.values()];
}

function representationQuality(candidate: Candidate): number {
  const node = candidate.element;
  // A thumbnail-backed video resolves its real message document, avoiding a
  // playing video's possibly non-fetchable MediaSource blob URL.
  if (node instanceof HTMLImageElement) {
    if (candidate.item.kind === 'video') return node.complete && node.naturalWidth ? 3 : 2;
    return node.complete ? node.naturalWidth * node.naturalHeight : 0;
  }
  return 1;
}

export function allowedMediaUrl(input: string): string {
  const url = new URL(input, location.href);
  if (url.protocol === 'blob:' && url.origin === location.origin) return url.href;
  if (url.protocol !== 'https:' || url.origin !== location.origin || url.username || url.password) {
    throw new Error('Source must belong to the current Telegram origin');
  }
  if (!/^\/(?:k\/stream\/|a\/progressive\/)/.test(url.pathname)) throw new Error('Unsupported source path in this prototype');
  return url.href;
}

/** Read only the selected message; no account credentials or complete chat export. */
export async function resolveCandidate(candidate: Candidate, documentOnly = false): Promise<string | Blob> {
  assertCandidateCurrent(candidate);
  const current = candidate.element instanceof HTMLMediaElement ? candidate.element.currentSrc : '';
  const src = current || candidate.element?.getAttribute('src') || '';
  // Web K's visible image can be a small or progressive preview Blob. Resolve
  // the selected message's largest variant for saving, independently of the DOM.
  if (candidate.item.version === 'k' && candidate.item.kind === 'image') return resolveK(candidate);
  // A thumbnail's blob URL is not the file represented by its video message.
  if (!documentOnly && src && !(candidate.item.kind === 'video' && candidate.element?.tagName === 'IMG')) return allowedMediaUrl(src);
  return candidate.item.version === 'k' ? resolveK(candidate) : resolveA(candidate.item);
}

async function resolveK(candidate: Candidate): Promise<string | Blob> {
  const item = candidate.item;
  const message = await kMessage(item); assertCandidateCurrent(candidate);
  const selected = messageMedia(message);
  if (!selected) throw new Error('Unsupported Telegram K document');
  const { media: doc, photo } = selected;
  if (candidate.history && (String(doc.id) !== candidate.history.mediaId || mediaKind(doc, photo) !== item.kind)) throw new Error('Selected message media changed; scan history again');
  const variant = photo ? photoVariant(doc) : undefined;
  if (photo && !variant) throw new Error('Telegram photo size unavailable');
  const size = photo && variant ? variantBytes(variant) : Number(doc.size);
  // The stream worker resolves docId through appDocsManager; it does not route
  // inputPhotoFileLocation/thumb_size to the photo downloader. Use the client's
  // full-image loader even when Telegram has an active Service Worker.
  if (item.kind === 'image' || !navigator.serviceWorker.controller) {
    if (!Number.isSafeInteger(size) || size < 1 || size > CLIENT_BLOB_LIMIT) throw new Error(item.kind === 'image'
      ? 'Kích thước ảnh không hợp lệ hoặc vượt giới hạn bộ đệm 16 MiB. File chưa được lưu hoàn chỉnh.'
      : 'Telegram stream is unavailable. Client fallback supports files up to 16 MiB; try Chrome with an active Telegram Service Worker.');
    let blob: unknown;
    try {
      // Progressive variants can expose sizes[] without size. The client loader
      // needs the complete byte length to avoid stopping after its first part.
      blob = await downloadMedia(variant ? { media: doc, thumb: { ...variant, size } } : { media: doc });
    } catch (error) {
      assertCandidateCurrent(candidate);
      if (item.kind !== 'image') throw error;
      throw new Error('Không lấy được ảnh đầy đủ từ Telegram. Kiểm tra kết nối, tải lại tab Telegram rồi quét và thử lại. File chưa được lưu hoàn chỉnh.', { cause: error });
    }
    assertCandidateCurrent(candidate);
    if (!(blob instanceof Blob) || blob.size !== size) throw new Error(item.kind === 'image' ? 'Dữ liệu ảnh chưa đầy đủ hoặc sai kích thước. File chưa được lưu hoàn chỉnh; hãy quét và tải lại.' : 'Telegram client did not return the complete selected file');
    if (item.kind === 'image') {
      if (!blob.type.startsWith('image/')) throw new Error('Telegram trả về dữ liệu không phải ảnh. File chưa được lưu hoàn chỉnh.');
      await assertImageBudget(blob);
      let bitmap: ImageBitmap;
      try { bitmap = await createImageBitmap(blob); }
      catch (error) { throw new Error('Dữ liệu ảnh không giải mã được. File chưa được lưu hoàn chỉnh; hãy tải lại tab Telegram rồi thử lại.', { cause: error }); }
      bitmap.close();
      assertCandidateCurrent(candidate);
    }
    if (item.kind === 'video' && blob.type.startsWith('image/')) throw new Error('Telegram client returned a preview instead of the video');
    return blob;
  }
  if (!doc.access_hash || !doc.file_reference || !doc.dc_id) throw new Error('Unsupported Telegram K stream document');
  const reference = doc.file_reference instanceof Uint8Array ? Array.from(doc.file_reference) : doc.file_reference;
  const descriptor = {
    dcId: doc.dc_id,
    location: { _: photo ? 'inputPhotoFileLocation' : 'inputDocumentFileLocation', id: doc.id, access_hash: doc.access_hash, file_reference: reference, ...(variant ? { thumb_size: variant.type } : {}) },
    size, mimeType: photo ? 'image/jpeg' : doc.mime_type, fileName: item.name,
  };
  return allowedMediaUrl(`/k/stream/${encodeURIComponent(JSON.stringify(descriptor))}`);
}

async function resolveA(item: MediaItem): Promise<string> {
  const state = await aState();
  if (!isRecord(state) || !isRecord(state.messages) || !isRecord(state.messages.byChatId)) throw new Error('Unsupported Telegram A state schema');
  const chat = state.messages.byChatId[item.peerId];
  if (!isRecord(chat) || !isRecord(chat.byId)) throw new Error('Selected chat is not cached');
  const message = chat.byId[item.messageId];
  if (!isRecord(message) || !isRecord(message.content)) throw new Error('Selected message is not cached');
  const content = message.content;
  const doc = [content.video, content.audio, content.voice, content.document].find(isRecord);
  if (!doc || typeof doc.id !== 'string' && typeof doc.id !== 'number') throw new Error('Selected message has no file document');
  return allowedMediaUrl(`/a/progressive/document${encodeURIComponent(String(doc.id))}`);
}
