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
  Settings,
  Languages,
  ListChecks,
  Plus,
  Receipt,
  Wallet,
} from "lucide-react";
import type { Forecast, ForecastEvent } from "@/core";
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
} from "./lazyViews";
import { cn } from "@/lib/utils";
import { setLang } from "@/i18n";
import { useLang, useT } from "@/i18n/react";
import type { ItemDraft } from "./ItemDialog";
import { useFeatures } from "./features";
import { LedgerView, type LedgerTab, type LedgerTabState } from "./LedgerView";
import { Mark } from "./Mark";
import {
  buildForecast,
  currentBalance,
  money,
  paymentFor,
  quickPayable,
  setAmountsHidden,
} from "./model";
import { TxDialog, type TxDraft } from "./TxDialogs";
import type { ScryeState } from "./useScrye";
import { IN_TAURI } from "./useScrye";
import { Almanac, ItemDialog, RecurringView, SettingsView } from "./lazyViews";

type Page = "ledger" | "almanac" | "items" | "settings";

const PRIVACY_KEY = "scrye.gizlilik";

/** Üst çubuktaki sekmeler; Ayarlar dişli düğmesiyle açılır. */
const TABS: Page[] = ["ledger", "almanac", "items"];

export function Shell({ state, data }: { state: ScryeState; data: ScryeData }) {
  const { store, run, today } = state;
  const t = useT();
  const lang = useLang();
  const [page, setPage] = useState<Page>("ledger");
  const [ledgerView, setLedgerView] = useState<LedgerTabState>({ tab: "categories", ask: 0 });
  const features = useFeatures(data);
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
  const forecastResult = useMemo((): { ok: Forecast } | { error: string } => {
    try {
      return { ok: buildForecast(data, today, 120) };
    } catch (err) {
      return { error: String(err) };
    }
    // Dil değişince kalem adı olmayan işlemlerin ("Harcama") adı da değişsin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, today, lang]);
  const forecast = "ok" in forecastResult ? forecastResult.ok : null;
  const forecastError = "error" in forecastResult ? forecastResult.error : null;
  // Bildirim çizimde değil etkide: geliştirme modunda iki kez çıkmasın.
  useEffect(() => {
    if (forecastError) toast.error(t.shell.forecastFailed(forecastError));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forecastError]);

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
  const deleteTx = (tx: Transaction) =>
    run(() => store.deleteTransaction(tx.id), t.shell.txDeleted);
  const saveItem = (i: RuleItem, done: string) => run(() => store.saveItem(i), done);
  const deleteItem = (i: RuleItem) => run(() => store.deleteItem(i.id), t.common.deleted(i.name));

  /**
   * Tek tıkla işaretleme; bildirimde "Geri al". Yalnız günü gelmiş tekrarlar: ileri tarihli
   * tekrar burada bugünün tarihiyle ödenmiş sayılmasın (erken ödeme pencereden yapılır).
   */
  const pay = async (all: ForecastEvent[]) => {
    const events = all.filter((e) => quickPayable(e, today));
    if (events.length === 0) return;
    const taken = new Set(data.transactions.map((t) => t.id));
    const created = events.map((e) => paymentFor(e, data, today, taken));
    const ok = await run(async () => {
      for (const tx of created) await store.saveTransaction(tx);
    });
    if (!ok) return;
    const label =
      events.length === 1
        ? t.shell.paidOne(
            events[0]!.name,
            events[0]!.kind === "income",
            money(Math.abs(events[0]!.amount)),
          )
        : t.shell.paidMany(events.length);
    toast.success(label, {
      action: {
        label: t.common.undo,
        onClick: () =>
          void run(async () => {
            for (const tx of created) await store.deleteTransaction(tx.id);
          }, t.common.undone),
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
      <header className="border-b">
        <div className="mx-auto flex max-w-[1240px] items-center gap-7 px-8 py-4">
          <Mark />
          <nav aria-label={t.shell.sections} className="flex gap-1">
            {TABS.map((p) => (
              <button
                key={p}
                type="button"
                aria-current={page === p ? "page" : undefined}
                onClick={() => setPage(p)}
                data-testid={`nav-${p}`}
                className={cn(
                  "text-soluk hover:text-foreground cursor-pointer rounded-md px-3 py-1.5 focus-visible:outline-2",
                  page === p && "bg-sayfa text-foreground shadow-[inset_0_-2px_0_var(--pirinc)]",
                )}
              >
                {t.shell.pages[p]}
              </button>
            ))}
          </nav>
          <div className="flex-1" />
          {data.readOnly && <span className="text-muhur-acik text-sm">{t.shell.readOnly}</span>}
          <Button
            variant="ghost"
            size="icon"
            onClick={togglePrivacy}
            aria-pressed={hidden}
            aria-label={hidden ? t.shell.showAmounts : t.shell.hideAmounts}
            title={hidden ? t.shell.showAmounts : t.shell.hideAmounts}
            className={hidden ? "text-pirinc" : "text-soluk"}
            data-testid="privacy-toggle"
          >
            {hidden ? <EyeOff /> : <Eye />}
          </Button>
          <Button
            variant="outline"
            onClick={() => setCommandOpen(true)}
            className="text-soluk"
            aria-label={t.shell.commandMenu}
          >
            Ctrl K
          </Button>
          <Button onClick={newExpense} disabled={data.readOnly} data-testid="add-expense">
            <Plus /> {t.shell.addExpense}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPage("settings")}
            aria-current={page === "settings" ? "page" : undefined}
            aria-label={t.shell.pages.settings}
            title={t.shell.pages.settings}
            className={page === "settings" ? "text-pirinc" : "text-soluk"}
            data-testid="nav-settings"
          >
            <Settings />
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px]">
        {problems.length > 0 && (
          <div
            className="bg-sayfa border-muhur mx-8 mt-5 rounded-r-md border-l-[3px] px-4 py-3"
            role="alert"
            data-testid="issues"
          >
            <p className="flex items-center gap-2 font-medium">
              <AlertTriangle className="text-muhur-acik size-4" /> {t.shell.issues(problems.length)}
            </p>
            <ul className="text-soluk mt-1 text-sm">
              {problems.slice(0, 5).map((i) => (
                <li key={`${i.file}:${i.line}:${i.message}`}>
                  {t.common.file(i.file, i.line)}: {i.message}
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
              scenarioEnabled={features.scenario}
              onGoItems={() => setPage("items")}
              onAddOnDay={(date) => setTx({ mode: "new", kind: "expense", date })}
            />
          ) : (
            <p className="text-soluk p-8">{t.shell.forecastFailedPage}</p>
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
            view={ledgerView}
            onTab={(tab: LedgerTab) => setLedgerView((v) => ({ ...v, tab }))}
            onGoItems={() => setPage("items")}
          />
        )}
        {page === "settings" && <SettingsView state={state} data={data} />}
      </main>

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
        title={t.command.title}
        description={t.command.description}
      >
        <Command>
          <CommandInput placeholder={t.command.placeholder} />
          <CommandList>
            <CommandEmpty>{t.command.empty}</CommandEmpty>
            <CommandGroup heading={t.command.groupAdd}>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  newExpense();
                }}
              >
                <Receipt /> {t.command.addExpense}
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setTx({ mode: "new", kind: "income", date: today });
                }}
              >
                <Receipt /> {t.command.addIncome}
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "expense" });
                }}
              >
                <Plus /> {t.command.addRecurringExpense}
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "expense", group: "subscription" });
                }}
              >
                <Plus /> {t.command.addSubscription}
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "expense", group: "installment" });
                }}
              >
                <Plus /> {t.command.addInstallment}
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setCommandOpen(false);
                  setItem({ mode: "new", kind: "income" });
                }}
              >
                <Plus /> {t.command.addRecurringIncome}
              </CommandItem>
            </CommandGroup>
            <CommandGroup heading={t.command.groupGo}>
              <CommandItem onSelect={() => go("ledger")}>
                <BookOpen /> {t.shell.pages.ledger}
              </CommandItem>
              <CommandItem onSelect={() => go("almanac")}>
                <CalendarDays /> {t.shell.pages.almanac}
              </CommandItem>
              <CommandItem onSelect={() => go("items")}>
                <ListChecks /> {t.command.goItems}
              </CommandItem>
              <CommandItem
                value={`${t.ledgerTabs.movements} ${t.ledgerTabs.movementsKeywords}`}
                onSelect={() => {
                  setLedgerView((v) => ({ tab: "movements", ask: v.ask + 1 }));
                  go("ledger");
                }}
                data-testid="command-movements"
              >
                <Receipt /> {t.ledgerTabs.movements}
              </CommandItem>
              <CommandItem onSelect={() => go("settings")}>
                <Wallet /> {t.command.goAccounts}
              </CommandItem>
              {IN_TAURI && (
                <CommandItem
                  onSelect={() => {
                    setCommandOpen(false);
                    void state.pickDir();
                  }}
                >
                  <FolderOpen /> {t.command.changeFolder}
                </CommandItem>
              )}
            </CommandGroup>
            <CommandGroup heading={t.command.groupSettings}>
              <CommandItem
                value={`${t.command.switchLang} ${t.command.switchLangKeywords}`}
                onSelect={() => {
                  setCommandOpen(false);
                  setLang(lang === "tr" ? "en" : "tr");
                }}
                data-testid="command-lang"
              >
                <Languages /> {t.command.switchLang}
              </CommandItem>
            </CommandGroup>
            {data.items.length > 0 && (
              <CommandGroup heading={t.command.groupItems}>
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
