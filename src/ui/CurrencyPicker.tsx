import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/i18n/react";
import { CURRENCIES, currencySymbol } from "./currency";

function option(code: string) {
  const symbol = currencySymbol(code);
  return code === symbol ? code : `${code} (${symbol})`;
}

export function CurrencyPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
}) {
  const t = useT();
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{t.views.currency}</Label>
      <Select
        value={value}
        onValueChange={(code) => {
          if (code && code !== value) onChange(code);
        }}
      >
        <SelectTrigger className="w-40" id={id} data-testid={id}>
          <SelectValue>{option(value)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {CURRENCIES.map((code) => (
            <SelectItem key={code} value={code}>
              {option(code)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
