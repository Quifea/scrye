import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("masaüstü paketi", () => {
  // Release CSP'si (Tauri nonce ekler) çalışma anında eklenen <style>'ı engeller; Sonner'ın
  // kuralları derlenmiş CSS dosyasında olmalı, yoksa bildirimler görünmez (12-18 hatası).
  it("bildirim stilleri derlenmiş CSS'te (dist/ varsa)", () => {
    const dir = join(import.meta.dirname, "..", "..", "dist", "assets");
    if (!existsSync(dir)) return;
    const css = readdirSync(dir)
      .filter((n) => n.endsWith(".css"))
      .map((n) => readFileSync(join(dir, n), "utf8"))
      .join("\n");
    expect(css).toContain("[data-sonner-toaster]");
  });
});
