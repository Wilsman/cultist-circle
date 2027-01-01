// Screenshot scan pipeline: grid detection, then matching every cell.

import { cellFeatures } from "./features";
import { BASE_SLOT_PX, detectGrid, type RgbImage } from "./grid";
import { matchCell, type IconIndex } from "./matcher";
import { splitCellRects, splitOptions } from "./owned-items";
import type { ScanCell, ScanConfidence, ScanImageResult, ScanRect } from "./types";

/** Scores from the matcher's calibration on sample screenshots. */
const HIGH_SCORE = 0.72;
const HIGH_MARGIN = 0.08;
const LOW_SCORE = 0.5;
/** A lower score is still safe when nothing else comes close. */
const CLEAR_SCORE = 0.55;
const CLEAR_MARGIN = 0.1;
/** How much better the parts of a cell must match to split it unasked. */
const SPLIT_GAIN = 0.1;
/** Height of the quick-use bar and menu below the inventory, at 1080p. */
const BOTTOM_BAR_PX = 125;

function confidenceOf(score: number, margin: number): ScanConfidence {
  if (score >= HIGH_SCORE && margin >= HIGH_MARGIN) return "high";
  if (score >= CLEAR_SCORE && margin >= CLEAR_MARGIN) return "high";
  if (score < LOW_SCORE) return "low";
  return "medium";
}

/** Keeps a web server responsive. Browsers scan in a worker and need no break. */
const yieldToEventLoop = () =>
  typeof setImmediate === "function"
    ? new Promise<void>((resolve) => setImmediate(resolve))
    : undefined;

/** Matches one cell rectangle of an already decoded screenshot. */
function matchRect(image: RgbImage, rect: ScanRect, index: IconIndex): ScanCell {
  const features = cellFeatures(
    image,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    rect.slotsWide,
    rect.slotsHigh,
  );
  const result = matchCell(features, index);
  const best = result.matches[0];
  return {
    ...rect,
    empty: result.empty,
    confidence: best ? confidenceOf(best.score, result.margin) : "low",
    matches: result.matches.map((m) => ({
      itemId: m.itemId,
      shortName: m.shortName,
      rotated: m.rotated,
      score: Math.round(m.score * 1000) / 1000,
    })),
  };
}

/**
 * Matches a detected cell. When nothing fits and it spans several slots, the
 * border between two items was probably missed, so try it in equal parts.
 */
function matchDetected(image: RgbImage, rect: ScanRect, index: IconIndex): ScanCell[] {
  const whole = matchRect(image, rect, index);
  if (whole.empty || whole.confidence !== "low") return [whole];

  let best: ScanCell[] = [whole];
  let bestScore = (whole.matches[0]?.score ?? 0) + SPLIT_GAIN;
  for (const { direction, count } of splitOptions(rect)) {
    const parts = splitCellRects(whole, direction, count).map((part) =>
      matchRect(image, part, index),
    );
    const items = parts.filter((part) => !part.empty);
    if (!items.length || items.some((part) => part.confidence === "low")) continue;
    const weakest = Math.min(...items.map((part) => part.matches[0].score));
    if (weakest > bestScore) {
      best = parts;
      bestScore = weakest;
    }
  }
  return best;
}

/**
 * The quick-use bar repeats items that are already in the rig or pockets.
 * Only full-screen shots have it, and there its place is fixed.
 */
function aboveBottomBar(image: RgbImage, pitch: number): (rect: ScanRect) => boolean {
  const scale = Math.min(image.width / 1920, image.height / 1080);
  if (Math.abs(pitch - BASE_SLOT_PX * scale) > 0.5) return () => true;
  const limit = image.height - BOTTOM_BAR_PX * scale;
  return (rect) => rect.y < limit;
}

/**
 * Matches the given rectangles instead of detecting the grid. Used when a
 * detected cell turns out to hold more than one item and is split by hand.
 */
export async function scanRects(
  image: RgbImage,
  rects: ScanRect[],
  index: IconIndex,
): Promise<ScanImageResult> {
  const cells: ScanCell[] = [];
  for (const rect of rects) {
    cells.push(matchRect(image, rect, index));
    await yieldToEventLoop();
  }
  return { width: image.width, height: image.height, pitch: 0, cells };
}

/**
 * Scans one decoded screenshot. Matching is CPU-bound, so the event loop is
 * handed back between cells to keep the web server responsive.
 */
export async function scanImage(
  image: RgbImage,
  index: IconIndex,
): Promise<ScanImageResult> {
  const grid = detectGrid(image);
  const cells: ScanCell[] = [];

  for (const cell of grid.cells.filter(aboveBottomBar(image, grid.pitch))) {
    cells.push(...matchDetected(image, cell, index));
    await yieldToEventLoop();
  }

  return {
    width: image.width,
    height: image.height,
    pitch: grid.pitch,
    cells,
  };
}
