// Finds items that several screenshots show, so each is counted once.
//
// People scroll through their stash taking full-screen shots: neighbouring
// shots share rows, and the gear panel is in every one of them. Cells are
// grouped into panels (the stash, a container window, one gear slot), and two
// panels overlap when shifting one over the other makes their items line up.
//
// When unsure this leans towards "same item": missing a copy only hides an
// option, while counting one twice plans a sacrifice the user can't make.

import { cellKey, type CellKey } from "./owned-items";
import type { ScanCell, ScanImageResult } from "./types";

/** Cell edges this close, in pixels, are the same edge. */
const EDGE_PX = 4;
/** Offsets checked per pair of panels, most promising first. */
const MAX_OFFSETS = 6;
/** Different items that must line up before two scrolled panels are merged. */
const MIN_DISTINCT = 3;
/** Share of disagreeing cells tolerated, for items moved between shots. */
const MAX_CONFLICTS = 0.2;

interface PanelCell extends ScanCell {
  key: CellKey;
  /** What was recognised; empty string for an empty slot. */
  itemId: string;
}

interface Panel {
  cells: PanelCell[];
  items: PanelCell[];
}

const near = (a: number, b: number) => Math.abs(a - b) <= EDGE_PX;

/** Shared length of two ranges. */
const shared = (a: number, aSize: number, b: number, bSize: number) =>
  Math.min(a + aSize, b + bSize) - Math.max(a, b);

function touching(a: PanelCell, b: PanelCell): boolean {
  const sideBySide =
    (near(a.x + a.width, b.x) || near(b.x + b.width, a.x)) &&
    shared(a.y, a.height, b.y, b.height) > 2 * EDGE_PX;
  const stacked =
    (near(a.y + a.height, b.y) || near(b.y + b.height, a.y)) &&
    shared(a.x, a.width, b.x, b.width) > 2 * EDGE_PX;
  return sideBySide || stacked;
}

/** Groups a screenshot's cells into connected panels. */
function panelsOf(image: ScanImageResult, imageIndex: number): Panel[] {
  const left: PanelCell[] = image.cells.map((cell, index) => ({
    ...cell,
    key: cellKey(imageIndex, index),
    itemId: cell.empty ? "" : (cell.matches[0]?.itemId ?? ""),
  }));
  const panels: Panel[] = [];
  while (left.length) {
    const cells = [left.pop()!];
    for (let next = 0; next < cells.length; next++) {
      for (let i = left.length - 1; i >= 0; i--) {
        if (touching(cells[next], left[i])) cells.push(...left.splice(i, 1));
      }
    }
    const items = cells.filter((cell) => cell.itemId);
    if (items.length) panels.push({ cells, items });
  }
  return panels;
}

const sameSize = (a: ScanCell, b: ScanCell) =>
  a.slotsWide === b.slotsWide && a.slotsHigh === b.slotsHigh;

interface Offset {
  dx: number;
  dy: number;
}

/** Shifts that put items of `panel` on the same items of `other`. */
function likelyOffsets(panel: Panel, other: Panel): Offset[] {
  const votes = new Map<string, Offset & { count: number }>();
  for (const a of panel.items) {
    for (const b of other.items) {
      if (a.itemId !== b.itemId || !sameSize(a, b)) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const key = `${Math.round(dx / EDGE_PX)},${Math.round(dy / EDGE_PX)}`;
      const vote = votes.get(key);
      if (vote) vote.count++;
      else votes.set(key, { dx, dy, count: 1 });
    }
  }
  return [...votes.values()]
    .sort((a, b) => b.count - a.count || Math.abs(a.dy) - Math.abs(b.dy))
    .slice(0, MAX_OFFSETS);
}

/** The cells of `panel` that `other` shows as well, if the two overlap. */
function repeatedIn(panel: Panel, other: Panel): CellKey[] {
  let best: CellKey[] = [];
  let bestScore = 0;
  for (const { dx, dy } of likelyOffsets(panel, other)) {
    const matched: PanelCell[] = [];
    let conflicts = 0;
    for (const cell of panel.items) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      const under = other.cells.filter(
        (c) =>
          shared(x, cell.width, c.x, c.width) > 2 * EDGE_PX &&
          shared(y, cell.height, c.y, c.height) > 2 * EDGE_PX,
      );
      if (!under.length) continue;
      const same = under.some(
        (c) =>
          near(c.x, x) && near(c.y, y) && sameSize(c, cell) && c.itemId === cell.itemId,
      );
      if (same) matched.push(cell);
      else conflicts++;
    }

    // Gear slots and closed-in windows hold few items, but sit in the same
    // place in every shot. Anything that moved has to prove itself.
    const stayedPut =
      near(dx, 0) && near(dy, 0) && matched.length === panel.items.length;
    const distinct = new Set(matched.map((cell) => cell.itemId)).size;
    if (!stayedPut && distinct < MIN_DISTINCT) continue;
    if (conflicts > matched.length * MAX_CONFLICTS) continue;
    const score = matched.length - 2 * conflicts;
    if (score > bestScore) {
      best = matched.map((cell) => cell.key);
      bestScore = score;
    }
  }
  return best;
}

/** Cells showing an item that an earlier screenshot already shows. */
export function findRepeatedCells(images: ScanImageResult[]): Set<CellKey> {
  const repeated = new Set<CellKey>();
  if (images.length < 2) return repeated;
  const panels = images.map(panelsOf);
  for (let i = 1; i < images.length; i++) {
    for (let j = 0; j < i; j++) {
      // Shots at different sizes don't line up pixel by pixel.
      if (Math.abs(images[i].pitch - images[j].pitch) > 0.5) continue;
      for (const panel of panels[i]) {
        if (panel.items.every((cell) => repeated.has(cell.key))) continue;
        for (const other of panels[j]) {
          for (const key of repeatedIn(panel, other)) repeated.add(key);
        }
      }
    }
  }
  return repeated;
}
