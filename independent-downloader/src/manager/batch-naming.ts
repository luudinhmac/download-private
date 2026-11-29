import { safeFilename, type MediaItem } from '../shared/protocol';

export interface BatchNaming { prefix: string; start: number }

export function batchNaming(prefix: string, start: string): BatchNaming | null {
  if (!prefix.trim()) return null;
  const number = Number(start);
  if (!start.trim() || !Number.isSafeInteger(number) || number < 1) throw new Error('Số bắt đầu phải là số nguyên dương.');
  const clean = safeFilename(prefix.trim()).slice(0, 120).replace(/[. ]+$/g, '');
  return { prefix: clean, start: number };
}

export function numberedFilename(item: Pick<MediaItem, 'name' | 'kind'>, prefix: string, number: number): string {
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Số thứ tự tên file vượt giới hạn. Hãy chọn số bắt đầu nhỏ hơn.');
  const original = safeFilename(item.name);
  const dot = original.lastIndexOf('.');
  const extension = dot > 0 && /^\.[a-zA-Z0-9]{1,10}$/.test(original.slice(dot)) ? original.slice(dot)
    : item.kind === 'image' ? '.jpg' : item.kind === 'video' ? '.mp4' : '.mp3';
  const separator = /[-_]$/.test(prefix) ? '' : '-';
  return `${prefix}${separator}${String(number).padStart(3, '0')}${extension}`;
}
