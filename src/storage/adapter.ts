/**
 * Depolama arayüzü. Masaüstünde Tauri (Rust) komutları, demoda ve testlerde bellek.
 * Yollar veri klasörüne göre, "/" ayırıcılı ve ASCII'dir; kökün dışına çıkılamaz.
 */
export interface StorageAdapter {
  /** Klasördeki tüm dosyalar (alt klasörler dahil), sıralı. */
  list(): Promise<string[]>;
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

/** Bellekte duran klasör: web demosu ve testler. */
export class MemoryAdapter implements StorageAdapter {
  private readonly files = new Map<string, string>();
  private readonly listeners = new Set<(paths: string[]) => void>();
  /** Test için: yazma sayısı. */
  writes = 0;

  constructor(initial: Record<string, string> = {}) {
    for (const [path, content] of Object.entries(initial)) this.files.set(path, content);
  }

  async list(): Promise<string[]> {
    return [...this.files.keys()].sort();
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
    this.emit([path]);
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
