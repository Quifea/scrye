# Changelog

All notable changes to Scrye are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-19

First public release.

### Added

- Day-by-day balance forecast for the next 12 months from recurring income, expenses, card
  statements and a monthly spending budget, with the lowest point and the first negative day.
- Calendar with each day's items and end-of-day balance, a 30/60/90-day balance chart and
  extra pay-period calendars (for example the 15th to the 14th).
- 12-month view of income, expenses, net and month-end balance, by calendar month or pay period.
- Ledger with quick entry, one-click templates, category limits, overspending warnings and undo.
- Credit cards and instalment plans: spending lands on the statement's due date.
- "What if I buy this?" scenarios shown as a second line on the balance chart.
- Bank statement import (CSV, including Turkish formats) with import rules and category
  suggestions from your own history.
- Balance reconciliation and a safety buffer warning.
- Backups as a `.zip` copy or a password-encrypted `.scrye` file (PBKDF2-SHA256 + AES-256-GCM);
  export to JSON, CSV and `.ics`.
- Eleven currencies, five themes, English and Turkish interface, privacy mode and a command
  palette.
- Optional AI category icons with your own Google Gemini key, stored in the OS credential store.
- Installers for Windows, macOS (universal, ad-hoc signed) and Linux, with SHA-256 checksums
  and build provenance attestations.

[Unreleased]: https://github.com/Quifea/scrye/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Quifea/scrye/releases/tag/v0.1.0
