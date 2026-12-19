/**
 * Hesaplar sayfasındaki "Yedek ve aktarma" bölümü: tam yedek (isteğe bağlı şifreli), JSON ve
 * Excel CSV dışa aktarma; yedekten geri yükleme (önce önizleme); banka ekstresi CSV'si (sütun
 * eşleme, tekrar eden işlemi eleme). Saf iş `src/io/` içinde; burası yalnız akış ve görünüm.
 */
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Archive,
  ArchiveRestore,
  CalendarPlus,
  FileJson,
  FileSpreadsheet,
  Landmark,
} from "lucide-react";
import { toast } from "sonner";
import {
  assignIds,
  BackupPasswordError,
  createBackup,
  decodeBankText,
  decryptBackup,
  dedupe,
  encryptBackup,
  applyImportRules,
  buildIcs,
  learnFromHistory,
  type CategorizedDraft,
  exportCsvForExcel,
  exportJson,
  guessMapping,
  isEncryptedBackup,
  mergeFiles,
  parseBankRows,
  planRestore,
  readBackup,
  sniffBankCsv,
  type BackupContents,
  type BankMapping,
  type BankSniff,
} from "@/io";
import type { ScryeData, ScryeStore } from "@/storage";
import type { DataDirInfo } from "@/storage/tauri-adapter";
import {
  canRestoreToNewFolder,
  pickFile,
  restoreToNewFolder,
  saveFile,
} from "@/storage/transfer-bridge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { buildForecast, dayMonth, dayMonthYear, money } from "./model";
import { aheadHorizonDays } from "./ahead";
import { calendarEvents } from "./calendarExport";
import { useT } from "@/i18n/react";
import { ImportRulesEditor } from "./ImportRulesEditor";
import { Field } from "./TxDialogs";

const APP_VERSION = "0.1.0";
const enc = new TextEncoder();

function stamp(today: string): string {
  return today; // YYYY-MM-DD, dosya adında
}

interface Props {
  data: ScryeData;
  store: ScryeStore;
  today: string;
  run: (action: () => Promise<unknown>, done?: string) => Promise<boolean>;
  adoptDir: (info: DataDirInfo) => void;
}

export function TransferSection({ data, store, today, run, adoptDir }: Props) {
  const t = useT();
  const tf = t.transfer;
  const a2 = t.ayarlar2;
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [encrypt, setEncrypt] = useState(false);
  const [restore, setRestore] = useState<BackupContents | null>(null);
  const [bank, setBank] = useState<{ name: string; sniff: BankSniff } | null>(null);
  const [locked, setLocked] = useState<{ name: string; bytes: Uint8Array } | null>(null);

  const saved = (path: string | null) => {
    if (path) toast.success(tf.saved(path));
  };

  const backup = async (e: FormEvent) => {
    e.preventDefault();
    if (encrypt) {
      if (password.length < 8) return toast.error(tf.pwShort);
      if (password !== password2) return toast.error(tf.pwMismatch);
    }
    await run(async () => {
      const snap = await store.backupSnapshot();
      if (snap.skipped.length) toast.warning(tf.skipped(snap.skipped.length));
      const zip = createBackup(snap.files, {
        appVersion: APP_VERSION,
        createdAt: new Date().toISOString(),
      });
      if (encrypt) {
        const locked = await encryptBackup(zip, password);
        saved(await saveFile(`scrye-yedek-${stamp(today)}.scrye`, "scrye", locked));
        setPassword("");
        setPassword2("");
      } else {
        saved(await saveFile(`scrye-yedek-${stamp(today)}.zip`, "zip", zip));
      }
    });
  };

  const openBackup = async () => {
    await run(async () => {
      const file = await pickFile(["zip", "scrye"]);
      if (!file) return;
      if (isEncryptedBackup(file.bytes)) setLocked(file);
      else setRestore(readBackup(file.bytes));
    });
  };

  const openBank = async () => {
    await run(async () => {
      const file = await pickFile(["csv"]);
      if (!file) return;
      const { text } = decodeBankText(file.bytes);
      setBank({ name: file.name, sniff: sniffBankCsv(text) });
    });
  };

  return (
    <section data-testid="transfer">
      {/* Başlığı Ayarlar sayfası çizer (içindekiler listesiyle aynı yerden). */}
      <p className="text-soluk -mt-2 mb-5 max-w-[64ch] text-sm">{tf.intro}</p>

      <div className="grid grid-cols-2 gap-3 max-[700px]:grid-cols-1">
        <Block title={a2.backupTitle} hint={a2.backupHint} className="col-span-full">
          <form onSubmit={backup} className="flex flex-wrap items-end gap-3">
            <label className="flex h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
              <input
                type="checkbox"
                className="accent-pirinc size-4 cursor-pointer"
                checked={encrypt}
                onChange={(e) => setEncrypt(e.target.checked)}
                data-testid="backup-encrypt"
              />
              {tf.encrypt}
            </label>
            {encrypt && (
              <>
                <Field label={tf.password} id="bk-pw">
                  <Input
                    id="bk-pw"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-48"
                    autoComplete="new-password"
                  />
                </Field>
                <Field label={tf.password2} id="bk-pw2">
                  <Input
                    id="bk-pw2"
                    type="password"
                    value={password2}
                    onChange={(e) => setPassword2(e.target.value)}
                    className="w-48"
                    autoComplete="new-password"
                  />
                </Field>
              </>
            )}
            <Button type="submit" size="lg" className="ml-auto" data-testid="backup-save">
              <Archive /> {encrypt ? tf.encryptedBackup : tf.fullBackup}
            </Button>
          </form>
          {encrypt && <p className="text-uyari mt-3 text-xs leading-relaxed">{tf.pwWarning}</p>}
        </Block>

        <Block title={a2.exportTitle} hint={a2.exportHint}>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                run(async () =>
                  saved(
                    await saveFile(
                      `scrye-${stamp(today)}.json`,
                      "json",
                      enc.encode(exportJson(data)),
                    ),
                  ),
                )
              }
            >
              <FileJson /> {tf.exportJson}
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                run(async () =>
                  saved(
                    await saveFile(
                      `scrye-islemler-${stamp(today)}.csv`,
                      "csv",
                      enc.encode(exportCsvForExcel(data)),
                    ),
                  ),
                )
              }
            >
              <FileSpreadsheet /> {tf.exportCsv}
            </Button>
            <Button
              variant="outline"
              data-testid="export-ics"
              onClick={() =>
                run(async () => {
                  const forecast = buildForecast(data, today, aheadHorizonDays(today));
                  const ics = buildIcs(calendarEvents(forecast, data.config.currency), {
                    calendarName: "Scrye",
                    stamp: new Date(),
                    alarmDaysBefore: 1,
                  });
                  saved(
                    await saveFile(`scrye-odemeler-${stamp(today)}.ics`, "ics", enc.encode(ics)),
                  );
                })
              }
            >
              <CalendarPlus /> {tf.exportIcs}
            </Button>
          </div>
        </Block>

        <Block title={a2.importTitle} hint={a2.importHint}>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={openBackup} data-testid="restore-open">
              <ArchiveRestore /> {tf.restore}
            </Button>
            <Button variant="outline" onClick={openBank} data-testid="bank-open">
              <Landmark /> {tf.bank}
            </Button>
          </div>
        </Block>

        <Block title={tf.rulesTitle} hint={tf.rulesHint} className="col-span-full min-w-0">
          <ImportRulesEditor
            data={data}
            save={(importRules) =>
              run(() => store.saveConfig({ ...data.config, importRules }), tf.rulesSaved)
            }
          />
        </Block>
      </div>

      <UnlockDialog
        file={locked}
        onClose={() => setLocked(null)}
        onOpen={(contents) => {
          setLocked(null);
          setRestore(contents);
        }}
      />
      <RestoreDialog
        contents={restore}
        data={data}
        store={store}
        run={run}
        adoptDir={adoptDir}
        onClose={() => setRestore(null)}
      />
      <BankDialog file={bank} data={data} store={store} run={run} onClose={() => setBank(null)} />
    </section>
  );
}

/** Yedek ve aktarma içindeki küçük kutu: başlık, bir satır açıklama, düğmeler. */
function Block({
  title,
  hint,
  className,
  children,
}: {
  title: string;
  hint: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("bg-foreground/2 rounded-lg border p-4", className)}>
      <h3 className="text-sm font-bold">{title}</h3>
      <p className="text-soluk mt-0.5 mb-3.5 text-xs leading-relaxed">{hint}</p>
      {children}
    </div>
  );
}

function UnlockDialog({
  file,
  onClose,
  onOpen,
}: {
  file: { name: string; bytes: Uint8Array } | null;
  onClose: () => void;
  onOpen: (c: BackupContents) => void;
}) {
  const t = useT();
  const tf = t.transfer;
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onOpen(readBackup(await decryptBackup(file.bytes, pw)));
      setPw("");
    } catch (err) {
      setError(
        err instanceof BackupPasswordError
          ? tf.wrongPw
          : err instanceof Error
            ? err.message
            : String(err),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={file !== null}
      onOpenChange={(o) => {
        if (o) return;
        // Yeniden açılınca eski parola ve hata kalmasın.
        setPw("");
        setError(null);
        onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{tf.lockedTitle}</DialogTitle>
            <DialogDescription>{tf.lockedDesc(file?.name ?? "")}</DialogDescription>
          </DialogHeader>
          <Field label={tf.password} id="unlock-pw">
            <Input
              id="unlock-pw"
              type="password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              autoFocus
              data-testid="unlock-password"
            />
          </Field>
          {error && (
            <p className="text-muhur-acik text-sm" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? tf.opening : tf.open}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RestoreDialog({
  contents,
  data,
  store,
  run,
  adoptDir,
  onClose,
}: {
  contents: BackupContents | null;
  data: ScryeData;
  store: ScryeStore;
  run: Props["run"];
  adoptDir: Props["adoptDir"];
  onClose: () => void;
}) {
  const t = useT();
  const tf = t.transfer;
  const [current, setCurrent] = useState<Record<string, string> | null>(null);
  const [loadedFor, setLoadedFor] = useState<BackupContents | null>(null);
  if (contents && loadedFor !== contents) {
    setLoadedFor(contents);
    setCurrent(null);
    void store.snapshot().then(setCurrent);
  }
  const plan = useMemo(
    () => (contents && current ? planRestore(current, contents.files) : null),
    [contents, current],
  );
  const merge = async () => {
    if (!contents || !current) return;
    const result = mergeFiles(current, contents.files, data.config.lang);
    const ok = await run(async () => {
      // Çakışma, birleştirmenin dayandığı disk görüntüsüne göre denetlenir (bkz. writeFiles).
      if (Object.keys(result.files).length) await store.writeFiles(result.files, current);
    });
    if (!ok) return;
    const rows = result.report.merged.reduce((s, m) => s + m.addedRows, 0);
    toast.success(tf.merged(result.report.added.length, rows, result.report.keptCurrent.length));
    onClose();
  };
  const toNewFolder = async () => {
    if (!contents) return;
    await run(async () => {
      const info = await restoreToNewFolder(contents.files);
      if (info) {
        adoptDir(info);
        toast.success(tf.openedNew(info.path ?? ""));
        onClose();
      }
    });
  };
  const n = (list: string[]) => list.length;
  return (
    <Dialog open={contents !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="restore-dialog">
        <DialogHeader>
          <DialogTitle>{tf.restore}</DialogTitle>
          <DialogDescription>
            {contents?.manifest
              ? tf.backupInfo(
                  localDateText(contents.manifest.createdAt),
                  contents.manifest.fileCount,
                )
              : tf.noManifest}
          </DialogDescription>
        </DialogHeader>
        {plan ? (
          <ul
            className="m-0 list-none divide-y overflow-hidden rounded-lg border p-0 text-sm"
            data-testid="restore-plan"
          >
            <PlanRow label={tf.planAdded} list={plan.added} />
            <PlanRow label={tf.planSame} list={plan.identical} />
            <PlanRow label={tf.planConflict} list={plan.conflicts} />
            <PlanRow label={tf.planOnlyCurrent} list={plan.onlyCurrent} />
          </ul>
        ) : (
          <p className="text-soluk">{tf.readingFolder}</p>
        )}
        {contents && contents.issues.length > 0 && (
          <ul className="text-muhur-acik m-0 list-none p-0 text-sm">
            {contents.issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        <p className="text-soluk text-sm leading-relaxed">
          <b className="text-foreground font-semibold">{tf.mergeLabel}</b>
          {tf.mergeHelp}
          {canRestoreToNewFolder && (
            <>
              {" "}
              <b className="text-foreground font-semibold">{tf.newFolderLabel}</b>
              {tf.newFolderHelp}
            </>
          )}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          {canRestoreToNewFolder && (
            <Button
              type="button"
              variant="outline"
              onClick={toNewFolder}
              disabled={!contents || Object.keys(contents.files).length === 0}
              title={
                contents && Object.keys(contents.files).length === 0 ? tf.emptyBackup : undefined
              }
            >
              {tf.openInNew}
            </Button>
          )}
          <Button
            type="button"
            onClick={merge}
            disabled={!plan || (n(plan.added) === 0 && n(plan.conflicts) === 0)}
            data-testid="restore-merge"
          >
            {tf.mergeHere}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanRow({ label, list }: { label: string; list: string[] }) {
  const t = useT();
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5" title={list.join("\n")}>
      <span>{label}</span>
      <span
        className={cn(
          "rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
          list.length === 0 ? "text-soluk-2" : "bg-yuzey-2 text-foreground",
        )}
      >
        {t.transfer.files(list.length)}
      </span>
    </li>
  );
}

const NONE = "-";
const DATE_FORMATS: BankMapping["dateFormat"][] = [
  "DD.MM.YYYY",
  "DD/MM/YYYY",
  "YYYY-MM-DD",
  "MM/DD/YYYY",
];

function BankDialog({
  file,
  data,
  store,
  run,
  onClose,
}: {
  file: { name: string; sniff: BankSniff } | null;
  data: ScryeData;
  store: ScryeStore;
  run: Props["run"];
  onClose: () => void;
}) {
  const t = useT();
  const tf = t.transfer;
  const [mapping, setMapping] = useState<BankMapping | null>(null);
  const [account, setAccount] = useState(data.accounts.find((a) => a.type === "bank")?.id ?? NONE);
  const [forFile, setForFile] = useState<typeof file>(null);
  if (file && forFile !== file) {
    setForFile(file);
    setMapping(
      guessMapping(
        file.sniff.columns,
        file.sniff.rows.slice(file.sniff.headerIndex + 1, file.sniff.headerIndex + 21),
      ),
    );
  }
  const result = useMemo(() => {
    if (!file || !mapping) return null;
    const parsed = parseBankRows(file.sniff, mapping, {
      currency: data.config.currency,
      accountId: account === NONE ? undefined : account,
    });
    const drafts = applyImportRules(
      parsed.drafts,
      data.config.importRules ?? [],
      learnFromHistory(data.transactions),
    );
    const split = dedupe(drafts, data.transactions);
    const fresh = split.fresh as CategorizedDraft[];
    return {
      ...parsed,
      drafts,
      fresh,
      duplicates: split.duplicates,
      learned: fresh.filter((d) => d.categorySource === "history").length,
    };
  }, [file, mapping, account, data.transactions, data.config.currency, data.config.importRules]);

  const columns = file?.sniff.columns ?? [];
  const colSelect = (
    label: string,
    key: "date" | "description" | "amount" | "debit" | "credit",
    optional: boolean,
  ) => {
    const value = mapping?.[key];
    return (
      <Field label={label} id={`bank-${key}`}>
        <Select
          value={value === undefined ? NONE : String(value)}
          onValueChange={(v) =>
            mapping &&
            setMapping({
              ...mapping,
              [key]: v === NONE || v === null ? undefined : Number(v),
            } as BankMapping)
          }
        >
          <SelectTrigger id={`bank-${key}`} className="w-full">
            <SelectValue>
              {(v: string) => (v === NONE ? tf.none : (columns[Number(v)] ?? v))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {optional && <SelectItem value={NONE}>{tf.none}</SelectItem>}
            {columns.map((c, i) => (
              <SelectItem key={i} value={String(i)}>
                {c || tf.column(i + 1)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    );
  };

  const add = async () => {
    if (!result) return;
    const txs = assignIds(
      result.fresh,
      data.transactions.map((x) => x.id),
    );
    let added = 0;
    const ok = await run(async () => {
      added = await store.addTransactions(txs);
    });
    if (ok) {
      toast.success(tf.bankAdded(added, result.duplicates.length));
      onClose();
    }
  };

  const fresh = new Set(result?.fresh ?? []);
  const preview = result?.drafts.slice(0, 8) ?? [];
  return (
    <Dialog open={file !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl" data-testid="bank-dialog">
        <DialogHeader>
          <DialogTitle>{tf.bankTitle}</DialogTitle>
          <DialogDescription>{tf.bankDesc(file?.name ?? "")}</DialogDescription>
        </DialogHeader>
        {mapping && (
          <div className="grid grid-cols-3 gap-3">
            {colSelect(tf.colDate, "date", false)}
            <Field label={tf.dateFormat} id="bank-datefmt">
              <Select
                value={mapping.dateFormat}
                onValueChange={(v) =>
                  setMapping({ ...mapping, dateFormat: v as BankMapping["dateFormat"] })
                }
              >
                <SelectTrigger id="bank-datefmt" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATE_FORMATS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {colSelect(tf.colDescription, "description", true)}
            {colSelect(tf.colAmount, "amount", true)}
            {colSelect(tf.colDebit, "debit", true)}
            {colSelect(tf.colCredit, "credit", true)}
            <Field label={tf.decimal} id="bank-decimal">
              <Select
                value={mapping.decimal}
                onValueChange={(v) => setMapping({ ...mapping, decimal: v as "," | "." })}
              >
                <SelectTrigger id="bank-decimal" className="w-full">
                  <SelectValue>{(v: string) => (v === "," ? "1.234,56" : "1,234.56")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value=",">1.234,56</SelectItem>
                  <SelectItem value=".">1,234.56</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label={tf.toAccount} id="bank-account">
              <Select value={account} onValueChange={(v) => setAccount(String(v ?? NONE))}>
                <SelectTrigger id="bank-account" className="w-full">
                  <SelectValue>
                    {(v: string) =>
                      v === NONE ? tf.noAccount : (data.accounts.find((a) => a.id === v)?.name ?? v)
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {data.accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={NONE}>{tf.noAccount}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
        )}
        {result && (
          <>
            <p className="bg-foreground/3 rounded-lg px-4 py-3 text-sm" data-testid="bank-summary">
              {tf.bankRead(result.drafts.length)}
              <b>{tf.bankFresh(result.fresh.length)}</b>
              {tf.bankDup(result.duplicates.length)}
              {result.errors.length > 0 && tf.bankErrors(result.errors.length)}.
              {result.learned > 0 && (
                <span className="text-soluk block text-[12.5px]" data-testid="bank-learned">
                  {tf.bankLearned(result.learned)}
                </span>
              )}
            </p>
            <ul className="m-0 max-h-56 list-none divide-y overflow-auto rounded-lg border p-0 text-sm">
              {preview.map((d) => (
                <li
                  key={d.row}
                  className={cn(
                    "flex items-baseline gap-3 px-4 py-2",
                    !fresh.has(d) && "text-soluk line-through",
                  )}
                >
                  <span className="text-soluk w-20 shrink-0">{dayMonth(d.date)}</span>
                  <span className="min-w-0 flex-1 truncate">{d.note ?? ""}</span>
                  {d.category && d.categorySource !== undefined && (
                    <span className="bg-yuzey-2 flex max-w-[45%] items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold">
                      <span className="truncate" title={d.category}>
                        {d.category}
                      </span>
                      <span className="text-soluk shrink-0 font-normal">
                        {d.categorySource === "history"
                          ? tf.fromHistory
                          : tf.fromRule(d.categorySource + 1)}
                      </span>
                    </span>
                  )}
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      d.kind === "income" && "text-yosun",
                    )}
                  >
                    {money(d.kind === "income" ? d.amount : -d.amount, { signed: true })}
                  </span>
                </li>
              ))}
              {result.errors.slice(0, 3).map((e) => (
                <li key={`e${e.row}`} className="text-muhur-acik px-4 py-2">
                  {t.common.rowN(e.row)}: {e.message}
                </li>
              ))}
            </ul>
          </>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            type="button"
            onClick={add}
            disabled={!result || result.fresh.length === 0}
            data-testid="bank-add"
          >
            {result ? tf.addN(result.fresh.length) : t.common.add}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Yedeğin UTC zaman damgasını yerel güne çevirir: "12 Aralık 2026". */
function localDateText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return dayMonthYear(ymd);
}
