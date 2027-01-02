// Deciding what to do with tests from the public: what one would change if it
// were approved, and which approved tests most need someone else to repeat.

import {
  solve,
  type LabTest,
  type Range,
  type Subject,
  type SubjectResult,
} from "./base-value-lab";

/** Same items in the same amounts, whoever ran it and whatever the timer. */
export function setupKey(
  test: Pick<LabTest, "mode" | "entries" | "fillers" | "amuletLevel">,
) {
  const entries = test.entries.map((e) => `${e.subjectId}x${e.qty}`).sort();
  const fillers = test.fillers
    .map((f) => `${f.itemId ?? f.name}x${f.qty}`)
    .sort();
  return [
    test.mode,
    entries.join("+"),
    fillers.join("+"),
    ...(test.amuletLevel ? ["amulet"] : []),
  ].join("|");
}

const counted = (tests: readonly LabTest[], mode: LabTest["mode"]) =>
  tests.filter((t) => t.mode === mode && t.timer && !t.excluded);

const width = (range?: Range) => (range ? range.hi - range.lo : Infinity);

export type Verdict =
  | "conflict"
  | "settles"
  | "narrows"
  | "agrees"
  | "unknown"
  /** A Sacred Amulet was used, so it never counts. */
  | "amulet";

export interface Impact {
  /** The most serious change across the tested items. */
  verdict: Verdict;
  changes: {
    subjectId: string;
    verdict: Verdict;
    /** The approved tests already disagree, so `before` fits only some. */
    disputed: boolean;
    before: Range;
    after: Range;
  }[];
}

const SEVERITY: readonly Verdict[] = [
  "unknown",
  "conflict",
  "settles",
  "narrows",
  "agrees",
  "amulet",
];

function subjectVerdict(
  testId: string,
  before: SubjectResult,
  after: SubjectResult,
): Verdict {
  if (before.status === "conflict")
    return after.suspects.length > 0 &&
      after.suspects.length < before.suspects.length &&
      !after.suspects.includes(testId)
      ? "settles"
      : "conflict";
  if (after.status === "conflict") return "conflict";
  return width(after.range) < width(before.range) ? "narrows" : "agrees";
}

/** What approving a test would do to the results. Agreement proves nothing. */
export function testImpact(
  subjects: readonly Subject[],
  approved: readonly LabTest[],
  test: LabTest,
): Impact {
  const own = subjects.filter((s) => s.mode === test.mode);
  const tests = counted(approved, test.mode);
  const before = solve(own, tests);
  const after = solve(own, [...tests, test]);
  const changes = test.entries.map(({ subjectId }) => {
    const was = before.get(subjectId);
    const is = after.get(subjectId);
    if (!was || !is) {
      const open = { lo: 0, hi: Infinity };
      return {
        subjectId,
        verdict: "unknown" as const,
        disputed: false,
        before: open,
        after: open,
      };
    }
    return {
      subjectId,
      verdict: test.amuletLevel
        ? ("amulet" as const)
        : subjectVerdict(test.id, was, is),
      disputed: was.status === "conflict",
      before: was.range,
      after: is.range,
    };
  });
  const verdict =
    SEVERITY.find((v) => changes.some((c) => c.verdict === v)) ?? "unknown";
  return { verdict, changes };
}

/** Most urgent first. Agreeing tests can wait. */
const REVIEW_ORDER: readonly Verdict[] = [
  "conflict",
  "settles",
  "unknown",
  "narrows",
  "agrees",
  "amulet",
];

/**
 * The review queue, with what each test would change and how many other people
 * reported the same. Matching reports only move a test up the list. They never
 * approve it: one person can send the same test twice.
 */
export function reviewQueue<
  T extends { test: LabTest; username: string | null },
>(
  subjects: readonly Subject[],
  approved: readonly (LabTest & { contributor?: string })[],
  waiting: readonly T[],
): (T & { impact: Impact; matches: number })[] {
  const reports = [
    ...approved.map((test) => ({ test, username: test.contributor ?? null })),
    ...waiting,
  ];
  return waiting
    .map((item) => {
      const key = setupKey(item.test);
      return {
        ...item,
        impact: testImpact(subjects, approved, item.test),
        matches: reports.filter(
          (r) =>
            r.test.id !== item.test.id &&
            r.username !== item.username &&
            r.test.timer === item.test.timer &&
            setupKey(r.test) === key,
        ).length,
      };
    })
    .sort(
      (a, b) =>
        b.matches - a.matches ||
        REVIEW_ORDER.indexOf(a.impact.verdict) -
          REVIEW_ORDER.indexOf(b.impact.verdict),
    );
}

export interface RepeatRequest {
  subject: Subject;
  /** The exact setup to run again. */
  test: LabTest;
  reason: "conflict" | "single";
}

// A limit only one test backs is worth repeating when losing that test would
// widen the range by more than this.
const REPEAT_MIN_WIDENING = 250;

/**
 * Approved tests that most need an independent repeat: first those in a
 * conflict, then limits that rest on one report, tightest range first.
 */
export function repeatRequests(
  subjects: readonly Subject[],
  tests: readonly LabTest[],
  limit = 5,
): RepeatRequest[] {
  const found: (RepeatRequest & { rank: number })[] = [];
  for (const subject of subjects) {
    // Tests of several items at once don't pin down either one.
    const own = counted(tests, subject.mode).filter(
      (t) => t.entries.length === 1 && t.entries[0].subjectId === subject.id,
    );
    if (own.length === 0) continue;
    const result = solve([subject], own).get(subject.id)!;
    if (result.status === "conflict") {
      for (const test of own.filter((t) => result.suspects.includes(t.id)))
        found.push({ subject, test, reason: "conflict", rank: -1 });
      continue;
    }
    for (const test of own) {
      const without = solve(
        [subject],
        own.filter((t) => t !== test),
      ).get(subject.id)!;
      if (width(without.range) - width(result.range) > REPEAT_MIN_WIDENING)
        found.push({
          subject,
          test,
          reason: "single",
          rank: width(result.range),
        });
    }
  }
  const seen = new Set<string>();
  return found
    .sort((a, b) => a.rank - b.rank)
    .filter(({ test }) => {
      const key = setupKey(test);
      return !seen.has(key) && seen.add(key);
    })
    .slice(0, limit)
    .map(({ subject, test, reason }) => ({ subject, test, reason }));
}
