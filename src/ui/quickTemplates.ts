/**
 * Hızlı giriş şablonları: geçmiş giderlerden sık tekrarlananları ("Kahve · 90 ₺") öneri olarak
 * çıkarır. Aynı ad, tutar, kategori ve ödeme yolu tek şablondur. Planlı ödemeler (kalem
 * ödemesi) ve taksitli alımlar sayılmaz: tekrar eden bir alışkanlık değil, tek seferlik
 * hareketlerdir. React bilmez; testleri quickTemplates.test.ts.
 */
import type { IsoDate, Kurus } from "@/core";
import { addDays } from "@/core";
import type { Account, Transaction } from "@/storage";
import { methodOfType, type PayMethod } from "./payMethod";

export interface TemplateLike {
  name: string;
  amount: Kurus;
  category?: string;
  method?: PayMethod;
}

export interface TemplateSuggestion extends TemplateLike {
  /** Penceredeki tekrar sayısı. */
  count: number;
  /** Penceredeki en son kullanım tarihi. */
  last: IsoDate;
}

/** Kırpılmış metin; boşsa `undefined` (kategori yokmuş gibi). */
function trimmed(text: string | undefined): string | undefined {
  const value = text?.trim() ?? "";
  return value === "" ? undefined : value;
}

/** Kimlik parçası: kırp, iç boşlukları teke indir, Türkçe küçük harf (İ→i, I→ı). */
function normalized(text: string | undefined): string {
  return (text ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");
}

/** Şablonun kimliği: `ad|tutar|kategori|yol`; kategori ve yol yoksa boş kalır. */
export function templateKey(t: TemplateLike): string {
  return [normalized(t.name), String(t.amount), normalized(t.category), t.method ?? ""].join("|");
}

interface Group extends TemplateSuggestion {
  key: string;
}

export function suggestTemplates(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  today: IsoDate,
  options?: {
    days?: number;
    minCount?: number;
    max?: number;
    exclude?: readonly TemplateLike[];
  },
): TemplateSuggestion[] {
  const days = options?.days ?? 90;
  const minCount = options?.minCount ?? 2;
  const max = options?.max ?? 4;
  const excluded = new Set((options?.exclude ?? []).map(templateKey));

  // Pencere: [today - (days - 1), today], iki uç dahil.
  const start = addDays(today, -(days - 1));
  const groups = new Map<string, Group>();

  for (const t of transactions) {
    if (t.kind !== "expense" || t.itemId) continue;
    if ((t.installments ?? 1) >= 2) continue;
    if (t.date < start || t.date > today) continue;
    const name = trimmed(t.note);
    if (!name) continue;

    const category = trimmed(t.category);
    const account = t.accountId ? accounts.find((a) => a.id === t.accountId) : undefined;
    const method = account ? methodOfType(account.type) : undefined;
    const key = templateKey({ name, amount: t.amount, category, method });
    const group = groups.get(key);

    if (!group) {
      groups.set(key, { key, name, amount: t.amount, category, method, count: 1, last: t.date });
      continue;
    }
    group.count++;
    // Ad ve kategori en son tarihli işlemden; tarih eşitse dizide sonra gelen kazanır.
    if (t.date >= group.last) {
      group.last = t.date;
      group.name = name;
      group.category = category;
      group.method = method;
    }
  }

  return [...groups.values()]
    .filter((g) => g.count >= minCount && !excluded.has(g.key))
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) ||
        a.name.localeCompare(b.name, "tr"),
    )
    .slice(0, max)
    .map((g) => ({
      name: g.name,
      amount: g.amount,
      category: g.category,
      method: g.method,
      count: g.count,
      last: g.last,
    }));
}
