import { defineConfig } from '@playwright/test'
const remote = process.env.STUDIO_URL
export default defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  timeout: 210000,
  expect: { timeout: 20000 },
  reporter: 'line',
  webServer: remote
    ? undefined
    : { command: 'npm run preview -- --host 127.0.0.1', url: 'http://127.0.0.1:4173' },
  use: {
    baseURL: remote || 'http://127.0.0.1:4173',
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: !!process.env.TEST_PROXY,
    launchOptions: {
      executablePath: process.env.CHROME,
      args: ['--enable-unsafe-swiftshader', '--disable-webgpu'],
    },
    proxy: process.env.TEST_PROXY ? { server: process.env.TEST_PROXY, bypass: '127.0.0.1' } : undefined,
  },
})
