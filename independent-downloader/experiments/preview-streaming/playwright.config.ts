import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['preview-streaming.spec.ts', 'integrated-preview.spec.ts'],
  outputDir: '../../test-results-preview-streaming',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
});
