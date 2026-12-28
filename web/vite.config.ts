import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import { practiceFrom } from "./src/send/config.ts";

export default defineConfig(({ mode, isSsrBuild }) => {
  const practice = practiceFrom(JSON.parse(readFileSync("src/data/practice.json", "utf8")), loadEnv(mode, "."));
  return {
    base: "./",
    appType: "mpa", // a missing file is a 404, not the page again
    plugins: [react()],
    worker: { format: "es" },
    build: {
      target: "es2023", assetsInlineLimit: 0, chunkSizeWarningLimit: 6000,
      ...(!isSsrBuild && { rolldownOptions: { input: ["index.html", "live/index.html", ...(practice ? ["send/index.html"] : [])] } }),
    },
  };
});
