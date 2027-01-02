import { describe, expect, it } from "vitest";
import { applyShopNames, shopName } from "@/lib/shop-names";

const NAME = "HK MP5 9x19 submachine gun (Navy 3 Round Burst) PRO";
const sold = {
  id: "707265736574000000000084",
  name: NAME,
  shortName: "MP5 PRO",
  englishName: NAME,
};
// Same name on tarkov.dev, but no trader sells it.
const unsold = { ...sold, id: "707265736574000000000023" };

describe("shop names", () => {
  it("tells the gun you can buy from the one with the same name", () => {
    const [first, second] = applyShopNames([unsold, sold]);
    expect(first).toBe(unsold);
    expect(second).toEqual({
      id: sold.id,
      name: "HK MP5 9x19 submachine gun (Navy 3 Round Burst) SD (Aimpoint PRO)",
      shortName: "MP5 SD (Aimpoint PRO)",
      englishName:
        "HK MP5 9x19 submachine gun (Navy 3 Round Burst) SD (Aimpoint PRO)",
    });
  });

  it("leaves everything else alone", () => {
    const items = [unsold];
    expect(applyShopNames(items)).toBe(items);
    expect(shopName(undefined, NAME)).toBe(NAME);
  });
});
