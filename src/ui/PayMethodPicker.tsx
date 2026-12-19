/**
 * Shared Cash, Card, and Credit picker. `payMethod.ts` determines available methods and their
 * destination accounts.
 */
import type { Account } from "@/storage";
import { Label } from "@/components/ui/label";
import { useT } from "@/i18n/react";
import { Segmented } from "./ledgerUi";
import { accountOnMethod, methodOfAccount, pickerMethods, type PayMethod } from "./payMethod";

/**
 * Cash, Card, and Credit segments. `income` adjusts descriptions for deposits. Each segment derives
 * its test ID from the supplied ID and method.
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
 * The field stores an account ID. Keep it if it matches the selected method, otherwise use that
 * method's first account. Hide the picker if there are no methods or the record already uses the
 * only method.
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
