// What the scan page does with a plan: step to another one, and say where each
// item of it is in the screenshots.

import type { SacrificePlan } from "./optimize";
import type { CellKey, DisplayCell } from "./owned-items";

/** The same items always give the same key, whatever their order. */
export function comboKey(plan: SacrificePlan): string {
  return JSON.stringify(
    plan.picks.map(({ key, count }) => `${count}x${key}`).sort(),
  );
}

/**
 * Items to leave out to get a combo that wasn't shown yet, or null when there
 * is none. Prefers a completely different combo; small stashes rarely have
 * one, so then it swaps a single item.
 */
export function avoidForNextCombo({
  seen,
  shown,
  planWithout,
}: {
  /** Items of every combo shown so far, the current one included. */
  seen: ReadonlySet<string>;
  /** `comboKey` of every combo shown so far. */
  shown: ReadonlySet<string>;
  planWithout: (avoid: ReadonlySet<string>) => SacrificePlan | null;
}): ReadonlySet<string> | null {
  if (planWithout(seen)) return seen;

  let best: { avoid: ReadonlySet<string>; cost: number } | null = null;
  // Leaving out an item the cheapest combo doesn't use changes nothing.
  for (const { key } of planWithout(new Set())?.picks ?? []) {
    const avoid = new Set([key]);
    const plan = planWithout(avoid);
    if (!plan || shown.has(comboKey(plan))) continue;
    if (!best || plan.totalCost < best.cost)
      best = { avoid, cost: plan.totalCost };
  }
  return best?.avoid ?? null;
}

/** One item to put in the circle, and the cell it is in. */
export interface PlacedItem {
  itemId: string;
  cell: DisplayCell;
}

/**
 * Picks which copies to use. Sure matches first, then copies in screenshots
 * the plan already needs, so there are as few places to look as possible.
 * Sorted the way people look: by screenshot, top to bottom, copies together.
 */
export function placeItems(
  plan: SacrificePlan,
  groups: ReadonlyArray<{ itemId: string; cells: readonly CellKey[] }>,
  cellsByKey: ReadonlyMap<CellKey, DisplayCell>,
  unsure: ReadonlySet<CellKey>,
): PlacedItem[] {
  const copies = new Map(
    groups.map((group) => [
      group.itemId,
      group.cells.flatMap((key) => cellsByKey.get(key) ?? []),
    ]),
  );
  const imagesOf = (itemId: string) =>
    new Set(copies.get(itemId)?.map((cell) => cell.imageIndex)).size;
  const placed: PlacedItem[] = [];
  const used = new Map<number, number>();

  // Items found in one screenshot only decide where to look for the others.
  const picks = [...plan.picks].sort(
    (a, b) => imagesOf(a.key) - imagesOf(b.key),
  );
  for (const { key: itemId, count } of picks) {
    const left = [...(copies.get(itemId) ?? [])];
    for (let i = 0; i < count && left.length; i++) {
      const score = (cell: DisplayCell) =>
        (unsure.has(cell.key) ? 0 : 1_000_000) +
        (used.get(cell.imageIndex) ?? 0) * 1_000 +
        left.filter((other) => other.imageIndex === cell.imageIndex).length;
      const cell = left.reduce((best, next) =>
        score(next) > score(best) ? next : best,
      );
      left.splice(left.indexOf(cell), 1);
      used.set(cell.imageIndex, (used.get(cell.imageIndex) ?? 0) + 1);
      placed.push({ itemId, cell });
    }
  }
  placed.sort(
    (a, b) =>
      a.cell.imageIndex - b.cell.imageIndex ||
      a.cell.y - b.cell.y ||
      a.cell.x - b.cell.x,
  );
  // Copies of one item in the same screenshot stay together.
  const kind = ({ itemId, cell }: PlacedItem) => `${cell.imageIndex}:${itemId}`;
  const kinds = [...new Set(placed.map(kind))];
  return placed.sort((a, b) => kinds.indexOf(kind(a)) - kinds.indexOf(kind(b)));
}
