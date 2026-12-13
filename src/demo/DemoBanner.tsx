/** Web demosunun üst şeridi: verinin sahte olduğunu ve hiçbir şeyin kaydedilmediğini söyler. */
import { useT } from "@/i18n/react";
import { DEMO_DOWNLOAD_URL } from "./mode";

export function DemoBanner() {
  const t = useT();
  const d = t.demo;
  return (
    <div
      role="note"
      data-testid="demo-banner"
      className="text-soluk flex flex-wrap items-baseline justify-center gap-x-2 border-b border-[var(--cizgi)] bg-[#2a241d] px-8 py-1.5 text-center text-sm"
    >
      <span className="font-display text-[var(--pirinc)] italic">{d.label}</span>
      <span aria-hidden>·</span>
      <span>{d.note}</span>
      <span aria-hidden>·</span>
      {DEMO_DOWNLOAD_URL ? (
        <a
          href={DEMO_DOWNLOAD_URL}
          target="_blank"
          rel="noreferrer"
          className="text-[var(--kemik)] underline decoration-[var(--pirinc)] underline-offset-4 hover:text-[var(--pirinc)]"
        >
          {d.download}
        </a>
      ) : (
        <span className="text-[var(--kemik)]">{d.downloadText}</span>
      )}
    </div>
  );
}
