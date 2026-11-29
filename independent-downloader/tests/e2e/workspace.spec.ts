import { chromium, expect, test, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

async function setupUI(info: TestInfo, count = 8, slow = false) {
  const extension = resolve('.output/chrome-mv3-fixture');
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), { channel: 'chromium', headless: true, serviceWorkers: 'block', args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  const video = await readFile(resolve('tests/fixtures/review.webm')); const offsets: number[] = []; const blocked: string[] = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    if (url.href === 'https://web.telegram.org/k/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><meta charset="utf-8"><title>Authorized fixture group</title><body data-peer-id="9001"><h1>Authorized synthetic source</h1></body></html>' });
    if (url.origin === 'https://web.telegram.org' && url.pathname.startsWith('/k/stream/')) {
      const descriptor = JSON.parse(decodeURIComponent(url.pathname.slice('/k/stream/'.length)));
      if (descriptor.location._ !== 'inputDocumentFileLocation') throw new Error('Photo must use the full-image client');
      const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range || ''); if (!range) return route.fulfill({ status: 400 });
      const start = Number(range[1]); const end = Math.min(video.length - 1, Number(range[2])); offsets.push(start);
      if (slow && start > 0) await new Promise(resolve => setTimeout(resolve, 700));
      return route.fulfill({ status: 206, headers: { 'Content-Type': 'video/webm', 'Content-Range': `bytes ${start}-${end}/${video.length}`, ETag: '"workspace-fixture"' }, body: video.subarray(start, end + 1) });
    }
    if (!url.pathname.endsWith('favicon.ico')) blocked.push(url.href);
    await route.abort();
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker'); const base = `chrome-extension://${new URL(worker.url()).host}`;
  const source = await context.newPage(); await source.goto('https://web.telegram.org/k/');
  const full = await source.evaluate(async ({ count, videoSize }) => {
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
    const drawing = canvas.getContext('2d'); if (!drawing) throw new Error('Canvas missing');
    drawing.fillStyle = '#487ea2'; drawing.fillRect(0, 0, 640, 480); drawing.fillStyle = '#bbd3de'; drawing.fillRect(50, 60, 540, 360); drawing.fillStyle = '#61795e'; drawing.fillRect(50, 280, 540, 140);
    const photo = await new Promise<Blob>(resolve => canvas.toBlob(blob => { if (blob) resolve(blob); }, 'image/jpeg'));
    canvas.width = 80; canvas.height = 60; drawing.fillStyle = '#487ea2'; drawing.fillRect(0, 0, 80, 60);
    const thumbnail = await new Promise<Blob>(resolve => canvas.toBlob(blob => { if (blob) resolve(blob); }, 'image/jpeg'));
    const state = window as unknown as { rootScope: unknown; appDownloadManager: unknown; policy: string; fullCalls: number; messages: Record<number, unknown> };
    state.policy = 'allowed'; state.fullCalls = 0;
    const ids = Array.from({ length: count }, (_, index) => 20000 - index);
    state.messages = Object.fromEntries(ids.map(mid => [mid, { _: 'message', peerId: 9001, pFlags: {}, media: mid % 2 === 0 ? { photo: { _: 'photo', id: String(mid + 1000000), sizes: [{ _: 'photoSize', type: 's', w: 80, h: 60, size: thumbnail.size }, { _: 'photoSize', type: 'x', w: 640, h: 480, size: photo.size }] } } : { document: { _: 'document', id: String(mid + 1000000), access_hash: 'fixture', file_reference: [1,2], dc_id: 1, size: videoSize, mime_type: 'video/webm', file_name: `clip-${mid}.webm` } } }]));
    state.rootScope = { myId: 12345, managers: { appMessagesManager: {
      async canForward() { return state.policy === 'allowed' ? true : state.policy === 'denied' ? false : undefined; },
      async getMessageByPeer(peer: number, mid: number) { if (peer !== 9001) throw new Error('Wrong peer'); return state.messages[mid]; },
      async getHistory(options: { offsetId: number; limit: number; peerId: number }) {
        if (options.peerId !== 9001 || options.limit !== 50) throw new Error('Wrong history query');
        // Exercise the supported 200-ID album-expanded result size for long lists.
        const start = options.offsetId ? ids.indexOf(options.offsetId) + 1 : 0;
        return { history: ids.slice(start, start + 200), isEnd: { top: start + 200 >= ids.length } };
      },
    } } };
    state.appDownloadManager = { async downloadMedia(options: { thumb?: { type: string } }) { if (options.thumb?.type === 's') return thumbnail; state.fullCalls++; return photo; } };
    Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, value: { state: 'activated' } });
    return Array.from(new Uint8Array(await photo.arrayBuffer()));
  }, { count, videoSize: video.length });
  const manager = await context.newPage(); await manager.goto(`${base}/manager.html`); await expect(manager.locator('#tabs option')).toHaveCount(1);
  const scan = async () => { await manager.locator('#scan-history').click(); await expect(manager.locator('#status')).toHaveAttribute('data-state', 'ready'); };
  return { context, source, manager, scan, base, offsets, video, photo: Buffer.from(full), blocked };
}

test('themes, settings and grid/list persist without fetching original media', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info);
  try {
    await fixture.scan(); await fixture.manager.locator('.media-checkbox').first().check();
    await fixture.manager.locator('#view-list').click(); await expect(fixture.manager.locator('#media-grid')).toHaveAttribute('data-view', 'list');
    await fixture.manager.locator('#open-settings').click();
    await fixture.manager.locator('#setting-theme').selectOption('dark'); await fixture.manager.locator('#setting-thumbnail').selectOption('large');
    await fixture.manager.locator('#setting-motion').uncheck(); await fixture.manager.locator('#save-settings').click();
    await expect(fixture.manager.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 1 mục');
    await fixture.manager.screenshot({ path: info.outputPath('manager-dark-list.png'), fullPage: true });
    expect(fixture.offsets).toEqual([]); expect(await fixture.source.evaluate(() => (window as unknown as { fullCalls: number }).fullCalls)).toBe(0);
    await fixture.manager.reload(); await expect(fixture.manager.locator('#media-grid')).toHaveAttribute('data-view', 'list');
    await expect(fixture.manager.locator('html')).toHaveAttribute('data-theme', 'dark'); await expect(fixture.manager.locator('html')).toHaveAttribute('data-motion', 'off');
    await fixture.scan(); await fixture.manager.locator('#theme-toggle').click(); await expect(fixture.manager.locator('html')).toHaveAttribute('data-theme', 'light');
    await fixture.manager.screenshot({ path: info.outputPath('manager-light-list.png'), fullPage: true });
  } finally { await fixture.context.close(); }
});

test('library windowing keeps 5000 items with bounded cards, stable selection and keyboard navigation', async ({ browserName: _browserName }, info) => {
  test.setTimeout(120_000); const fixture = await setupUI(info, 5000);
  try {
    await fixture.scan(); await fixture.manager.locator('.media-checkbox').first().check();
    for (let page = 1; page < 25; page++) { await fixture.manager.locator('#history-next').click(); await expect(fixture.manager.locator('#gallery-scroll')).toHaveAttribute('data-total', String(Math.min(5000, (page + 1) * 200))); }
    await expect(fixture.manager.locator('#media-grid')).toHaveAttribute('data-virtual', 'true');
    expect(await fixture.manager.locator('.media-card').count()).toBeLessThan(100);
    await fixture.manager.locator('.media-card').first().focus(); await fixture.manager.keyboard.press('End');
    await expect(fixture.manager.locator('.media-card:focus')).toHaveAttribute('data-message-id', '15001');
    await fixture.manager.keyboard.press('Home'); await expect(fixture.manager.locator('.media-card:focus')).toHaveAttribute('data-message-id', '20000');
    await fixture.manager.locator('#view-list').click(); await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 1 mục');
    await fixture.manager.locator('#gallery-scroll').evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect(fixture.manager.locator('.media-card[data-message-id="15001"]')).toBeVisible();
    expect(await fixture.manager.locator('.media-card').count()).toBeLessThan(100);
    expect(fixture.offsets).toEqual([]); expect(await fixture.source.evaluate(() => (window as unknown as { fullCalls: number }).fullCalls)).toBe(0);
    await fixture.manager.screenshot({ path: info.outputPath('library-5000.png'), fullPage: true });
  } finally { await fixture.context.close(); }
});

test('protected noforwards media is allowed and account change blocks transfer until a new scan', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info, 2);
  try {
    await fixture.source.evaluate(() => {
      const state = window as unknown as { messages: Record<number, { pFlags?: Record<string, boolean> }> };
      for (const message of Object.values(state.messages)) message.pFlags = { noforwards: true };
    });
    await fixture.scan();
    await expect(fixture.manager.locator('.media-card').first()).toHaveAttribute('data-eligibility', 'allowed');
    await expect(fixture.manager.locator('#save')).toBeEnabled();
    await fixture.source.evaluate(() => { (window as unknown as { rootScope: { myId: number } }).rootScope.myId = 0; });
    await fixture.scan();
    await expect(fixture.manager.locator('.media-card').first()).toHaveAttribute('data-eligibility', 'unknown');
    await expect(fixture.manager.locator('#save')).toBeDisabled();
    expect(fixture.offsets).toEqual([]); expect(await fixture.source.evaluate(() => (window as unknown as { fullCalls: number }).fullCalls)).toBe(0);
    await fixture.source.evaluate(() => { (window as unknown as { rootScope: { myId: number } }).rootScope.myId = 12345; });
    await fixture.scan();
    await expect(fixture.manager.locator('#save')).toBeEnabled();
  } finally { await fixture.context.close(); }
});

test('account changed during transfer aborts the partial destination', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info, 2, true);
  try {
    await fixture.scan(); await fixture.manager.locator('.media-card[data-kind="video"]').click(); await fixture.manager.locator('#fixture-save').click();
    await expect.poll(() => fixture.offsets.length).toBeGreaterThan(1);
    await fixture.source.evaluate(() => { (window as unknown as { rootScope: { myId: number } }).rootScope.myId = 99999; });
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    expect(await fixture.manager.evaluate(async () => { const root = await navigator.storage.getDirectory(); return (await (await root.getFileHandle('clip-19999.webm')).getFile()).size; })).toBe(0);
  } finally { await fixture.context.close(); }
});

test('full image preview is on demand, releases its URL and download history records only closed files', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info, 1);
  try {
    await fixture.scan(); await fixture.manager.locator('#open-preview').click();
    expect(await fixture.source.evaluate(() => (window as unknown as { fullCalls: number }).fullCalls)).toBe(0);
    await fixture.manager.locator('#full-image').click(); await expect(fixture.manager.locator('#dialog-image')).toBeVisible();
    await expect(fixture.manager.locator('#dialog-preview-status')).toContainText('640 × 480');
    await fixture.manager.screenshot({ path: info.outputPath('full-image-dialog.png'), fullPage: true });
    await fixture.manager.locator('#preview-dialog [data-close-dialog]').click(); await expect(fixture.manager.locator('#dialog-image')).not.toHaveAttribute('src');
    await fixture.manager.locator('#fixture-save').click(); await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    const hash = await fixture.manager.evaluate(async () => { const root = await navigator.storage.getDirectory(); const file = await (await root.getFileHandle('telegram-20000.jpg')).getFile(); return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), value => value.toString(16).padStart(2,'0')).join(''); });
    expect(hash).toBe(createHash('sha256').update(fixture.photo).digest('hex'));
    await fixture.manager.locator('[data-page="history"]').click(); await expect(fixture.manager.locator('#session-history .download-row')).toHaveCount(1);
    await fixture.manager.locator('#clear-history').click(); await fixture.manager.locator('#confirm-no').click(); await expect(fixture.manager.locator('#session-history .download-row')).toHaveCount(1);
    await fixture.manager.locator('#clear-history').click(); await fixture.manager.locator('#confirm-yes').click(); await expect(fixture.manager.locator('#session-history .download-row')).toHaveCount(0);
  } finally { await fixture.context.close(); }
});

test('popup shares selection and live status and reuses the existing manager', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info, 8);
  try {
    await fixture.scan(); const popup = await fixture.context.newPage(); await popup.goto(`${fixture.base}/popup.html`);
    await expect(popup.locator('#popup-total')).toHaveText('8'); await expect(popup.locator('#popup-connection')).toHaveText('Đã kết nối Telegram Web');
    await popup.locator('.mini-check input').first().check(); await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 1 mục');
    await expect(popup.locator('#popup-selected')).toHaveText('1');
    await popup.locator('body').screenshot({ path: info.outputPath('popup-connected.png') });
    const managers = fixture.context.pages().filter(page => page.url().includes('/manager.html')).length;
    await popup.locator('#open').click(); expect(fixture.context.pages().filter(page => page.url().includes('/manager.html')).length).toBe(managers);
    await popup.close(); await fixture.manager.locator('#fixture-save').click(); await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    await fixture.manager.locator('[data-page="downloads"]').click(); await expect(fixture.manager.locator('#queue-list .download-row[data-state="completed"]')).toHaveCount(1);
    const reopened = await fixture.context.newPage(); await reopened.goto(`${fixture.base}/popup.html`); await expect(reopened.locator('#popup-task-status')).toContainText('1/1 file đã lưu');
    await fixture.manager.close(); await expect(reopened.locator('#popup-total')).toHaveText('—');
    expect(fixture.blocked).toEqual([]);
  } finally { await fixture.context.close(); }
});

test('responsive library keeps actions reachable and supports system theme and reduced motion', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info);
  try {
    await fixture.scan();
    for (const width of [1440,1024,820,768,390,320]) {
      await fixture.manager.setViewportSize({ width, height: 1000 });
      await expect.poll(() => fixture.manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await fixture.manager.screenshot({ path: info.outputPath(`manager-${width}.png`), fullPage: true });
    }
    await fixture.manager.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' }); await expect(fixture.manager.locator('html')).toHaveAttribute('data-theme','dark');
    await fixture.manager.locator('#open-settings').click(); await fixture.manager.locator('#setting-start').fill('0'); await fixture.manager.locator('#save-settings').click();
    await expect(fixture.manager.locator('#settings-error')).toHaveText('Số bắt đầu phải là số nguyên dương.');
    await fixture.manager.screenshot({ path: info.outputPath('settings-validation.png'), fullPage: true });
    await fixture.manager.keyboard.press('Escape'); await expect(fixture.manager.locator('#settings-dialog')).not.toBeVisible();
  } finally { await fixture.context.close(); }
});

test('an account change during HTTP backoff prevents a second range request', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info, 2); let requests = 0;
  try {
    await fixture.context.route('**/k/stream/**', async route => {
      requests++;
      await fixture.source.evaluate(() => { (window as unknown as { rootScope: { myId: number } }).rootScope.myId = 99999; });
      await route.fulfill({ status: 408, body: 'Synthetic timeout before account change' });
    });
    await fixture.scan(); await fixture.manager.locator('.media-card[data-kind="video"]').click(); await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    expect(requests).toBe(1);
    await expect(fixture.manager.locator('.media-card[data-kind="video"]')).toHaveAttribute('data-eligibility', 'unknown');
    await expect(fixture.manager.locator('#save')).toBeDisabled();
    expect(await fixture.manager.evaluate(async () => { const root = await navigator.storage.getDirectory(); return (await (await root.getFileHandle('clip-19999.webm')).getFile()).size; })).toBe(0);
  } finally { await fixture.context.close(); }
});

test('failed transfer retries through a fresh directory gesture and completed rows can be cleared without deleting files', async ({ browserName: _browserName }, info) => {
  const fixture = await setupUI(info, 2);
  try {
    let fail = true;
    await fixture.context.route('**/k/stream/**', async route => { if (fail) { fail = false; return route.fulfill({ status: 403, body: 'Synthetic unavailable source' }); } return route.fallback(); });
    await fixture.scan(); await fixture.manager.locator('.media-card[data-kind="video"]').click(); await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await fixture.manager.evaluate(() => { Object.defineProperty(window, 'showDirectoryPicker', { value: async function(this: unknown) { if (this !== window || !navigator.userActivation.isActive) throw new Error('Retry picker lost its gesture'); return navigator.storage.getDirectory(); } }); });
    await fixture.manager.locator('[data-page="downloads"]').click(); await fixture.manager.locator('#retry-failed').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    const saved = async () => fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory(); const file = await (await root.getFileHandle('clip-19999 (1).webm')).getFile();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), value => value.toString(16).padStart(2,'0')).join('');
    });
    expect(await saved()).toBe(createHash('sha256').update(fixture.video).digest('hex'));
    await fixture.manager.screenshot({ path: info.outputPath('downloads-completed.png'), fullPage: true });
    await fixture.manager.locator('#clear-completed').click(); await fixture.manager.locator('#confirm-yes').click();
    await expect(fixture.manager.locator('#queue-list .download-row')).toHaveCount(0);
    expect(await saved()).toBe(createHash('sha256').update(fixture.video).digest('hex'));
    await fixture.manager.locator('[data-page="history"]').click(); await expect(fixture.manager.locator('#session-history .download-row')).toHaveCount(1);
  } finally { await fixture.context.close(); }
});
