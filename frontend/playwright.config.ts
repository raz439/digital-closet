import { defineConfig, devices } from '@playwright/test';

const URL = 'http://127.0.0.1:4173';

/** Browser tests run against the production build served by `vite preview`. */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  use: { baseURL: URL },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: URL,
    reuseExistingServer: !process.env.CI,
  },
});
