/**
 * Ay özeti (Defter > Ay özeti): ayın gelir ve giderinin kategoriye göre dilimleri, toplamlar ve
 * net; halka grafiğinin geometrisi. React bilmez; testleri monthSummary.test.ts.
 *
 * Sayım Defter'in ay tablosundan (`ledger.ts` `monthLedger`) gelir, böylece özet ile tablo hiç
 * ayrışmaz: işlem harcama tarihinde, taksitli alımda her taksit kendi ayında, kart ekstresi
 * ayrıca sayılmaz, karttaki kalem günü gelince kendiliğinden çekilmiş (gerçekleşen) sayılır,
 * karttaki gelir (iade) nakit gelir değildir, ödenmiş tekrar bir daha sayılmaz.
 *
 * Kararlar:
 *   - Kapanmış ay (bugünün ayından önce): dilimler yalnız gerçekleşenden yapılır ("nereye ne
 *     kadar gitti"). Ödenmemiş planlı tekrarlar özete girmez, `unpaid` ile ayrıca bildirilir
 *     (Defter tablosunda "Ödenmedi" sütunu). Özet toplamı = tablonun "Gerçekleşen" toplamı.
 *   - Açık ay (bugünün ayı): dilim = şu ana kadar gerçekleşen + hâlâ planlanan; her dilim iki
 *     parçasını ayrıca taşır. Özet toplamı = tablonun "Ay toplamı".
 *   - Gelecek ay: hepsi planlanan (Ay toplamı ile aynı).
 *   - Tutarı sıfır olan kategori (ör. yalnız bütçesi olan) dilim olmaz.
 *   - En çok MAX_SLICES dilim. Payı %3'ten küçük kategoriler ve sığmayanlar tek "Diğer" diliminde
 *     toplanır; yalnız tek bir kategori katlanacaksa adıyla kalır (tek üyeli "Diğer" bilgi
 *     saklar). Veride "Diğer"/"Other" adlı kategori varsa katlama dilimi onunla birleşir.
 *   - Kategorisiz kayıtlar `UNCATEGORIZED` adlı sıradan bir kategoridir.
 *   - Yüzdeler tam sayıdır ve en büyük kalan yöntemiyle toplamları tam 100'dür.
 *   - Renk kategoriye bağlıdır, büyüklük sırasına değil (ay ay aynı kategori aynı renk):
 *     kullanıcının Ayarlar'da seçtiği renk önce gelir; seçilmemişse kategori listesindeki
 *     (`categoriesOf`) ilk 8 kategori sırasıyla 8 grafik rengini alır; listede sonra gelen ya
 *     da listede olmayan kategori, o halkada başka dilimin kullanmadığı ilk rengi alır. "Diğer" (katlama dilimi ve veride "Diğer" adlı kategori) hep nötr (-1).
 */
import { sumMoney, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { t as dictOf } from "@/i18n";
import { chosenColors } from "./iconStyle";
import { monthTense, type MonthTense } from "./dashboard";
import { monthLedger, type Cell, type LedgerRow, type MonthLedger } from "./ledger";
import { categoriesOf } from "./model";

/** Halkadaki en çok dilim sayısı ("Diğer" dahil). */
export const MAX_SLICES = 6;
/** Grafik renk sayısı (index.css --chart-1 … --chart-8). */
export const CHART_COLORS = 8;
/** Bu paydan (onbinde, 300 = %3) küçük kategoriler "Diğer"e katlanır. */
export const MIN_SHARE_BP = 300;
/** "Diğer" diliminin anahtarı; gerçek kategori anahtarlarıyla çakışmaz. */
export const OTHER_KEY = "\u0000diger";

export type SummaryBasis = "actual" | "expected";

export interface SummarySlice {
  /** Kararlı anahtar: kategori adının küçük harfi; katlama diliminde OTHER_KEY. */
  key: string;
  /**
   * Kategori adı (kategorisizde `UNCATEGORIZED`). Katlama diliminde veride "Diğer" adlı
   * kategori varsa onun adı, yoksa boş metin (ekranda sözlükteki "Diğer").
   */
  category: string;
  /** Katlama dilimi mi. */
  other: boolean;
  /** Katlama diliminde içine giren kategoriler, büyükten küçüğe. */
  members: string[];
  /** Dilimin gerçekleşen kısmı. */
  actual: Kurus;
  /** Dilimin henüz gerçekleşmemiş planlanan kısmı (kapanmış ayda hep 0). */
  pending: Kurus;
  /** Dilimin değeri: actual + pending. */
  value: Kurus;
  /** Tam sayı yüzde; dilimlerin toplamı 100. */
  percent: number;
  /** Renk (0'dan, --chart-(n+1)); kategoriye bağlı, bkz. `categoryColors`. Katlama dilimi -1. */
  color: number;
}

export interface SummarySide {
  /** Büyükten küçüğe; varsa katlama dilimi en sonda. */
  slices: SummarySlice[];
  /** Dilimlerin toplamı (özete giren tutar). */
  total: Kurus;
  /** Özete girenin gerçekleşen ve planlanan kısmı (total = actual + pending). */
  actual: Kurus;
  pending: Kurus;
}

export interface MonthSummary {
  /** "2026-12" */
  month: string;
  tense: MonthTense;
  /** Kapanmış ayda "actual", açık ve gelecek ayda "expected". */
  basis: SummaryBasis;
  income: SummarySide;
  expense: SummarySide;
  /** income.total − expense.total. */
  net: Kurus;
  /** Kapanmış ayda özete girmeyen ödenmemiş planlı tutarlar (pozitif); diğer kiplerde 0. */
  unpaid: { income: Kurus; expense: Kurus };
  /** Defter tablosunun toplamları, olduğu gibi (tutarlılık için). */
  ledgerTotals: MonthLedger["totals"];
}

const lower = (s: string) => s.toLocaleLowerCase("tr");

/** Veride katlama dilimiyle birleşen kategori adları ("Diğer", "Other"). */
const OTHER_NAMES = new Set([
  lower(dictOf("tr").categories.other),
  lower(dictOf("en").categories.other),
]);

interface Part {
  category: string;
  actual: Kurus;
  pending: Kurus;
  value: Kurus;
}

/**
 * Tam sayı yüzdeler, toplamı 100 (en büyük kalan; eşitlikte önce gelen). Toplam 0 ise hepsi 0.
 * Kayan nokta yok: kalanlar tam sayı karşılaştırılır.
 */
export function percents(values: readonly Kurus[]): number[] {
  const total = sumMoney(values);
  if (total <= 0) return values.map(() => 0);
  const base = values.map((v) => Math.floor((v * 100) / total));
  const rest = values.map((v, i) => ({ i, r: v * 100 - (base[i] ?? 0) * total }));
  let left = 100 - base.reduce((s, b) => s + b, 0);
  rest.sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of rest) {
    if (left <= 0) break;
    base[i] = (base[i] ?? 0) + 1;
    left--;
  }
  return base;
}

/** "Diğer"/"Other" adlı kategori mi (nötr renk). */
export function isOtherCategory(name: string): boolean {
  return OTHER_NAMES.has(lower(name));
}

/**
 * Kategorilere kararlı renk: kullanıcının seçtiği renk (`chosen`, bkz. iconStyle.ts
 * `chosenColors`) önce gelir; sonra `order` (kategori listesi) içindeki ilk 8 kategori sırasıyla
 * 0…7 (seçilmiş bir renge denk gelirse boştaki renge geçer); ötekiler `visible` sırasıyla, görünen
 * başka bir kategorinin kullanmadığı ilk rengi alır (8'den çok görünen kategori varsa renkler
 * yeniden kullanılır). "Diğer" adlı kategori -1. Anahtar: kategori adının küçük harfi.
 */
export function categoryColors(
  order: readonly string[],
  visible: readonly string[],
  chosen: ReadonlyMap<string, number> = new Map(),
): Map<string, number> {
  const fixed = new Map<string, number>();
  order.slice(0, CHART_COLORS).forEach((c, i) => {
    if (!isOtherCategory(c) && !fixed.has(lower(c))) fixed.set(lower(c), i);
  });
  const out = new Map<string, number>();
  const used = new Set<number>();
  for (const c of visible) {
    const key = lower(c);
    const pick = chosen.get(key);
    if (out.has(key) || pick === undefined) continue;
    out.set(key, pick);
    if (pick >= 0) used.add(pick);
  }
  const rest: string[] = [];
  for (const c of visible) {
    const key = lower(c);
    if (out.has(key)) continue;
    if (isOtherCategory(c)) out.set(key, -1);
    else if (fixed.has(key) && !used.has(fixed.get(key)!)) {
      out.set(key, fixed.get(key)!);
      used.add(fixed.get(key)!);
    } else rest.push(key);
  }
  for (const key of rest) {
    if (out.has(key)) continue;
    let color = 0;
    while (color < CHART_COLORS && used.has(color)) color++;
    if (color === CHART_COLORS) {
      // Hepsi dolu: görünen sıraya göre döner.
      color = used.size % CHART_COLORS;
      used.clear();
    }
    used.add(color);
    out.set(key, color);
  }
  return out;
}

function partsOf(rows: readonly LedgerRow[], basis: SummaryBasis): Part[] {
  return rows
    .map((r) => {
      const pending = basis === "actual" ? 0 : r.pending;
      return { category: r.category, actual: r.actual, pending, value: r.actual + pending };
    })
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value || a.category.localeCompare(b.category, "tr"));
}

/**
 * Kategorileri dilimlere çevirir: büyükler adıyla, küçükler ve sığmayanlar "Diğer"de. `order`:
 * renklerin bağlandığı kategori listesi (boşsa renkler dilim sırasıyla dağılır).
 */
export function sliceSide(
  rows: readonly LedgerRow[],
  basis: SummaryBasis,
  order: readonly string[] = [],
  chosen?: ReadonlyMap<string, number>,
): SummarySide {
  const parts = partsOf(rows, basis);
  const total = sumMoney(parts.map((p) => p.value));
  const existing = parts.find((p) => OTHER_NAMES.has(lower(p.category)));
  const named = parts.filter((p) => p !== existing);
  const small = (p: Part) => p.value * 10_000 < MIN_SHARE_BP * total;

  let keep = named.filter((p) => !small(p));
  let fold = named.filter(small);
  // Tek bir küçük kategori için "Diğer" açılmaz; adıyla kalır.
  if (!existing && fold.length === 1) {
    keep = named;
    fold = [];
  }
  const needOther = fold.length > 0 || existing !== undefined;
  if (keep.length + (needOther ? 1 : 0) > MAX_SLICES) {
    const n = MAX_SLICES - 1;
    fold = [...keep.slice(n), ...fold];
    keep = keep.slice(0, n);
  }

  const colors = categoryColors(
    order,
    keep.map((p) => p.category),
    chosen,
  );
  const slices: Omit<SummarySlice, "percent">[] = keep.map((p) => ({
    key: lower(p.category),
    category: p.category,
    other: false,
    members: [],
    actual: p.actual,
    pending: p.pending,
    value: p.value,
    color: colors.get(lower(p.category)) ?? 0,
  }));
  if (fold.length > 0 || existing) {
    const all = existing ? [...fold, existing] : fold;
    const actual = sumMoney(all.map((p) => p.actual));
    const pending = sumMoney(all.map((p) => p.pending));
    slices.push({
      key: OTHER_KEY,
      category: existing?.category ?? "",
      other: true,
      members: fold.map((p) => p.category),
      actual,
      pending,
      value: actual + pending,
      color: -1,
    });
  }
  const pct = percents(slices.map((s) => s.value));
  return {
    slices: slices.map((s, i) => ({ ...s, percent: pct[i] ?? 0 })),
    total,
    actual: sumMoney(parts.map((p) => p.actual)),
    pending: sumMoney(parts.map((p) => p.pending)),
  };
}

/** Defter tablosundan ay özeti. Bkz. dosya başındaki kararlar. */
export function summaryFromLedger(
  ledger: MonthLedger,
  month: string,
  today: IsoDate,
  order: readonly string[] = [],
  chosen?: ReadonlyMap<string, number>,
): MonthSummary {
  const tense = monthTense(month, today);
  const basis: SummaryBasis = tense === "past" ? "actual" : "expected";
  const income = sliceSide(ledger.income, basis, order, chosen);
  const expense = sliceSide(ledger.expense, basis, order, chosen);
  const { totals } = ledger;
  return {
    month,
    tense,
    basis,
    income,
    expense,
    net: income.total - expense.total,
    unpaid:
      basis === "actual"
        ? { income: totals.income.pending, expense: totals.expense.pending }
        : { income: 0, expense: 0 },
    ledgerTotals: totals,
  };
}

/**
 * Ayın özeti; `ym`: "2026-12". Defter'deki `monthLedger` ile aynı sayım; renkler kategori
 * listesine (`categoriesOf`) ve kullanıcının seçtiği renklere (`chosenColors`) bağlı.
 */
export function monthSummary(data: ScryeData, ym: string, today: IsoDate): MonthSummary {
  const ledger = monthLedger(data, ym, today);
  return summaryFromLedger(ledger, ym, today, categoriesOf(data), chosenColors(data));
}

/** Özetin değeri: kapanmış ayda gerçekleşen, diğerlerinde ay toplamı. */
export function basisOf(cell: Cell, basis: SummaryBasis): Kurus {
  return basis === "actual" ? cell.actual : cell.expected;
}

// ---------- halka geometrisi ----------

export interface Arc {
  /** Halkanın kesri, saat 12'den saat yönünde: [start, end), 0..1. */
  start: number;
  end: number;
}

/**
 * Dilim değerlerini ardışık yaylara çevirir (toplamı 1). Her dilimin gerçekleşen ve planlanan
 * kısmı ayrı yaydır (`solid` önce, `faded` sonra), böylece açık ayda planlanan soluk çizilir.
 */
export function donutArcs(
  slices: readonly Pick<SummarySlice, "key" | "actual" | "pending" | "value">[],
): { key: string; whole: Arc; solid: Arc | null; faded: Arc | null }[] {
  const total = sumMoney(slices.map((s) => s.value));
  if (total <= 0) return [];
  let at = 0;
  return slices.map((s, i) => {
    const start = at;
    const mid = start + s.actual / total;
    // Son dilim tam 1'de biter (kayan nokta artığı halkayı açık bırakmasın).
    const end = i === slices.length - 1 ? 1 : start + s.value / total;
    at = end;
    return {
      key: s.key,
      whole: { start, end },
      solid: s.actual > 0 ? { start, end: s.pending > 0 ? mid : end } : null,
      faded: s.pending > 0 ? { start: s.actual > 0 ? mid : start, end } : null,
    };
  });
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function point(fraction: number, radius: number): string {
  const a = fraction * 2 * Math.PI;
  return `${round(Math.sin(a) * radius)} ${round(-Math.cos(a) * radius)}`;
}

/**
 * Merkezi (0,0) olan halka parçasının SVG yolu; `outer` ve `inner` yarıçap. Tam halka (kesir ≥ 1)
 * iki yarım yayla çizilir (tek yayın başı ve sonu aynı noktaya düşerdi).
 */
export function ringPath(arc: Arc, outer: number, inner: number): string {
  const span = arc.end - arc.start;
  if (span <= 0) return "";
  if (span >= 0.9999) {
    const half = arc.start + 0.5;
    return [
      `M ${point(arc.start, outer)}`,
      `A ${outer} ${outer} 0 1 1 ${point(half, outer)}`,
      `A ${outer} ${outer} 0 1 1 ${point(arc.start, outer)}`,
      `M ${point(arc.start, inner)}`,
      `A ${inner} ${inner} 0 1 0 ${point(half, inner)}`,
      `A ${inner} ${inner} 0 1 0 ${point(arc.start, inner)}`,
      "Z",
    ].join(" ");
  }
  const large = span > 0.5 ? 1 : 0;
  return [
    `M ${point(arc.start, outer)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${point(arc.end, outer)}`,
    `L ${point(arc.end, inner)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${point(arc.start, inner)}`,
    "Z",
  ].join(" ");
}
