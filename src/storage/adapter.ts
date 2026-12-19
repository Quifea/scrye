/**
 * Storage interface backed by Tauri commands on desktop and memory in the demo and tests.
 * Paths are ASCII, use "/" separators, and stay within the data folder.
 */
export interface StorageAdapter {
  /** All files in the folder and its subfolders, sorted. */
  list(): Promise<string[]>;
  /**
   * Lists data files with supported extensions but invalid paths in known data folders.
   * The list is sorted and used for warnings. These paths still cannot be read.
   */
  listSkipped(): Promise<string[]>;
  /** Returns null if the file is missing. */
  read(path: string): Promise<string | null>;
  /** Replaces the file via a temporary file and creates parent folders as needed. */
  write(path: string, content: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Reports file changes and returns a function that stops watching. */
  watch(onChange: (paths: string[]) => void): Promise<() => void>;
}

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

/** Uses the same path rules as Rust's `safe_relative_path`. */
export function isSafeRelativePath(path: string): boolean {
  if (path.length === 0 || path.length > 255) return false;
  const parts = path.split("/");
  return parts.every((p) => p !== "" && p !== "." && p !== ".." && /^[A-Za-z0-9._-]+$/.test(p));
}

const SKIPPABLE_DIRS = new Set(["kurallar", "rules", "islemler", "transactions"]);
const DATA_EXT = /\.(md|yaml|csv)$/i;

/** Implements the Rust `scan` rules for skipped paths in the memory adapter. */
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
 * Suggests an ASCII filename, normalizes the extension to lowercase, and uses "dosya"
 * when the stem becomes empty.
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

/** In-memory data folder for the web demo and tests. */
export class MemoryAdapter implements StorageAdapter {
  private readonly files = new Map<string, string>();
  private readonly listeners = new Set<(paths: string[]) => void>();
  /** Write count for tests. */
  writes = 0;

  constructor(initial: Record<string, string> = {}) {
    for (const [path, content] of Object.entries(initial)) this.files.set(path, content);
  }

  /** Filters invalid paths, including those inserted with `externalWrite` in tests. */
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

  /** Simulates a file change by another program. */
  externalWrite(path: string, content: string | null): void {
    if (content === null) this.files.delete(path);
    else this.files.set(path, content);
    // Like the Rust watcher, ignore invalid paths because they cannot be read.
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
