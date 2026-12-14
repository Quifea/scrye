/**
 * Ödeme yolu seçicisi: yalnız Nakit / Kart / Kredi; hesap adı hiç görünmez. Hızlı giriş,
 * işlem ve kalem pencereleri ve senaryo bunu kullanır. Hangi yolun gösterileceği ve hangi hesaba
 * yazılacağı `payMethod.ts`'de (React bilmez, testli); burası yalnız görünüm.
 */
import type { Account } from "@/storage";
import { Label } from "@/components/ui/label";
import { useT } from "@/i18n/react";
import { Segmented } from "./ledgerUi";
import { accountOnMethod, methodOfAccount, pickerMethods, type PayMethod } from "./payMethod";

/**
 * Nakit / Kart / Kredi bölmeli seçicisi. `income` gelirde açıklamaları değiştirir (Kart = banka
 * hesabına yatar). `data-testid` verilirse her bölme `<testid>-<yol>` alır.
 */
export function PayMethodPicker({
  methods,
  value,
  onChange,
  label,
  income,
  full,
  size,
  className,
  id,
  "data-testid": testId,
}: {
  methods: readonly PayMethod[];
  value: PayMethod | undefined;
  onChange: (m: PayMethod) => void;
  label: string;
  income?: boolean;
  full?: boolean;
  size?: "sm" | "md";
  className?: string;
  id?: string;
  "data-testid"?: string;
}) {
  const g = useT().giris;
  const titles = income ? g.incomeTitles : g.methodTitles;
  return (
    <Segmented<PayMethod>
      value={value}
      onChange={onChange}
      label={label}
      full={full}
      size={size}
      className={className}
      id={id}
      data-testid={testId}
      options={methods.map((m) => ({
        value: m,
        label: g.methods[m],
        title: titles[m],
        testId: testId && `${testId}-${m}`,
      }))}
    />
  );
}

/**
 * Pencerelerdeki alan: etiket ve seçici; değer bir hesap kimliği. Kaydın hesabı seçilen yolun
 * türündeyse korunur, yol değişince o türün ilk hesabı yazılır (`accountOnMethod`). Gösterilecek
 * yol yoksa (hiç hesap yok, ya da tek yol ve kayıt zaten orada) hiçbir şey çizmez.
 */
export function PayMethodField({
  accounts,
  accountId,
  onChange,
  income,
  id,
  "data-testid": testId,
}: {
  accounts: readonly Account[];
  accountId: string | undefined;
  onChange: (accountId: string | undefined) => void;
  income?: boolean;
  id: string;
  "data-testid"?: string;
}) {
  const g = useT().giris;
  const methods = pickerMethods(accounts, accountId);
  if (methods.length === 0) return null;
  const label = income ? g.incomeMethod : g.payMethod;
  return (
    <div className="grid content-start gap-2">
      <Label>{label}</Label>
      <PayMethodPicker
        id={id}
        methods={methods}
        value={methodOfAccount(accounts, accountId)}
        onChange={(m) => onChange(accountOnMethod(accounts, accountId, m))}
        label={label}
        income={income}
        full
        className="min-h-9"
        data-testid={testId}
      />
    </div>
  );
}
