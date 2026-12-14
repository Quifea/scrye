/** Scrye işareti: vurgu renginde yuvarlak kare içinde küçük ayna, yanında ad. */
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
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M12 4v16M4 12h16" strokeOpacity=".45" />
          <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
        </svg>
      </span>
      {compact ? <span className="sr-only">Scrye</span> : "Scrye"}
    </div>
  );
}
