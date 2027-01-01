// @vitest-environment node
import { describe, expect, it } from "vitest";

import { cellFeatures } from "@/lib/stash-scan/features";
import type { RgbImage } from "@/lib/stash-scan/grid";
import { decodeIndex, encodeIndex } from "@/lib/stash-scan/index-file";
import { buildIconIndex, matchCell } from "@/lib/stash-scan/matcher";
import { scanImage } from "@/lib/stash-scan/scan";

const SLOT = 63;
const NAME_BAND = 13;

function blank(width: number, height: number): RgbImage {
  return { data: new Uint8Array(width * height * 3).fill(22), width, height };
}

function paint(image: RgbImage, x: number, y: number, value: number): void {
  image.data.fill(value, (y * image.width + x) * 3, (y * image.width + x) * 3 + 3);
}

/** A made-up icon: `art` picks the blocks drawn, `name` the white label. */
function icon(art: number, name: number, slotsWide = 1): RgbImage {
  const image = blank(slotsWide * SLOT + 1, SLOT + 1);
  const noise = (seed: number, x: number, y: number) =>
    Math.abs(Math.sin(seed * 91.7 + x * 12.9 + y * 78.2) * 43758.5) % 1;
  for (let y = NAME_BAND + 3; y < SLOT - 16; y++) {
    for (let x = 4; x < image.width - 4; x++) {
      paint(image, x, y, 30 + Math.floor(noise(art, x >> 3, y >> 3) * 190));
    }
  }
  for (let y = 3; y < NAME_BAND - 1; y++) {
    for (let x = image.width - 40; x < image.width - 3; x++) {
      if (noise(name, x >> 1, y >> 1) > 0.5) paint(image, x, y, 235);
    }
  }
  return image;
}

const index = buildIconIndex([
  { id: "one", shortName: "One", width: 1, height: 1, grid: icon(1, 1) },
  { id: "two", shortName: "Two", width: 1, height: 1, grid: icon(2, 2) },
  { id: "twin", shortName: "Twin", width: 1, height: 1, grid: icon(2, 3) },
  { id: "wide", shortName: "Wide", width: 2, height: 1, grid: icon(4, 4, 2) },
]);

const match = (image: RgbImage, using = index) =>
  matchCell(cellFeatures(image, 0, 0, image.width, image.height, 1, 1), using);

describe("matchCell", () => {
  it("trusts unmistakable artwork over a name that reads like another item", () => {
    const result = match(icon(1, 2));
    expect(result.matches[0].itemId).toBe("one");
    expect(result.margin).toBeGreaterThan(0.1);
  });

  it("still tells look-alikes apart by their name", () => {
    expect(match(icon(2, 2)).matches[0].itemId).toBe("two");
    expect(match(icon(2, 3)).matches[0].itemId).toBe("twin");
  });
});

describe("decodeIndex", () => {
  it("reads an index that sits anywhere in a plain byte array", () => {
    const file = encodeIndex(index, {
      featureVersion: 1,
      catalogHash: "test",
      builtAt: "",
      items: 4,
      complete: true,
    });
    const padded = new Uint8Array(file.length + 5);
    padded.set(file, 5);
    const decoded = decodeIndex(padded.subarray(5))!;
    expect(decoded.index.size).toBe(index.size);
    expect(match(icon(1, 1), decoded.index).matches[0].itemId).toBe("one");
  });
});

describe("scanImage", () => {
  it("splits a cell by itself when the line between two items was missed", async () => {
    const columns = 6;
    const rows = 4;
    const margin = 20;
    const image = blank(margin * 2 + columns * SLOT + 1, margin * 2 + rows * SLOT + 1);
    const place = (source: RgbImage, column: number, row: number) => {
      for (let y = 0; y < source.height; y++) {
        for (let x = 0; x < source.width; x++) {
          const value = source.data[(y * source.width + x) * 3];
          paint(image, margin + column * SLOT + x, margin + row * SLOT + y, value);
        }
      }
    };
    place(icon(1, 1), 2, 1);
    place(icon(2, 2), 3, 1);
    for (let y = 0; y <= rows * SLOT; y++) {
      for (let x = 0; x <= columns * SLOT; x++) {
        const row = Math.floor(y / SLOT);
        // No line between the two items in row 1.
        if (x === 3 * SLOT && row === 1 && y % SLOT) continue;
        if (x % SLOT === 0 || y % SLOT === 0) paint(image, margin + x, margin + y, 80);
      }
    }
    const { cells } = await scanImage(image, index);
    const found = cells.filter((cell) => !cell.empty);
    expect(found.map((cell) => cell.matches[0].itemId)).toEqual(["one", "two"]);
    expect(found.every((cell) => cell.slotsWide === 1)).toBe(true);
  });
});
