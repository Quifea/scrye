/**
 * Capture each theme, the calendar, and the 12-month view over WebView2 CDP.
 * The off-screen Tauri window uses a temporary copy of the sample data and a separate profile.
 *
 *   npm run tema-goruntu (Windows only, requires WebView2)
 *
 * Close any running `tauri dev` first to free Vite port 1420.
 *
 * Set SCRYE_LANG to en (default) or tr. Files in e2e/out/ are named
 * tema-<lang>-<id>.png, <lang>-takvim.png, and <lang>-12-ay.png.
 */
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "e2e", "out");
// Use a separate CDP port so this can run alongside the smoke test.
const PORT = 9334;
const THEME_KEY = "scrye.tema";
const lang = process.env.SCRYE_LANG ?? "en";
if (lang !== "en" && lang !== "tr") throw new Error("SCRYE_LANG en veya tr olmalı");

if (process.platform !== "win32") {
  console.log("Skipping theme screenshots. WebView2 CDP requires Windows.");
  process.exit(0);
}

/** Read theme IDs from `theme.ts` without importing its React dependencies. */
function themeIds(): string[] {
  const src = readFileSync(join(ROOT, "src", "ui", "theme.ts"), "utf8");
  const list = /export const THEMES = \[([^\]]+)\]/.exec(src)?.[1];
  if (!list) throw new Error("theme.ts içinde THEMES bulunamadı");
  return [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? "");
}

const work = mkdtempSync(join(tmpdir(), "scrye-tema-"));
const dataDir = join(work, "veri");
cpSync(join(ROOT, "examples", lang === "en" ? "sample-data" : "ornek-veri"), dataDir, {
  recursive: true,
});
mkdirSync(OUT, { recursive: true });

let app: ChildProcess | null = null;

function startApp(): ChildProcess {
  return spawn(
    "npm",
    ["run", "tauri", "--", "dev", "--config", "src-tauri/tauri.smoke.conf.json"],
    {
      cwd: ROOT,
      shell: true,
      env: {
        ...process.env,
        SCRYE_DATA_DIR: dataDir,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --disable-features=CalculateNativeWinOcclusion --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`,
        WEBVIEW2_USER_DATA_FOLDER: join(work, "webview"),
      },
      stdio: "ignore",
    },
  );
}

async function waitForCdp(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch {
      /* The WebView is still starting. */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`CDP portu ${PORT} ${timeoutMs / 1000} sn içinde açılmadı`);
}

async function main() {
  const themes = themeIds();
  app = startApp();
  await waitForCdp(240_000);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const page = browser.contexts()[0]?.pages()[0];
  if (!page) throw new Error("Uygulama penceresi bulunamadı");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByTestId("ledger").waitFor({ timeout: 60_000 });
  // A fresh profile opens with the default theme.
  const defaultTheme = await page.evaluate((language) => {
    localStorage.setItem("scrye.lang", language);
    return document.documentElement.dataset.theme;
  }, lang);
  if (!defaultTheme || !themes.includes(defaultTheme))
    throw new Error("Varsayılan tema bulunamadı");

  const capture = async (name: string, fullPage = false) => {
    await page.mouse.move(0, 0);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.waitForTimeout(1500); // Let charts and transitions settle.
    const file = join(OUT, name);
    await page.screenshot({ path: file, fullPage });
    console.log(`✓ ${file}`);
  };

  for (const theme of themes) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      THEME_KEY,
      theme,
    ] as const);
    await page.reload();
    await page.getByTestId("ledger").waitFor({ timeout: 60_000 });
    await page.waitForFunction(
      ({ theme, lang }) =>
        document.documentElement.dataset.theme === theme && document.documentElement.lang === lang,
      { theme, lang },
    );
    if (await page.getByTestId("issues").isVisible()) throw new Error("Örnek veride sorun var");
    await capture(`tema-${lang}-${theme}.png`);

    if (theme === defaultTheme) {
      await page.getByTestId("mode-ahead").click();
      await page.getByTestId("ahead-row").nth(11).waitFor();
      await capture(`${lang}-12-ay.png`, true);
      await page.getByTestId("nav-almanac").click();
      await page.getByTestId("calendar").waitFor();
      await capture(`${lang}-takvim.png`, true);
    }
  }
  await browser.close().catch(() => {});
  if (errors.length) throw new Error(`Sayfa hataları:\n  ${errors.join("\n  ")}`);
}

function stopApp() {
  if (app?.pid) {
    try {
      execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      /* The app has already closed. */
    }
  }
}

main()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((err) => {
    console.error(`Tema görüntüleri alınamadı: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => {
    stopApp();
    // WebView2 can briefly hold the profile open after shutdown.
    setTimeout(() => rmSync(work, { recursive: true, force: true, maxRetries: 5 }), 1500);
  });
