// The send page against a local copy of BSC testnet, with Zama's real encryption service and a throw-away wallet.
// In the measure folder: npm run fork, then npm run practice -- --rehearse. Here: npm run rehearse.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "rehearse",
  outputDir: "test-results/rehearse",
  workers: 1,
  timeout: 240_000,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:4175", channel: "chrome", viewport: { width: 1440, height: 900 } },
  webServer: { command: "node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4175 --strictPort", url: "http://127.0.0.1:4175", reuseExistingServer: false, timeout: 60_000 },
});
