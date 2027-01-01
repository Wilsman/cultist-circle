import { describe, expect, it } from "vitest";

import { findRepeatedCells } from "@/lib/stash-scan/overlaps";
import type { ScanCell, ScanImageResult } from "@/lib/stash-scan/types";

const PITCH = 63;

/** One screenshot: each panel is rows of item ids ("" = empty slot). */
function shot(...panels: Array<{ x: number; y: number; rows: string[][] }>): ScanImageResult {
  const cells = panels.flatMap(({ x, y, rows }) =>
    rows.flatMap((row, j) =>
      row.map(
        (itemId, i): ScanCell => ({
          x: x + i * PITCH,
          y: y + j * PITCH,
          width: PITCH + 1,
          height: PITCH + 1,
          slotsWide: 1,
          slotsHigh: 1,
          empty: !itemId,
          confidence: "high",
          matches: itemId
            ? [{ itemId, shortName: itemId, rotated: false, score: 1 }]
            : [],
        }),
      ),
    ),
  );
  return { width: 1920, height: 1080, pitch: PITCH, cells };
}

const STASH = [
  ["a", "b", "c"],
  ["d", "e", ""],
  ["f", "a", "g"],
  ["h", "i", "j"],
  ["k", "l", "m"],
];

describe("findRepeatedCells", () => {
  it("counts rows shared by two scrolled shots once", () => {
    const repeated = findRepeatedCells([
      shot({ x: 1000, y: 80, rows: STASH.slice(0, 4) }),
      shot({ x: 1000, y: 97, rows: STASH.slice(2) }),
    ]);
    // Rows f-a-g and h-i-j of the second shot.
    expect([...repeated].sort()).toEqual(["1:0", "1:1", "1:2", "1:3", "1:4", "1:5"]);
  });

  it("counts a gear slot that stays on screen once while the stash scrolls", () => {
    const repeated = findRepeatedCells([
      shot({ x: 100, y: 200, rows: [["armour"]] }, { x: 1000, y: 80, rows: STASH.slice(0, 2) }),
      shot({ x: 100, y: 200, rows: [["armour"]] }, { x: 1000, y: 80, rows: STASH.slice(3) }),
    ]);
    expect([...repeated]).toEqual(["1:0"]);
  });

  it("keeps the same items when they are in different containers", () => {
    const repeated = findRepeatedCells([
      shot({ x: 400, y: 300, rows: [["bolts", "bolts", "nuts"]] }),
      shot({ x: 900, y: 500, rows: [["bolts", "bolts", "nuts"]] }),
    ]);
    expect(repeated.size).toBe(0);
  });

  it("finds nothing in a single screenshot", () => {
    expect(findRepeatedCells([shot({ x: 0, y: 0, rows: STASH })]).size).toBe(0);
  });
});
