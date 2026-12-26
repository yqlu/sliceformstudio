import { defineConfig, devices } from '@playwright/test';

/**
 * Set PORT to run the tests of two checkouts at the same time. Two runs in the same checkout need the same port and a server
 * that is already running, because Astro allows only one preview for each checkout.
 */
const PORT = Number(process.env.PORT ?? 4321);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // The Firefox that is installed on this computer: npm run test:e2e -- --project firefox
    { name: 'firefox', use: { browserName: 'firefox', channel: 'moz-firefox' } },
  ],
  webServer: {
    command: `npm run preview -- --port ${PORT}`,
    url: `http://localhost:${PORT}/app.html`,
    reuseExistingServer: !process.env.CI,
  },
});
