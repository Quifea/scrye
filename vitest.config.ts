import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/core/**/*.ts", "src/storage/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/storage/testing.ts", "src/storage/tauri-adapter.ts"],
    },
  },
});
