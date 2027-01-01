import { describe, expect, it } from "vitest";

import {
  avoidForNextCombo,
  comboKey,
  placeItems,
} from "@/lib/stash-scan/combos";
import {
  planSacrifice,
  type OwnedItem,
  type SacrificePlan,
} from "@/lib/stash-scan/optimize";
import type { CellKey, DisplayCell } from "@/lib/stash-scan/owned-items";

const item = (key: string, baseValue: number, cost: number, count = 1): OwnedItem => ({
  key,
  baseValue,
  cost,
  count,
});

/** Presses "Another combo" until there is nothing new. */
function walk(owned: OwnedItem[], threshold: number, slots: number): string[] {
  const planWithout = (avoid: ReadonlySet<string>) =>
    planSacrifice(owned.filter((o) => !avoid.has(o.key)), threshold, slots);
  const shown: SacrificePlan[] = [planWithout(new Set())!];
  while (shown.length < 20) {
    const avoid = avoidForNextCombo({
      seen: new Set(shown.flatMap((plan) => plan.picks.map((pick) => pick.key))),
      shown: new Set(shown.map(comboKey)),
      planWithout,
    });
    if (!avoid) break;
    shown.push(planWithout(avoid)!);
  }
  return shown.map((plan) => plan.picks.map((pick) => pick.key).sort().join("+"));
}

describe("avoidForNextCombo", () => {
  it("offers completely different combos first, cheapest first", () => {
    const owned = [item("a", 100, 1), item("b", 100, 2), item("c", 100, 3)];
    expect(walk(owned, 100, 1)).toEqual(["a", "b", "c"]);
  });

  it("swaps one item when the stash has no completely different combo", () => {
    const owned = [item("big", 300, 1), item("x", 100, 1), item("y", 100, 2)];
    expect(walk(owned, 400, 2)).toEqual(["big+x", "big+y"]);
  });

  it("doesn't search once per item when it runs out of different combos", () => {
    const owned = Array.from({ length: 30 }, (_, i) => item(`i${i}`, 100, i + 1));
    let searches = 0;
    avoidForNextCombo({
      seen: new Set(owned.map((o) => o.key)),
      shown: new Set(),
      planWithout: (avoid) => {
        searches++;
        return planSacrifice(owned.filter((o) => !avoid.has(o.key)), 200, 2);
      },
    });
    expect(searches).toBeLessThan(6);
  });

  it("stops when there is only one combo", () => {
    expect(walk([item("a", 100, 1)], 100, 1)).toEqual(["a"]);
  });
});

describe("placeItems", () => {
  const cell = (key: CellKey, x = 0, y = 0): DisplayCell => ({
    key,
    imageIndex: Number(key.split(":")[0]),
    x,
    y,
    width: 10,
    height: 10,
    slotsWide: 1,
    slotsHigh: 1,
    empty: false,
    confidence: "high",
    matches: [],
  });
  const place = (
    picks: SacrificePlan["picks"],
    groups: Record<string, DisplayCell[]>,
    unsure: CellKey[] = [],
  ) =>
    placeItems(
      { picks, itemCount: 0, totalBaseValue: 0, totalCost: 0 },
      Object.entries(groups).map(([itemId, cells]) => ({
        itemId,
        cells: cells.map((c) => c.key),
      })),
      new Map(Object.values(groups).flat().map((c) => [c.key, c])),
      new Set(unsure),
    ).map(({ itemId, cell: { key } }) => `${itemId}@${key}`);

  it("takes copies from a screenshot the combo already needs", () => {
    expect(
      place([{ key: "common", count: 2 }, { key: "rare", count: 1 }], {
        common: [cell("0:0"), cell("1:0"), cell("2:0", 0, 5), cell("2:1", 5, 5)],
        rare: [cell("2:2", 0, 50)],
      }),
    ).toEqual(["common@2:0", "common@2:1", "rare@2:2"]);
  });

  it("keeps copies of one item together", () => {
    expect(
      place([{ key: "a", count: 2 }, { key: "b", count: 1 }], {
        a: [cell("0:0", 0, 0), cell("0:1", 0, 90)],
        b: [cell("0:2", 0, 50)],
      }),
    ).toEqual(["a@0:0", "a@0:1", "b@0:2"]);
  });

  it("uses a confirmed copy over a handier unsure one", () => {
    expect(
      place([{ key: "a", count: 1 }, { key: "b", count: 1 }], {
        a: [cell("0:0")],
        b: [cell("0:1"), cell("1:0")],
      }, ["0:1"]),
    ).toEqual(["a@0:0", "b@1:0"]);
  });
});
