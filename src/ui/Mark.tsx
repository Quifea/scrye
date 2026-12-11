/** Scrye işareti: pirinç halkalı küçük ayna. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <div className={`font-display flex items-center gap-2.5 text-[22px] font-bold ${className}`}>
      <svg
        viewBox="0 0 24 24"
        className="text-pirinc size-[22px]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 3.5v17M3.5 12h17" strokeOpacity=".5" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      Scrye
    </div>
  );
}
