/**
 * Ödeme yolu: Nakit / Kart / Kredi. Hızlı giriş, işlem ve kalem pencereleri ve senaryo aynı
 * üçlüyü gösterir (`PayMethodPicker`); hesap adı hiçbir seçicide yoktur. Kullanıcı hesap adı
 * değil, nasıl ödediğini seçer; veri modeli değişmez (işlem yine bir hesaba bağlanır). React
 * bilmez; testleri payMethod.test.ts.
 *
 *   - Nakit → `cash` türü hesap
 *   - Kart  → `bank` türü hesap (banka kartı, parayı hesaptan çeker)
 *   - Kredi → `card` türü hesap (kredi kartı)
 *
 * Kural: bir türde birden çok hesap varsa, o türün hesap listesindeki (hesaplar dosyası,
 * Ayarlar › Hesaplar sırası) İLK hesabı kullanılır. Gizli "son kullanılan" seçimi yoktur;
 * aynı seçim her zaman aynı hesaba yazar. Düzenlemede kaydın hesabı seçili yolun türündeyse
 * korunur (bkz. `accountOnMethod`).
 */
import type { Account, AccountType, PayMethodName, ScryeData } from "@/storage";

/** Şablonlar `scrye.yaml`'a aynı değerleri yazar (`PAY_METHOD_VALUES`). */
export type PayMethod = PayMethodName;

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

// ---------- pencereler (işlem, kalem) ----------
//
// Pencerelerde de seçici yalnız Nakit / Kart / Kredi gösterir; hesap adı hiçbir seçicide yoktur.
// Fark: pencerede var olan bir kayıt düzenlenir. Kaydın hesabı seçili yolun türündeyse korunur
// (ikinci banka hesabı ilk hesaba yeniden yazılmaz); yalnız yol değişince o türün ilk hesabı
// atanır. Hesapların kendisi Ayarlar › Hesaplar'da, hesaplar arası aktarma kendi ekranında durur.

/** Hesabın ödeme yolu; hesap boşsa ya da silinmişse `undefined`. */
export function methodOfAccount(
  accounts: readonly Account[],
  accountId: string | undefined,
): PayMethod | undefined {
  const account = accountId ? accounts.find((a) => a.id === accountId) : undefined;
  return account ? methodOfType(account.type) : undefined;
}

/**
 * Yol seçilince kayda yazılacak hesap: mevcut hesap zaten o türdeyse kendisi, değilse türün
 * listedeki ilk hesabı (o türde hesap yoksa `undefined`).
 */
export function accountOnMethod(
  accounts: readonly Account[],
  currentId: string | undefined,
  method: PayMethod,
): string | undefined {
  if (methodOfAccount(accounts, currentId) === method) return currentId;
  return accountForMethod(accounts, method);
}

/**
 * Pencerede gösterilecek yollar, ekran sırasıyla. Hızlı girişteki gibi hesabı olmayan yol
 * gizlenir. Hiç hesap yoksa boş: seçici çıkmaz. Tek yol varsa ve kayıt zaten o yoldaysa da boş
 * (seçilecek bir şey yok); kaydın hesabı boşsa ya da silinmişse tek yol da gösterilir, kullanıcı
 * kaydı bilerek o yola bağlayabilsin.
 */
export function pickerMethods(
  accounts: readonly Account[],
  accountId: string | undefined,
): PayMethod[] {
  const available = availableMethods(accounts);
  if (available.length === 1 && methodOfAccount(accounts, accountId) === available[0]) return [];
  return available;
}

/**
 * Pencerede yeni kaydın hesabı. Elle yazılan gider hızlı girişle aynı yolla açılır
 * (`defaultMethod`: son elle yazılan giderin yolu, yoksa Nakit). Gelir ve planlı kalem (kira,
 * fatura, maaş) çoğunlukla bankadan geçer: Kart varsa Kart, yoksa aynı varsayılan. Hiç hesap
 * yoksa `undefined`.
 */
export function initialAccount(
  data: Pick<ScryeData, "accounts" | "transactions">,
  kind: "income" | "expense",
  planned = false,
): string | undefined {
  const bank = accountForMethod(data.accounts, "debit");
  if ((kind === "income" || planned) && bank) return bank;
  const method = defaultMethod(data);
  return method ? accountForMethod(data.accounts, method) : undefined;
}
