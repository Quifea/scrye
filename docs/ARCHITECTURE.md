# Scrye architecture

How Scrye is built: the data folder, the layers, and the engineering decisions behind them.
For the file format in full detail see [veri-formati.md](veri-formati.md).

## The data folder

```
Scrye/
  scrye.yaml                    ← schema version, language, nickname, currency, budgets
  hesaplar.yaml                 ← cash, bank, card (statement and due day)   (accounts.yaml)
  kurallar/kira.md              ← every recurring or one-off item is a note  (rules/)
  kurallar/spor.md
  islemler/2026/2026-12.csv     ← actual transactions, one file per month    (transactions/)
  .scrye/yedek/                 ← backups taken before a schema migration
```

An item is an ordinary Markdown note with frontmatter (`../examples/ornek-veri/kurallar/kira.md`,
"rent"):

```markdown
---
ad: Kira
tur: gider
tutar: "15000.00"
hesap: banka
kategori: Ev
tekrar: aylik
baslangic: 2026-01-05
gunler: [5]
istisnalar:
  - tarih: 2027-01-05
    tutar: "16500.00" # yıllık zam
---

Ev sahibi: IBAN notu burada değil, bankada kayıtlı.
```

The same note with English keys: `name`, `kind: expense`, `amount`, `account`, `category`,
`repeat: monthly`, `start`, `days`, `exceptions`. Full field list, weekend and month-end rules,
CSV columns: [veri-formati.md](veri-formati.md) (Turkish, with English key names in
every table).

## Architecture

```mermaid
flowchart TB
  subgraph WebView["WebView (React 19 + TypeScript)"]
    UI["ui/<br/>Almanac, Ledger, Recurring, Dashboard"]
    IO["io/<br/>backup, bank CSV, export"]
    CORE["core/ (pure TS)<br/>money · date · recurrence · card · forecast"]
    STORE["storage/<br/>Store: parsing, validation, conflict check"]
    ADAPTER{{"StorageAdapter<br/>list · read · write · remove · watch"}}
    TA["TauriAdapter"]
    MA["MemoryAdapter<br/>web demo and tests"]
  end
  subgraph Rust["src-tauri (Rust)"]
    CMD["storage.rs commands<br/>safe_relative_path · resolve · write_atomic"]
    WATCH["file watcher<br/>notify, 300 ms debounce"]
    TR["transfer.rs<br/>save backup / import"]
  end
  DIR[("Data folder<br/>.md · .yaml · .csv")]

  UI --> CORE
  UI --> STORE
  UI --> IO
  IO --> CORE
  STORE --> CORE
  STORE --> ADAPTER
  ADAPTER --> TA
  ADAPTER --> MA
  TA -- "invoke (IPC)" --> CMD
  IO -- invoke --> TR
  CMD --> DIR
  DIR -.-> WATCH
  WATCH -- "changed paths (event)" --> TA
```

- **`src/core/`** is pure TypeScript: no dependency on React, Tauri or `Date` parsing. Money,
  dates, the recurrence engine, card statements and the forecast live here.
- **`src/storage/`** reads the files, reports errors with line numbers, and preserves comments
  and unknown fields when writing. It never touches the disk itself; it goes through the
  `StorageAdapter` interface.
- **`TauriAdapter`** calls the Rust commands on desktop; **`MemoryAdapter`** implements the same
  interface in memory, so the web demo and the tests run the very same `Store` code.
- **Only Rust touches the disk.** Every path goes through `safe_relative_path` (ASCII letters,
  digits, `.`, `_`, `-` only; no `..`, absolute paths or backslashes), extensions are limited to
  `.md`/`.yaml`/`.csv`, and the nearest existing ancestor is `canonicalize`d so symlinks or
  junctions that escape the folder are rejected. The same path rule exists on the TypeScript side
  and is tested on both sides.

## Engineering notes

- **No floats.** Every amount is an integer number of kuruş (cents). The text `"12500.00"` is
  split with a regular expression and converted to kuruş; `parseFloat` is never used. When
  splitting into installments, the leftover kuruş goes to the last one. Even exported JSON keeps
  amounts as strings.
- **A custom RRULE subset.** Off-the-shelf RRULE libraries work on JS `Date` and time zones, and
  don't directly cover two local needs: "the 31st, or the last day if the month is shorter"
  (RFC 5545 skips such dates) and "move a payment that falls on a weekend to Friday or Monday".
  Scrye's engine does calendar arithmetic on day numbers and implements only the subset it
  needs: days of the month (including `last`), days of the week, every N weeks/months/years, end
  date, count, and skipping, re-pricing or moving a single occurrence.
- **Nominal date vs. actual date.** Each occurrence has two dates: the _nominal_ day on the rule's
  own calendar (the occurrence's identity) and the day money actually moves (after a weekend
  shift or a manual move). A paid transaction links to the rule by `item + nominal`, so editing
  the rule later doesn't rewrite history.
- **YAML is read with the `failsafe` schema.** Every scalar arrives as a string: `15000.00` does
  not become a float, `2026-01-05` does not become a `Date`, `no` does not become `false`. The app
  validates types itself. Writes edit the existing document, keeping comments, key order and
  unknown fields.
- **A broken file only breaks itself.** An invalid file is reported like
  `kurallar/kira.md, line 4: invalid amount`, is not used and is never overwritten; every other
  file keeps working.
- **File watcher and conflict check.** The Rust side watches the folder and reports changed paths
  to the UI with a 300 ms debounce; a file edited elsewhere reloads by itself. Before writing,
  the app re-reads the file; if it changed in the meantime it doesn't write (`ConflictError`) and
  reloads the data.
- **Safe writes.** Write to a temporary file in the same folder, force it to disk with
  `sync_all`, then replace the target: a power cut never leaves a half-written file.
- **Tests.** About 950 Vitest unit tests across 54 files (recurrence, money, card statements,
  forecast, periods, parsing and writing, category rename, bank CSV and import rules, backup,
  SVG sanitising), Rust tests for path checks and safe writes, and a 14-step smoke test that
  drives the real window over CDP. CI runs type checks, lint, formatting,
  tests with coverage and the build; on the Rust side `cargo fmt`, `clippy -D warnings` and
  `cargo test`.
- **Security review** (Turkish):
  [guvenlik-taramasi-2026-12-13.md](guvenlik-taramasi-2026-12-13.md).

## Optional AI icons

The only feature that talks to the network. It is off until the user stores their own Google
Gemini API key in Settings.

- The key lives in the operating system's credential store (`keyring`: Windows Credential
  Manager, macOS Keychain, Secret Service on Linux). The web view never sees it; it can only ask
  whether a key exists.
- Requests are made from Rust (`src-tauri/src/ai.rs`) to a fixed Google endpoint, with the key in
  the `x-goog-api-key` header rather than the URL. The web view itself still cannot open network
  connections: the CSP allows `connect-src` only to the IPC bridge.
- Only the short icon description the user types is sent. No amounts, notes or file contents.
- The model's SVG is never inserted as-is. `src/ui/iconSvg.ts` parses it and rebuilds a new SVG
  from an allow-list of drawing elements (`path`, `circle`, `rect`, …) whose attributes must be
  plain numbers or path data; everything else (scripts, links, styles, `use`, `foreignObject`)
  is dropped. Saved icons in `scrye.yaml` go through the same sanitiser every time they are drawn.
