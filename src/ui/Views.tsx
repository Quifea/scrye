/**
 * Liste sayfaları: Kalemler; Ayarlar sayfasının bölümleri (hesaplar, kategoriler, genel).
 */
import { toast } from "sonner";
import { useState, type FocusEvent, type FormEvent } from "react";
import { Banknote, CreditCard, Landmark, Pencil, Plus, Trash2, X } from "lucide-react";
import { nextOccurrences, type IsoDate, type ItemKind } from "@/core";
import type { Account, AccountType, RuleItem, ScryeConfig, ScryeData } from "@/storage";
import { CurrencyPicker } from "./CurrencyPicker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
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
  describeRule,
  money,
  parseAmount,
  parseMonthDay,
  slugify,
  uniqueId,
} from "./model";
import { accountTypeChoices } from "./features";
import { AmountInput } from "./AmountInput";
import { currencySymbol } from "./currency";
import { filterAmountInput } from "./amountFilter";
import { Field } from "./TxDialogs";
import { PageHead } from "./PageHead";
import { CategoryIconButton } from "./IconPicker";
import { chosenColors, withCategoryStyle } from "./iconStyle";
import { categoryColors } from "./monthSummary";
import { reservedCategory } from "./categoryRename";
import { CategoryRenameDialog } from "./CategoryRenameDialog";
import type { ScryeState } from "./useScrye";

/** Ortak sayfa başlığı `PageHead.tsx`'te; buradan da alınabilsin. */
export { PageHead, PAGE_PAD } from "./PageHead";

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
            <h2 className="text-pirinc mb-1 text-base font-bold">{title}</h2>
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

// ---------- Ayarlar bölümleri (başlıkları Settings.tsx çizer) ----------

const ACCOUNT_ICONS: Record<AccountType, typeof Landmark> = {
  cash: Banknote,
  bank: Landmark,
  card: CreditCard,
};

export function AccountsSection({
  data,
  today,
  cards,
  save,
}: {
  data: ScryeData;
  today: IsoDate;
  /** Kredi kartı özelliği açık mı: kapalıyken yeni hesapta kart türü ve kart yardımı yok. */
  cards: boolean;
  save: (a: Account[], done: string) => Promise<boolean>;
}) {
  const t = useT();
  const v = t.views;
  const [name, setName] = useState("");
  const [picked, setType] = useState<AccountType>("bank");
  const choices = accountTypeChoices(cards);
  // Kart özelliği kapatılınca seçili "Kredi kartı" kalmasın.
  const type = choices.includes(picked) ? picked : "bank";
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
  const a2 = t.ayarlar2;
  const cols = "grid grid-cols-[minmax(0,1fr)_7.5rem_10rem_2.25rem] items-center gap-4";
  return (
    <div>
      <div className="overflow-hidden rounded-lg border">
        <div
          aria-hidden
          className={cn(
            cols,
            "bg-foreground/3 text-soluk-2 border-b px-4 py-2 text-[11px] font-bold tracking-[0.06em] uppercase",
          )}
        >
          <span>{a2.colAccount}</span>
          <span>{a2.colType}</span>
          <span className="text-right">{a2.colOpening}</span>
          <span />
        </div>
        <ul className="m-0 list-none divide-y p-0" data-testid="accounts">
          {data.accounts.map((a) => {
            const Icon = ACCOUNT_ICONS[a.type];
            return (
              <li key={a.id} className={cn(cols, "px-4 py-3")}>
                <span className="flex min-w-0 items-center gap-3">
                  <span className="bg-yuzey-2 text-soluk grid size-9 shrink-0 place-items-center rounded-xl">
                    <Icon aria-hidden className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{a.name}</span>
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
                  </span>
                </span>
                <span>
                  <span className="text-soluk inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold">
                    {v.accountTypes[a.type]}
                  </span>
                </span>
                <span className="text-right">
                  {a.openingBalance !== undefined ? (
                    <>
                      <span
                        className={cn(
                          "block text-sm font-semibold tabular-nums",
                          a.openingBalance < 0 && "text-muhur-acik",
                        )}
                      >
                        {money(a.openingBalance)}
                      </span>
                      {a.openingDate && (
                        <span className="text-soluk block text-xs">{dayMonth(a.openingDate)}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-soluk-2 text-sm">{a2.noOpening}</span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-soluk hover:text-muhur-acik"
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
            );
          })}
        </ul>
      </div>
      <h3 className="mt-6 mb-3 text-sm font-bold">{a2.addAccount}</h3>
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
              {choices.map((x) => (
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
        <Field
          label={isCard ? v.currentDebt(currencySymbol()) : v.currentBalance(currencySymbol())}
          id="acc-opening"
        >
          <AmountInput
            id="acc-opening"
            value={opening}
            onChange={(e) => setOpening(filterAmountInput(e.target.value, { negative: true }))}
            placeholder={t.common.amountPlaceholder}
            wrapperClassName="w-36"
          />
        </Field>
        <Button type="submit" variant="outline" size="lg">
          <Plus /> {t.common.add}
        </Button>
      </form>
      {cards && (
        <p className="text-soluk mt-4 max-w-[68ch] text-xs leading-relaxed">{v.cardHelp}</p>
      )}
    </div>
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
  const box = "h-7 w-11 rounded-md px-1 text-center text-[13px] md:text-[13px]";
  return (
    <span
      className="text-soluk mt-1 flex items-center gap-1.5 text-xs"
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

export function CategoriesSection({
  data,
  save,
  store,
  run,
}: {
  data: ScryeData;
  save: (c: ScryeConfig, done: string) => Promise<boolean>;
} & Pick<ScryeState, "store" | "run">) {
  const t = useT();
  const v = t.views;
  const cats = categoriesOf(data);
  const [renaming, setRenaming] = useState<string | null>(null);
  const colors = categoryColors(cats, cats, chosenColors(data));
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
  const uses = new Map<string, number>();
  for (const c of [
    ...data.items.map((i) => i.category),
    ...data.transactions.map((t) => t.category),
  ]) {
    if (c) uses.set(c, (uses.get(c) ?? 0) + 1);
  }
  return (
    <div>
      {/* İki sütunlu tablo: hücre çizgileri kenarda taşar, kap keser (-mr-px -mb-px). */}
      <div className="overflow-hidden rounded-lg border">
        <ul
          className="m-0 -mr-px -mb-px grid list-none grid-cols-2 p-0 max-[700px]:grid-cols-1"
          data-testid="categories"
        >
          {cats.map((c) => (
            <li key={c} className="flex items-center gap-2 border-r border-b py-2 pr-2 pl-3">
              <CategoryIconButton
                data={data}
                category={c}
                color={colors.get(c.toLocaleLowerCase("tr")) ?? -1}
                save={save}
              />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c}</span>
              <span className="text-soluk text-xs tabular-nums">
                {t.ayarlar2.categoryUses(uses.get(c) ?? 0)}
              </span>
              {!reservedCategory(c) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-soluk hover:text-pirinc"
                  aria-label={v.renameCategory(c)}
                  title={v.renameCategory(c)}
                  onClick={() => setRenaming(c)}
                >
                  <Pencil />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="text-soluk hover:text-muhur-acik"
                aria-label={v.removeCategory(c)}
                title={used.has(c) ? v.categoryInUse : t.common.remove}
                disabled={used.has(c)}
                onClick={() =>
                  save(
                    {
                      ...data.config,
                      categories: cats.filter((x) => x !== c),
                      categoryIcons: withCategoryStyle(data.config, c, undefined),
                    },
                    t.common.removed(c),
                  )
                }
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      </div>
      {renaming !== null && (
        <CategoryRenameDialog
          category={renaming}
          store={store}
          run={run}
          onClose={() => setRenaming(null)}
        />
      )}
      <h3 className="mt-6 mb-3 text-sm font-bold">{t.ayarlar2.addCategory}</h3>
      <form onSubmit={add} className="flex items-end gap-3">
        <Field label={v.newCategory} id="cat-name">
          <Input
            id="cat-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={v.categoryPlaceholder}
            className="w-64"
          />
        </Field>
        <Button type="submit" variant="outline" size="lg">
          <Plus /> {t.common.add}
        </Button>
      </form>
    </div>
  );
}

export function SettingsSection({
  data,
  save,
}: {
  data: ScryeData;
  save: (c: ScryeConfig, done: string) => Promise<boolean>;
}) {
  const t = useT();
  const v = t.views;
  const [pendingCurrency, setPendingCurrency] = useState<string>();
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [nick, setNick] = useState(data.config.nick ?? "");
  const [budget, setBudget] = useState(
    data.config.variableBudget ? amountInput(data.config.variableBudget) : "",
  );
  const [buffer, setBuffer] = useState(data.config.buffer ? amountInput(data.config.buffer) : "");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const b = budget.trim() ? parseAmount(budget) : undefined;
    if (b === null) return setError(t.common.budgetHint);
    const buf = buffer.trim() ? parseAmount(buffer) : undefined;
    if (buf === null || (buf !== undefined && buf <= 0)) return setError(v.bufferInvalid);
    setError(null);
    await save(
      { ...data.config, nick: nick.trim() || undefined, variableBudget: b, buffer: buf },
      v.settingsSaved,
    );
  };
  return (
    <form onSubmit={submit} className="grid max-w-2xl grid-cols-2 gap-x-4 gap-y-5">
      <LanguagePicker />
      <CurrencyPicker
        id="set-currency"
        value={data.config.currency}
        onChange={setPendingCurrency}
      />
      {pendingCurrency && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !savingCurrency) setPendingCurrency(undefined);
          }}
        >
          <DialogContent showCloseButton={!savingCurrency}>
            <DialogHeader>
              <DialogTitle>{v.changeCurrency(data.config.currency, pendingCurrency)}</DialogTitle>
              <DialogDescription>{v.currencyWarning}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingCurrency}
                onClick={() => setPendingCurrency(undefined)}
              >
                {t.common.cancel}
              </Button>
              <Button
                type="button"
                data-testid="confirm-currency"
                disabled={savingCurrency}
                onClick={async () => {
                  setSavingCurrency(true);
                  const ok = await save(
                    { ...data.config, currency: pendingCurrency },
                    v.settingsSaved,
                  );
                  setSavingCurrency(false);
                  if (ok) setPendingCurrency(undefined);
                }}
              >
                {v.confirmCurrency}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <Field label={v.nick} id="set-nick">
        <Input id="set-nick" value={nick} onChange={(e) => setNick(e.target.value)} />
      </Field>
      <div className="grid gap-1.5">
        <Field label={v.variableBudget(currencySymbol())} id="set-budget">
          <AmountInput
            id="set-budget"
            type={amountsHidden() ? "password" : "text"}
            value={budget}
            onChange={(e) => setBudget(filterAmountInput(e.target.value))}
            placeholder={v.variablePlaceholder}
          />
        </Field>
        <p className="text-soluk text-xs leading-relaxed">{v.variableHelp}</p>
      </div>
      <div className="grid gap-1.5">
        <Field label={v.buffer} id="set-buffer">
          <AmountInput
            id="set-buffer"
            type={amountsHidden() ? "password" : "text"}
            value={buffer}
            onChange={(e) => setBuffer(filterAmountInput(e.target.value))}
            placeholder={v.bufferPlaceholder}
            data-testid="set-buffer"
          />
        </Field>
        <p className="text-soluk text-xs leading-relaxed">{v.bufferHelp}</p>
      </div>
      {error && <p className="text-muhur-acik col-span-2 text-sm">{error}</p>}
      <Button type="submit" size="lg" className="col-span-2 justify-self-start">
        {t.common.save}
      </Button>
    </form>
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
      <span className="text-soluk text-[13px] leading-none font-semibold select-none" id="set-lang">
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
