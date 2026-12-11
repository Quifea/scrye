/**
 * Liste sayfaları: Kalemler, İşlemler, Hesaplar (hesaplar, kategoriler, ayarlar).
 */
import { useState, type FormEvent } from "react";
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
import {
  amountInput,
  categoriesOf,
  dayMonth,
  dayMonthWeekday,
  describeRule,
  money,
  monthTitle,
  parseAmount,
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
  const groups: { kind: ItemKind; title: string }[] = [
    { kind: "income", title: "Gelirler" },
    { kind: "expense", title: "Giderler" },
  ];
  return (
    <div className="max-w-4xl px-8 pt-7 pb-10">
      <PageHead title="Kalemler">
        <Button variant="outline" onClick={() => onNew("income")}>
          <Plus /> Gelir
        </Button>
        <Button onClick={() => onNew("expense")} data-testid="new-item">
          <Plus /> Gider
        </Button>
      </PageHead>
      {data.items.length === 0 && (
        <p className="text-soluk max-w-[60ch] text-lg">
          Henüz kalem yok. Maaşını ve kiranı ekleyerek başla; Almanak gerisini hesaplar.
        </p>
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
                        {next ? `Sıradaki: ${dayMonth(next)}` : "Bitti"}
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
      <PageHead title="İşlemler">
        <Button
          variant="outline"
          onClick={() => setMonth(shiftMonth(month, -1))}
          aria-label="Önceki ay"
        >
          ‹
        </Button>
        <span className="font-display self-center px-2 text-xl">{monthTitle(month)}</span>
        <Button
          variant="outline"
          onClick={() => setMonth(shiftMonth(month, 1))}
          aria-label="Sonraki ay"
        >
          ›
        </Button>
        <Button onClick={onNew} className="ml-3">
          <Plus /> Harcama ekle
        </Button>
      </PageHead>
      <p className="text-soluk mb-4">
        Gerçekleşen: <span className="text-yosun">{money(income, { signed: true })}</span> gelir,{" "}
        <span className="text-foreground">{money(-expense)}</span> gider.
      </p>
      {list.length === 0 && <p className="text-soluk text-lg">Bu ay kayıtlı işlem yok.</p>}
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
                          (t.note || t.category || (t.kind === "income" ? "Gelir" : "Harcama"))}
                      </span>
                      {item && t.planned && (
                        <span className="text-soluk text-sm">planlı, {dayMonth(t.planned)}</span>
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

const ACCOUNT_TYPES: Record<AccountType, string> = {
  cash: "Nakit",
  bank: "Banka",
  card: "Kredi kartı",
};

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
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("bank");
  const [opening, setOpening] = useState("");
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = uniqueId(slugify(name), new Set(data.accounts.map((a) => a.id)));
    const amount = opening.trim() ? parseAmount(opening) : null;
    const account: Account = { id, name: name.trim(), type };
    if (amount !== null) {
      account.openingBalance = amount;
      account.openingDate = today;
    }
    if (await save([...data.accounts, account], `${account.name} eklendi.`)) {
      setName("");
      setOpening("");
    }
  };
  return (
    <section>
      <PageHead title="Hesaplar" />
      <ul className="m-0 mb-5 list-none p-0" data-testid="accounts">
        {data.accounts.map((a) => (
          <li key={a.id} className="flex items-baseline gap-3 border-b px-2 py-2.5">
            <span className="text-[17px]">{a.name}</span>
            <span className="text-soluk text-sm">
              {ACCOUNT_TYPES[a.type]}
              {a.type === "card" &&
                a.statementDay &&
                `, kesim ${a.statementDay}, son ödeme ${a.dueDay ?? "?"}`}
            </span>
            <span className="leader" aria-hidden="true" />
            <span className="text-soluk text-sm">
              {a.openingBalance !== undefined
                ? `açılış ${money(a.openingBalance)}${a.openingDate ? `, ${dayMonth(a.openingDate)}` : ""}`
                : ""}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`${a.name} hesabını sil`}
              disabled={
                data.items.some((i) => i.accountId === a.id) ||
                data.transactions.some((t) => t.accountId === a.id)
              }
              title="Kalem ya da işlem bağlı hesap silinemez"
              onClick={() =>
                save(
                  data.accounts.filter((x) => x.id !== a.id),
                  `${a.name} silindi.`,
                )
              }
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <Field label="Yeni hesap" id="acc-name">
          <Input
            id="acc-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ziraat vadesiz"
            className="w-56"
          />
        </Field>
        <Field label="Tür" id="acc-type">
          <Select value={type} onValueChange={(v) => setType(v as AccountType)}>
            <SelectTrigger id="acc-type" className="w-40">
              <SelectValue>{(v: AccountType) => ACCOUNT_TYPES[v]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map((t) => (
                <SelectItem key={t} value={t}>
                  {ACCOUNT_TYPES[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Şu anki bakiye (₺)" id="acc-opening">
          <Input
            id="acc-opening"
            inputMode="decimal"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
            placeholder="0,00"
            className="w-36"
          />
        </Field>
        <Button type="submit" variant="outline">
          <Plus /> Ekle
        </Button>
      </form>
      <p className="text-soluk mt-3 text-sm">Kart ekstresi ve taksit hesabı Faz 5'te gelecek.</p>
    </section>
  );
}

function CategoriesSection({
  data,
  save,
}: {
  data: ScryeData;
  save: (c: ScryeConfig, done: string) => Promise<boolean>;
}) {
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
    if (await save({ ...data.config, categories: [...cats, n] }, `${n} kategorisi eklendi.`))
      setName("");
  };
  return (
    <section>
      <h2 className="font-display mb-3 text-[30px] font-medium">Kategoriler</h2>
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
              aria-label={`${c} kategorisini kaldır`}
              title={used.has(c) ? "Kullanımda olan kategori kaldırılamaz" : "Kaldır"}
              disabled={used.has(c)}
              onClick={() =>
                save(
                  { ...data.config, categories: cats.filter((x) => x !== c) },
                  `${c} kaldırıldı.`,
                )
              }
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex items-end gap-2">
        <Field label="Yeni kategori" id="cat-name">
          <Input
            id="cat-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Evcil hayvan"
            className="w-56"
          />
        </Field>
        <Button type="submit" variant="outline">
          <Plus /> Ekle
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
  const [nick, setNick] = useState(data.config.nick ?? "");
  const [budget, setBudget] = useState(
    data.config.variableBudget ? amountInput(data.config.variableBudget) : "",
  );
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const b = budget.trim() ? parseAmount(budget) : undefined;
    if (b === null) return setError("Bütçeyi 6000 ya da 6.000,00 gibi yaz.");
    setError(null);
    await save(
      { ...data.config, nick: nick.trim() || undefined, variableBudget: b },
      "Ayarlar kaydedildi.",
    );
  };
  return (
    <section>
      <h2 className="font-display mb-3 text-[30px] font-medium">Ayarlar</h2>
      <form onSubmit={submit} className="grid max-w-sm gap-4">
        <Field label="Hitap" id="set-nick">
          <Input id="set-nick" value={nick} onChange={(e) => setNick(e.target.value)} />
        </Field>
        <Field label="Aylık değişken harcama bütçesi (₺)" id="set-budget">
          <Input
            id="set-budget"
            inputMode="decimal"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="Market, yemek, ulaşım…"
          />
        </Field>
        <p className="text-soluk -mt-2 text-sm">
          Planlı olmayan harcamalar için ay boyunca günlere bölünür; tahmini gerçekçi yapar.
        </p>
        {error && <p className="text-muhur-acik text-sm">{error}</p>}
        <Button type="submit" variant="outline" className="justify-self-start">
          Kaydet
        </Button>
      </form>
    </section>
  );
}
