// The least a gun can be worth, straight from the timers. No rule or predicted
// value is used, so it holds however the game really counts parts.

import { testRange } from "./base-value-evidence";
import type { LabTest, Subject } from "./base-value-lab";
import { gunVersion } from "./base-value-site";

/** The totals players aim for in the calculator. */
export const GOALS = [
  { total: 350_001, label: "350k", timer: "14h" },
  { total: 400_000, label: "400k", timer: "6h or 14h" },
] as const;

/** How many different people must back a minimum. */
export const MIN_PEOPLE = 2;
/** Most items the circle takes at once. */
export const CIRCLE_SLOTS = 5;

/**
 * Whether a gun's minimum can go in the calculator: only guns sold exactly as
 * tested, so default guns and trader presets but not custom builds.
 */
export function canPublish(subject: Subject): boolean {
  const tone = gunVersion(subject)?.tone;
  return tone === "default" || tone === "preset";
}

export interface GunMinimum {
  /**
   * - `safe`: enough people back a minimum above the listed value.
   * - `one-person`: only one person's tests put it above the listed value.
   * - `disagree`: the tests contradict each other, so nothing is safe.
   * - `none`: no test says anything useful yet.
   */
  state: "safe" | "one-person" | "disagree" | "none";
  /** The most that enough people each back. 0 when they back nothing. */
  value: number;
  /** The most any one person's test proves. */
  best: number;
}

type NamedTest = LabTest & { contributor?: string };

/**
 * Every timer proves the total was at least its lower limit, so the gun is
 * worth at least that minus the other items. Each person counts once, with
 * their best test. Tests without a name still count against a minimum, but
 * can't back one: we can't tell who ran them.
 *
 * `verified` is the total one of these guns reaches by itself on the Hot
 * Sacrifices list. One counted test that proves it is then enough.
 */
export function gunMinimum(
  subjectId: string,
  listed: number,
  tests: readonly NamedTest[],
  verified = 0,
): GunMinimum {
  const byPerson = new Map<string, number>();
  let best = 0;
  let ceiling = Infinity;
  for (const test of tests) {
    if (test.excluded || test.entries[0]?.subjectId !== subjectId) continue;
    const range = testRange(test);
    if (!range) continue;
    best = Math.max(best, range.lo);
    ceiling = Math.min(ceiling, range.hi);
    if (test.contributor)
      byPerson.set(
        test.contributor,
        Math.max(byPerson.get(test.contributor) ?? 0, range.lo),
      );
  }
  if (best > ceiling) return { state: "disagree", value: 0, best };
  const backed = [...byPerson.values()].sort((a, b) => b - a);
  const value = Math.max(
    backed[MIN_PEOPLE - 1] ?? 0,
    best >= verified ? verified : 0,
  );
  return {
    state: value > listed ? "safe" : best > listed ? "one-person" : "none",
    value,
    best,
  };
}

/** How many of one gun reach a total, or null when they don't fit. */
export function gunsNeeded(minimum: number, total: number): number | null {
  if (minimum <= 0) return null;
  const count = Math.ceil(total / minimum);
  return count <= CIRCLE_SLOTS ? count : null;
}
