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
const transferDir = join(work, "aktar");
mkdirSync(transferDir, { recursive: true });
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
        SCRYE_TRANSFER_DIR: transferDir,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --disable-features=CalculateNativeWinOcclusion --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`,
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

async function count(page: Page, selector: string): Promise<number> {
  return page.locator(selector).count();
}

async function until(what: string, check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + STEP_TIMEOUT;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Zaman aşımı: ${what}`);
}

const itemRows = '[data-testid="recurring-row"]';
const externalToast = 'li[data-sonner-toast]:has-text("dışarıda değişti")';

function monthCsv(): string {
  const d = new Date();
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return join(dataDir, "islemler", month.slice(0, 4), `${month}.csv`);
}

async function main() {
  app = startApp();
  console.log("Uygulama derleniyor ve açılıyor (ilk seferde birkaç dakika)...");
  await waitForCdp(600_000);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0]!;
  // WebView sayfası CDP'ye geç düşebilir; 60 sn boyunca yokla.
  let page: Page | undefined;
  const pageDeadline = Date.now() + 60_000;
  while (!page && Date.now() < pageDeadline) {
    page = context.pages().find((p) => p.url().includes("localhost:1420"));
    if (!page) await new Promise((r) => setTimeout(r, 500));
  }
  if (!page)
    throw new Error(
      `Uygulama sayfası bulunamadı: ${context
        .pages()
        .map((p) => p.url())
        .join(", ")}`,
    );
  await page.waitForLoadState("domcontentloaded");
  lastPage = page;
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") pageErrors.push(m.text());
  });
  // Adımlar Türkçe metinle yazıldı: arayüz dili sistem diline bağlı olmasın. Senaryo (adım 7)
  // varsayılan kapalı bir özellik; duman testi onu da dener.
  const prefs = await page.evaluate(() => [
    localStorage.getItem("scrye.lang"),
    localStorage.getItem("scrye.ozellikler"),
  ]);
  if (prefs[0] !== "tr" || prefs[1] !== '{"scenario":true}') {
    await page.evaluate(() => {
      localStorage.setItem("scrye.lang", "tr");
      localStorage.setItem("scrye.ozellikler", '{"scenario":true}');
    });
    await page.reload();
    await page.waitForLoadState("domcontentloaded");
  }

  // 1. Örnek klasör hatasız yüklendi: açılış ekranı Defter; Takvim ve 5 kalem.
  await page.getByTestId("ledger").waitFor({ timeout: 60_000 });
  // Faz 12: Defter > 12 ay tablosu ve kenar çubuğu tutamacı.
  await page.getByTestId("mode-ahead").click();
  await until("12 ay satırı", async () => (await count(page, '[data-testid="ahead-row"]')) === 12);
  await page.screenshot({ path: join(OUT, "0-12-ay.png"), fullPage: true });
  await page.getByTestId("ahead-row").nth(1).click();
  await page.getByTestId("ledger-period").waitFor();
  const grip = await page.getByTestId("sidebar-resize").boundingBox();
  if (!grip) throw new Error("Kenar çubuğu tutamacı yok");
  const sideBefore = (await page.getByTestId("sidebar").boundingBox())!.width;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 200);
  await page.mouse.down();
  await page.mouse.move(grip.x + 60, grip.y + 200, { steps: 6 });
  await page.mouse.up();
  const sideAfter = (await page.getByTestId("sidebar").boundingBox())!.width;
  if (sideAfter <= sideBefore)
    throw new Error(`Kenar çubuğu genişlemedi (${sideBefore} → ${sideAfter})`);
  await page.getByTestId("sidebar-resize").dblclick();
  ok(
    `12 ay tablosu 12 satır, satırdan aya geçti; kenar çubuğu sürüklenince ${sideBefore}→${sideAfter} px`,
  );
  await page.getByTestId("nav-almanac").click();
  await page.getByTestId("calendar").waitFor({ timeout: STEP_TIMEOUT });
  if (await page.getByTestId("issues").isVisible()) throw new Error("Örnek veride sorun görünüyor");
  await page.screenshot({ path: join(OUT, "1-almanak.png"), fullPage: true });
  await page.getByTestId("nav-items").click();
  await until("5 kalem", async () => (await count(page, itemRows)) === 5);
  ok("örnek klasör yüklendi: Almanak takvimi, 5 kalem, sorun yok");

  // 1b. Pano (Faz 4): ufuk çizgisi, aralık seçici, tıkla-ay-değiştir, ay düğmeleri, kartlar.
  await page.getByTestId("nav-almanac").click();
  await page.getByTestId("horizon").waitFor({ timeout: STEP_TIMEOUT });
  await page.getByTestId("month-summary").getByText("Nereye gidiyor").waitFor();
  const title = () => page.getByTestId("month-title").innerText();
  const startTitle = await title();
  const lineD = () =>
    page.locator('[data-testid="horizon"] path[fill="none"]').first().getAttribute("d");
  const d90 = await lineD();
  await page.getByTestId("horizon").getByRole("button", { name: "30 gün", exact: true }).click();
  await until("30 günlük çizgi", async () => (await lineD()) !== d90);
  const hit = page.getByTestId("horizon-hit");
  // Ufuk kartı takvimin altında; fare koordinatları görünür alanda olsun.
  await hit.scrollIntoViewIfNeeded();
  const box = await hit.boundingBox();
  if (!box) throw new Error("Ufuk çizgisi görünmüyor");
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.getByTestId("horizon-tip").waitFor({ timeout: STEP_TIMEOUT });
  await page.getByTestId("horizon").getByRole("button", { name: "90 gün", exact: true }).click();
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2);
  await until("ufuktan ay geçişi", async () => (await title()) !== startTitle);
  await page.screenshot({ path: join(OUT, "1b-pano.png"), fullPage: true });
  await page.getByRole("button", { name: "Bu aya dön" }).click();
  await until("bu aya dönüş", async () => (await title()) === startTitle);
  await page.getByRole("button", { name: "Sonraki ay" }).click();
  await until("sonraki ay", async () => (await title()) !== startTitle);
  if ((await page.locator('[data-testid="calendar"].cal-slide').count()) !== 1)
    throw new Error("Ay geçişinde takvim kayma sınıfı yok");
  await page.getByRole("button", { name: "Bu aya dön" }).click();
  await page.getByTestId("nav-items").click();
  ok("Pano: ufuk 90→30 gün değişti, üzerine gelince kutu, tıklayınca ay geçti, ‹ › kaydı");

  // 2. Dışarıdan değişiklik canlı yüklenir ve bildirilir.
  const kiraPath = join(dataDir, "kurallar", "kira.md");
  const kira = readFileSync(kiraPath, "utf8");
  writeFileSync(kiraPath, kira.replace("ad: Kira", "ad: Ev kirası"));
  await page.locator(itemRows).getByText("Ev kirası").first().waitFor({ timeout: STEP_TIMEOUT });
  await page.locator(externalToast).first().waitFor({ timeout: STEP_TIMEOUT });
  ok("dışarıda değişen kira.md otomatik yeniden yüklendi, bildirim çıktı");
  await page.screenshot({ path: join(OUT, "2-dis-degisiklik.png"), fullPage: true });

  // 3. Harcama ekle penceresi: gerçek tıklama, dosya diskte, kendi yazması bildirim üretmez.
  await until("eski bildirimin kapanması", async () => (await count(page, externalToast)) === 0);
  await page.getByTestId("add-expense").click();
  await page.getByTestId("tx-amount").fill("123,45");
  await page.getByTestId("tx-note").fill('duman testi, "tırnaklı"');
  await page.getByTestId("tx-submit").click();
  await until("CSV satırı", async () => {
    const csv = readFileSync(monthCsv(), "utf8");
    return csv.includes(",gider,123.45,") && csv.includes('"duman testi, ""tırnaklı"""');
  });
  await new Promise((r) => setTimeout(r, 1500)); // izleyicinin 300 ms gecikmesi + pay
  if ((await count(page, externalToast)) > 0)
    throw new Error("Kendi yazması dış değişiklik sayıldı");
  ok("Harcama ekle penceresi CSV'ye yazdı (123,45 → 123.45); kendi yazması bildirim üretmedi");

  // 4. Almanak'ta tek tıkla "ödendi" ve "Geri al". Günü gelmemiş kalemin kutucuğu tek tıkla
  // yazmaz, erken ödeme penceresini açar; günü gelmiş kalem (bugün) varsa o tek tıkla yazılır.
  await page.getByTestId("nav-almanac").click();
  const lines = () => readFileSync(monthCsv(), "utf8").trim().split("\n");
  const before = new Set(lines());
  const early = page.locator('[data-testid="pay-checkbox"][data-early="true"]');
  if ((await early.count()) > 0) {
    await early.first().click();
    await page.getByTestId("tx-form").waitFor({ timeout: STEP_TIMEOUT });
    if (lines().join("\n") !== [...before].join("\n"))
      throw new Error("Günü gelmemiş kalem tek tıkla ödendi yazıldı");
    await page.keyboard.press("Escape");
    await page.getByTestId("tx-form").waitFor({ state: "detached", timeout: STEP_TIMEOUT });
    ok("günü gelmemiş kalemde kutucuk erken ödeme penceresini açtı, kayıt yazmadı");
  }
  const dueBox = page.locator('[data-testid="pay-checkbox"]:not([data-early])');
  if ((await dueBox.count()) > 0) {
    await dueBox.first().click();
    // Önce satır söner (row-leaving), kayıt kısa hareketten sonra yazılır.
    await page.locator("li.row-leaving").first().waitFor({ timeout: 2000 });
    const toastUndo = page.locator("li[data-sonner-toast] button", { hasText: "Geri al" });
    await toastUndo.waitFor({ timeout: STEP_TIMEOUT });
    // Ödeme bugünün ayına yazılır.
    await until("ödeme satırı", async () => lines().length === before.size + 1);
    const paidLine = lines().find((l) => !before.has(l)) ?? "";
    if (!/,(gelir|gider),\d+\.\d{2},[a-z-]*,[^,]*,[a-z0-9-]+,\d{4}-\d{2}-\d{2},/.test(paidLine))
      throw new Error(`Ödeme satırı kaleme bağlı değil: ${paidLine}`);
    await page.screenshot({ path: join(OUT, "3-odendi.png"), fullPage: true });
    await toastUndo.click();
    await until("geri alma", async () => lines().join("\n") === [...before].join("\n"));
    ok("kutucukla ödendi işaretlendi (kaleme bağlı satır), Geri al satırı sildi");
  }

  // 5. Ctrl K → Tekrarlı gider; kalem penceresi ay günü seçici ve canlı önizleme.
  await page.keyboard.press("Control+k");
  await page.getByText("Abonelik ekle").click();
  await page.getByTestId("item-name").fill("Duman aboneliği");
  await page.getByTestId("item-amount").fill("99,90");
  const days = page.getByTestId("month-days");
  for (const d of await days.locator('button[aria-pressed="true"]').all()) await d.click();
  await days.getByRole("button", { name: "15", exact: true }).click();
  await page
    .getByTestId("item-preview")
    .getByText("Her ayın 15'i")
    .waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "4-kalem-penceresi.png"), fullPage: true });
  await page.getByTestId("item-submit").click();
  const itemPath = join(dataDir, "kurallar", "duman-aboneligi.md");
  await until("kalem dosyası", async () => {
    const md = readFileSync(itemPath, "utf8");
    return (
      md.includes("ad: Duman aboneliği") &&
      md.includes('tutar: "99.90"') &&
      /gunler: \[ ?15 ?\]/.test(md)
    );
  });
  await page.getByTestId("nav-items").click();
  await until("6 kalem", async () => (await count(page, itemRows)) === 6);
  ok("Ctrl K → yeni kalem: duman-aboneligi.md yazıldı (99.90, ayın 15'i), listede 6 kalem");

  // 6. Bozuk dosya (karışık ayraç; Türkçe 15.000,00 artık geçerli): satırıyla gösterilir, uygulama çökmez, dosyaya dokunulmaz.
  const broken = kira.replace('tutar: "15000.00"', "tutar: 15,000.00");
  writeFileSync(kiraPath, broken);
  await page.getByText("kurallar/kira.md, 4. satır").waitFor({ timeout: STEP_TIMEOUT });
  await until("5 kalem", async () => (await count(page, itemRows)) === 5);
  ok("bozuk kira.md: '4. satır' hatası gösterildi, diğer kalemler çalışıyor");
  await page.screenshot({ path: join(OUT, "5-bozuk-dosya.png"), fullPage: true });
  if (readFileSync(kiraPath, "utf8") !== broken) throw new Error("Bozuk dosyanın üstüne yazılmış");

  // 7. Düzeltince geri gelir.
  writeFileSync(kiraPath, kira);
  await until("sorun kalkması", async () => !(await page.getByTestId("issues").isVisible()));
  await until("6 kalem", async () => (await count(page, itemRows)) === 6);
  ok("düzeltilen dosya geri yüklendi");

  // 8. Faz 5: kartla 6 taksitli harcama, ekstre satırı, senaryo çizgisi.
  await page.getByTestId("nav-almanac").click();
  await page.getByTestId("statement-row").first().waitFor({ timeout: STEP_TIMEOUT });
  await page.getByTestId("add-expense").click();
  await page.getByTestId("tx-amount").fill("6.000");
  await page.getByTestId("tx-note").fill("Duman taksidi");
  await page.getByTestId("tx-method-credit").click();
  await page.getByTestId("tx-installments").click();
  await page.getByRole("option", { name: "6 taksit" }).click();
  await page.getByTestId("tx-statement").getByText("İlk taksit").waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "6-taksit.png"), fullPage: true });
  await page.getByTestId("tx-submit").click();
  await until("taksit sütunu", async () => {
    const csv = readFileSync(monthCsv(), "utf8");
    return csv.split("\n")[0]!.endsWith(",taksit") && /,gider,6000\.00,kart,.*,6$/m.test(csv);
  });
  const stmt = page.getByTestId("statement-row").filter({ hasText: "Duman taksidi, 1/6" });
  await until("taksitli ekstre", async () => (await stmt.count()) === 1);
  await stmt.locator("summary").click();
  await stmt.getByText("Duman taksidi, 1/6").waitFor({ timeout: STEP_TIMEOUT });
  const lineCount = () => page.getByTestId("scenario-line").count();
  await page.getByTestId("scenario-open").click();
  await page.getByTestId("scenario-amount").fill("60.000");
  await until("senaryo çizgisi", async () => (await lineCount()) === 1);
  await page.getByTestId("scenario-text").getByText("Alırsan").waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "7-senaryo.png"), fullPage: true });
  await page.getByRole("button", { name: "Kapat" }).click();
  await until("senaryo kapandı", async () => (await lineCount()) === 0);
  ok(
    "kartla 6 taksit: CSV'de taksit sütunu, ekstrede 1/6 satırı; senaryo ikinci çizgi çizdi, kapanınca sildi",
  );

  // 9. Faz 6: gizlilik modu, yedek (düz + şifreli), banka ekstresi, yedekten birleştirme.
  const prophecy = () => page.getByTestId("prophecy").innerText();
  await page.getByTestId("nav-almanac").click();
  await page.getByTestId("privacy-toggle").click();
  await until("tutarlar gizli", async () => (await prophecy()).includes("••••"));
  await page.screenshot({ path: join(OUT, "8-gizlilik.png"), fullPage: true });
  await page.getByTestId("privacy-toggle").click();
  await until("tutarlar açık", async () => !(await prophecy()).includes("••••"));

  await page.getByTestId("nav-settings").click();
  // Ayarlar ve yedek bölümü ayrı parçalarda; geliştirme sunucusu ilk açılışta onları derler.
  await page.getByTestId("transfer").waitFor({ timeout: 60_000 });
  const zipPath = join(transferDir, "disa-aktar.zip");
  await page.getByTestId("backup-save").click();
  await until("zip yedeği", async () => readFileSync(zipPath).subarray(0, 2).toString() === "PK");
  await page.getByTestId("backup-encrypt").check();
  await page.locator("#bk-pw").fill("duman-parola-1");
  await page.locator("#bk-pw2").fill("duman-parola-1");
  await page.getByTestId("backup-save").click();
  await until(
    "şifreli yedek",
    async () =>
      readFileSync(join(transferDir, "disa-aktar.scrye")).subarray(0, 9).toString() === "SCRYEENC1",
  );

  writeFileSync(
    join(transferDir, "ice-aktar.csv"),
    "Hesap Hareketleri\nMüşteri;Duman\n\nTarih;Açıklama;Borç;Alacak;Bakiye\n" +
      "10.12.2026;KAFE DUMAN;85,50;;1.000,00\n11.12.2026;HAVALE GELEN;;1.250,00;2.164,50\n",
  );
  await page.getByTestId("bank-open").click();
  await page.getByTestId("bank-summary").getByText("2 yeni").waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "9-banka.png"), fullPage: true });
  await page.getByTestId("bank-add").click();
  await until("banka satırları", async () => {
    const csv = readFileSync(monthCsv(), "utf8");
    return csv.includes(",gider,85.50,") && csv.includes(",gelir,1250.00,");
  });
  await page.getByTestId("bank-open").click();
  await page.getByTestId("bank-summary").getByText("0 yeni").waitFor({ timeout: STEP_TIMEOUT });
  await page.keyboard.press("Escape");

  const maasPath = join(dataDir, "kurallar", "maas.md");
  rmSync(maasPath);
  // Silme izleyiciden geçip store yenilensin (300 ms debounce). Artık şart değil: birleştirme
  // çakışmayı bellekteki hâle değil disk görüntüsüne göre denetler (ScryeStore.writeFiles).
  await page.waitForTimeout(1500);
  cpSync(zipPath, join(transferDir, "ice-aktar.zip"));
  await page.getByTestId("restore-open").click();
  await page
    .getByTestId("restore-plan")
    .getByText("Yalnız yedekte (eklenecek)")
    .waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "10-geri-yukle.png"), fullPage: true });
  await page.getByTestId("restore-merge").click();
  await until("maas.md geri geldi", async () => {
    try {
      return readFileSync(maasPath, "utf8").includes("ad: Maaş");
    } catch {
      return false;
    }
  });
  ok(
    "gizlilik modu tutarları gizledi; .zip ve şifreli .scrye yedeği yazıldı; banka CSV'sinden 2 işlem, ikinci seferde 0 yeni; silinen maas.md yedekten birleştirmeyle geri geldi",
  );

  // 10. Faz 7: Defter hızlı giriş, aylık sınır, yıl tablosu; Düzenli grupları.
  await page.getByTestId("nav-ledger").click();
  await page.getByTestId("quick-entry").waitFor({ timeout: STEP_TIMEOUT });
  await page.getByTestId("quick-amount").fill("42,75");
  await page.getByTestId("quick-categories").getByRole("radio", { name: "Yeme-içme" }).click();
  await page.getByTestId("quick-note").fill("Duman kahvesi");
  await page.getByTestId("quick-amount").press("Enter");
  await until("hızlı giriş CSV", async () =>
    /,gider,42\.75,.*,Yeme-içme,.*Duman kahvesi/m.test(readFileSync(monthCsv(), "utf8")),
  );
  await page
    .getByTestId("today-list")
    .getByText("Duman kahvesi")
    .waitFor({ timeout: STEP_TIMEOUT });
  // Şablon: ☆ formu scrye.yaml'a yazar (işlem yazmaz), çipe tek tık işlemi yazar.
  await page.getByTestId("quick-amount").fill("25");
  await page.getByTestId("quick-note").fill("Duman çayı");
  await page.getByTestId("quick-pin").click();
  await until("şablon scrye.yaml'da", async () =>
    /hizli_sablonlar:\n {2}- \{ ?ad: Duman çayı, tutar: "25\.00", kategori: Yeme-içme/.test(
      readFileSync(join(dataDir, "scrye.yaml"), "utf8"),
    ),
  );
  if (/Duman çayı/.test(readFileSync(monthCsv(), "utf8"))) throw new Error("☆ işlem yazmamalıydı");
  await page
    .getByTestId("quick-template")
    .filter({ hasText: "Duman çayı" })
    .getByRole("button")
    .first()
    .click();
  await until("şablon tek tıkla CSV'ye", async () =>
    /,gider,25\.00,.*,Yeme-içme,.*Duman çayı/m.test(readFileSync(monthCsv(), "utf8")),
  );
  await page.screenshot({ path: join(OUT, "10b-sablon.png") });
  // Defter açılışta Hareketler'dedir; aylık sınır Kategoriler tablosunda.
  await page.getByTestId("ledger-tab").getByText("Kategoriler").click();
  const marketRow = page.getByTestId("ledger-row").filter({ hasText: "Market" });
  await marketRow.getByTestId("budget-cell").click();
  await page.getByTestId("budget-input").fill("7.500");
  await page.getByTestId("budget-input").press("Enter");
  await until("bütçe yazıldı", async () =>
    /Market: "7500\.00"/.test(readFileSync(join(dataDir, "scrye.yaml"), "utf8")),
  );
  await page.screenshot({ path: join(OUT, "11-defter-ay.png"), fullPage: true });
  await page.getByTestId("ledger-mode").getByText("Yıl").click();
  await page.getByTestId("ledger-year").waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "12-defter-yil.png"), fullPage: true });
  await page.getByTestId("nav-items").click();
  await page
    .getByTestId("group-subscription")
    .getByText("Müzik aboneliği")
    .waitFor({ timeout: STEP_TIMEOUT });
  await page
    .getByTestId("group-subscription")
    .getByText("Duman aboneliği")
    .waitFor({ timeout: STEP_TIMEOUT });
  await page
    .getByTestId("card-installments")
    .getByText("Duman taksidi")
    .waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "13-duzenli.png"), fullPage: true });
  ok(
    "Defter: hızlı giriş CSV'ye yazdı ve bugün listesinde; ☆ şablonu scrye.yaml'a, çipe tek tık CSV'ye; Market sınırı scrye.yaml'a; yıl tablosu açıldı; Düzenli'de abonelikler ve kart taksiti",
  );

  // 13. Faz 12: tampon eşiği, dönem takvimi (15-14), bakiye eşitleme.
  const yamlText = () => readFileSync(join(dataDir, "scrye.yaml"), "utf8");
  await page.getByTestId("nav-settings").click();
  await page.getByTestId("set-buffer").fill("2.000");
  await page.getByTestId("set-buffer").press("Enter");
  await until("tampon yazıldı", async () => /tampon: "2000\.00"/.test(yamlText()));
  await page.getByTestId("nav-almanac").click();
  await page.getByTestId("range-add").click();
  await page.getByTestId("range-name").fill("Maaş dönemi");
  await page.getByTestId("range-day").fill("15");
  await page.getByTestId("range-save").click();
  await until("takvim yazıldı", async () =>
    /takvimler:\n {2}- \{ad: Maaş dönemi, tur: aylik, gun: 15\}/.test(yamlText()),
  );
  const range = page.getByTestId("range-calendar");
  await range.getByText("Maaş dönemi").waitFor({ timeout: STEP_TIMEOUT });
  const first = (await range.getByTestId("range-period").textContent()) ?? "";
  if (!/^15 \S+( \d{4})? – 14 \S+/.test(first))
    throw new Error(`dönem metni beklenmedik: ${first}`);
  await range.getByTestId("range-next").click();
  await until("sonraki dönem", async () => {
    const next = (await range.getByTestId("range-period").textContent()) ?? "";
    return next !== first && /^15 /.test(next);
  });
  await range.getByRole("button", { name: "Bu dönem" }).click();
  await range.getByTestId("range-summary").waitFor({ timeout: STEP_TIMEOUT });
  await range.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(OUT, "14-donem-takvimi.png"), fullPage: true });
  await page.getByTestId("reconcile-open").click();
  await page.getByTestId("reconcile-actual").fill("123.456,78");
  await page
    .getByTestId("reconcile-result")
    .getByText(/olarak eklenecek/)
    .waitFor({ timeout: STEP_TIMEOUT });
  await page.screenshot({ path: join(OUT, "15-bakiye-esitle.png") });
  await page.getByTestId("reconcile-save").click();
  await until("eşitleme CSV", async () => /Bakiye eşitleme/.test(readFileSync(monthCsv(), "utf8")));
  await page.getByTestId("mirror").getByText("123.456,78").waitFor({ timeout: STEP_TIMEOUT });
  ok(
    "tampon scrye.yaml'a yazıldı; 15-14 dönem takvimi eklendi, gezildi, özeti çizildi; bakiye eşitleme farkı CSV'ye yazdı ve Takvim bakiyesi 123.456,78 oldu",
  );

  // 14. Faz 13: 12 ay tablosu dönem bazında (15 → 14), Ayarlar'da Yapay zekâ bölümü.
  await page.getByTestId("nav-ledger").click();
  await page.getByTestId("mode-ahead").click();
  await page.getByTestId("ahead-basis").getByText("Maaş dönemi").click();
  const firstRow = page.getByTestId("ahead-row").first();
  await until("dönem satırı", async () =>
    /^15 \S+ – 14 /.test((await firstRow.locator("th").textContent()) ?? ""),
  );
  await page.screenshot({ path: join(OUT, "16-12-donem.png"), fullPage: true });
  await page.getByTestId("ahead-basis").getByText("Ay başı").click();
  await until(
    "takvim ayına dönüş",
    async () => !/–/.test((await firstRow.locator("th").textContent()) ?? ""),
  );
  await page.getByTestId("nav-settings").click();
  await page.getByTestId("ai-key").waitFor({ timeout: STEP_TIMEOUT });
  await page.getByTestId("ai-key").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(OUT, "17-yapay-zeka.png") });
  // Yapay zekâ komutlarının pencere izni var mı: boş tarif ağa çıkmadan "prompt" döner;
  // izin eksikse Tauri başka bir hata verir (12-18 dersi).
  for (const cmd of ["ai_icon", "ai_icon_names"]) {
    const err = await page.evaluate(async (c) => {
      const w = window as unknown as {
        __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> };
      };
      try {
        await w.__TAURI_INTERNALS__.invoke(c, { prompt: " " });
        return "ok";
      } catch (e) {
        return String(e);
      }
    }, cmd);
    if (err !== "prompt") throw new Error(`${cmd} izni/doğrulaması beklenmedik: ${err}`);
  }
  ok(
    "12 ay tablosu Maaş dönemi'ne göre 15 → 14 satırlarıyla açıldı, ay başına döndü; Ayarlar'da yapay zekâ anahtarı bölümü, ai_icon ve ai_icon_names çağrılabiliyor",
  );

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

/** Başarısızlıkta teşhis: son sayfanın görüntüsü ve sayfa hataları. */
let lastPage: Page | undefined;
const pageErrors: string[] = [];

main()
  .then(() => {
    console.log(`\nDuman testi geçti (${results.length} adım). Ekran görüntüleri: ${OUT}`);
    process.exitCode = 0;
  })
  .catch((err) => {
    console.error(`\nDuman testi BAŞARISIZ: ${err instanceof Error ? err.message : err}`);
    for (const e of pageErrors.slice(-10)) console.error(`  sayfa hatası: ${e}`);
    process.exitCode = 1;
    return lastPage
      ?.screenshot({ path: join(OUT, "hata.png"), fullPage: true })
      .then(() => console.error(`  ekran görüntüsü: ${join(OUT, "hata.png")}`))
      .catch(() => {});
  })
  .finally(() => {
    stopApp();
    // WebView2 profili kapanıştan sonra kısa süre kilitli kalabilir.
    setTimeout(() => rmSync(work, { recursive: true, force: true, maxRetries: 5 }), 1500);
  });
