import { browser } from 'wxt/browser';

export async function openManager(sourceTab?: number, settings = false, preferred?: number): Promise<number | undefined> {
  if (preferred !== undefined) {
    try { await browser.tabs.update(preferred, { active: true }); return preferred; } catch { /* Re-query after a closed manager. */ }
  }
  const base = browser.runtime.getURL('/manager.html');
  const tabs = await browser.tabs.query({ url: `${base}*`, currentWindow: true });
  const existing = tabs.find(tab => tab.url && (!sourceTab || new URL(tab.url).searchParams.get('sourceTab') === String(sourceTab)));
  if (existing?.id !== undefined) { await browser.tabs.update(existing.id, { active: true }); return existing.id; }
  const url = new URL(base);
  if (sourceTab !== undefined) { url.searchParams.set('sourceTab', String(sourceTab)); url.searchParams.set('scan', '1'); }
  if (settings) url.searchParams.set('view', 'settings');
  return (await browser.tabs.create({ url: url.href })).id;
}
