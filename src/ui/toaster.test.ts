import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Desktop package", () => {
  // Tauri's release CSP blocks runtime styles without a nonce, so Sonner's styles must
  // ship in the compiled CSS.
  it("Includes toast styles in compiled CSS when dist exists", () => {
    const dir = join(import.meta.dirname, "..", "..", "dist", "assets");
    if (!existsSync(dir)) return;
    const css = readdirSync(dir)
      .filter((n) => n.endsWith(".css"))
      .map((n) => readFileSync(join(dir, n), "utf8"))
      .join("\n");
    expect(css).toContain("[data-sonner-toaster]");
  });
});
