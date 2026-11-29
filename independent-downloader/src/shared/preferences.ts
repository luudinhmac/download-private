import { isRecord } from './protocol';

export const PREFERENCES_KEY = 'media.preferences.v1';
export interface Preferences {
  version: 1;
  theme: 'system' | 'light' | 'dark';
  view: 'grid' | 'list';
  density: 'comfortable' | 'compact';
  thumbnail: 'small' | 'medium' | 'large';
  motion: boolean;
  prefix: string;
  start: number;
}
export const DEFAULT_PREFERENCES: Preferences = { version: 1, theme: 'system', view: 'grid', density: 'comfortable', thumbnail: 'medium', motion: true, prefix: '', start: 1 };
export function preferences(value: unknown): Preferences {
  if (!isRecord(value) || value.version !== 1) return { ...DEFAULT_PREFERENCES };
  return {
    version: 1,
    theme: value.theme === 'light' || value.theme === 'dark' ? value.theme : 'system',
    view: value.view === 'list' ? 'list' : 'grid',
    density: value.density === 'compact' ? 'compact' : 'comfortable',
    thumbnail: value.thumbnail === 'small' || value.thumbnail === 'large' ? value.thumbnail : 'medium',
    motion: value.motion !== false,
    prefix: typeof value.prefix === 'string' ? value.prefix.slice(0, 120) : '',
    start: Number.isSafeInteger(value.start) && Number(value.start) > 0 ? Number(value.start) : 1,
  };
}
