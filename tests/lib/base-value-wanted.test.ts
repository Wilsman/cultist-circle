import { describe, expect, test } from "vitest";
import { fillerTotal, type LabTest, type Subject } from "@/lib/base-value-lab";
import { CIRCLE_SLOTS } from "@/lib/base-value-minimum";
import { wantedRequests } from "@/lib/base-value-wanted";

const subject = (id: string, kind: Subject["kind"] = "weapon"): Subject => ({
  id,
  mode: "pve",
  name: id,
  kind,
});
const toz = subject("088fb8fe");
const all = [
  toz,
  subject("c7058c69-07ad-4309-bda3-3b5211210f9d"),
  subject("build-pve-toz106-ta01nsn"),
  subject("gun-pve-00000074"),
  subject("gun-pve-00000075"),
  subject("gun-pve-00000076"),
  subject("gun-pve-00000084"),
  subject("gun-pve-bc199f86"),
  subject("gun-pve-5d490dd8"),
  subject("gun-pve-0a0052f4"),
  subject("gun-pve-5637d46c"),
  subject("gun-pve-1e531da7"),
  subject(
    "sheet-pvp-hk-mp5-9x19-submachine-gun-navy-3-round-burst-default-100",
  ),
  subject("item-pve-08060f2a", "other"),
];

describe("wanted lab setups", () => {
  const [first, second] = wantedRequests([toz], []);
  const ran = (
    contributor: string | undefined,
    over: Partial<LabTest> = {},
  ): LabTest & { contributor?: string } => ({
    ...first.test,
    id: `${contributor}-1`,
    timer: "8h",
    contributor,
    ...over,
  });

  test("asks for a gun first, and only for items the lab knows", () => {
    const kinds = wantedRequests(all, []).map((w) => w.kind);
    expect(kinds[0]).toBe("gun");
    expect(kinds).toHaveLength(17);
    expect([first.people, second.people]).toEqual([[], []]);
    expect(wantedRequests([], [])).toEqual([]);
  });

  test("fits in the circle and never hints at the timer", () => {
    for (const { test: setup, why } of wantedRequests(all, [])) {
      const count = [...setup.entries, ...setup.fillers].reduce(
        (sum, { qty }) => sum + qty,
        0,
      );
      expect(count).toBeLessThanOrEqual(CIRCLE_SLOTS);
      expect(why).not.toMatch(/\d+h\b/);
    }
  });

  test("the gun-free checks sit either side of 350k", () => {
    const listed = 67_374;
    const totals = wantedRequests(all, [])
      .filter((w) => w.subject.kind === "other")
      .map((w) =>
        w.test.fillers.reduce(
          (sum, f) => sum + f.baseValue * f.qty,
          w.test.entries[0].qty * listed,
        ),
      );
    expect(totals).toEqual([348_996, 351_215]);
  });

  test("the five-level build splits either side of counting its sight 5x", () => {
    const sight = 29_915;
    const nested = 173_425;
    const [low, high] = wantedRequests(
      [subject("build-pve-toz106-ta01nsn")],
      [],
    ).map((w) => 200_000 - fillerTotal(w.test.fillers));
    expect(low).toBeLessThan(nested);
    expect(low).toBeGreaterThan(nested - sight);
    expect(high).toBeGreaterThan(nested);
    expect(high).toBeLessThan(nested + sight);
  });

  test("needs two different people", () => {
    const twice = [ran("a"), ran("a", { id: "a-2" }), ran(undefined)];
    expect(wantedRequests([toz], twice)[0]).toMatchObject({
      test: { id: first.test.id },
      people: ["a"],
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
    expect(wantedRequests([toz], others)[0].people).toEqual([]);
  });
});
