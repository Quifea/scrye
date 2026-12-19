import { describe, expect, it } from "vitest";
import { decodeRule, encodeRule, splitFrontmatter } from "./rules";
import type { RuleItem } from "./schema";

const KIRA = `---
ad: Kira
tur: gider
tutar: "15000.00"
hesap: banka
kategori: Ev
tekrar: aylik
baslangic: 2026-01-05
gunler: [5]
istisnalar:
  - tarih: 2027-01-05
    tutar: "16500.00" # zam
---
Not satırı.
`;

const errors = (text: string, file = "kurallar/x.md", lang: "tr" | "en" = "tr") =>
  decodeRule(text, file, lang).issues.items.filter((i) => i.severity === "error");

describe("splitFrontmatter", () => {
  it("separates frontmatter from the body and accepts CRLF and BOM", () => {
    expect(splitFrontmatter("---\na: 1\n---\ngövde\n")).toEqual({
      yaml: "a: 1\n",
      body: "gövde\n",
      lineOffset: 1,
    });
    expect(splitFrontmatter("\uFEFF---\r\na: 1\r\n---\r\n")?.yaml).toBe("a: 1\r\n");
    expect(splitFrontmatter("a: 1\n")).toBeNull();
    expect(splitFrontmatter("---\na: 1\n")).toBeNull();
  });
});

describe("decodeRule", () => {
  it("reads the sample item", () => {
    const { item, issues } = decodeRule(KIRA, "kurallar/kira.md", "tr");
    expect(issues.items).toEqual([]);
    expect(item).toEqual({
      id: "kira",
      name: "Kira",
      kind: "expense",
      amount: 1_500_000,
      category: "Ev",
      accountId: "banka",
      note: "Not satırı.\n",
      rule: {
        freq: "monthly",
        start: "2026-01-05",
        monthDays: [5],
        exceptions: [{ date: "2027-01-05", amount: 1_650_000 }],
      },
    });
  });

  it("reads weekly rules, last-day settings, weekend settings, counts, and English keys", () => {
    const weekly = decodeRule(
      '---\nname: Gym\nkind: expense\namount: "450"\nrepeat: weekly\nstart: 2026-01-01\ndays: [mon, Per, 5]\n---\n',
      "rules/gym.md",
      "en",
    );
    expect(weekly.item?.rule.weekdays).toEqual([1, 4, 5]);
    const monthly = decodeRule(
      "---\nad: X\ntur: Gelir\ntutar: 10\ntekrar: Aylık\nbaslangic: 2026-01-31\ngunler: [15, son]\nhafta_sonu: Önce\nolmayan_gun: atla\nher: 2\nadet: 3\nbitis: 2027-01-01\n---\n",
      "kurallar/x.md",
      "tr",
    );
    expect(monthly.issues.items).toEqual([]);
    expect(monthly.item?.amount).toBe(1000);
    expect(monthly.item?.rule).toEqual({
      freq: "monthly",
      start: "2026-01-31",
      interval: 2,
      end: "2027-01-01",
      count: 3,
      weekend: "before",
      missingDay: "skip",
      monthDays: [15, "last"],
    });
  });

  it("treats a single day as a one-element list and ignores empty fields", () => {
    const { item, issues } = decodeRule(
      '---\nad: X\ntur: gider\ntutar: "1.00"\ntekrar: aylik\nbaslangic: 2026-01-01\ngunler: 7\nbitis:\n---\n',
      "kurallar/x.md",
      "tr",
    );
    expect(issues.items).toEqual([]);
    expect(item?.rule.monthDays).toEqual([7]);
    expect(item?.rule.end).toBeUndefined();
  });

  it("reads Turkish amounts in rules and exceptions and writes canonical amounts", () => {
    for (const amount of ['"15.000,00"', "15.000,00", "15000,00", "15.000", "15000.00"]) {
      const text = KIRA.replace('tutar: "15000.00"', `tutar: ${amount}`).replace(
        '"16500.00"',
        "16.500,5",
      );
      const { item, issues } = decodeRule(text, "kurallar/kira.md", "tr");
      expect(issues.items).toEqual([]);
      expect(item!.amount).toBe(1_500_000);
      expect(item!.rule.exceptions).toEqual([{ date: "2027-01-05", amount: 1_650_050 }]);
      const next = encodeRule(item!, "tr", text);
      expect(next).toContain('tutar: "15000.00"');
      expect(next).toContain('tutar: "16500.50" # zam');
    }
  });

  it("reports errors by file and line and rejects floating-point amounts", () => {
    const text =
      "---\nad: Kira\ntur: gider\ntutar: 15,000.00\ntekrar: aylik\nbaslangic: 2026-13-01\n---\n";
    const errs = errors(text, "kurallar/kira.md");
    expect(errs.map((e) => [e.file, e.line])).toEqual([
      ["kurallar/kira.md", 4],
      ["kurallar/kira.md", 6],
    ]);
    expect(errs[0]!.message).toMatch(/tutar.*12500\.00/);
    expect(errs[1]!.message).toMatch(/YYYY-AA-GG/);
  });

  it("reports missing fields, unknown values, and zero amounts", () => {
    expect(errors("---\nad: X\n---\n").map((e) => e.message)).toEqual([
      '"tur" alanı eksik',
      '"tutar" alanı eksik',
      '"tekrar" alanı eksik',
      '"baslangic" alanı eksik',
    ]);
    const bad = errors(
      '---\nad: X\ntur: harcama\ntutar: "0"\ntekrar: günlük\nbaslangic: 2026-01-01\n---\n',
    );
    expect(bad.map((e) => e.line)).toEqual([3, 4, 5]);
    expect(bad[0]!.message).toContain("gelir, gider");
  });

  it("rejects invalid days and days on unsupported recurrence types", () => {
    const head = '---\nad: X\ntur: gider\ntutar: "1"\nbaslangic: 2026-01-01\n';
    expect(errors(`${head}tekrar: aylik\ngunler: [0, 32, x]\n---\n`)).toHaveLength(3);
    expect(errors(`${head}tekrar: haftalik\ngunler:\n  - pzt\n  - pazar\n---\n`)[0]).toMatchObject({
      line: 9,
    });
    expect(errors(`${head}tekrar: tek\ngunler: [1]\n---\n`)[0]!.message).toMatch(/yalnız aylık/);
  });

  it("reports invalid date ordering from recurrence validation", () => {
    const errs = errors(
      '---\nad: X\ntur: gider\ntutar: "1"\ntekrar: aylik\nbaslangic: 2026-05-01\nbitis: 2026-01-01\n---\n',
    );
    expect(errs[0]!.message).toMatch(/Bitiş/);
    expect(errs[0]!.line).toBe(5);
  });

  it("reports YAML syntax errors, duplicate keys, and bilingual duplicates", () => {
    expect(errors("---\nad: X\n  tur: [\n---\n")[0]!.line).toBeGreaterThanOrEqual(2);
    expect(errors("---\nad: X\nad: Y\n---\n")[0]).toMatchObject({ line: 3 });
    expect(errors("---\nad: X\nname: Y\n---\n")[0]!.message).toMatch(/"ad" ve "name"/);
    expect(errors("başlık yok")[0]!.message).toMatch(/frontmatter/);
    expect(errors("---\n- liste\n---\n")[0]!.message).toMatch(/alan: değer/);
  });

  it("requires an ASCII filename and warns about unknown fields", () => {
    const ok =
      '---\nad: X\ntur: gider\ntutar: "1"\ntekrar: tek\nbaslangic: 2026-01-01\netiket: mor\n---\n';
    expect(errors(ok, "kurallar/Kira Ödemesi.md")[0]!.message).toMatch(/Dosya adı/);
    const { item, issues } = decodeRule(ok, "kurallar/x.md", "tr");
    expect(item).not.toBeNull();
    expect(issues.items).toEqual([
      expect.objectContaining({
        severity: "warning",
        line: 7,
        message: expect.stringContaining("etiket"),
      }),
    ]);
  });

  it("reads groups in both languages with Turkish letters and rejects unknown values", () => {
    const head = '---\nad: X\ntur: gider\ntutar: "1"\ntekrar: aylik\nbaslangic: 2026-01-01\n';
    expect(decodeRule(`${head}grup: Abonelik\n---\n`, "kurallar/x.md", "tr").item?.group).toBe(
      "subscription",
    );
    expect(decodeRule(`${head}group: bill\n---\n`, "rules/x.md", "en").item?.group).toBe("bill");
    expect(decodeRule(`${head}grup: TAKSİT\n---\n`, "kurallar/x.md", "tr").item?.group).toBe(
      "installment",
    );
    expect(decodeRule(`${head}---\n`, "kurallar/x.md", "tr").item).not.toHaveProperty("group");
    const bad = errors(`${head}grup: kira\n---\n`);
    expect(bad).toMatchObject([{ line: 7 }]);
    expect(bad[0]!.message).toContain("abonelik, fatura, taksit");
    expect(errors(`${head}group: rent\n---\n`, "rules/x.md", "en")[0]!.message).toContain(
      "subscription, bill, installment",
    );
  });

  it("reports invalid exceptions", () => {
    const head = '---\nad: X\ntur: gider\ntutar: "1"\ntekrar: aylik\nbaslangic: 2026-01-01\n';
    expect(errors(`${head}istisnalar: evet\n---\n`)[0]!.message).toMatch(/liste/);
    expect(errors(`${head}istisnalar:\n  - atla: evet\n---\n`)[0]!.message).toMatch(/tarih/);
    expect(
      errors(`${head}istisnalar:\n  - tarih: 2026-02-01\n    atla: belki\n---\n`),
    ).toHaveLength(1);
    expect(
      errors(`${head}istisnalar:\n  - tarih: 2026-02-01\n    tutar: "-5"\n---\n`),
    ).toHaveLength(1);
    expect(errors(`${head}istisnalar:\n  - 5\n---\n`)).toHaveLength(1);
  });
});

describe("encodeRule", () => {
  const base: RuleItem = {
    id: "spor",
    name: "Spor",
    kind: "expense",
    amount: 45_000,
    note: "",
    rule: { freq: "weekly", start: "2026-01-01", weekdays: [1, 4], weekend: "none" },
  };

  it("round-trips new files in both languages", () => {
    for (const lang of ["tr", "en"] as const) {
      const text = encodeRule(base, lang);
      expect(text.startsWith("---\n")).toBe(true);
      const back = decodeRule(text, `x/spor.md`, lang);
      expect(back.issues.items).toEqual([]);
      expect(back.item).toEqual({
        ...base,
        rule: { freq: "weekly", start: "2026-01-01", weekdays: [1, 4] },
      });
    }
    expect(encodeRule(base, "tr")).toContain('tutar: "450.00"');
    expect(encodeRule(base, "tr")).toContain("gunler: [pzt, per]");
    expect(encodeRule(base, "en")).toContain("days: [mon, thu]");
  });

  it("preserves comments, order, unknown fields, and the body in existing files", () => {
    const prev = `---\n# üst yorum\nad: Kira\nrenk: mor # benim alanım\ntur: gider\ntutar: "15000.00" # zam önce\ntekrar: aylik\nbaslangic: 2026-01-05\ngunler: [5]\nistisnalar:\n  - tarih: 2027-01-05\n    neden: zam\n    tutar: "16500.00"\n---\neski not\n`;
    const { item } = decodeRule(prev, "kurallar/kira.md", "tr");
    const next = encodeRule({ ...item!, amount: 1_600_000, note: "yeni not\n" }, "tr", prev);
    expect(next).toContain("# üst yorum");
    expect(next).toContain("renk: mor # benim alanım");
    expect(next).toContain('tutar: "16000.00" # zam önce');
    expect(next).toContain("neden: zam");
    expect(next.endsWith("---\nyeni not\n")).toBe(true);
    expect(next.indexOf("renk")).toBeLessThan(next.indexOf("tur:"));
  });

  it("writes nondefault options and exceptions and removes cleared fields", () => {
    const item: RuleItem = {
      ...base,
      id: "x",
      rule: {
        freq: "monthly",
        start: "2026-01-31",
        interval: 2,
        monthDays: ["last", 15],
        end: "2027-01-01",
        count: 4,
        weekend: "after",
        missingDay: "skip",
        exceptions: [
          { date: "2026-03-31", skip: true },
          { date: "2026-05-31", moveTo: "2026-06-02", amount: 100 },
        ],
      },
      category: "Ev",
      accountId: "banka",
    };
    const text = encodeRule(item, "tr");
    expect(decodeRule(text, "kurallar/x.md", "tr").item).toEqual(item);
    const trimmed = encodeRule(
      { ...item, category: undefined, rule: { freq: "monthly", start: "2026-01-31" } },
      "tr",
      text,
    );
    expect(trimmed).not.toMatch(/kategori|istisnalar|hafta_sonu|her:/);
  });

  it("adds, updates, and removes the group while preserving comments", () => {
    expect(encodeRule(base, "tr")).not.toMatch(/grup|group/);
    for (const lang of ["tr", "en"] as const) {
      const text = encodeRule({ ...base, group: "installment" }, lang);
      expect(text).toContain(lang === "tr" ? "grup: taksit" : "group: installment");
      expect(decodeRule(text, "x/spor.md", lang).item?.group).toBe("installment");
    }
    const prev = `---\nad: Spor\ngroup: bill # elle\ntur: gider\ntutar: "450.00"\ntekrar: tek\nbaslangic: 2026-01-01\n---\n`;
    const { item } = decodeRule(prev, "kurallar/spor.md", "tr");
    expect(item?.group).toBe("bill");
    const next = encodeRule({ ...item!, group: "subscription" }, "tr", prev);
    expect(next).toContain("group: abonelik # elle");
    expect(next.indexOf("group")).toBeLessThan(next.indexOf("tur:"));
    expect(encodeRule({ ...item!, group: undefined }, "tr", prev)).not.toContain("group");
  });

  it("leaves invalid existing files untouched", () => {
    expect(() => encodeRule(base, "tr", "frontmatter yok")).toThrow(/bozuk/);
    expect(() => encodeRule(base, "tr", "---\na: [\n---\n")).toThrow(/bozuk/);
  });
});
