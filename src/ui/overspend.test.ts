import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import type { Transaction } from "@/storage";
import { overspendDue, overspending } from "./overspend";

let seq = 0;

function tx(
  date: string,
  amount: Kurus,
  category?: string,
  extra: Partial<Transaction> = {},
): Transaction {
  return {
    id: `t${++seq}`,
    date,
    kind: "expense",
    amount,
    ...(category === undefined ? {} : { category }),
    ...extra,
  };
}

function income(date: string, amount: Kurus, category?: string): Transaction {
  return {
    id: `t${++seq}`,
    date,
    kind: "income",
    amount,
    ...(category === undefined ? {} : { category }),
  };
}

describe("overspending · bütçe", () => {
  it("bütçeyi aşan kategori aşımıyla döner", () => {
    const result = overspending(
      [tx("2026-12-03", 60_000, "Market"), tx("2026-12-10", 70_000, "Market")],
      "2026-12",
      { budgets: { Market: 100_000 } },
    );
    expect(result).toEqual([
      {
        category: "Market",
        spent: 130_000,
        baseline: 100_000,
        basis: "budget",
        over: 30_000,
        ratio: 1.3,
      },
    ]);
  });

  it("bütçe içinde kalan ya da bütçeye eşit kategori işaretlenmez", () => {
    expect(
      overspending([tx("2026-12-03", 99_999, "Market")], "2026-12", {
        budgets: { Market: 100_000 },
      }),
    ).toEqual([]);
    expect(
      overspending(
        [tx("2026-12-03", 50_000, "Market"), tx("2026-12-04", 50_000, "Market")],
        "2026-12",
        { budgets: { Market: 100_000 } },
      ),
    ).toEqual([]);
  });

  it("bütçe eşleşmesi Türkçe küçük harfle: İ ↔ i, I ↔ ı", () => {
    const buyuk = overspending([tx("2026-12-05", 150_000, "İÇECEK")], "2026-12", {
      budgets: { içecek: 100_000 },
    });
    expect(buyuk).toHaveLength(1);
    expect(buyuk[0]!.category).toBe("İÇECEK");
    expect(buyuk[0]!.baseline).toBe(100_000);

    const kucuk = overspending([tx("2026-12-05", 150_000, "içecek")], "2026-12", {
      budgets: { İçecek: 100_000 },
    });
    expect(kucuk).toHaveLength(1);
    expect(kucuk[0]!.category).toBe("içecek");
    expect(kucuk[0]!.baseline).toBe(100_000);

    const noktasiz = overspending([tx("2026-12-06", 120_000, "ıspanak")], "2026-12", {
      budgets: { Ispanak: 100_000 },
    });
    expect(noktasiz[0]!.category).toBe("ıspanak");
    expect(noktasiz[0]!.over).toBe(20_000);
  });

  it("aynı kategori farklı yazımlarla toplanır, ad ilk görülen yazımdır", () => {
    const result = overspending(
      [tx("2026-12-03", 60_000, "Market"), tx("2026-12-11", 70_000, "market")],
      "2026-12",
      { budgets: { MARKET: 100_000 } },
    );
    expect(result).toHaveLength(1);
    expect(result[0]!.category).toBe("Market");
    expect(result[0]!.spent).toBe(130_000);
  });

  it("bütçe varsa ortalamaya düşülmez", () => {
    const result = overspending(
      [
        tx("2026-09-10", 500_000, "Market"),
        tx("2026-10-10", 500_000, "Market"),
        tx("2026-11-10", 500_000, "Market"),
        tx("2026-12-10", 150_000, "Market"),
      ],
      "2026-12",
      { budgets: { Market: 100_000 } },
    );
    expect(result).toEqual([
      {
        category: "Market",
        spent: 150_000,
        baseline: 100_000,
        basis: "budget",
        over: 50_000,
        ratio: 1.5,
      },
    ]);
  });

  it("minOver altındaki bütçe aşımı sessiz kalır", () => {
    const budgets = { Market: 100_000 };
    expect(overspending([tx("2026-12-03", 109_999, "Market")], "2026-12", { budgets })).toEqual([]);
    const result = overspending([tx("2026-12-03", 110_000, "Market")], "2026-12", { budgets });
    expect(result).toHaveLength(1);
    expect(result[0]!.over).toBe(10_000);
  });

  it("özel minOver bütçede de geçerli", () => {
    const budgets = { Market: 100_000 };
    expect(
      overspending([tx("2026-12-03", 100_499, "Market")], "2026-12", { budgets, minOver: 500 }),
    ).toEqual([]);
    const result = overspending([tx("2026-12-03", 100_500, "Market")], "2026-12", {
      budgets,
      minOver: 500,
    });
    expect(result[0]!.over).toBe(500);
  });
});

describe("overspending · ortalama", () => {
  const ucluk = [
    tx("2026-09-10", 100_000, "Market"),
    tx("2026-10-10", 100_000, "Market"),
    tx("2026-11-10", 100_000, "Market"),
  ];

  it("üç önceki ayın ortalaması tabandır", () => {
    const result = overspending([...ucluk, tx("2026-12-10", 130_000, "Market")], "2026-12");
    expect(result).toEqual([
      {
        category: "Market",
        spent: 130_000,
        baseline: 100_000,
        basis: "average",
        over: 30_000,
        ratio: 1.3,
      },
    ]);
  });

  it("sıfır harcamalı ay bölene katılmaz", () => {
    const result = overspending(
      [
        tx("2026-09-10", 50_000, "Market"),
        // 2026-10 boş: bölen 3 değil 2 olmalı.
        tx("2026-11-10", 150_000, "Market"),
        tx("2026-12-10", 130_000, "Market"),
      ],
      "2026-12",
    );
    expect(result[0]!.baseline).toBe(100_000);
    expect(result[0]!.over).toBe(30_000);
  });

  it("minMonths kadar ay yoksa ortalama yok", () => {
    const tek = [tx("2026-11-10", 50_000, "Market"), tx("2026-12-10", 200_000, "Market")];
    expect(overspending(tek, "2026-12")).toEqual([]);

    const result = overspending(tek, "2026-12", { minMonths: 1 });
    expect(result[0]!.basis).toBe("average");
    expect(result[0]!.baseline).toBe(50_000);
  });

  it("pencere dışındaki aylar sayılmaz", () => {
    const result = overspending(
      [
        tx("2026-08-10", 900_000, "Market"), // 3 aylık pencerenin dışında
        tx("2026-09-10", 50_000, "Market"),
        tx("2026-12-10", 200_000, "Market"),
      ],
      "2026-12",
    );
    // Pencerede tek harcamalı ay var; minMonths 2 karşılanmaz.
    expect(result).toEqual([]);
  });

  it("tam +%20 hoşgörü sınırı işaretlenmez", () => {
    expect(overspending([...ucluk, tx("2026-12-10", 120_000, "Market")], "2026-12")).toEqual([]);

    const result = overspending([...ucluk, tx("2026-12-10", 120_001, "Market")], "2026-12");
    expect(result).toHaveLength(1);
    expect(result[0]!.over).toBe(20_001);
    expect(result[0]!.ratio).toBe(1.2);
  });

  it("özel hoşgörü ve sıfır hoşgörü", () => {
    expect(
      overspending([...ucluk, tx("2026-12-10", 150_000, "Market")], "2026-12", { tolerance: 0.5 }),
    ).toEqual([]);

    const yarim = overspending([...ucluk, tx("2026-12-10", 150_001, "Market")], "2026-12", {
      tolerance: 0.5,
    });
    expect(yarim[0]!.over).toBe(50_001);

    const sifir = overspending([...ucluk, tx("2026-12-10", 100_001, "Market")], "2026-12", {
      tolerance: 0,
      minOver: 0,
    });
    expect(sifir[0]!.over).toBe(1);
  });

  it("taban tam kuruşa yuvarlanır", () => {
    const result = overspending(
      [
        tx("2026-09-10", 100_001, "Market"),
        tx("2026-10-10", 100_002, "Market"),
        tx("2026-12-10", 130_000, "Market"),
      ],
      "2026-12",
    );
    // 200.003 / 2 = 100.001,5 → 100.002
    expect(result[0]!.baseline).toBe(100_002);
    expect(result[0]!.ratio).toBe(1.3);
  });

  it("oran iki basamağa yuvarlanır", () => {
    const result = overspending([...ucluk, tx("2026-12-10", 133_333, "Market")], "2026-12");
    expect(result[0]!.ratio).toBe(1.33);
  });

  it("minOver ortalamada da uygulanır", () => {
    expect(
      overspending([...ucluk, tx("2026-12-10", 105_000, "Market")], "2026-12", { tolerance: 0 }),
    ).toEqual([]);

    const result = overspending([...ucluk, tx("2026-12-10", 105_000, "Market")], "2026-12", {
      tolerance: 0,
      minOver: 0,
    });
    expect(result[0]!.over).toBe(5_000);
  });

  it("months seçeneği pencereyi daraltır", () => {
    const result = overspending(
      [
        tx("2026-09-10", 900_000, "Market"),
        tx("2026-11-10", 100_000, "Market"),
        tx("2026-12-10", 130_000, "Market"),
      ],
      "2026-12",
      { months: 1, minMonths: 1 },
    );
    expect(result[0]!.baseline).toBe(100_000);
  });
});

describe("overspending · kapsam", () => {
  it("planlı kalem (itemId) aşım sayılmaz", () => {
    expect(
      overspending(
        [tx("2026-12-05", 1_200_000, "Kira", { itemId: "kira", planned: "2026-12-05" })],
        "2026-12",
        { budgets: { Kira: 100_000 } },
      ),
    ).toEqual([]);
  });

  it("taksitli alım aşım sayılmaz", () => {
    expect(
      overspending([tx("2026-12-05", 900_000, "Elektronik", { installments: 6 })], "2026-12", {
        budgets: { Elektronik: 100_000 },
      }),
    ).toEqual([]);
  });

  it("gelir aşım sayılmaz", () => {
    expect(
      overspending([income("2026-12-01", 5_000_000, "Maaş")], "2026-12", {
        budgets: { Maaş: 100_000 },
      }),
    ).toEqual([]);
  });

  it("kategorisiz gider aşım sayılmaz", () => {
    expect(
      overspending(
        [
          tx("2026-12-02", 500_000),
          tx("2026-12-03", 500_000, ""),
          tx("2026-12-04", 500_000, "   "),
        ],
        "2026-12",
        { budgets: { Market: 100_000 } },
      ),
    ).toEqual([]);
  });

  it("ay dışı işlemler hedef aya eklenmez", () => {
    expect(
      overspending(
        [tx("2026-11-20", 130_000, "Market"), tx("2026-12-03", 50_000, "Market")],
        "2026-12",
        { budgets: { Market: 100_000 } },
      ),
    ).toEqual([]);
  });
});

describe("overspending · sıralama ve yıl sınırı", () => {
  it("aşım büyükten küçüğe, eşitse Türkçe alfabeyle sıralanır", () => {
    const result = overspending(
      [
        tx("2026-12-03", 150_000, "Market"),
        tx("2026-12-04", 150_000, "Eğlence"),
        tx("2026-12-05", 110_000, "Ulaşım"),
      ],
      "2026-12",
      { budgets: { Market: 100_000, Eğlence: 100_000, Ulaşım: 80_000 } },
    );
    expect(result.map((r) => r.category)).toEqual(["Eğlence", "Market", "Ulaşım"]);
    expect(result.map((r) => r.over)).toEqual([50_000, 50_000, 30_000]);
  });

  it("eşit aşımda Türkçe sıra: ı, i'den önce", () => {
    const result = overspending(
      [tx("2026-12-03", 150_000, "Ispanak"), tx("2026-12-04", 150_000, "İçecek")],
      "2026-12",
      { budgets: { Ispanak: 100_000, İçecek: 100_000 } },
    );
    expect(result.map((r) => r.category)).toEqual(["Ispanak", "İçecek"]);
  });

  it("Ocak 2027 geriye Ekim–Aralık 2026 bakar", () => {
    const result = overspending(
      [
        tx("2026-09-10", 900_000, "Market"), // pencere dışı
        tx("2026-10-10", 100_000, "Market"),
        tx("2026-11-10", 100_000, "Market"),
        tx("2026-12-10", 100_000, "Market"),
        tx("2027-01-10", 130_000, "Market"),
      ],
      "2027-01",
    );
    expect(result[0]!.baseline).toBe(100_000);
    expect(result[0]!.spent).toBe(130_000);
  });

  it("Aralık 2026 ileriye bakmaz, Ocak 2027'yi saymaz", () => {
    const result = overspending(
      [
        tx("2026-09-10", 100_000, "Market"),
        tx("2026-10-10", 100_000, "Market"),
        tx("2026-11-10", 100_000, "Market"),
        tx("2026-12-10", 130_000, "Market"),
        tx("2027-01-10", 900_000, "Market"),
      ],
      "2026-12",
    );
    expect(result[0]!.baseline).toBe(100_000);
  });
});

describe("overspending · doğrulama", () => {
  it.each(["2026-13", "2026-00", "2026-1", "abc", "", "2026-12-01", "0000-01"])(
    "geçersiz ay RangeError fırlatır: %s",
    (month) => {
      expect(() => overspending([], month)).toThrow(RangeError);
    },
  );
});

describe("overspendDue", () => {
  const cases: Array<[month: string, today: string, expected: boolean]> = [
    ["2026-12", "2026-12-28", false],
    ["2026-12", "2026-12-29", true],
    ["2026-12", "2026-12-30", true],
    ["2026-12", "2026-12-31", true],
    ["2026-12", "2027-01-01", true],
    ["2026-12", "2027-01-07", true],
    ["2026-12", "2027-01-08", false],
    ["2026-12", "2026-12-01", false],
    ["2026-12", "2026-11-30", false],
    ["2026-12", "2027-02-01", false],
    ["2026-11", "2026-11-27", false],
    ["2026-11", "2026-11-28", true],
    ["2026-11", "2026-12-07", true],
    ["2026-11", "2026-12-08", false],
    ["2027-02", "2027-02-25", false],
    ["2027-02", "2027-02-26", true],
    ["2027-02", "2027-03-07", true],
    ["2028-02", "2028-02-26", false],
    ["2028-02", "2028-02-27", true],
  ];

  it.each(cases)("%s ayı %s günü → %s", (month, today, expected) => {
    expect(overspendDue(month, today)).toBe(expected);
  });

  it("geçersiz ay RangeError fırlatır", () => {
    expect(() => overspendDue("2026-13", "2026-12-29")).toThrow(RangeError);
  });
});
