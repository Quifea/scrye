/**
 * Sıfır dış istek: uygulama ağ üzerinden hiçbir yere bağlanmaz. Bu test üç şeyi denetler:
 *   1. Üretim CSP'si yalnız uygulamanın kendisine ve Tauri IPC'sine izin verir.
 *   2. Kaynak kodda ve index.html'de dış adres (http/https) yok; fetch/WebSocket/sendBeacon yok.
 *   3. Derlenmiş paket (dist/, varsa) dış adres içermez; fontlar pakette.
 * Telemetri yok: bağımlılık listesinde analitik/telemetri paketi yok.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

/** Dış sayılmayan adresler: SVG/XML ad alanları, yerel geliştirme sunucusu, Tauri IPC. */
const ALLOWED = [
  /^https?:\/\/www\.w3\.org\//,
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/,
  /^https?:\/\/ipc\.localhost/,
  /^https?:\/\/tauri\.localhost/,
  /^https?:\/\/react\.dev\//, // React'in hata mesajı bağlantısı (istek değil, metin)
  /^https?:\/\/reactjs\.org\//,
  /^https?:\/\/tailwindcss\.com$/, // CSS lisans yorumu
  /^https?:\/\/base-ui\.com\/production-error/, // hata mesajındaki bağlantı metni
];

function files(dir: string, exts: string[]): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, exts);
    return exts.some((e) => name.endsWith(e)) ? [path] : [];
  });
}

function externalUrls(text: string): string[] {
  const urls = text.match(/https?:\/\/[^\s"'`)<>\]]+/g) ?? [];
  return urls.filter((u) => !ALLOWED.some((re) => re.test(u)));
}

describe("sıfır dış istek", () => {
  it("üretim CSP'si yalnız self ve IPC", () => {
    const conf = JSON.parse(readFileSync(join(ROOT, "src-tauri/tauri.conf.json"), "utf8")) as {
      app: { security: { csp: string } };
    };
    const csp = conf.app.security.csp;
    const directives = Object.fromEntries(
      csp.split(";").map((d) => {
        const [name, ...values] = d.trim().split(/\s+/);
        return [name!, values];
      }),
    );
    expect(directives["default-src"]).toEqual(["'self'"]);
    expect(directives["font-src"]).toEqual(["'self'"]);
    expect(directives["connect-src"]).toEqual(["ipc:", "http://ipc.localhost"]);
    expect(csp).not.toMatch(/\*|https:(?!\/\/)|unsafe-eval/);
  });

  it("kaynak kodda dış adres ve ağ çağrısı yok", () => {
    const sources = [
      ...files(join(ROOT, "src"), [".ts", ".tsx", ".css"]).filter((f) => !/\.test\.tsx?$/.test(f)),
      join(ROOT, "index.html"),
    ];
    expect(sources.length).toBeGreaterThan(20);
    const found: string[] = [];
    for (const f of sources) {
      const text = readFileSync(f, "utf8");
      for (const u of externalUrls(text)) found.push(`${f}: ${u}`);
      if (/\bfetch\(|new WebSocket\(|sendBeacon\(|new EventSource\(|XMLHttpRequest/.test(text)) {
        found.push(`${f}: ağ çağrısı`);
      }
    }
    expect(found).toEqual([]);
  });

  it("fontlar pakette, telemetri paketi yok", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const deps = Object.keys(pkg.dependencies);
    expect(deps.some((d) => d.startsWith("@fontsource"))).toBe(true);
    expect(
      deps.filter((d) => /analytics|sentry|posthog|mixpanel|telemetry|segment/i.test(d)),
    ).toEqual([]);
  });

  it.skipIf(!existsSync(join(ROOT, "dist")))("derlenmiş paket dış adres içermez", () => {
    const found: string[] = [];
    for (const f of files(join(ROOT, "dist"), [".js", ".css", ".html"])) {
      for (const u of externalUrls(readFileSync(f, "utf8"))) found.push(`${f}: ${u}`);
    }
    expect(found).toEqual([]);
  });
});
