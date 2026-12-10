import { defineConfig } from "vitest/config";

// Unit tests only; kept separate from the app's Vite config.
export default defineConfig({
  test: { include: ["src/test/**/*.test.ts"], environment: "node" },
});
