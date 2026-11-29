// Export the original local vector mark for Chrome's raster manifest icons.
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/browsers');
const require = createRequire(import.meta.url);
const playwright = await import(pathToFileURL(require.resolve('@playwright/test')));
const { chromium } = playwright.default || playwright;
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const svg = await readFile('public/icon.svg', 'utf8');
  await mkdir('public/icons', { recursive: true });
  for (const size of [16,32,48,128]) {
    const data = await page.evaluate(async ({ svg, size }) => {
      const image = new Image(); image.src = `data:image/svg+xml;base64,${btoa(svg)}`; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(image, 0, 0, size, size); return canvas.toDataURL('image/png').split(',')[1];
    }, { svg, size });
    await writeFile(`public/icons/icon-${size}.png`, Buffer.from(data, 'base64'));
  }
} finally { await browser.close(); }
