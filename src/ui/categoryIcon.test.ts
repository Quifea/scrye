import { describe, expect, it } from "vitest";
import {
  Briefcase,
  Bus,
  Car,
  CircleEllipsis,
  CreditCard,
  House,
  Landmark,
  PawPrint,
  ShoppingCart,
  Tag,
  Utensils,
  Zap,
} from "lucide-react";
import { t } from "@/i18n";
import { categoryIcon } from "./categoryIcon";

describe("categoryIcon", () => {
  it("hazır kategorilerin hepsi (iki dil) bir simge alır; yalnız 'Diğer' nötr", () => {
    for (const lang of ["tr", "en"] as const) {
      const { defaults, other } = t(lang).categories;
      for (const name of defaults) {
        const icon = categoryIcon(name);
        expect(icon === Tag || (icon === CircleEllipsis && name !== other), name).toBe(false);
      }
      expect(categoryIcon(other)).toBe(CircleEllipsis);
    }
  });

  it("kelime başıyla eşleşir, büyük harf fark etmez", () => {
    expect(categoryIcon("Maaş")).toBe(Briefcase);
    expect(categoryIcon("MARKET alışverişi")).toBe(ShoppingCart);
    expect(categoryIcon("Yeme-içme")).toBe(Utensils);
    expect(categoryIcon("Ev")).toBe(House);
    expect(categoryIcon("Su")).toBe(Zap);
    expect(categoryIcon("Otobüs")).toBe(Bus);
    expect(categoryIcon("Oto bakım")).toBe(Car);
    expect(categoryIcon("Kredi kartı")).toBe(CreditCard);
    expect(categoryIcon("Kredi")).toBe(Landmark);
    expect(categoryIcon("Card")).toBe(CreditCard);
  });

  it("yanlış eşleşme yok: 'evcil' ev değil, 'sushi' su değil; tanınmayan ad etiket", () => {
    expect(categoryIcon("Evcil hayvan")).toBe(PawPrint);
    expect(categoryIcon("Sushi")).toBe(Tag);
    expect(categoryIcon("Kategorisiz")).toBe(CircleEllipsis);
    expect(categoryIcon("Zzz")).toBe(Tag);
  });
});
