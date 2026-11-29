import { chromium, expect, test, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

async function setupHistory(info: TestInfo, count = 80, version: 'k' | 'a' = 'k') {
  const extension = resolve('.output/chrome-mv3-fixture');
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), { channel: 'chromium', headless: true, serviceWorkers: 'block',
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  const video = await readFile(resolve('tests/fixtures/review.webm'));
  let photo = Buffer.alloc(0); const fileReads: number[] = []; const blocked: string[] = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:') { await route.continue(); return; }
    if (url.href === `https://web.telegram.org/${version}/`) {
      await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><meta charset="utf-8"><title>Synthetic history group</title><body data-peer-id="9001"><h1>History fixture with no media DOM nodes</h1></body></html>' }); return;
    }
    if (url.origin === 'https://web.telegram.org' && url.pathname.startsWith('/k/stream/')) {
      const descriptor = JSON.parse(decodeURIComponent(url.pathname.slice('/k/stream/'.length)));
      // Web K's stream worker requests document parts by docId, not photo variants.
      if (descriptor.location._ === 'inputPhotoFileLocation') { fileReads.push(-1); await route.abort('failed'); return; }
      const bytes = descriptor.location._ === 'inputPhotoFileLocation' ? photo : video;
      const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range || '');
      if (!range) { await route.fulfill({ status: 400 }); return; }
      const start = Number(range[1]); const end = Math.min(bytes.length - 1, Number(range[2])); fileReads.push(start);
      await route.fulfill({ status: 206, headers: { 'Content-Type': descriptor.mimeType, 'Content-Range': `bytes ${start}-${end}/${bytes.length}`, ETag: '"history-file"' }, body: bytes.subarray(start, end + 1) }); return;
    }
    blocked.push(url.href); await route.abort('blockedbyclient');
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const source = await context.newPage(); await source.goto(`https://web.telegram.org/${version}/`);
  const full = await source.evaluate(async ({ count, videoBytes }) => {
    const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 720;
    const drawing = canvas.getContext('2d'); if (!drawing) throw new Error('Canvas unavailable');
    const pixels = drawing.createImageData(960, 720); let seed = 7;
    for (let index = 0; index < pixels.data.length; index += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pixels.data[index] = seed & 255; pixels.data[index + 1] = seed >>> 8 & 255; pixels.data[index + 2] = seed >>> 16 & 255; pixels.data[index + 3] = 255;
    }
    drawing.putImageData(pixels, 0, 0);
    const full = await new Promise<Blob>(resolve => canvas.toBlob(blob => { if (blob) resolve(blob); }, 'image/jpeg', 0.92));
    canvas.width = 80; canvas.height = 60; drawing.fillStyle = '#16bda1'; drawing.fillRect(0, 0, 80, 60);
    const thumb = await new Promise<Blob>(resolve => canvas.toBlob(blob => { if (blob) resolve(blob); }, 'image/jpeg'));
    const ids = Array.from({ length: count }, (_, index) => 1000 - index);
    const state = window as unknown as {
      rootScope: unknown; appDownloadManager: unknown; historyCalls: number[]; historyFault: string; fullCalls: number; photoFault: string; cachedHistory: Record<number, unknown>;
    };
    state.historyCalls = []; state.historyFault = ''; state.fullCalls = 0; state.photoFault = '';
    state.cachedHistory = Object.fromEntries(ids.map(mid => [mid, { media: mid % 2 === 0 ? {
      photo: { _: 'photo', id: String(mid + 1000000), access_hash: 'synthetic', file_reference: [1, 2], dc_id: 1,
        sizes: [{ _: 'photoSize', type: 's', w: 80, h: 60, size: thumb.size }, { _: 'photoSizeProgressive', type: 'x', w: 960, h: 720, sizes: [1000, full.size] }] },
    } : { document: { _: 'document', id: String(mid + 1000000), size: videoBytes, mime_type: 'video/webm', access_hash: 'synthetic', file_reference: [1, 2], dc_id: 1,
      attributes: [{ _: 'documentAttributeFilename', file_name: `clip-${mid}.webm` }] } } }]));
    const archive = structuredClone(state.cachedHistory);
    state.rootScope = { myId: 12345, managers: { appMessagesManager: {
      async canForward(message: { pFlags?: { noforwards?: boolean } }) { return message.pFlags?.noforwards !== true; },
      async getHistory(options: { peerId: number; offsetId: number; limit: number; inputFilter: { _: string } }) {
        if (options.peerId !== 9001 || options.limit !== 50 || options.inputFilter._ !== 'inputMessagesFilterPhotoVideo') throw new Error('Wrong scoped history parameters');
        state.historyCalls.push(options.offsetId);
        if (state.historyFault) { state.historyFault = ''; throw new Error('Synthetic history failure'); }
        const start = options.offsetId ? ids.indexOf(options.offsetId) : 0;
        const history = ids.slice(start, start + options.limit);
        return { history, count: ids.length, isEnd: { top: start + history.length >= ids.length, bottom: start === 0 } };
      },
      async getMessageByPeer(peer: number, mid: number) { if (peer !== 9001) throw new Error('Wrong peer'); return state.cachedHistory[mid]; },
      async reloadMessage(peer: number, mid: number) { if (peer !== 9001) throw new Error('Wrong peer'); state.cachedHistory[mid] = archive[mid]; return archive[mid]; },
    } } };
    state.appDownloadManager = { async downloadMedia(options: { media: { id: string }; thumb?: { type?: string; size?: number } }) {
      if (options.thumb?.type === 's') return thumb;
      if (options.media.id !== '1001000' || options.thumb?.type !== 'x' || options.thumb.size !== full.size) throw new Error('Wrong full photo variant or progressive byte length');
      state.fullCalls++;
      if (state.photoFault === 'fetch') throw new TypeError('Failed to fetch');
      if (state.photoFault === 'truncated') return full.slice(0, full.size - 10, full.type);
      if (state.photoFault === 'corrupt') return new Blob([new Uint8Array(full.size)], { type: 'image/jpeg' });
      if (state.photoFault === 'mime') return new Blob([new Uint8Array(full.size)], { type: 'text/html' });
      return full;
    } };
    Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, value: { state: 'activated' } });
    return Array.from(new Uint8Array(await full.arrayBuffer()));
  }, { count, videoBytes: video.length });
  photo = Buffer.from(full);
  const manager = await context.newPage(); await manager.goto(`chrome-extension://${new URL(worker.url()).host}/manager.html`);
  await expect(manager.locator('#tabs option')).toHaveCount(1);
  return { context, source, manager, photo, fileReads, blocked };
}

test('history loads beyond 200 items without scrolling or media DOM and deduplicates overlapping pages', async ({ browserName: _browserName }, info) => {
  const fixture = await setupHistory(info, 230);
  try {
    expect(await fixture.source.locator('img, video').count()).toBe(0);
    await fixture.manager.locator('#scan-history').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(50);
    await fixture.manager.locator('.media-checkbox').first().check();
    const id = await fixture.manager.locator('.media-card').first().getAttribute('data-id');
    for (const count of [99, 148, 197, 230]) {
      await fixture.manager.locator('#history-next').click();
      await expect(fixture.manager.locator('.media-card')).toHaveCount(count);
      await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 1 mục');
    }
    await expect(fixture.manager.locator('#history-next')).toBeDisabled();
    expect(await fixture.manager.locator('.media-card').first().getAttribute('data-id')).toBe(id);
    expect(await fixture.manager.locator('.media-card').evaluateAll(cards => new Set(cards.map(card => (card as HTMLElement).dataset.id)).size)).toBe(230);
    expect(await fixture.source.evaluate(() => scrollY)).toBe(0);
    expect(fixture.fileReads).toEqual([]);
    expect(await fixture.source.evaluate(() => (window as unknown as { fullCalls: number }).fullCalls)).toBe(0);
    await fixture.manager.screenshot({ path: info.outputPath('history-pages.png'), fullPage: true });
    await fixture.source.evaluate(() => { delete (window as unknown as { cachedHistory: Record<number, unknown> }).cachedHistory[1000]; });
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    const saved = await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory(); const file = await (await root.getFileHandle('telegram-1000.jpg')).getFile();
      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      return { size: file.size, hash: Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('') };
    });
    expect(saved).toEqual({ size: fixture.photo.length, hash: createHash('sha256').update(fixture.photo).digest('hex') });
    expect(fixture.photo.length).toBeGreaterThan(256 * 1024);
    expect(fixture.fileReads).toEqual([]);
    expect(await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const bitmap = await createImageBitmap(await (await root.getFileHandle('telegram-1000.jpg')).getFile());
      const dimensions = [bitmap.width, bitmap.height]; bitmap.close(); return dimensions;
    })).toEqual([960, 720]);
  } finally { await fixture.context.close(); }
});

test('history page failure keeps old items and selections and retries the same cursor', async ({ browserName: _browserName }, info) => {
  const fixture = await setupHistory(info);
  try {
    await fixture.manager.locator('#scan-history').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(50);
    await fixture.manager.locator('.media-checkbox').first().check();
    await fixture.source.evaluate(() => { (window as unknown as { historyFault: string }).historyFault = 'fail'; });
    await fixture.manager.locator('#history-next').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('.media-card')).toHaveCount(50);
    await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 1 mục');
    await fixture.manager.locator('#history-next').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(80);
    expect(await fixture.source.evaluate(() => (window as unknown as { historyCalls: number[] }).historyCalls)).toEqual([0, 951, 951]);
  } finally { await fixture.context.close(); }
});

test('history thumbnails and video playback work for messages absent from the DOM', async ({ browserName: _browserName }, info) => {
  const fixture = await setupHistory(info, 3);
  try {
    await fixture.manager.locator('#scan-history').click();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    await expect(fixture.manager.locator('#preview-image')).toBeVisible();
    await fixture.manager.locator('.media-card[data-message-id="999"]').click();
    await fixture.manager.locator('#play-review').click();
    await expect.poll(() => fixture.manager.locator('#preview-video').evaluate(element => {
      const video = element as HTMLVideoElement; return video.currentTime > 0.1 && video.videoWidth > 0 && !video.paused;
    })).toBe(true);
    expect(await fixture.source.locator('img, video').count()).toBe(0);
    await fixture.manager.locator('#stop-review').click();
    await expect(fixture.manager.locator('#preview-video')).not.toHaveAttribute('src');
  } finally { await fixture.context.close(); }
});

test('history refuses another account or changed media instead of downloading stale identities', async ({ browserName: _browserName }, info) => {
  const fixture = await setupHistory(info);
  try {
    await fixture.manager.locator('#scan-history').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(50);
    await fixture.source.evaluate(() => {
      const state = window as unknown as { cachedHistory: Record<number, { media: { photo: { id: string } } }>; rootScope: { myId: number } };
      const photo = state.cachedHistory[1000]; if (photo) photo.media.photo.id = '999999';
    });
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    expect(fixture.fileReads).toEqual([]);
    await fixture.source.evaluate(() => { (window as unknown as { rootScope: { myId: number } }).rootScope.myId = 99999; });
    await fixture.manager.locator('#history-next').click();
    await expect(fixture.manager.locator('#status')).toContainText('tài khoản');
    expect(await fixture.source.evaluate(() => (window as unknown as { historyCalls: number[] }).historyCalls)).toEqual([0]);
  } finally { await fixture.context.close(); }
});

test('history shows an explicit Web K requirement on Web A', async ({ browserName: _browserName }, info) => {
  const fixture = await setupHistory(info, 3, 'a');
  try {
    await fixture.manager.locator('#scan-history').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#status')).toContainText('Web K');
    expect(await fixture.source.evaluate(() => (window as unknown as { historyCalls: number[] }).historyCalls)).toEqual([]);
  } finally { await fixture.context.close(); }
});

for (const fault of ['fetch', 'truncated', 'corrupt', 'mime'] as const) {
  test(`photo ${fault} fails without committing invalid bytes and can be retried`, async ({ browserName: _browserName }, info) => {
    const fixture = await setupHistory(info, 1);
    try {
      await fixture.manager.locator('#scan-history').click();
      await expect(fixture.manager.locator('.media-card')).toHaveCount(1);
      await fixture.source.evaluate(fault => { (window as unknown as { photoFault: string }).photoFault = fault; }, fault);
      await fixture.manager.locator('#fixture-save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
      await expect(fixture.manager.locator('#status')).toContainText('ảnh');
      expect(await fixture.manager.evaluate(async () => {
        const root = await navigator.storage.getDirectory(); return (await (await root.getFileHandle('telegram-1000.jpg')).getFile()).size;
      })).toBe(0);
      expect(fixture.fileReads).toEqual([]);
      await fixture.source.evaluate(() => { (window as unknown as { photoFault: string }).photoFault = ''; });
      await fixture.manager.locator('#fixture-save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
      expect(await fixture.manager.evaluate(async () => {
        const root = await navigator.storage.getDirectory(); const file = await (await root.getFileHandle('telegram-1000.jpg')).getFile();
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), value => value.toString(16).padStart(2, '0')).join('');
      })).toBe(createHash('sha256').update(fixture.photo).digest('hex'));
    } finally { await fixture.context.close(); }
  });
}

test('visible Web K photo saves the full message image instead of the DOM thumbnail Blob', async ({ browserName: _browserName }, info) => {
  const fixture = await setupHistory(info, 1);
  try {
    await fixture.source.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 30;
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => { if (blob) resolve(blob); }, 'image/jpeg'));
      const article = document.createElement('article'); article.dataset.mid = '1000';
      const image = document.createElement('img'); image.className = 'media-photo'; image.src = URL.createObjectURL(blob);
      article.append(image); document.body.append(article); await image.decode();
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(1);
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory(); const file = await (await root.getFileHandle('telegram-1000.jpg')).getFile();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), value => value.toString(16).padStart(2, '0')).join('');
    })).toBe(createHash('sha256').update(fixture.photo).digest('hex'));
    expect(fixture.fileReads).toEqual([]);
  } finally { await fixture.context.close(); }
});

test('a corrupt photo preserves an existing destination and an oversized photo starts no full download', async ({ browserName: _browserName }, info) => {
  const fixture = await setupHistory(info, 1);
  try {
    await fixture.manager.locator('#scan-history').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(1);
    await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle('kept.jpg', { create: true });
      const writer = await handle.createWritable(); await writer.write('existing-content'); await writer.close();
      Object.defineProperty(window, 'showSaveFilePicker', { value: async () => handle });
    });
    await fixture.source.evaluate(() => { (window as unknown as { photoFault: string }).photoFault = 'corrupt'; });
    await fixture.manager.locator('#save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    expect(await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory(); return (await (await root.getFileHandle('kept.jpg')).getFile()).text();
    })).toBe('existing-content');
    await fixture.source.evaluate(() => {
      const state = window as unknown as { photoFault: string; fullCalls: number; cachedHistory: Record<number, { media: { photo: { sizes: { type: string; sizes?: number[] }[] } } }> };
      state.photoFault = ''; state.fullCalls = 0;
      const photo = state.cachedHistory[1000]; const full = photo?.media.photo.sizes.find(size => size.type === 'x');
      if (!full) throw new Error('Full photo missing'); full.sizes = [1000, 16 * 1024 * 1024 + 1];
    });
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#status')).toContainText('16 MiB');
    expect(await fixture.source.evaluate(() => (window as unknown as { fullCalls: number }).fullCalls)).toBe(0);
    expect(fixture.fileReads).toEqual([]);
  } finally { await fixture.context.close(); }
});
