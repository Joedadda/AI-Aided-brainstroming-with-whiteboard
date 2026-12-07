import { defineConfig, devices } from '@playwright/test';

// PW_PORT lets two sessions run the suite at once: web on PW_PORT, API and collab on the next ports up.
const port = Number(process.env.PW_PORT ?? 5295);
const api = Number(process.env.PW_PORT ? port + 1 : 8895);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: `${baseURL}/api/health`,
    env: {
      WEB_PORT: String(port),
      API_PORT: String(api),
      COLLAB_PORT: String(api + 1),
      DATABASE_PATH: ':memory:',
      MOCK_AI: '1',
    },
    reuseExistingServer: false,
  },
});
