/**
 * Vite embeds both sample folders as raw text. The demo shifts their dates at startup,
 * keeps edits in memory, and reloads the samples on refresh.
 */
import { getLang, type Lang } from "@/i18n";
import type { IsoDate } from "@/core";
import { MemoryAdapter } from "@/storage/adapter";
import { shiftSample } from "./shift";

export const DEMO_NICK = "Demo";

const PREFIX = { tr: "/examples/ornek-veri/", en: "/examples/sample-data/" };

/** Embedded sample files keyed by path, before date shifting. */
export function embeddedSample(lang: Lang = getLang()): Record<string, string> {
  const prefix = PREFIX[lang];
  const raw = import.meta.glob("/examples/{ornek-veri,sample-data}/**/*.{md,yaml,csv}", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  return Object.fromEntries(
    Object.entries(raw)
      .filter(([path]) => path.startsWith(prefix))
      .map(([path, text]) => [path.slice(prefix.length), text]),
  );
}

export function demoFiles(today: IsoDate, lang: Lang = getLang()): Record<string, string> {
  return shiftSample(embeddedSample(lang), today, { nick: DEMO_NICK });
}

export function demoAdapter(today: IsoDate, lang: Lang = getLang()): MemoryAdapter {
  return new MemoryAdapter(demoFiles(today, lang));
}
