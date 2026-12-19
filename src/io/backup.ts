/**
 * Stores data files in a ZIP with `scrye-yedek.json` at the root. Optional password
 * encryption wraps the ZIP in a `.scrye` file using PBKDF2-SHA256 and AES-256-GCM via Web Crypto.
 *
 * The reader validates paths and checks size limits before extraction, then verifies each
 * file's CRC and UTF-8 encoding. It uses browser APIs in both browsers and the Tauri webview.
 */
import { unzipSync, zipSync, type Zippable } from "fflate";

export const MANIFEST_NAME = "scrye-yedek.json";
export const BACKUP_FORMAT = 1;
/** Plain backup extension. */
export const BACKUP_EXTENSION = ".zip";
/** Encrypted backup extension. */
export const ENCRYPTED_BACKUP_EXTENSION = ".scrye";

/** Maximum number of files, excluding the manifest. */
export const MAX_BACKUP_FILES = 2000;
/** Maximum total uncompressed size in bytes. */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
/** Maximum ZIP size, allowing for stored entries and headers. */
export const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024;
/** Maximum theoretical expansion ratio for DEFLATE. */
const DEFLATE_MAX_RATIO = 1032;

export interface BackupManifest {
  format: number;
  app: "scrye";
  createdAt: string;
  appVersion: string;
  fileCount: number;
  files: string[];
}

export interface BackupContents {
  /** Null if the manifest is missing or unreadable. See `issues`. */
  manifest: BackupManifest | null;
  /** File contents keyed by path relative to the data folder. */
  files: Record<string, string>;
  /** User-facing messages for skipped entries and other warnings. */
  issues: string[];
}

/** Backup creation or reading failed due to an invalid ZIP, path, or size limit. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

/** Authentication failed because the password was incorrect or the backup was modified. */
export class BackupPasswordError extends BackupError {
  constructor() {
    super("Parola yanlış ya da yedek dosyası bozulmuş/değiştirilmiş");
    this.name = "BackupPasswordError";
  }
}

// ---- Path validation ----

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const ALLOWED_EXT = /\.(md|yaml|csv)$/i;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;
const MAX_PATH_LENGTH = 255;

/**
 * Returns null for a valid path or the reason it was rejected.
 * Paths must be relative, use "/" separators and ASCII letters, digits, or ._-,
 * and end in .md, .yaml, or .csv. Hidden directories are disallowed.
 */
export function checkBackupPath(path: string): string | null {
  if (path === "") return "boş yol";
  if (path.length > MAX_PATH_LENGTH) return "yol çok uzun";
  if (/[^\x20-\x7e]/.test(path)) return "ASCII dışı karakter";
  if (path.includes("\\")) return "ters bölü (\\) kullanılamaz";
  if (path.includes(":")) return "sürücü harfi ya da ':' kullanılamaz";
  if (path.startsWith("/")) return "mutlak yol";
  const segments = path.split("/");
  for (const segment of segments) {
    if (segment === "") return "boş klasör adı (//)";
    if (segment === "." || segment === "..") return "'.' ya da '..' içeriyor";
    if (!SEGMENT.test(segment)) return `geçersiz ad: "${segment}"`;
    if (WINDOWS_RESERVED.test(segment)) return `Windows'ta ayrılmış ad: "${segment}"`;
  }
  if (!ALLOWED_EXT.test(path)) return "yalnız .md, .yaml ve .csv dosyaları";
  return null;
}

// ---- Writing ----

const encoder = new TextEncoder();

/** Creates a ZIP with the files and manifest. Throws BackupError for invalid paths. */
export function createBackup(
  files: Record<string, string>,
  meta: { appVersion: string; createdAt: string },
): Uint8Array {
  const paths = Object.keys(files).sort();
  if (paths.length > MAX_BACKUP_FILES) {
    throw new BackupError(`Yedeğe en çok ${MAX_BACKUP_FILES} dosya konabilir (${paths.length})`);
  }
  const seen = new Set<string>();
  const zippable: Zippable = {};
  let total = 0;
  for (const path of paths) {
    const problem = checkBackupPath(path);
    if (problem) throw new BackupError(`${path}: ${problem}`);
    const folded = path.toLowerCase();
    if (seen.has(folded)) throw new BackupError(`${path}: büyük/küçük harf farkıyla iki kez var`);
    seen.add(folded);
    const bytes = encoder.encode(files[path]!);
    total += bytes.length;
    zippable[path] = bytes;
  }
  if (total > MAX_BACKUP_BYTES) {
    throw new BackupError(`Veri ${MAX_BACKUP_BYTES / 1024 / 1024} MB sınırını aşıyor`);
  }
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    app: "scrye",
    createdAt: meta.createdAt,
    appVersion: meta.appVersion,
    fileCount: paths.length,
    files: paths,
  };
  zippable[MANIFEST_NAME] = encoder.encode(JSON.stringify(manifest, null, 2) + "\n");
  return zipSync(zippable, { level: 6 });
}

// ---- Reading ----

interface CentralEntry {
  crc: number;
  compressedSize: number;
  size: number;
}

/**
 * Reads the central directory to count entries before extraction and collect CRCs,
 * which fflate.unzipSync leaves unchecked.
 */
function readCentralDirectory(bytes: Uint8Array): Map<string, CentralEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocd = 22;
  let eocd = -1;
  for (let i = bytes.length - minEocd; i >= 0 && i >= bytes.length - minEocd - 0xffff; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new BackupError("Bu bir zip dosyası değil ya da dosya eksik");
  const count = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (count === 0xffff || cdOffset === 0xffffffff) {
    throw new BackupError("Zip64 yedekleri desteklenmiyor");
  }
  if (count > MAX_BACKUP_FILES + 1) {
    throw new BackupError(`Yedekte çok fazla girdi var (${count}); en çok ${MAX_BACKUP_FILES}`);
  }
  if (cdOffset + cdSize > eocd) throw new BackupError("Zip merkezi dizini bozuk");
  const entries = new Map<string, CentralEntry>();
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > eocd || view.getUint32(p, true) !== 0x02014b50) {
      throw new BackupError("Zip merkezi dizini bozuk");
    }
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    if (p + 46 + nameLength > eocd) throw new BackupError("Zip merkezi dizini bozuk");
    let name = "";
    for (const b of bytes.subarray(p + 46, p + 46 + nameLength)) name += String.fromCharCode(b);
    if (entries.has(name)) throw new BackupError(`"${name}" yedekte iki kez var`);
    entries.set(name, {
      crc: view.getUint32(p + 16, true),
      compressedSize: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true),
    });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

let crcTable: Uint32Array | null = null;

export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of data) crc = crcTable[(crc ^ b) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    // Preserve the BOM so the file can be restored byte for byte.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

function parseManifest(text: string, issues: string[]): BackupManifest | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    issues.push(`${MANIFEST_NAME} okunamadı (geçersiz JSON)`);
    return null;
  }
  if (typeof raw !== "object" || raw === null) {
    issues.push(`${MANIFEST_NAME} geçersiz`);
    return null;
  }
  const m = raw as Record<string, unknown>;
  if (typeof m.format !== "number" || !Number.isInteger(m.format)) {
    issues.push(`${MANIFEST_NAME}: biçim sürümü yok`);
    return null;
  }
  if (m.format > BACKUP_FORMAT) {
    throw new BackupError(
      `Bu yedek Scrye'nin daha yeni bir sürümüyle alınmış (biçim ${m.format}); uygulamayı güncelleyin`,
    );
  }
  const files = Array.isArray(m.files) ? m.files.filter((f) => typeof f === "string") : [];
  return {
    format: m.format,
    app: "scrye",
    createdAt: typeof m.createdAt === "string" ? m.createdAt : "",
    appVersion: typeof m.appVersion === "string" ? m.appVersion : "",
    fileCount: typeof m.fileCount === "number" ? m.fileCount : files.length,
    files,
  };
}

/**
 * Reads and validates a ZIP backup. Reports invalid, unsupported, or corrupt entries in
 * `issues` and skips them. Throws BackupError for exceeded limits or unreadable archives.
 */
export function readBackup(bytes: Uint8Array): BackupContents {
  if (bytes.length > MAX_ARCHIVE_BYTES) {
    throw new BackupError(`Yedek dosyası çok büyük (en çok ${MAX_ARCHIVE_BYTES / 1024 / 1024} MB)`);
  }
  if (isEncryptedBackup(bytes)) {
    throw new BackupError("Bu yedek şifreli; önce parolayla açılmalı");
  }
  const central = readCentralDirectory(bytes);
  const issues: string[] = [];
  const accepted = new Set<string>();
  const folded = new Set<string>();
  let declaredTotal = 0;
  let fileCount = 0;

  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, {
      filter(info) {
        const name = info.name;
        if (name.endsWith("/")) return false; // Directory entry.
        if (name === MANIFEST_NAME) {
          if (info.originalSize > 1024 * 1024) throw new BackupError("Manifest çok büyük");
        } else {
          const problem = checkBackupPath(name);
          if (problem) {
            issues.push(`"${name}" atlandı: ${problem}`);
            return false;
          }
          const key = name.toLowerCase();
          if (folded.has(key)) {
            issues.push(`"${name}" atlandı: büyük/küçük harf farkıyla iki kez var`);
            return false;
          }
          folded.add(key);
          fileCount += 1;
          if (fileCount > MAX_BACKUP_FILES) {
            throw new BackupError(`Yedekte ${MAX_BACKUP_FILES} dosyadan fazlası var`);
          }
        }
        if (info.compression !== 0 && info.compression !== 8) {
          issues.push(`"${name}" atlandı: desteklenmeyen sıkıştırma (${info.compression})`);
          return false;
        }
        if (info.compression === 8 && info.originalSize > info.size * DEFLATE_MAX_RATIO) {
          throw new BackupError(`"${name}" boyut bilgisi tutarsız (zip bombası olabilir)`);
        }
        if (info.compression === 0 && info.originalSize !== info.size) {
          throw new BackupError(`"${name}" boyut bilgisi tutarsız`);
        }
        declaredTotal += info.originalSize;
        if (declaredTotal > MAX_BACKUP_BYTES) {
          throw new BackupError(
            `Yedeğin açılmış boyutu ${MAX_BACKUP_BYTES / 1024 / 1024} MB sınırını aşıyor`,
          );
        }
        accepted.add(name);
        return true;
      },
    });
  } catch (err) {
    if (err instanceof BackupError) throw err;
    throw new BackupError(`Zip açılamadı: ${err instanceof Error ? err.message : String(err)}`);
  }

  let manifest: BackupManifest | null = null;
  const files: Record<string, string> = {};
  for (const name of [...accepted].sort()) {
    const data = raw[name];
    const entry = central.get(name);
    if (!data || !entry) {
      issues.push(`"${name}" atlandı: zip içinde bulunamadı`);
      continue;
    }
    if (data.length !== entry.size || crc32(data) !== entry.crc) {
      issues.push(`"${name}" atlandı: içerik bozuk (CRC/boyut uyuşmuyor)`);
      continue;
    }
    const text = decodeUtf8(data);
    if (text === null) {
      issues.push(`"${name}" atlandı: UTF-8 değil`);
      continue;
    }
    if (name === MANIFEST_NAME) manifest = parseManifest(text, issues);
    else files[name] = text;
  }

  if (!manifest && !accepted.has(MANIFEST_NAME)) {
    issues.push(`${MANIFEST_NAME} yok; bu dosya Scrye ile alınmamış olabilir`);
  }
  if (manifest) {
    for (const path of manifest.files) {
      if (!(path in files)) issues.push(`Manifestte olan "${path}" yedekte yok ya da okunamadı`);
    }
  }
  return { manifest, files, issues };
}

// ---- Encryption ----

const MAGIC = encoder.encode("SCRYEENC1");
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
const MAX_ITERATIONS = 10_000_000;
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
/** Magic bytes, a 4-byte big-endian iteration count, salt, and IV. */
const HEADER_LENGTH = MAGIC.length + 4 + SALT_LENGTH + IV_LENGTH;
const TAG_LENGTH = 16;

export interface EncryptOptions {
  /** PBKDF2 iteration count. Defaults to 600000 and is lowered only in tests. */
  iterations?: number;
}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new BackupError("Bu ortamda WebCrypto yok; şifreli yedek kullanılamaz");
  return s;
}

/** Copies into an ArrayBuffer for Web Crypto, which does not accept SharedArrayBuffer. */
function own(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy;
}

async function deriveKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage,
): Promise<CryptoKey> {
  const material = await subtle().importKey(
    "raw",
    own(encoder.encode(password.normalize("NFC"))),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: own(salt), iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

export function isEncryptedBackup(bytes: Uint8Array): boolean {
  if (bytes.length < MAGIC.length) return false;
  return MAGIC.every((b, i) => bytes[i] === b);
}

/** Encrypts the ZIP and authenticates the header as GCM additional data. */
export async function encryptBackup(
  zip: Uint8Array,
  password: string,
  options: EncryptOptions = {},
): Promise<Uint8Array> {
  if (password === "") throw new BackupError("Parola boş olamaz");
  const iterations = options.iterations ?? DEFAULT_PBKDF2_ITERATIONS;
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) {
    throw new BackupError(`Geçersiz PBKDF2 yineleme sayısı: ${iterations}`);
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const header = new Uint8Array(HEADER_LENGTH);
  header.set(MAGIC, 0);
  new DataView(header.buffer).setUint32(MAGIC.length, iterations, false);
  header.set(salt, MAGIC.length + 4);
  header.set(iv, MAGIC.length + 4 + SALT_LENGTH);
  const key = await deriveKey(password, salt, iterations, "encrypt");
  const cipher = new Uint8Array(
    await subtle().encrypt({ name: "AES-GCM", iv, additionalData: header }, key, own(zip)),
  );
  const out = new Uint8Array(HEADER_LENGTH + cipher.length);
  out.set(header, 0);
  out.set(cipher, HEADER_LENGTH);
  return out;
}

/** Decrypts a backup. Throws BackupPasswordError for a wrong password or modified file. */
export async function decryptBackup(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  if (!isEncryptedBackup(bytes)) throw new BackupError("Bu dosya şifreli bir Scrye yedeği değil");
  if (bytes.length < HEADER_LENGTH + TAG_LENGTH) throw new BackupError("Şifreli yedek eksik");
  if (bytes.length > MAX_ARCHIVE_BYTES + HEADER_LENGTH + TAG_LENGTH) {
    throw new BackupError("Yedek dosyası çok büyük");
  }
  const header = bytes.subarray(0, HEADER_LENGTH);
  const iterations = new DataView(bytes.buffer, bytes.byteOffset).getUint32(MAGIC.length, false);
  if (iterations < 1 || iterations > MAX_ITERATIONS) {
    throw new BackupError("Şifreli yedeğin başlığı bozuk");
  }
  const salt = header.subarray(MAGIC.length + 4, MAGIC.length + 4 + SALT_LENGTH);
  const iv = header.subarray(MAGIC.length + 4 + SALT_LENGTH);
  const key = await deriveKey(password, salt, iterations, "decrypt");
  try {
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: own(iv), additionalData: own(header) },
      key,
      own(bytes.subarray(HEADER_LENGTH)),
    );
    return new Uint8Array(plain);
  } catch {
    throw new BackupPasswordError();
  }
}
