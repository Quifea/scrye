/**
 * Takvim > gün paneli: bir günün kayıtlı hareketleri, planlı kalemleri, neti ve tahmini gün sonu
 * bakiyesi. React bilmez; testleri day.test.ts.
 *
 * Sayılar başka ekranlarla aynı kaynaktan gelir:
 *   - Hareketler `ledger.ts` `monthMovements` (Defter > Hareketler) ile aynı liste ve sıradadır.
 *   - Bugün ve sonrasında bekleyen kalemler, ekstreler ve değişken harcama payı tahminin
 *     (`buildForecast`) o günkü kaydından alınır; takvim hücresindeki bakiye de odur.
 *   - Ödenmiş, kartla ödenen ve geçmişte işaretlenmemiş tekrarlar kuraldan açılır; ödenmiş sayma
 *     kuralı Defter'inkiyle aynıdır (`itemId + planned` eşleşen işlem).
 *
 * Günün neti nakit etkisidir (tahminle aynı kabul): döngülü kart hesabındaki işlem ve kart kalemi
 * o gün bakiyeden çıkmaz, ekstresinin son ödeme gününde çıkar; listede görünür, nete girmez.
 * Ödenmiş tekrar da nete girmez (ödeme işlemi kendi gününde hareket olarak sayılır). Geçmiş
 * günde işaretlenmemiş tekrar gerçekleşmemiştir, nete girmez; tahmin gecikmiş gideri bugüne
 * yazdığı için bugünün panelinde "gecikmiş" olarak görünür ve sayılır.
 */
import { expand, type Forecast, type ForecastEvent, type IsoDate, type Kurus } from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { t as dictOf } from "@/i18n";
import { monthMovements } from "./ledger";
import { cardCycleOf, quickPayable } from "./model";

export type DayTense = "past" | "today" | "future";

export interface DayMovement {
  tx: Transaction;
  name: string;
  /** İşaretli: gelir +, gider −; taksitli alımda toplam tutar. */
  amount: Kurus;
  /** Döngülü kart hesabında: bakiyeden ekstreyle çıkar, günün netine girmez. */
  onCard: boolean;
}

/**
 * paid: ödendi/geldi işaretli. pending: bekliyor (bugün ya da sonrası). overdue: günü geçti,
 * işaretlenmedi. card: karta bağlı kalem, ekstreyle ödenir.
 */
export type PlannedState = "paid" | "pending" | "overdue" | "card";

export interface DayPlanned {
  key: string;
  name: string;
  /** İşaretli: gelir +, gider −. */
  amount: Kurus;
  state: PlannedState;
  /** Günün netine girer mi. */
  counted: boolean;
  /** Tekrarın nominal tarihi (ekstrede kesim günü). */
  nominal: IsoDate;
  /** Tahmindeki olay (bekleyen, gecikmiş, ekstre); "ödendi" akışı buna bağlanabilir. */
  event?: ForecastEvent;
  /** paid: ödeme işleminin tarihi. */
  paidOn?: IsoDate;
  /** card: kart hesabının adı. */
  cardName?: string;
  /** Kart ekstresi: kesim günü ve satır sayısı. */
  statement?: { closing: IsoDate; lines: number };
}

export interface DayDetail {
  date: IsoDate;
  tense: DayTense;
  movements: DayMovement[];
  planned: DayPlanned[];
  /** Tahminin değişken harcama payı (≤ 0); tahmin dışındaki günlerde 0. */
  variable: Kurus;
  /** Günün nakit neti: kart dışı hareketler + sayılan planlı kalemler + değişken pay. */
  net: Kurus;
  /** Tahmini gün sonu bakiyesi; gün tahmin penceresinde değilse null. */
  closing: Kurus | null;
}

/** İşlemin ekrandaki adı: kalemin adı, yoksa not ya da kategori. Takvim hücresiyle ortak. */
export function txLabel(t: Transaction, data: ScryeData): string {
  const c = dictOf().common;
  if (t.itemId) return data.items.find((i) => i.id === t.itemId)?.name ?? t.category ?? c.payment;
  return t.note || t.category || (t.kind === "income" ? c.income : c.spending);
}

function signed(kind: "income" | "expense", amount: Kurus): Kurus {
  return kind === "income" ? amount : -amount;
}

export function dayDetail(
  data: ScryeData,
  forecast: Forecast,
  date: IsoDate,
  today: IsoDate,
): DayDetail {
  const tense: DayTense = date < today ? "past" : date === today ? "today" : "future";
  const cards = new Map(data.accounts.filter((a) => cardCycleOf(a)).map((a) => [a.id, a.name]));
  const day = date >= today ? forecast.days.find((d) => d.date === date) : undefined;

  const movements: DayMovement[] = (
    monthMovements(data, date.slice(0, 7)).days.find((d) => d.date === date)?.txs ?? []
  ).map((tx) => ({
    tx,
    name: txLabel(tx, data),
    amount: signed(tx.kind, tx.amount),
    onCard: tx.accountId !== undefined && cards.has(tx.accountId),
  }));

  const payments = new Map<string, Transaction>();
  for (const t of data.transactions) {
    if (t.itemId && t.planned) payments.set(`${t.itemId}|${t.planned}`, t);
  }

  const planned: DayPlanned[] = [];
  // Tahmin penceresindeki gün: bekleyen kalemler, bugüne yazılan gecikmişler ve ekstreler.
  // İleri tarihli kayıtlı işlemler ("islem:") hareket olarak zaten listede.
  for (const e of day?.events ?? []) {
    if (e.itemId.startsWith("islem:")) continue;
    planned.push({
      key: `${e.itemId}|${e.nominal}`,
      name: e.name,
      amount: e.amount,
      state: e.overdue ? "overdue" : "pending",
      counted: true,
      nominal: e.nominal,
      event: e,
      statement: e.card ? { closing: e.card.closing, lines: e.card.lines.length } : undefined,
    });
  }

  for (const item of data.items) {
    let occurrences;
    try {
      occurrences = expand(item.rule, date, date);
    } catch {
      continue; // bozuk kural: tahmin de onu atlar
    }
    for (const o of occurrences) {
      const key = `${item.id}|${o.nominal}`;
      const amount = signed(item.kind, o.amount ?? item.amount);
      const base = { key, name: item.name, amount, nominal: o.nominal };
      const payment = payments.get(key);
      const cardName = item.accountId !== undefined ? cards.get(item.accountId) : undefined;
      if (payment) {
        planned.push({ ...base, state: "paid", counted: false, paidOn: payment.date });
      } else if (cardName !== undefined) {
        planned.push({ ...base, state: "card", counted: false, cardName });
      } else if (date < today) {
        // Tahmin gecikmişi bugüne yazar; olay "ödendi" akışı için kendi gününde de bağlanır.
        const event = forecast.overdue.find((e) => e.itemId === item.id && e.nominal === o.nominal);
        planned.push({ ...base, state: "overdue", counted: false, event });
      } else if (!day) {
        // Tahmin penceresinin ötesi: kuraldan.
        planned.push({ ...base, state: "pending", counted: true });
      }
      // Penceredeki bekleyen tekrar yukarıda tahminden geldi.
    }
  }

  const variable = day?.variable ?? 0;
  let net = variable;
  for (const m of movements) if (!m.onCard) net += m.amount;
  for (const p of planned) if (p.counted) net += p.amount;

  return { date, tense, movements, planned, variable, net, closing: day?.closing ?? null };
}

/**
 * Gün panelindeki satırın "Ödendi/Geldi" eylemi. pay: günü gelmiş tekrar, tek tıkla işaretlenir
 * (Önümüzdeki günler kutucuğuyla aynı akış). early: günü gelmemiş tekrar; tek tıkla yazılmaz,
 * erken ödeme penceresi açılır. null: ödenmiş, kartla ödenen, ekstre ya da tahmin penceresi
 * dışında (bağlı olay yok).
 */
export function plannedAction(p: DayPlanned, today: IsoDate): "pay" | "early" | null {
  const e = p.event;
  if (!e || e.card || e.itemId.startsWith("islem:")) return null;
  if (p.state !== "pending" && p.state !== "overdue") return null;
  return quickPayable(e, today) ? "pay" : "early";
}
