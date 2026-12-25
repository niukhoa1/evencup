
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  appType: "mpa", // a missing file is a 404, not the page again
  plugins: [react()],
  build: { target: "es2023", assetsInlineLimit: 0 },
});
