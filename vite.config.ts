import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative asset URLs so the production build runs from any nested path.
  base: "./",
  build: {
    target: "es2022",
    // Source maps would ship the project sources inside the distributable.
    sourcemap: false,
    // Three.js is one large vendor chunk; warn only if anything grows well past it.
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "three", test: /node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
  server: { host: "127.0.0.1", port: 5173 },
  preview: { host: "127.0.0.1", port: 4173 },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/replays/**/*.test.ts"],
    environment: "node",
  },
});
