import { describe, expect, it } from "vitest";
import { decodeTransactions } from "../storage";
import { readFolder, SAMPLE_DIR } from "../storage/testing";
import { createBackup, readBackup } from "./backup";
import { mergeFiles, planRestore } from "./restore";

const DEC = "islemler/2026/2026-12.csv";
const NOV = "islemler/2026/2026-11.csv";
const HEAD = "id,tarih,tur,tutar,hesap,kategori,kalem,planlanan,aciklama";

const csv = (...rows: string[]) => [HEAD, ...rows].join("\n") + "\n";
const ids = (text: string, path = DEC) =>
  decodeTransactions(text, path, "tr").transactions.map((t) => t.id);

describe("planRestore", () => {
  it("groups files by status and ignores line-ending differences", () => {
    const plan = planRestore(
      { "a.md": "1", "b.md": "x\n", "c.md": "eski", "d.md": "yalnız burada" },
      { "a.md": "1", "b.md": "x\r\n", "c.md": "yeni", "e.md": "yalnız yedekte" },
    );
    expect(plan).toEqual({
      added: ["e.md"],
      identical: ["a.md", "b.md"],
      conflicts: ["c.md"],
      onlyCurrent: ["d.md"],
    });
  });
});

describe("mergeFiles", () => {
  it("adds new files and keeps the existing settings on conflict", () => {
    const { files, report } = mergeFiles(
      { "scrye.yaml": "surum: 1\nnick: yeni\n" },
      { "scrye.yaml": "surum: 1\nnick: eski\n", "kurallar/kira.md": "---\nad: Kira\n---\n" },
      "tr",
    );
    expect(files).toEqual({ "kurallar/kira.md": "---\nad: Kira\n---\n" });
    expect(report.added).toEqual(["kurallar/kira.md"]);
    expect(report.keptCurrent).toEqual(["scrye.yaml"]);
  });

  it("merges transaction CSVs by ID and keeps existing rows on conflict", () => {
    const current = csv(
      "t-a,2026-12-01,gider,100.00,,,,,mevcut",
      "t-b,2026-12-02,gider,200.00,,,,,",
    );
    const backup = csv(
      "t-a,2026-12-01,gider,999.00,,,,,yedek",
      "t-c,2026-12-03,gelir,300.00,,,,,yalnız yedekte",
    );
    const { files, report } = mergeFiles({ [DEC]: current }, { [DEC]: backup }, "tr");
    expect(report.merged).toEqual([{ path: DEC, addedRows: 1 }]);
    const merged = decodeTransactions(files[DEC]!, DEC, "tr");
    expect(merged.issues.hasErrors).toBe(false);
    expect(merged.transactions.map((t) => [t.id, t.amount, t.note])).toEqual([
      ["t-a", 10000, "mevcut"],
      ["t-b", 20000, undefined],
      ["t-c", 30000, "yalnız yedekte"],
    ]);
  });

  it("preserves the existing header and unknown columns", () => {
    const current = "id,tarih,tur,tutar,etiket\nt-a,2026-12-01,gider,1.00,x\n";
    const backup = csv("t-z,2026-12-09,gider,2.00,,,,,");
    const { files } = mergeFiles({ [DEC]: current }, { [DEC]: backup }, "tr");
    expect(files[DEC]!.split("\n")[0]).toContain("etiket");
    expect(files[DEC]).toContain("t-a,2026-12-01,gider,1.00");
    expect(ids(files[DEC]!)).toEqual(["t-a", "t-z"]);
  });

  it("leaves the file untouched when every backup row already exists", () => {
    const current = csv("t-a,2026-12-01,gider,1.00,,,,,", "t-b,2026-12-01,gider,2.00,,,,,");
    const backup = csv("t-a,2026-12-01,gider,5.00,,,,,");
    const { files, report } = mergeFiles({ [DEC]: current }, { [DEC]: backup }, "tr");
    expect(files).toEqual({});
    expect(report.keptCurrent).toEqual([DEC]);
  });

  it("skips backup rows whose IDs already exist in another month", () => {
    const current = { [NOV]: csv("t-x,2026-11-30,gider,1.00,,,,,") };
    const backup = {
      [DEC]: csv("t-x,2026-12-01,gider,1.00,,,,,", "t-y,2026-12-02,gider,1.00,,,,,"),
    };
    const { files, report } = mergeFiles(current, backup, "tr");
    expect(ids(files[DEC]!)).toEqual(["t-y"]);
    expect(report.issues[0]).toMatch(/1 satırın id'si/);
  });

  it("keeps the existing file when a CSV cannot be merged", () => {
    const current = "bozuk\n";
    const backup = csv("t-a,2026-12-01,gider,1.00,,,,,");
    const { files, report } = mergeFiles({ [DEC]: current }, { [DEC]: backup }, "tr");
    expect(files).toEqual({});
    expect(report.keptCurrent).toEqual([DEC]);
    expect(report.issues[0]).toMatch(/mevcut dosyada hata/);
  });

  it("leaves identical and existing-only files untouched", () => {
    const sample = readFolder(SAMPLE_DIR);
    const { files, report } = mergeFiles({ ...sample, "kurallar/yeni.md": "x" }, sample, "tr");
    expect(files).toEqual({});
    expect(report.identical).toHaveLength(Object.keys(sample).length);
  });

  it("restores every file when merging a backup into an empty folder", () => {
    const sample = readFolder(SAMPLE_DIR);
    const back = readBackup(createBackup(sample, { appVersion: "0.1.0", createdAt: "x" }));
    const { files } = mergeFiles({}, back.files, "tr");
    expect(files).toEqual(sample);
  });
});
