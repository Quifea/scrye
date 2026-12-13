/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Web demosu şeridindeki indirme bağlantısı (yalnız `--mode demo` derlemesi). */
  readonly VITE_DEMO_DOWNLOAD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
