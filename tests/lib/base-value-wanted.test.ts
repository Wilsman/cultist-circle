import { describe, expect, test } from "vitest";
import type { LabTest, Subject } from "@/lib/base-value-lab";
import { wantedRequests } from "@/lib/base-value-wanted";

const toz: Subject = {
  id: "088fb8fe",
  mode: "pve",
  name: "TOZ-106 + PK-120",
  kind: "weapon",
};

describe("wanted lab setups", () => {
  const [first, second] = wantedRequests([toz], []);
  const ran = (
    contributor: string,
    over: Partial<LabTest> = {},
  ): LabTest & { contributor: string } => ({
    ...first.test,
    id: `${contributor}-1`,
    timer: "8h",
    contributor,
    ...over,
  });

  test("asks for both setups, and none when the build is missing", () => {
    expect([first.results, second.results]).toEqual([0, 0]);
    expect(second.test.fillers.length).toBeGreaterThan(
      first.test.fillers.length,
    );
    expect(wantedRequests([], [])).toEqual([]);
  });

  test("needs two different people", () => {
    const twice = [ran("a"), ran("a", { id: "a-2" })];
    expect(wantedRequests([toz], twice)[0]).toMatchObject({
      test: { id: first.test.id },
      results: 1,
    });
    expect(
      wantedRequests([toz], [...twice, ran("b")]).map((r) => r.test.id),
    ).toEqual([second.test.id]);
  });

  test("ignores excluded tests and tests with other items", () => {
    const others = [
      ran("a", { excluded: true }),
      ran("b", { fillers: first.test.fillers.slice(1) }),
    ];
    expect(wantedRequests([toz], others)[0].results).toBe(0);
  });
});
