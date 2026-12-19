import { describe, expect, it } from "vitest";
import { decodeAccounts, encodeAccounts } from "./accounts";
import { decodeConfig, encodeConfig } from "./config";
import type { Account } from "./schema";

describe("config", () => {
  it("reads and writes config in both languages", () => {
    const { config, issues, tooNew } = decodeConfig(
      'surum: 1\ndil: tr\nnick: Ada\npara_birimi: TRY\ndegisken_butce: "6000.00"\n',
    );
    expect(issues.items).toEqual([]);
    expect(tooNew).toBe(false);
    expect(config).toEqual({
      version: 1,
      lang: "tr",
      nick: "Ada",
      currency: "TRY",
      variableBudget: 600_000,
    });
    const en = encodeConfig({ ...config, lang: "en" });
    expect(en).toContain("language: en");
    expect(en).toContain('variable_budget: "6000.00"');
    expect(decodeConfig(en).config).toEqual({ ...config, lang: "en" });
  });

  it("reads categories, warns about duplicates, and writes in both languages", () => {
    const { config, issues } = decodeConfig(
      "surum: 1\nkategoriler: [Ev, Market, market, Sağlık]\n",
    );
    expect(config.categories).toEqual(["Ev", "Market", "Sağlık"]);
    expect(issues.items).toMatchObject([{ severity: "warning", line: 2 }]);
    const tr = encodeConfig(config);
    expect(tr).toMatch(/kategoriler: \[ ?Ev, Market, Sağlık ?\]/);
    expect(decodeConfig(encodeConfig({ ...config, lang: "en" })).config.categories).toEqual(
      config.categories,
    );
    expect(encodeConfig({ ...config, categories: undefined }, tr)).not.toContain("kategoriler");
  });

  it("reads category budgets with Turkish names and spaces and writes in both languages", () => {
    const { config, issues } = decodeConfig(
      'surum: 1\nbutceler:\n  Market: "4000.00"\n  Dışarıda yemek: 1500\n  boş:\n',
    );
    expect(issues.items).toEqual([]);
    expect(config.budgets).toEqual({ Market: 400_000, "Dışarıda yemek": 150_000 });
    const tr = encodeConfig(config);
    expect(tr).toContain('butceler:\n  Market: "4000.00"\n  Dışarıda yemek: "1500.00"\n');
    const en = encodeConfig({ ...config, lang: "en" });
    expect(en).toContain("budgets:");
    expect(decodeConfig(en).config.budgets).toEqual(config.budgets);
    expect(decodeConfig("surum: 1\nbudgets:\n").config).not.toHaveProperty("budgets");
    expect(encodeConfig({ ...config, budgets: {} }, tr)).not.toContain("butceler");
    expect(encodeConfig({ ...config, budgets: undefined }, tr)).not.toContain("butceler");
    expect(encodeConfig({ version: 1, lang: "tr", currency: "TRY" })).not.toContain("butce");
  });

  it("reports budget errors with line numbers and warns about duplicate categories", () => {
    const bad = decodeConfig(
      'surum: 1\nbutceler:\n  Market: 4,000.00\n  Ev: "0"\n  Yol: [1]\n  Kira: 1.5.0\n',
    );
    expect(bad.issues.items.filter((i) => i.severity === "error").map((i) => i.line)).toEqual([
      3, 4, 5, 6,
    ]);
    expect(bad.issues.items[0]!.message).toMatch(/butceler: Market.*geçersiz tutar/);
    expect(bad.issues.items[1]!.message).toMatch(/sıfırdan büyük/);
    expect(decodeConfig("butceler: 100\n").issues.items).toMatchObject([
      { severity: "warning" },
      { severity: "error", line: 1 },
    ]);
    const dup = decodeConfig('surum: 1\nbutceler:\n  Market: "1"\n  market: "2"\n');
    expect(dup.config.budgets).toEqual({ Market: 100 });
    expect(dup.issues.items).toMatchObject([{ severity: "warning", line: 4 }]);
  });

  it("reads hand-written Turkish amounts and writes canonical amounts", () => {
    const { config, issues } = decodeConfig(
      'surum: 1\ndegisken_butce: "6.000,50"\nbutceler:\n  Market: 4.000\n  Ev: 1500,5\n  Yol: "15000.00"\n',
    );
    expect(issues.items).toEqual([]);
    expect(config.variableBudget).toBe(600_050);
    expect(config.budgets).toEqual({ Market: 400_000, Ev: 150_050, Yol: 1_500_000 });
    const text = encodeConfig(config);
    expect(text).toContain('degisken_butce: "6000.50"');
    expect(text).toContain('Market: "4000.00"');
  });

  it("updates budgets in place, preserving comments and order", () => {
    const prev =
      'surum: 1\nbutceler: # aylık sınırlar\n  Market: "4000.00" # haftalık 1000\n  Ev: "100"\n  Yol: "50"\ntema: koyu\n';
    const { config } = decodeConfig(prev);
    const next = encodeConfig(
      { ...config, budgets: { Yol: 7500, Market: 500_000, Eğlence: 1 } },
      prev,
    );
    expect(next).toContain("# aylık sınırlar");
    expect(next).toContain('Market: "5000.00" # haftalık 1000');
    expect(next).not.toContain("Ev:");
    expect(next.indexOf("Market")).toBeLessThan(next.indexOf("Yol"));
    expect(next.indexOf("Yol")).toBeLessThan(next.indexOf("Eğlence"));
    expect(next).toContain("tema: koyu");
    expect(decodeConfig(next).config.budgets).toEqual({ Market: 500_000, Yol: 7500, Eğlence: 1 });
  });

  it("preserves the inline butceler comment when writing, removing, and restoring budgets", () => {
    const prev =
      'surum: 1\ndegisken_butce: "6000.00" # serbest\nbutceler: # kategori başına aylık sınır\n  Market: "6000.00"\ntema: koyu\n';
    const { config } = decodeConfig(prev);
    const first = encodeConfig(
      { ...config, budgets: { Market: 600_000, "Yeme-içme": 40_000 } },
      prev,
    );
    expect(first).toContain(
      'butceler: # kategori başına aylık sınır\n  Market: "6000.00"\n  Yeme-içme: "400.00"\ntema: koyu\n',
    );
    const cleared = encodeConfig({ ...config, budgets: {} }, first);
    expect(cleared).toContain("butceler: # kategori başına aylık sınır\ntema: koyu\n");
    const decoded = decodeConfig(cleared);
    expect(decoded.issues.hasErrors).toBe(false);
    expect(decoded.config).not.toHaveProperty("budgets");
    expect(encodeConfig({ ...config, budgets: undefined }, cleared)).toBe(cleared);
    const again = encodeConfig({ ...config, budgets: { Market: 500_000 } }, cleared);
    expect(again).toContain(
      'butceler: # kategori başına aylık sınır\n  Market: "5000.00"\ntema: koyu\n',
    );
    expect(again).toContain('degisken_butce: "6000.00" # serbest');
    expect(decodeConfig(again).config.budgets).toEqual({ Market: 500_000 });
  });

  it("warns about missing versions, opens newer schemas read-only, and locates invalid values", () => {
    const missing = decodeConfig("dil: en\n");
    expect(missing.config.lang).toBe("en");
    expect(missing.issues.items[0]).toMatchObject({ severity: "warning" });
    const newer = decodeConfig("surum: 99\n");
    expect(newer.tooNew).toBe(true);
    expect(newer.issues.items[0]!.message).toMatch(/salt okunur/);
    const bad = decodeConfig("surum: bir\ndil: de\npara_birimi: tl\ndegisken_butce: 5,555\n");
    expect(bad.issues.items.map((i) => i.line).sort()).toEqual([1, 2, 3, 4]);
    expect(decodeConfig("a: [").issues.hasErrors).toBe(true);
  });

  it("preserves comments and unknown fields and allows removing the nickname", () => {
    const prev = "# benim\nsurum: 1\ndil: tr\nnick: L # kısa\ntema: koyu\n";
    const { config } = decodeConfig(prev);
    const next = encodeConfig({ ...config, nick: undefined, variableBudget: 100 }, prev);
    expect(next).toContain("# benim");
    expect(next).toContain("tema: koyu");
    expect(next).not.toContain("nick");
    expect(next).toContain('degisken_butce: "1.00"');
    expect(() => encodeConfig(config, "a: [")).toThrow(/bozuk/);
  });
});

describe("accounts", () => {
  const TEXT = `hesaplar:
  - id: nakit
    ad: Nakit
    tur: nakit
    acilis_bakiyesi: "750.00"
    acilis_tarihi: 2026-12-01
  - id: kart # ana kart
    ad: Kart
    tur: Kart
    kesim_gunu: 10
    son_odeme_gunu: 20
    banka: X
`;

  it("reads accounts and warns about unknown fields", () => {
    const { accounts, issues } = decodeAccounts(TEXT, "hesaplar.yaml", "tr");
    expect(accounts).toEqual([
      {
        id: "nakit",
        name: "Nakit",
        type: "cash",
        openingBalance: 75_000,
        openingDate: "2026-12-01",
      },
      { id: "kart", name: "Kart", type: "card", statementDay: 10, dueDay: 20 },
    ]);
    expect(issues.items).toEqual([expect.objectContaining({ severity: "warning", line: 12 })]);
  });

  it("accepts Turkish opening balances, including negative amounts", () => {
    const { accounts, issues } = decodeAccounts(
      'hesaplar:\n  - id: a\n    ad: A\n    tur: banka\n    acilis_bakiyesi: "-12.345,67"\n  - id: b\n    ad: B\n    tur: nakit\n    acilis_bakiyesi: 1.500\n',
      "hesaplar.yaml",
      "tr",
    );
    expect(issues.items).toEqual([]);
    expect(accounts.map((a) => a.openingBalance)).toEqual([-1_234_567, 150_000]);
    expect(encodeAccounts(accounts, "tr")).toContain('"-12345.67"');
  });

  it("skips an invalid account and keeps the valid ones", () => {
    const { accounts, issues } = decodeAccounts(
      "hesaplar:\n  - id: a\n    ad: A\n    tur: nakit\n  - id: A B\n    ad: B\n    tur: banka\n  - id: a\n    ad: C\n    tur: kasa\n    kesim_gunu: 40\n  - x\n",
      "hesaplar.yaml",
      "tr",
    );
    expect(accounts.map((a) => a.id)).toEqual(["a"]);
    expect(issues.items.filter((i) => i.severity === "error").map((i) => i.line)).toEqual([
      5, 8, 10, 11, 12,
    ]);
    expect(decodeAccounts("hesaplar: x\n", "h", "tr").issues.hasErrors).toBe(true);
    expect(decodeAccounts("", "h", "tr").accounts).toEqual([]);
    expect(decodeAccounts("hesaplar:\n  - ad: A\n", "h", "tr").issues.items).toHaveLength(2);
  });

  it("updates, removes, and adds accounts while preserving comments and unknown fields", () => {
    const { accounts } = decodeAccounts(TEXT, "hesaplar.yaml", "tr");
    const next: Account[] = [
      { ...accounts[1]!, name: "Ana kart" },
      { id: "banka", name: "Banka", type: "bank", openingBalance: -500 },
    ];
    const text = encodeAccounts(next, "tr", TEXT);
    expect(text).toContain("# ana kart");
    expect(text).toContain("banka: X");
    expect(text).not.toContain("nakit");
    expect(decodeAccounts(text, "hesaplar.yaml", "tr").accounts).toEqual(next);
    const fresh = encodeAccounts(next, "en");
    expect(fresh).toContain("accounts:");
    expect(fresh).toContain("type: bank");
    expect(decodeAccounts(fresh, "accounts.yaml", "en").accounts).toEqual(next);
    expect(() => encodeAccounts(next, "tr", "a: [")).toThrow(/bozuk/);
  });
});

describe("config: balance buffer and period calendars", () => {
  const base = "surum: 1\ndil: tr\npara_birimi: TRY\n";

  it("round-trips the buffer and calendars", () => {
    const text =
      base +
      'tampon: "2000.00"\n' +
      "takvimler:\n" +
      "  - { ad: Maaş dönemi, tur: aylik, gun: 15 }\n" +
      "  - { tur: iki_hafta, baslangic: 2026-12-15 }\n" +
      "  - { ad: Tatil, tur: ozel, baslangic: 2027-01-10, bitis: 2027-01-01 }\n";
    const { config, issues } = decodeConfig(text);
    expect(issues.items).toEqual([]);
    expect(config.buffer).toBe(200_000);
    expect(config.rangeCalendars).toEqual([
      { name: "Maaş dönemi", spec: { kind: "monthly", day: 15 } },
      { name: "", spec: { kind: "biweekly", anchor: "2026-12-15" } },
      // The reversed range is normalized.
      { name: "Tatil", spec: { kind: "custom", start: "2027-01-01", end: "2027-01-10" } },
    ]);
    const out = encodeConfig(config, text);
    expect(out).toContain("- {ad: Maaş dönemi, tur: aylik, gun: 15}");
    expect(decodeConfig(out).config).toEqual(config);
    const en = encodeConfig({ ...config, lang: "en" });
    expect(en).toContain("buffer:");
    expect(en).toContain("{kind: biweekly, start: 2026-12-15}");
    expect(decodeConfig(en).config.rangeCalendars).toEqual(config.rangeCalendars);
  });

  it("removes the keys when calendars are empty and the buffer is absent", () => {
    const text = base + 'tampon: "10.00"\ntakvimler:\n  - { tur: aylik, gun: 1 }\n';
    const { config } = decodeConfig(text);
    const out = encodeConfig({ ...config, buffer: undefined, rangeCalendars: [] }, text);
    expect(out).not.toContain("tampon");
    expect(out).not.toContain("takvimler");
  });

  it("warns about an unreadable calendar and keeps the valid ones", () => {
    const text =
      base +
      "takvimler:\n" +
      "  - { tur: aylik, gun: 32 }\n" +
      "  - { tur: haftalik }\n" +
      "  - { tur: ozel, baslangic: 2027-01-01 }\n" +
      "  - sadece metin\n" +
      "  - { tur: aylik, gun: 5 }\n";
    const { config, issues } = decodeConfig(text);
    expect(issues.hasErrors).toBe(false);
    expect(issues.items.length).toBe(4);
    expect(issues.items[0]!.message).toMatch(/^takvimler 1: /);
    expect(config.rangeCalendars).toEqual([{ name: "", spec: { kind: "monthly", day: 5 } }]);
  });

  it("rejects nonpositive buffers", () => {
    const { config, issues } = decodeConfig(base + 'tampon: "0"\n');
    expect(config.buffer).toBeUndefined();
    expect(issues.hasErrors).toBe(true);
  });
});

describe("config: custom icons", () => {
  it("round-trips custom icons, warns about invalid names, and resolves category icon references", () => {
    const text =
      "surum: 1\ndil: tr\npara_birimi: TRY\n" +
      'kategori_simgeleri:\n  Fatura: { simge: "@elektrik" }\n' +
      "ozel_simgeler:\n  elektrik: '<svg viewBox=\"0 0 24 24\"><path d=\"M4 4h4\"/></svg>'\n  Kötü Ad: '<svg/>'\n";
    const { config, issues } = decodeConfig(text);
    expect(issues.items).toHaveLength(1);
    expect(config.categoryIcons).toEqual({ Fatura: { icon: "@elektrik" } });
    expect(Object.keys(config.customIcons!)).toEqual(["elektrik"]);
    const out = encodeConfig(config, text);
    expect(decodeConfig(out).config.customIcons).toEqual(config.customIcons);
  });
});

describe("config: quick-entry templates", () => {
  const base = "surum: 1\ndil: tr\npara_birimi: TRY\n";

  it("round-trips templates in both languages", () => {
    const text =
      base +
      "hizli_sablonlar:\n" +
      '  - { ad: Kahve, tutar: "90.00", kategori: Yeme-içme, odeme: kart }\n' +
      '  - { ad: Simit, tutar: "15,50" }\n' +
      '  - { ad: Otopark, tutar: "40.00", odeme: nakit }\n';
    const { config, issues } = decodeConfig(text);
    expect(issues.items).toEqual([]);
    expect(config.quickTemplates).toEqual([
      { name: "Kahve", amount: 9_000, category: "Yeme-içme", method: "debit" },
      { name: "Simit", amount: 1_550 },
      { name: "Otopark", amount: 4_000, method: "cash" },
    ]);
    const out = encodeConfig(config, text);
    expect(out).toContain('- {ad: Kahve, tutar: "90.00", kategori: Yeme-içme, odeme: kart}');
    expect(decodeConfig(out).config).toEqual(config);
    const en = encodeConfig({ ...config, lang: "en" });
    expect(en).toContain('{name: Kahve, amount: "90.00", category: Yeme-içme, payment: debit}');
    expect(decodeConfig(en).config.quickTemplates).toEqual(config.quickTemplates);
  });

  it("removes the key when writing an empty list", () => {
    const text = base + 'hizli_sablonlar:\n  - { ad: Kahve, tutar: "90.00" }\n';
    const { config } = decodeConfig(text);
    expect(encodeConfig({ ...config, quickTemplates: [] }, text)).not.toContain("hizli_sablonlar");
  });

  it("warns about an unreadable template and keeps the valid ones", () => {
    const text =
      base +
      "hizli_sablonlar:\n" +
      '  - { tutar: "10.00" }\n' +
      "  - { ad: Bedava }\n" +
      '  - { ad: Eksi, tutar: "-5" }\n' +
      '  - { ad: Garip, tutar: "5.00", odeme: havale }\n' +
      "  - sadece metin\n" +
      '  - { ad: Çay, tutar: "20" }\n';
    const { config, issues } = decodeConfig(text);
    expect(issues.hasErrors).toBe(false);
    expect(issues.items.length).toBe(5);
    expect(issues.items[0]!.message).toMatch(/^hizli_sablonlar 1: /);
    expect(config.quickTemplates).toEqual([{ name: "Çay", amount: 2_000 }]);
  });
});

describe("config: import rules", () => {
  const base = "surum: 1\ndil: tr\n";
  const rules = [
    { match: "İncir", category: "Market" },
    { match: "İncir: #1", category: "Yeme-içme" },
  ];

  it("preserves rule text and order with Turkish keys", () => {
    const text =
      base +
      'ice_aktarma_kurallari:\n  - {icerir: İncir, kategori: Market}\n  - {icerir: "İncir: #1", kategori: Yeme-içme}\n';
    const { config, issues } = decodeConfig(text);
    expect(issues.items).toEqual([]);
    expect(config.importRules).toEqual(rules);
    const out = encodeConfig(config, text);
    expect(out).toContain('ice_aktarma_kurallari:\n  - {icerir: "İncir", kategori: "Market"}');
    expect(decodeConfig(out).config).toEqual(config);
  });

  it("round-trips English keys in an English folder", () => {
    const out = encodeConfig({ ...decodeConfig(base).config, lang: "en", importRules: rules });
    expect(out).toContain('import_rules:\n  - {contains: "İncir", category: "Market"}');
    const { config, issues } = decodeConfig(out);
    expect(issues.items).toEqual([]);
    expect(config.importRules).toEqual(rules);
  });

  it("reads both sets of keys regardless of folder language", () => {
    const text =
      base +
      'import_rules:\n  - {contains: " İncir ", kategori: Market}\n  - {icerir: "İncir: #1", category: Yeme-içme}\n';
    const { config, issues } = decodeConfig(text);
    expect(issues.items).toEqual([]);
    expect(config.importRules).toEqual(rules);
  });

  it("reports invalid rules with line numbers and reads the valid rule", () => {
    const text =
      base +
      "ice_aktarma_kurallari:\n" +
      '  - {icerir: "  ", kategori: Ev}\n' +
      "  - {icerir: İncir, kategori: Market}\n" +
      "  - {icerir: A101}\n" +
      "  - metin\n" +
      "  - {icerir: [Shell], kategori: Yakıt}\n" +
      "  - {icerir: Kafe, contains: Cafe, kategori: Yemek}\n";
    const { config, issues } = decodeConfig(text);
    expect(config.importRules).toEqual([rules[0]]);
    expect(issues.hasErrors).toBe(false);
    expect(issues.items.map((issue) => issue.line)).toEqual([4, 6, 7, 8, 9]);
    expect(issues.items[0]!.message).toMatch(/^ice_aktarma_kurallari 1: /);
  });

  it("warns and skips a map where a list is expected", () => {
    const { config, issues } = decodeConfig(
      base + "import_rules: {contains: Taxi, category: Travel}\n",
    );
    expect(config.importRules).toBeUndefined();
    expect(issues.items).toMatchObject([{ severity: "warning", line: 3 }]);
  });

  it("removes the key when the last rule is deleted", () => {
    const text = base + "ice_aktarma_kurallari:\n  - {icerir: İncir, kategori: Market}\n";
    const out = encodeConfig({ ...decodeConfig(text).config, importRules: [] }, text);
    expect(out).not.toContain("ice_aktarma_kurallari");
  });
});
