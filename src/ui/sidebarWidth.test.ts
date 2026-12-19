import { describe, expect, it } from "vitest";
import {
  SIDEBAR_DEFAULT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  readSidebarWidth,
  resizeSidebar,
  stepSidebar,
} from "./sidebarWidth";

describe("readSidebarWidth", () => {
  it("Uses the default for missing or invalid values", () => {
    expect(readSidebarWidth(null)).toBe(SIDEBAR_DEFAULT);
    expect(readSidebarWidth("abc")).toBe(SIDEBAR_DEFAULT);
    expect(readSidebarWidth("-5")).toBe(SIDEBAR_DEFAULT);
  });
  it("Clamps saved widths to the supported range", () => {
    expect(readSidebarWidth("300")).toBe(300);
    expect(readSidebarWidth("50")).toBe(SIDEBAR_MIN);
    expect(readSidebarWidth("9999")).toBe(SIDEBAR_MAX);
  });
});

describe("resizeSidebar", () => {
  it("Collapses to icons below the threshold and remembers the expanded width", () => {
    expect(resizeSidebar(100, 300)).toEqual({ narrow: true, width: 300 });
  });
  it("Clamps widths above the collapse threshold to the expanded minimum", () => {
    expect(resizeSidebar(170, 300)).toEqual({ narrow: false, width: SIDEBAR_MIN });
  });
  it("Clamps to the maximum width", () => {
    expect(resizeSidebar(500, 300)).toEqual({ narrow: false, width: SIDEBAR_MAX });
    expect(resizeSidebar(280.6, 300)).toEqual({ narrow: false, width: 281 });
  });
});

describe("stepSidebar", () => {
  it("Changes the width by 16 pixels with arrow keys", () => {
    expect(stepSidebar("ArrowRight", { narrow: false, width: 248 })).toEqual({
      narrow: false,
      width: 264,
    });
    expect(stepSidebar("ArrowLeft", { narrow: false, width: 248 })).toEqual({
      narrow: false,
      width: 232,
    });
  });
  it("Collapses with Left at minimum width and expands with Right in icon mode", () => {
    expect(stepSidebar("ArrowLeft", { narrow: false, width: SIDEBAR_MIN })).toEqual({
      narrow: true,
      width: SIDEBAR_MIN,
    });
    expect(stepSidebar("ArrowRight", { narrow: true, width: 300 })).toEqual({
      narrow: false,
      width: 300,
    });
    expect(stepSidebar("ArrowLeft", { narrow: true, width: 300 })).toBeNull();
  });
  it("Handles Home and End and ignores unrelated keys", () => {
    expect(stepSidebar("Home", { narrow: false, width: 300 })).toEqual({
      narrow: true,
      width: 300,
    });
    expect(stepSidebar("End", { narrow: false, width: 220 })).toEqual({
      narrow: false,
      width: SIDEBAR_MAX,
    });
    expect(stepSidebar("Enter", { narrow: false, width: 220 })).toBeNull();
  });
});
