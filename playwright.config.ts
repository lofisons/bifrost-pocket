import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The tests drive the built app in a real browser, with the real engine.
// `pnpm build` first; `pnpm test:ui` then serves dist/ and runs them.
const chromium = process.env.MJOLNIR_CHROMIUM ?? "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  workers: 2,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4174",
    launchOptions: {
      // a microphone that plays an A string (110 Hz), for the tuner
      args: [
        "--autoplay-policy=no-user-gesture-required",
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--use-file-for-fake-audio-capture=tests/fixtures/a2-110hz.wav",
      ],
      ...(existsSync(chromium) ? { executablePath: chromium } : {}),
    },
  },
  projects: [
    { name: "small", use: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } },
    { name: "phone", use: { viewport: { width: 412, height: 800 }, hasTouch: true, isMobile: true } },
    { name: "desk", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "pnpm exec vite preview --port 4174 --strictPort",
    url: "http://localhost:4174",
    reuseExistingServer: true,
  },
});
