// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  FESTIVE_BULBS,
  SNOWFLAKES,
  buildSnowSheets,
  DRIFT_HEIGHT,
  isChristmasSeason,
  panelSnow,
} from "@/lib/christmas";

describe("isChristmasSeason", () => {
  it("is on from 1 December to 7 January", () => {
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 25))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 7, 23, 59))).toBe(true);
  });

  it("is off outside the season", () => {
    expect(isChristmasSeason(new Date(2026, 10, 30))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 0, 8))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 9, 31))).toBe(false);
  });
});

describe("decoration layout", () => {
  it("keeps every bulb and flake inside the header", () => {
    for (const bulb of FESTIVE_BULBS) {
      expect(bulb.x).toBeGreaterThan(0);
      expect(bulb.x).toBeLessThan(100);
    }
    for (const flake of SNOWFLAKES) {
      expect(flake.x).toBeGreaterThanOrEqual(0);
      expect(flake.x).toBeLessThan(100);
      expect(flake.delay).toBeLessThanOrEqual(0);
    }
  });

  it("keeps panel snow within the panel width and its own height", () => {
    for (const width of [320, 400, 828]) {
      const { snow, icicles } = panelSnow(width, 3);
      const numbers = (snow + icicles).match(/-?[\d.]+/g)!.map(Number);
      numbers.forEach((n, i) => {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(i % 2 ? DRIFT_HEIGHT : width);
      });
    }
  });

  it("builds valid snow tiles sized to match their loop", () => {
    for (const sheet of buildSnowSheets()) {
      const svg = decodeURIComponent(
        sheet.image.slice('url("data:image/svg+xml,'.length, -2),
      );
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      expect(doc.querySelector("parsererror")).toBeNull();
      expect(doc.documentElement.getAttribute("height")).toBe(
        String(sheet.height),
      );
      expect(doc.querySelectorAll("circle").length).toBeGreaterThan(0);
    }
  });
});
