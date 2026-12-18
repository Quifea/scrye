import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import process from "node:process";
import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
const host = process.env.TAURI_DEV_HOST;

/**
 * `virtual:lucide-icons`: kurulu lucide-react'teki bütün simgelerin çizim verisi (ad → düğümler),
 * derlemede tek parça. Yalnız yapay zekâ simge seçicisi tembel yükler (`import()`), ana pakete
 * girmez. Lucide sürümü yükselince kendiliğinden güncellenir.
 */
function lucideIcons(): Plugin {
  const id = "virtual:lucide-icons";
  return {
    name: "scrye-lucide-icons",
    resolveId: (source) => (source === id ? "\0" + id : undefined),
    async load(resolved) {
      if (resolved !== "\0" + id) return undefined;
      const dir = path.resolve(import.meta.dirname, "node_modules/lucide-react/dist/esm/icons");
      const out: Record<string, [string, Record<string, string>][]> = {};
      for (const file of readdirSync(dir).filter((f) => f.endsWith(".mjs"))) {
        const mod = (await import(pathToFileURL(path.join(dir, file)).href)) as {
          __iconData?: { name: string; node: [string, Record<string, string>][] };
        };
        const data = mod.__iconData;
        if (!data) continue;
        // Lucide'nin React `key` niteliği SVG'ye ait değil.
        out[data.name] = data.node.map(([tag, attrs]) => [
          tag,
          Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== "key")),
        ]);
      }
      return `export default ${JSON.stringify(out)};`;
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), lucideIcons()],
  // Web demosu (`npm run build:demo`) GitHub Pages'ta /scrye/ altında durur ve ayrı klasöre
  // derlenir; masaüstü derlemesi (dist/, Tauri'nin okuduğu) etkilenmez.
  base: mode === "demo" ? "/scrye/" : "/",
  build: mode === "demo" ? { outDir: "dist-demo" } : undefined,
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
