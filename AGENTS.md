# Scrye: notes for coding agents

Scrye is a single-user desktop budget and cash-flow app: Tauri 2 (Rust) + React + TypeScript +
Vite, Tailwind v4 with CSS variables, shadcn components, vitest. Data lives as plain files in a
folder the user picks; there is no server and no account.

## Working in this repo

- Stay inside the repository folder. Do not commit, push or rewrite history unless asked.
- Do not run `npm install`, and do not add or upgrade dependencies unless the task says so.
- Do not run `npm run smoke` or `npx tauri dev|build` unless the task says so: they open
  windows and build the native app.
- Keep changes to what the task asks. If you find a bug elsewhere, report it with file:line
  instead of fixing it in the same change.

## Checks (all must pass before you finish)

```sh
npm run typecheck
npm run lint
npx prettier --check .
npx vitest run
```

Rust changes (`src-tauri/`): run `cargo test` and `cargo clippy --all-targets` inside
`src-tauri`.

## Conventions

- Line endings are LF (`.gitattributes`, prettier `endOfLine: lf`). On Windows, write files
  with LF; if prettier complains, run `npx prettier --write <file>` on the files you changed.
- Code comments are in English. Every UI string lives in `src/i18n/en.ts` and
  `src/i18n/tr.ts`, which must keep identical keys. No hard-coded UI text in components.
- Colours come only from the theme variables in `src/index.css` (`--murekkep` background,
  `--sayfa` card, `--kemik` text, `--soluk` muted, `--pirinc` accent, `--yosun` income/plus
  (green), `--muhur` / `--muhur-acik` expense/minus and warnings (red), `--uyari` planned).
  Themes are listed in `src/ui/theme.ts`; every theme block defines the same variables. Never
  add a hex colour in a component.
- New tests sit next to the code as `*.test.ts`. Do not skip or delete existing tests; if one
  fails because of an intended change, update its expectation and say so in your report.

## Project rules

- New Tauri command: add it to `generate_handler!` in `src-tauri/src/lib.rs`, to `COMMANDS` in
  `src-tauri/build.rs`, and as `allow-<command-name>` in `src-tauri/capabilities/default.json`.
  Missing either of the last two makes the call fail at runtime with no compile error.
- Payment-method pickers show only Cash / Card / Credit, never account names.
- The release build always opens the user's real data folder; `SCRYE_DATA_DIR` works only in
  debug builds. Anything that writes data is tested in dev with a throw-away `SCRYE_DATA_DIR`
  (copy `examples/sample-data`, never use it in place).
- The release CSP adds a nonce to `style-src`, so libraries that inject `<style>` at runtime
  break silently in release. Import library CSS as a file.
- Amount inputs go through `filterAmountInput` (`src/ui/amountFilter.ts`).

## Finishing

Summarise the files changed, anything you could not do or found outside the task (file:line),
and the result of each check.
