import { describe, expect, it, vi } from 'vitest';
import { SelectionPreview } from '../../src/manager/preview';
import { isThumbnail, THUMBNAIL_DATA_LIMIT } from '../../src/shared/thumbnail';
import { validRequest, type MediaItem } from '../../src/shared/protocol';

const item: MediaItem = { id: 'photo-1', name: 'first.jpg', kind: 'image', version: 'k', messageId: '1', peerId: '1' };
const first = { dataUrl: 'data:image/jpeg;base64,AQID', width: 120, height: 80 };
const second = { dataUrl: 'data:image/jpeg;base64,BAUG', width: 120, height: 80 };

function view() {
  const card = { dataset: {} as Record<string, string> };
  const image = { hidden: true, src: '', alt: '', decode: vi.fn(async () => {}), removeAttribute(name: string) { if (name === 'src') this.src = ''; } };
  const placeholder = { hidden: false };
  const message = { textContent: '' }; const title = { textContent: '' }; const kind = { textContent: '' };
  const preview = new SelectionPreview({
    card: card as unknown as HTMLElement, image: image as unknown as HTMLImageElement,
    placeholder: placeholder as HTMLElement, message: message as HTMLElement,
    title: title as HTMLElement, kind: kind as HTMLElement,
  });
  return { preview, card, image, message, title };
}

describe('selected media preview', () => {
  it('ignores a stale response after switching to a different photo', async () => {
    const ui = view();
    let resolveFirst: (value: unknown) => void = () => {};
    const pending = ui.preview.select(item, () => new Promise(resolve => { resolveFirst = resolve; }));
    await ui.preview.select({ ...item, id: 'photo-2', name: 'second.jpg' }, async () => second);
    resolveFirst(first); await pending;
    expect(ui.image.src).toBe(second.dataUrl);
    expect(ui.title.textContent).toBe('second.jpg');
    expect(ui.card.dataset.state).toBe('ready');
  });
  it('clears the old image immediately while the next preview is loading', async () => {
    const ui = view();
    await ui.preview.select(item, async () => first);
    let release: (value: unknown) => void = () => {};
    const pending = ui.preview.select({ ...item, id: 'photo-2' }, () => new Promise(resolve => { release = resolve; }));
    expect(ui.image.hidden).toBe(true);
    expect(ui.image.src).toBe('');
    expect(ui.card.dataset.state).toBe('loading');
    release(second); await pending;
  });
  it('does not restore an old thumbnail after rescanning clears the selection', async () => {
    const ui = view();
    let release: (value: unknown) => void = () => {};
    const pending = ui.preview.select(item, () => new Promise(resolve => { release = resolve; }));
    ui.preview.clear(); release(first); await pending;
    expect(ui.card.dataset.state).toBe('empty');
    expect(ui.image.hidden).toBe(true);
    expect(ui.image.src).toBe('');
  });
  it('shows a placeholder when no thumbnail is currently available', async () => {
    const ui = view(); await ui.preview.select(item, async () => null);
    expect(ui.card.dataset.state).toBe('unavailable');
    expect(ui.image.hidden).toBe(true);
  });
  it('keeps preview failures separate from the selected media label', async () => {
    const ui = view(); await ui.preview.select(item, async () => { throw new Error('source disconnected'); });
    expect(ui.title.textContent).toBe('first.jpg');
    expect(ui.message.textContent).toContain('Kiểm tra kết nối');
    expect(ui.image.hidden).toBe(true);
  });
  it('does not fetch a preview for audio', async () => {
    const ui = view(); const request = vi.fn(async () => first);
    await ui.preview.select({ ...item, kind: 'audio' }, request);
    expect(request).not.toHaveBeenCalled();
    expect(ui.card.dataset.state).toBe('unavailable');
  });
});

describe('thumbnail transport validation', () => {
  it('accepts bounded raster images for known selected media', () => {
    expect(isThumbnail(first)).toBe(true);
    expect(validRequest({ id: 1, command: { action: 'preview', mediaId: 'known' } })).toBe(true);
    expect(validRequest({ id: 2, command: { action: 'preview', mediaId: '' } })).toBe(false);
    expect(validRequest({ id: 3, command: { action: 'preview', mediaId: 'known', url: 'https://example.com' } })).toBe(false);
  });
  it.each(['https://example.com/a.jpg', 'blob:https://web.telegram.org/unknown', 'data:image/svg+xml;base64,AQID', 'data:text/html;base64,AQID'])('rejects unsafe thumbnail %s', dataUrl => {
    expect(isThumbnail({ ...first, dataUrl })).toBe(false);
  });
  it('rejects oversized payloads, dimensions and extra fields', () => {
    expect(isThumbnail({ ...first, dataUrl: `data:image/jpeg;base64,${'A'.repeat(THUMBNAIL_DATA_LIMIT)}` })).toBe(false);
    expect(isThumbnail({ ...first, width: 481 })).toBe(false);
    expect(isThumbnail({ ...first, height: 0 })).toBe(false);
    expect(isThumbnail({ ...first, url: 'https://example.com' })).toBe(false);
  });
});
