import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  webServer: {
    // Run Astro directly so Playwright owns the process and can reap it on Windows.
    command: `"${process.execPath}" ./node_modules/astro/bin/astro.mjs preview --host 127.0.0.1 --port 4321 --strictPort`,
    url: 'http://127.0.0.1:4321',
    // Reuse a locally launched preview; CI owns and cleans up its own process tree.
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  use: {
    baseURL: 'http://localhost:4321',
  },
})
