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
  it("builds six seven-day weeks starting on Monday", () => {
    const grid = monthGrid(2026, 12);
    expect(grid).toHaveLength(GRID_WEEKS);
    for (const week of grid) {
      expect(week).toHaveLength(7);
      expect(weekday(week[0]!)).toBe(1);
      expect(weekday(week[6]!)).toBe(7);
    }
  });

  it("starts December 2026 with Monday, November 30", () => {
    const grid = monthGrid(2026, 12);
    expect(grid[0]![0]).toBe("2026-11-30");
    expect(grid[0]![1]).toBe("2026-12-01");
    expect(grid[5]![6]).toBe("2027-01-10");
  });

  it("puts the first day in the first cell when it falls on a Monday", () => {
    expect(monthGrid(2026, 6)[0]![0]).toBe("2026-06-01");
  });

  it("handles February in a leap year and the year boundary", () => {
    const flat = monthGrid(2028, 2).flat();
    expect(flat).toContain("2028-02-29");
    expect(monthGrid(2027, 1)[0]![0]).toBe("2026-12-28");
  });

  it("includes every day of the month in a contiguous grid", () => {
    const flat = monthGrid(2026, 3).flat();
    expect(flat).toHaveLength(42);
    for (let d = 1; d <= 31; d++) expect(flat).toContain(`2026-03-${String(d).padStart(2, "0")}`);
  });
});

describe("clampDate / inRange", () => {
  it("clamps to supplied bounds and preserves values without bounds", () => {
    expect(clampDate("2026-12-20", undefined, "2026-12-13")).toBe("2026-12-13");
    expect(clampDate("2026-01-01", "2026-02-01")).toBe("2026-02-01");
    expect(clampDate("2026-05-05")).toBe("2026-05-05");
  });

  it("includes both range endpoints", () => {
    expect(inRange("2026-12-13", "2026-12-01", "2026-12-13")).toBe(true);
    expect(inRange("2026-12-14", undefined, "2026-12-13")).toBe(false);
    expect(inRange("2026-11-30", "2026-12-01")).toBe(false);
  });
});

describe("initialFocus", () => {
  it("clamps a valid value or falls back to today and clamps it", () => {
    expect(initialFocus("2026-12-10", "2026-12-13")).toBe("2026-12-10");
    expect(initialFocus("", "2026-12-13")).toBe("2026-12-13");
    expect(initialFocus("2026-02-30", "2026-12-13")).toBe("2026-12-13");
    expect(initialFocus("2027-01-05", "2026-12-13", undefined, "2026-12-13")).toBe("2026-12-13");
  });
});

describe("moveFocus", () => {
  const D = "2026-12-10"; // Thursday

  it("moves by day or week across month boundaries with arrow keys", () => {
    expect(moveFocus(D, "ArrowLeft", false)).toBe("2026-12-09");
    expect(moveFocus(D, "ArrowRight", false)).toBe("2026-12-11");
    expect(moveFocus(D, "ArrowUp", false)).toBe("2026-12-03");
    expect(moveFocus(D, "ArrowDown", false)).toBe("2026-12-17");
    expect(moveFocus("2026-12-31", "ArrowRight", false)).toBe("2027-01-01");
  });

  it("moves to Monday or Sunday with Home or End", () => {
    expect(moveFocus(D, "Home", false)).toBe("2026-12-07");
    expect(moveFocus(D, "End", false)).toBe("2026-12-13");
  });

  it("moves by month or, with Shift, by year and clamps to the last day if needed", () => {
    expect(moveFocus(D, "PageUp", false)).toBe("2026-11-10");
    expect(moveFocus(D, "PageDown", true)).toBe("2027-12-10");
    expect(moveFocus("2026-03-31", "PageUp", false)).toBe("2026-02-28");
  });

  it("clamps navigation to bounds and returns null for other keys", () => {
    expect(moveFocus("2026-12-13", "ArrowRight", false, undefined, "2026-12-13")).toBe(
      "2026-12-13",
    );
    expect(moveFocus("2026-12-12", "ArrowDown", false, undefined, "2026-12-13")).toBe("2026-12-13");
    expect(moveFocus(D, "a", false)).toBeNull();
    expect(moveFocus(D, "Enter", false)).toBeNull();
  });
});

describe("month navigation arrows", () => {
  it("moves the focused day into the adjacent month and clamps it", () => {
    expect(shiftFocusMonth("2026-12-10", -1)).toBe("2026-11-10");
    expect(shiftFocusMonth("2026-11-20", 1, undefined, "2026-12-13")).toBe("2026-12-13");
  });

  it("disables navigation when no selectable day exists in that direction", () => {
    expect(canShiftMonth("2026-12-10", 1, undefined, "2026-12-13")).toBe(false);
    expect(canShiftMonth("2026-11-10", 1, undefined, "2026-12-13")).toBe(true);
    expect(canShiftMonth("2026-12-10", -1, "2026-12-01")).toBe(false);
    expect(canShiftMonth("2026-12-10", -1)).toBe(true);
  });
});
