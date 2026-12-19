/**
 * Verify the frontend's production CSP, check source and build output for external URLs,
 * and check that fonts are bundled and telemetry dependencies are absent.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

/** Allow SVG/XML namespaces, local development, Tauri IPC, and inert library links. */
const ALLOWED = [
  /^https?:\/\/www\.w3\.org\//,
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/,
  /^https?:\/\/ipc\.localhost/,
  /^https?:\/\/tauri\.localhost/,
  /^https?:\/\/react\.dev\//, // Link in a React error message
  /^https?:\/\/reactjs\.org\//,
  /^https?:\/\/tailwindcss\.com$/, // CSS license comment
  /^https?:\/\/base-ui\.com\/production-error/, // Link in a Base UI error message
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

describe("frontend network isolation", () => {
  it("limits the production CSP to self and Tauri IPC", () => {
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

  it("keeps external URLs and network calls out of frontend source", () => {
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

  it("bundles fonts and excludes telemetry dependencies", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const deps = Object.keys(pkg.dependencies);
    expect(deps.some((d) => d.startsWith("@fontsource"))).toBe(true);
    expect(
      deps.filter((d) => /analytics|sentry|posthog|mixpanel|telemetry|segment/i.test(d)),
    ).toEqual([]);
  });

  it.skipIf(!existsSync(join(ROOT, "dist")))("keeps external URLs out of the build", () => {
    const found: string[] = [];
    for (const f of files(join(ROOT, "dist"), [".js", ".css", ".html"])) {
      for (const u of externalUrls(readFileSync(f, "utf8"))) found.push(`${f}: ${u}`);
    }
    expect(found).toEqual([]);
  });
});
