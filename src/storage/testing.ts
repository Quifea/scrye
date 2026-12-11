/** Test yardımcısı: diskteki örnek klasörü belleğe alır. Yalnız testlerde kullanılır. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { MemoryAdapter } from "./adapter";

export const SAMPLE_DIR = join(import.meta.dirname, "..", "..", "examples", "ornek-veri");

export function readFolder(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else out[relative(dir, full).split(sep).join("/")] = readFileSync(full, "utf8");
    }
  };
  walk(dir);
  return out;
}

export function sampleAdapter(): MemoryAdapter {
  return new MemoryAdapter(readFolder(SAMPLE_DIR));
}
