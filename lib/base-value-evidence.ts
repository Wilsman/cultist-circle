import {
  fillerTotal,
  TIMER_RANGES,
  type LabTest,
  type Range,
} from "./base-value-lab";
import { fits, type TheoryRow } from "./base-value-rule";
import { gunVersion } from "./base-value-site";

export function defaultRows(rows: readonly TheoryRow[]) {
  return rows.filter(
    (row) => row.measured && gunVersion(row.subject)?.tone === "default",
  );
}

export function score(
  rows: readonly TheoryRow[],
  rule: "nested" | "flat" | "api",
) {
  const matches = rows.map((row) => {
    if (rule !== "api") return fits(row, rule);
    const value = row.subject.apiBaseValue;
    if (value === undefined || !row.measured) return null;
    return row.measured.lo <= value && value <= row.measured.hi;
  });
  return {
    fit: matches.filter(Boolean).length,
    of: matches.filter((match) => match !== null).length,
  };
}

export function wholeRange(range: Range): Range {
  return { lo: Math.ceil(range.lo), hi: Math.floor(range.hi) };
}

/** A mixed test constrains a sum, not an individual item. */
export function testRange(test: LabTest) {
  if (!test.timer || test.entries.length !== 1) return null;
  const [lo, hi] = TIMER_RANGES[test.timer];
  const fillers = fillerTotal(test.fillers);
  const qty = test.entries[0].qty;
  return wholeRange({
    lo: Math.max(0, (lo - fillers) / qty),
    hi: (hi - fillers) / qty,
  });
}

// Only add a value after reviewing independent evidence for both bounds.
// A repeated submission or a different display name is not verification.
export const reviewedValues: ReadonlyMap<string, number> = new Map();

export function evidence(row: TheoryRow) {
  const range = row.measured && wholeRange(row.measured);
  const width = range ? range.hi - range.lo : Infinity;
  const confirmed = row.result && wholeRange(row.result.confirmed);
  const repeated =
    !!range &&
    !!confirmed &&
    confirmed.lo === range.lo &&
    confirmed.hi === range.hi;
  const verified =
    repeated && width === 0 && reviewedValues.get(row.subject.id) === range?.lo;
  const precision =
    row.result?.status === "conflict" || width < 0
      ? "Conflict"
      : !range
        ? row.nested !== null || row.flat !== null
          ? "Predicted"
          : "Untested"
        : verified
          ? "Verified"
          : width === 0
            ? "Exact"
            : width <= 500
              ? "High precision"
              : width <= 5000
                ? "Narrowed"
                : "Approximate";
  const readiness =
    precision === "Conflict"
      ? "Blocked"
      : verified
        ? "Approved"
        : width === 0 || (repeated && fits(row, "nested"))
          ? "Needs independent review"
          : fits(row, "nested")
            ? "Beta candidate only"
            : "Not ready";
  return { range, width, precision, repeated, readiness };
}
