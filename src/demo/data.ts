/**
 * Web demosunun bellek klasörü: examples/ornek-veri derleme zamanında pakete gömülür (Vite
 * `import.meta.glob`, ham metin), açılışta bugüne kaydırılır. Değişiklikler yalnız bellekte
 * kalır; sayfa yenilenince her şey baştan yüklenir.
 */
import type { IsoDate } from "@/core";
import { MemoryAdapter } from "@/storage/adapter";
import { shiftSample } from "./shift";

export const DEMO_NICK = "Demo";

const PREFIX = "/examples/ornek-veri/";

/** Gömülü örnek klasör, yol → metin (kaydırılmamış). */
export function embeddedSample(): Record<string, string> {
  const raw = import.meta.glob("/examples/ornek-veri/**/*.{md,yaml,csv}", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  return Object.fromEntries(Object.entries(raw).map(([p, text]) => [p.slice(PREFIX.length), text]));
}

export function demoFiles(today: IsoDate): Record<string, string> {
  return shiftSample(embeddedSample(), today, { nick: DEMO_NICK });
}

export function demoAdapter(today: IsoDate): MemoryAdapter {
  return new MemoryAdapter(demoFiles(today));
}
