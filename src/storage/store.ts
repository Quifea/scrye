/**
 * Veri klasörünün tamamını okur, doğrular ve yazar. Arayüz yalnız bu sınıfla konuşur.
 *
 * Güvenlik kuralları:
 *  - Hatalı dosyanın üstüne yazılmaz (kullanıcının elle yaptığı düzeltme kaybolmasın).
 *  - Yazmadan önce dosya yeniden okunur; dışarıda değişmişse yazılmaz (ConflictError).
 *  - Klasör bu uygulamadan yeni bir şema sürümündeyse hiçbir şey yazılmaz.
 *  - Uygulamanın kendi yazdığı değişiklik izleyiciden gelince yeniden yükleme yapılmaz.
 */
import { monthKey } from "../core";
import { asciiFileName, StorageError, type StorageAdapter } from "./adapter";
import { decodeAccounts, encodeAccounts } from "./accounts";
import { decodeConfig, defaultConfig, encodeConfig } from "./config";
import type { Issue } from "./issues";
import { backupPath, MIGRATIONS, planMigration, type Migration } from "./migrations";
import { decodeRule, encodeRule, ruleIdFromPath } from "./rules";
import {
  SCHEMA_VERSION,
  type Account,
  type RuleItem,
  type ScryeConfig,
  type Transaction,
} from "./schema";
import { decodeTransactions, encodeTransactions, transactionsPath } from "./transactions";
import { CONFIG_FILE, LANGS, PATHS, type Lang } from "./vocabulary";

export interface ScryeData {
  /** Klasörde scrye.yaml var mı; yoksa ilk kurulum gerekir. */
  initialized: boolean;
  config: ScryeConfig;
  accounts: Account[];
  items: RuleItem[];
  transactions: Transaction[];
  issues: Issue[];
  /** Hatalı, bu yüzden üstüne yazılmayacak dosyalar. */
  brokenFiles: string[];
  /**
   * Adı kurala uymadığı (Türkçe harf, boşluk…) için okunmayan veri dosyaları; her biri için
   * `issues` içinde bir uyarı da var. Bunlar tam yedeğe de giremez (bkz. `backupSnapshot`).
   */
  skippedFiles: string[];
  readOnly: boolean;
  /** Şema eski; `migrate()` çağrılmalı. */
  needsMigration: boolean;
}

/** Tam yedeğin içeriği ve adı yüzünden dışarıda kalan dosyalar. */
export interface BackupSnapshot {
  /** Yol → metin; `createBackup`a verilir. */
  files: Record<string, string>;
  /** Adı kurala uymadığı için okunamayan, yedeğe girmeyen dosyalar (gösterim için). */
  skipped: string[];
}

/** Okunmayan dosya için kullanıcıya gösterilecek uyarı. */
export function skippedFileIssue(path: string): Issue {
  const parts = path.split("/");
  const name = parts[parts.length - 1]!;
  const fileOk = /^[A-Za-z0-9._-]+$/.test(name);
  return {
    severity: "warning",
    file: path,
    message: fileOk
      ? "klasör adında Türkçe harf, boşluk ya da desteklenmeyen işaret var; okunmadı. Klasörün adını yalnız küçük harf, rakam, - ve _ ile değiştir."
      : `dosya adında Türkçe harf, boşluk ya da desteklenmeyen işaret var; okunmadı. Adını yalnız küçük harf, rakam, - ve _ ile değiştir (ör. ${asciiFileName(name)}).`,
  };
}

export class ConflictError extends StorageError {
  constructor(readonly path: string) {
    super(`${path} bu arada dışarıda değişti; veri yeniden yüklendi, işlemi tekrar deneyin`);
    this.name = "ConflictError";
  }
}

export class RollbackError extends StorageError {
  constructor(readonly paths: string[]) {
    super(paths.join(", "));
    this.name = "RollbackError";
  }
}

interface FileState {
  text: string;
  broken: boolean;
  /** CSV başlığı (işlem dosyaları). */
  header?: string[];
}

export class ScryeStore {
  private files = new Map<string, FileState>();
  private data: ScryeData | null = null;
  private readonly listeners = new Set<(data: ScryeData) => void>();
  private unwatch: (() => void) | null = null;
  private reloading: Promise<void> | null = null;

  private readonly migrations: readonly Migration[];
  private readonly schemaVersion: number;

  constructor(
    readonly adapter: StorageAdapter,
    /** Testler için: göç listesi ve hedef şema sürümü. */
    options: { migrations?: readonly Migration[]; schemaVersion?: number } = {},
  ) {
    this.migrations = options.migrations ?? MIGRATIONS;
    this.schemaVersion = options.schemaVersion ?? SCHEMA_VERSION;
  }

  get current(): ScryeData {
    if (!this.data) throw new StorageError("Önce load() çağrılmalı");
    return this.data;
  }

  get lang(): Lang {
    return this.current.config.lang;
  }

  /** Klasörü okur. Dosya hataları istisna atmaz, `issues` içinde döner. */
  async load(): Promise<ScryeData> {
    const files = new Map<string, FileState>();
    const issues: Issue[] = [];
    const [paths, skippedFiles] = await Promise.all([
      this.adapter.list(),
      this.adapter.listSkipped(),
    ]);
    for (const path of skippedFiles) issues.push(skippedFileIssue(path));
    const read = async (path: string) => (await this.adapter.read(path)) ?? "";

    const configText = await this.adapter.read(CONFIG_FILE);
    const initialized = configText !== null;
    const decoded = initialized ? decodeConfig(configText, this.schemaVersion) : null;
    const config = decoded?.config ?? defaultConfig();
    const lang = config.lang;
    if (decoded) {
      issues.push(...decoded.issues.items);
      files.set(CONFIG_FILE, { text: configText!, broken: decoded.issues.hasErrors });
    }

    const other = LANGS.find((l) => l !== lang)!;
    for (const key of ["rulesDir", "transactionsDir"] as const) {
      if (paths.some((p) => p.startsWith(`${PATHS[key][other]}/`))) {
        issues.push({
          severity: "warning",
          file: PATHS[key][other],
          message: `Klasör dili "${lang}"; ${PATHS[key][other]}/ okunmadı (${PATHS[key][lang]}/ kullanılıyor)`,
        });
      }
    }

    let accounts: Account[] = [];
    const accountsPath = PATHS.accounts[lang];
    if (paths.includes(accountsPath)) {
      const text = await read(accountsPath);
      const result = decodeAccounts(text, accountsPath, lang);
      accounts = result.accounts;
      issues.push(...result.issues.items);
      files.set(accountsPath, { text, broken: result.issues.hasErrors });
    }

    const items: RuleItem[] = [];
    const rulesPrefix = `${PATHS.rulesDir[lang]}/`;
    for (const path of paths) {
      if (!path.startsWith(rulesPrefix) || !path.toLowerCase().endsWith(".md")) continue;
      if (path.slice(rulesPrefix.length).includes("/")) continue;
      const text = await read(path);
      const result = decodeRule(text, path, lang);
      issues.push(...result.issues.items);
      files.set(path, { text, broken: result.item === null });
      if (result.item) items.push(result.item);
    }

    const transactions: Transaction[] = [];
    const txPrefix = `${PATHS.transactionsDir[lang]}/`;
    const txIds = new Map<string, string>();
    for (const path of paths) {
      if (!path.startsWith(txPrefix) || !path.toLowerCase().endsWith(".csv")) continue;
      const text = await read(path);
      const result = decodeTransactions(text, path, lang);
      issues.push(...result.issues.items);
      files.set(path, { text, broken: result.issues.hasErrors, header: result.header });
      for (const tx of result.transactions) {
        const where = txIds.get(tx.id);
        if (where) {
          issues.push({
            severity: "warning",
            file: path,
            message: `"${tx.id}" id'si ${where} dosyasında da var`,
          });
        }
        txIds.set(tx.id, path);
        transactions.push(tx);
      }
    }

    // Dosyası hatalı kalem de "var" sayılır; ona bağlı işlem için ayrıca uyarı verilmez.
    const itemIds = new Set(items.map((i) => i.id));
    for (const [path, state] of files) {
      if (state.broken && path.startsWith(rulesPrefix)) itemIds.add(ruleIdFromPath(path));
    }
    const accountIds = new Set(accounts.map((a) => a.id));
    for (const item of items) {
      if (item.accountId && !accountIds.has(item.accountId)) {
        issues.push({
          severity: "warning",
          file: `${rulesPrefix}${item.id}.md`,
          message: `"${item.accountId}" adında hesap yok`,
        });
      }
    }
    for (const tx of transactions) {
      if (tx.itemId && !itemIds.has(tx.itemId)) {
        issues.push({
          severity: "warning",
          file: transactionsPath(monthKey(tx.date), lang),
          message: `"${tx.id}" işlemi olmayan bir kaleme bağlı: "${tx.itemId}"`,
        });
      }
    }

    items.sort((a, b) => (a.id < b.id ? -1 : 1));
    transactions.sort((a, b) =>
      a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1,
    );
    this.files = files;
    this.data = {
      initialized,
      config,
      accounts,
      items,
      transactions,
      issues,
      brokenFiles: [...files].filter(([, s]) => s.broken).map(([p]) => p),
      skippedFiles,
      readOnly: decoded?.tooNew ?? false,
      needsMigration: initialized && !decoded?.tooNew && config.version < this.schemaVersion,
    };
    return this.data;
  }

  /** Değişiklikleri izler; dışarıdan gerçek bir değişiklik gelince yeniden yükleyip bildirir. */
  async watch(onData: (data: ScryeData) => void): Promise<() => void> {
    this.listeners.add(onData);
    if (!this.unwatch) {
      this.unwatch = await this.adapter.watch((paths) => void this.handleChange(paths));
    }
    return () => {
      this.listeners.delete(onData);
      if (this.listeners.size === 0 && this.unwatch) {
        this.unwatch();
        this.unwatch = null;
      }
    };
  }

  /** Bildirilen yollar arasında bilinen hâlinden farklı olan var mı; varsa yeniden yükle. */
  async handleChange(paths: readonly string[]): Promise<boolean> {
    let changed = false;
    for (const path of paths) {
      if (path.startsWith(".scrye/")) continue;
      const text = await this.adapter.read(path);
      const known = this.files.get(path);
      if ((known?.text ?? null) !== text && this.isDataPath(path)) {
        changed = true;
        break;
      }
    }
    if (!changed) return false;
    await this.reload();
    return true;
  }

  private async reload(): Promise<void> {
    if (!this.reloading) {
      this.reloading = this.load()
        .then((data) => this.listeners.forEach((l) => l(data)))
        .finally(() => (this.reloading = null));
    }
    return this.reloading;
  }

  private isDataPath(path: string): boolean {
    if (path === CONFIG_FILE) return true;
    return LANGS.some(
      (l) =>
        path === PATHS.accounts[l] ||
        path.startsWith(`${PATHS.rulesDir[l]}/`) ||
        path.startsWith(`${PATHS.transactionsDir[l]}/`),
    );
  }

  // ---- yazma ----

  /** Boş klasöre ilk kurulum: scrye.yaml ve klasör iskeleti. */
  async initialize(config: Partial<ScryeConfig> = {}): Promise<ScryeData> {
    if ((await this.adapter.read(CONFIG_FILE)) !== null) {
      throw new StorageError("Bu klasörde zaten bir Scrye verisi var");
    }
    const full: ScryeConfig = {
      ...defaultConfig(config.lang),
      ...config,
      version: this.schemaVersion,
    };
    await this.adapter.write(CONFIG_FILE, encodeConfig(full));
    return this.load();
  }

  async saveConfig(config: ScryeConfig): Promise<void> {
    if (config.lang !== this.lang) {
      throw new StorageError(
        "Klasör dili değiştirilemez (dosya adları da değişir); Faz 6 dışa aktarma ile",
      );
    }
    const prev = this.writable(CONFIG_FILE);
    await this.put(CONFIG_FILE, encodeConfig(config, prev ?? undefined));
  }

  async saveAccounts(accounts: readonly Account[]): Promise<void> {
    const path = PATHS.accounts[this.lang];
    const prev = this.writable(path);
    await this.put(path, encodeAccounts(accounts, this.lang, prev ?? undefined));
  }

  async saveItem(item: RuleItem): Promise<void> {
    const path = `${PATHS.rulesDir[this.lang]}/${item.id}.md`;
    const prev = this.writable(path);
    await this.put(path, encodeRule(item, this.lang, prev ?? undefined));
  }

  async deleteItem(id: string): Promise<void> {
    const path = `${PATHS.rulesDir[this.lang]}/${id}.md`;
    this.writable(path);
    await this.ensureUnchanged(path);
    const prev = this.files.get(path);
    this.files.delete(path);
    try {
      await this.adapter.remove(path);
    } catch (err) {
      if (prev) this.files.set(path, prev);
      throw err;
    }
    await this.load();
  }

  /** İşlemi ekler ya da (aynı id varsa) değiştirir. Tarihi başka aya taşınırsa iki dosya yazılır. */
  async saveTransaction(tx: Transaction): Promise<void> {
    const lang = this.lang;
    const target = transactionsPath(monthKey(tx.date), lang);
    const old = this.current.transactions.find((t) => t.id === tx.id);
    const oldPath = old ? transactionsPath(monthKey(old.date), lang) : null;
    const paths = oldPath && oldPath !== target ? [oldPath, target] : [target];
    for (const p of paths) this.writable(p);
    for (const p of paths) await this.ensureUnchanged(p);
    for (const path of paths) {
      const list = this.current.transactions.filter(
        (t) => t.id !== tx.id && transactionsPath(monthKey(t.date), lang) === path,
      );
      if (path === target) list.push(tx);
      const header = this.files.get(path)?.header;
      await this.put(path, encodeTransactions(list, lang, header), true);
    }
    await this.load();
  }

  async deleteTransaction(id: string): Promise<void> {
    await this.deleteTransactionWithUndo(id);
  }

  /** Silinen satırı aynen geri koymak için ay dosyasının iki hâlini tutar. */
  async deleteTransactionWithUndo(id: string): Promise<(() => Promise<void>) | undefined> {
    const tx = this.current.transactions.find((t) => t.id === id);
    if (!tx) return;
    const lang = this.lang;
    const path = transactionsPath(monthKey(tx.date), lang);
    const before = this.writable(path);
    if (before === null) throw new ConflictError(path);
    const list = this.current.transactions.filter(
      (t) => t.id !== id && transactionsPath(monthKey(t.date), lang) === path,
    );
    const after = encodeTransactions(list, lang, this.files.get(path)?.header);
    await this.put(path, after);

    return async () => {
      // Aynı kimlik ya da aynı tekrarın ödemesi başka bir aya da yazılmış olabilir.
      const data = await this.load();
      const taken = data.transactions.some(
        (t) => t.id === id || (tx.itemId && t.itemId === tx.itemId && t.planned === tx.planned),
      );
      if (data.config.lang !== lang || taken) throw new ConflictError(path);
      await this.writeFiles({ [path]: before }, { [path]: after });
    };
  }

  /**
   * Klasördeki veri dosyalarının metni (yedek için). `.scrye/` altı (göç yedekleri) alınmaz.
   * Diskten okunur: henüz yüklenmemiş dış değişiklik de yedeğe girer.
   */
  async snapshot(): Promise<Record<string, string>> {
    return (await this.backupSnapshot()).files;
  }

  /**
   * `snapshot` ile aynı dosyalar, ek olarak adı yüzünden okunamayıp yedeğe girmeyenlerin
   * listesi (yedek ekranı "N dosya adı yüzünden yedeğe girmedi" diyebilsin). Uzantı büyük/küçük
   * harf duyarsız: `kurallar/x.MD` yüklenirken okunuyorsa yedeğe de girer.
   */
  async backupSnapshot(): Promise<BackupSnapshot> {
    const files: Record<string, string> = {};
    const [paths, skipped] = await Promise.all([this.adapter.list(), this.adapter.listSkipped()]);
    for (const path of paths) {
      if (path.startsWith(".scrye/") || !/\.(md|yaml|csv)$/i.test(path)) continue;
      const text = await this.adapter.read(path);
      if (text !== null) files[path] = text;
    }
    return { files, skipped };
  }

  /**
   * Toplu işlem ekleme (banka ekstresi): her ay dosyası bir kez yazılır. Aynı id'li işlem
   * varsa değiştirilmez, eklenmez (çağıran tekilleştirmiş olmalı); eklenen sayıyı döner.
   */
  async addTransactions(txs: readonly Transaction[]): Promise<number> {
    const lang = this.lang;
    const taken = new Set(this.current.transactions.map((t) => t.id));
    const fresh = txs.filter((t) => !taken.has(t.id));
    const byPath = new Map<string, Transaction[]>();
    for (const t of fresh) {
      const path = transactionsPath(monthKey(t.date), lang);
      byPath.set(path, [...(byPath.get(path) ?? []), t]);
    }
    for (const path of byPath.keys()) this.writable(path);
    for (const path of byPath.keys()) await this.ensureUnchanged(path);
    for (const [path, added] of byPath) {
      const list = this.current.transactions.filter(
        (t) => transactionsPath(monthKey(t.date), lang) === path,
      );
      const header = this.files.get(path)?.header;
      await this.put(path, encodeTransactions([...list, ...added], lang, header), true);
    }
    await this.load();
    return fresh.length;
  }

  /**
   * Verilen dosyaları yazar (her biri yazılabilirlik denetiminden geçer).
   *
   * `base`: birleştirmenin hesaplandığı disk görüntüsü (`snapshot()`). Verilirse çakışma bu
   * görüntüye göre denetlenir, bellekteki bilinen hâle göre değil. Birleştirme diskten okunmuş
   * hâle göre yapıldığı için doğru ölçü odur: dış silme ya da düzenleme izleyiciden geçip
   * (debounce) store yenilenmeden yazılırsa, bellekteki eski metin diskle tutmaz ve gerçek bir
   * değişiklik yokken çakışma sanılırdı. Bellek görüntüden geriyse önce diskten yeniden okunur;
   * görüntü alındıktan sonra diskte gerçekten değişen (ya da yeni beliren) dosya ise yine
   * çakışmadır ve hiçbir şey yazılmaz. Kategori adı gibi tüm klasöre bağlı değişikliklerde
   * checkFolder, onaydan önce eklenen dosyaları da denetler ve yazma hatasında geri alır.
   */
  async writeFiles(
    files: Readonly<Record<string, string>>,
    base?: Readonly<Record<string, string>>,
    options: { checkFolder?: boolean } = {},
  ): Promise<void> {
    const paths = Object.keys(files);
    if (base) {
      const stale = paths.some((p) => (this.files.get(p)?.text ?? null) !== (base[p] ?? null));
      if (stale) await this.load();
      for (const path of paths) this.writable(path);
      const current = options.checkFolder ? await this.backupSnapshot() : null;
      if (current?.skipped.length) throw new ConflictError(current.skipped[0]!);
      const check = current
        ? new Set([...Object.keys(base), ...Object.keys(current.files)])
        : paths;
      for (const path of check) {
        const text = current ? (current.files[path] ?? null) : await this.adapter.read(path);
        if (text !== (base[path] ?? null)) {
          await this.reload();
          throw new ConflictError(path);
        }
      }
    } else {
      for (const path of paths) this.writable(path);
      for (const path of paths) if (this.files.has(path)) await this.ensureUnchanged(path);
    }
    const written: string[] = [];
    try {
      for (const path of paths) {
        await this.put(path, files[path]!, true);
        written.push(path);
      }
    } catch (error) {
      if (!base || !options.checkFolder) throw error;
      const failed: string[] = [];
      for (const path of written.reverse()) {
        try {
          // Bu arada elle değişen dosyanın üzerine eski hâlini yazma.
          if ((await this.adapter.read(path)) !== files[path]) throw new ConflictError(path);
          const original = base[path];
          if (original === undefined) await this.adapter.remove(path);
          else await this.put(path, original, true);
        } catch {
          failed.push(path);
        }
      }
      // Yeniden okuma da düşerse geri alınamayan dosyaların listesi kaybolmasın.
      await this.load().catch(() => undefined);
      if (failed.length) throw new RollbackError(failed);
      throw error;
    }
    await this.load();
  }

  /** Eski şemalı klasörü günceller; değişen dosyaların eski hâli `.scrye/yedek/` altına. */
  async migrate(): Promise<ScryeData> {
    const data = this.current;
    if (data.readOnly) throw new StorageError("Klasör salt okunur");
    if (!data.needsMigration) return data;
    // Hatalı dosya kontrolü yok: eski şemalı dosyalar yeni okuyucuya hatalı görünebilir,
    // göç tam da bunları düzeltir. Göç fonksiyonu okuyamadığı dosyayı olduğu gibi bırakır.
    const all = new Map<string, string>();
    for (const path of await this.adapter.list()) {
      if (this.isDataPath(path)) all.set(path, (await this.adapter.read(path)) ?? "");
    }
    const from = data.config.version;
    const plan = planMigration(all, from, this.schemaVersion, this.migrations);
    for (const [path, content] of plan.changes) {
      const original = all.get(path);
      if (original !== undefined) await this.adapter.write(backupPath(path, from), original);
      if (content === null) await this.adapter.remove(path);
      else await this.adapter.write(path, content);
    }
    const config = (await this.load()).config;
    await this.adapter.write(
      CONFIG_FILE,
      encodeConfig(
        { ...config, version: this.schemaVersion },
        (await this.adapter.read(CONFIG_FILE)) ?? undefined,
      ),
    );
    return this.load();
  }

  /** Yazılabilir mi denetler; bilinen metni (yoksa null) döner. */
  private writable(path: string): string | null {
    const data = this.current;
    if (!data.initialized) throw new StorageError("Klasör henüz kurulmadı");
    if (data.readOnly) throw new StorageError("Klasör daha yeni bir Scrye sürümünde; salt okunur");
    if (data.needsMigration) throw new StorageError("Önce klasör şeması güncellenmeli");
    const state = this.files.get(path);
    if (state?.broken) {
      throw new StorageError(`${path} hatalı; düzeltilmeden üstüne yazılmaz`);
    }
    return state?.text ?? null;
  }

  private async ensureUnchanged(path: string): Promise<void> {
    const onDisk = await this.adapter.read(path);
    const known = this.files.get(path)?.text ?? null;
    if (onDisk !== known) {
      await this.reload();
      throw new ConflictError(path);
    }
  }

  private async put(path: string, content: string, skipCheck = false): Promise<void> {
    if (!skipCheck) await this.ensureUnchanged(path);
    // İzleyici yazmadan hemen sonra haber verebilir; bilinen metin önce güncellenir.
    const prev = this.files.get(path);
    this.files.set(path, { ...prev, text: content, broken: false });
    try {
      await this.adapter.write(path, content);
    } catch (err) {
      if (prev) this.files.set(path, prev);
      else this.files.delete(path);
      throw err;
    }
    if (!skipCheck) await this.load();
  }
}
