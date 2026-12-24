import { defineConfig } from "vitest/config";

/** Timing runs, kept out of the normal test run. */
export default defineConfig({
  test: {
    include: ["tests/bench/**/*.bench.ts"],
    environment: "node",
    testTimeout: 300_000,
  },
});
