import { describe, expect, test } from "vitest";
import minimums from "@/config/gun-minimums.json";
import type { LabTest, Timer } from "@/lib/base-value-lab";
import { canPublish, gunMinimum, gunsNeeded } from "@/lib/base-value-minimum";
import { applyGunMinimums, publishedMinimum } from "@/lib/gun-minimums";

const LISTED = 80_000;
let n = 0;
const ran = (
  contributor: string | undefined,
  timer: Timer,
  other: number,
  over: Partial<LabTest> = {},
): LabTest & { contributor?: string } => ({
  id: `t${n++}`,
  mode: "pve",
  createdAt: "2026-12-22",
  entries: [{ subjectId: "gun", qty: 1 }],
  fillers: other ? [{ name: "Item", baseValue: other, qty: 1 }] : [],
  timer,
  contributor,
  ...over,
});
const minimum = (...tests: LabTest[]) => gunMinimum("gun", LISTED, tests);

describe("safe gun minimums", () => {
  test("uses what two different people each prove", () => {
    expect(minimum(ran("a", "12h", 700), ran("b", "12h", 58_000))).toEqual({
      state: "safe",
      value: 142_001,
      best: 199_301,
    });
  });

  test("one person can't back it alone, and nor can a test with no name", () => {
    const own = [ran("a", "12h", 700), ran("a", "12h", 1_000)];
    expect(minimum(...own)).toMatchObject({ state: "one-person", value: 0 });
    expect(minimum(...own, ran(undefined, "12h", 0))).toMatchObject({
      state: "one-person",
      value: 0,
    });
  });

  test("nothing is safe while any test says otherwise", () => {
    const backed = [ran("a", "12h", 0), ran("b", "12h", 0)];
    expect(minimum(...backed).state).toBe("safe");
    for (const name of ["c", undefined])
      expect(minimum(...backed, ran(name, "8h", 0))).toMatchObject({
        state: "disagree",
        value: 0,
      });
  });

  test("splits copies, and skips excluded, unfinished and mixed tests", () => {
    const four = { entries: [{ subjectId: "gun", qty: 4 }] };
    expect(
      minimum(ran("a", "14h", 0, four), ran("b", "14h", 0, four)).value,
    ).toBe(87_501);
    const mixed = {
      entries: [
        { subjectId: "gun", qty: 1 },
        { subjectId: "other", qty: 1 },
      ],
    };
    expect(
      minimum(
        ran("a", "14h", 0, mixed),
        ran("b", "14h", 0, { excluded: true }),
        ran("c", "14h", 0, { timer: null }),
      ),
    ).toEqual({ state: "none", value: 0, best: 0 });
  });

  test("a gun verified by itself needs one test that proves it", () => {
    const alone = (...tests: LabTest[]) =>
      gunMinimum("gun", LISTED, tests, 400_000);
    expect(alone(ran("a", "6h", 0))).toMatchObject({
      state: "safe",
      value: 400_000,
    });
    expect(alone(ran("a", "14h", 0)).state).toBe("one-person");
    expect(alone().state).toBe("none");
    expect(alone(ran("a", "6h", 0), ran("b", "8h", 0)).state).toBe("disagree");
  });

  test("a minimum below the listed value is no use yet", () => {
    expect(minimum(ran("a", "5h", 0), ran("b", "5h", 0)).state).toBe("none");
  });

  test("only guns sold exactly as tested can be published", () => {
    const gun = { id: "g", mode: "pve", kind: "weapon" } as const;
    expect(canPublish({ ...gun, name: "MP5 Default" })).toBe(true);
    expect(canPublish({ ...gun, name: "ADAR 2-15 PK-06" })).toBe(true);
    expect(canPublish({ ...gun, name: "ADAR", kind: "weapon-bare" })).toBe(
      false,
    );
    const build = { gunValue: 1, mods: [] };
    expect(canPublish({ ...gun, name: "TOZ + sight", build })).toBe(false);
  });

  test("counts how many guns reach a total in five slots", () => {
    expect(gunsNeeded(350_001, 350_001)).toBe(1);
    expect(gunsNeeded(350_001, 400_000)).toBe(2);
    expect(gunsNeeded(80_000, 400_000)).toBe(5);
    expect(gunsNeeded(79_999, 400_000)).toBeNull();
    expect(gunsNeeded(0, 400_000)).toBeNull();
  });
});

describe("minimums in the calculator", () => {
  const published = { gun: { name: "Gun", listed: 80, minimum: 140 } };

  test("replaces only an unchanged listed value", () => {
    const items = [
      { id: "gun", basePrice: 80 },
      { id: "other", basePrice: 80 },
    ];
    expect(applyGunMinimums(items, published)).toEqual([
      { id: "gun", basePrice: 140, testedMinimum: true },
      { id: "other", basePrice: 80 },
    ]);
    expect(items[0].basePrice).toBe(80);
    // A patch changed the gun, so the old tests no longer count.
    const patched = [{ id: "gun", basePrice: 81 }];
    expect(applyGunMinimums(patched, published)).toBe(patched);
    expect(publishedMinimum("gun", 81, published)).toBeNull();
    expect(publishedMinimum("toString", 81, published)).toBeNull();
  });

  test("never lowers a value, and is safe to run twice", () => {
    const low = { gun: { name: "Gun", listed: 80, minimum: 70 } };
    const items = [{ id: "gun", basePrice: 80 }];
    expect(applyGunMinimums(items, low)).toBe(items);
    const once = applyGunMinimums(items, published);
    expect(applyGunMinimums(once, published)).toBe(once);
  });

  test("every published gun is sold as tested and above its listed value", () => {
    for (const { name, listed, minimum } of Object.values(minimums)) {
      expect(name).not.toContain(" + ");
      expect(minimum).toBeGreaterThan(listed);
    }
  });
});
