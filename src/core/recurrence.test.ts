import { describe, expect, it } from "vitest";
import { addDays, endOfMonth } from "./date";
import {
  RecurrenceError,
  expand,
  nextOccurrences,
  nominalDates,
  shiftForWeekend,
  validateRule,
  type RecurrenceRule,
} from "./recurrence";

// Takvim referansı: 2026-11-01 pazar, 2026-08-01 cumartesi, 2026-12-11 cuma, 2028-02-29 salı.
const dates = (rule: RecurrenceRule, from: string, to: string) =>
  expand(rule, from, to).map((o) => o.date);

describe("ayın belirli günleri", () => {
  it("1, 5 ve 6", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-01", monthDays: [1, 5, 6] };
    expect(dates(rule, "2026-12-01", "2027-01-31")).toEqual([
      "2026-12-01",
      "2026-12-05",
      "2026-12-06",
      "2027-01-01",
      "2027-01-05",
      "2027-01-06",
    ]);
  });

  it("gün sırası verilen sıraya bağlı değil", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-01", monthDays: [6, 1, 5] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([
      "2026-12-01",
      "2026-12-05",
      "2026-12-06",
    ]);
  });

  it("başlangıçtan önceki günler üretilmez", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-05", monthDays: [1, 5, 6] };
    expect(dates(rule, "2026-11-01", "2026-12-31")).toEqual(["2026-12-05", "2026-12-06"]);
  });

  it("varsayılan gün başlangıcın günü", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-10-17" };
    expect(dates(rule, "2026-10-01", "2027-01-31")).toEqual([
      "2026-10-17",
      "2026-11-17",
      "2026-12-17",
      "2027-01-17",
    ]);
  });

  it("ayın son günü", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-01", monthDays: ["last"] };
    expect(dates(rule, "2026-01-01", "2026-04-30")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
    expect(dates(rule, "2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });
});

describe("31'i olmayan ay", () => {
  it("son güne kaydırır (varsayılan)", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-31" };
    expect(dates(rule, "2026-01-01", "2026-06-30")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
      "2026-06-30",
    ]);
  });

  it("artık yılda 29 şubat", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2028-01-31" };
    expect(dates(rule, "2028-02-01", "2028-03-31")).toEqual(["2028-02-29", "2028-03-31"]);
  });

  it("skip: o ay atlanır", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-31", missingDay: "skip" };
    expect(dates(rule, "2026-01-01", "2026-06-30")).toEqual([
      "2026-01-31",
      "2026-03-31",
      "2026-05-31",
    ]);
  });

  it("aynı güne düşen iki gün tek tekrar olur", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-01", monthDays: [30, "last"] };
    expect(dates(rule, "2026-01-01", "2026-04-30")).toEqual([
      "2026-01-30",
      "2026-01-31",
      "2026-02-28",
      "2026-03-30",
      "2026-03-31",
      "2026-04-30",
    ]);
  });

  it("29 şubat artık yıl dışında 28'e iner (clamp), skip'te atlanır", () => {
    const clamp: RecurrenceRule = { freq: "monthly", start: "2026-01-29" };
    expect(dates(clamp, "2026-02-01", "2026-02-28")).toEqual(["2026-02-28"]);
    const skip: RecurrenceRule = { ...clamp, missingDay: "skip" };
    expect(dates(skip, "2026-02-01", "2026-02-28")).toEqual([]);
    expect(dates(skip, "2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });

  it("clamp ile her tekrar ya 31 ya ayın son günü (3 yıl)", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-31" };
    const result = dates(rule, "2026-01-01", "2028-12-31");
    expect(result).toHaveLength(36);
    for (const date of result) expect(date).toBe(endOfMonth(date));
  });
});

describe("haftanın belirli günleri", () => {
  it("pazartesi ve perşembe", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-12-11", weekdays: [1, 4] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([
      "2026-12-14",
      "2026-12-17",
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
      "2026-12-31",
    ]);
  });

  it("varsayılan gün başlangıcın hafta günü", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-12-11" };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([
      "2026-12-11",
      "2026-12-18",
      "2026-12-25",
    ]);
  });

  it("iki haftada bir, yıl geçişi", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-12-14", interval: 2 };
    expect(dates(rule, "2026-12-01", "2027-01-31")).toEqual([
      "2026-12-14",
      "2026-12-28",
      "2027-01-11",
      "2027-01-25",
    ]);
  });

  it("iki haftada bir, başlangıç haftasında başlangıçtan önceki gün atlanır", () => {
    // Başlangıç çarşamba; pazartesi ilk hafta atlanır, aralık başlangıç haftasından sayılır.
    const rule: RecurrenceRule = {
      freq: "weekly",
      start: "2026-12-16",
      interval: 2,
      weekdays: [1, 5],
    };
    expect(dates(rule, "2026-12-01", "2027-01-10")).toEqual([
      "2026-12-18",
      "2026-12-28",
      "2027-01-01",
    ]);
  });
});

describe("her N ayda, yıllık", () => {
  it("üç ayda bir", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-15", interval: 3 };
    expect(dates(rule, "2026-01-01", "2027-01-31")).toEqual([
      "2026-01-15",
      "2026-04-15",
      "2026-07-15",
      "2026-10-15",
      "2027-01-15",
    ]);
  });

  it("yıllık", () => {
    const rule: RecurrenceRule = { freq: "yearly", start: "2026-03-10" };
    expect(dates(rule, "2026-01-01", "2028-12-31")).toEqual([
      "2026-03-10",
      "2027-03-10",
      "2028-03-10",
    ]);
  });

  it("29 şubatta başlayan yıllık kural", () => {
    const clamp: RecurrenceRule = { freq: "yearly", start: "2028-02-29" };
    expect(dates(clamp, "2028-01-01", "2032-12-31")).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
    const skip: RecurrenceRule = { ...clamp, missingDay: "skip" };
    expect(dates(skip, "2028-01-01", "2032-12-31")).toEqual(["2028-02-29", "2032-02-29"]);
  });

  it("iki yılda bir", () => {
    const rule: RecurrenceRule = { freq: "yearly", start: "2026-06-01", interval: 2 };
    expect(dates(rule, "2026-01-01", "2031-12-31")).toEqual([
      "2026-06-01",
      "2028-06-01",
      "2030-06-01",
    ]);
  });

  it("tek seferlik", () => {
    const rule: RecurrenceRule = { freq: "once", start: "2026-12-20" };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual(["2026-12-20"]);
    expect(dates(rule, "2027-01-01", "2027-12-31")).toEqual([]);
  });
});

describe("başlangıç, bitiş, sayı", () => {
  it("bitiş tarihi dahildir", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-05", end: "2026-04-05" };
    expect(dates(rule, "2026-01-01", "2026-12-31")).toEqual([
      "2026-01-05",
      "2026-02-05",
      "2026-03-05",
      "2026-04-05",
    ]);
  });

  it("bitişi geçmiş kural gelecekte bir şey üretmez", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2025-01-05", end: "2025-12-31" };
    expect(dates(rule, "2026-12-11", "2027-12-31")).toEqual([]);
  });

  it("tekrar sayısı (12 taksit)", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-15", count: 12 };
    const result = dates(rule, "2026-01-01", "2030-12-31");
    expect(result).toHaveLength(12);
    expect(result[0]).toBe("2026-12-15");
    expect(result[11]).toBe("2027-11-15");
  });

  it("sayı, pencere dışındaki eski tekrarları da sayar", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-15", count: 12 };
    expect(dates(rule, "2026-12-01", "2027-12-31")).toEqual(["2026-12-15"]);
  });

  it("çok günlü kuralda sayı tek tek günleri sayar", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-01",
      monthDays: [1, 15],
      count: 3,
    };
    expect(dates(rule, "2026-12-01", "2027-12-31")).toEqual([
      "2026-12-01",
      "2026-12-15",
      "2027-01-01",
    ]);
  });

  it("atlanan tekrar da sayıya girer (RRULE COUNT gibi)", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-15",
      count: 3,
      exceptions: [{ date: "2027-01-15", skip: true }],
    };
    expect(dates(rule, "2026-01-01", "2027-12-31")).toEqual(["2026-12-15", "2027-02-15"]);
  });

  it("pencere ters ise boş", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-01" };
    expect(dates(rule, "2026-12-31", "2026-01-01")).toEqual([]);
  });
});

describe("hafta sonu kaydırması", () => {
  it("shiftForWeekend", () => {
    expect(shiftForWeekend("2026-11-01", "before")).toBe("2026-10-30"); // pazar → cuma
    expect(shiftForWeekend("2026-11-01", "after")).toBe("2026-11-02"); // pazar → pazartesi
    expect(shiftForWeekend("2026-08-01", "before")).toBe("2026-07-31"); // cumartesi → cuma
    expect(shiftForWeekend("2026-08-01", "after")).toBe("2026-08-03"); // cumartesi → pazartesi
    expect(shiftForWeekend("2026-11-01", "none")).toBe("2026-11-01");
    expect(shiftForWeekend("2026-12-11", "after")).toBe("2026-12-11"); // cuma, kaymaz
  });

  it("pazara denk gelen 1'i önceki cumaya, önceki aya kayar", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-10-01",
      monthDays: [1],
      weekend: "before",
    };
    const october = expand(rule, "2026-10-01", "2026-10-31");
    expect(october.map((o) => [o.nominal, o.date, o.moved])).toEqual([
      ["2026-10-01", "2026-10-01", false],
      ["2026-11-01", "2026-10-30", true],
    ]);
    expect(dates(rule, "2026-11-01", "2026-11-30")).toEqual([]);
  });

  it("pazara denk gelen 1'i sonraki pazartesiye kayar", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-10-01",
      monthDays: [1],
      weekend: "after",
    };
    expect(dates(rule, "2026-11-01", "2026-11-30")).toEqual(["2026-11-02"]);
  });

  it("önceki aydan kayan tekrar pencereye girer, sonraki aya kayan çıkar", () => {
    // 2027-01-31 pazar → 2027-02-01 pazartesi; 2027-02-28 pazar → 2027-03-01 pazartesi.
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-31",
      monthDays: ["last"],
      weekend: "after",
    };
    expect(dates(rule, "2027-02-01", "2027-02-28")).toEqual(["2027-02-01"]);
    expect(dates(rule, "2027-03-01", "2027-03-31")).toEqual(["2027-03-01", "2027-03-31"]);
  });

  it("yıl geçişinde kaydırma", () => {
    // 2028-01-01 cumartesi → 2027-12-31 cuma.
    const rule: RecurrenceRule = { freq: "yearly", start: "2027-01-01", weekend: "before" };
    expect(dates(rule, "2027-12-01", "2027-12-31")).toEqual(["2027-12-31"]);
  });
});

describe("tek seferlik istisnalar", () => {
  const base: RecurrenceRule = { freq: "monthly", start: "2026-12-05" };

  it("atlama", () => {
    const rule = { ...base, exceptions: [{ date: "2027-01-05", skip: true }] };
    expect(dates(rule, "2026-12-01", "2027-02-28")).toEqual(["2026-12-05", "2027-02-05"]);
  });

  it("tutar değiştirme", () => {
    const rule = { ...base, exceptions: [{ date: "2027-01-05", amount: 99900 }] };
    const result = expand(rule, "2026-12-01", "2027-02-28");
    expect(result.map((o) => o.amount)).toEqual([undefined, 99900, undefined]);
  });

  it("tarih değiştirme, kimlik nominal kalır", () => {
    const rule = { ...base, exceptions: [{ date: "2027-01-05", moveTo: "2027-01-09" }] };
    const result = expand(rule, "2027-01-01", "2027-01-31");
    expect(result).toEqual([{ index: 1, nominal: "2027-01-05", date: "2027-01-09", moved: true }]);
  });

  it("taşıma hafta sonu kuralını ezer", () => {
    // 2026-12-05 cumartesi → 12-07; elle cumartesiye (12-12) taşınan ödeme kaymaz.
    const rule: RecurrenceRule = {
      ...base,
      weekend: "after",
      exceptions: [{ date: "2027-01-05", moveTo: "2026-12-12" }],
    };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual(["2026-12-07", "2026-12-12"]);
  });

  it("uzak bir nominalden öne çekilen tekrar pencerede görünür", () => {
    const rule = { ...base, exceptions: [{ date: "2027-06-05", moveTo: "2026-12-20" }] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual(["2026-12-05", "2026-12-20"]);
    expect(dates(rule, "2027-06-01", "2027-06-30")).toEqual([]);
  });

  it("pencereden dışarı taşınan tekrar görünmez", () => {
    const rule = { ...base, exceptions: [{ date: "2026-12-05", moveTo: "2027-03-01" }] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([]);
  });
});

describe("pencere tutarlılığı", () => {
  const rules: RecurrenceRule[] = [
    { freq: "monthly", start: "2026-01-31", monthDays: [1, 15, "last"], weekend: "before" },
    { freq: "weekly", start: "2026-02-03", weekdays: [1, 3, 6, 7], weekend: "after", interval: 3 },
    { freq: "yearly", start: "2024-02-29", weekend: "after" },
    {
      freq: "monthly",
      start: "2026-03-31",
      interval: 2,
      missingDay: "skip",
      count: 9,
      weekend: "before",
    },
  ];

  it.each(rules.map((rule, i) => [i, rule] as const))(
    "kural %i: parçalı pencere = tek pencere",
    (_, rule) => {
      const whole = expand(rule, "2026-01-01", "2028-12-31");
      let pieces: ReturnType<typeof expand> = [];
      let from = "2026-01-01";
      for (const step of [1, 6, 13, 30, 31, 45, 2, 90, 200]) {
        const to = addDays(from, step);
        pieces = pieces.concat(expand(rule, from, to));
        from = addDays(to, 1);
      }
      pieces = pieces.concat(expand(rule, from, "2028-12-31"));
      expect(pieces).toEqual(whole);
    },
  );

  it("nominal sıra artandır ve tekrarsızdır", () => {
    for (const rule of rules) {
      let previous = "";
      let n = 0;
      for (const date of nominalDates(rule)) {
        expect(date > previous).toBe(true);
        previous = date;
        if (++n > 200) break;
      }
    }
  });
});

describe("nextOccurrences", () => {
  it("sonraki 5 tarih", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-01-01", weekdays: [1, 4] };
    expect(nextOccurrences(rule, "2026-12-11", 5).map((o) => o.date)).toEqual([
      "2026-12-14",
      "2026-12-17",
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
    ]);
  });

  it("biten kural daha az döndürür", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-01", count: 2 };
    expect(nextOccurrences(rule, "2026-12-01", 5).map((o) => o.date)).toEqual([
      "2026-12-01",
      "2027-01-01",
    ]);
  });

  it("öne çekilen tekrar sıraya girer", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-05",
      exceptions: [{ date: "2027-12-05", moveTo: "2026-12-06" }],
    };
    expect(nextOccurrences(rule, "2026-12-01", 3).map((o) => o.date)).toEqual([
      "2026-12-05",
      "2026-12-06",
      "2027-01-05",
    ]);
  });

  it("n geçersizse boş", () => {
    expect(nextOccurrences({ freq: "monthly", start: "2026-12-01" }, "2026-12-01", 0)).toEqual([]);
  });
});

describe("doğrulama", () => {
  it("geçerli kural", () => {
    expect(validateRule({ freq: "monthly", start: "2026-12-01", monthDays: [1, "last"] })).toEqual(
      [],
    );
  });

  it.each<[string, RecurrenceRule]>([
    ["tarih", { freq: "monthly", start: "2026-02-30" }],
    ["bitiş", { freq: "monthly", start: "2026-12-01", end: "2026-11-01" }],
    ["aralık", { freq: "monthly", start: "2026-12-01", interval: 0 }],
    ["sayı", { freq: "monthly", start: "2026-12-01", count: 1.5 }],
    ["ay günü", { freq: "monthly", start: "2026-12-01", monthDays: [32] }],
    ["boş ay günü", { freq: "monthly", start: "2026-12-01", monthDays: [] }],
    ["hafta günü", { freq: "weekly", start: "2026-12-01", weekdays: [0 as 1] }],
    ["yanlış tür alanı", { freq: "monthly", start: "2026-12-01", weekdays: [1] }],
    ["tür", { freq: "daily" as "once", start: "2026-12-01" }],
    [
      "çift istisna",
      {
        freq: "monthly",
        start: "2026-12-01",
        exceptions: [
          { date: "2027-01-01", skip: true },
          { date: "2027-01-01", amount: 5 },
        ],
      },
    ],
  ])("hata: %s", (_, rule) => {
    expect(validateRule(rule).length).toBeGreaterThan(0);
    expect(() => expand(rule, "2026-01-01", "2027-12-31")).toThrow(RecurrenceError);
  });
});
