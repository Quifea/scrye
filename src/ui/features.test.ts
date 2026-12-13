import { describe, expect, it } from "vitest";
import { accountTypeChoices, resolveFeatures } from "./features";

const acc = (type: "cash" | "bank" | "card") => ({ type }) as never;

describe("resolveFeatures", () => {
  it("varsayılan: kart ve senaryo kapalı", () => {
    expect(resolveFeatures({ accounts: [acc("bank")] }, {})).toEqual({
      cards: false,
      scenario: false,
      locked: {},
    });
  });

  it("kart hesabı varsa kart özelliği açık ve kilitli; kayıtlı 'kapalı' bunu ezmez", () => {
    const f = resolveFeatures({ accounts: [acc("cash"), acc("card")] }, { cards: false });
    expect(f.cards).toBe(true);
    expect(f.locked).toEqual({ cards: true });
  });

  it("kayıtlı tercih uygulanır", () => {
    const f = resolveFeatures({ accounts: [] }, { cards: true, scenario: true });
    expect(f).toMatchObject({ cards: true, scenario: true, locked: {} });
  });
});

describe("accountTypeChoices", () => {
  it("kart özelliği kapalıyken kredi kartı türü listelenmez", () => {
    expect(accountTypeChoices(false)).toEqual(["cash", "bank"]);
  });

  it("kart özelliği açıkken üç tür", () => {
    expect(accountTypeChoices(true)).toEqual(["cash", "bank", "card"]);
  });
});
