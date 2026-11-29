import { chromium, expect, test, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { CHUNK_BYTES } from '../../src/shared/protocol';

type Fault = 'retry' | 'forbidden' | 'range' | 'slow' | undefined;
interface Fixture { context: BrowserContext; source: Page; manager: Page; length: number; offsets: number[]; digest: string; blocked: string[] }

function bytes(start: number, length: number): Buffer {
  return Buffer.from(Uint8Array.from({ length }, (_, i) => ((start + i) * 31 ^ (start + i) >>> 8) & 255));
}

function html(version: 'a' | 'k', length: number): string {
  const data = version === 'k'
    ? `window.rootScope = {myId:12345,managers:{appMessagesManager:{async canForward(message){return window.fixtureProtected!==true && message?.pFlags?.noforwards!==true;},async getMessageByPeer(peer,mid){
        if(peer!==9001||!Number.isSafeInteger(mid)||mid<1) throw new Error('Wrong selected message identity or numeric types');
        return {media:{document:{id:'fixture',access_hash:'synthetic',file_reference:[1,2],dc_id:1,size:${length},mime_type:'video/mp4',file_name:'fixture.mp4'}}};
      }}}}; window.fixtureReady = Promise.resolve();`
    : `window.fixtureReady = new Promise((resolve,reject)=>{
        const request=indexedDB.open('tt-data',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('store');
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{const db=request.result;const tx=db.transaction('store','readwrite');
          tx.objectStore('store').put({currentUserId:'9001',chats:{byId:{'9001':{id:'9001',isProtected:false}}},messages:{byChatId:{'9001':{byId:{'42':{id:42,chatId:'9001',isForwardingAllowed:true,content:{video:{id:'fixture',fileName:'fixture.mp4'}}}}}}}},'tt-global-state');
          tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
        };
      });`;
  return `<!doctype html><html><head><title>Synthetic ${version.toUpperCase()} fixture</title></head><body data-peer-id="9001">
    <h1>Synthetic Telegram Web ${version.toUpperCase()} fixture</h1>
    <article data-mid="42" data-message-id="42"><video preload="none" data-file-name="fixture.mp4"></video></article>
    <script>Object.defineProperty(navigator.serviceWorker,'controller',{configurable:true,value:{state:'activated'}});${data}</script></body></html>`;
}

async function setup(info: TestInfo, version: 'a' | 'k', fault?: Fault, length = CHUNK_BYTES * 3 + 37): Promise<Fixture> {
  const extension = resolve('.output/chrome-mv3-fixture');
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    serviceWorkers: 'block',
  });
  const offsets: number[] = [];
  const blocked: string[] = [];
  let faulted = false;
  await context.route('**/*', async route => {
    const request = route.request();
    if (request.url().startsWith('chrome-extension://')) { await route.continue(); return; }
    const url = new URL(request.url());
    if (url.origin === 'https://web.telegram.org' && url.pathname === `/${version}/`) {
      await route.fulfill({ contentType: 'text/html', body: html(version, length) }); return;
    }
    if (url.origin === 'https://web.telegram.org' && (url.pathname.startsWith('/k/stream/') || url.pathname.startsWith('/a/progressive/'))) {
      const match = /^bytes=(\d+)-(\d+)$/.exec(request.headers().range || '');
      if (!match) { await route.fulfill({ status: 400, body: 'Missing range' }); return; }
      const start = Number(match[1]);
      const end = Math.min(length - 1, Number(match[2]));
      offsets.push(start);
      if (start === CHUNK_BYTES && fault && !faulted) {
        faulted = true;
        if (fault === 'slow') await new Promise(resolve => setTimeout(resolve, 750));
        if (fault === 'retry' || fault === 'forbidden') {
          await route.fulfill({ status: fault === 'retry' ? 408 : 403, body: 'Synthetic response failure' }); return;
        }
      }
      const rangeStart = fault === 'range' && start === CHUNK_BYTES ? start + 1 : start;
      await route.fulfill({ status: 206,
        headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${rangeStart}-${end}/${length}`, ETag: '"synthetic-fixture"' },
        body: bytes(start, end - start + 1),
      }); return;
    }
    blocked.push(request.url());
    await route.abort('blockedbyclient');
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  const source = await context.newPage();
  await source.goto(`https://web.telegram.org/${version}/`);
  await source.evaluate(async () => { await (window as unknown as { fixtureReady: Promise<void> }).fixtureReady; });
  const manager = await context.newPage();
  await manager.goto(`chrome-extension://${extensionId}/manager.html`);
  await expect(manager.locator('#tabs option')).toHaveCount(1);
  await manager.locator('#scan').click();
  await expect(manager.locator('#status')).toHaveAttribute('data-state', 'ready');
  await expect(manager.locator('#media-grid .media-card')).toHaveCount(1);
  return { context, source, manager, length, offsets, digest: createHash('sha256').update(bytes(0, length)).digest('hex'), blocked };
}

async function savedFile(page: Page) {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const file = await (await root.getFileHandle('fixture.mp4')).getFile();
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return { size: file.size, hash: [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('') };
  });
}

for (const version of ['a', 'k'] as const) {
  test(`Web ${version.toUpperCase()}: selected source -> page reader -> JSON transport -> real OPFS writer`, async ({ browserName: _browserName }, info) => {
    const fixture = await setup(info, version, 'retry');
    try {
      await fixture.manager.locator('#fixture-save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
      expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
      expect(fixture.offsets).toEqual([0, CHUNK_BYTES, CHUNK_BYTES, CHUNK_BYTES * 2, CHUNK_BYTES * 3]);
      expect(Number(await fixture.manager.locator('#metrics').getAttribute('data-peak-chunk'))).toBeLessThanOrEqual(CHUNK_BYTES);
      expect(fixture.blocked.filter(url => !url.endsWith('/favicon.ico'))).toEqual([]);
    } finally { await fixture.context.close(); }
  });
}

for (const fault of ['forbidden', 'range'] as const) {
  test(`does not complete a file after ${fault} response`, async ({ browserName: _browserName }, info) => {
    const fixture = await setup(info, 'k', fault);
    try {
      await fixture.manager.locator('#fixture-save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
      expect((await savedFile(fixture.manager)).size).toBe(0);
      expect(fixture.offsets).toEqual([0, CHUNK_BYTES]);
    } finally { await fixture.context.close(); }
  });
}

test('a larger file still uses one bounded chunk at a time', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', undefined, 16 * 1024 * 1024 + 17);
  try {
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed', { timeout: 45_000 });
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
    expect(Number(await fixture.manager.locator('#metrics').getAttribute('data-peak-chunk'))).toBe(CHUNK_BYTES);
    expect(fixture.offsets.length).toBe(65);
  } finally { await fixture.context.close(); }
});

test('cancelling a transfer does not publish the partial file', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', 'slow');
  try {
    await fixture.manager.locator('#fixture-save').click();
    await expect.poll(() => fixture.offsets.length).toBeGreaterThanOrEqual(2);
    await fixture.manager.locator('#cancel').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'cancelled');
    expect((await savedFile(fixture.manager)).size).toBe(0);
  } finally { await fixture.context.close(); }
});

test('reloading the manager marks the previous journal as interrupted', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', 'slow');
  try {
    await fixture.manager.locator('#fixture-save').click();
    await expect.poll(() => fixture.offsets.length).toBeGreaterThanOrEqual(2);
    await fixture.manager.reload();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'interrupted');
    expect((await savedFile(fixture.manager)).size).toBe(0);
  } finally { await fixture.context.close(); }
});

test('a stopped background worker does not own the in-flight transfer', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', 'slow');
  try {
    await fixture.manager.locator('#fixture-save').click();
    await expect.poll(() => fixture.offsets.length).toBeGreaterThanOrEqual(2);
    const cdp = await fixture.context.newCDPSession(fixture.manager);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await expect.poll(async () => {
      const { targetInfos } = await cdp.send('Target.getTargets');
      return targetInfos.some(target => target.type === 'service_worker' && target.url.startsWith(new URL(fixture.manager.url()).origin));
    }).toBe(false);
    await fixture.manager.locator('#status').waitFor({ state: 'visible' });
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
    await cdp.detach();
  } finally { await fixture.context.close(); }
});

test('the Save button acquires a handle during user activation before requesting media', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.manager.evaluate(() => {
      Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: async () => {
        if (!navigator.userActivation.isActive) throw new Error('Picker must start in a user gesture');
        const root = await navigator.storage.getDirectory();
        return root.getFileHandle('fixture.mp4', { create: true });
      } });
    });
    expect(fixture.offsets).toEqual([]);
    await fixture.manager.locator('#save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
  } finally { await fixture.context.close(); }
});

for (const name of ['AbortError', 'NotAllowedError'] as const) {
  test(`picker ${name} starts no source fetch`, async ({ browserName: _browserName }, info) => {
    const fixture = await setup(info, 'k');
    try {
      await fixture.manager.evaluate(errorName => {
        Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: async () => { throw new DOMException('Synthetic picker result', errorName); } });
      }, name);
      await fixture.manager.locator('#save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', name === 'AbortError' ? 'cancelled' : 'failed');
      expect(fixture.offsets).toEqual([]);
      await expect(fixture.manager.locator('#save')).toBeEnabled();
    } finally { await fixture.context.close(); }
  });
}

test('a simulated disk-full error aborts the writer and preserves the existing destination', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle('fixture.mp4', { create: true });
      const existing = await handle.createWritable();
      await existing.write(new Uint8Array([1, 9, 8, 4])); await existing.close();
      Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: async () => ({
        async createWritable() {
          const stream = await handle.createWritable();
          let writes = 0;
          return {
            async write(data: Uint8Array<ArrayBuffer>) {
              if (++writes === 2) throw new DOMException('Synthetic disk-full condition', 'QuotaExceededError');
              await stream.write(data);
            },
            close: () => stream.close(), abort: () => stream.abort(),
          };
        },
      }) });
    });
    await fixture.manager.locator('#save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#status')).toContainText('disk-full');
    expect(await savedFile(fixture.manager)).toEqual({ size: 4, hash: createHash('sha256').update(Buffer.from([1, 9, 8, 4])).digest('hex') });
    expect(fixture.offsets).toEqual([0, CHUNK_BYTES]);
  } finally { await fixture.context.close(); }
});

test('switching chats after scan rejects the stale selection without reading bytes', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.source.evaluate(() => { document.body.dataset.peerId = '9002'; });
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#status')).toContainText('changed');
    expect(fixture.offsets).toEqual([]);
    expect((await savedFile(fixture.manager)).size).toBe(0);
  } finally { await fixture.context.close(); }
});

test('DOM recycling during a transfer invalidates the selected message', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', 'slow');
  try {
    await fixture.manager.locator('#fixture-save').click();
    await expect.poll(() => fixture.offsets.length).toBeGreaterThanOrEqual(2);
    await fixture.source.evaluate(() => {
      const host = document.querySelector('article');
      if (!host) throw new Error('Missing synthetic message');
      host.dataset.mid = '43'; host.dataset.messageId = '43';
    });
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#status')).toContainText('changed');
    expect((await savedFile(fixture.manager)).size).toBe(0);
  } finally { await fixture.context.close(); }
});

test('closing the source tab aborts the partial destination', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', 'slow');
  try {
    await fixture.manager.locator('#fixture-save').click();
    await expect.poll(() => fixture.offsets.length).toBeGreaterThanOrEqual(2);
    await fixture.source.close();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#status')).toContainText('disconnected');
    expect((await savedFile(fixture.manager)).size).toBe(0);
  } finally { await fixture.context.close(); }
});

test('a K video represented by an image thumbnail resolves the numeric message document', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.source.evaluate(() => {
      const host = document.querySelector('article');
      if (!host) throw new Error('Missing synthetic message');
      host.classList.add('bubble', 'video');
      const thumbnail = document.createElement('img');
      thumbnail.className = 'media-photo';
      thumbnail.width = 120; thumbnail.height = 80;
      thumbnail.src = URL.createObjectURL(new Blob(['not-the-video'], { type: 'image/jpeg' }));
      host.replaceChildren(thumbnail);
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'ready');
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(1);
    await expect(fixture.manager.locator('#media-grid .media-card')).toContainText('Video');
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    const output = await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const file = await (await root.getFileHandle('telegram-42.mp4')).getFile();
      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      return { size: file.size, hash: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('') };
    });
    expect(output).toEqual({ size: fixture.length, hash: fixture.digest });
    expect(fixture.offsets).toEqual([0, CHUNK_BYTES, CHUNK_BYTES * 2, CHUNK_BYTES * 3]);
  } finally { await fixture.context.close(); }
});

test('K without a Service Worker uses the complete selected client Blob and preserves file bytes', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.source.evaluate(length => {
      Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, value: null });
      (window as unknown as { appDownloadManager: unknown }).appDownloadManager = {
        async downloadMedia(options: { media: { id: string } }) {
          if (options.media.id !== 'fixture') throw new Error('Unexpected selected document');
          const body = Uint8Array.from({ length }, (_, i) => (i * 31 ^ i >>> 8) & 255);
          return new Blob([body], { type: 'video/mp4' });
        },
      };
    }, fixture.length);
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
    expect(fixture.offsets).toEqual([]);
    await expect(fixture.manager.locator('#sink')).toContainText('Nguồn dự phòng');
  } finally { await fixture.context.close(); }
});

test('K without a Service Worker refuses oversized fallback before asking Telegram for a full Blob', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.source.evaluate(() => {
      Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, value: null });
      const state = window as unknown as { rootScope: { managers: { appMessagesManager: { getMessageByPeer: () => Promise<unknown> } } }; appDownloadManager: unknown; unexpectedDownload: boolean };
      state.rootScope.managers.appMessagesManager.getMessageByPeer = async () => ({ media: { document: { id: 'fixture', size: 16 * 1024 * 1024 + 1 } } });
      state.unexpectedDownload = false;
      state.appDownloadManager = { downloadMedia: async () => { state.unexpectedDownload = true; throw new Error('Must not request the oversized Blob'); } };
    });
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#status')).toContainText('16 MiB');
    expect(await fixture.source.evaluate(() => (window as unknown as { unexpectedDownload: boolean }).unexpectedDownload)).toBe(false);
    expect(fixture.offsets).toEqual([]);
  } finally { await fixture.context.close(); }
});

for (const fault of ['truncated', 'preview'] as const) {
  test(`K client fallback rejects a ${fault} Blob`, async ({ browserName: _browserName }, info) => {
    const fixture = await setup(info, 'k');
    try {
      await fixture.source.evaluate(({ length, fault }) => {
        Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, value: null });
        (window as unknown as { appDownloadManager: unknown }).appDownloadManager = {
          async downloadMedia() { return new Blob([new Uint8Array(fault === 'truncated' ? length - 1 : length)], { type: fault === 'preview' ? 'image/jpeg' : 'video/mp4' }); },
        };
      }, { length: fixture.length, fault });
      await fixture.manager.locator('#fixture-save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
      expect((await savedFile(fixture.manager)).size).toBe(0);
      expect(fixture.offsets).toEqual([]);
    } finally { await fixture.context.close(); }
  });
}

test('an inactive chat header before the current chat does not hide the current media', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.source.evaluate(() => {
      const message = document.querySelector('article');
      if (!message) throw new Error('Missing synthetic message');
      document.body.removeAttribute('data-peer-id');
      const column = document.createElement('div'); column.id = 'column-center';
      const inactive = document.createElement('div'); inactive.className = 'chat';
      inactive.innerHTML = '<div class="chat-info"><span data-peer-id="9002"></span></div><article data-mid="99" data-peer-id="9002"><video></video></article>';
      const active = document.createElement('div'); active.className = 'chat active';
      active.innerHTML = '<div class="chat-info"><span data-peer-id="9001"></span></div>';
      active.append(message); column.append(inactive, active); document.body.append(column);
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'ready');
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(1);
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
  } finally { await fixture.context.close(); }
});

test('the manager honors an opener tab hint with two identically titled Telegram tabs', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    const blank = await fixture.context.newPage();
    await blank.goto('https://web.telegram.org/k/#empty');
    await blank.evaluate(() => { document.querySelector('article')?.remove(); });
    const sourceId = await fixture.manager.evaluate(async () => {
      const api = (window as unknown as { chrome: typeof import('wxt/browser').browser }).chrome;
      const sources = await api.tabs.query({ url: 'https://web.telegram.org/*', currentWindow: true });
      const wanted = sources.find(tab => tab.url === 'https://web.telegram.org/k/');
      const empty = sources.find(tab => tab.url?.endsWith('#empty'));
      if (wanted?.id === undefined || empty?.id === undefined) throw new Error('Missing synthetic tabs');
      await api.tabs.move(empty.id, { index: 0 });
      return wanted.id;
    });
    const url = new URL(fixture.manager.url());
    url.searchParams.set('sourceTab', String(sourceId)); url.searchParams.set('scan', '1');
    await fixture.manager.goto(url.href);
    await expect(fixture.manager.locator('#tabs')).toHaveValue(String(sourceId));
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'ready');
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(1);
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
  } finally { await fixture.context.close(); }
});

test('an empty scan explains how to find the selected source tab', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.source.evaluate(() => { document.querySelector('article')?.remove(); });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'empty');
    await expect(fixture.manager.locator('#status')).toContainText('Đến tab Telegram');
    await expect(fixture.manager.locator('#save')).toBeDisabled();
  } finally { await fixture.context.close(); }
});

async function previewPhotos(source: Page, video = false) {
  await source.evaluate(async video => {
    const first = document.querySelector('article');
    if (!first) throw new Error('Missing synthetic message');
    const photo = async (color: string) => {
      const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 900;
      const context = canvas.getContext('2d'); if (!context) throw new Error('Missing canvas context');
      context.fillStyle = color; context.fillRect(0, 0, canvas.width, canvas.height);
      const image = new Image(); image.className = 'media-photo'; image.width = 160; image.height = 90;
      image.src = canvas.toDataURL('image/png'); await image.decode(); return image;
    };
    first.replaceChildren(await photo('#e61e1e'));
    if (video) first.classList.add('bubble', 'video');
    else {
      const second = document.createElement('article'); second.dataset.mid = '43'; second.dataset.messageId = '43';
      second.append(await photo('#1e3ce6')); document.body.append(second);
    }
  }, video);
}

async function previewPixel(manager: Page): Promise<number[]> {
  return manager.evaluate(() => {
    const image = document.querySelector<HTMLImageElement>('#preview-image');
    if (!image) throw new Error('Missing preview image');
    const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1;
    const context = canvas.getContext('2d'); if (!context) throw new Error('Missing canvas context');
    context.drawImage(image, 0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  });
}

test('changing the selected photo displays that photo at bounded thumbnail dimensions', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source);
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(2);
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    const red = await previewPixel(fixture.manager); expect(red[0]).toBeGreaterThan(200); expect(red[2]).toBeLessThan(60);
    const dimensions = await fixture.manager.locator('#preview-image').evaluate(image => ({ width: (image as HTMLImageElement).naturalWidth, height: (image as HTMLImageElement).naturalHeight }));
    expect(dimensions).toEqual({ width: 480, height: 270 });
    const old = await fixture.manager.locator('#preview-image').getAttribute('src');
    await fixture.manager.locator('#media-grid .media-card').nth(1).click();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    await expect(fixture.manager.locator('#preview-image')).not.toHaveAttribute('src', old || '');
    const blue = await previewPixel(fixture.manager); expect(blue[2]).toBeGreaterThan(200); expect(blue[0]).toBeLessThan(60);
    await expect(fixture.manager.locator('#preview-title')).toContainText('43');
    expect(fixture.offsets).toEqual([]);
    expect(await fixture.manager.evaluate(async () => {
      const api = (window as unknown as { chrome: typeof import('wxt/browser').browser }).chrome;
      return JSON.stringify(await api.storage.local.get(null)).includes('data:image/');
    })).toBe(false);
    await fixture.manager.screenshot({ path: info.outputPath('selected-photo-preview.png'), fullPage: true });
  } finally { await fixture.context.close(); }
});

test('a video uses its existing thumbnail without requesting the full document', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source, true);
    await fixture.source.evaluate(() => {
      const state = window as unknown as { appDownloadManager: unknown; previewRequestedDocument: boolean };
      state.previewRequestedDocument = false;
      state.appDownloadManager = { async downloadMedia() { state.previewRequestedDocument = true; throw new Error('Preview must not download the full document'); } };
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    await expect(fixture.manager.locator('#preview-kind')).toHaveText('Video');
    await expect(fixture.manager.locator('#preview-image')).toHaveAttribute('alt', /video/);
    expect(await fixture.source.evaluate(() => (window as unknown as { previewRequestedDocument: boolean }).previewRequestedDocument)).toBe(false);
    expect(fixture.offsets).toEqual([]);
  } finally { await fixture.context.close(); }
});

test('a source without a loaded thumbnail keeps download available', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'unavailable');
    await expect(fixture.manager.locator('#preview-image')).toBeHidden();
    await expect(fixture.manager.locator('#save')).toBeEnabled();
    expect(fixture.offsets).toEqual([]);
  } finally { await fixture.context.close(); }
});

test('an empty rescan clears the previously selected photo', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source);
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    await fixture.source.evaluate(() => { document.querySelectorAll('article').forEach(element => { element.remove(); }); });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'empty');
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'empty');
    await expect(fixture.manager.locator('#preview-image')).not.toHaveAttribute('src');
  } finally { await fixture.context.close(); }
});

test('disconnecting the source clears its thumbnail and disables download', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source);
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    await fixture.source.close();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'empty');
    await expect(fixture.manager.locator('#preview-status')).toContainText('mất kết nối');
    await expect(fixture.manager.locator('#save')).toBeDisabled();
    await expect(fixture.manager.locator('#preview-image')).not.toHaveAttribute('src');
    await expect(fixture.manager.locator('#status-panel')).toHaveAttribute('data-state', 'failed');
    await fixture.manager.screenshot({ path: info.outputPath('connection-banner.png'), fullPage: true });
    await fixture.manager.setViewportSize({ width: 390, height: 844 });
    expect(await fixture.manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await fixture.manager.screenshot({ path: info.outputPath('connection-banner-narrow.png'), fullPage: true });
  } finally { await fixture.context.close(); }
});

for (const playerFirst of [false, true]) {
  test(`K poster and player produce one downloadable video, player first: ${playerFirst}`, async ({ browserName: _browserName }, info) => {
    const fixture = await setup(info, 'k');
    try {
      await previewPhotos(fixture.source, true);
      await fixture.source.evaluate(playerFirst => {
        const host = document.querySelector('article');
        const poster = host?.querySelector('img');
        if (!host || !poster) throw new Error('Missing synthetic poster');
        poster.setAttribute('data-file-name', 'fixture.mp4');
        const player = document.createElement('video'); player.preload = 'none';
        player.src = URL.createObjectURL(new Blob(['not-a-downloadable-video'], { type: 'video/mp4' }));
        if (playerFirst) host.prepend(player); else host.append(player);
      }, playerFirst);
      await fixture.manager.locator('#scan').click();
      await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(1);
      await expect(fixture.manager.locator('#media-grid .media-card')).toContainText('Video');
      await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
      await fixture.manager.locator('#fixture-save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
      expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
    } finally { await fixture.context.close(); }
  });
}

test('A poster and player in one attachment produce one media item', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'a');
  try {
    await previewPhotos(fixture.source, true);
    await fixture.source.evaluate(() => {
      const host = document.querySelector('article'); const poster = host?.querySelector('img');
      if (!host || !poster) throw new Error('Missing synthetic poster');
      poster.className = 'full-media'; poster.setAttribute('data-file-name', 'fixture.mp4');
      const attachment = document.createElement('div'); attachment.className = 'attachment';
      attachment.append(poster, document.createElement('video')); host.replaceChildren(attachment);
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(1);
    await expect(fixture.manager.locator('#media-grid .media-card')).toContainText('Video');
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
  } finally { await fixture.context.close(); }
});

test('distinct album slots remain separate while each poster and player is merged', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source, true);
    await fixture.source.evaluate(() => {
      const host = document.querySelector('article'); const poster = host?.querySelector('img');
      if (!host || !poster) throw new Error('Missing synthetic poster');
      host.replaceChildren();
      for (const index of [1, 2]) {
        const slot = document.createElement('div'); slot.className = 'album-item video';
        slot.dataset.mediaId = String(index);
        const image = poster.cloneNode() as HTMLImageElement;
        slot.append(image, document.createElement('video')); host.append(slot);
      }
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(2);
    await expect(fixture.manager.locator('#media-grid .media-card').nth(0)).toContainText('Video');
    await expect(fixture.manager.locator('#media-grid .media-card').nth(1)).toContainText('Video');
    expect(fixture.offsets).toEqual([]);
  } finally { await fixture.context.close(); }
});

test('two different photos in the same message are not collapsed', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source);
    await fixture.source.evaluate(() => {
      const messages = document.querySelectorAll('article');
      const first = messages[0]; const second = messages[1]; const image = second?.querySelector('img');
      if (!first || !second || !image) throw new Error('Missing synthetic photos');
      first.append(image); second.remove();
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(2);
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    const red = await previewPixel(fixture.manager); expect(red[0]).toBeGreaterThan(200);
    await fixture.manager.locator('#media-grid .media-card').nth(1).click();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'ready');
    const blue = await previewPixel(fixture.manager); expect(blue[2]).toBeGreaterThan(200);
  } finally { await fixture.context.close(); }
});

test('the same video shown in different messages remains separate', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source, true);
    await fixture.source.evaluate(() => {
      const original = document.querySelector('article'); if (!original) throw new Error('Missing synthetic message');
      original.append(document.createElement('video'));
      const copy = original.cloneNode(true) as HTMLElement; copy.dataset.mid = '43'; copy.dataset.messageId = '43';
      document.body.append(copy);
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#media-grid .media-card')).toHaveCount(2);
    await expect(fixture.manager.locator('#media-grid .media-card').nth(0)).toContainText('42');
    await expect(fixture.manager.locator('#media-grid .media-card').nth(1)).toContainText('43');
  } finally { await fixture.context.close(); }
});

test('gallery filters and search update selection without fetching media bytes', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source);
    await fixture.source.evaluate(() => {
      const second = document.querySelectorAll('article')[1];
      second?.classList.add('bubble', 'video');
    });
    await fixture.manager.locator('#scan').click();
    const cards = fixture.manager.locator('#media-grid .media-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.locator('img')).toHaveCount(2);
    await expect(cards.first()).toHaveAttribute('data-thumbnail', 'ready');
    await fixture.manager.locator('#media-filters [data-kind="video"]').click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute('data-kind', 'video');
    await expect(fixture.manager.locator('#preview-title')).toContainText('43');
    await fixture.manager.locator('#media-search').fill('42');
    await expect(cards).toHaveCount(0);
    await expect(fixture.manager.locator('#save')).toBeDisabled();
    await expect(fixture.manager.locator('#preview')).toHaveAttribute('data-state', 'empty');
    await expect(fixture.manager.locator('#library-empty')).toBeVisible();
    await fixture.manager.locator('#media-filters [data-kind="all"]').click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute('data-message-id', '42');
    await expect(fixture.manager.locator('#save')).toBeEnabled();
    await fixture.manager.locator('#media-search').fill('');
    await expect(cards).toHaveCount(2);
    await expect(fixture.manager.locator('#library-summary')).toHaveText('2 / 2 mục');
    expect(fixture.offsets).toEqual([]);
  } finally { await fixture.context.close(); }
});

test('clicking a gallery card downloads that message rather than the first card', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.source.evaluate(() => {
      const original = document.querySelector('article'); if (!original) throw new Error('Missing fixture');
      const other = original.cloneNode(true) as HTMLElement;
      other.dataset.mid = '43'; other.dataset.messageId = '43';
      other.querySelector('video')?.setAttribute('data-file-name', 'other.mp4');
      original.before(other);
    });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(2);
    await expect(fixture.manager.locator('.media-card').first()).toHaveAttribute('aria-pressed', 'true');
    await fixture.manager.locator('.media-card[data-message-id="42"]').click();
    await expect(fixture.manager.locator('.media-card').first()).toHaveAttribute('aria-pressed', 'false');
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
  } finally { await fixture.context.close(); }
});

test('gallery uses desktop width and stacks without overflow on a narrow screen', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source);
    await fixture.source.evaluate(() => {
      const original = document.querySelector('article'); if (!original) throw new Error('Missing fixture');
      for (let id = 44; id < 74; id++) {
        const copy = original.cloneNode(true) as HTMLElement;
        copy.dataset.mid = String(id); copy.dataset.messageId = String(id);
        if (id % 3 === 0) copy.classList.add('bubble', 'video');
        document.body.append(copy);
      }
    });
    await fixture.manager.setViewportSize({ width: 1600, height: 1000 });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('.media-card')).toHaveCount(32);
    await expect(fixture.manager.locator('.media-card').first()).toHaveAttribute('data-thumbnail', 'ready');
    const library = await fixture.manager.locator('.library-panel').boundingBox();
    const details = await fixture.manager.locator('.detail-column').boundingBox();
    const main = await fixture.manager.locator('main').boundingBox();
    expect(main?.width).toBeGreaterThanOrEqual(1400);
    expect((library?.x || 0) + (library?.width || 0)).toBeLessThan(details?.x || 0);
    const banner = await fixture.manager.locator('#status-panel').boundingBox();
    expect(banner?.width).toBe((await fixture.manager.locator('.source-panel').boundingBox())?.width);
    expect((banner?.y || 0) + (banner?.height || 0)).toBeLessThan(library?.y || 0);
    await fixture.manager.screenshot({ path: info.outputPath('gallery-wide.png'), fullPage: true });
    await fixture.manager.setViewportSize({ width: 390, height: 844 });
    expect(await fixture.manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const narrowLibrary = await fixture.manager.locator('.library-panel').boundingBox();
    const narrowDetails = await fixture.manager.locator('.detail-column').boundingBox();
    expect(narrowDetails?.y || 0).toBeGreaterThan((narrowLibrary?.y || 0) + (narrowLibrary?.height || 0));
    await fixture.manager.locator('.media-card').nth(1).click();
    await expect(fixture.manager.locator('#preview-title')).toContainText('43');
    await fixture.manager.screenshot({ path: info.outputPath('gallery-narrow.png'), fullPage: true });
    expect(fixture.offsets).toEqual([]);
  } finally { await fixture.context.close(); }
});

async function batchVideos(fixture: Fixture, allowSecond = true) {
  await fixture.source.evaluate(allowSecond => {
    const original = document.querySelector('article'); if (!original) throw new Error('Missing fixture');
    for (const id of [43, 44]) {
      const copy = original.cloneNode(true) as HTMLElement;
      copy.dataset.mid = String(id); copy.dataset.messageId = String(id); document.body.append(copy);
    }
    const state = window as unknown as { rootScope: { managers: { appMessagesManager: { getMessageByPeer: (peer: number, mid: number) => Promise<unknown> } } } };
    const messages = state.rootScope.managers.appMessagesManager;
    const originalGet = messages.getMessageByPeer.bind(messages);
    messages.getMessageByPeer = async (peer, mid) => {
      if (!allowSecond && mid === 43) throw new Error('Synthetic second file unavailable');
      return originalGet(peer, 42);
    };
  }, allowSecond);
  await fixture.manager.locator('#scan').click();
  await expect(fixture.manager.locator('.media-checkbox')).toHaveCount(3);
}

async function directoryPicker(manager: Page) {
  await manager.evaluate(() => {
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async function(this: unknown, options: { mode: string }) {
      if (this !== window || !navigator.userActivation.isActive || options.mode !== 'readwrite') throw new Error('Directory picker must preserve user activation, receiver and write mode');
      return navigator.storage.getDirectory();
    } });
  });
}

async function directoryFiles(manager: Page) {
  return manager.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const result: Record<string, { size: number; hash: string }> = {};
    for await (const [name, handle] of root.entries()) {
      if (handle.kind !== 'file') continue;
      const file = await (handle as FileSystemFileHandle).getFile();
      const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      result[name] = { size: file.size, hash: Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('') };
    }
    return result;
  });
}

test('batch selection survives filters, selects only visible results and clears on rescan', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await previewPhotos(fixture.source);
    await fixture.source.evaluate(() => { document.querySelectorAll('article')[1]?.classList.add('bubble', 'video'); });
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#batch-save')).toBeDisabled();
    await fixture.manager.locator('#media-filters [data-kind="image"]').click();
    await fixture.manager.locator('#select-visible').click();
    await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 1 mục');
    await fixture.manager.locator('#media-filters [data-kind="video"]').click();
    await expect(fixture.manager.locator('.media-checkbox')).not.toBeChecked();
    await fixture.manager.locator('.media-checkbox').check();
    await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 2 mục');
    await fixture.manager.locator('#media-search').fill('no-match');
    await expect(fixture.manager.locator('#select-visible')).toBeDisabled();
    await expect(fixture.manager.locator('#batch-save')).toBeEnabled();
    await fixture.manager.locator('#clear-selection').click();
    await expect(fixture.manager.locator('#batch-save')).toBeDisabled();
    await fixture.manager.locator('#media-search').fill('');
    await fixture.manager.locator('#select-visible').click();
    await fixture.manager.locator('#scan').click();
    await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 0 mục');
    expect(fixture.offsets).toEqual([]);
  } finally { await fixture.context.close(); }
});

test('batch writes selected photos and videos sequentially and preserves existing duplicate names', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await batchVideos(fixture);
    const photo = await fixture.source.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 20; canvas.height = 20;
      const context = canvas.getContext('2d'); if (!context) throw new Error('Missing canvas');
      context.fillStyle = '#1e3ce6'; context.fillRect(0, 0, 20, 20);
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => { if (blob) resolve(blob); }, 'image/jpeg'));
      const original = document.querySelectorAll('article')[2]; if (!original) throw new Error('Missing third message');
      const image = document.createElement('img'); image.className = 'media-photo'; image.src = URL.createObjectURL(blob);
      image.dataset.fileName = 'photo.jpg'; original.replaceChildren(image); await image.decode();
      const state = window as unknown as { appDownloadManager: unknown; rootScope: { managers: { appMessagesManager: { getMessageByPeer: (peer: number, mid: number) => Promise<unknown> } } } };
      const messages = state.rootScope.managers.appMessagesManager; const originalGet = messages.getMessageByPeer.bind(messages);
      messages.getMessageByPeer = async (peer, mid) => mid === 44 ? { media: { photo: {
        _: 'photo', id: '44', sizes: [{ _: 'photoSize', type: 'x', size: blob.size, w: 20, h: 20 }],
      } } } : originalGet(peer, mid);
      state.appDownloadManager = { async downloadMedia(options: { media: { id: string }; thumb?: { type: string } }) {
        if (options.media.id !== '44' || options.thumb?.type !== 'x') throw new Error('Wrong selected batch photo');
        return blob;
      } };
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    });
    await fixture.manager.locator('#scan').click();
    await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const stream = await (await root.getFileHandle('fixture.mp4', { create: true })).createWritable();
      await stream.write('existing-file'); await stream.close();
    });
    await directoryPicker(fixture.manager);
    await fixture.manager.locator('#select-visible').click();
    await fixture.manager.screenshot({ path: info.outputPath('batch-selection.png'), fullPage: true });
    await fixture.manager.locator('#batch-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    await expect(fixture.manager.locator('#batch-results [data-state="completed"]')).toHaveCount(3);
    await expect(fixture.manager.locator('#batch-summary')).toHaveText('Đã lưu 3 / 3 file');
    await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 0 mục');
    expect(await directoryFiles(fixture.manager)).toEqual({
      'fixture.mp4': { size: 13, hash: createHash('sha256').update('existing-file').digest('hex') },
      'fixture (1).mp4': { size: fixture.length, hash: fixture.digest },
      'fixture (2).mp4': { size: fixture.length, hash: fixture.digest },
      'photo.jpg': { size: photo.length, hash: createHash('sha256').update(Buffer.from(photo)).digest('hex') },
    });
    expect(fixture.offsets).toEqual([0, CHUNK_BYTES, CHUNK_BYTES * 2, CHUNK_BYTES * 3, 0, CHUNK_BYTES, CHUNK_BYTES * 2, CHUNK_BYTES * 3]);
  } finally { await fixture.context.close(); }
});

for (const errorName of ['AbortError', 'NotAllowedError'] as const) {
  test(`batch directory picker ${errorName} starts no file or source transfer`, async ({ browserName: _browserName }, info) => {
    const fixture = await setup(info, 'k');
    try {
      await fixture.manager.evaluate(name => {
        Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => { throw new DOMException('Synthetic picker result', name); } });
      }, errorName);
      await fixture.manager.locator('#select-visible').click();
      await fixture.manager.locator('#batch-save').click();
      await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', errorName === 'AbortError' ? 'cancelled' : 'failed');
      expect(fixture.offsets).toEqual([]); expect(await directoryFiles(fixture.manager)).toEqual({});
      await expect(fixture.manager.locator('.media-checkbox')).toBeChecked();
    } finally { await fixture.context.close(); }
  });
}

test('a failed batch stops before later files and keeps already completed files', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await batchVideos(fixture); await directoryPicker(fixture.manager);
    await fixture.manager.locator('#select-visible').click();
    await fixture.source.evaluate(() => {
      const manager = (window as unknown as { rootScope: { managers: { appMessagesManager: { getMessageByPeer: (peer: number, mid: number) => Promise<unknown> } } } }).rootScope.managers.appMessagesManager;
      const original = manager.getMessageByPeer.bind(manager);
      manager.getMessageByPeer = async (peer, mid) => { if (mid === 43) throw new Error('Synthetic second file disappeared after scan'); return original(peer, mid); };
    });
    await fixture.manager.locator('#batch-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#batch-summary')).toContainText('Đã lưu 1 / 3 file');
    await expect(fixture.manager.locator('#batch-results [data-state="completed"]')).toHaveCount(1);
    await expect(fixture.manager.locator('#batch-results [data-state="failed"]')).toHaveCount(1);
    await expect(fixture.manager.locator('#batch-results [data-state="pending"]')).toHaveCount(1);
    expect(await directoryFiles(fixture.manager)).toEqual({
      'fixture.mp4': { size: fixture.length, hash: fixture.digest },
      'fixture (1).mp4': { size: 0, hash: createHash('sha256').update('').digest('hex') },
    });
    await expect(fixture.manager.locator('#selection-count')).toHaveText('Đã chọn 2 mục');
  } finally { await fixture.context.close(); }
});

test('cancelling a batch aborts the current file and does not start the next item', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', 'slow');
  try {
    await batchVideos(fixture); await directoryPicker(fixture.manager);
    await fixture.manager.locator('#select-visible').click(); await fixture.manager.locator('#batch-save').click();
    await expect.poll(() => fixture.offsets.length).toBe(2);
    await expect(fixture.manager.locator('.media-checkbox').first()).toBeDisabled();
    await expect(fixture.manager.locator('#scan')).toBeDisabled();
    await fixture.manager.locator('#cancel').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'cancelled');
    await expect(fixture.manager.locator('#batch-summary')).toContainText('Đã lưu 0 / 3 file');
    await expect(fixture.manager.locator('#batch-results [data-state="pending"]')).toHaveCount(2);
    expect((await savedFile(fixture.manager)).size).toBe(0);
    expect(fixture.offsets).toEqual([0, CHUNK_BYTES]);
    expect(Object.keys(await directoryFiles(fixture.manager))).toEqual(['fixture.mp4']);
  } finally { await fixture.context.close(); }
});

test('private video relay serves byte ranges to the native extension player', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    const result = await fixture.manager.evaluate(async () => {
      const api = (window as unknown as { chrome: typeof import('wxt/browser').browser }).chrome;
      const port = api.runtime.connect({ name: 'independent-video-review' });
      const token = crypto.randomUUID();
      const ready = new Promise<void>(resolve => {
        port.onMessage.addListener(message => {
          if (message.action === 'ready') resolve();
          if (message.action === 'read') {
            const count = Math.min(message.length, 1000 - message.offset);
            const bytes = Uint8Array.from({ length: count }, (_, index) => (message.offset + index) % 255);
            port.postMessage({ id: message.id, ok: true, value: { offset: message.offset, total: 1000, nextOffset: message.offset + count, base64: btoa(String.fromCharCode(...bytes)) } });
          }
        });
      });
      port.postMessage({ action: 'register', token, info: { total: 1000, mime: 'video/mp4', sourceMode: 'range' } });
      await ready;
      const response = await fetch(new URL(`/__video_review__/${token}`, location.href), { headers: { Range: 'bytes=123-456' } });
      const bytes = Array.from(new Uint8Array(await response.arrayBuffer()));
      const status = response.status; const range = response.headers.get('Content-Range');
      port.disconnect(); return { status, range, bytes };
    });
    expect(result).toEqual({ status: 206, range: 'bytes 123-456/1000', bytes: Array.from({ length: 334 }, (_, index) => (123 + index) % 255) });
  } finally { await fixture.context.close(); }
});

async function reviewSource(fixture: Fixture, fault?: 'wrong-range' | 'slow') {
  const bytes = await readFile(resolve('tests/fixtures/review.webm'));
  const offsets: number[] = [];
  await fixture.source.evaluate(total => {
    const state = window as unknown as { rootScope: { managers: { appMessagesManager: { getMessageByPeer: (peer: number, mid: number) => Promise<unknown> } } } };
    state.rootScope.managers.appMessagesManager.getMessageByPeer = async (peer, mid) => {
      if (peer !== 9001 || mid !== 42) throw new Error('Wrong video identity');
      return { media: { document: { id: 'review', access_hash: 'synthetic', file_reference: [1, 2], dc_id: 1,
        size: total, mime_type: 'video/webm', file_name: 'review.webm' } } };
    };
  }, bytes.length);
  await fixture.context.route('https://web.telegram.org/k/stream/**', async route => {
    const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range || '');
    if (!range) { await route.fulfill({ status: 400 }); return; }
    const start = Number(range[1]); const end = Math.min(bytes.length - 1, Number(range[2])); offsets.push(start);
    await new Promise(resolve => setTimeout(resolve, fault === 'slow' ? 750 : 100));
    await route.fulfill({ status: 206, headers: {
      'Content-Type': 'video/webm', 'Content-Range': `bytes ${fault === 'wrong-range' ? start + 1 : start}-${end}/${bytes.length}`, ETag: '"review-fixture"',
    }, body: bytes.subarray(start, end + 1) }).catch(() => {});
  });
  return { bytes, offsets };
}

test('video review starts only on click and plays actual frames through the Telegram bridge', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    const review = await reviewSource(fixture);
    await expect(fixture.manager.locator('#play-review')).toBeVisible();
    expect(review.offsets).toEqual([]);
    await fixture.manager.locator('#play-review').click();
    const video = fixture.manager.locator('#preview-video');
    await expect(video).toBeVisible();
    await expect(fixture.manager.locator('#preview-status')).toBeHidden();
    await expect.poll(() => video.evaluate(element => {
      const video = element as HTMLVideoElement; return video.currentTime > 0.1 && !video.paused && video.videoWidth > 0;
    })).toBe(true);
    await fixture.manager.screenshot({ path: info.outputPath('video-review-playing.png'), fullPage: true });
    await video.evaluate(element => { (element as HTMLVideoElement).pause(); });
    const paused = await video.evaluate(element => (element as HTMLVideoElement).currentTime);
    await fixture.manager.waitForTimeout(150);
    expect(await video.evaluate(element => (element as HTMLVideoElement).currentTime)).toBeCloseTo(paused, 2);
    await fixture.manager.locator('#stop-review').click();
    await expect(video).toBeHidden(); await expect(video).not.toHaveAttribute('src');
    await expect(fixture.manager.locator('#save')).toBeEnabled();
    expect(review.offsets.length).toBeGreaterThan(0);
  } finally { await fixture.context.close(); }
});

test('stopping a pending review does not cancel the next download reader', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    const review = await reviewSource(fixture, 'slow');
    await fixture.manager.locator('#play-review').click();
    await expect.poll(() => review.offsets.length).toBeGreaterThan(0);
    await fixture.manager.locator('#select-visible').click();
    await directoryPicker(fixture.manager);
    await fixture.manager.locator('#batch-save').click();
    await expect(fixture.manager.locator('#preview-video')).not.toHaveAttribute('src');
    await expect(fixture.manager.locator('#play-review')).toBeDisabled();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed', { timeout: 15_000 });
    const file = (await directoryFiles(fixture.manager))['fixture.mp4'];
    expect(file).toEqual({ size: review.bytes.length, hash: createHash('sha256').update(review.bytes).digest('hex') });
  } finally { await fixture.context.close(); }
});

test('an invalid video range fails review while keeping ordinary download controls available', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await reviewSource(fixture, 'wrong-range');
    await fixture.manager.locator('#play-review').click();
    await expect(fixture.manager.locator('#video-review-status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#preview-video')).not.toHaveAttribute('src');
    await expect(fixture.manager.locator('#play-review')).toBeEnabled();
    await expect(fixture.manager.locator('#save')).toBeEnabled();
  } finally { await fixture.context.close(); }
});

test('switching from a playing video to a photo clears the player and restores the photo preview', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await reviewSource(fixture);
    await fixture.source.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 100; canvas.height = 80;
      const context = canvas.getContext('2d'); if (!context) throw new Error('Missing canvas');
      context.fillStyle = '#1e3ce6'; context.fillRect(0, 0, 100, 80);
      const image = new Image(); image.className = 'media-photo'; image.src = canvas.toDataURL('image/jpeg');
      const article = document.createElement('article'); article.dataset.mid = '43'; article.append(image); document.body.append(article);
      const manager = (window as unknown as { rootScope: { managers: { appMessagesManager: { getMessageByPeer: (peer: number, mid: number) => Promise<unknown> } } } }).rootScope.managers.appMessagesManager;
      const original = manager.getMessageByPeer.bind(manager);
      manager.getMessageByPeer = async (peer, mid) => mid === 43 ? { media: { photo: { id: 'photo43' } } } : original(peer, mid);
      await image.decode();
    });
    await fixture.manager.locator('#scan').click(); await fixture.manager.locator('#play-review').click();
    await expect(fixture.manager.locator('#preview-video')).toBeVisible();
    await fixture.manager.locator('.media-card[data-message-id="43"]').click();
    await expect(fixture.manager.locator('#preview-video')).not.toHaveAttribute('src');
    await expect(fixture.manager.locator('#preview-video')).toBeHidden();
    await expect(fixture.manager.locator('#play-review')).toBeHidden();
    await expect(fixture.manager.locator('#preview-image')).toBeVisible();
    await expect(fixture.manager.locator('#preview-title')).toContainText('43');
    await expect(fixture.manager.locator('#preview-status')).toBeVisible();
  } finally { await fixture.context.close(); }
});

test('closing the source tab stops video review and disables saving', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await reviewSource(fixture);
    await fixture.manager.locator('#play-review').click();
    await expect(fixture.manager.locator('#preview-video')).toBeVisible();
    await fixture.source.close();
    await expect(fixture.manager.locator('#preview-video')).not.toHaveAttribute('src');
    await expect(fixture.manager.locator('#save')).toBeDisabled();
    await expect(fixture.manager.locator('#play-review')).toBeHidden();
  } finally { await fixture.context.close(); }
});

test('a codec failure in review does not prevent downloading the same selected bytes', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.manager.locator('#play-review').click();
    await expect(fixture.manager.locator('#video-review-status')).toHaveAttribute('data-state', 'failed');
    await expect(fixture.manager.locator('#save')).toBeEnabled();
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
  } finally { await fixture.context.close(); }
});

test('custom batch names skip existing file and directory numbers without changing content', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k', 'slow');
  try {
    await batchVideos(fixture); await directoryPicker(fixture.manager);
    await fixture.manager.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const stream = await (await root.getFileHandle('image-007.mp4', { create: true })).createWritable();
      await stream.write('existing-file'); await stream.close();
      await root.getDirectoryHandle('image-008.mp4', { create: true });
    });
    await fixture.manager.locator('#select-visible').click();
    await fixture.manager.locator('#batch-prefix').fill('image');
    await fixture.manager.locator('#batch-start').fill('7');
    await expect(fixture.manager.locator('#batch-name-preview')).toContainText('image-007.mp4');
    await fixture.manager.screenshot({ path: info.outputPath('batch-names.png'), fullPage: true });
    await fixture.manager.locator('#batch-save').click();
    await expect(fixture.manager.locator('#batch-prefix')).toBeDisabled();
    await expect(fixture.manager.locator('#batch-start')).toBeDisabled();
    // Simulate a late field mutation: names for the current run are a snapshot.
    await fixture.manager.locator('#batch-prefix').evaluate(element => { (element as HTMLInputElement).value = 'late-change'; });
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    const saved = { size: fixture.length, hash: fixture.digest };
    expect(await directoryFiles(fixture.manager)).toEqual({
      'image-007.mp4': { size: 13, hash: createHash('sha256').update('existing-file').digest('hex') },
      'image-009.mp4': saved, 'image-010.mp4': saved, 'image-011.mp4': saved,
    });
    await expect(fixture.manager.locator('#batch-results')).toContainText('image-009.mp4');
    await expect(fixture.manager.locator('#batch-results')).toContainText('image-011.mp4');
  } finally { await fixture.context.close(); }
});

test('blank batch prefix keeps original names even when the unused start is invalid', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await batchVideos(fixture); await directoryPicker(fixture.manager);
    await fixture.manager.locator('#naming-options summary').click();
    await fixture.manager.locator('#batch-prefix').fill('   ');
    await expect(fixture.manager.locator('#batch-start')).toBeDisabled();
    await fixture.manager.locator('#batch-start').evaluate(element => { (element as HTMLInputElement).value = '-1'; });
    await fixture.manager.locator('#select-visible').click();
    await fixture.manager.locator('#batch-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(Object.keys(await directoryFiles(fixture.manager)).sort()).toEqual(['fixture (1).mp4', 'fixture (2).mp4', 'fixture.mp4']);
  } finally { await fixture.context.close(); }
});

test('invalid batch numbering blocks batch allocation but leaves a single-file save available', async ({ browserName: _browserName }, info) => {
  const fixture = await setup(info, 'k');
  try {
    await fixture.manager.locator('#select-visible').click();
    await fixture.manager.locator('#batch-prefix').fill('image');
    await fixture.manager.locator('#batch-start').fill('0');
    await expect(fixture.manager.locator('#batch-save')).toBeDisabled();
    await expect(fixture.manager.locator('#batch-name-preview')).toContainText('số nguyên dương');
    expect(fixture.offsets).toEqual([]); expect(await directoryFiles(fixture.manager)).toEqual({});
    await expect(fixture.manager.locator('#save')).toBeEnabled();
    await fixture.manager.locator('#fixture-save').click();
    await expect(fixture.manager.locator('#status')).toHaveAttribute('data-state', 'completed');
    expect(await savedFile(fixture.manager)).toEqual({ size: fixture.length, hash: fixture.digest });
  } finally { await fixture.context.close(); }
});
