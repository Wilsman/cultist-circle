import { describe, expect, it } from "vitest";

import { applyItemFilters } from "@/lib/calculator-settings";
import { WEAPON_CATEGORY_ID } from "@/lib/item-selector-filters";
import type { SimplifiedItem } from "@/types/SimplifiedItem";

const item = (id: string, minLevelForFlea: number): SimplifiedItem => ({
  id,
  name: id,
  shortName: id,
  basePrice: 50_000,
  minLevelForFlea,
});

const items = [item("no-limit", 0), item("level-25", 25)];

const levelFilteredIds = (
  playerLevel: number,
  priceMode: "flea" | "trader",
  useLevelFilter = true,
) =>
  applyItemFilters(items, {
    excludedCategories: new Set(),
    useLevelFilter,
    playerLevel,
    priceMode,
    useLastOfferCountFilter: false,
  }).levelFiltered.map(({ id }) => id);

describe("applyItemFilters level filter", () => {
  it("leaves out flea items above the player's level", () => {
    expect(levelFilteredIds(20, "flea")).toEqual(["no-limit"]);
    expect(levelFilteredIds(25, "flea")).toEqual(["no-limit", "level-25"]);
  });

  it("leaves out every flea item until the flea opens at level 15", () => {
    expect(levelFilteredIds(14, "flea")).toEqual([]);
    expect(levelFilteredIds(15, "flea")).toEqual(["no-limit"]);
  });

  it("ignores flea levels with trader prices", () => {
    expect(levelFilteredIds(5, "trader")).toEqual(["no-limit", "level-25"]);
  });

  it("does nothing while it is off", () => {
    expect(levelFilteredIds(5, "flea", false)).toEqual([
      "no-limit",
      "level-25",
    ]);
  });
});

describe("applyItemFilters weapon exclusion", () => {
  const guns: SimplifiedItem[] = [
    { ...item("untested", 0), categories: [WEAPON_CATEGORY_ID] },
    {
      ...item("tested", 0),
      categories: [WEAPON_CATEGORY_ID, "carbine"],
      testedMinimum: true,
    },
  ];
  const gunIds = (priceMode: "flea" | "trader", excluded: string[]) =>
    applyItemFilters(guns, {
      excludedCategories: new Set(excluded),
      useLevelFilter: false,
      playerLevel: 1,
      priceMode,
      useLastOfferCountFilter: false,
    }).lowOfferFiltered.map(({ id }) => id);

  it("keeps tested guns at trader prices only", () => {
    expect(gunIds("trader", [WEAPON_CATEGORY_ID])).toEqual(["tested"]);
    expect(gunIds("flea", [WEAPON_CATEGORY_ID])).toEqual([]);
  });

  it("still leaves out a tested gun by its own category", () => {
    expect(gunIds("trader", [WEAPON_CATEGORY_ID, "carbine"])).toEqual([]);
  });
});
