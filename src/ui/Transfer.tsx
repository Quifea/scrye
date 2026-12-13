/**
 * Hesaplar sayfasındaki "Yedek ve aktarma" bölümü: tam yedek (isteğe bağlı şifreli), JSON ve
 * Excel CSV dışa aktarma; yedekten geri yükleme (önce önizleme); banka ekstresi CSV'si (sütun
 * eşleme, tekrar eden işlemi eleme). Saf iş `src/io/` içinde; burası yalnız akış ve görünüm.
 */
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  assignIds,
  BackupPasswordError,
  createBackup,
  decodeBankText,
  decryptBackup,
  dedupe,
  encryptBackup,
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
import { dayMonth, money } from "./model";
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
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [encrypt, setEncrypt] = useState(false);
  const [restore, setRestore] = useState<BackupContents | null>(null);
  const [bank, setBank] = useState<{ name: string; sniff: BankSniff } | null>(null);
  const [locked, setLocked] = useState<{ name: string; bytes: Uint8Array } | null>(null);

  const saved = (path: string | null) => {
    if (path) toast.success(`Kaydedildi: ${path}`);
  };

  const backup = async (e: FormEvent) => {
    e.preventDefault();
    if (encrypt) {
      if (password.length < 8) return toast.error("Parola en az 8 karakter olmalı.");
      if (password !== password2) return toast.error("Parolalar aynı değil.");
    }
    await run(async () => {
      const snap = await store.backupSnapshot();
      if (snap.skipped.length)
        toast.warning(
          `${snap.skipped.length} dosya adı yüzünden yedeğe girmedi (Türkçe harf ya da boşluk); sorun listesine bak.`,
        );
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
      <h2 className="font-display mb-1 text-[26px] font-medium">Yedek ve aktarma</h2>
      <p className="text-soluk mb-4 max-w-[62ch] text-sm">
        Veri zaten seçtiğin klasörde düz dosyalar olarak duruyor. Buradan tek dosyalık bir yedek
        alabilir, Excel'e aktarabilir ya da bankanın ekstresini içeri alabilirsin. Hiçbir şey
        internete gönderilmez.
      </p>

      <form onSubmit={backup} className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-pirinc size-[15px]"
            checked={encrypt}
            onChange={(e) => setEncrypt(e.target.checked)}
            data-testid="backup-encrypt"
          />
          Parolayla şifrele
        </label>
        {encrypt && (
          <>
            <Field label="Parola" id="bk-pw">
              <Input
                id="bk-pw"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-44"
                autoComplete="new-password"
              />
            </Field>
            <Field label="Parola (tekrar)" id="bk-pw2">
              <Input
                id="bk-pw2"
                type="password"
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                className="w-44"
                autoComplete="new-password"
              />
            </Field>
          </>
        )}
        <Button type="submit" variant="outline" data-testid="backup-save">
          {encrypt ? "Şifreli yedek al (.scrye)" : "Tam yedek al (.zip)"}
        </Button>
      </form>
      {encrypt && (
        <p className="text-soluk -mt-3 mb-5 text-sm">
          Parolayı unutursan yedek açılamaz; Scrye parolayı hiçbir yerde saklamaz.
        </p>
      )}

      <div className="mb-2 flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() =>
            run(async () =>
              saved(
                await saveFile(`scrye-${stamp(today)}.json`, "json", enc.encode(exportJson(data))),
              ),
            )
          }
        >
          JSON olarak dışa aktar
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
          Excel için CSV
        </Button>
        <span className="w-4" />
        <Button variant="outline" onClick={openBackup} data-testid="restore-open">
          Yedekten geri yükle
        </Button>
        <Button variant="outline" onClick={openBank} data-testid="bank-open">
          Banka ekstresi (CSV)
        </Button>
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

function UnlockDialog({
  file,
  onClose,
  onOpen,
}: {
  file: { name: string; bytes: Uint8Array } | null;
  onClose: () => void;
  onOpen: (c: BackupContents) => void;
}) {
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
          ? "Parola yanlış ya da yedek dosyası bozulmuş."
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
            <DialogTitle className="font-display text-2xl font-medium">Şifreli yedek</DialogTitle>
            <DialogDescription>{file?.name} parolayla korunuyor.</DialogDescription>
          </DialogHeader>
          <Field label="Parola" id="unlock-pw">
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
              Vazgeç
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Açılıyor…" : "Aç"}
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
    toast.success(
      `Birleştirildi: ${result.report.added.length} yeni dosya, ${rows} işlem satırı` +
        (result.report.keptCurrent.length
          ? `; ${result.report.keptCurrent.length} çakışan dosyada mevcut hâl korundu.`
          : "."),
    );
    onClose();
  };
  const toNewFolder = async () => {
    if (!contents) return;
    await run(async () => {
      const info = await restoreToNewFolder(contents.files);
      if (info) {
        adoptDir(info);
        toast.success(`Yedek yeni klasöre açıldı: ${info.path}`);
        onClose();
      }
    });
  };
  const n = (list: string[]) => list.length;
  return (
    <Dialog open={contents !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="restore-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-medium">
            Yedekten geri yükle
          </DialogTitle>
          <DialogDescription>
            {contents?.manifest
              ? `${localDateText(contents.manifest.createdAt)} tarihli yedek, ${contents.manifest.fileCount} dosya.`
              : "Yedek bilgisi okunamadı; dosyalar yine de listelendi."}
          </DialogDescription>
        </DialogHeader>
        {plan ? (
          <ul className="m-0 list-none p-0 text-[15px]" data-testid="restore-plan">
            <PlanRow label="Yalnız yedekte (eklenecek)" list={plan.added} />
            <PlanRow label="İki tarafta aynı" list={plan.identical} />
            <PlanRow label="İki tarafta farklı" list={plan.conflicts} />
            <PlanRow label="Yalnız bu klasörde (dokunulmaz)" list={plan.onlyCurrent} />
          </ul>
        ) : (
          <p className="text-soluk">Klasör okunuyor…</p>
        )}
        {contents && contents.issues.length > 0 && (
          <ul className="text-muhur-acik m-0 list-none p-0 text-sm">
            {contents.issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        <p className="text-soluk text-sm">
          <b className="text-foreground font-medium">Birleştir:</b> yeni dosyalar eklenir, işlemler
          id ile birleşir; farklı olan diğer dosyalarda bu klasördeki hâl kalır. Hiçbir şey
          silinmez.
          {canRestoreToNewFolder && (
            <>
              {" "}
              <b className="text-foreground font-medium">Yeni klasör:</b> yedek boş bir klasöre
              olduğu gibi açılır ve Scrye onu kullanmaya başlar.
            </>
          )}
        </p>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          {canRestoreToNewFolder && (
            <Button
              type="button"
              variant="outline"
              onClick={toNewFolder}
              disabled={!contents || Object.keys(contents.files).length === 0}
              title={
                contents && Object.keys(contents.files).length === 0
                  ? "Yedekte dosya yok"
                  : undefined
              }
            >
              Yeni klasöre aç
            </Button>
          )}
          <Button
            type="button"
            onClick={merge}
            disabled={!plan || (n(plan.added) === 0 && n(plan.conflicts) === 0)}
            data-testid="restore-merge"
          >
            Bu klasörle birleştir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanRow({ label, list }: { label: string; list: string[] }) {
  return (
    <li className="flex items-baseline gap-2 py-0.5" title={list.join("\n")}>
      <span>{label}</span>
      <span className="leader" aria-hidden="true" />
      <span className={cn(list.length === 0 && "text-soluk")}>{list.length} dosya</span>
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
      accountId: account === NONE ? undefined : account,
    });
    return { ...parsed, ...dedupe(parsed.drafts, data.transactions) };
  }, [file, mapping, account, data.transactions]);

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
              {(v: string) => (v === NONE ? "Yok" : (columns[Number(v)] ?? v))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {optional && <SelectItem value={NONE}>Yok</SelectItem>}
            {columns.map((c, i) => (
              <SelectItem key={i} value={String(i)}>
                {c || `${i + 1}. sütun`}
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
      data.transactions.map((t) => t.id),
    );
    let added = 0;
    const ok = await run(async () => {
      added = await store.addTransactions(txs);
    });
    if (ok) {
      toast.success(
        `${added} işlem eklendi` +
          (result.duplicates.length ? `, ${result.duplicates.length} tekrar atlandı.` : "."),
      );
      onClose();
    }
  };

  const fresh = new Set(result?.fresh ?? []);
  const preview = result?.drafts.slice(0, 8) ?? [];
  return (
    <Dialog open={file !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl" data-testid="bank-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-medium">Banka ekstresi</DialogTitle>
          <DialogDescription>
            {file?.name}: sütunları kontrol et. Tutar tek sütunsa (eksi = gider) "Tutar"ı, ayrı
            Borç/Alacak sütunları varsa onları seç.
          </DialogDescription>
        </DialogHeader>
        {mapping && (
          <div className="grid grid-cols-3 gap-3">
            {colSelect("Tarih", "date", false)}
            <Field label="Tarih biçimi" id="bank-datefmt">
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
            {colSelect("Açıklama", "description", true)}
            {colSelect("Tutar (işaretli)", "amount", true)}
            {colSelect("Borç (çıkan)", "debit", true)}
            {colSelect("Alacak (giren)", "credit", true)}
            <Field label="Ondalık" id="bank-decimal">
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
            <Field label="Hangi hesaba" id="bank-account">
              <Select value={account} onValueChange={(v) => setAccount(String(v ?? NONE))}>
                <SelectTrigger id="bank-account" className="w-full">
                  <SelectValue>
                    {(v: string) =>
                      v === NONE ? "Hesapsız" : (data.accounts.find((a) => a.id === v)?.name ?? v)
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {data.accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={NONE}>Hesapsız</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
        )}
        {result && (
          <>
            <p className="text-[15px]" data-testid="bank-summary">
              {result.drafts.length} satır okundu: <b>{result.fresh.length} yeni</b>,{" "}
              {result.duplicates.length} zaten var
              {result.errors.length > 0 && `, ${result.errors.length} satır okunamadı`}.
            </p>
            <ul className="m-0 max-h-56 list-none overflow-auto p-0 text-sm">
              {preview.map((d) => (
                <li
                  key={d.row}
                  className={cn(
                    "flex items-baseline gap-2 py-0.5",
                    !fresh.has(d) && "text-soluk line-through",
                  )}
                >
                  <span className="w-16 shrink-0">{dayMonth(d.date)}</span>
                  <span className="truncate">{d.note ?? ""}</span>
                  <span className="leader" aria-hidden="true" />
                  <span className={cn(d.kind === "income" && "text-yosun")}>
                    {money(d.kind === "income" ? d.amount : -d.amount, { signed: true })}
                  </span>
                </li>
              ))}
              {result.errors.slice(0, 3).map((e) => (
                <li key={`e${e.row}`} className="text-muhur-acik">
                  {e.row}. satır: {e.message}
                </li>
              ))}
            </ul>
          </>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            type="button"
            onClick={add}
            disabled={!result || result.fresh.length === 0}
            data-testid="bank-add"
          >
            {result ? `${result.fresh.length} işlemi ekle` : "Ekle"}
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
  return `${dayMonth(ymd)} ${d.getFullYear()}`;
}
