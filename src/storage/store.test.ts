import { describe, expect, it, vi } from "vitest";
import { forecast } from "../core";
import { MemoryAdapter, asciiFileName, isSafeRelativePath, isSkippedDataPath } from "./adapter";
import type { Migration } from "./migrations";
import { ConflictError, ScryeStore, skippedFileIssue } from "./store";
import { sampleAdapter } from "./testing";

const errorsOf = (store: ScryeStore) => store.current.issues.filter((i) => i.severity === "error");

describe("ScryeStore · sample folder", () => {
  it("loads the sample folder without errors and produces a forecast", async () => {
    const store = new ScryeStore(sampleAdapter());
    const data = await store.load();
    expect(data.issues).toEqual([]);
    expect(data.initialized).toBe(true);
    expect(data.config).toMatchObject({ lang: "tr", nick: "Ada", variableBudget: 600_000 });
    expect(data.accounts.map((a) => a.id)).toEqual(["nakit", "banka", "kart"]);
    expect(data.config.budgets).toEqual({ Market: 600_000 });
    expect(data.items.map((i) => i.id)).toEqual([
      "kira",
      "maas",
      "muzik",
      "spor",
      "telefon-taksit",
    ]);
    expect(data.items.find((i) => i.id === "muzik")?.group).toBe("subscription");
    expect(data.transactions.map((t) => t.id)).toEqual([
      "t-maas-1201",
      "t-kira-1205",
      "t-market-1206",
    ]);

    const settled = data.transactions.flatMap((t) =>
      t.itemId && t.planned ? [{ itemId: t.itemId, nominal: t.planned }] : [],
    );
    const result = forecast({
      today: "2026-12-11",
      openingBalance: 500_000,
      items: data.items,
      horizonDays: 60,
      settled,
      lookbackFrom: "2026-12-01",
      variableBudget: { monthly: data.config.variableBudget! },
    });
    expect(result.days).toHaveLength(60);
    expect(result.firstNegativeDay).not.toBeNull();
  });

  it("initializes an empty folder only once", async () => {
    const store = new ScryeStore(new MemoryAdapter());
    expect((await store.load()).initialized).toBe(false);
    await expect(store.saveAccounts([])).rejects.toThrow(/kurulmadı/);
    const data = await store.initialize({ nick: "L", lang: "en" });
    expect(data.initialized).toBe(true);
    expect(data.config).toMatchObject({ lang: "en", nick: "L", version: 1 });
    await expect(store.initialize()).rejects.toThrow(/zaten/);
    await store.saveAccounts([{ id: "cash", name: "Cash", type: "cash" }]);
    expect(Object.keys((store.adapter as MemoryAdapter).snapshot())).toContain("accounts.yaml");
  });
});

describe("ScryeStore · writes", () => {
  it("saves and deletes items while preserving comments", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const maas = store.current.items.find((i) => i.id === "maas")!;
    await store.saveItem({ ...maas, amount: 3_200_000 });
    const text = adapter.snapshot()["kurallar/maas.md"]!;
    expect(text).toContain('tutar: "32000.00"');
    expect(text).toContain("# hafta sonuna denk gelirse cuma yatar");
    expect(store.current.items.find((i) => i.id === "maas")!.amount).toBe(3_200_000);

    await store.saveItem({ ...maas, id: "prim", name: "Prim", note: "" });
    expect(adapter.snapshot()["kurallar/prim.md"]).toContain("ad: Prim");
    await store.deleteItem("prim");
    expect(adapter.snapshot()["kurallar/prim.md"]).toBeUndefined();
    expect(store.current.items.some((i) => i.id === "prim")).toBe(false);
  });

  it("adds, updates, moves between month files, and deletes transactions", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const tx = {
      id: "t-yeni",
      date: "2026-12-10",
      kind: "expense" as const,
      amount: 1_000,
      note: "kahve",
    };
    await store.saveTransaction(tx);
    expect(adapter.snapshot()["islemler/2026/2026-12.csv"]).toContain(
      "t-yeni,2026-12-10,gider,10.00",
    );
    await store.saveTransaction({ ...tx, date: "2027-01-02" });
    expect(adapter.snapshot()["islemler/2026/2026-12.csv"]).not.toContain("t-yeni");
    expect(adapter.snapshot()["islemler/2027/2027-01.csv"]).toContain("t-yeni,2027-01-02");
    expect(store.current.transactions.filter((t) => t.id === "t-yeni")).toHaveLength(1);
    await store.deleteTransaction("t-yeni");
    expect(adapter.snapshot()["islemler/2027/2027-01.csv"]).not.toContain("t-yeni");
    await store.deleteTransaction("yok");
  });

  it("restores a deleted transaction to its CSV with links and extra columns intact", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const tx = {
      ...store.current.transactions.find((t) => t.id === "t-kira-1205")!,
      note: 'Erken ödeme, "Aralık"',
      date: "2026-11-30",
      extra: { kaynak: "banka" },
    };
    await store.saveTransaction(tx);
    const before = adapter.snapshot();
    const undo = await store.deleteTransactionWithUndo(tx.id);
    expect(store.current.transactions.some((t) => t.id === tx.id)).toBe(false);
    await undo!();
    expect(store.current.transactions.find((t) => t.id === tx.id)).toEqual(tx);
    expect(adapter.snapshot()).toEqual(before);
  });

  it("avoids overwriting a CSV change loaded by the watcher after deletion", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const undo = await store.deleteTransactionWithUndo("t-kira-1205");
    const path = "islemler/2026/2026-12.csv";
    const changed = adapter.snapshot()[path]!.replace("842.35", "900.00");
    adapter.externalWrite(path, changed);
    await store.handleChange([path]);
    await expect(undo!()).rejects.toThrow(ConflictError);
    expect(adapter.snapshot()[path]).toBe(changed);
  });

  it("declines undo when the deleted ID has been reused in another month", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const undo = await store.deleteTransactionWithUndo("t-kira-1205");
    adapter.externalWrite(
      "islemler/2027/2027-01.csv",
      "id,tarih,tur,tutar\nt-kira-1205,2027-01-01,gider,99.00\n",
    );
    const before = adapter.snapshot();
    await expect(undo!()).rejects.toThrow(ConflictError);
    expect(adapter.snapshot()).toEqual(before);
  });

  it("saves accounts and settings and prevents changing the folder language", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    await store.saveAccounts(store.current.accounts.slice(0, 1));
    expect(store.current.accounts).toHaveLength(1);
    await store.saveConfig({ ...store.current.config, nick: "Deneme" });
    expect(adapter.snapshot()["scrye.yaml"]).toContain("nick: Deneme");
    expect(adapter.snapshot()["scrye.yaml"]).toContain("# market, yemek");
    await expect(store.saveConfig({ ...store.current.config, lang: "en" })).rejects.toThrow(/dili/);
  });

  it("protects invalid files from overwrites while keeping other files usable", async () => {
    const adapter = sampleAdapter();
    adapter.externalWrite("kurallar/kira.md", "---\nad: Kira\ntutar: 15.000\n---\n");
    const store = new ScryeStore(adapter);
    await store.load();
    expect(store.current.brokenFiles).toEqual(["kurallar/kira.md"]);
    expect(errorsOf(store).every((i) => i.file === "kurallar/kira.md")).toBe(true);
    expect(store.current.items.map((i) => i.id)).not.toContain("kira");
    const writes = adapter.writes;
    const kira = {
      id: "kira",
      name: "Kira",
      kind: "expense" as const,
      amount: 1,
      note: "",
      rule: { freq: "once" as const, start: "2026-01-01" },
    };
    await expect(store.saveItem(kira)).rejects.toThrow(/hatalı/);
    expect(adapter.writes).toBe(writes);
    expect(adapter.snapshot()["kurallar/kira.md"]).toContain("15.000");
    // The invalid rent file is reported once, without a missing-item warning for its transaction.
    expect(store.current.issues.filter((i) => i.severity === "warning")).toEqual([]);
  });

  it("reports a conflict instead of overwriting an external edit", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const maas = store.current.items.find((i) => i.id === "maas")!;
    // The file changed externally while no watcher was running.
    const outside = adapter.snapshot()["kurallar/maas.md"]!.replace("30000.00", "31000.00");
    adapter.externalWrite("kurallar/maas.md", outside);
    await expect(store.saveItem({ ...maas, name: "Maaş 2" })).rejects.toThrow(ConflictError);
    expect(adapter.snapshot()["kurallar/maas.md"]).toBe(outside);
    // The data is reloaded after the error, allowing the save to succeed.
    expect(store.current.items.find((i) => i.id === "maas")!.amount).toBe(3_100_000);
    await store.saveItem({ ...store.current.items.find((i) => i.id === "maas")!, name: "Maaş 2" });
    expect(adapter.snapshot()["kurallar/maas.md"]).toContain("ad: Maaş 2");
  });

  it("opens newer schema versions read-only", async () => {
    const adapter = sampleAdapter();
    adapter.externalWrite("scrye.yaml", "surum: 2\ndil: tr\n");
    const store = new ScryeStore(adapter);
    await store.load();
    expect(store.current.readOnly).toBe(true);
    await expect(store.saveAccounts([])).rejects.toThrow(/salt okunur/);
    await expect(store.migrate()).rejects.toThrow(/salt okunur/);
  });

  it("reports folders in the other language and warns about broken links", async () => {
    const adapter = sampleAdapter();
    adapter.externalWrite("rules/x.md", "---\n---\n");
    adapter.externalWrite(
      "kurallar/yetim.md",
      '---\nad: Y\ntur: gider\ntutar: "1"\ntekrar: tek\nbaslangic: 2026-01-01\nhesap: yok\n---\n',
    );
    adapter.externalWrite(
      "islemler/2026/2026-11.csv",
      "id,tarih,tur,tutar,kalem,planlanan\nt-maas-1201,2026-11-01,gider,1,silinmis,2026-11-01\n",
    );
    const store = new ScryeStore(adapter);
    await store.load();
    const messages = store.current.issues.map((i) => i.message).join("\n");
    expect(errorsOf(store)).toEqual([]);
    expect(messages).toMatch(/rules\/ okunmadı/);
    expect(messages).toMatch(/"yok" adında hesap yok/);
    expect(messages).toMatch(/olmayan bir kaleme/);
    expect(messages).toMatch(/dosyasında da var/);
  });
});

describe("ScryeStore · watching", () => {
  it("reloads external changes and skips its own writes", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const onData = vi.fn();
    const stop = await store.watch(onData);
    const loadSpy = vi.spyOn(store, "load");

    await store.saveTransaction({ id: "t-x", date: "2026-12-11", kind: "expense", amount: 5 });
    await vi.waitFor(() => expect(loadSpy).toHaveBeenCalledTimes(1)); // Only saveTransaction triggers a reload.
    expect(onData).not.toHaveBeenCalled();

    adapter.externalWrite(
      "kurallar/kira.md",
      adapter.snapshot()["kurallar/kira.md"]!.replace("Kira", "Ev kirası"),
    );
    await vi.waitFor(() => expect(onData).toHaveBeenCalledTimes(1));
    expect(onData.mock.calls[0]![0].items.find((i: { id: string }) => i.id === "kira").name).toBe(
      "Ev kirası",
    );

    // Unchanged files and files outside the data set do not trigger a reload.
    adapter.externalWrite("notlar.txt", "x");
    adapter.externalWrite("kurallar/maas.md", adapter.snapshot()["kurallar/maas.md"]!);
    expect(await store.handleChange([".scrye/yedek/a.md", "notlar.txt", "kurallar/maas.md"])).toBe(
      false,
    );

    // An external deletion triggers a reload.
    adapter.externalWrite("kurallar/spor.md", null);
    await vi.waitFor(() => expect(onData).toHaveBeenCalledTimes(2));
    expect(store.current.items.some((i) => i.id === "spor")).toBe(false);
    stop();
  });
});

describe("ScryeStore · migrations", () => {
  const toy: Migration = {
    from: 1,
    to: 2,
    description: "test: 'miktar' alanı 'tutar' oldu",
    apply: (files) => {
      const out = new Map<string, string | null>();
      for (const [path, text] of files)
        if (text.includes("miktar:")) out.set(path, text.replace("miktar:", "tutar:"));
      return out;
    },
  };

  it("blocks writes until the older schema has been backed up and migrated", async () => {
    const adapter = sampleAdapter();
    const original = adapter.snapshot()["kurallar/kira.md"]!.replace("tutar:", "miktar:");
    adapter.externalWrite("kurallar/kira.md", original);
    const store = new ScryeStore(adapter, { migrations: [toy], schemaVersion: 2 });
    const before = await store.load();
    expect(before.needsMigration).toBe(true);
    await expect(store.saveAccounts([])).rejects.toThrow(/şeması/);
    // Migration converts "miktar" to the field recognized by the current reader.
    expect(before.brokenFiles).toEqual(["kurallar/kira.md"]);
    const after = await store.migrate();
    expect(after.brokenFiles).toEqual([]);
    expect(after.items.find((i) => i.id === "kira")!.amount).toBe(1_500_000);
    expect(adapter.snapshot()[".scrye/yedek/surum-1/kurallar/kira.md"]).toBe(original);
  });

  it("migrates a valid older folder", async () => {
    const adapter = sampleAdapter();
    const bump: Migration = {
      ...toy,
      apply: (files) =>
        new Map([
          ["kurallar/kira.md", files.get("kurallar/kira.md")!.replace("Kira", "Kira (v2)")],
        ]),
    };
    const store = new ScryeStore(adapter, { migrations: [bump], schemaVersion: 2 });
    const original = adapter.snapshot()["kurallar/kira.md"]!;
    await store.load();
    const data = await store.migrate();
    expect(data.needsMigration).toBe(false);
    expect(data.config.version).toBe(2);
    expect(data.items.find((i) => i.id === "kira")!.name).toBe("Kira (v2)");
    expect(adapter.snapshot()[".scrye/yedek/surum-1/kurallar/kira.md"]).toBe(original);
    expect(adapter.snapshot()["scrye.yaml"]).toContain("surum: 2");
    expect(await store.migrate()).toBe(store.current);
  });

  it("plans the migration chain", async () => {
    const { planMigration } = await import("./migrations");
    const files = new Map([
      ["a.md", "miktar: 1"],
      ["b.md", "x"],
    ]);
    const plan = planMigration(files, 1, 2, [toy]);
    expect([...plan.changes]).toEqual([["a.md", "tutar: 1"]]);
    expect(planMigration(files, 1, 1, []).steps).toEqual([]);
    expect(() => planMigration(files, 1, 3, [toy])).toThrow(/Sürüm 2 için/);
    expect(() => planMigration(files, 2, 1, [])).toThrow(/geriye/);
  });
});

describe("isSafeRelativePath", () => {
  it.each([
    ["kurallar/kira.md", true],
    ["islemler/2026/2026-12.csv", true],
    [".scrye/yedek/surum-1/a.md", true],
    ["../x", false],
    ["a/../b", false],
    ["/etc/passwd", false],
    ["C:/x", false],
    ["a\\b", false],
    ["a//b", false],
    ["kurallar/kıra.md", false],
    ["a b", false],
    ["", false],
  ])("%s → %s", (path, ok) => expect(isSafeRelativePath(path)).toBe(ok));
});

describe("ScryeStore · backups and bulk inserts", () => {
  it("snapshots data files and excludes .scrye", async () => {
    const adapter = sampleAdapter();
    await adapter.write(".scrye/yedek/surum-0/scrye.yaml", "surum: 0\n");
    const store = new ScryeStore(adapter);
    await store.load();
    const snap = await store.snapshot();
    expect(Object.keys(snap)).toContain("scrye.yaml");
    expect(Object.keys(snap).some((p) => p.startsWith(".scrye/"))).toBe(false);
    expect(snap["kurallar/kira.md"]).toContain("ad: Kira");
  });

  it("writes each month file once and skips duplicate IDs", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const before = adapter.writes;
    const added = await store.addTransactions([
      { id: "b-1", date: "2026-12-07", kind: "expense", amount: 1000, note: "Kafe" },
      { id: "b-2", date: "2026-12-08", kind: "expense", amount: 2000 },
      { id: "b-3", date: "2026-11-30", kind: "income", amount: 500 },
      { id: "t-kira-1205", date: "2026-12-05", kind: "expense", amount: 1 },
    ]);
    expect(added).toBe(3);
    expect(adapter.writes - before).toBe(2);
    const data = store.current;
    expect(data.transactions.map((t) => t.id)).toEqual(
      expect.arrayContaining(["b-1", "b-2", "b-3", "t-kira-1205"]),
    );
    expect(data.transactions.find((t) => t.id === "t-kira-1205")!.amount).toBe(1_500_000);
  });

  it("merges against the disk snapshot after an external deletion", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    const legacy = new ScryeStore(adapter);
    await store.load();
    await legacy.load();
    const backup = await store.snapshot();
    // maas.md was deleted externally while the watcher's 300 ms debounce is pending.
    adapter.externalWrite("kurallar/maas.md", null);
    const current = await store.snapshot();
    expect(current).not.toHaveProperty(["kurallar/maas.md"]);
    const files = { "kurallar/maas.md": backup["kurallar/maas.md"]! };
    await expect(legacy.writeFiles(files)).rejects.toThrow(ConflictError);
    await store.writeFiles(files, current);
    expect(adapter.snapshot()["kurallar/maas.md"]).toBe(backup["kurallar/maas.md"]);
    expect(store.current.items.map((i) => i.id)).toContain("maas");
  });

  it("reports a conflict if a file changes after the snapshot", async () => {
    const adapter = sampleAdapter();
    const store = new ScryeStore(adapter);
    await store.load();
    const current = await store.snapshot();
    const outside = current["kurallar/kira.md"]!.replace("Kira", "Ev kirası");
    adapter.externalWrite("kurallar/kira.md", outside);
    const rule = (name: string) =>
      `---\nad: ${name}\ntur: gider\ntutar: "10"\ntekrar: tek\nbaslangic: 2026-12-20\n---\n`;
    adapter.externalWrite("kurallar/yeni.md", rule("Dış"));
    const mine = current["kurallar/kira.md"]!.replace("Kira", "Kira 2");
    await expect(store.writeFiles({ "kurallar/kira.md": mine }, current)).rejects.toThrow(
      ConflictError,
    );
    expect(adapter.snapshot()["kurallar/kira.md"]).toBe(outside);
    await expect(store.writeFiles({ "kurallar/yeni.md": rule("Benim") }, current)).rejects.toThrow(
      ConflictError,
    );
    expect(adapter.snapshot()["kurallar/yeni.md"]).toBe(rule("Dış"));
  });

  it("writes files and reloads the store", async () => {
    const store = new ScryeStore(sampleAdapter());
    await store.load();
    await store.writeFiles({
      "kurallar/yeni.md":
        '---\nad: Yeni\ntur: gider\ntutar: "10"\ntekrar: tek\nbaslangic: 2026-12-20\n---\n',
    });
    expect(store.current.items.map((i) => i.id)).toContain("yeni");
  });
});

describe("invalid filenames", () => {
  const RULE = '---\nad: Çay\ntur: gider\ntutar: "10"\ntekrar: tek\nbaslangic: 2026-12-20\n---\n';

  it("normalizes Turkish letters, spaces, and uppercase extensions", () => {
    expect(asciiFileName("öğle-çay.md")).toBe("ogle-cay.md");
    expect(asciiFileName("Kira Ödemesi.md")).toBe("kira-odemesi.md");
    expect(asciiFileName("ŞİŞLİ Aidat.MD")).toBe("sisli-aidat.md");
    expect(asciiFileName("Aralık 2026.csv")).toBe("aralik-2026.csv");
    expect(asciiFileName("!!.yaml")).toBe("dosya.yaml");
    for (const name of ["öğle-çay.md", "Kira Ödemesi.md", "x y z.csv"]) {
      expect(isSafeRelativePath(`kurallar/${asciiFileName(name)}`)).toBe(true);
    }
  });

  it("flags invalid names with supported extensions in known data folders", () => {
    expect(isSkippedDataPath("kurallar/öğle-çay.md")).toBe(true);
    expect(isSkippedDataPath("rules/Rent Payment.MD")).toBe(true);
    expect(isSkippedDataPath("islemler/2026 eski/2026-01.CSV")).toBe(true);
    expect(isSkippedDataPath("transactions/ä.yaml")).toBe(true);
    expect(isSkippedDataPath("kurallar/kira.md")).toBe(false);
    expect(isSkippedDataPath("kurallar/BUYUK.MD")).toBe(false);
    expect(isSkippedDataPath("kurallar/resim çay.png")).toBe(false);
    expect(isSkippedDataPath("notlar/çay.md")).toBe(false);
    expect(isSkippedDataPath("kök çay.md")).toBe(false);
    expect(isSkippedDataPath("kurallar/../çay.md")).toBe(false);
  });

  it("warns about invalid paths and refuses to read them", async () => {
    const adapter = sampleAdapter();
    adapter.externalWrite("kurallar/öğle-çay.md", RULE);
    adapter.externalWrite("kurallar/Kira Ödemesi.md", RULE);
    adapter.externalWrite("islemler/2026 eski/2026-01.csv", "id\n");
    adapter.externalWrite("notlar/çay.md", "x");
    const store = new ScryeStore(adapter);
    const data = await store.load();
    expect(data.skippedFiles).toEqual([
      "islemler/2026 eski/2026-01.csv",
      "kurallar/Kira Ödemesi.md",
      "kurallar/öğle-çay.md",
    ]);
    const warnings = data.issues.filter((i) => i.severity === "warning");
    expect(warnings).toContainEqual({
      severity: "warning",
      file: "kurallar/öğle-çay.md",
      message:
        "dosya adında Türkçe harf, boşluk ya da desteklenmeyen işaret var; okunmadı. Adını yalnız küçük harf, rakam, - ve _ ile değiştir (ör. ogle-cay.md).",
    });
    expect(warnings).toContainEqual(skippedFileIssue("kurallar/Kira Ödemesi.md"));
    expect(skippedFileIssue("kurallar/Kira Ödemesi.md").message).toContain("ör. kira-odemesi.md");
    expect(skippedFileIssue("islemler/2026 eski/2026-01.csv").message).toMatch(/^klasör adında/);
    expect(errorsOf(store)).toEqual([]);
    expect(data.items.map((i) => i.id)).not.toContain("ogle-cay");
    await expect(adapter.read("kurallar/öğle-çay.md")).rejects.toThrow(/Geçersiz yol/);
  });

  it("includes uppercase extensions in backups and counts files excluded for invalid names", async () => {
    const adapter = sampleAdapter();
    adapter.externalWrite("kurallar/buyuk.MD", RULE);
    adapter.externalWrite("islemler/2026/2026-11.CSV", "id,tarih,tur,tutar\n");
    adapter.externalWrite("kurallar/öğle-çay.md", RULE);
    adapter.externalWrite("kurallar/Kira Ödemesi.md", RULE);
    const store = new ScryeStore(adapter);
    const data = await store.load();
    // The backup includes uppercase extensions accepted by the loader.
    expect(data.items.map((i) => i.id)).toContain("buyuk");
    const backup = await store.backupSnapshot();
    expect(backup.files["kurallar/buyuk.MD"]).toBe(RULE);
    expect(backup.files["islemler/2026/2026-11.CSV"]).toBeDefined();
    expect(backup.skipped).toEqual(["kurallar/Kira Ödemesi.md", "kurallar/öğle-çay.md"]);
    expect(Object.keys(backup.files).some((p) => !isSafeRelativePath(p))).toBe(false);
    expect(await store.snapshot()).toEqual(backup.files);
  });
});
