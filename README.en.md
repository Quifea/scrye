# Scrye

[Türkçe](README.md) · **English**

A desktop cash-flow app whose data lives in your own folder, in plain readable files, with no
account, cloud or password. It computes your balance day by day from recurring income and
expenses and answers "will I go negative before the end of the month?" on a calendar.

The name comes from _scrying_: looking into a mirror to see the future.

> The interface is available in English and Turkish (switch with `Ctrl K` → Language, or in Accounts); data files can use English or Turkish field names.

![Almanac: month calendar with each day's items and end-of-day balance, a 90-day balance line on top](docs/img/almanak.png)

> Web demo (fake data, nothing is saved): <!-- demo-link --> _not live yet._

## Why

Most budgeting apps classify the past: where did the money go last month. Scrye looks ahead:
if rent leaves on the 5th, salary arrives on the 1st and the card statement is due on the 21st,
is there still money in the account on the 28th?

- **Local-first.** No sign-up, no server. The app makes no requests to outside addresses: the
  CSP only allows the app itself, fonts are bundled, there is no telemetry. `src/privacy.test.ts`
  checks this both in the source and in the built bundle.
- **Data in readable files.** Each recurring item is a Markdown note, accounts and settings are
  YAML, actual transactions are monthly CSV. You can open the folder in Obsidian, Notepad or
  Excel, version it with git, or put it in any sync folder. The data stays readable without the
  app.
- **Forecast first.** Today's balance, recurring items, card statements and a monthly variable
  spending budget produce a daily balance series; the first negative day and the lowest point
  are visible in advance.
- **Privacy mode.** The eye button or `Ctrl H` turns every amount into `•••• ₺`; handy when
  sharing your screen.

## Features

- **Almanac (Almanak).** Month calendar: each day's items and end-of-day balance, negative days
  in red. On top, a 30/60/90-day balance line (Horizon); on the right, upcoming payments. Ticking
  a box records the payment (the toast has **Undo**).
- **Dashboard (Pano).** Below the calendar: planned vs. actual for the open month, next month's
  forecast (fixed expenses + variable budget) and a category breakdown.
- **Ledger (Defter).** Log daily spending without opening a dialog; today/week/month totals,
  "how much can I spend per day until month end", per-category monthly limits and a 12-month
  year table.
- **Recurring (Düzenli).** Income, bills, fixed expenses, subscriptions and installments in
  groups, with each group's monthly and yearly load.
- **Credit card statements.** On a card with a statement day and due day, a purchase leaves the
  balance on the due date of the statement it falls into, not on the day it was made.
  Installment purchases are spread over the following statements.
- **Scenario.** "What if I buy this in 12 installments?" Without saving anything, the effect
  shows up as a second, dashed line on the balance chart.
- **Bank statement CSV import.** Finds the delimiter and header row, guesses and maps columns,
  reads Turkish amount formatting (`1.234,56 TL`) and debit/credit columns; the same
  transaction is never added twice.
- **Backup and transfer.** A `.zip` copy of the folder, or a password-encrypted `.scrye` file
  (PBKDF2-SHA256 600,000 iterations + AES-256-GCM, WebCrypto; a forgotten password cannot be
  recovered). Restore starts with a preview (new, identical, conflicting files). Export: JSON and
  Excel-friendly CSV.
- **Two languages in files.** File and field names can be Turkish or English (`kurallar/` or
  `rules/`, `tutar` or `amount`).
- `Ctrl K` command menu.

| Dashboard                                                                       | Recurring                                                       |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Dashboard: month summary, next month forecast, categories](docs/img/pano.png) | ![Recurring items in groups](docs/img/duzenli.png)              |
| **Ledger**                                                                      | **Logging an expense**                                          |
| ![Ledger: quick expense entry and category table](docs/img/defter.png)          | ![Amount, note, category, write to ledger](docs/img/defter.gif) |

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

An item is an ordinary Markdown note with frontmatter (`examples/ornek-veri/kurallar/kira.md`,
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
CSV columns: [docs/veri-formati.md](docs/veri-formati.md) (Turkish, with English key names in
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
- **Tests.** Over 500 Vitest unit tests across 20 files (recurrence, money, card statements,
  forecast, parsing and writing, bank CSV, backup), Rust tests for path checks and safe writes,
  and a smoke test that drives the real window over CDP. CI runs type checks, lint, formatting,
  tests with coverage and the build; on the Rust side `cargo fmt`, `clippy -D warnings` and
  `cargo test`.
- **Security review** (Turkish):
  [docs/guvenlik-taramasi-2026-12-13.md](docs/guvenlik-taramasi-2026-12-13.md).

## Installation

Download the package for your OS from [Releases](https://github.com/Quifea/scrye/releases):
Windows (`-setup.exe` or `.msi`), Linux (`.AppImage` or `.deb`), macOS (universal `.dmg`,
experimental).

**The packages are unsigned** (no code-signing certificate), so the OS warns on first launch:

- **Windows:** SmartScreen says "Windows protected your PC". Click **More info → Run anyway**.
- **macOS:** Gatekeeper blocks the first launch. Right-click the app in Finder → **Open**, or run
  `xattr -dr com.apple.quarantine /Applications/Scrye.app` in Terminal.
- **Linux:** make the AppImage executable (`chmod +x Scrye_*.AppImage`), then run it.

Make sure the file came from this repository's Releases page.

On first launch choose **use the Documents/Scrye folder** or **pick another folder**; then you're
asked for a nickname and your current total balance. The choice is remembered.

**Closing:** close the window with X; the app doesn't hide in the tray, it exits.

## Running from source

Requirements: Node.js 22+, Rust (stable) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) (WebView2 and MSVC Build Tools on
Windows).

```sh
npm install          # first time
npm run tauri dev    # opens the desktop window (first build takes a few minutes)
```

To try it, pick a **copy** of `examples/ornek-veri` (not the original: the app writes into it).
When running from a terminal, `Ctrl+C` also closes the app.

UI preview in the browser: `npm run dev` → `http://localhost:1420` (sample data in memory;
`?bos` for an empty first launch, `?bugun=2026-12-11` for a fixed date).

**Things to try:** tick an upcoming payment in the Almanac; click its name to adjust the amount
before ticking. Edit a file in the folder (e.g. `kurallar/kira.md`) in another editor and save;
the window updates by itself. Break an amount (`1,500.00`) and the error shows with its line
number; fix it and the item comes back.

```sh
npm test                     # unit tests (Vitest)
npm run coverage             # coverage report
npm run check                # types + lint + format + tests, same as CI
npm run smoke                # smoke test: real window + Playwright (Windows only)
cd src-tauri && cargo test   # Rust: path checks, safe writes
npm run build:demo           # web demo (memory adapter, fake data) → dist-demo/
```

The smoke test opens the app on a temporary sample folder (`SCRYE_DATA_DIR`), connects to
WebView2 over CDP and runs read, external-change, write and broken-file scenarios. The window
never takes focus and no keys are sent to the screen; screenshots land in `e2e/out/`.

**Packaging:** `npm run tauri build` → `src-tauri/target/release/bundle/`. Pushing a `v*` tag (or
a manual run from Actions) makes `.github/workflows/release.yml` build the packages and upload
them to a **draft** GitHub Release, which is published by hand.

## License

[MIT](LICENSE)
