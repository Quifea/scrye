import { describe, expect, it } from "vitest";
import { weekday } from "@/core";
import {
  canShiftMonth,
  clampDate,
  GRID_WEEKS,
  initialFocus,
  inRange,
  monthGrid,
  moveFocus,
  shiftFocusMonth,
} from "./calendar";

describe("monthGrid", () => {
  it("6 hafta × 7 gün, her satır pazartesi başlar", () => {
    const grid = monthGrid(2026, 12);
    expect(grid).toHaveLength(GRID_WEEKS);
    for (const week of grid) {
      expect(week).toHaveLength(7);
      expect(weekday(week[0]!)).toBe(1);
      expect(weekday(week[6]!)).toBe(7);
    }
  });

  it("Aralık 2026 salı başlar: önünde 30 Kasım pazartesi", () => {
    const grid = monthGrid(2026, 12);
    expect(grid[0]![0]).toBe("2026-11-30");
    expect(grid[0]![1]).toBe("2026-12-01");
    expect(grid[5]![6]).toBe("2027-01-10");
  });

  it("pazartesi başlayan ay ilk hücrede kendi 1'i ile başlar", () => {
    expect(monthGrid(2026, 6)[0]![0]).toBe("2026-06-01");
  });

  it("artık yıl şubatı ve yıl geçişi", () => {
    const flat = monthGrid(2028, 2).flat();
    expect(flat).toContain("2028-02-29");
    expect(monthGrid(2027, 1)[0]![0]).toBe("2026-12-28");
  });

  it("ardışık günlerdir, ayın bütün günlerini içerir", () => {
    const flat = monthGrid(2026, 3).flat();
    expect(flat).toHaveLength(42);
    for (let d = 1; d <= 31; d++) expect(flat).toContain(`2026-03-${String(d).padStart(2, "0")}`);
  });
});

describe("clampDate / inRange", () => {
  it("sınıra kırpar, sınır yoksa dokunmaz", () => {
    expect(clampDate("2026-12-20", undefined, "2026-12-13")).toBe("2026-12-13");
    expect(clampDate("2026-01-01", "2026-02-01")).toBe("2026-02-01");
    expect(clampDate("2026-05-05")).toBe("2026-05-05");
  });

  it("aralık uçları dahil", () => {
    expect(inRange("2026-12-13", "2026-12-01", "2026-12-13")).toBe(true);
    expect(inRange("2026-12-14", undefined, "2026-12-13")).toBe(false);
    expect(inRange("2026-11-30", "2026-12-01")).toBe(false);
  });
});

describe("initialFocus", () => {
  it("geçerli değer; değilse bugün; sınıra kırpılmış", () => {
    expect(initialFocus("2026-12-10", "2026-12-13")).toBe("2026-12-10");
    expect(initialFocus("", "2026-12-13")).toBe("2026-12-13");
    expect(initialFocus("2026-02-30", "2026-12-13")).toBe("2026-12-13");
    expect(initialFocus("2027-01-05", "2026-12-13", undefined, "2026-12-13")).toBe("2026-12-13");
  });
});

describe("moveFocus", () => {
  const D = "2026-12-10"; // perşembe

  it("oklar gün ve hafta, ay sınırını geçer", () => {
    expect(moveFocus(D, "ArrowLeft", false)).toBe("2026-12-09");
    expect(moveFocus(D, "ArrowRight", false)).toBe("2026-12-11");
    expect(moveFocus(D, "ArrowUp", false)).toBe("2026-12-03");
    expect(moveFocus(D, "ArrowDown", false)).toBe("2026-12-17");
    expect(moveFocus("2026-12-31", "ArrowRight", false)).toBe("2027-01-01");
  });

  it("Home/End haftanın pazartesisi/pazarı", () => {
    expect(moveFocus(D, "Home", false)).toBe("2026-12-07");
    expect(moveFocus(D, "End", false)).toBe("2026-12-13");
  });

  it("PageUp/PageDown ay, Shift ile yıl; ayda o gün yoksa son gün", () => {
    expect(moveFocus(D, "PageUp", false)).toBe("2026-11-10");
    expect(moveFocus(D, "PageDown", true)).toBe("2027-12-10");
    expect(moveFocus("2026-03-31", "PageUp", false)).toBe("2026-02-28");
  });

  it("sınıra kırpar; gezinme tuşu değilse null", () => {
    expect(moveFocus("2026-12-13", "ArrowRight", false, undefined, "2026-12-13")).toBe(
      "2026-12-13",
    );
    expect(moveFocus("2026-12-12", "ArrowDown", false, undefined, "2026-12-13")).toBe("2026-12-13");
    expect(moveFocus(D, "a", false)).toBeNull();
    expect(moveFocus(D, "Enter", false)).toBeNull();
  });
});

describe("ay okları", () => {
  it("odaktaki gün komşu aya taşınır ve kırpılır", () => {
    expect(shiftFocusMonth("2026-12-10", -1)).toBe("2026-11-10");
    expect(shiftFocusMonth("2026-11-20", 1, undefined, "2026-12-13")).toBe("2026-12-13");
  });

  it("o yönde seçilebilir gün yoksa kapalı", () => {
    expect(canShiftMonth("2026-12-10", 1, undefined, "2026-12-13")).toBe(false);
    expect(canShiftMonth("2026-11-10", 1, undefined, "2026-12-13")).toBe(true);
    expect(canShiftMonth("2026-12-10", -1, "2026-12-01")).toBe(false);
    expect(canShiftMonth("2026-12-10", -1)).toBe(true);
  });
});
