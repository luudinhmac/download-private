import { isRecord } from './protocol';

export const THUMBNAIL_EDGE = 480;
export const THUMBNAIL_DATA_LIMIT = 128 * 1024;

export interface Thumbnail {
  dataUrl: string;
  width: number;
  height: number;
}

export function isThumbnail(value: unknown): value is Thumbnail {
  return isRecord(value) && Object.keys(value).length === 3
    && Number.isSafeInteger(value.width) && Number(value.width) >= 1 && Number(value.width) <= THUMBNAIL_EDGE
    && Number.isSafeInteger(value.height) && Number(value.height) >= 1 && Number(value.height) <= THUMBNAIL_EDGE
    && typeof value.dataUrl === 'string' && value.dataUrl.length <= THUMBNAIL_DATA_LIMIT
    && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value.dataUrl);
}
