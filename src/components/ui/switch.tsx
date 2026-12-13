import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

/** Açma kapama anahtarı. Kapalı: iç yüzey yuva, soluk düğme. Açık: vurgu yuva, vurgu yazısı renginde düğme. */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border p-[2px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 data-checked:border-pirinc data-checked:bg-pirinc data-unchecked:border-cizgi data-unchecked:bg-yuzey-2 data-disabled:cursor-not-allowed data-disabled:opacity-55",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-[18px] rounded-full shadow-sm transition-transform data-checked:translate-x-5 data-checked:bg-vurgu-yazi data-unchecked:translate-x-0 data-unchecked:bg-soluk"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
