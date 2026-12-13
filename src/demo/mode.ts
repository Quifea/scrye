/**
 * Web demosu derleme zamanında seçilir: `vite build --mode demo`. Vite `import.meta.env.MODE`
 * değerini sabit olarak yazdığı için masaüstü derlemesinde `IS_DEMO` false olur ve demo kodu
 * (sahte veri, şerit) pakete girmez.
 */
export const IS_DEMO: boolean = import.meta.env.MODE === "demo";

/** Demo şeridindeki "masaüstü sürümünü indir" bağlantısı; derlemede verilmezse bağlantısız yazı. */
export const DEMO_DOWNLOAD_URL: string | undefined =
  import.meta.env.VITE_DEMO_DOWNLOAD_URL || undefined;
