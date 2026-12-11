/**
 * Faz 2 veri önizlemesi: seçilen klasördeki gerçek dosyaları okur, sorunları satırıyla
 * gösterir, dışarıdan yapılan değişikliği canlı yükler ve küçük bir yazma denemesi sunar.
 * Asıl arayüz Faz 3'te gelecek; buradaki stil geçicidir.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  forecast,
  formatMoney,
  nextIncome,
  parseMoney,
  spendable,
  sumMoney,
  today,
  type SettledRef,
} from "./core";
import {
  formatIssue,
  MemoryAdapter,
  ScryeStore,
  type ScryeData,
  type StorageAdapter,
} from "./storage";
import { dataDir, TauriAdapter, type DataDirInfo } from "./storage/tauri-adapter";

const IN_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Tarayıcıda (npm run dev) örnek klasör belleğe yüklenir. */
function sampleAdapter(): StorageAdapter {
  const raw = import.meta.glob("/examples/ornek-veri/**/*.{md,yaml,csv}", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  const files = Object.fromEntries(
    Object.entries(raw).map(([path, text]) => [path.replace("/examples/ornek-veri/", ""), text]),
  );
  return new MemoryAdapter(files);
}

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
  row: { display: "flex", gap: 32, margin: "16px 0", flexWrap: "wrap" },
  button: {
    background: "#2a2633",
    color: "#e8e4f0",
    border: "1px solid #3d3748",
    borderRadius: 6,
    padding: "6px 12px",
    cursor: "pointer",
  },
  input: {
    background: "#1d1a24",
    color: "#e8e4f0",
    border: "1px solid #3d3748",
    borderRadius: 6,
    padding: "6px 8px",
  },
  table: { borderCollapse: "collapse", width: "100%", fontVariantNumeric: "tabular-nums" },
  cell: { padding: "4px 10px", borderBottom: "1px solid #2a2633", textAlign: "right" },
} as const;

interface ReloadInfo {
  at: string;
  external: boolean;
}

type Run = (action: () => Promise<unknown>) => Promise<void>;

export default function App() {
  const store = useMemo(() => new ScryeStore(IN_TAURI ? new TauriAdapter() : sampleAdapter()), []);
  const [dir, setDir] = useState<DataDirInfo | null>(
    IN_TAURI ? null : { path: "örnek veri (tarayıcı, bellekte)", fromEnv: false },
  );
  const [data, setData] = useState<ScryeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState<ReloadInfo | null>(null);

  const stamp = useCallback(
    (external: boolean) => setReload({ at: new Date().toLocaleTimeString("tr-TR"), external }),
    [],
  );

  const load = useCallback(async () => {
    setData(await store.load());
    setError(null);
    stamp(false);
  }, [store, stamp]);

  // Açılışta Rust'tan kayıtlı klasörü al.
  useEffect(() => {
    if (!IN_TAURI) return;
    dataDir
      .get()
      .then(setDir)
      .catch((err) => setError(String(err)));
  }, []);

  // Klasör belli olunca yükle ve izle.
  const path = dir?.path ?? null;
  useEffect(() => {
    if (!path) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      await load();
      const unwatch = await store.watch((next) => {
        setData(next);
        stamp(true);
      });
      if (cancelled) unwatch();
      else stop = unwatch;
    })().catch((err) => setError(String(err)));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [store, path, load, stamp]);

  const pick = async () => {
    try {
      const info = await dataDir.pick();
      if (info) setDir(info);
    } catch (err) {
      setError(String(err));
    }
  };

  const run: Run = async (action) => {
    try {
      await action();
      setError(null);
      stamp(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setData(store.current);
  };

  return (
    <main style={styles.page}>
      <h1 style={{ margin: 0 }}>Scrye</h1>
      <p style={styles.muted}>Faz 2 veri önizlemesi · asıl arayüz Faz 3'te</p>

      <section style={{ ...styles.row, alignItems: "center", gap: 12 }}>
        <span style={styles.muted}>Veri klasörü:</span>
        <code data-testid="data-dir">{dir?.path ?? "seçilmedi"}</code>
        {dir?.fromEnv && <span style={styles.muted}>(SCRYE_DATA_DIR)</span>}
        {IN_TAURI && (
          <button style={styles.button} onClick={pick} data-testid="pick-dir">
            Klasör seç
          </button>
        )}
      </section>

      {error && (
        <p role="alert" data-testid="error" style={{ color: "#ff6b6b" }}>
          {error}
        </p>
      )}

      {data && !data.initialized && (
        <section>
          <p>Bu klasörde Scrye verisi yok.</p>
          <button
            style={styles.button}
            onClick={() => run(() => store.initialize({ lang: "tr" }))}
            data-testid="init"
          >
            Burada başlat
          </button>
        </section>
      )}

      {data?.initialized && <DataView data={data} store={store} run={run} reload={reload} />}
    </main>
  );
}

function DataView({
  data,
  store,
  run,
  reload,
}: {
  data: ScryeData;
  store: ScryeStore;
  run: Run;
  reload: ReloadInfo | null;
}) {
  const now = today();
  const result = useMemo(() => {
    // Geçici hesap: açılış bakiyeleri + bugüne kadarki işlemler. Asıl bakiye mantığı Faz 3-4'te.
    const opening = sumMoney([
      ...data.accounts.map((a) => a.openingBalance ?? 0),
      ...data.transactions
        .filter((t) => t.date <= now)
        .map((t) => (t.kind === "income" ? t.amount : -t.amount)),
    ]);
    const settled: SettledRef[] = data.transactions.flatMap((t) =>
      t.itemId && t.planned ? [{ itemId: t.itemId, nominal: t.planned }] : [],
    );
    return forecast({
      today: now,
      openingBalance: opening,
      items: data.items,
      horizonDays: 45,
      settled,
      lookbackFrom: `${now.slice(0, 7)}-01`,
      variableBudget: data.config.variableBudget
        ? { monthly: data.config.variableBudget }
        : undefined,
    });
  }, [data, now]);
  const income = nextIncome(result);
  const errors = data.issues.filter((i) => i.severity === "error");
  const warnings = data.issues.filter((i) => i.severity === "warning");

  return (
    <>
      <section style={styles.row}>
        <Stat label="Nick" value={data.config.nick ?? "—"} />
        <Stat label="Hesap" value={data.accounts.length} testId="account-count" />
        <Stat label="Kalem" value={data.items.length} testId="item-count" />
        <Stat label="İşlem" value={data.transactions.length} testId="tx-count" />
        <Stat
          label="Hata / uyarı"
          value={`${errors.length} / ${warnings.length}`}
          testId="issue-count"
        />
        <Stat
          label="Son yükleme"
          value={reload ? `${reload.at}${reload.external ? " · dış değişiklik" : ""}` : "—"}
          testId="reload-info"
        />
      </section>

      {data.readOnly && <p style={{ color: "#ffb86b" }}>Klasör salt okunur (daha yeni şema).</p>}

      {data.issues.length > 0 && (
        <section data-testid="issues">
          <h2 style={{ fontSize: 16 }}>Dosya sorunları</h2>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {data.issues.map((issue, i) => (
              <li key={i} style={{ color: issue.severity === "error" ? "#ff6b6b" : "#ffb86b" }}>
                {formatIssue(issue)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <QuickAdd store={store} run={run} />

      <section style={styles.row}>
        <Stat
          label="İlk eksi gün"
          value={result.firstNegativeDay ?? "yok"}
          testId="first-negative"
        />
        <Stat
          label="En düşük"
          value={`${formatMoney(result.lowest.balance)} (${result.lowest.date})`}
        />
        <Stat label="Bugün harcanabilir" value={formatMoney(spendable(result))} />
        <Stat label="Sıradaki gelir" value={income ? `${income.name} · ${income.date}` : "yok"} />
      </section>

      <h2 style={{ fontSize: 16 }}>Kalemler</h2>
      <ul data-testid="items" style={{ marginTop: 0 }}>
        {data.items.map((item) => (
          <li key={item.id}>
            {item.name} · {item.kind === "income" ? "+" : "−"}
            {formatMoney(item.amount)}
          </li>
        ))}
      </ul>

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
    </>
  );
}

function Stat({
  label,
  value,
  testId,
}: {
  label: string;
  value: string | number;
  testId?: string;
}) {
  return (
    <div>
      <div style={styles.muted}>{label}</div>
      <strong data-testid={testId}>{value}</strong>
    </div>
  );
}

/** Yazma denemesi: bugüne bir harcama ekler (islemler/YYYY/YYYY-AA.csv). */
function QuickAdd({ store, run }: { store: ScryeStore; run: Run }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const kurus = parseMoney(amount.replace(",", "."));
      if (kurus <= 0) throw new Error("Tutar sıfırdan büyük olmalı");
      await store.saveTransaction({
        id: `t-${Date.now().toString(36)}`,
        date: today(),
        kind: "expense",
        amount: kurus,
        note: note.trim() || undefined,
      });
      setAmount("");
      setNote("");
    });
  };

  return (
    <form onSubmit={submit} style={{ ...styles.row, gap: 8, alignItems: "center" }}>
      <span style={styles.muted}>Harcama ekle (bugün):</span>
      <input
        style={{ ...styles.input, width: 110 }}
        placeholder="250.00"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        data-testid="add-amount"
        aria-label="Tutar"
      />
      <input
        style={styles.input}
        placeholder="açıklama"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        data-testid="add-note"
        aria-label="Açıklama"
      />
      <button style={styles.button} type="submit" data-testid="add-submit">
        Ekle
      </button>
    </form>
  );
}
