import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, preferences } from '../../src/shared/preferences';
import { validSnapshot, validUICommand } from '../../src/shared/ui-protocol';
import { imageDimensions, assertImageBudget } from '../../src/shared/image-budget';
import { aEligibility, eligibility } from '../../src/adapters/eligibility';
import type { Candidate } from '../../src/adapters/telegram';

describe('versioned preferences', () => {
  it('falls back for an unknown version and ignores injected fields', () => {
    expect(preferences({ version: 99, theme: 'dark' })).toEqual(DEFAULT_PREFERENCES);
    expect(preferences({ version: 1, theme: 'dark', view: 'list', density: 'compact', start: -1, descriptor: 'private', prefix: 'a'.repeat(200) })).toEqual({ ...DEFAULT_PREFERENCES, theme: 'dark', view: 'list', density: 'compact', prefix: 'a'.repeat(120) });
  });
  it('keeps only implemented enum settings and safe integer starts', () => {
    expect(preferences({ version: 1, theme: 'violet', view: 'tiles', thumbnail: 'huge', start: NaN, motion: false })).toEqual({ ...DEFAULT_PREFERENCES, motion: false });
    expect(preferences({ version: 1, start: 7, thumbnail: 'large' }).start).toBe(7);
  });
});
describe('metadata-only popup contract', () => {
  const snapshot = { sourceTab: 1, ready: true, scanning: false, running: false, status: 'Sẵn sàng', count: 1, images: 1, videos: 0, selected: 0, bytes: 0, total: 0, completed: 0, jobs: 0, items: [{ id: '1', name: 'photo.jpg', kind: 'image', checked: false, allowed: true }] };
  it('rejects malformed status and byte counters', () => {
    expect(validSnapshot(snapshot)).toBe(true);
    expect(validSnapshot({ ...snapshot, bytes: -1 })).toBe(false);
    expect(validSnapshot({ ...snapshot, status: 'a'.repeat(601) })).toBe(false);
    expect(validSnapshot({ ...snapshot, items: Array(13).fill(snapshot.items[0]) })).toBe(false);
    expect(validSnapshot({ ...snapshot, credential: 'must-not-relay' })).toBe(false);
  });
  it('rejects URLs as thumbnails and oversized file labels', () => {
    expect(validSnapshot({ ...snapshot, items: [{ ...snapshot.items[0], thumbnail: { dataUrl: 'https://other.invalid', width: 2, height: 2 } }] })).toBe(false);
    expect(validSnapshot({ ...snapshot, items: [{ ...snapshot.items[0], name: 'a'.repeat(161) }] })).toBe(false);
  });
  it('allows only UI selections/settings/cancel, never a download or arbitrary URL', () => {
    expect(validUICommand({ action: 'check', id: '1', checked: true })).toBe(true);
    expect(validUICommand({ action: 'settings' })).toBe(true);
    expect(validUICommand({ action: 'download', url: 'https://other.invalid' })).toBe(false);
    expect(validUICommand({ action: 'select', id: '1', url: 'https://other.invalid' })).toBe(false);
  });
});
describe('Web K eligibility and account binding', () => {
  afterEach(() => vi.unstubAllGlobals());
  function setup() {
    const message = { media: { document: { id: '1' } }, pFlags: {} };
    const root = { myId: 123, managers: { appMessagesManager: { getMessageByPeer: vi.fn(async () => message) } } };
    vi.stubGlobal('window', { rootScope: root });
    const candidate: Candidate = { scope: 'test', item: { id: '1', name: 'clip.mp4', kind: 'video', version: 'k', peerId: '1', messageId: '1' } };
    return { root, candidate, message };
  }
  it('allows media even when noforwards or missing canForward', async () => {
    const fixture = setup();
    Object.assign(fixture.message.pFlags, { noforwards: true });
    expect(await eligibility(fixture.candidate)).toBe('allowed');
  });
  it('rejects a same-page account transition', async () => {
    const fixture = setup();
    expect(await eligibility(fixture.candidate)).toBe('allowed');
    fixture.root.myId = 456;
    expect(await eligibility(fixture.candidate)).toBe('unknown');
  });
});
describe('encoded raster budget', () => {
  it('reads PNG dimensions and refuses an oversized decode before bitmap allocation', async () => {
    const data = new Uint8Array(24); data.set([137,80,78,71]); const view = new DataView(data.buffer);
    view.setUint32(16, 8000); view.setUint32(20, 8000);
    expect(imageDimensions(data)).toEqual({ width: 8000, height: 8000 });
    await expect(assertImageBudget(new Blob([data], { type: 'image/png' }))).rejects.toThrow('32 megapixel');
    view.setUint32(16, 800); view.setUint32(20, 600);
    await expect(assertImageBudget(new Blob([data]))).resolves.toEqual({ width: 800, height: 600 });
  });
  it('refuses malformed bytes instead of trusting the claimed MIME', async () => { await expect(assertImageBudget(new Blob(['not-a-photo'], { type: 'image/jpeg' }))).rejects.toThrow('Dữ liệu ảnh'); });
});
describe('Web A eligibility', () => {
  const state = { currentUserId: '10', chats: { byId: { '-1': { id: '-1', isProtected: true } } }, messages: { byChatId: { '-1': { byId: { '4': { id: 4, chatId: '-1', isForwardingAllowed: false, content: {} } } } } } };
  it('allows protected and private chat media', () => {
    expect(aEligibility(state, '-1', '4')).toBe('allowed');
    expect(aEligibility(state, '20', '5')).toBe('allowed');
  });
});
