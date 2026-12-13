import * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg px-3 py-2.5 text-[15px] md:text-sm border border-input bg-foreground/4 transition-[color,background-color,border-color,box-shadow] outline-none placeholder:text-soluk-2 hover:border-[color-mix(in_srgb,var(--cizgi),var(--foreground)_14%)] focus-visible:border-ring focus-visible:bg-transparent focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
