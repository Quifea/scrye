import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readFolder, SAMPLE_DIR } from "../storage/testing";
import {
  BackupError,
  BackupPasswordError,
  checkBackupPath,
  crc32,
  createBackup,
  decryptBackup,
  encryptBackup,
  isEncryptedBackup,
  MANIFEST_NAME,
  MAX_BACKUP_BYTES,
  readBackup,
} from "./backup";

const META = { appVersion: "0.1.0", createdAt: "2026-12-12T10:00:00+03:00" };
const FAST = { iterations: 1000 };

/** Changes a field in a named central directory entry for a malformed archive fixture. */
function patchCentral(zip: Uint8Array, name: string, offset: number, value: number): Uint8Array {
  const out = zip.slice();
  const view = new DataView(out.buffer);
  const nameBytes = strToU8(name);
  for (let p = 0; p < out.length - 46; p++) {
    if (view.getUint32(p, true) !== 0x02014b50) continue;
    const len = view.getUint16(p + 28, true);
    const candidate = out.subarray(p + 46, p + 46 + len);
    if (len === nameBytes.length && candidate.every((b, i) => b === nameBytes[i])) {
      view.setUint32(p + offset, value, true);
      return out;
    }
  }
  throw new Error("girdi bulunamadı");
}

describe("checkBackupPath", () => {
  it.each([
    "scrye.yaml",
    "hesaplar.yaml",
    "kurallar/kira.md",
    "islemler/2026/2026-12.csv",
    "Notlar/README.MD",
  ])("accepts: %s", (p) => expect(checkBackupPath(p)).toBeNull());

  it.each([
    "",
    "../evil.md",
    "kurallar/../../evil.md",
    "./scrye.yaml",
    "/etc/passwd.md",
    "C:/Windows/x.md",
    "C:evil.md",
    "kurallar\\kira.md",
    "kurallar//kira.md",
    "kurallar/kira.md/",
    "kurallar/kıra.md",
    ".scrye/yedek/a.md",
    "kurallar/kira.exe",
    "kurallar/kira",
    "scrye.json",
    "con.md",
    "kurallar/NUL.yaml",
    "a b.md",
    "x".repeat(300) + ".md",
  ])("rejects: %j", (p) => expect(checkBackupPath(p)).not.toBeNull());
});

describe("createBackup / readBackup", () => {
  it("round-trips the sample folder", () => {
    const files = readFolder(SAMPLE_DIR);
    const zip = createBackup(files, META);
    expect(zip[0]).toBe(0x50); // "PK"
    expect(zip[1]).toBe(0x4b);
    const back = readBackup(zip);
    expect(back.issues).toEqual([]);
    expect(back.files).toEqual(files);
    expect(back.manifest).toMatchObject({
      format: 1,
      app: "scrye",
      appVersion: "0.1.0",
      createdAt: META.createdAt,
      fileCount: Object.keys(files).length,
    });
    expect(back.manifest!.files).toEqual(Object.keys(files).sort());
  });

  it("preserves Turkish characters, BOMs, and CRLF byte for byte", () => {
    const files = {
      "kurallar/kira.md": "\uFEFF---\r\nad: Kira ğüşıöç ₺\r\n---\r\n",
      "islemler/2026/2026-12.csv": "id,tarih\n",
    };
    expect(readBackup(createBackup(files, META)).files).toEqual(files);
  });

  it("backs up an empty folder", () => {
    const back = readBackup(createBackup({}, META));
    expect(back.files).toEqual({});
    expect(back.manifest?.fileCount).toBe(0);
    expect(back.issues).toEqual([]);
  });

  it("rejects invalid paths when creating a backup", () => {
    expect(() => createBackup({ "../x.md": "a" }, META)).toThrow(BackupError);
    expect(() => createBackup({ "a.md": "1", "A.md": "2" }, META)).toThrow(/iki kez/);
  });

  it("skips unsafe paths and unsupported entries while reading valid entries", () => {
    const zip = zipSync({
      "../evil.md": strToU8("x"),
      "kurallar/../../evil2.md": strToU8("x"),
      "/abs.md": strToU8("x"),
      "C:/win.md": strToU8("x"),
      "kurallar\\back.md": strToU8("x"),
      "program.exe": strToU8("x"),
      "kurallar/şık.md": strToU8("x"),
      "kurallar/": new Uint8Array(0),
      "kurallar/kira.md": strToU8("ok"),
    });
    const back = readBackup(zip);
    expect(back.files).toEqual({ "kurallar/kira.md": "ok" });
    expect(back.manifest).toBeNull();
    expect(back.issues.filter((i) => i.includes("atlandı"))).toHaveLength(7);
    expect(back.issues.some((i) => i.includes(MANIFEST_NAME))).toBe(true);
  });

  it("skips case-insensitive duplicate paths", () => {
    const back = readBackup(zipSync({ "a.md": strToU8("1"), "A.md": strToU8("2") }));
    expect(Object.keys(back.files)).toHaveLength(1);
    expect(back.issues.some((i) => i.includes("iki kez"))).toBe(true);
  });

  it("skips files that are not valid UTF-8", () => {
    const back = readBackup(zipSync({ "a.md": new Uint8Array([0x66, 0xfe, 0xff, 0x80]) }));
    expect(back.files).toEqual({});
    expect(back.issues.some((i) => i.includes("UTF-8"))).toBe(true);
  });

  it("throws BackupError for invalid ZIP data", () => {
    expect(() => readBackup(strToU8("merhaba dünya"))).toThrow(BackupError);
    expect(() => readBackup(new Uint8Array(0))).toThrow(BackupError);
  });

  it("rejects encrypted backups in the plain ZIP reader", async () => {
    const enc = await encryptBackup(createBackup({}, META), "pw", FAST);
    expect(() => readBackup(enc)).toThrow(/şifreli/);
  });

  it("checks the expanded size in the header before decompressing", () => {
    const zip = zipSync({ "a.md": strToU8("a".repeat(1000)) });
    // Set the expanded size above the limit.
    const lying = patchCentral(zip, "a.md", 24, MAX_BACKUP_BYTES + 1);
    expect(() => readBackup(lying)).toThrow(BackupError);
  });

  it("rejects archives above the total expanded size limit", () => {
    // Three highly compressible 8 MB files exceed the 20 MB limit.
    const big = new Uint8Array(8 * 1024 * 1024).fill(0x61);
    const zip = zipSync({ "a.md": big, "b.md": big, "c.md": big }, { level: 1 });
    expect(zip.length).toBeLessThan(1024 * 1024);
    expect(() => readBackup(zip)).toThrow(/sınırını aşıyor/);
  });

  it("enforces the file count limit", () => {
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < 2001; i++) many[`k/f${i}.md`] = new Uint8Array(0);
    expect(() => readBackup(zipSync(many, { level: 0 }))).toThrow(/2000/);
  });

  it("detects corrupted file contents with CRC", () => {
    const zip = zipSync({ "a.md": strToU8("merhaba-dunya") }, { level: 0 });
    const text = strToU8("merhaba-dunya");
    const at = zip.findIndex((_, i) => text.every((b, j) => zip[i + j] === b));
    const broken = zip.slice();
    broken[at] = 0x4e; // "m" → "N"
    const back = readBackup(broken);
    expect(back.files).toEqual({});
    expect(back.issues.some((i) => i.includes("CRC"))).toBe(true);
  });

  it("rejects manifests with a newer format version", () => {
    const zip = zipSync({ [MANIFEST_NAME]: strToU8(JSON.stringify({ format: 2, files: [] })) });
    expect(() => readBackup(zip)).toThrow(/daha yeni/);
  });

  it("reports missing files listed in the manifest", () => {
    const manifest = { format: 1, files: ["a.md", "b.md"], fileCount: 2 };
    const zip = zipSync({
      [MANIFEST_NAME]: strToU8(JSON.stringify(manifest)),
      "a.md": strToU8("a"),
    });
    const back = readBackup(zip);
    expect(back.files).toEqual({ "a.md": "a" });
    expect(back.issues).toEqual(['Manifestte olan "b.md" yedekte yok ya da okunamadı']);
  });

  it("matches a known CRC-32 value", () => {
    expect(crc32(strToU8("123456789"))).toBe(0xcbf43926);
  });
});

describe("encrypted backups", () => {
  const zip = createBackup({ "scrye.yaml": "surum: 1\n" }, META);

  it("round-trips with the correct password", async () => {
    const enc = await encryptBackup(zip, "gizli parola ğüş", FAST);
    expect(isEncryptedBackup(enc)).toBe(true);
    expect(isEncryptedBackup(zip)).toBe(false);
    expect(new TextDecoder().decode(enc.subarray(0, 9))).toBe("SCRYEENC1");
    const dec = await decryptBackup(enc, "gizli parola ğüş");
    expect(dec).toEqual(zip);
    expect(readBackup(dec).files).toEqual({ "scrye.yaml": "surum: 1\n" });
  });

  it("uses a different salt and IV each time", async () => {
    const a = await encryptBackup(zip, "p", FAST);
    const b = await encryptBackup(zip, "p", FAST);
    expect(a).not.toEqual(b);
  });

  it("throws BackupPasswordError for an incorrect password", async () => {
    const enc = await encryptBackup(zip, "dogru", FAST);
    await expect(decryptBackup(enc, "yanlis")).rejects.toBeInstanceOf(BackupPasswordError);
  });

  it("rejects modified ciphertext and headers", async () => {
    const enc = await encryptBackup(zip, "p", FAST);
    const body = enc.slice();
    body[body.length - 20]! ^= 1;
    await expect(decryptBackup(body, "p")).rejects.toBeInstanceOf(BackupPasswordError);
    const salt = enc.slice();
    salt[14]! ^= 1; // Salt byte.
    await expect(decryptBackup(salt, "p")).rejects.toBeInstanceOf(BackupPasswordError);
  });

  it("stores the iteration count in the header and defaults to 600000", async () => {
    const enc = await encryptBackup(new Uint8Array([1]), "p");
    expect(new DataView(enc.buffer).getUint32(9, false)).toBe(600_000);
    expect(await decryptBackup(enc, "p")).toEqual(new Uint8Array([1]));
  });

  it("reports format errors as BackupError", async () => {
    await expect(decryptBackup(zip, "p")).rejects.toThrow(/şifreli bir Scrye yedeği değil/);
    await expect(decryptBackup(strToU8("SCRYEENC1abc"), "p")).rejects.toThrow(/eksik/);
    await expect(encryptBackup(zip, "")).rejects.toThrow(/boş/);
    const enc = await encryptBackup(zip, "p", FAST);
    const bad = enc.slice();
    new DataView(bad.buffer).setUint32(9, 0, false);
    await expect(decryptBackup(bad, "p")).rejects.not.toBeInstanceOf(BackupPasswordError);
  });
});
