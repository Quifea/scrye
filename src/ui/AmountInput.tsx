import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { currencyAffixes } from "./currency";

type Props = ComponentProps<"input"> & {
  currency?: string;
  wrapperClassName?: string;
  placeholderIncludesCurrency?: boolean;
};

/** Simge düzenlenebilir değerin dışında kalır. */
export function AmountInput({
  currency,
  wrapperClassName,
  className,
  placeholderIncludesCurrency,
  ...props
}: Props) {
  const { prefix, symbol } = currencyAffixes(currency);
  const showSymbol = !placeholderIncludesCurrency || !!props.value;
  return (
    <span className={cn("relative block min-w-0", wrapperClassName)}>
      <Input
        {...props}
        inputMode="decimal"
        className={cn(
          className,
          showSymbol && (prefix ? (symbol.length > 1 ? "pl-13" : "pl-8") : "pr-8"),
        )}
      />
      {showSymbol && (
        <span
          aria-hidden
          className={cn(
            "text-soluk pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm font-semibold",
            prefix ? "left-3" : "right-3",
          )}
        >
          {symbol}
        </span>
      )}
    </span>
  );
}
