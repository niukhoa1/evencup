import { defineConfig } from "@playwright/test";
import { env } from "./e2e.env.ts";

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results/e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  forbidOnly: !!process.env.CI,
  timeout: 90_000,
  reporter: process.env.CI ? [["list"], ["github"]] : "list", // "github" names the failing test on the run page
  use: { baseURL: "http://127.0.0.1:4173", channel: process.env.CI ? undefined : "chrome" },
  webServer: [{ command: "node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort", url: "http://127.0.0.1:4173", reuseExistingServer: false, timeout: 120_000 },
    { command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4174 --strictPort", env, url: "http://127.0.0.1:4174/send/", reuseExistingServer: false, timeout: 120_000 }],
});
