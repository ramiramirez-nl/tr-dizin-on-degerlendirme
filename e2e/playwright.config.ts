import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The tests drive the production build: the backend serves frontend/dist.
for (const built of ['backend/dist/index.js', 'frontend/dist/index.html']) {
  if (!existsSync(path.join(root, built))) {
    throw new Error(`${built} is missing. Run "npm run build" in the repository root first.`);
  }
}

const BACKEND_PORT = 3101;
const FIXTURE_PROXY = 'http://127.0.0.1:4010';
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './tests',
  // One backend process with in-memory caches and a rate limit is shared by
  // every test, so the tests run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${BACKEND_PORT}`,
    locale: 'tr-TR',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  projects: [{ name: 'chromium' }],
  webServer: [
    {
      command: 'node stubs/server.mjs',
      url: 'http://127.0.0.1:4011/health',
      reuseExistingServer: !CI,
      stdout: 'pipe',
    },
    {
      command: 'node ../backend/dist/index.js',
      url: `http://localhost:${BACKEND_PORT}/health`,
      reuseExistingServer: !CI,
      stdout: 'pipe',
      env: {
        NODE_ENV: 'production',
        PORT: String(BACKEND_PORT),
        OPENAI_API_KEY: 'e2e-stub-key',
        OPENAI_BASE_URL: 'http://127.0.0.1:4011/v1',
        AI_MODEL: 'e2e-stub',
        // Every scrape and ISSN lookup goes to the fixture proxy; the AI stub
        // and the app itself are reached directly.
        HTTP_PROXY: FIXTURE_PROXY,
        HTTPS_PROXY: FIXTURE_PROXY,
        http_proxy: FIXTURE_PROXY,
        https_proxy: FIXTURE_PROXY,
        NO_PROXY: '127.0.0.1,localhost',
        no_proxy: '127.0.0.1,localhost',
      },
    },
  ],
});
