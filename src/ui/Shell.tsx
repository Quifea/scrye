/**
 * Uygulama çerçevesi: sol kenar çubuğu, sayfalar, pencereler, Ctrl K komut menüsü, "ödendi" akışı.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  FolderOpen,
  Languages,
  ListChecks,
  Plus,
  Receipt,
  Wallet,
} from "lucide-react";
import type { Forecast, ForecastEvent } from "@/core";
import { ConflictError, type RuleItem, type ScryeData, type Transaction } from "@/storage";
import { dataDir } from "@/storage/tauri-adapter";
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
import { setLang } from "@/i18n";
import { useLang, useT } from "@/i18n/react";
import type { ItemDraft } from "./ItemDialog";
import { useFeatures } from "./features";
import { LedgerView, type LedgerTab, type LedgerTabState } from "./LedgerView";
import { aheadHorizonDays } from "./ahead";
import { overspendFor, overspendNoticeMonth } from "./OverspendCard";
import { setCurrency } from "./currency";
import { setCustomIcons } from "./customIcons";

const OVERSPEND_KEY = "scrye.asimBildirimi";
import { Sidebar, type Page } from "./Sidebar";
import {
  buildForecast,
  currentBalance,
  money,
  paymentFor,
  quickPayable,
  setAmountsHidden,
  monthName,
} from "./model";
import { TxDialog, type TxDraft } from "./TxDialogs";
import type { ScryeState } from "./useScrye";
import { IN_TAURI } from "./useScrye";
import { Almanac, ItemDialog, RecurringView, SettingsView } from "./lazyViews";
import { RowActionsBridge } from "./AppContextMenu";

const PRIVACY_KEY = "scrye.gizlilik";

export function Shell({ state, data }: { state: ScryeState; data: ScryeData }) {
  const { store, run, today } = state;
  const t = useT();
  const lang = useLang();
  const [page, setPage] = useState<Page>("ledger");
  const [ledgerView, setLedgerView] = useState<LedgerTabState>({ tab: "movements", ask: 0 });
  const features = useFeatures(data);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [tx, setTx] = useState<TxDraft | null>(null);
  const [item, setItem] = useState<ItemDraft | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [hidden, setHidden] = useState(() => localStorage.getItem(PRIVACY_KEY) === "1");
  setCurrency(data.config.currency);
  setAmountsHidden(hidden); // tutar metinleri bu çizimde buna göre yazılır
  setCustomIcons(data.config.customIcons); // "@ad" simgeleri bu çizimde buradan çizilir
  const togglePrivacy = () =>
    setHidden((h) => {
      localStorage.setItem(PRIVACY_KEY, h ? "0" : "1");
      return !h;
    });

  const balance = useMemo(() => currentBalance(data, today), [data, today]);
  const forecastResult = useMemo((): { ok: Forecast } | { error: string } => {
    try {
      return { ok: buildForecast(data, today, aheadHorizonDays(today)) };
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
  // Ay sonu fazla harcama bildirimi: ay başına bir kez (bu bilgisayarda hatırlanır).
  useEffect(() => {
    const month = overspendNoticeMonth(today);
    if (!month || localStorage.getItem(OVERSPEND_KEY) === month) return;
    const list = overspendFor(data, month, today);
    if (list.length === 0) return;
    localStorage.setItem(OVERSPEND_KEY, month);
    toast.warning(t.overspend.notice(monthName(Number(month.slice(5, 7))), list.length), {
      action: { label: t.overspend.open, onClick: () => setPage("ledger") },
    });
    // Yalnız açılışta ve gün değişince; veri her değiştiğinde yeniden sorulmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);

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
    run(async () => {
      const path = state.dir?.path;
      const undo = await store.deleteTransactionWithUndo(tx.id);
      if (!undo) return;
      const restore = async () => {
        if (IN_TAURI && (await dataDir.get()).path !== path) {
          throw new Error(t.shell.txUndoConflict);
        }
        try {
          await undo();
        } catch (err) {
          if (err instanceof ConflictError) throw new Error(t.shell.txUndoConflict, { cause: err });
          throw err;
        }
      };
      toast.success(t.shell.txDeleted, {
        duration: 6000,
        action: {
          label: t.common.undo,
          onClick: () => void run(restore, t.common.undone),
        },
      });
    });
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
  // Bölüm değişince sayfa başa dönsün (pencere kaydırması bölümler arasında taşınmasın).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  const go = (p: Page) => {
    setPage(p);
    setCommandOpen(false);
  };
  const problems = data.issues.filter((i) => i.severity === "error");

  return (
    <div className="flex min-h-screen">
      <Sidebar
        page={page}
        onPage={setPage}
        onSearch={() => setCommandOpen(true)}
        onAdd={newExpense}
        readOnly={data.readOnly}
        hidden={hidden}
        onPrivacy={togglePrivacy}
        balance={balance}
        forecast={forecast}
        buffer={data.config.buffer}
      />
      <div className="min-w-0 flex-1">
        <main className="mx-auto max-w-[1280px] pt-4">
          {problems.length > 0 && (
            <div
              className="border-muhur/35 bg-muhur/8 mx-8 mt-2 mb-2 flex gap-3.5 rounded-xl border px-5 py-4"
              role="alert"
              data-testid="issues"
            >
              <span className="bg-muhur/15 text-muhur-acik grid size-9 shrink-0 place-items-center rounded-full">
                <AlertTriangle aria-hidden className="size-4" />
              </span>
              <div className="min-w-0 pt-1.5">
                <p className="text-[15px] font-semibold">{t.shell.issues(problems.length)}</p>
                <ul className="text-soluk m-0 mt-1.5 grid list-none gap-0.5 p-0 text-[13px]">
                  {problems.slice(0, 5).map((i) => (
                    <li key={`${i.file}:${i.line}:${i.message}`} className="break-words">
                      <span className="text-foreground font-medium">
                        {t.common.file(i.file, i.line)}
                      </span>
                      : {i.message}
                    </li>
                  ))}
                </ul>
              </div>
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
                onEditTx={(t) => setTx({ mode: "edit", tx: t })}
                store={store}
                run={run}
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
      </div>

      <RowActionsBridge {...{ data, today, forecast, setTx, setItem, deleteTx, deleteItem, pay }} />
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
