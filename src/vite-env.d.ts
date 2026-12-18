/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Web demosu şeridindeki indirme bağlantısı (yalnız `--mode demo` derlemesi). */
  readonly VITE_DEMO_DOWNLOAD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "virtual:lucide-icons" {
  /** Lucide simge adı → çizim düğümleri (`vite.config.ts` `lucideIcons`). */
  const icons: Record<string, [string, Record<string, string>][]>;
  export default icons;
}
