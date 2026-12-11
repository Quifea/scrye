// Tasarım önizlemelerinin ekran görüntüsü: node design/shot.mjs <html> <png>
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const [html, png, w = "1366", h = "860"] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
page.on("pageerror", (e) => console.error("pageerror:", e.message));
await page.goto(pathToFileURL(resolve(html)).href, { waitUntil: "networkidle" });
await page.waitForTimeout(1600);
await page.screenshot({ path: png, fullPage: true });
await browser.close();
