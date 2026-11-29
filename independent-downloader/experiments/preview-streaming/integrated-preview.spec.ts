import { chromium, expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test('integrated production player streams and seeks through page bridge with a real MP4', async ({ browserName: _browserName }, info) => {
  const sample = resolve(process.env.MEDIA_PREVIEW_SAMPLE || '../telegram-k-live-test.mp4');
  test.skip(!existsSync(sample), 'A local MP4 is required; no sample is downloaded.');
  const bytes = await readFile(sample);
  const extension = resolve('.output/chrome-mv3-production');
  const deliveries: Array<{ start: number; end: number }> = [];
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), {
    channel: 'chromium', headless: true, serviceWorkers: 'block', viewport: { width: 1440, height: 1000 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const evidence: Record<string, unknown> = { productionUi: true, source: 'Intercepted Telegram fixture, local MP4', liveTelegram: false, sampleBytes: bytes.length };
  const uniqueBytes = () => {
    let end = 0; let size = 0;
    for (const part of [...deliveries].sort((a, b) => a.start - b.start)) {
      if (part.end + 1 > end) { size += part.end + 1 - Math.max(end, part.start); end = part.end + 1; }
    }
    return size;
  };
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.protocol === 'chrome-extension:') { await route.continue(); return; }
      if (url.href === 'https://web.telegram.org/k/') {
        await route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="vi"><title>Synthetic K MP4 fixture</title><body data-peer-id="9001"><article data-mid="42"><video preload="none" data-file-name="review.mp4"></video></article><script>
          Object.defineProperty(navigator.serviceWorker,'controller',{configurable:true,value:{state:'activated'}});
          window.rootScope={managers:{appMessagesManager:{async getMessageByPeer(peer,mid){if(peer!==9001||mid!==42)throw Error('Wrong selected video');
          return {media:{document:{id:'review',access_hash:'synthetic',file_reference:[1,2],dc_id:1,size:${bytes.length},mime_type:'video/mp4',file_name:'review.mp4'}}};}}}};
          </script></body></html>` }); return;
      }
      if (url.origin === 'https://web.telegram.org' && url.pathname.startsWith('/k/stream/')) {
        const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range || '');
        if (!range) { await route.fulfill({ status: 400 }); return; }
        const start = Number(range[1]); const end = Math.min(bytes.length - 1, Number(range[2]));
        await new Promise(resolve => setTimeout(resolve, 150));
        try {
          await route.fulfill({ status: 206, headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${bytes.length}`, ETag: '"local-review"' }, body: bytes.subarray(start, end + 1) });
          deliveries.push({ start, end });
        } catch { /* Native seek or stop cancelled this request. */ }
        return;
      }
      await route.abort('blockedbyclient');
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const source = await context.newPage(); await source.goto('https://web.telegram.org/k/');
    const manager = await context.newPage(); await manager.goto(`chrome-extension://${new URL(worker.url()).host}/manager.html`);
    await manager.locator('#scan').click();
    await expect(manager.locator('#status')).toHaveAttribute('data-state', 'ready');
    expect(deliveries).toHaveLength(0);
    await manager.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement>('#preview-video');
      video?.requestVideoFrameCallback(() => { (window as unknown as { renderedReviewFrame: boolean }).renderedReviewFrame = true; });
    });
    await manager.locator('#play-review').click();
    const video = manager.locator('#preview-video');
    await expect.poll(() => video.evaluate(element => {
      const video = element as HTMLVideoElement;
      return video.currentTime > 0.1 && !video.paused && video.videoWidth > 0
        && (window as unknown as { renderedReviewFrame: boolean }).renderedReviewFrame;
    }), { timeout: 20_000 }).toBe(true);
    evidence.uniqueBytesWhenPlaying = uniqueBytes(); evidence.rangesWhenPlaying = [...deliveries];
    evidence.playback = await video.evaluate(element => {
      const video = element as HTMLVideoElement; return { currentTime: video.currentTime, duration: video.duration, width: video.videoWidth, height: video.videoHeight };
    });
    expect(uniqueBytes()).toBeLessThan(bytes.length);
    await manager.screenshot({ path: info.outputPath('integrated-playing.png'), fullPage: true });
    await video.evaluate(element => { (element as HTMLVideoElement).pause(); });
    const paused = await video.evaluate(element => (element as HTMLVideoElement).currentTime);
    await manager.waitForTimeout(200);
    expect(await video.evaluate(element => (element as HTMLVideoElement).currentTime)).toBeCloseTo(paused, 2);
    await video.evaluate(element => { const video = element as HTMLVideoElement; video.currentTime = 11; void video.play(); });
    await expect.poll(() => video.evaluate(element => {
      const video = element as HTMLVideoElement; return !video.seeking && !video.paused && video.currentTime >= 11 && video.readyState >= 2;
    })).toBe(true);
    evidence.pauseAndSeek = true;
    await manager.locator('#stop-review').click();
    await expect(video).not.toHaveAttribute('src');
    await expect(video).toBeHidden();
    evidence.stop = true; evidence.result = 'passed';
  } catch (error) { evidence.result = 'failed'; evidence.error = String(error); throw error; }
  finally {
    evidence.deliveries = deliveries;
    await writeFile(info.outputPath('evidence.json'), JSON.stringify(evidence, null, 2)); await context.close();
  }
});
