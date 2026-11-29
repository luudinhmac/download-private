import { describe, expect, it, vi } from 'vitest';
import { filterMedia, selectedVisibleId } from '../../src/manager/gallery-model';
import { ThumbnailQueue } from '../../src/manager/thumbnail-queue';
import type { MediaItem } from '../../src/shared/protocol';

const photo: MediaItem = { id: 'photo', name: 'ẢNH-ĐẸP.jpg', kind: 'image', messageId: '42', peerId: '1', version: 'k' };
const video: MediaItem = { ...photo, id: 'video', name: 'clip.mp4', kind: 'video', messageId: '43' };
const thumbnail = { dataUrl: 'data:image/jpeg;base64,AQID', width: 120, height: 80 };
function deferred() {
  let resolve: (value: unknown) => void = () => {};
  const promise = new Promise<unknown>(release => { resolve = release; });
  return { promise, resolve };
}

describe('gallery selection', () => {
  it('combines kind and case-insensitive name or message search', () => {
    expect(filterMedia([photo, video], 'all', ' ảnh-đẹp ')).toEqual([photo]);
    expect(filterMedia([photo, video], 'video', '43')).toEqual([video]);
    expect(filterMedia([photo, video], 'image', '43')).toEqual([]);
  });
  it('keeps a visible selection and clears selection for empty results', () => {
    expect(selectedVisibleId([photo, video], video.id)).toBe(video.id);
    expect(selectedVisibleId([photo], video.id)).toBe(photo.id);
    expect(selectedVisibleId([], photo.id)).toBe('');
  });
});

describe('gallery thumbnail queue', () => {
  it('shares requests and caches the result between card and selected preview', async () => {
    const queue = new ThumbnailQueue(); const load = vi.fn(async () => thumbnail);
    queue.configure(load);
    const card = queue.request(photo);
    expect(queue.request(photo, true)).toBe(card);
    expect(await card).toEqual(thumbnail);
    expect(await queue.request(photo)).toEqual(thumbnail);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('allows at most two loads and promotes a queued selected item', async () => {
    const queue = new ThumbnailQueue(); const started: string[] = [];
    const gates = Array.from({ length: 4 }, deferred);
    const items = gates.map((_, index) => ({ ...photo, id: String(index) }));
    queue.configure(item => {
      started.push(item.id);
      return gates[Number(item.id)]?.promise || Promise.resolve(null);
    });
    const requests = items.map(item => queue.request(item));
    await vi.waitFor(() => expect(started).toEqual(['0', '1']));
    const selected = items[3]; if (!selected) throw new Error('Missing selected fixture');
    queue.request(selected, true);
    gates[0]?.resolve(thumbnail);
    await vi.waitFor(() => expect(started).toEqual(['0', '1', '3']));
    gates[1]?.resolve(thumbnail);
    await vi.waitFor(() => expect(started).toEqual(['0', '1', '3', '2']));
    for (const gate of gates) gate.resolve(thumbnail);
    expect(await Promise.all(requests)).toEqual(Array(4).fill(thumbnail));
  });
  it('drops queued jobs and stale results when a new scan replaces the source', async () => {
    const queue = new ThumbnailQueue(); const gate = deferred();
    const oldLoader = vi.fn(() => gate.promise); queue.configure(oldLoader);
    const first = queue.request(photo); const second = queue.request(video);
    const queued = queue.request({ ...photo, id: 'queued' });
    await vi.waitFor(() => expect(oldLoader).toHaveBeenCalledTimes(2));
    const freshLoader = vi.fn(async () => thumbnail); queue.configure(freshLoader);
    expect(await queued).toBeNull();
    const fresh = queue.request(photo); gate.resolve(thumbnail);
    expect(await first).toBeNull(); expect(await second).toBeNull();
    expect(await fresh).toEqual(thumbnail); expect(freshLoader).toHaveBeenCalledTimes(1);
  });
  it('returns a placeholder for malformed thumbnails and loader failures', async () => {
    const queue = new ThumbnailQueue();
    queue.configure(async () => ({ ...thumbnail, dataUrl: 'https://example.invalid/image.jpg' }));
    expect(await queue.request(photo)).toBeNull();
    queue.configure(async () => { throw new Error('disconnected'); });
    expect(await queue.request(photo)).toBeNull();
  });
  it('retries an unavailable thumbnail when the user selects it again', async () => {
    const queue = new ThumbnailQueue();
    const loader = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(thumbnail);
    queue.configure(loader);
    expect(await queue.request(photo)).toBeNull();
    expect(await queue.request(photo, true)).toEqual(thumbnail);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
