<div align="center">

<img src="docs/img/logo.png" width="96" alt="Scrye logo: a sun on the horizon with its reflection" />

# Scrye

**See your cash flow before it happens.**<br />
A local-first desktop budget app. Your money lives in plain files on your own computer.

[Download](https://github.com/Quifea/scrye/releases/latest) ·
[Web demo](https://quifea.github.io/scrye/) ·
[Türkçe](README.tr.md)

[![Release](https://img.shields.io/github/v/release/Quifea/scrye?include_prereleases&label=release)](https://github.com/Quifea/scrye/releases)
[![CI](https://github.com/Quifea/scrye/actions/workflows/ci.yml/badge.svg)](https://github.com/Quifea/scrye/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<img src="docs/img/defter.png" alt="Scrye ledger: current balance, month income and expenses, upcoming payments, quick entry and month summary" />

</div>

Most budget apps look backwards: where did the money go last month? Scrye looks ahead. Rent
is due on the 5th, salary arrives on the 1st, the card statement is due on the 21st. Will there
still be money in the account on the 28th? Scrye works out the balance for every day and shows
you the first day you would go negative, weeks before it happens.

The name comes from _scrying_: looking into a mirror to see the future.

## Features

- **Daily balance forecast.** Recurring income and expenses, card statements and a monthly
  spending budget turn into a day-by-day balance for the next 12 months. The lowest point and the
  first negative day show up in advance.
- **Calendar.** A month calendar with each day's items and end-of-day balance, a 30/60/90-day
  balance chart, and extra calendars for any range you like, such as your pay period
  (the 15th to the 14th).
- **12 months ahead.** Income, expenses, net and month-end balance for this month and the next
  eleven, by calendar month or by pay period.
- **Ledger.** Log an expense without opening a dialog, one-click quick templates, category
  limits, an overspending warning at month end, and undo after a delete.
- **Credit cards and instalments.** Card spending leaves your balance on the statement's due date,
  not on the day you paid. Instalment purchases are split across the following statements.
- **"What if I buy this?"** Try a purchase or an instalment plan and see its effect as a second
  line on the balance chart, without saving anything.
- **Bank statement import.** Reads CSV exports, including Turkish number formats and
  debit/credit columns, skips duplicates, and suggests categories from your own rules and from
  past transactions.
- **Reconcile and safety buffer.** Type in your real bank balance to correct any drift. Set a
  "never go below" amount and get a warning before you cross it.
- **Backups and export.** A `.zip` copy of the folder, or a password-encrypted `.scrye` file
  (AES-256-GCM, PBKDF2-SHA256 with 600,000 rounds). Every restore is previewed first. Exports to
  JSON, Excel-friendly CSV and `.ics` calendar reminders.
- **Five themes, two languages.** Mono night (the default), Mono day, Lime night, Deep sea
  and Dusk. Turkish or English interface. Privacy mode (`Ctrl H`) hides every amount while
  you share your screen, and `Ctrl K` opens a command palette.

<img src="docs/img/temalar.png" alt="The same screen in the five themes: Mono night, Mono day, Lime night, Deep sea and Dusk" />

| Calendar                                                                                                 | 12 months ahead                                                                                 |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![Month calendar with daily balances, upcoming payments and a 90-day balance chart](docs/img/takvim.png) | ![Table of the next 12 months: income, expenses, net and month-end balance](docs/img/12-ay.png) |

## Your data, your files

There is no account, no server and no telemetry. Scrye keeps everything in a folder you pick,
as files any editor can open:

```
Scrye/
  scrye.yaml                  settings, budgets, categories
  hesaplar.yaml               cash, bank and card accounts
  kurallar/kira.md            each recurring item is a Markdown note
  islemler/2026/2026-12.csv   actual transactions, one CSV per month
```

Open the folder in Obsidian, Notepad or Excel, keep it in a sync folder, or put it under git.
If Scrye disappeared tomorrow, your data would still be readable. Field names can be written in
Turkish or English (`tutar` or `amount`).

**What leaves your computer.** Nothing, unless you turn on the optional AI icons. If you add
your own Google Gemini API key, the short description you type for a category icon (for example
"pizza") is sent to Google so it can be drawn. Amounts, notes and files are never sent, and the
key is kept in your operating system's credential store. The app's web view cannot open network
connections at all; a test checks this in both the source and the built bundle.

The files are not encrypted on disk: anyone who can open your user folder can read them, the
same as your other documents. Use the encrypted `.scrye` backup to move your data elsewhere.

## Install

Download the latest version from [Releases](https://github.com/Quifea/scrye/releases/latest).

| System  | File                                         | Notes                                                                   |
| ------- | -------------------------------------------- | ----------------------------------------------------------------------- |
| Windows | `Scrye_<version>_x64-setup.exe` (or `.msi`)  | Windows 10 and 11                                                       |
| Linux   | `Scrye_<version>_amd64.AppImage` (or `.deb`) | `chmod +x Scrye_*.AppImage`, then run it                                |
| macOS   | `Scrye_<version>_universal.dmg`              | **Experimental:** Apple Silicon and Intel, not yet tested on a real Mac |

**The installers are not code-signed yet**, so your system will warn you the first time:

- **Windows:** SmartScreen shows "Windows protected your PC". Choose **More info → Run anyway**.
- **macOS:** the app is ad-hoc signed but not notarized. Try to open it once, then go to
  **System Settings → Privacy & Security** and click **Open Anyway**.
- **Linux:** some distributions need FUSE for AppImage; see the
  [AppImage guide](https://docs.appimage.org/user-guide/troubleshooting/fuse.html).

Every release includes `SHA256SUMS.txt`. Check your download against it, and only download from
this repository's Releases page.

On first launch, choose **Use the Documents/Scrye folder** or pick another one, then enter a
nickname and your current total balance.

## Build from source

You need Node.js 22+, Rust (stable) and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system.

```sh
npm install
npm run tauri dev       # opens the desktop window (the first build takes a few minutes)
npm run check           # types, lint, formatting and tests, the same as CI
npm run tauri build     # installers in src-tauri/target/release/bundle/
```

To try it out, point the app at a **copy** of `examples/ornek-veri`: the app writes into the
folder it opens. `npm run dev` runs the interface in a browser at `http://localhost:1420` with
sample data held in memory.

How it is built (layers, the recurrence engine, why there are no floats, safe file writes):
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). File format: [docs/veri-formati.md](docs/veri-formati.md).

## Status

Scrye is at version 0.1, written for its author's own day-to-day budgeting. It has about 950
unit tests and an end-to-end smoke test, but expect rough edges and keep backups. Planned for later: desktop
payment reminders, an Android version and an inflation-adjusted view.

## Contributing and security

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Please report
security problems privately, as described in [SECURITY.md](SECURITY.md).

Scrye was built with the help of AI coding agents (Claude and Codex) under human direction.
Every change was reviewed and tested before it was committed.

## License

[MIT](LICENSE)
