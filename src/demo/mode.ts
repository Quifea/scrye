/**
 * `vite build --mode demo` enables the web demo. Vite inlines `import.meta.env.MODE`
 * so the desktop bundle can drop the sample data and banner.
 */
export const IS_DEMO: boolean = import.meta.env.MODE === "demo";

/** Optional desktop download link for the demo banner. */
export const DEMO_DOWNLOAD_URL: string | undefined =
  import.meta.env.VITE_DEMO_DOWNLOAD_URL || undefined;
