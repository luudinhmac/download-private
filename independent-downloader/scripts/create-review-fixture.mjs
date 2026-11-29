import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve('.cache/browsers');
const { chromium } = await import('@playwright/test');
const browser = await chromium.launch({ channel: 'chromium', headless: true });
try {
  const page = await browser.newPage();
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 270;
    const context = canvas.getContext('2d'); if (!context) throw new Error('Canvas unavailable');
    const stream = canvas.captureStream(25);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 1_500_000 });
    const chunks = [];
    recorder.ondataavailable = event => chunks.push(event.data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    let seed = 123456789;
    const image = context.createImageData(canvas.width, canvas.height);
    recorder.start(200);
    for (let frame = 0; frame < 100; frame++) {
      for (let pixel = 0; pixel < image.data.length; pixel += 4) {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        image.data[pixel] = seed & 255; image.data[pixel + 1] = seed >>> 8 & 255;
        image.data[pixel + 2] = seed >>> 16 & 255; image.data[pixel + 3] = 255;
      }
      context.putImageData(image, 0, 0);
      context.fillStyle = '#fff'; context.font = 'bold 32px sans-serif'; context.fillText(`TEST ${frame}`, 24, 48);
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    recorder.stop(); await stopped; stream.getTracks().forEach(track => { track.stop(); });
    const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
    let binary = ''; for (let index = 0; index < bytes.length; index += 16384) binary += String.fromCharCode(...bytes.subarray(index, index + 16384));
    return btoa(binary);
  });
  await mkdir('tests/fixtures', { recursive: true });
  await writeFile('tests/fixtures/review.webm', Buffer.from(base64, 'base64'));
  process.stdout.write(`Generated synthetic review fixture: ${Buffer.from(base64, 'base64').length} bytes\n`);
} finally { await browser.close(); }
