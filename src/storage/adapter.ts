/**
 * Depolama arayüzü. Masaüstünde Tauri (Rust) komutları, demoda ve testlerde bellek.
 * Yollar veri klasörüne göre, "/" ayırıcılı ve ASCII'dir; kökün dışına çıkılamaz.
 */
export interface StorageAdapter {
  /** Klasördeki tüm dosyalar (alt klasörler dahil), sıralı. */
  list(): Promise<string[]>;
  /**
   * Tanıdık veri klasörlerinde (kurallar, islemler, rules, transactions) duran, uzantısı uygun
   * (.md/.yaml/.csv, büyük/küçük harf fark etmez) ama adı yol kuralına uymadığı (Türkçe harf,
   * boşluk…) için `list()`e girmeyen dosyalar, sıralı. Yalnız uyarı içindir: `read` bunları
   * yine reddeder.
   */
  listSkipped(): Promise<string[]>;
  /** Dosya yoksa null. */
  read(path: string): Promise<string | null>;
  /** Bozulmaya karşı güvenli yazma: geçici dosya + yerine koyma. Klasörler gerekirse açılır. */
  write(path: string, content: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Dışarıdan (ya da uygulamadan) gelen değişiklikleri bildirir; dönen fonksiyon izlemeyi bırakır. */
  watch(onChange: (paths: string[]) => void): Promise<() => void>;
}

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

/** Yol denetimi; Rust tarafındaki `safe_relative_path` ile aynı kural (test iki tarafta da var). */
export function isSafeRelativePath(path: string): boolean {
  if (path.length === 0 || path.length > 255) return false;
  const parts = path.split("/");
  return parts.every((p) => p !== "" && p !== "." && p !== ".." && /^[A-Za-z0-9._-]+$/.test(p));
}

const SKIPPABLE_DIRS = new Set(["kurallar", "rules", "islemler", "transactions"]);
const DATA_EXT = /\.(md|yaml|csv)$/i;

/** `listSkipped` kuralı; Rust tarafındaki `scan` ile aynı (TS'te bellek adaptörü için). */
export function isSkippedDataPath(path: string): boolean {
  const parts = path.split("/");
  return (
    !isSafeRelativePath(path) &&
    parts.length >= 2 &&
    SKIPPABLE_DIRS.has(parts[0]!) &&
    DATA_EXT.test(path) &&
    !parts.some((p) => p === "" || p === "." || p === "..")
  );
}

const TR_ASCII: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };

/**
 * Kurala uyan dosya adı önerisi: "öğle-çay.md" → "ogle-cay.md", "Kira Ödemesi.MD" →
 * "kira-odemesi.md". Uzantı küçük harfe iner; ad boş kalırsa "dosya".
 */
export function asciiFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : "";
  const slug = stem
    .toLocaleLowerCase("tr")
    .replace(/['’]/g, "")
    .replace(/[çğıöşü]/g, (c) => TR_ASCII[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return `${slug || "dosya"}${ext}`;
}

/** Bellekte duran klasör: web demosu ve testler. */
export class MemoryAdapter implements StorageAdapter {
  private readonly files = new Map<string, string>();
  private readonly listeners = new Set<(paths: string[]) => void>();
  /** Test için: yazma sayısı. */
  writes = 0;

  constructor(initial: Record<string, string> = {}) {
    for (const [path, content] of Object.entries(initial)) this.files.set(path, content);
  }

  /** Diskteki gibi: kural dışı adlar (testte `externalWrite` ile konur) listeye girmez. */
  async list(): Promise<string[]> {
    return [...this.files.keys()].filter(isSafeRelativePath).sort();
  }

  async listSkipped(): Promise<string[]> {
    return [...this.files.keys()].filter(isSkippedDataPath).sort();
  }

  async read(path: string): Promise<string | null> {
    this.check(path);
    return this.files.get(path) ?? null;
  }

  async write(path: string, content: string): Promise<void> {
    this.check(path);
    this.writes += 1;
    this.files.set(path, content);
    this.emit([path]);
  }

  async remove(path: string): Promise<void> {
    this.check(path);
    this.files.delete(path);
    this.emit([path]);
  }

  async watch(onChange: (paths: string[]) => void): Promise<() => void> {
    this.listeners.add(onChange);
    return () => this.listeners.delete(onChange);
  }

  /** Test için: başka bir programın (Obsidian, metin düzenleyici) dosyayı değiştirmesi. */
  externalWrite(path: string, content: string | null): void {
    if (content === null) this.files.delete(path);
    else this.files.set(path, content);
    // Rust izleyicisi gibi: kural dışı ad bildirilmez (okunamaz zaten).
    if (isSafeRelativePath(path)) this.emit([path]);
  }

  snapshot(): Record<string, string> {
    return Object.fromEntries(this.files);
  }

  private check(path: string): void {
    if (!isSafeRelativePath(path)) throw new StorageError(`Geçersiz yol: ${path}`);
  }

  private emit(paths: string[]): void {
    for (const listener of this.listeners) listener(paths);
  }
}
