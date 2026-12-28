// Steps Auto Select through different combos, cheapest first. Avoiding only the
// items on screen made re-rolls flip between the same two combos, so this
// remembers every item shown since the last fresh Auto Select.

export interface RerollMemory {
  /** The goal these items were shown for; a new goal starts over. */
  goal: string;
  seen: ReadonlySet<string>;
}

interface RerollOptions<Plan> {
  goal: string;
  /** Memory from the last pick, or null for a fresh Auto Select. */
  memory: RerollMemory | null;
  /** Items now in the unpinned slots; empty for a fresh Auto Select. */
  currentIds: string[];
  /** Finds the cheapest combo, leaving out `avoid`. */
  planWithout: (avoid?: ReadonlySet<string>) => Plan | null;
  /** Items the combo puts in the unpinned slots. */
  idsOf: (plan: Plan) => string[];
}

const comboKey = (ids: string[]) => JSON.stringify([...ids].sort());

export function nextCombo<Plan>({
  goal,
  memory,
  currentIds,
  planWithout,
  idsOf,
}: RerollOptions<Plan>): {
  plan: Plan | null;
  memory: RerollMemory | null;
  /** The combo on screen is the only one there is. */
  isOnlyCombo: boolean;
} {
  const seen = new Set([
    ...(memory?.goal === goal ? memory.seen : []),
    ...currentIds,
  ]);

  const unseen = seen.size > 0 ? planWithout(seen) : null;
  if (unseen) {
    return {
      plan: unseen,
      memory: { goal, seen: new Set([...seen, ...idsOf(unseen)]) },
      isOnlyCombo: false,
    };
  }

  // A fresh pick, or nothing new is left: (re)start from the cheapest.
  const cheapest = planWithout();
  if (!cheapest) return { plan: null, memory: null, isOnlyCombo: false };
  const ids = idsOf(cheapest);
  return {
    plan: cheapest,
    memory: { goal, seen: new Set(ids) },
    isOnlyCombo: currentIds.length > 0 && comboKey(ids) === comboKey(currentIds),
  };
}
