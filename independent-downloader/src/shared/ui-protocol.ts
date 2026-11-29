import { isRecord } from './protocol';
import { isThumbnail, type Thumbnail } from './thumbnail';
export const UI_PORT = 'independent-media-ui-v1';
export interface UIItem { id: string; name: string; kind: 'image' | 'video' | 'audio'; checked: boolean; allowed: boolean; thumbnail?: Thumbnail }
export interface UISnapshot {
  sourceTab: number; ready: boolean; scanning: boolean; running: boolean; status: string;
  count: number; images: number; videos: number; selected: number; bytes: number; total: number;
  completed: number; jobs: number; items: UIItem[];
}
export function validSnapshot(value: unknown): value is UISnapshot {
  const keys = ['sourceTab','ready','scanning','running','status','count','images','videos','selected','bytes','total','completed','jobs','items'];
  if (!isRecord(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) return false;
  if (!isRecord(value) || typeof value.status !== 'string' || value.status.length > 600 || !['ready','scanning','running'].every(key => typeof value[key] === 'boolean')) return false;
  if (!['sourceTab','count','images','videos','selected','bytes','total','completed','jobs'].every(key => Number.isSafeInteger(value[key]) && Number(value[key]) >= 0)) return false;
  if (!Array.isArray(value.items) || value.items.length > 12) return false;
  let budget = 0;
  return value.items.every(item => {
    if (!isRecord(item) || Object.keys(item).some(key => !['id','name','kind','checked','allowed','thumbnail'].includes(key))) return false;
    if (!isRecord(item) || typeof item.id !== 'string' || item.id.length > 100 || typeof item.name !== 'string' || item.name.length > 160 || !['image','video','audio'].includes(String(item.kind)) || typeof item.checked !== 'boolean' || typeof item.allowed !== 'boolean') return false;
    if (item.thumbnail !== undefined) { if (!isThumbnail(item.thumbnail)) return false; budget += item.thumbnail.dataUrl.length; }
    return budget <= 512 * 1024;
  });
}
export type UICommand = { action: 'check'; id: string; checked: boolean } | { action: 'select'; id: string } | { action: 'cancel' } | { action: 'settings' };
export function validUICommand(value: unknown): value is UICommand {
  if (!isRecord(value)) return false;
  if (value.action === 'cancel' || value.action === 'settings') return Object.keys(value).length === 1;
  if (typeof value.id !== 'string' || !value.id || value.id.length > 100) return false;
  return value.action === 'check' && typeof value.checked === 'boolean' && Object.keys(value).length === 3 || value.action === 'select' && Object.keys(value).length === 2;
}
