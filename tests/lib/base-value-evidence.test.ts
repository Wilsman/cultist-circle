import { expect, test } from "vitest";
import {
  defaultRows,
  evidence,
  score,
  testRange,
} from "@/lib/base-value-evidence";
import { solve, type LabTest, type Subject } from "@/lib/base-value-lab";
import { compareTheories } from "@/lib/base-value-rule";

const subject: Subject = {
  id: "sample",
  mode: "pve",
  kind: "weapon",
  name: "Sample Default",
  apiBaseValue: 9000,
};

function report(id: string, timer: LabTest["timer"], filler: number): LabTest {
  return {
    id,
    mode: "pve",
    timer,
    createdAt: "2026-01-01",
    entries: [{ subjectId: subject.id, qty: 1 }],
    fillers: [{ name: "Filler", baseValue: filler, qty: 1 }],
  };
}

function measurement(tests: LabTest[]) {
  const results = solve([subject], tests);
  return compareTheories([subject], results, new Map()).rows[0];
}

test("repeated exact limits are not independent approval", () => {
  const row = measurement([
    report("a", "2h", 1000),
    report("b", "3h", 1001),
    report("c", "2h", 1000),
    report("d", "3h", 1001),
  ]);
  expect(evidence(row)).toMatchObject({
    precision: "Exact",
    repeated: true,
    width: 0,
    readiness: "Needs independent review",
  });
  expect(score(defaultRows([row]), "api")).toEqual({ fit: 1, of: 1 });
});

test("conflicting limits block review and do not contribute to scores", () => {
  const row = measurement([
    report("a", "8h", 30358),
    report("b", "12h", 29915),
  ]);
  expect(evidence(row)).toMatchObject({
    precision: "Conflict",
    readiness: "Blocked",
  });
  expect(defaultRows([row])).toHaveLength(0);
});

test("per-item bounds respect copies, open limits and mixed tests", () => {
  const t = report("a", "14h", 0);
  t.entries[0].qty = 4;
  expect(testRange(t)).toEqual({ lo: 87501, hi: Infinity });
  t.entries.push({ subjectId: "other", qty: 1 });
  expect(testRange(t)).toBeNull();
});
