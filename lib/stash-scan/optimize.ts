// Exact bounded knapsack in the browser. Prune only states dominated by a
// cheaper state with at least as much value, and states that can't become the
// answer any more; never bucket distinct totals.
export interface OwnedItem {
  key: string;
  count: number;
  baseValue: number;
  cost: number;
}
export interface SacrificePick {
  key: string;
  count: number;
}
export interface SacrificePlan {
  picks: SacrificePick[];
  itemCount: number;
  totalBaseValue: number;
  totalCost: number;
}
interface State {
  value: number;
  cost: number;
  previous?: State;
  pick?: SacrificePick;
}
function frontier(states: State[]): State[] {
  states.sort((a, b) => b.value - a.value || a.cost - b.cost);
  const kept: State[] = [];
  let cheapest = Infinity;
  let lastValue = Infinity;
  for (const state of states) {
    // Equal-cost alternatives may win the overshoot tie later.
    if (state.value !== lastValue && state.cost <= cheapest) {
      kept.push(state);
      cheapest = state.cost;
    }
    lastValue = state.value;
  }
  return kept;
}
function isUsable(item: OwnedItem): boolean {
  return (
    Number.isFinite(item.baseValue) &&
    item.baseValue > 0 &&
    Number.isFinite(item.cost) &&
    item.cost >= 0 &&
    Number.isFinite(item.count) &&
    item.count >= 1
  );
}
/** Cost of a decent plan, so the search can skip anything dearer. */
function costToBeat(
  items: OwnedItem[],
  threshold: number,
  slots: number,
): number {
  const byRate = [...items].sort(
    (a, b) => a.cost / a.baseValue - b.cost / b.baseValue,
  );
  let lowest = Infinity;
  for (let size = 1; size <= slots; size++) {
    let left = size;
    let cost = 0;
    for (const item of byRate) {
      // `size` of these always reach the threshold.
      if (item.baseValue * size < threshold) continue;
      const take = Math.min(left, Math.floor(item.count));
      cost += take * item.cost;
      left -= take;
      if (!left) break;
    }
    if (!left) lowest = Math.min(lowest, cost);
  }
  return lowest;
}
export function planSacrifice(
  owned: OwnedItem[],
  threshold: number,
  maxSlots: number,
): SacrificePlan | null {
  if (threshold <= 0)
    return { picks: [], itemCount: 0, totalBaseValue: 0, totalCost: 0 };
  if (!Number.isFinite(threshold) || !Number.isFinite(maxSlots)) return null;
  const slots = Math.max(0, Math.floor(maxSlots));
  if (!slots) return null;
  // Most valuable first: what is left soon can't fill the gap of a low state.
  const items = owned
    .filter(isUsable)
    .sort((a, b) => b.baseValue - a.baseValue || a.cost - b.cost);
  // The lowest cost per value among the items from each position on.
  const rateFrom = new Array<number>(items.length + 1).fill(Infinity);
  for (let i = items.length - 1; i >= 0; i--)
    rateFrom[i] = Math.min(items[i].cost / items[i].baseValue, rateFrom[i + 1]);
  // Rounding must never rule out a plan that costs exactly this.
  const withSlack = (cost: number) => cost + Math.abs(cost) * 1e-9;
  let limit = withSlack(costToBeat(items, threshold, slots));

  let states: State[][] = Array.from({ length: slots + 1 }, () => []);
  states[0] = [{ value: 0, cost: 0 }];
  let best: State | null = null;
  let bestCount = 0;
  items.forEach((item, index) => {
    const biggestLeft = items[index + 1]?.baseValue ?? 0;
    /** Whether the items after this one can still turn it into the answer. */
    const canWin = (value: number, cost: number, slotsLeft: number) => {
      const missing = threshold - value;
      return (
        missing <= slotsLeft * biggestLeft &&
        cost + missing * rateFrom[index + 1] <= limit
      );
    };
    const next = states.map((list, count) =>
      list.filter(({ value, cost }) => canWin(value, cost, slots - count)),
    );
    const most = Math.floor(item.count);
    for (let count = 0; count < slots; count++) {
      for (const previous of states[count]) {
        for (let take = 1; take <= Math.min(most, slots - count); take++) {
          const cost = previous.cost + take * item.cost;
          if (cost > limit) break;
          const value = previous.value + take * item.baseValue;
          const pick = { key: item.key, count: take };
          if (value >= threshold) {
            if (
              !best ||
              cost < best.cost ||
              (cost === best.cost && value < best.value)
            ) {
              best = { value, cost, previous, pick };
              bestCount = count + take;
              limit = Math.min(limit, withSlack(cost));
            }
            break;
          }
          if (canWin(value, cost, slots - count - take))
            next[count + take].push({ value, cost, previous, pick });
        }
      }
    }
    states = next.map(frontier);
  });
  const found = best as State | null;
  if (!found) return null;
  const picks: SacrificePick[] = [];
  for (let state: State | undefined = found; state?.pick; state = state.previous)
    picks.push(state.pick);
  picks.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return {
    picks,
    itemCount: bestCount,
    totalBaseValue: found.value,
    totalCost: found.cost,
  };
}

// Stops a hopeless search from freezing the page.
const MAX_FIT_STEPS = 1_000_000;

/**
 * The cheapest plan whose items also pass `fits`, or null when none does.
 * Adding an item must never turn a set that doesn't fit into one that does.
 */
export function planSacrificeThatFits(
  owned: OwnedItem[],
  threshold: number,
  maxSlots: number,
  fits: (keys: string[]) => boolean,
): SacrificePlan | null {
  const cheapest = planSacrifice(owned, threshold, maxSlots);
  if (!cheapest) return null;
  const keysOf = (picks: SacrificePick[]) =>
    picks.flatMap(({ key, count }) => Array<string>(count).fill(key));
  if (fits(keysOf(cheapest.picks))) return cheapest;

  // Best value for money first, so the rest of the list bounds the cost of
  // whatever value is still missing.
  const items = owned
    .filter(isUsable)
    .sort((a, b) => a.cost / a.baseValue - b.cost / b.baseValue);
  const bestValueFrom = new Array<number>(items.length + 1).fill(0);
  for (let i = items.length - 1; i >= 0; i--)
    bestValueFrom[i] = Math.max(items[i].baseValue, bestValueFrom[i + 1]);

  let best: { keys: string[]; value: number; cost: number } | null = null;
  let steps = 0;
  const keys: string[] = [];
  const search = (from: number, used: number, value: number, cost: number) => {
    const slotsLeft = Math.floor(maxSlots) - keys.length;
    for (let i = from; i < items.length; i++) {
      const item = items[i];
      const missing = threshold - value;
      if (missing > slotsLeft * bestValueFrom[i]) return;
      if (best && cost + (missing * item.cost) / item.baseValue >= best.cost)
        return;
      if (++steps > MAX_FIT_STEPS) return;
      const usedOfItem = i === from ? used : 0;
      if (usedOfItem >= Math.floor(item.count)) continue;
      const nextValue = value + item.baseValue;
      const nextCost = cost + item.cost;
      if (best && nextCost >= best.cost) continue;
      if (nextValue < threshold && slotsLeft === 1) continue;
      keys.push(item.key);
      if (fits(keys)) {
        if (nextValue >= threshold)
          best = { keys: [...keys], value: nextValue, cost: nextCost };
        else search(i, usedOfItem + 1, nextValue, nextCost);
      }
      keys.pop();
    }
  };
  search(0, 0, 0, 0);
  const found = best as { keys: string[]; value: number; cost: number } | null;
  if (!found) return null;

  const counts = new Map<string, number>();
  for (const key of found.keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return {
    picks: [...counts]
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
    itemCount: found.keys.length,
    totalBaseValue: found.value,
    totalCost: found.cost,
  };
}
