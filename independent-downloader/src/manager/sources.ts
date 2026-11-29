export interface SourceTab {
  id?: number | undefined;
  title?: string | undefined;
  url?: string | undefined;
  active?: boolean | undefined;
  lastAccessed?: number | undefined;
}

export function chooseSourceTab(tabs: SourceTab[], requested: string | null): number | undefined {
  if (requested !== null && /^\d+$/.test(requested)) {
    const id = Number(requested);
    if (Number.isSafeInteger(id) && tabs.some(tab => tab.id === id)) return id;
  }
  const active = tabs.find(tab => tab.active && tab.id !== undefined);
  if (active) return active.id;
  return [...tabs].filter(tab => tab.id !== undefined).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0]?.id;
}

export function sourceLabel(tab: SourceTab): string {
  try {
    const url = new URL(tab.url || '');
    const version = url.pathname.startsWith('/k') ? 'K' : url.pathname.startsWith('/a') ? 'A' : '?';
    return `${tab.title || 'Telegram Web'} — ${version} ${url.hash || '(chưa chọn chat)'}`;
  } catch { return tab.title || 'Telegram Web'; }
}
