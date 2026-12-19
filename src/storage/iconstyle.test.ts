import { describe, expect, it } from "vitest";
import { MemoryAdapter } from "./adapter";
import { decodeConfig, encodeConfig } from "./config";
import { iconText, isEmoji, parseColor, parseIcon } from "./iconstyle";
import { decodeRule, encodeRule } from "./rules";
import type { RuleItem } from "./schema";
import { ScryeStore } from "./store";

const KALEM = `---
ad: Spotify
tur: gider
tutar: "60.00"
tekrar: aylik
baslangic: 2026-01-10
simge: 🎧
renk: Mor # elle yazıldı
---
`;

describe("icon and color values", () => {
  it("requires emojis to be a single grapheme", () => {
    for (const e of ["🛒", "🎧", "👩‍💻", "🇹🇷", "❤️", "1️⃣", "👍🏽"]) expect(isEmoji(e)).toBe(true);
    for (const e of ["", "a", "ab", "🛒🛒", "🛒 ", "market", "1", "₺"]) {
      expect(isEmoji(e)).toBe(false);
    }
  });

  it("reads icon names in both languages and writes them in the folder language", () => {
    expect(parseIcon("market")).toBe("groceries");
    expect(parseIcon("Groceries")).toBe("groceries");
    expect(parseIcon("Sağlık")).toBe("health");
    expect(parseIcon(" 🛒 ")).toBe("🛒");
    expect(parseIcon("yok-boyle")).toBeNull();
    expect(iconText("groceries", "tr")).toBe("market");
    expect(iconText("groceries", "en")).toBe("groceries");
    expect(iconText("🛒", "en")).toBe("🛒");
    expect(parseColor("Yeşil")).toBe("green");
    expect(parseColor("purple")).toBe("purple");
    expect(parseColor("#ff0000")).toBeNull();
  });
});

describe("item icons", () => {
  it("round-trips in both languages and leaves items without icons unchanged", () => {
    const { item, issues } = decodeRule(KALEM, "kurallar/spotify.md", "tr");
    expect(issues.items).toEqual([]);
    expect(item).toMatchObject({ icon: "🎧", color: "purple" });
    const tr = encodeRule(item!, "tr", KALEM);
    expect(tr).toContain("simge: 🎧\nrenk: mor # elle yazıldı\n");
    const en = encodeRule(item!, "en");
    expect(en).toContain("icon: 🎧\ncolor: purple\n");
    expect(decodeRule(en, "rules/spotify.md", "en").item).toEqual(item);

    const named: RuleItem = { ...item!, icon: "subscription", color: "teal" };
    expect(encodeRule(named, "tr")).toContain("simge: abonelik\nrenk: turkuaz\n");
    expect(encodeRule(named, "en")).toContain("icon: subscription\ncolor: teal\n");

    // Automatic style removes the fields and leaves them absent on unstyled items.
    const auto = encodeRule({ ...item!, icon: undefined, color: undefined }, "tr", KALEM);
    expect(auto).not.toMatch(/simge|renk/);
    const plain = KALEM.replace(/simge.*\nrenk.*\n/, "");
    const old = decodeRule(plain, "kurallar/spotify.md", "tr").item!;
    expect(old).not.toHaveProperty("icon");
    expect(old).not.toHaveProperty("color");
    expect(encodeRule(old, "tr", plain)).toBe(plain);
  });

  it("warns about unknown values and preserves the item and the original line", () => {
    const text = KALEM.replace("🎧", "kulaklik").replace("Mor", '"#a0f"');
    const { item, issues } = decodeRule(text, "kurallar/spotify.md", "tr");
    expect(item).not.toBeNull();
    expect(item).not.toHaveProperty("icon");
    expect(issues.items).toMatchObject([
      { severity: "warning", line: 7 },
      { severity: "warning", line: 8 },
    ]);
    expect(issues.items[0]!.message).toMatch(/simge.*kulaklik/);
    const again = encodeRule(item!, "tr", text);
    expect(again).toContain("simge: kulaklik\n");
    expect(again).toContain('renk: "#a0f"');
    // A choice in the UI replaces the stored value.
    expect(encodeRule({ ...item!, icon: "🎵" }, "tr", text)).toContain("simge: 🎵\n");
  });
});

describe("category icons", () => {
  const TR =
    "surum: 1\nkategoriler: [Market, Ev]\nkategori_simgeleri:\n  Market: {simge: 🛒, renk: yesil} # sevdiğim\n  Ev: {simge: ev}\n  Dışarıda yemek: {renk: turuncu}\n  Boş:\n";

  it("reads and writes in both languages", () => {
    const { config, issues } = decodeConfig(TR);
    expect(issues.items).toEqual([]);
    expect(config.categoryIcons).toEqual({
      Market: { icon: "🛒", color: "green" },
      Ev: { icon: "home" },
      "Dışarıda yemek": { color: "orange" },
    });
    const tr = encodeConfig(config);
    expect(tr).toContain(
      "kategori_simgeleri:\n  Market: {simge: 🛒, renk: yesil}\n  Ev: {simge: ev}\n  Dışarıda yemek: {renk: turuncu}\n",
    );
    const en = encodeConfig({ ...config, lang: "en" });
    expect(en).toContain(
      "category_icons:\n  Market: {icon: 🛒, color: green}\n  Ev: {icon: home}\n",
    );
    expect(decodeConfig(en).config.categoryIcons).toEqual(config.categoryIcons);
  });

  it("updates in place, preserving comments and order while removing and appending entries", () => {
    const { config } = decodeConfig(TR);
    const next = encodeConfig(
      {
        ...config,
        categoryIcons: {
          Market: { icon: "🥦", color: "green" },
          "Dışarıda yemek": {},
          Kira: { icon: "rent", color: "blue" },
        },
      },
      TR,
    );
    expect(next).toContain(
      "kategori_simgeleri:\n  Market: {simge: 🥦, renk: yesil} # sevdiğim\n  Kira: {simge: kira, renk: mavi}\n",
    );
    expect(next).not.toMatch(/Ev: \{|Dışarıda/);
    const none = encodeConfig({ ...config, categoryIcons: undefined }, TR);
    expect(none).not.toContain("kategori_simgeleri");
    expect(encodeConfig({ version: 1, lang: "tr", currency: "TRY" })).not.toContain("simge");
  });

  it("round-trips a folder without category icons unchanged", () => {
    const old = 'surum: 1\ndil: tr\npara_birimi: TRY\nbutceler:\n  Market: "6000.00"\n';
    const { config, issues } = decodeConfig(old);
    expect(issues.items).toEqual([]);
    expect(config).not.toHaveProperty("categoryIcons");
    expect(encodeConfig(config, old)).toBe(old);
  });

  it("warns about invalid styles and preserves the settings and unrecognized value", () => {
    const text =
      "surum: 1\nkategori_simgeleri:\n  Market: {simge: 🛒🛒, renk: yesil}\n  Ev: ev\n  Yol: {simge: yol}\n";
    const { config, issues } = decodeConfig(text);
    expect(issues.hasErrors).toBe(false);
    expect(issues.items.map((i) => i.line)).toEqual([3, 4, 5]);
    expect(config.categoryIcons).toEqual({ Market: { color: "green" } });
    const again = encodeConfig(config, text);
    expect(again).toContain("Market: {simge: 🛒🛒, renk: yesil}");
    expect(again).toContain("Ev: ev");
    expect(again).toContain("Yol: {simge: yol}");
    expect(decodeConfig("surum: 1\nkategori_simgeleri: x\n").issues.items).toMatchObject([
      { severity: "warning", line: 2 },
    ]);
  });
});

describe("folder round trips", () => {
  for (const lang of ["tr", "en"] as const) {
    it(`saves and reloads category and item icons in a ${lang} folder`, async () => {
      const store = new ScryeStore(new MemoryAdapter());
      const data = await store.initialize({ lang });
      const categoryIcons = {
        Market: { icon: "🛒", color: "green" as const },
        Ev: { icon: "home" },
      };
      await store.saveConfig({ ...data.config, categoryIcons });
      const item: RuleItem = {
        id: "spotify",
        name: "Spotify",
        kind: "expense",
        amount: 6000,
        rule: { freq: "monthly", start: "2026-01-10", monthDays: [10] },
        category: "Abonelik",
        note: "",
        icon: "subscription",
        color: "purple",
      };
      await store.saveItem(item);
      const files = (store.adapter as MemoryAdapter).snapshot();
      const rule = files[lang === "tr" ? "kurallar/spotify.md" : "rules/spotify.md"]!;
      expect(rule).toContain(
        lang === "tr" ? "simge: abonelik\nrenk: mor\n" : "icon: subscription\ncolor: purple\n",
      );
      expect(files["scrye.yaml"]).toContain(
        lang === "tr"
          ? "kategori_simgeleri:\n  Market: {simge: 🛒, renk: yesil}\n  Ev: {simge: ev}\n"
          : "category_icons:\n  Market: {icon: 🛒, color: green}\n  Ev: {icon: home}\n",
      );
      const again = await new ScryeStore(new MemoryAdapter(files)).load();
      expect(again.issues).toEqual([]);
      expect(again.config.categoryIcons).toEqual(categoryIcons);
      expect(again.items).toEqual([item]);
    });
  }
});
