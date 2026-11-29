import type { MediaItem } from '../shared/protocol';

export type MediaFilter = 'all' | MediaItem['kind'];

export function filterMedia(items: MediaItem[], kind: MediaFilter, query: string): MediaItem[] {
  const search = query.trim().toLocaleLowerCase('vi');
  return items.filter(item => (kind === 'all' || item.kind === kind)
    && (!search || `${item.name} ${item.messageId}`.toLocaleLowerCase('vi').includes(search)));
}

export function selectedVisibleId(items: MediaItem[], selected: string): string {
  return items.some(item => item.id === selected) ? selected : items[0]?.id || '';
}
