import { describe, expect, it } from "vitest";
import {
  CardError,
  chargeSchedule,
  debtDueFrom,
  groupStatements,
  nthStatementAfter,
  statementFor,
  validateCharge,
  validateCycle,
  type CardCharge,
  type CardCycle,
} from "./card";
import { splitInstallments } from "./money";

const TL = (lira: number) => lira * 100;

// Kesim 15, son ödeme 25; hafta sonu kaydırması yok.
const ayIci: CardCycle = { statementDay: 15, dueDay: 25, weekend: "none" };
// Kesim 20, son ödeme ertesi ayın 5'i.
const ertesiAy: CardCycle = { statementDay: 20, dueDay: 5, weekend: "none" };

describe("statementFor", () => {
  it("kesim günü dahil o ayın ekstresine girer", () => {
    expect(statementFor(ayIci, "2027-01-15")).toEqual({ closing: "2027-01-15", due: "2027-01-25" });
  });

  it("kesimden sonraki gün ertesi ayın ekstresine girer", () => {
    expect(statementFor(ayIci, "2027-01-16")).toEqual({ closing: "2027-02-15", due: "2027-02-25" });
  });

  it("son ödeme günü kesim gününden küçükse ertesi aydadır, yıl devrilir", () => {
    expect(statementFor(ertesiAy, "2026-12-10")).toEqual({
      closing: "2026-12-20",
      due: "2027-01-05",
    });
    expect(statementFor(ertesiAy, "2026-12-25")).toEqual({
      closing: "2027-01-20",
      due: "2027-02-05",
    });
  });

  it("son ödeme günü kesim gününe eşitse ertesi aydadır", () => {
    const cycle: CardCycle = { statementDay: 10, dueDay: 10, weekend: "none" };
    expect(statementFor(cycle, "2027-03-01")).toEqual({ closing: "2027-03-10", due: "2027-04-10" });
  });

  it("31 kesim günü şubatta ayın son gününe kırpılır (artık yıl dahil)", () => {
    const cycle: CardCycle = { statementDay: 31, dueDay: 10, weekend: "none" };
    expect(statementFor(cycle, "2027-02-10").closing).toBe("2027-02-28");
    expect(statementFor(cycle, "2028-02-10").closing).toBe("2028-02-29");
    expect(statementFor(cycle, "2027-02-28")).toEqual({ closing: "2027-02-28", due: "2027-03-10" });
    expect(statementFor(cycle, "2027-03-01").closing).toBe("2027-03-31");
    expect(statementFor(cycle, "2027-04-30").closing).toBe("2027-04-30");
  });

  it("30 son ödeme günü şubatta son güne kırpılır", () => {
    const cycle: CardCycle = { statementDay: 10, dueDay: 30, weekend: "none" };
    expect(statementFor(cycle, "2027-02-05")).toEqual({ closing: "2027-02-10", due: "2027-02-28" });
    expect(statementFor(cycle, "2028-02-05").due).toBe("2028-02-29");
  });

  it("kırpılmış son ödeme kesimle çakışırsa ertesi aya geçer", () => {
    const cycle: CardCycle = { statementDay: 31, dueDay: 30, weekend: "none" };
    expect(statementFor(cycle, "2027-02-05")).toEqual({ closing: "2027-02-28", due: "2027-03-30" });
    expect(statementFor(cycle, "2027-01-05")).toEqual({ closing: "2027-01-31", due: "2027-02-28" });
  });

  it("hafta sonu: varsayılan sonraki pazartesi", () => {
    // 2027-01-10 pazar.
    const cycle: CardCycle = { statementDay: 20, dueDay: 10 };
    expect(statementFor(cycle, "2026-12-15")).toEqual({
      closing: "2026-12-20",
      due: "2027-01-11",
    });
  });

  it("hafta sonu: before cuma, none olduğu gibi", () => {
    const pazar = { statementDay: 20, dueDay: 10 };
    expect(statementFor({ ...pazar, weekend: "before" }, "2026-12-15").due).toBe("2027-01-08");
    expect(statementFor({ ...pazar, weekend: "none" }, "2026-12-15").due).toBe("2027-01-10");
    // 2027-01-30 cumartesi.
    const cumartesi = { statementDay: 20, dueDay: 30 };
    expect(statementFor({ ...cumartesi, weekend: "after" }, "2027-01-05").due).toBe("2027-02-01");
    expect(statementFor({ ...cumartesi, weekend: "before" }, "2027-01-05").due).toBe("2027-01-29");
  });

  it("son ödeme kaydırması harcamanın ekstresini değiştirmez", () => {
    const cycle: CardCycle = { statementDay: 20, dueDay: 10, weekend: "after" };
    expect(statementFor(cycle, "2026-12-20").closing).toBe("2026-12-20");
    expect(statementFor(cycle, "2026-12-21").closing).toBe("2027-01-20");
  });

  it("geçersiz döngü hata verir", () => {
    expect(() => statementFor({ statementDay: 0, dueDay: 5 }, "2027-01-01")).toThrow(CardError);
  });
});

describe("nthStatementAfter", () => {
  it("n = 0 statementFor ile aynıdır", () => {
    expect(nthStatementAfter(ayIci, "2026-11-20", 0)).toEqual(statementFor(ayIci, "2026-11-20"));
  });

  it("n ekstre ileri gider, yıl devrilir", () => {
    expect(nthStatementAfter(ayIci, "2026-11-20", 2)).toEqual({
      closing: "2027-02-15",
      due: "2027-02-25",
    });
  });

  it("negatif ya da kesirli n hata verir", () => {
    expect(() => nthStatementAfter(ayIci, "2027-01-01", -1)).toThrow(CardError);
    expect(() => nthStatementAfter(ayIci, "2027-01-01", 1.5)).toThrow(CardError);
  });
});

describe("chargeSchedule", () => {
  it("tek çekim varsayılandır", () => {
    const charge: CardCharge = { id: "a", name: "Market", date: "2027-01-10", amount: TL(500) };
    expect(chargeSchedule(ayIci, charge)).toEqual([
      {
        chargeId: "a",
        name: "Market",
        index: 1,
        count: 1,
        amount: TL(500),
        sourceDate: "2027-01-10",
        statement: { closing: "2027-01-15", due: "2027-01-25" },
      },
    ]);
  });

  it("12 taksit: kalan son taksitte, her taksit bir sonraki ekstrede", () => {
    const charge: CardCharge = {
      id: "tv",
      name: "Televizyon",
      date: "2027-01-10",
      amount: 100001,
      installments: 12,
    };
    const lines = chargeSchedule(ayIci, charge);
    expect(lines.map((l) => l.amount)).toEqual(splitInstallments(100001, 12));
    expect(lines[0]?.amount).toBe(8333);
    expect(lines[11]?.amount).toBe(8338);
    expect(lines.map((l) => l.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(lines[0]?.statement.closing).toBe("2027-01-15");
    expect(lines[11]?.statement.closing).toBe("2027-12-15");
    expect(lines.reduce((sum, l) => sum + l.amount, 0)).toBe(100001);
  });

  it("iade negatif borçtur", () => {
    const refund: CardCharge = {
      id: "r",
      name: "İade",
      date: "2027-01-10",
      amount: TL(300),
      kind: "income",
      installments: 2,
    };
    expect(chargeSchedule(ayIci, refund).map((l) => l.amount)).toEqual([-TL(150), -TL(150)]);
  });

  it("sıfır tutar -0 üretmez", () => {
    const zero: CardCharge = {
      id: "z",
      name: "Sıfır",
      date: "2027-01-10",
      amount: 0,
      kind: "income",
    };
    expect(Object.is(chargeSchedule(ayIci, zero)[0]?.amount, 0)).toBe(true);
  });

  it("geçersiz işlem hata verir", () => {
    expect(() =>
      chargeSchedule(ayIci, {
        id: "x",
        name: "X",
        date: "2027-01-10",
        amount: 1,
        installments: 49,
      }),
    ).toThrow(CardError);
  });
});

describe("groupStatements ve debtDueFrom", () => {
  const charges: CardCharge[] = [
    { id: "tel", name: "Telefon", date: "2027-01-20", amount: TL(3000), installments: 3 },
    { id: "kahve", name: "Kahve", date: "2027-01-05", amount: TL(100) },
    { id: "iade", name: "İade", date: "2027-02-01", amount: TL(50), kind: "income" },
  ];

  it("ekstrelere toplar ve son ödemeye göre sıralar", () => {
    const groups = groupStatements(ayIci, charges);
    expect(groups.map((g) => [g.statement.due, g.total])).toEqual([
      ["2027-01-25", TL(100)],
      ["2027-02-25", TL(1000) - TL(50)],
      ["2027-03-25", TL(1000)],
      ["2027-04-25", TL(1000)],
    ]);
    expect(groups[1]?.lines.map((l) => l.chargeId)).toEqual(["tel", "iade"]);
  });

  it("boş listede boş döner", () => {
    expect(groupStatements(ayIci, [])).toEqual([]);
  });

  it("son ödemesi from ve sonrası olan borcu toplar", () => {
    expect(debtDueFrom(ayIci, charges, "2027-01-25")).toBe(TL(100) + TL(3000) - TL(50));
    expect(debtDueFrom(ayIci, charges, "2027-01-26")).toBe(TL(3000) - TL(50));
    expect(debtDueFrom(ayIci, charges, "2027-04-26")).toBe(0);
  });

  it("geçersiz tarih hata verir", () => {
    expect(() => debtDueFrom(ayIci, charges, "2027-02-30")).toThrow(CardError);
  });
});

describe("doğrulama", () => {
  it("geçerli döngü boş liste döner", () => {
    expect(validateCycle({ statementDay: 1, dueDay: 31, weekend: "before" })).toEqual([]);
  });

  it("gün 1-31 arası tam sayı olmalı", () => {
    expect(validateCycle({ statementDay: 0, dueDay: 32 })).toHaveLength(2);
    expect(validateCycle({ statementDay: 1.5, dueDay: 5 })).toHaveLength(1);
    expect(validateCycle({ statementDay: Number.NaN, dueDay: 5 })).toHaveLength(1);
  });

  it("hafta sonu davranışı bilinmeli", () => {
    expect(
      validateCycle({ statementDay: 1, dueDay: 5, weekend: "x" as unknown as "none" }),
    ).toHaveLength(1);
  });

  it("taksit 1-48 arası tam sayı olmalı", () => {
    const charge: CardCharge = { id: "a", name: "A", date: "2027-01-10", amount: TL(1) };
    expect(validateCharge(charge)).toEqual([]);
    expect(validateCharge({ ...charge, installments: 48 })).toEqual([]);
    expect(validateCharge({ ...charge, installments: 0 })).toHaveLength(1);
    expect(validateCharge({ ...charge, installments: 49 })).toHaveLength(1);
    expect(validateCharge({ ...charge, installments: 2.5 })).toHaveLength(1);
  });

  it("tarih, tutar ve tür denetlenir", () => {
    const charge: CardCharge = { id: "a", name: "", date: "2027-13-01", amount: -1 };
    const errors = validateCharge({ ...charge, kind: "x" as unknown as "income" });
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain("a:");
    expect(validateCharge({ ...charge, date: "2027-01-01", amount: 1.5 })).toHaveLength(1);
  });
});
