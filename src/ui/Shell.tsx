/**
 * Uygulama çerçevesi: üst çubuk, sayfalar, pencereler, Ctrl K komut menüsü, "ödendi" akışı.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  Eye,
  EyeOff,
  FolderOpen,
  ListChecks,
  Plus,
  Receipt,
  Wallet,
} from "lucide-react";
import type { ForecastEvent } from "@/core";
import type { RuleItem, ScryeData, Transaction } from "@/storage";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { Almanac } from "./Almanac";
import { ItemDialog, type ItemDraft } from "./ItemDialog";
import { Mark } from "./Mark";
import { buildForecast, currentBalance, money, setAmountsHidden } from "./model";
import { paymentFor, TxDialog, type TxDraft } from "./TxDialogs";
import type { ScryeState } from "./useScrye";
import { IN_TAURI } from "./useScrye";
import { AccountsView, TransactionsView } from "./Views";
import { LedgerView } from "./LedgerView";
import { RecurringView } from "./Recurring";
import { TransferSection } from "./Transfer";

type Page = "almanac" | "ledger" | "items" | "transactions" | "accounts";

const PRIVACY_KEY = "scrye.gizlilik";

const PAGES: { id: Page; label: string }[] = [
  { id: "almanac", label: "Almanak" },
  { id: "ledger", label: "Defter" },
  { id: "items", label: "Düzenli" },
  { id: "transactions", label: "İşlemler" },
  { id: "accounts", label: "Hesaplar" },
];

export function Shell({ state, data }: { state: ScryeState; data: ScryeData }) {
  const { store, run, today } = state;
  const [page, setPage] = useState<Page>("almanac");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [tx, setTx] = useState<TxDraft | null>(null);
  const [item, setItem] = useState<ItemDraft | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [hidden, setHidden] = useState(() => localStorage.getItem(PRIVACY_KEY) === "1");
  setAmountsHidden(hidden); // tutar metinleri bu çizimde buna göre yazılır
  const togglePrivacy = () =>
    setHidden((h) => {
      localStorage.setItem(PRIVACY_KEY, h ? "0" : "1");
      return !h;
    });

  const balance = useMemo(() => currentBalance(data, today), [data, today]);
  const forecast = useMemo(() => {
    try {
      return buildForecast(data, today, 120);
    } catch (err) {
      toast.error(`Tahmin hesaplanamadı: ${String(err)}`);
      return null;
    }
  }, [data, today]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
        e.preventDefault();
        togglePrivacy();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const saveTx = (t: Transaction, done: string) => run(() => store.saveTransaction(t), done);
  const deleteTx = (t: Transaction) => run(() => store.deleteTransaction(t.id), "İşlem silindi.");
  const saveItem = (i: RuleItem, done: string) => run(() => store.saveItem(i), done);
  const deleteItem = (i: RuleItem) => run(() => store.deleteItem(i.id), `${i.name} silindi.`);

  /** Tek tıkla işaretleme; bildirimde "Geri al". */
  const pay = async (events: ForecastEvent[]) => {
    const taken = new Set(data.transactions.map((t) => t.id));
    const created = events.map((e) => paymentFor(e, data, today, taken));
    const ok = await run(async () => {
      for (const t of created) await store.saveTransaction(t);
    });
    if (!ok) return;
    const label =
      events.length === 1
        ? `${events[0]!.name} ${events[0]!.kind === "income" ? "geldi" : "ödendi"}: ${money(Math.abs(events[0]!.amount))}`
        : `${events.length} kalem işaretlendi.`;
    toast.success(label, {
      action: {
        label: "Geri al",
        onClick: () =>
          void run(async () => {
            for (const t of created) await store.deleteTransaction(t.id);
          }, "Geri alındı."),
      },
    });
  };

  const newExpense = () => setTx({ mode: "new", kind: "expense", date: today });
  const go = (p: Page) => {
    setPage(p);
    setCommandOpen(false);
  };
  const problems = data.issues.filter((i) => i.severity === "error");

  return (
    <div className="min-h-screen">
      <header className="flex items-center gap-7 border-b px-8 py-4">
        <Mark />
        <nav aria-label="Bölümler" className="flex gap-1">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-current={page === p.id ? "page" : undefined}
              onClick={() => setPage(p.id)}
              data-testid={`nav-${p.id}`}
              className={cn(
                "text-soluk hover:text-foreground cursor-pointer rounded-md px-3 py-1.5 focus-visible:outline-2",
                page === p.id && "bg-sayfa text-foreground shadow-[inset_0_-2px_0_var(--pirinc)]",
              )}
            >
              {p.label}
            </button>
          ))}
        </nav>
        <div className="flex-1" />
        {data.readOnly && <span className="text-muhur-acik text-sm">Salt okunur</span>}
        <Button
          variant="ghost"
          size="icon"
          onClick={togglePrivacy}
          aria-pressed={hidden}
          aria-label={hidden ? "Tutarları göster (Ctrl H)" : "Tutarları gizle (Ctrl H)"}
          title={hidden ? "Tutarları göster (Ctrl H)" : "Tutarları gizle (Ctrl H)"}
          className={hidden ? "text-pirinc" : "text-soluk"}
          data-testid="privacy-toggle"
        >
          {hidden ? <EyeOff /> : <Eye />}
        </Button>
        <Button
          variant="outline"
          onClick={() => setCommandOpen(true)}
          className="text-soluk"
          aria-label="Komut menüsü (Ctrl K)"
        >
          Ctrl K
        </Button>
        <Button onClick={newExpense} disabled={data.readOnly} data-testid="add-expense">
          <Plus /> Harcama ekle
        </Button>
      </header>

      {problems.length > 0 && (
        <div
          className="bg-sayfa border-muhur mx-8 mt-5 rounded-r-md border-l-[3px] px-4 py-3"
          role="alert"
          data-testid="issues"
        >
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="text-muhur-acik size-4" /> {problems.length} dosyada sorun
            var; bu dosyalar okunmadı ve üzerine yazılmayacak.
          </p>
          <ul className="text-soluk mt-1 text-sm">
            {problems.slice(0, 5).map((i) => (
              <li key={`${i.file}:${i.line}:${i.message}`}>
                {i.file}
                {i.line ? `, ${i.line}. satır` : ""}: {i.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {page === "almanac" &&
        (forecast ? (
          <Almanac
            data={data}
            today={today}
            balance={balance}
            forecast={forecast}
            month={month}
            setMonth={setMonth}
            onPay={pay}
            onEditPay={(event) => setTx({ mode: "pay", event })}
          />
        ) : (
          <p className="text-soluk p-8">Tahmin hesaplanamadı; kalemleri kontrol et.</p>
        ))}
      {page === "items" && (
        <RecurringView
          data={data}
          today={today}
          onNew={(kind, group) => setItem({ mode: "new", kind, group })}
          onEdit={(i) => setItem({ mode: "edit", item: i })}
        />
      )}
      {page === "ledger" && (
        <LedgerView
          data={data}
          today={today}
          store={store}
          run={run}
          onEditTx={(t) => setTx({ mode: "edit", tx: t })}
        />
      )}
      {page === "transactions" && (
        <TransactionsView
          data={data}
          today={today}
          onNew={newExpense}
          onEdit={(t) => setTx({ mode: "edit", tx: t })}
        />
      )}
      {page === "accounts" && (
        <>
          <AccountsView data={data} today={today} store={store} run={run} />
          <div className="max-w-5xl px-8 pb-12">
            <TransferSection
              data={data}
              store={store}
              today={today}
              run={run}
              adoptDir={state.adoptDir}
            />
          </div>
        </>
      )}

      <TxDialog
        draft={tx}
        data={data}
        today={today}
        onClose={() => setTx(null)}
        onSave={saveTx}
        onDelete={deleteTx}
      />
      <ItemDialog
        draft={item}
        data={data}
        today={today}
        onClose={() => setItem(null)}
        onSave={saveItem}
        onDelete={deleteItem}
      />

      <CommandDialog
        open={commandOpen}
        onOpenChange={setCommandOpen}
        title="Komut menüsü"
        description="Ne yapmak istiyorsun?"
      >
        <Command>
          <CommandInput placeholder="Yaz: harcama, kira, kalemler…" />
          <CommandList>
            <CommandEmpty>Sonuç yok.</CommandEmpty>
            <CommandGroup heading="Ekle">
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  newExpense();
                }}
              >
                <Receipt /> Harcama ekle
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setTx({ mode: "new", kind: "income", date: today });
                }}
              >
                <Receipt /> Gelir ekle
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "expense" });
                }}
              >
                <Plus /> Tekrarlı gider (kira, fatura…)
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "expense", group: "subscription" });
                }}
              >
                <Plus /> Abonelik ekle
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "expense", group: "installment" });
                }}
              >
                <Plus /> Taksit / kredi ekle
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "income" });
                }}
              >
                <Plus /> Tekrarlı gelir (maaş…)
              </CommandItem>
            </CommandGroup>
            <CommandGroup heading="Git">
              <CommandItem onSelect={() => go("almanac")}>
                <CalendarDays /> Almanak
              </CommandItem>
              <CommandItem onSelect={() => go("ledger")}>
                <BookOpen /> Defter
              </CommandItem>
              <CommandItem onSelect={() => go("items")}>
                <ListChecks /> Düzenli (abonelik, taksit, fatura)
              </CommandItem>
              <CommandItem onSelect={() => go("transactions")}>
                <Receipt /> İşlemler
              </CommandItem>
              <CommandItem onSelect={() => go("accounts")}>
                <Wallet /> Hesaplar ve ayarlar
              </CommandItem>
              {IN_TAURI && (
                <CommandItem
                  onSelect={() => {
                    setCommandOpen(false);
                    void state.pickDir();
                  }}
                >
                  <FolderOpen /> Veri klasörünü değiştir
                </CommandItem>
              )}
            </CommandGroup>
            {data.items.length > 0 && (
              <CommandGroup heading="Kalemler">
                {data.items.map((i) => (
                  <CommandItem
                    key={i.id}
                    value={`kalem ${i.name}`}
                    onSelect={() => {
                      setCommandOpen(false);
                      setItem({ mode: "edit", item: i });
                    }}
                  >
                    {i.name}
                    <CommandShortcut>
                      {money(i.kind === "income" ? i.amount : -i.amount, { signed: true })}
                    </CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </div>
  );
}
