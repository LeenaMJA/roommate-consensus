import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:3737'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  webServer: {
    command: 'npm start -- --hostname 127.0.0.1 --port 3737',
    url: baseURL,
    reuseExistingServer: false,
    env: { APP_ORIGIN: baseURL, SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' },
  },
})
