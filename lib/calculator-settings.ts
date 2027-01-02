import {
  ALL_ITEM_CATEGORIES,
  CATEGORY_BY_ID,
  CATEGORY_ID_BY_NAME,
  localizeCategories,
  type ItemCategory,
} from "@/config/item-categories";
import { FLEA_UNLOCK_LEVEL } from "@/config/flea-level-requirements";
import { getItemCategoryIds, getItemFleaLevel } from "@/lib/item-risk";
import { WEAPON_CATEGORY_ID } from "@/lib/item-selector-filters";
import { listRituals } from "@/lib/ritual-tracker-db";
import { createTrackerBackup } from "@/lib/ritual-tracker-export";
import type { SimplifiedItem } from "@/types/SimplifiedItem";

/** Set once saved exclusions include the later "Medical item" category. */
export const MEDICAL_ITEM_MIGRATION_KEY = "cc_migration_medical_item_v1";
const LOW_OFFER_COUNT_THRESHOLD = 5;

/** Saved category exclusions as ids; early versions stored names. */
export function toCategoryIds(saved: string[]): string[] {
  return saved
    .map((value) =>
      CATEGORY_BY_ID.has(value) ? value : CATEGORY_ID_BY_NAME.get(value),
    )
    .filter((id): id is string => Boolean(id));
}

/** The categories the loaded items use, named in the visitor's language. */
export function listItemCategories(
  items: SimplifiedItem[] | undefined,
  translate: (name: string) => string,
  language: string,
): ItemCategory[] {
  const byId = new Map<string, string>();
  for (const item of items ?? []) {
    for (const { id, name } of item.categories_display ?? []) {
      const categoryId = id ?? (name && CATEGORY_ID_BY_NAME.get(name));
      // Prefer the first-seen localized name for this language.
      if (categoryId && !byId.has(categoryId)) byId.set(categoryId, name);
    }
  }
  return localizeCategories(
    byId.size === 0
      ? ALL_ITEM_CATEGORIES
      : Array.from(byId, ([id, name]) => ({ id, name })),
    translate,
    language,
  );
}

/** Applies the category, level and offer settings, keeping each step's result. */
export function applyItemFilters(
  items: SimplifiedItem[],
  settings: {
    excludedCategories: ReadonlySet<string>;
    useLevelFilter: boolean;
    playerLevel: number;
    priceMode: "flea" | "trader";
    useLastOfferCountFilter: boolean;
  },
) {
  const categoryFiltered = items.filter((item) => {
    if (item.name.toLowerCase() === "pestily plague mask") return true; // TEMP FIX
    // Weapons are left out because their real values are unknown, which isn't
    // so for a tested gun. The test only holds for the gun as a trader sells
    // it; flea listings can be missing parts or worn.
    const isKnownGun = item.testedMinimum && settings.priceMode === "trader";
    return !getItemCategoryIds(item).some(
      (id) =>
        settings.excludedCategories.has(id) &&
        !(isKnownGun && id === WEAPON_CATEGORY_ID),
    );
  });
  // Flea levels only limit flea buys; trader prices go by trader levels.
  const levelFiltered =
    settings.useLevelFilter && settings.priceMode === "flea"
      ? categoryFiltered.filter(
          (item) =>
            settings.playerLevel >=
            Math.max(FLEA_UNLOCK_LEVEL, getItemFleaLevel(item)),
        )
      : categoryFiltered;
  const lowOfferFiltered =
    settings.priceMode === "flea" && settings.useLastOfferCountFilter
      ? levelFiltered.filter(
          (item) =>
            typeof item.lastOfferCount !== "number" ||
            item.lastOfferCount >= LOW_OFFER_COUNT_THRESHOLD,
        )
      : levelFiltered;
  return { categoryFiltered, levelFiltered, lowOfferFiltered };
}

/** Saves the settings and ritual history as a file the settings can import. */
export async function downloadProfile(settings: Record<string, unknown>) {
  const data = {
    format: "cultist-circle-profile",
    version: 1,
    ...settings,
    ritualTracker: createTrackerBackup(await listRituals()),
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "cultist-circle-profile.json";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
