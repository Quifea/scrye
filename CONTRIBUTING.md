# Contributing

Thanks for your interest. Scrye is a small project with one maintainer, so please open an issue
to discuss a feature before you write a large pull request. Bug fixes are welcome directly.

## Setup

Node.js 22+, Rust (stable) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev
```

Test with a **copy** of `examples/sample-data`, never with your real data folder.

## Before you open a pull request

```sh
npm run check                                  # types, lint, formatting, tests
cd src-tauri && cargo test && cargo clippy --all-targets
```

- Pure logic goes in `src/core/` with tests next to it (`*.test.ts`).
- Every UI string lives in both `src/i18n/tr.ts` and `src/i18n/en.ts`.
- Colours come only from the theme variables in `src/index.css`.
- A new Tauri command must be added in three places: `generate_handler!` in
  `src-tauri/src/lib.rs`, `COMMANDS` in `src-tauri/build.rs` and
  `src-tauri/capabilities/default.json`. A test fails if one is missing.
- Line endings are LF.

`AGENTS.md` has the same rules in a form written for AI coding agents. AI-assisted contributions
are fine, but you are responsible for reviewing and testing what you submit.

## Licence

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
