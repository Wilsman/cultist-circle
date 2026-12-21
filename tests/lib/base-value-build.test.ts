import { describe, expect, test } from "vitest";
import { buildSteps } from "@/lib/base-value-build";
import type { Subject } from "@/lib/base-value-lab";
import type { Catalog, CatalogItem } from "@/lib/base-value-rule";
import { gunVersion } from "@/lib/base-value-site";

const item = (
  id: string,
  slots: [string, string][] = [],
  contains?: string[],
): [string, CatalogItem] => [
  id,
  {
    id,
    basePrice: 1,
    slots: slots.map(([name, part]) => ({ name, allowed: [part] })),
    contains,
  },
];

const catalog: Catalog = new Map([
  item(
    "gun",
    [
      ["mod_magazine", "mag"],
      ["mod_stock", "stock"],
      ["mod_mount_000", "dovetail"],
    ],
    ["mag", "stock", "grip"],
  ),
  item("mag"),
  item("stock", [["mod_pistol_grip", "grip"]]),
  item("grip"),
  item("dovetail", [["mod_mount_000", "rail"]]),
  item("rail", [["mod_scope", "sight"]]),
  item("sight"),
]);

const build = (...ids: string[]): Subject => ({
  id: "b",
  mode: "pve",
  itemId: "gun",
  name: "TOZ-106 20ga bolt-action shotgun + parts",
  kind: "weapon",
  build: {
    gunValue: 1,
    mods: ids.map((id) => ({
      itemId: id,
      name: id === "sight" ? "Valday PK-120 (1P87) reflex sight" : id,
      baseValue: id === "sight" ? 100 : 1,
      count: 1,
    })),
  },
});

describe("custom build steps", () => {
  test("starts from the default gun and chains the added parts", () => {
    const steps = buildSteps(
      build("sight", "mag", "stock", "grip", "rail", "dovetail"),
      catalog,
    );
    expect(steps?.factory?.map((p) => p.name).sort()).toEqual([
      "grip",
      "mag",
      "stock",
    ]);
    expect(steps?.addCount).toBe(3);
    expect(steps?.add).toMatchObject([
      {
        itemId: "dovetail",
        slot: "mount",
        children: [
          {
            itemId: "rail",
            slot: "mount",
            children: [{ itemId: "sight", slot: "scope", children: [] }],
          },
        ],
      },
    ]);
  });

  test("starts from a stripped gun when a factory part is missing", () => {
    const steps = buildSteps(build("stock", "grip"), catalog);
    expect(steps?.factory).toBeNull();
    expect(steps?.add).toMatchObject([
      { itemId: "stock", children: [{ itemId: "grip" }] },
    ]);
  });

  test("gives up when a part is unknown or fits nowhere", () => {
    expect(buildSteps(build("mystery"), catalog)).toBeNull();
    expect(buildSteps(build("sight"), catalog)).toBeNull();
  });

  test("names the build after its most valuable part", () => {
    expect(gunVersion(build("mag", "sight"))).toMatchObject({
      name: "TOZ-106 + Valday PK-120 reflex sight",
      gun: "TOZ-106",
    });
  });
});
