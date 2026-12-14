/**
 * Web demosunun üst şeridi: verinin sahte olduğunu ve hiçbir şeyin kaydedilmediğini söyler.
 * Yapışkan durur; yüksekliğini `--ust` değişkenine yazar ki kenar çubuğu altına sığsın.
 */
import { useEffect, useRef } from "react";
import { useT } from "@/i18n/react";
import { DEMO_DOWNLOAD_URL } from "./mode";

export function DemoBanner() {
  const t = useT();
  const d = t.demo;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--ust", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--ust");
    };
  }, []);
  return (
    <div
      ref={ref}
      role="note"
      data-testid="demo-banner"
      className="text-soluk bg-card sticky top-0 z-30 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 border-b px-8 py-2 text-center text-[13px]"
    >
      <span className="bg-pirinc/14 text-pirinc rounded-full px-2.5 py-0.5 text-xs font-bold">
        {d.label}
      </span>
      <span>{d.note}</span>
      <span aria-hidden>·</span>
      {DEMO_DOWNLOAD_URL ? (
        <a
          href={DEMO_DOWNLOAD_URL}
          target="_blank"
          rel="noreferrer"
          className="text-foreground decoration-pirinc hover:text-pirinc font-semibold underline underline-offset-4"
        >
          {d.download}
        </a>
      ) : (
        <span className="text-foreground font-semibold">{d.downloadText}</span>
      )}
    </div>
  );
}
