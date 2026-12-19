import { describe, expect, it } from "vitest";
import { accountTypeChoices, resolveFeatures } from "./features";

const acc = (type: "cash" | "bank" | "card") => ({ type }) as never;

describe("resolveFeatures", () => {
  it("Disables cards and scenarios by default", () => {
    expect(resolveFeatures({ accounts: [acc("bank")] }, {})).toEqual({
      cards: false,
      scenario: false,
      locked: {},
    });
  });

  it("Locks the cards feature on when a card account exists despite a saved preference", () => {
    const f = resolveFeatures({ accounts: [acc("cash"), acc("card")] }, { cards: false });
    expect(f.cards).toBe(true);
    expect(f.locked).toEqual({ cards: true });
  });

  it("Applies saved preferences", () => {
    const f = resolveFeatures({ accounts: [] }, { cards: true, scenario: true });
    expect(f).toMatchObject({ cards: true, scenario: true, locked: {} });
  });
});

describe("accountTypeChoices", () => {
  it("Hides the credit card type when cards are disabled", () => {
    expect(accountTypeChoices(false)).toEqual(["cash", "bank"]);
  });

  it("Offers all three account types when cards are enabled", () => {
    expect(accountTypeChoices(true)).toEqual(["cash", "bank", "card"]);
  });
});
