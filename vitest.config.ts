import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // Render tests share one Remotion bundle and are CPU heavy: run files one at a time.
    fileParallelism: false,
  },
});
