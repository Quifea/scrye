/**
 * Scrye işareti: uygulama simgesiyle aynı çizim (ufukta güneş, suda düzensiz yansıma çubukları),
 * renkleri temanın değişkenlerinden; yanında ad. Simge dosyaları `design/icon/temalar/`.
 */
const BARS: [number, number, number][] = [
  [300, 18, 604],
  [236, 15, 638],
  [268, 13, 668],
  [168, 11, 694],
  [206, 9, 716],
  [96, 8, 736],
];

export function Mark({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`font-display flex items-center gap-2.5 text-[19px] font-bold tracking-tight ${className}`}
    >
      <svg viewBox="64 64 896 896" className="size-8 shrink-0" aria-hidden="true">
        <rect
          x="64"
          y="64"
          width="896"
          height="896"
          rx="196"
          fill="var(--sayfa)"
          stroke="var(--cizgi)"
          strokeWidth="24"
        />
        <circle cx="512" cy="420" r="158" fill="var(--pirinc)" />
        <rect x="184" y="572" width="656" height="16" rx="4" fill="var(--kemik)" />
        {BARS.map(([w, h, y], i) => (
          <rect
            key={y}
            x={512 - w / 2}
            y={y}
            width={w}
            height={h + 4}
            rx={(h + 4) / 2}
            fill="var(--ikon-yansima, var(--pirinc))"
            opacity={1 - i * 0.13}
          />
        ))}
      </svg>
      {compact ? <span className="sr-only">Scrye</span> : "Scrye"}
    </div>
  );
}
