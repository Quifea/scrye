// Çalışan dev sunucusundan ekran görüntüsü: node design/shot-url.mjs <url> <png> [w] [h]
// ACT_FILE: görüntüden önce çalışacak modül (export default async (page) => {...}).
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const [url, png, w = "1366", h = "900"] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
page.on("pageerror", (e) => console.error("pageerror:", e.message));
page.on("console", (m) => m.type() === "error" && console.error("console:", m.text()));
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
if (process.env.ACT_FILE) {
  const { default: act } = await import(pathToFileURL(resolve(process.env.ACT_FILE)).href);
  await act(page);
  await page.waitForTimeout(700);
}
await page.screenshot({ path: png, fullPage: true });
await browser.close();
