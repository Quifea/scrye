/**
 * Faz 1 motor önizlemesi: örnek veriyle tahmini gösterir. Asıl arayüz Faz 3'te gelecek.
 */
import { useMemo } from "react";
import { forecast, formatMoney, nextIncome, spendable, today, type PlannedItem } from "./core";

const TL = (lira: number) => lira * 100;

const SAMPLE: PlannedItem[] = [
  {
    id: "maas",
    name: "Maaş",
    kind: "income",
    amount: TL(30000),
    rule: { freq: "monthly", start: "2026-01-01", monthDays: [1], weekend: "before" },
  },
  {
    id: "kira",
    name: "Kira",
    kind: "expense",
    amount: TL(15000),
    rule: { freq: "monthly", start: "2026-01-05" },
  },
  {
    id: "kart",
    name: "Kredi kartı",
    kind: "expense",
    amount: TL(8000),
    rule: { freq: "monthly", start: "2026-01-15", weekend: "after" },
  },
  {
    id: "spor",
    name: "Spor salonu",
    kind: "expense",
    amount: TL(450),
    rule: { freq: "weekly", start: "2026-01-01", weekdays: [1, 4] },
  },
  {
    id: "telefon",
    name: "Telefon taksidi",
    kind: "expense",
    amount: TL(2500),
    rule: { freq: "monthly", start: "2026-10-20", count: 6 },
  },
];

const styles = {
  page: {
    fontFamily: "system-ui, sans-serif",
    background: "#14121a",
    color: "#e8e4f0",
    minHeight: "100vh",
    padding: "24px 32px",
    boxSizing: "border-box",
  },
  muted: { color: "#9a93ab" },
  table: { borderCollapse: "collapse", width: "100%", fontVariantNumeric: "tabular-nums" },
  cell: { padding: "4px 10px", borderBottom: "1px solid #2a2633", textAlign: "right" },
} as const;

export default function App() {
  const now = today();
  const result = useMemo(
    () =>
      forecast({
        today: now,
        openingBalance: TL(5000),
        items: SAMPLE,
        horizonDays: 45,
        variableBudget: { monthly: TL(6000), spentThisMonth: TL(2000) },
      }),
    [now],
  );
  const income = nextIncome(result);

  return (
    <main style={styles.page}>
      <h1 style={{ margin: 0 }}>Scrye</h1>
      <p style={styles.muted}>Faz 1 motor önizlemesi · örnek veri · bugün {now}</p>

      <section style={{ display: "flex", gap: 32, margin: "16px 0 24px" }}>
        <div>
          <div style={styles.muted}>İlk eksi gün</div>
          <strong style={{ color: result.firstNegativeDay ? "#ff6b6b" : "#7bd389" }}>
            {result.firstNegativeDay ?? "yok"}
          </strong>
        </div>
        <div>
          <div style={styles.muted}>En düşük bakiye</div>
          <strong>
            {formatMoney(result.lowest.balance)} ({result.lowest.date})
          </strong>
        </div>
        <div>
          <div style={styles.muted}>Bugün harcanabilir</div>
          <strong>{formatMoney(spendable(result))}</strong>
        </div>
        <div>
          <div style={styles.muted}>Sıradaki gelir</div>
          <strong>{income ? `${income.name} · ${income.date}` : "yok"}</strong>
        </div>
      </section>

      <table style={styles.table}>
        <thead>
          <tr style={styles.muted}>
            <th style={{ ...styles.cell, textAlign: "left" }}>Gün</th>
            <th style={{ ...styles.cell, textAlign: "left" }}>Olaylar</th>
            <th style={styles.cell}>Değişken</th>
            <th style={styles.cell}>Kapanış</th>
          </tr>
        </thead>
        <tbody>
          {result.days.map((day) => (
            <tr key={day.date}>
              <td style={{ ...styles.cell, textAlign: "left" }}>{day.date}</td>
              <td style={{ ...styles.cell, textAlign: "left" }}>
                {day.events.map((e) => `${e.name} ${formatMoney(e.amount)}`).join(" · ")}
              </td>
              <td style={{ ...styles.cell, ...styles.muted }}>{formatMoney(day.variable)}</td>
              <td style={{ ...styles.cell, color: day.closing < 0 ? "#ff6b6b" : undefined }}>
                {formatMoney(day.closing)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
