import { afterEach, describe, expect, it, vi } from 'vitest';
import { HistoryScanner } from '../../src/adapters/history';
import { kMessage, mediaKind, photoVariant } from '../../src/adapters/telegram-media';
import { ThumbnailQueue } from '../../src/manager/thumbnail-queue';
import { validRequest, type MediaItem } from '../../src/shared/protocol';

function fixture() {
  const manager = {
    canForward: vi.fn(async () => true),
    getHistory: vi.fn(async (_options: unknown) => ({ history: [5, 4], isEnd: { top: false } })),
    getMessageByPeer: vi.fn(async (_peer: number, mid: number) => ({ media: { photo: { _: 'photo', id: String(mid + 1000), sizes: [] } } })),
  };
  const root = { myId: 123, managers: { appMessagesManager: manager } };
  vi.stubGlobal('window', { rootScope: root });
  vi.stubGlobal('location', { pathname: '/k/', href: 'https://web.telegram.org/k/#9001' });
  vi.stubGlobal('document', { querySelector: (selector: string) => selector === 'body[data-peer-id]' ? { getAttribute: () => '9001' } : null });
  return { manager, root };
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('history cursor and stable media identities', () => {
  it('uses numeric chat/cursor, appends only new media, and stops at the explicit older end', async () => {
    const { manager } = fixture(); const scanner = new HistoryScanner();
    const first = await scanner.next();
    expect(first.candidates.map(value => value.item.messageId)).toEqual(['5', '4']);
    manager.getHistory.mockResolvedValueOnce({ history: [4, 3, 2], isEnd: { top: true } });
    const second = await scanner.next();
    expect(second.candidates.map(value => value.item.messageId)).toEqual(['3', '2']);
    expect(second.hasMore).toBe(false);
    expect(manager.getHistory.mock.calls[1]?.[0]).toMatchObject({ peerId: 9001, offsetId: 4, limit: 50, inputFilter: { _: 'inputMessagesFilterPhotoVideo' } });
    await scanner.next(); expect(manager.getHistory).toHaveBeenCalledTimes(2);
    expect(first.candidates[0]?.element).toBeUndefined();
  });
  it('does not infer the last page from a short page or collapse media in different messages', async () => {
    const { manager } = fixture(); manager.getMessageByPeer.mockResolvedValue({ media: { photo: { _: 'photo', id: '12345', sizes: [] } } });
    const page = await new HistoryScanner().next();
    expect(page.hasMore).toBe(true); expect(page.candidates).toHaveLength(2);
    expect(page.candidates[0]?.item.id).not.toBe(page.candidates[1]?.item.id);
  });
  it('retries the same cursor after a page failure without committing partial dedup state', async () => {
    const { manager } = fixture(); const scanner = new HistoryScanner(); await scanner.next();
    manager.getHistory.mockResolvedValue({ history: [4, 3, 2], isEnd: { top: true } });
    manager.getMessageByPeer.mockRejectedValueOnce(new Error('temporary cache failure'));
    await expect(scanner.next()).rejects.toThrow('temporary');
    const retry = await scanner.next(); expect(retry.candidates.map(value => value.item.messageId)).toEqual(['3', '2']);
    expect(manager.getHistory.mock.calls.slice(1).map(call => (call[0] as { offsetId: number }).offsetId)).toEqual([4, 4]);
  });
  it('rejects a non-progressing cursor instead of looping or pretending history is complete', async () => {
    const { manager } = fixture(); const scanner = new HistoryScanner(); await scanner.next();
    manager.getHistory.mockResolvedValue({ history: [5, 4], isEnd: { top: false } });
    await expect(scanner.next()).rejects.toThrow('chưa tiến');
  });
  it('honors a Telegram flood wait without another API call during cooldown', async () => {
    vi.useFakeTimers(); const { manager } = fixture(); const scanner = new HistoryScanner();
    manager.getHistory.mockRejectedValueOnce({ type: 'FLOOD_WAIT_30' });
    await expect(scanner.next()).rejects.toThrow('30 giây');
    await expect(scanner.next()).rejects.toThrow('30 giây'); expect(manager.getHistory).toHaveBeenCalledTimes(1);
    await expect(new HistoryScanner().next()).rejects.toThrow('30 giây'); expect(manager.getHistory).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 31_000); await scanner.next(); expect(manager.getHistory).toHaveBeenCalledTimes(2);
  });
  it('rejects changed accounts and closed sessions before reading another page', async () => {
    const { root, manager } = fixture(); const scanner = new HistoryScanner(); root.myId = 999;
    await expect(scanner.next()).rejects.toThrow('tài khoản'); expect(manager.getHistory).not.toHaveBeenCalled();
    root.myId = 123; scanner.close(); await expect(scanner.next()).rejects.toThrow();
  });
  it('rejects malformed history IDs and explicitly marks Web A unsupported', async () => {
    const { manager } = fixture(); manager.getHistory.mockResolvedValue({ history: [-1], isEnd: { top: false } });
    await expect(new HistoryScanner().next()).rejects.toThrow('không hợp lệ');
    vi.stubGlobal('location', { pathname: '/a/' }); expect(() => new HistoryScanner()).toThrow('Web K');
  });
});

describe('media metadata and thumbnail resource bounds', () => {
  it('reloads just the selected cached message when history media was evicted', async () => {
    const { manager } = fixture();
    manager.getMessageByPeer.mockResolvedValueOnce(undefined as never);
    const reloadMessage = vi.fn(async () => ({ media: { photo: { id: '1005' } } }));
    Object.assign(manager, { reloadMessage });
    expect(await kMessage({ peerId: '9001', messageId: '5' })).toMatchObject({ media: { photo: { id: '1005' } } });
    expect(reloadMessage).toHaveBeenCalledWith(9001, 5);
  });
  it('selects progressive photo bytes and a small thumbnail while skipping stripped sizes', () => {
    const small = { _: 'photoSize', type: 'm', w: 200, h: 100, size: 3000 };
    const large = { _: 'photoSizeProgressive', type: 'x', w: 1000, h: 500, sizes: [1000, 90000] };
    const media = { sizes: [{ _: 'photoStrippedSize', type: 'i', bytes: [1, 2] }, small, large] };
    expect(photoVariant(media)).toBe(large); expect(photoVariant(media, true)).toBe(small);
    expect(mediaKind({ attributes: [{ _: 'documentAttributeVideo' }] }, false)).toBe('video');
    expect(mediaKind({ mime_type: 'audio/ogg' }, false)).toBeNull();
  });
  it('validates the history command without allowing arbitrary peer or API methods', () => {
    expect(validRequest({ id: 1, command: { action: 'history', reset: false } })).toBe(true);
    expect(validRequest({ id: 1, command: { action: 'history', reset: 'false' } })).toBe(false);
    expect(validRequest({ id: 1, command: { action: 'history', reset: true, peerId: 123 } })).toBe(false);
  });
  it('evicts old completed thumbnails when many history pages are viewed', async () => {
    const queue = new ThumbnailQueue(); const load = vi.fn(async () => ({ dataUrl: 'data:image/jpeg;base64,AQID', width: 10, height: 10 }));
    queue.configure(load);
    const item: MediaItem = { id: '0', messageId: '1', peerId: '1', version: 'k', kind: 'image', name: 'a.jpg' };
    for (let index = 0; index < 100; index++) await queue.request({ ...item, id: String(index) });
    await queue.request({ ...item, id: '99' }); expect(load).toHaveBeenCalledTimes(100);
    await queue.request(item); expect(load).toHaveBeenCalledTimes(101);
  });
});
