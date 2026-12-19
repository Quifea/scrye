/**
 * A command can compile but fail at runtime if it is missing from the build-time list
 * or the window capability. Check that all three registrations agree.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "src-tauri");
const read = (p: string) => readFileSync(join(root, p), "utf8");

function handlerCommands(): string[] {
  const block = /generate_handler!\[([\s\S]*?)\]/.exec(read("src/lib.rs"))?.[1] ?? "";
  return [...block.matchAll(/(?:\w+::)*(\w+)\s*,?/g)].map((m) => m[1]!);
}

function manifestCommands(): string[] {
  const block = /const COMMANDS: &\[&str\] = &\[([\s\S]*?)\];/.exec(read("build.rs"))?.[1] ?? "";
  return [...block.matchAll(/"(\w+)"/g)].map((m) => m[1]!);
}

function capabilityCommands(): string[] {
  const cap = JSON.parse(read("capabilities/default.json")) as { permissions: unknown[] };
  return cap.permissions
    .filter((p): p is string => typeof p === "string" && p.startsWith("allow-"))
    .map((p) => p.slice("allow-".length).replaceAll("-", "_"));
}

describe("Tauri command registration", () => {
  it("registers the same commands in generate_handler!, build.rs, and capabilities", () => {
    const handlers = handlerCommands().sort();
    expect(handlers.length).toBeGreaterThan(10);
    expect(manifestCommands().sort()).toEqual(handlers);
    expect(capabilityCommands().sort()).toEqual(handlers);
  });
});
