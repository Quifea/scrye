import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/core/**/*.ts", "src/storage/**/*.ts", "src/ui/model.ts"],
      exclude: ["src/**/*.test.ts", "src/storage/testing.ts", "src/storage/tauri-adapter.ts"],
    },
  },
});
