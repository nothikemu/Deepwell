import { defineConfig } from "@playwright/test";

/**
 * Smoke tests run against the production build. Software WebGL keeps them runnable on a machine
 * without a GPU; frame rates seen here say nothing about real hardware.
 */
export default defineConfig({
  testDir: "tests/browser",
  timeout: 180_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 640, height: 360 },
    trace: "off",
    launchOptions: {
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
      ],
    },
  },
  webServer: {
    command: "npm run build && npm run preview -- --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
