# Security policy

Scrye is a single-user desktop app that keeps financial records on the user's own computer, so
data safety matters more than anything else in this project.

## Reporting a problem

Please **do not open a public issue** for a security problem. Use GitHub's private
[security advisory form](https://github.com/Quifea/scrye/security/advisories/new) instead.
Include the version, your operating system, steps to reproduce and what you expected to happen.
You should get a first reply within a week.

## Supported versions

Only the latest release receives fixes.

## Scope

In scope: anything that lets a file, a backup, an imported bank statement or the optional AI
icon feature read or write outside the chosen data folder, run code, leak the Gemini API key or
financial data, or silently corrupt records.

Out of scope: someone who already has access to your user account reading the plain-text data
folder (the files are intentionally unencrypted on disk), and warnings caused by the installers
not being code-signed yet.

## How the app is hardened

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): disk access only through narrow Rust commands
with path checks, a strict content security policy, an allow-list SVG sanitiser, the API key in
the OS credential store, and no network access from the web view.
