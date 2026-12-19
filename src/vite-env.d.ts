/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Download link in the web demo banner, available in demo mode. */
  readonly VITE_DEMO_DOWNLOAD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "virtual:lucide-icons" {
  /** Maps Lucide icon names to drawing nodes from `lucideIcons` in vite.config.ts. */
  const icons: Record<string, [string, Record<string, string>][]>;
  export default icons;
}
