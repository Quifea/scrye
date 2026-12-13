/**
 * Liste sayfaları: Kalemler, İşlemler, Hesaplar (hesaplar, kategoriler, ayarlar).
 */
import { toast } from "sonner";
import { useState, type FocusEvent, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { nextOccurrences, sumMoney, type IsoDate, type ItemKind } from "@/core";
import type {
  Account,
  AccountType,
  RuleItem,
  ScryeConfig,
  ScryeData,
  Transaction,
} from "@/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LANGS, setLang, type Lang } from "@/i18n";
import { useLang, useT } from "@/i18n/react";
import {
  amountInput,
  amountsHidden,
  cardDaysEdit,
  categoriesOf,
  dayMonth,
  dayMonthWeekday,
  describeRule,
  money,
  monthTitle,
  parseAmount,
  parseMonthDay,
  shiftMonth,
  slugify,
  uniqueId,
} from "./model";
import type { Run } from "./useScrye";
import { Field } from "./TxDialogs";

function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-baseline gap-4">
      <h1 className="font-display text-[44px] leading-none font-medium">{title}</h1>
      <div className="flex flex-1 flex-wrap justify-end gap-2">{children}</div>
    </div>
  );
}

// ---------- Kalemler ----------

export function ItemsView({
  data,
  today,
  onNew,
  onEdit,
}: {
  data: ScryeData;
  today: IsoDate;
  onNew: (kind: ItemKind) => void;
  onEdit: (item: RuleItem) => void;
}) {
  const t = useT();
  const groups: { kind: ItemKind; title: string }[] = [
    { kind: "income", title: t.common.incomes },
    { kind: "expense", title: t.common.expenses },
  ];
  return (
    <div className="max-w-4xl px-8 pt-7 pb-10">
      <PageHead title={t.views.items}>
        <Button variant="outline" onClick={() => onNew("income")}>
          <Plus /> {t.common.income}
        </Button>
        <Button onClick={() => onNew("expense")} data-testid="new-item">
          <Plus /> {t.common.expense}
        </Button>
      </PageHead>
      {data.items.length === 0 && (
        <p className="text-soluk max-w-[60ch] text-lg">{t.views.noItems}</p>
      )}
      {groups.map(({ kind, title }) => {
        const list = data.items.filter((i) => i.kind === kind).sort((a, b) => b.amount - a.amount);
        if (list.length === 0) return null;
        return (
          <section key={kind} className="mb-8">
            <h2 className="font-display text-pirinc mb-1 text-xl font-medium italic">{title}</h2>
            <ul className="m-0 list-none p-0" data-testid={`items-${kind}`}>
              {list.map((item) => {
                const next = safeNext(item, today);
                const broken = data.brokenFiles.some((f) => f.endsWith(`/${item.id}.md`));
                return (
                  <li key={item.id} className="border-b">
                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      disabled={broken}
                      className="hover:bg-sayfa grid w-full cursor-pointer grid-cols-[1fr_auto] gap-x-4 px-2 py-3 text-left focus-visible:outline-2 disabled:cursor-not-allowed"
                    >
                      <span className="text-[17px]">
                        {item.name}
                        {item.category && (
                          <span className="text-soluk ml-2 text-sm">{item.category}</span>
                        )}
                      </span>
                      <span className={cn("text-right", kind === "income" && "text-yosun")}>
                        {money(kind === "income" ? item.amount : -item.amount, { signed: true })}
                      </span>
                      <span className="text-soluk text-sm">{describeRule(item.rule)}</span>
                      <span className="text-soluk text-right text-sm">
                        {next ? t.common.next(dayMonth(next)) : t.common.ended}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function safeNext(item: RuleItem, today: IsoDate): IsoDate | null {
  try {
    return nextOccurrences(item.rule, today, 1)[0]?.date ?? null;
  } catch {
    return null;
  }
}

// ---------- İşlemler ----------

export function TransactionsView({
  data,
  today,
  onNew,
  onEdit,
}: {
  data: ScryeData;
  today: IsoDate;
  onNew: () => void;
  onEdit: (tx: Transaction) => void;
}) {
  const tt = useT();
  const [month, setMonth] = useState(today.slice(0, 7));
  const list = data.transactions
    .filter((t) => t.date.startsWith(month))
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date)));
  const income = sumMoney(list.filter((t) => t.kind === "income").map((t) => t.amount));
  const expense = sumMoney(list.filter((t) => t.kind === "expense").map((t) => t.amount));
  const byDate = new Map<IsoDate, Transaction[]>();
  for (const t of list) byDate.set(t.date, [...(byDate.get(t.date) ?? []), t]);

  return (
    <div className="max-w-4xl px-8 pt-7 pb-10">
      <PageHead title={tt.views.transactions}>
        <Button
          variant="outline"
          onClick={() => setMonth(shiftMonth(month, -1))}
          aria-label={tt.common.prevMonth}
        >
          ‹
        </Button>
        <span className="font-display self-center px-2 text-xl">{monthTitle(month)}</span>
        <Button
          variant="outline"
          onClick={() => setMonth(shiftMonth(month, 1))}
          aria-label={tt.common.nextMonth}
        >
          ›
        </Button>
        <Button onClick={onNew} className="ml-3">
          <Plus /> {tt.shell.addExpense}
        </Button>
      </PageHead>
      <p className="text-soluk mb-4">
        {tt.views.actualLead} <span className="text-yosun">{money(income, { signed: true })}</span>{" "}
        {tt.views.actualIncome} <span className="text-foreground">{money(-expense)}</span>{" "}
        {tt.views.actualExpense}
      </p>
      {list.length === 0 && <p className="text-soluk text-lg">{tt.views.noTx}</p>}
      <ul className="m-0 list-none p-0" data-testid="transactions">
        {[...byDate].map(([date, txs]) => (
          <li key={date}>
            <div className="text-pirinc font-display mt-5 mb-1 text-base font-medium italic">
              {dayMonthWeekday(date)}
            </div>
            <ul className="m-0 list-none p-0">
              {txs.map((t) => {
                const item = t.itemId ? data.items.find((i) => i.id === t.itemId) : undefined;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onEdit(t)}
                      className="hover:bg-sayfa flex w-full cursor-pointer items-baseline gap-2 px-2 py-1.5 text-left"
                    >
                      <span>
                        {item?.name ??
                          (t.note ||
                            t.category ||
                            (t.kind === "income" ? tt.common.income : tt.common.spending))}
                      </span>
                      {item && t.planned && (
                        <span className="text-soluk text-sm">
                          {tt.views.plannedOn(dayMonth(t.planned))}
                        </span>
                      )}
                      {!item && t.category && t.note && (
                        <span className="text-soluk text-sm">{t.category}</span>
                      )}
                      <span className="leader" aria-hidden="true" />
                      <span className={cn(t.kind === "income" && "text-yosun")}>
                        {money(t.kind === "income" ? t.amount : -t.amount, { signed: true })}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- Hesaplar ve ayarlar ----------

const ACCOUNT_TYPES: AccountType[] = ["cash", "bank", "card"];

export function AccountsView({
  data,
  today,
  store,
  run,
}: {
  data: ScryeData;
  today: IsoDate;
  store: {
    saveAccounts: (a: Account[]) => Promise<void>;
    saveConfig: (c: ScryeConfig) => Promise<void>;
  };
  run: Run;
}) {
  return (
    <div className="grid max-w-5xl gap-12 px-8 pt-7 pb-10">
      <AccountsSection
        data={data}
        today={today}
        save={(list, done) => run(() => store.saveAccounts(list), done)}
      />
      <div className="grid gap-12 md:grid-cols-2">
        <CategoriesSection data={data} save={(c, done) => run(() => store.saveConfig(c), done)} />
        <SettingsSection data={data} save={(c, done) => run(() => store.saveConfig(c), done)} />
      </div>
    </div>
  );
}

function AccountsSection({
  data,
  today,
  save,
}: {
  data: ScryeData;
  today: IsoDate;
  save: (a: Account[], done: string) => Promise<boolean>;
}) {
  const t = useT();
  const v = t.views;
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("bank");
  const [opening, setOpening] = useState("");
  const [statementDay, setStatementDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const isCard = type === "card";
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = uniqueId(slugify(name), new Set(data.accounts.map((a) => a.id)));
    const amount = opening.trim() ? parseAmount(opening.replace(/^[-−]/, "")) : null;
    if (opening.trim() && amount === null) {
      toast.error(t.common.amountHint);
      return;
    }
    if (isCard && (statementDay.trim() || dueDay.trim())) {
      if (!parseMonthDay(statementDay) || !parseMonthDay(dueDay)) {
        toast.error(v.cardDaysError);
        return;
      }
    }
    const account: Account = { id, name: name.trim(), type };
    if (amount !== null) {
      // Kartta girilen tutar borçtur; toplam bakiyeden düşer.
      account.openingBalance = isCard ? -Math.abs(amount) : amount;
      account.openingDate = today;
    }
    if (isCard) {
      const s = parseMonthDay(statementDay);
      const d = parseMonthDay(dueDay);
      if (s) account.statementDay = s;
      if (d) account.dueDay = d;
    }
    if (await save([...data.accounts, account], t.common.added(account.name))) {
      setName("");
      setOpening("");
      setStatementDay("");
      setDueDay("");
    }
  };
  return (
    <section>
      <PageHead title={v.accounts} />
      <ul className="m-0 mb-5 list-none p-0" data-testid="accounts">
        {data.accounts.map((a) => (
          <li key={a.id} className="flex items-baseline gap-3 border-b px-2 py-2.5">
            <span className="text-[17px]">{a.name}</span>
            <span className="text-soluk text-sm">{v.accountTypes[a.type]}</span>
            {a.type === "card" && (
              <CardDays
                account={a}
                save={(next) =>
                  save(
                    data.accounts.map((x) => (x.id === a.id ? next : x)),
                    v.daysSaved(a.name),
                  )
                }
              />
            )}
            <span className="leader" aria-hidden="true" />
            <span className="text-soluk text-sm">
              {a.openingBalance !== undefined
                ? v.opening(money(a.openingBalance), a.openingDate ? dayMonth(a.openingDate) : null)
                : ""}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={v.deleteAccount(a.name)}
              disabled={
                data.items.some((i) => i.accountId === a.id) ||
                data.transactions.some((t) => t.accountId === a.id)
              }
              title={v.cantDelete}
              onClick={() =>
                save(
                  data.accounts.filter((x) => x.id !== a.id),
                  t.common.deleted(a.name),
                )
              }
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <Field label={v.newAccount} id="acc-name">
          <Input
            id="acc-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={v.accountPlaceholder}
            className="w-56"
          />
        </Field>
        <Field label={t.common.kind} id="acc-type">
          <Select value={type} onValueChange={(x) => setType(x as AccountType)}>
            <SelectTrigger id="acc-type" className="w-40">
              <SelectValue>{(x: AccountType) => v.accountTypes[x]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {ACCOUNT_TYPES.map((x) => (
                <SelectItem key={x} value={x}>
                  {v.accountTypes[x]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {isCard && (
          <>
            <Field label={v.statementDay} id="acc-statement">
              <Input
                id="acc-statement"
                inputMode="numeric"
                value={statementDay}
                onChange={(e) => setStatementDay(e.target.value)}
                placeholder={v.egDay(10)}
                className="w-24"
              />
            </Field>
            <Field label={v.dueDay} id="acc-due">
              <Input
                id="acc-due"
                inputMode="numeric"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                placeholder={v.egDay(20)}
                className="w-24"
              />
            </Field>
          </>
        )}
        <Field label={isCard ? v.currentDebt : v.currentBalance} id="acc-opening">
          <Input
            id="acc-opening"
            inputMode="decimal"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
            placeholder={t.common.amountPlaceholder}
            className="w-36"
          />
        </Field>
        <Button type="submit" variant="outline">
          <Plus /> {t.common.add}
        </Button>
      </form>
      <p className="text-soluk mt-3 max-w-[62ch] text-sm">{v.cardHelp}</p>
    </section>
  );
}

/**
 * Kart satırında kesim ve son ödeme günü. İki kutu tek birimdir: odak ikisinin dışına çıkınca
 * (kutular arası geçişte değil) geçerliyse tek yazmayla kaydedilir.
 */
function CardDays({ account, save }: { account: Account; save: (a: Account) => void }) {
  const t = useT();
  const v = t.views;
  const [statement, setStatement] = useState(String(account.statementDay ?? ""));
  const [due, setDue] = useState(String(account.dueDay ?? ""));
  const commit = (e: FocusEvent<HTMLElement>) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    const edit = cardDaysEdit(account, statement, due);
    if (edit.kind === "invalid") {
      toast.error(v.cardDaysError);
      setStatement(String(account.statementDay ?? ""));
      setDue(String(account.dueDay ?? ""));
      return;
    }
    if (edit.kind === "save") save(edit.account);
  };
  const box = "h-7 w-12 px-1.5 text-center text-sm";
  return (
    <span
      className="text-soluk flex items-center gap-1.5 text-sm"
      data-testid={`card-days-${account.id}`}
      onBlur={commit}
    >
      {v.statementShort}
      <Input
        aria-label={v.statementOf(account.name)}
        inputMode="numeric"
        value={statement}
        onChange={(e) => setStatement(e.target.value)}
        className={box}
      />
      {v.dueShort}
      <Input
        aria-label={v.dueOf(account.name)}
        inputMode="numeric"
        value={due}
        onChange={(e) => setDue(e.target.value)}
        className={box}
      />
    </span>
  );
}

function CategoriesSection({
  data,
  save,
}: {
  data: ScryeData;
  save: (c: ScryeConfig, done: string) => Promise<boolean>;
}) {
  const t = useT();
  const v = t.views;
  const cats = categoriesOf(data);
  const used = new Set([
    ...data.items.map((i) => i.category),
    ...data.transactions.map((t) => t.category),
  ]);
  const [name, setName] = useState("");
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n || cats.some((c) => c.toLocaleLowerCase("tr") === n.toLocaleLowerCase("tr"))) return;
    if (await save({ ...data.config, categories: [...cats, n] }, v.categoryAdded(n))) setName("");
  };
  return (
    <section>
      <h2 className="font-display mb-3 text-[30px] font-medium">{v.categories}</h2>
      <ul className="m-0 mb-4 flex list-none flex-wrap gap-2 p-0" data-testid="categories">
        {cats.map((c) => (
          <li
            key={c}
            className="bg-sayfa flex items-center gap-1 rounded-sm border py-1 pr-1 pl-3 text-sm"
          >
            {c}
            <button
              type="button"
              className="text-soluk hover:text-foreground disabled:opacity-30 grid size-5 cursor-pointer place-items-center rounded-sm disabled:cursor-not-allowed"
              aria-label={v.removeCategory(c)}
              title={used.has(c) ? v.categoryInUse : t.common.remove}
              disabled={used.has(c)}
              onClick={() =>
                save(
                  { ...data.config, categories: cats.filter((x) => x !== c) },
                  t.common.removed(c),
                )
              }
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex items-end gap-2">
        <Field label={v.newCategory} id="cat-name">
          <Input
            id="cat-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={v.categoryPlaceholder}
            className="w-56"
          />
        </Field>
        <Button type="submit" variant="outline">
          <Plus /> {t.common.add}
        </Button>
      </form>
    </section>
  );
}

function SettingsSection({
  data,
  save,
}: {
  data: ScryeData;
  save: (c: ScryeConfig, done: string) => Promise<boolean>;
}) {
  const t = useT();
  const v = t.views;
  const [nick, setNick] = useState(data.config.nick ?? "");
  const [budget, setBudget] = useState(
    data.config.variableBudget ? amountInput(data.config.variableBudget) : "",
  );
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const b = budget.trim() ? parseAmount(budget) : undefined;
    if (b === null) return setError(t.common.budgetHint);
    setError(null);
    await save(
      { ...data.config, nick: nick.trim() || undefined, variableBudget: b },
      v.settingsSaved,
    );
  };
  return (
    <section>
      <h2 className="font-display mb-3 text-[30px] font-medium">{v.settings}</h2>
      <form onSubmit={submit} className="grid max-w-sm gap-4">
        <LanguagePicker />
        <Field label={v.nick} id="set-nick">
          <Input id="set-nick" value={nick} onChange={(e) => setNick(e.target.value)} />
        </Field>
        <Field label={v.variableBudget} id="set-budget">
          <Input
            id="set-budget"
            type={amountsHidden() ? "password" : "text"}
            inputMode="decimal"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder={v.variablePlaceholder}
          />
        </Field>
        <p className="text-soluk -mt-2 text-sm">{v.variableHelp}</p>
        {error && <p className="text-muhur-acik text-sm">{error}</p>}
        <Button type="submit" variant="outline" className="justify-self-start">
          {t.common.save}
        </Button>
      </form>
    </section>
  );
}

/**
 * Arayüz dili seçici (TR | EN). Seçim hemen uygulanır ve bu bilgisayarda hatırlanır; veri
 * dosyalarının dili değişmez.
 */
function LanguagePicker() {
  const t = useT();
  const lang = useLang();
  return (
    <div className="grid gap-1.5">
      <span className="text-sm leading-none font-medium select-none" id="set-lang">
        {t.views.language}
      </span>
      <ToggleGroup
        value={[lang]}
        onValueChange={(v: string[]) => v[0] && setLang(v[0] as Lang)}
        variant="outline"
        aria-labelledby="set-lang"
        className="justify-self-start"
        data-testid="lang-picker"
      >
        {LANGS.map((l) => (
          <ToggleGroupItem key={l} value={l} lang={l}>
            {l.toUpperCase()}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
