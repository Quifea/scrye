import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

/** Açma kapama anahtarı. Kapalı: koyu yuva, soluk düğme. Açık: pirinç yuva, koyu düğme. */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full border p-[2px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-pirinc data-checked:bg-pirinc data-unchecked:border-cizgi data-unchecked:bg-background data-disabled:cursor-not-allowed data-disabled:opacity-55",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-4 rounded-full transition-transform data-checked:translate-x-[18px] data-checked:bg-background data-unchecked:translate-x-0 data-unchecked:bg-soluk/55"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
