/** Scrye işareti: vurgu renginde yuvarlak kare içinde ayna ve nakit akışı çizgisi, yanında ad. */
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
      <span className="bg-pirinc text-vurgu-yazi grid size-8 place-items-center rounded-[10px]">
        <svg
          viewBox="0 0 24 24"
          className="size-[18px]"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          {/* Uygulama simgesiyle aynı: ayna halkası, içinde yükselen nakit akışı çizgisi. */}
          <circle cx="12" cy="12" r="8.6" strokeWidth="2.2" />
          <path
            d="M6.6 14.6h2.4v-1h2.2v.5h1.8v-2.3h2v-1.4h2.4"
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {compact ? <span className="sr-only">Scrye</span> : "Scrye"}
    </div>
  );
}
