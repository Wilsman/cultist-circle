import { describe, expect, it } from "vitest";

import { planFromMarket, type MarketCandidate } from "@/lib/market-planner";
import { nextCombo, type RerollMemory } from "@/lib/reroll";

// Each item clears the goal alone, so every combo is one item, cheapest first.
const candidates: MarketCandidate[] = ["a", "b", "c", "d"].map((id, i) => ({
  id,
  baseValue: 400_000,
  cost: 10_000 * (i + 1),
}));

function roller(pool: MarketCandidate[]) {
  let memory: RerollMemory | null = null;
  let currentIds: string[] = [];
  return (goal = "400k") => {
    const result = nextCombo({
      goal,
      memory,
      currentIds,
      planWithout: (avoid) =>
        planFromMarket({
          candidates: pool,
          remaining: 400_000,
          slots: 5,
          avoid,
        }),
      idsOf: (plan) => plan.ids,
    });
    memory = result.memory;
    currentIds = result.plan?.ids ?? [];
    return { ids: currentIds.join(), isOnlyCombo: result.isOnlyCombo };
  };
}

describe("nextCombo", () => {
  it("shows a new combo on every re-roll, then starts over", () => {
    const roll = roller(candidates);

    const shown = Array.from({ length: 6 }, () => roll());

    expect(shown.map((combo) => combo.ids)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "a",
      "b",
    ]);
    expect(shown.some((combo) => combo.isOnlyCombo)).toBe(false);
  });

  it("forgets earlier combos when the goal changes", () => {
    const roll = roller(candidates);
    roll();
    roll();
    expect(roll().ids).toBe("c");

    // Only the combo on screen is left out.
    expect(roll("350k").ids).toBe("a");
  });

  it("says so when there is no other combo", () => {
    const roll = roller(candidates.slice(0, 1));

    expect(roll()).toEqual({ ids: "a", isOnlyCombo: false });
    expect(roll()).toEqual({ ids: "a", isOnlyCombo: true });
  });

  it("returns nothing when no combo reaches the goal", () => {
    expect(roller([])()).toEqual({ ids: "", isOnlyCombo: false });
  });
});
