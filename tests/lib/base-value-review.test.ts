import { describe, expect, test } from "vitest";
import type { LabTest, Subject } from "@/lib/base-value-lab";
import {
  repeatRequests,
  reviewQueue,
  setupKey,
  testImpact,
} from "@/lib/base-value-review";
import { testReference } from "@/lib/base-value-submission";

const subject = (id: string): Subject => ({
  id,
  mode: "pve",
  kind: "weapon",
  name: `${id} Default`,
});
const gun = subject("gun");

const report = (
  id: string,
  timer: LabTest["timer"],
  filler: number,
  over: Partial<LabTest> = {},
): LabTest => ({
  id,
  mode: "pve",
  timer,
  createdAt: "2026-01-01",
  entries: [{ subjectId: "gun", qty: 1 }],
  fillers: filler
    ? [{ name: `Filler ${filler}`, baseValue: filler, qty: 1 }]
    : [],
  ...over,
});

describe("testImpact", () => {
  // 25,001-50,000 from the bare timer.
  const approved = [report("a", "4h", 0)];

  test("says when a test narrows the range, agrees or conflicts", () => {
    // 50,001-20,000 = 30,001 or more.
    const narrower = testImpact([gun], approved, report("b", "5h", 20_000));
    expect(narrower.verdict).toBe("narrows");
    expect(narrower.changes[0].after.lo).toBeGreaterThan(30_000);
    expect(testImpact([gun], approved, report("c", "4h", 0)).verdict).toBe(
      "agrees",
    );
    expect(testImpact([gun], approved, report("d", "2h", 0)).verdict).toBe(
      "conflict",
    );
  });

  test("says a test with an amulet changes nothing", () => {
    const used = report("b", "2h", 0, { amuletLevel: 16 });
    const { verdict, changes } = testImpact([gun], approved, used);
    expect(verdict).toBe("amulet");
    expect(changes[0].after).toEqual(changes[0].before);
  });

  test("says when a repeat settles an existing conflict", () => {
    const split = [report("a", "4h", 0), report("b", "2h", 0)];
    expect(testImpact([gun], split, report("c", "4h", 0)).verdict).toBe(
      "settles",
    );
  });

  test("flags an item the lab does not know", () => {
    const stranger = report("e", "4h", 0, {
      entries: [{ subjectId: "gone", qty: 1 }],
    });
    expect(testImpact([gun], approved, stranger).verdict).toBe("unknown");
  });
});

test("the review queue puts matching reports first, then conflicts", () => {
  const approved = [{ ...report("a", "4h", 0), contributor: "first" }];
  const sent = (test: LabTest, username: string) => ({ test, username });
  const queue = reviewQueue([gun], approved, [
    sent(report("agrees", "4h", 0), "first"),
    sent(report("conflict", "2h", 0), "x"),
    sent(report("repeat", "5h", 20_000), "x"),
    sent(report("repeated", "5h", 20_000), "y"),
  ]);
  // "agrees" comes from the same person as "a", so it doesn't count as a match.
  expect(queue.map((q) => [q.test.id, q.impact.verdict, q.matches])).toEqual([
    ["repeat", "narrows", 1],
    ["repeated", "narrows", 1],
    ["conflict", "conflict", 0],
    ["agrees", "agrees", 0],
  ]);
});

describe("repeatRequests", () => {
  test("asks for conflicts first, then limits only one report backs", () => {
    const other = subject("other");
    const at = (id: string, timer: LabTest["timer"], filler: number) =>
      report(id, timer, filler, { entries: [{ subjectId: "other", qty: 1 }] });
    const requests = repeatRequests(
      [gun, other],
      [
        report("a", "4h", 0),
        report("b", "4h", 0),
        report("c", "5h", 20_000),
        at("d", "4h", 0),
        at("e", "2h", 0),
      ],
    );
    // "e" is the same setup as "d", so it is only asked for once.
    expect(requests.map((r) => [r.test.id, r.reason])).toEqual([
      ["d", "conflict"],
      ["c", "single"],
    ]);
  });

  test("leaves out a limit that was already repeated", () => {
    const twice = [
      report("a", "4h", 0),
      report("b", "4h", 0),
      report("c", "5h", 20_000),
      report("d", "5h", 20_000),
    ];
    expect(repeatRequests([gun], twice)).toEqual([]);
  });
});

test("the same items in any order are the same setup", () => {
  const fillers = [
    { name: "A", baseValue: 1, qty: 1 },
    { name: "B", baseValue: 2, qty: 2 },
  ];
  expect(setupKey(report("a", "4h", 0, { fillers }))).toBe(
    setupKey(report("b", "5h", 0, { fillers: [...fillers].reverse() })),
  );
});

test("the screenshot reference is short and comes from the test", () => {
  expect(testReference("6f1c6d2e-6c0b-4d4e-9a49-0b8c2a7e5d11")).toBe(
    "LAB-6F1C6D2E",
  );
});
