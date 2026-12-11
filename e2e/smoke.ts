/**
 * Duman testi: gerçek Tauri penceresini açar, WebView2'ye CDP ile bağlanır ve dosya katmanını
 * uçtan uca dener. Kullanıcının ekranına dokunmaz: pencere odak almadan açılır, tuş ya da fare
 * olayı işletim sistemine değil, doğrudan WebView'e gider. Örnek veri geçici bir klasöre
 * kopyalanır; kullanıcının kayıtlı veri klasörü ve WebView profili kullanılmaz.
 *
 *   npm run smoke            (yalnız Windows; WebView2 gerekir)
 *
 * Ekran görüntüleri: e2e/out/
 */
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "e2e", "out");
const PORT = 9333;
const STEP_TIMEOUT = 15_000;

if (process.platform !== "win32") {
  console.log("Duman testi şimdilik yalnız Windows'ta (WebView2 CDP). Atlandı.");
  process.exit(0);
}

const work = mkdtempSync(join(tmpdir(), "scrye-smoke-"));
const dataDir = join(work, "veri");
cpSync(join(ROOT, "examples", "ornek-veri"), dataDir, { recursive: true });
mkdirSync(OUT, { recursive: true });

let app: ChildProcess | null = null;
const results: string[] = [];
const ok = (msg: string) => {
  results.push(`✓ ${msg}`);
  console.log(`✓ ${msg}`);
};

function startApp(): ChildProcess {
  const child = spawn(
    "npm",
    ["run", "tauri", "--", "dev", "--config", "src-tauri/tauri.smoke.conf.json"],
    {
      cwd: ROOT,
      shell: true,
      env: {
        ...process.env,
        SCRYE_DATA_DIR: dataDir,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
        WEBVIEW2_USER_DATA_FOLDER: join(work, "webview"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const log: string[] = [];
  child.stdout?.on("data", (d) => log.push(String(d)));
  child.stderr?.on("data", (d) => log.push(String(d)));
  child.on("exit", (code) => {
    if (code && code !== 0)
      console.error(`Uygulama ${code} koduyla kapandı:\n${log.join("").slice(-2000)}`);
  });
  return child;
}

async function waitForCdp(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch {
      /* henüz açılmadı */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`CDP portu ${PORT} ${timeoutMs / 1000} sn içinde açılmadı`);
}

async function text(page: Page, testId: string): Promise<string> {
  return (await page.getByTestId(testId).textContent())?.trim() ?? "";
}

async function expectText(page: Page, testId: string, expected: string | RegExp): Promise<void> {
  const deadline = Date.now() + STEP_TIMEOUT;
  let last = "";
  while (Date.now() < deadline) {
    last = await text(page, testId).catch(() => "");
    if (typeof expected === "string" ? last === expected : expected.test(last)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${testId}: "${expected}" bekleniyordu, "${last}" görüldü`);
}

async function main() {
  app = startApp();
  console.log("Uygulama derleniyor ve açılıyor (ilk seferde birkaç dakika)...");
  await waitForCdp(600_000);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0]!;
  let page = context.pages().find((p) => p.url().includes("localhost:1420"));
  if (!page) page = await context.waitForEvent("page", { timeout: STEP_TIMEOUT });
  await page.waitForLoadState("domcontentloaded");

  // 1. Örnek klasör hatasız yüklendi.
  await expectText(page, "item-count", "5");
  await expectText(page, "account-count", "3");
  await expectText(page, "tx-count", "3");
  await expectText(page, "issue-count", "0 / 0");
  const shownDir = await text(page, "data-dir");
  if (!shownDir.toLowerCase().includes("scrye-smoke-"))
    throw new Error(`Yanlış klasör: ${shownDir}`);
  ok("örnek klasör yüklendi: 3 hesap, 5 kalem, 3 işlem, sorun yok");
  await page.screenshot({ path: join(OUT, "1-yuklendi.png"), fullPage: true });

  // 2. Dışarıdan değişiklik canlı yüklenir.
  const kiraPath = join(dataDir, "kurallar", "kira.md");
  const kira = readFileSync(kiraPath, "utf8");
  writeFileSync(kiraPath, kira.replace("ad: Kira", "ad: Ev kirası"));
  await page.getByText("Ev kirası ·").waitFor({ timeout: STEP_TIMEOUT });
  await expectText(page, "reload-info", /dış değişiklik/);
  ok("dışarıda değişen kira.md otomatik yeniden yüklendi");

  // 3. Arayüzden yazma: gerçek tıklama, dosya diskte, kendi yazması "dış değişiklik" sayılmaz.
  await page.getByTestId("add-amount").fill("123.45");
  await page.getByTestId("add-note").fill('duman testi, "tırnaklı"');
  await page.getByTestId("add-submit").click();
  await expectText(page, "tx-count", "4");
  const d = new Date();
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const csv = readFileSync(join(dataDir, "islemler", month.slice(0, 4), `${month}.csv`), "utf8");
  if (!csv.includes(",gider,123.45,") || !csv.includes('"duman testi, ""tırnaklı"""')) {
    throw new Error(`CSV beklenen satırı içermiyor:\n${csv}`);
  }
  await new Promise((r) => setTimeout(r, 1500)); // izleyicinin 300 ms gecikmesi + pay
  const info = await text(page, "reload-info");
  if (info.includes("dış değişiklik"))
    throw new Error(`Kendi yazması dış değişiklik sayıldı: ${info}`);
  ok("arayüzden eklenen harcama CSV'ye yazıldı; kendi yazması yeniden yükleme tetiklemedi");
  await page.screenshot({ path: join(OUT, "2-yazildi.png"), fullPage: true });

  // 4. Bozuk dosya: satırıyla gösterilir, uygulama çökmez, dosyaya dokunulmaz.
  const broken = kira.replace('tutar: "15000.00"', "tutar: 15.000,00");
  writeFileSync(kiraPath, broken);
  await expectText(page, "issue-count", "1 / 0");
  await page.getByText("kurallar/kira.md, 4. satır").waitFor({ timeout: STEP_TIMEOUT });
  await expectText(page, "item-count", "4");
  ok("bozuk kira.md: 'kurallar/kira.md, 4. satır' hatası gösterildi, diğer kalemler çalışıyor");
  await page.screenshot({ path: join(OUT, "3-bozuk-dosya.png"), fullPage: true });
  if (readFileSync(kiraPath, "utf8") !== broken) throw new Error("Bozuk dosyanın üstüne yazılmış");

  // 5. Düzeltince geri gelir.
  writeFileSync(kiraPath, kira);
  await expectText(page, "issue-count", "0 / 0");
  await expectText(page, "item-count", "5");
  ok("düzeltilen dosya geri yüklendi");

  await browser.close().catch(() => {});
}

function stopApp() {
  if (app?.pid) {
    try {
      execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      /* zaten kapanmış */
    }
  }
}

main()
  .then(() => {
    console.log(`\nDuman testi geçti (${results.length} adım). Ekran görüntüleri: ${OUT}`);
    process.exitCode = 0;
  })
  .catch((err) => {
    console.error(`\nDuman testi BAŞARISIZ: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => {
    stopApp();
    // WebView2 profili kapanıştan sonra kısa süre kilitli kalabilir.
    setTimeout(() => rmSync(work, { recursive: true, force: true, maxRetries: 5 }), 1500);
  });
