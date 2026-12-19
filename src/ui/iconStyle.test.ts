import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ICON_COLORS,
  ICON_NAMES,
  isEmoji,
  type RuleItem,
  type ScryeConfig,
  type ScryeData,
  type Transaction,
} from "@/storage";
import { t } from "@/i18n";
import { GLYPHS } from "./Glyph";
import { ItemIcon } from "./ItemIcon";
import { Upcoming } from "./Upcoming";
import { buildForecast } from "./model";
import {
  categoryStyle,
  chosenColors,
  colorIndex,
  colorVar,
  EMOJIS,
  resolveIcon,
  withCategoryStyle,
} from "./iconStyle";
import { categoryColors, monthSummary } from "./monthSummary";

const SPOTIFY: RuleItem = {
  id: "spotify",
  name: "Spotify",
  kind: "expense",
  amount: 6000,
  rule: { freq: "monthly", start: "2026-01-10", monthDays: [10] },
  category: "Abonelik",
  note: "",
};

function makeData(config: Partial<ScryeConfig> = {}, items: RuleItem[] = [SPOTIFY]): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY", ...config },
    accounts: [],
    items,
    transactions: [],
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

describe("resolveIcon", () => {
  const icons = {
    abonelik: { icon: "🎧", color: "purple" as const },
    Market: { color: "green" as const },
  };

  it("seçim yoksa boş (otomatik)", () => {
    const data = makeData();
    expect(resolveIcon(SPOTIFY, data)).toEqual({});
    expect(resolveIcon({ category: "Market" }, data)).toEqual({});
  });

  it("kategorinin seçimi; ad büyük/küçük harf duyarsız", () => {
    const data = makeData({ categoryIcons: icons });
    expect(resolveIcon(SPOTIFY, data)).toEqual({ icon: "🎧", color: "purple" });
    expect(resolveIcon({ category: "MARKET" }, data)).toEqual({ color: "green" });
    expect(categoryStyle(data, "Yok")).toBeUndefined();
    expect(categoryStyle(data, undefined)).toBeUndefined();
  });

  it("kalemin seçimi kategoriyi ezer; simge ve renk ayrı ayrı düşer", () => {
    const item = { ...SPOTIFY, color: "red" as const };
    const data = makeData({ categoryIcons: icons }, [item]);
    expect(resolveIcon(item, data)).toEqual({ icon: "🎧", color: "red" });
    const own = { ...SPOTIFY, icon: "music" };
    expect(resolveIcon(own, makeData({ categoryIcons: icons }, [own]))).toEqual({
      icon: "music",
      color: "purple",
    });
  });

  it("işlem kendi simgesini tutmaz: kalemine, yoksa kategorisine bakar", () => {
    const item = { ...SPOTIFY, icon: "🎵" };
    const data = makeData({ categoryIcons: icons }, [item]);
    const paid: Transaction = {
      id: "t1",
      date: "2026-12-10",
      kind: "expense",
      amount: 6000,
      itemId: "spotify",
      category: "Abonelik",
    };
    expect(resolveIcon(paid, data)).toEqual({ icon: "🎵", color: "purple" });
    const loose: Transaction = { ...paid, itemId: undefined, category: "Market" };
    expect(resolveIcon(loose, data)).toEqual({ color: "green" });
    // Kategorisi olmayan işlem kalemin kategorisine bakar.
    const bare = makeData({ categoryIcons: icons });
    expect(resolveIcon({ itemId: "spotify" }, bare)).toEqual({ icon: "🎧", color: "purple" });
    expect(resolveIcon({ itemId: "silinmis" }, bare)).toEqual({});
  });
});

describe("Önümüzdeki günler · ileri tarihli kayıtlı işlem", () => {
  function renderUpcoming(config: Partial<ScryeConfig>) {
    const data = makeData(config, []);
    data.transactions.push({
      id: "ileri",
      date: "2026-12-11",
      kind: "expense",
      amount: 6000,
      category: "Market",
      note: "Alışveriş",
    });
    return renderToStaticMarkup(
      createElement(Upcoming, {
        data,
        forecast: buildForecast(data, "2026-12-10", 3),
        onPay: () => {},
        onEditPay: () => {},
      }),
    );
  }

  it("kategorinin simgesini ve rengini gösterir", () => {
    const html = renderUpcoming({ categoryIcons: { market: { icon: "🛒", color: "green" } } });
    expect(html).toContain("🛒");
    expect(html).toContain(colorVar("green"));
  });

  it("seçim yoksa işlem türünün simgesini gösterir", () => {
    expect(renderUpcoming({})).toContain(
      renderToStaticMarkup(createElement(ItemIcon, { kind: "tx" })),
    );
  });
});

describe("renkler", () => {
  it("palet sırası grafik renkleriyle aynı; gri nötr", () => {
    expect(ICON_COLORS.map(colorIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, -1]);
    expect(colorVar("blue")).toBe("var(--chart-1)");
    expect(colorVar("red")).toBe("var(--chart-8)");
    expect(colorVar("gray")).toBe("var(--soluk)");
  });

  it("seçilen renk ay özetine ve Defter renklerine geçer; çakışan otomatik renk kayar", () => {
    const data = makeData({ categoryIcons: { market: { color: "blue" }, Ev: { icon: "🏠" } } });
    expect([...chosenColors(data)]).toEqual([["market", 0]]);
    const order = ["Maaş", "Ev", "Market"];
    const c = categoryColors(order, ["Maaş", "Ev", "Market"], chosenColors(data));
    expect(c.get("market")).toBe(0);
    expect(c.get("ev")).toBe(1);
    expect(c.get("maaş")).toBe(2); // listedeki 0 seçilmiş renge denk geldi
    // Seçim yokken eski davranış.
    expect(categoryColors(order, order).get("market")).toBe(2);

    const withTx = {
      ...makeData({ categoryIcons: { Market: { color: "pink" } } }, []),
      transactions: [
        { id: "a", date: "2026-12-03", kind: "expense", amount: 5000, category: "Market" },
        { id: "b", date: "2026-12-04", kind: "expense", amount: 9000, category: "Ev" },
      ] satisfies Transaction[],
    };
    const slices = monthSummary(withTx, "2026-12", "2026-12-20").expense.slices;
    expect(slices.find((s) => s.category === "Market")?.color).toBe(4);
  });
});

describe("withCategoryStyle", () => {
  const config: ScryeConfig = {
    version: 1,
    lang: "tr",
    currency: "TRY",
    categoryIcons: { Market: { icon: "🛒" }, Ev: { color: "blue" } },
  };

  it("ekler, aynı adı (harf büyüklüğü farklı) günceller, boş seçimle siler", () => {
    expect(withCategoryStyle(config, "Kira", { icon: "rent" })).toEqual({
      Market: { icon: "🛒" },
      Ev: { color: "blue" },
      Kira: { icon: "rent" },
    });
    expect(withCategoryStyle(config, "market", { icon: "🥦", color: "green" })).toEqual({
      Market: { icon: "🥦", color: "green" },
      Ev: { color: "blue" },
    });
    expect(withCategoryStyle(config, "Ev", {})).toEqual({ Market: { icon: "🛒" } });
    expect(
      withCategoryStyle({ ...config, categoryIcons: { Ev: { color: "red" } } }, "ev", undefined),
    ).toBeUndefined();
  });
});

describe("seçici listeleri", () => {
  it("emoji listesi: tekrar yok, hepsi tek grafem emoji", () => {
    expect(new Set(EMOJIS).size).toBe(EMOJIS.length);
    expect(EMOJIS.length).toBeGreaterThanOrEqual(36);
    for (const e of EMOJIS) expect(isEmoji(e), e).toBe(true);
  });

  it("her ikon adının çizimi ve iki dilde etiketi var", () => {
    expect(Object.keys(GLYPHS).sort()).toEqual([...ICON_NAMES].sort());
    for (const lang of ["tr", "en"] as const) {
      const s = t(lang).simge;
      for (const n of ICON_NAMES) expect(s.names[n], n).toBeTruthy();
      for (const c of ICON_COLORS) expect(s.colors[c], c).toBeTruthy();
    }
  });
});
