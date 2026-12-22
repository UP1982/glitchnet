import { defineConfig } from '@playwright/test';

/** Uses the Chrome that is already installed. Vite allows one dev server per project, so set E2E_URL when one is already running. */
export const url = process.env.E2E_URL ?? 'http://localhost:5184';
/** Path to another Chromium browser, for computers without Chrome. */
const browser = process.env.E2E_BROWSER;
export default defineConfig({
  testDir: 'e2e', timeout: 240_000, workers: 1,
  use: { baseURL: url, ...(browser ? {} : { channel: 'chrome' }), viewport: { width: 1280, height: 760 }, launchOptions: { executablePath: browser, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] } },
  webServer: { command: 'npx vite --port 5184 --strictPort', url, reuseExistingServer: true },
});
