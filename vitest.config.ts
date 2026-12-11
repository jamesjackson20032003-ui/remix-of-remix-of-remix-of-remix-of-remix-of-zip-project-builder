import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
  // node_modules may be a symlink outside the project; allow flag-icons SVG imports in tests.
  server: { fs: { strict: false } },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
