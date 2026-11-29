import { chromium, expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const sample = resolve(process.env.MEDIA_PREVIEW_SAMPLE || '../telegram-k-live-test.mp4');
interface Delivery { start: number; end: number; written: number; closed: boolean; finished: boolean }

function uniqueBytes(deliveries: Delivery[]): number {
  const ranges = deliveries.filter(item => item.written > 0)
    .map(item => [item.start, item.start + item.written] as const).sort((a, b) => a[0] - b[0]);
  let count = 0; let end = 0;
  for (const [start, next] of ranges) {
    if (next > end) { count += next - Math.max(start, end); end = next; }
  }
  return count;
}

async function slowSource(bytes: Buffer) {
  const deliveries: Delivery[] = [];
  const server = createServer((request, response) => {
    if (request.url === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end('<!doctype html><html lang="vi"><meta charset="utf-8"><title>Local preview streaming experiment</title><body></body></html>'); return;
    }
    if (request.url !== '/sample.mp4') { response.writeHead(404); response.end(); return; }
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range || '');
    const start = range ? range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2])) : 0;
    const end = range?.[1] && range[2] ? Math.min(bytes.length - 1, Number(range[2])) : bytes.length - 1;
    if (!Number.isSafeInteger(start) || start < 0 || start >= bytes.length || end < start) {
      response.writeHead(416, { 'Content-Range': `bytes */${bytes.length}` }); response.end(); return;
    }
    response.writeHead(range ? 206 : 200, {
      'Content-Type': 'video/mp4', 'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${bytes.length}` } : {}),
    });
    const delivery: Delivery = { start, end, written: 0, closed: false, finished: false };
    deliveries.push(delivery);
    response.on('close', () => { delivery.closed = true; });
    void (async () => {
      // Serve 64 KiB every 100 ms so the first rendered frame can be compared
      // with bytes actually handed to HTTP, rather than requested range sizes.
      for (let offset = start; offset <= end && !delivery.closed; offset += 64 * 1024) {
        await delay(100);
        if (delivery.closed) return;
        const chunk = bytes.subarray(offset, Math.min(end + 1, offset + 64 * 1024));
        response.write(chunk); delivery.written += chunk.length;
      }
      if (!delivery.closed) { delivery.finished = true; response.end(); }
    })();
  });
  await new Promise<void>(release => { server.listen(0, '127.0.0.1', release); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local server address');
  return {
    origin: `http://127.0.0.1:${address.port}`, deliveries,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((release, reject) => server.close(error => error ? reject(error) : release()));
    },
  };
}

async function installPlayer(page: Page, source: string) {
  await page.evaluate(source => {
    const root = document.createElement('section');
    root.id = 'streaming-experiment';
    root.style.cssText = 'position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#101925;color:white;padding:28px;font:16px system-ui';
    root.innerHTML = '<h1>Thử phát video theo HTTP Range</h1><p>Nguồn MP4 cục bộ được trả chậm. Đây là player thử nghiệm, chưa tích hợp nguồn Telegram.</p><button id="experiment-play">Phát thử</button> <button id="experiment-stop">Đóng review</button><p id="experiment-state">Chưa lấy dữ liệu video</p><video id="experiment-video" controls playsinline preload="none" style="display:block;width:min(800px,100%);height:65vh;margin-top:16px;background:black;object-fit:contain"></video>';
    document.body.append(root);
    const video = root.querySelector<HTMLVideoElement>('video');
    const status = root.querySelector<HTMLElement>('#experiment-state');
    if (!video || !status) throw new Error('Missing experiment player');
    const telemetry = { clickedAt: 0, frameAt: 0, presentedFrames: 0, frameTime: 0, error: '' };
    (window as unknown as { previewExperiment: typeof telemetry }).previewExperiment = telemetry;
    video.requestVideoFrameCallback((now, metadata) => {
      telemetry.frameAt = now; telemetry.presentedFrames = metadata.presentedFrames; telemetry.frameTime = metadata.mediaTime;
    });
    video.addEventListener('error', () => { telemetry.error = `${video.error?.code}: ${video.error?.message}`; status.textContent = telemetry.error; });
    root.querySelector('#experiment-play')?.addEventListener('click', () => {
      telemetry.clickedAt = performance.now(); video.src = source;
      status.textContent = 'Đang lấy dữ liệu để phát…';
      void video.play().then(() => { status.textContent = 'Đang phát video'; }, error => {
        telemetry.error = String(error); status.textContent = telemetry.error;
      });
    });
    root.querySelector('#experiment-stop')?.addEventListener('click', () => {
      video.pause(); video.removeAttribute('src'); video.load(); status.textContent = 'Đã đóng review';
    });
  }, source);
}

for (const origin of ['local-page', 'extension-manager'] as const) {
  test(`${origin}: click starts progressive playback before all bytes arrive`, async ({ browserName: _browserName }, info) => {
    test.skip(!existsSync(sample), 'Set MEDIA_PREVIEW_SAMPLE to a local MP4; no media is downloaded for this experiment.');
    const bytes = await readFile(sample);
    const source = await slowSource(bytes);
    const extension = resolve('.output/chrome-mv3-production');
    const context = await chromium.launchPersistentContext(info.outputPath('profile'), {
      channel: 'chromium', headless: true, viewport: { width: 1200, height: 900 },
      ...(origin === 'extension-manager' ? { args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] } : {}),
    });
    const blocked: string[] = [];
    const evidence: Record<string, unknown> = {
      origin, sampleBytes: bytes.length, sampleSha256: createHash('sha256').update(bytes).digest('hex'),
      source: 'Throttled local HTTP Range server, not Telegram',
      telegramBridgeTested: false, productionPlayerImplemented: false,
    };
    try {
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === source.origin || url.protocol === 'chrome-extension:') { await route.continue(); return; }
        blocked.push(url.href); await route.abort('blockedbyclient');
      });
      const page = await context.newPage();
      if (origin === 'extension-manager') {
        const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
        await page.goto(`chrome-extension://${new URL(worker.url()).host}/manager.html`);
      } else await page.goto(source.origin);
      await installPlayer(page, `${source.origin}/sample.mp4`);
      const video = page.locator('#experiment-video');
      // Simulate browsing thumbnails without activating playback.
      await page.waitForTimeout(300);
      expect(source.deliveries).toHaveLength(0);
      evidence.requestsBeforeClick = 0;
      await page.locator('#experiment-play').click();
      await expect.poll(() => page.evaluate(() => {
        const video = document.querySelector<HTMLVideoElement>('#experiment-video');
        return { frame: (window as unknown as { previewExperiment: { presentedFrames: number } }).previewExperiment.presentedFrames > 0,
          playing: !!video && !video.paused && video.currentTime > 0.1 };
      }), { timeout: 30_000 }).toEqual({ frame: true, playing: true });
      const firstPlaying = await video.evaluate(element => {
        const video = element as HTMLVideoElement;
        return { currentTime: video.currentTime, duration: video.duration, width: video.videoWidth, height: video.videoHeight,
          telemetry: (window as unknown as { previewExperiment: { clickedAt: number; frameAt: number; presentedFrames: number; error: string } }).previewExperiment };
      });
      evidence.firstPlaying = firstPlaying;
      evidence.bytesWrittenAtFirstPlaying = source.deliveries.reduce((sum, item) => sum + item.written, 0);
      evidence.uniqueBytesWrittenAtFirstPlaying = uniqueBytes(source.deliveries);
      evidence.rangesAtFirstPlaying = source.deliveries.map(item => ({ ...item }));
      expect(firstPlaying.telemetry.error).toBe('');
      expect(firstPlaying.width).toBeGreaterThan(0); expect(firstPlaying.height).toBeGreaterThan(0);
      expect(uniqueBytes(source.deliveries)).toBeLessThan(bytes.length);
      await page.screenshot({ path: info.outputPath('playing.png') });

      await video.evaluate(element => { (element as HTMLVideoElement).pause(); });
      const pausedAt = await video.evaluate(element => (element as HTMLVideoElement).currentTime);
      await page.waitForTimeout(250);
      expect(await video.evaluate(element => (element as HTMLVideoElement).currentTime)).toBeCloseTo(pausedAt, 2);
      const seekTo = Math.min(firstPlaying.duration - 1, firstPlaying.duration * 0.7);
      await video.evaluate((element, target) => {
        const video = element as HTMLVideoElement; video.currentTime = target;
        void video.play().catch(() => {});
      }, seekTo);
      await expect.poll(() => video.evaluate(element => {
        const video = element as HTMLVideoElement; return !video.seeking && video.currentTime > 0 && !video.paused && video.readyState >= 2;
      })).toBe(true);
      const afterSeek = await video.evaluate(element => (element as HTMLVideoElement).currentTime);
      expect(afterSeek).toBeGreaterThanOrEqual(seekTo - 0.2);
      evidence.pauseVerified = true; evidence.seekTarget = seekTo; evidence.timeAfterSeek = afterSeek;
      await page.locator('#experiment-stop').click();
      await expect(video).not.toHaveAttribute('src');
      await expect.poll(() => source.deliveries.every(item => item.closed)).toBe(true);
      const requestsAfterStop = source.deliveries.length;
      await page.waitForTimeout(250);
      expect(source.deliveries.length).toBe(requestsAfterStop);
      evidence.stopVerified = true; evidence.blockedExternalRequests = blocked;
      evidence.result = 'passed';
    } catch (error) {
      evidence.result = 'failed'; evidence.error = String(error); throw error;
    } finally {
      evidence.finalRanges = source.deliveries;
      await writeFile(info.outputPath('evidence.json'), JSON.stringify(evidence, null, 2));
      await context.close(); await source.close();
    }
  });
}
