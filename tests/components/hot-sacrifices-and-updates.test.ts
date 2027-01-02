import { describe, expect, it } from "vitest";

import {
  HOT_SACRIFICES,
  lookalikeOf,
  comboLabel,
  comboSlotIngredients,
  findLoadedCombo,
  meetsThreshold,
  orderCombosForThreshold,
  sortCombosByCost,
  verifiedAlone,
  verifiedTotal,
} from "@/components/hot-sacrifices-panel";
import { NOTIFICATIONS } from "@/components/notification-panel";
import { DEFAULT_EXCLUDED_ITEMS } from "@/config/excluded-items";
import { getSuggestedRitualDurations } from "@/lib/ritual-tracker";

const comboById = (id: string) => {
  const combo = HOT_SACRIFICES.find((candidate) => candidate.id === id);
  if (!combo) throw new Error(`Missing combo ${id}`);
  return combo;
};

describe("Update alerts", () => {
  it("excludes the items the circle rejects", () => {
    expect([...DEFAULT_EXCLUDED_ITEMS]).toEqual(
      expect.arrayContaining([
        "Mei Mei poster",
        "Infected tissue sample",
        "TG-Vi-24 vaccine prototype (B.1.2 strain)",
        "RDA-78 vaccine (Replicative DNA Attenuator)",
        "Bushhell ExfilTrack Portable GPS Navigator",
        "UNTAR radio",
      ]),
    );
  });

  it("keeps standing notices out of the alerts list", () => {
    const notificationIds = NOTIFICATIONS.map(
      (notification) => notification.id,
    );

    expect(notificationIds).not.toContain("submit-recipe");
    expect(notificationIds).not.toContain("weapon-values-warning");
  });
});

describe("Hot sacrifices", () => {
  it("disables the THOR hot sacrifice in every game mode", () => {
    expect(comboById("sas-thor").disabled).toBe(true);
  });

  it("lists working hot sacrifices cheapest first, unpriced last", () => {
    const sorted = sortCombosByCost(HOT_SACRIFICES, {
      "5x-mp5": 300_000,
      "4x-mp5-diary": 200_000,
      "sas-thor": 1,
    });

    expect(sorted.map((combo) => combo.id).slice(0, 2)).toEqual([
      "4x-mp5-diary",
      "5x-mp5",
    ]);
    expect(sorted.some((combo) => combo.disabled)).toBe(false);
    expect(sorted).toHaveLength(
      HOT_SACRIFICES.filter((combo) => !combo.disabled).length,
    );
  });

  it("puts combos below the threshold after those that reach it", () => {
    const costs = {
      "3x-stm-saiga": 50_000,
      "1x-mp5sd-aimpoint-pro": 100_000,
      "5x-mp5": 300_000,
    };

    const at400k = orderCombosForThreshold(HOT_SACRIFICES, costs, 400_000);
    expect(at400k[0].id).toBe("5x-mp5");
    expect(at400k.slice(-2).map((combo) => combo.id)).toEqual([
      "3x-stm-saiga",
      "1x-mp5sd-aimpoint-pro",
    ]);

    const at350k = orderCombosForThreshold(HOT_SACRIFICES, costs, 350_000);
    expect(at350k[0].id).toBe("3x-stm-saiga");
  });

  it("leaves the barter passes out of the G28 combo's slots", () => {
    expect(
      comboSlotIngredients(comboById("labs-g28")).map((item) => item.name),
    ).toEqual(["HK G28 7.62x51 marksman rifle Patrol"]);
    expect(comboSlotIngredients(comboById("4x-mp5-diary"))).toHaveLength(2);
  });

  it("labels combos with counts and their separator", () => {
    expect(comboLabel(comboById("4x-mp5-diary"))).toBe("4× MP5 + Diary");
    expect(comboLabel(comboById("labs-g28"))).toBe("2× NoiceGuy Pass → G28");
  });

  it("detects a loaded combo only on an exact slot match", () => {
    const resolveId = (name: string) => name;
    const g28 = "HK G28 7.62x51 marksman rifle Patrol";
    const mp5 = comboSlotIngredients(comboById("4x-mp5-diary"))[0].name;
    const diary = comboSlotIngredients(comboById("4x-mp5-diary"))[1].name;

    expect(findLoadedCombo(HOT_SACRIFICES, [g28], resolveId)?.id).toBe(
      "labs-g28",
    );
    expect(
      findLoadedCombo(HOT_SACRIFICES, [diary, mp5, mp5, mp5, mp5], resolveId)
        ?.id,
    ).toBe("4x-mp5-diary");
    // An extra or missing item is no longer a tested combo.
    expect(findLoadedCombo(HOT_SACRIFICES, [g28, diary], resolveId)).toBeNull();
    expect(
      findLoadedCombo(HOT_SACRIFICES, [mp5, mp5, mp5, diary], resolveId),
    ).toBeNull();
    expect(findLoadedCombo(HOT_SACRIFICES, [], resolveId)).toBeNull();
  });

  it("knows which items reach their result alone", () => {
    expect(verifiedAlone("ADAR 2-15 5.56x45 carbine PK-06")).toBe(400_000);
    // Only part of a combo, or a combo that needs several.
    expect(verifiedAlone("Diary")).toBe(0);
    expect(
      verifiedAlone("HK MP5 9x19 submachine gun (Navy 3 Round Burst) Default"),
    ).toBe(0);
  });

  it("doesn't call a gun wrong when another combo uses it", () => {
    const plain = "HK MP5 9x19 submachine gun (Navy 3 Round Burst) SD";
    expect(lookalikeOf(`${plain} (Aimpoint PRO)`)?.right).toBe(true);
    expect(lookalikeOf(plain)).toBeNull();
    expect(
      lookalikeOf("ADAR 2-15 5.56x45 carbine Default")?.right,
    ).toBe(false);
  });

  it("raises the total to a verified combo's tested value", () => {
    const g28 = comboById("labs-g28");
    expect(verifiedTotal(163_790, g28)).toBe(g28.minBaseValue);
    expect(verifiedTotal(450_000, g28)).toBe(450_000);
    expect(verifiedTotal(163_790, null)).toBe(163_790);
  });

  it("sets the 14h combo at the 350,001 preset that 14h needs", () => {
    const stm = comboById("3x-stm-saiga");
    expect(meetsThreshold(stm, 350_001)).toBe(true);
    expect(getSuggestedRitualDurations(verifiedTotal(300_000, stm))).toEqual([
      840,
    ]);
  });
});
