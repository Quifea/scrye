/**
 * Hızlı girişteki ödeme yolu: Nakit / Kart / Kredi. Kullanıcı hesap adı değil, nasıl ödediğini
 * seçer; veri modeli değişmez (işlem yine bir hesaba bağlanır). React bilmez; testleri
 * payMethod.test.ts.
 *
 *   - Nakit → `cash` türü hesap
 *   - Kart  → `bank` türü hesap (banka kartı, parayı hesaptan çeker)
 *   - Kredi → `card` türü hesap (kredi kartı)
 *
 * Kural: bir türde birden çok hesap varsa, o türün hesap listesindeki (hesaplar dosyası,
 * Ayarlar › Hesaplar sırası) İLK hesabı kullanılır. Gizli "son kullanılan" seçimi yoktur;
 * aynı seçim her zaman aynı hesaba yazar. Başka bir hesap gerekiyorsa kayıt sonradan düzenleme
 * penceresinden değiştirilir (orada tam hesap listesi durur).
 */
import type { Account, AccountType, ScryeData } from "@/storage";

export type PayMethod = "cash" | "debit" | "credit";

/** Ekrandaki sıra. */
export const PAY_METHODS: readonly PayMethod[] = ["cash", "debit", "credit"];

const TYPE_OF: Record<PayMethod, AccountType> = { cash: "cash", debit: "bank", credit: "card" };

export function methodType(method: PayMethod): AccountType {
  return TYPE_OF[method];
}

export function methodOfType(type: AccountType): PayMethod {
  return type === "cash" ? "cash" : type === "bank" ? "debit" : "credit";
}

/** Ödeme yolunun yazacağı hesap: o türün listedeki ilk hesabı; yoksa `undefined`. */
export function accountForMethod(
  accounts: readonly Account[],
  method: PayMethod,
): string | undefined {
  return accounts.find((a) => a.type === TYPE_OF[method])?.id;
}

/**
 * Hesabı olan ödeme yolları, ekran sırasıyla. Hızlı giriş yalnız bunları gösterir: hesap türü
 * olmayan yol gizlenir (devre dışı bırakılmaz); tek yol kalırsa seçici hiç çıkmaz.
 */
export function availableMethods(accounts: readonly Account[]): PayMethod[] {
  return PAY_METHODS.filter((m) => accountForMethod(accounts, m) !== undefined);
}

/**
 * Açılıştaki ödeme yolu: son elle yazılmış giderin (planlı kalem ödemesi değil) hesabının türü;
 * o yol artık yoksa ya da geçmiş yoksa Nakit, o da yoksa ilk mümkün yol. Hiç hesap yoksa
 * `undefined` (işlem hesapsız yazılır).
 */
export function defaultMethod(
  data: Pick<ScryeData, "accounts" | "transactions">,
): PayMethod | undefined {
  const available = availableMethods(data.accounts);
  let last: { date: string; accountId: string } | undefined;
  for (const t of data.transactions) {
    if (t.kind !== "expense" || t.itemId || !t.accountId) continue;
    if (!last || t.date > last.date) last = { date: t.date, accountId: t.accountId };
  }
  const lastId = last?.accountId;
  const type = lastId ? data.accounts.find((a) => a.id === lastId)?.type : undefined;
  const fromHistory = type ? methodOfType(type) : undefined;
  if (fromHistory && available.includes(fromHistory)) return fromHistory;
  return available.includes("cash") ? "cash" : available[0];
}

/**
 * Seçili yol hâlâ mümkünse odur; hesap silindiyse ya da hiç seçilmediyse varsayılana döner.
 * Hesaplar değişince seçim geçersiz kalmasın diye çizimde çağrılır.
 */
export function resolveMethod(
  data: Pick<ScryeData, "accounts" | "transactions">,
  wanted: PayMethod | undefined,
): PayMethod | undefined {
  if (wanted && accountForMethod(data.accounts, wanted) !== undefined) return wanted;
  return defaultMethod(data);
}
