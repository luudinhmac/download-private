import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDirTemplate: '{{browser}}-mv{{manifestVersion}}-{{mode}}',
  manifest: {
    name: 'Independent Media Downloader',
    description: 'Local feasibility prototype for Telegram Web A/K media downloads.',
    version: '0.1.0',
    icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
    permissions: ['storage'],
    host_permissions: ['https://web.telegram.org/*'],
    web_accessible_resources: [{ resources: ['page-bridge.js'], matches: ['https://web.telegram.org/*'] }],
  },
});
