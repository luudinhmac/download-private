import { assertCandidateCurrent, type Candidate } from './telegram';
import { assertImageBudget } from '../shared/image-budget';
import { THUMBNAIL_DATA_LIMIT, THUMBNAIL_EDGE, isThumbnail, type Thumbnail } from '../shared/thumbnail';

/** Capture pixels already available in this selected DOM node, without resolving
 * or downloading the full document. Tainted or unloaded sources have no preview. */
export function captureThumbnail(candidate: Candidate): Thumbnail | null {
  assertCandidateCurrent(candidate);
  const node = candidate.element;
  if (!node) return null;
  let source: CanvasImageSource;
  let width: number;
  let height: number;
  if (node instanceof HTMLImageElement && node.complete && node.naturalWidth) {
    source = node; width = node.naturalWidth; height = node.naturalHeight;
  } else if (node instanceof HTMLVideoElement && node.readyState >= 2 && node.videoWidth) {
    source = node; width = node.videoWidth; height = node.videoHeight;
  } else {
    const container = node.closest('.attachment, .media-container, .video-container');
    const image = container?.querySelector('img.media-photo, img.full-media');
    if (!(image instanceof HTMLImageElement) || !image.complete || !image.naturalWidth) return null;
    source = image; width = image.naturalWidth; height = image.naturalHeight;
  }
  if (!width || !height) return null;
  const scale = Math.min(1, THUMBNAIL_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  try {
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    let dataUrl = canvas.toDataURL('image/jpeg', 0.76);
    if (dataUrl.length > THUMBNAIL_DATA_LIMIT) dataUrl = canvas.toDataURL('image/jpeg', 0.4);
    const result = { dataUrl, width: canvas.width, height: canvas.height };
    assertCandidateCurrent(candidate);
    return isThumbnail(result) ? result : null;
  } catch { return null; }
}

/** Decode a bounded thumbnail Blob without fetching a full photo or video. */
export async function thumbnailFromBlob(blob: Blob): Promise<Thumbnail | null> {
  if (!blob.size || blob.size > 64 * 1024 || !blob.type.startsWith('image/')) return null;
  await assertImageBudget(blob);
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, THUMBNAIL_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d'); if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = { dataUrl: canvas.toDataURL('image/jpeg', 0.7), width: canvas.width, height: canvas.height };
    return isThumbnail(result) ? result : null;
  } finally { bitmap.close(); }
}
