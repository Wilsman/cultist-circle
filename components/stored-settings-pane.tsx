"use client";

import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import SettingsPane from "@/components/settings-pane";
import { DEFAULT_EXCLUDED_CATEGORY_IDS } from "@/config/item-categories";
import { DEFAULT_EXCLUDED_ITEMS } from "@/config/excluded-items";
import { useLanguage } from "@/contexts/language-context";
import { useAppSettings, type PriceMode } from "@/hooks/use-app-settings";
import { isFleaOpen } from "@/lib/game-mode";
import { useItemsData } from "@/hooks/use-items-data";
import {
  setStoredValue,
  useLocalStorageState,
} from "@/hooks/use-local-storage-state";
import {
  applyItemFilters,
  downloadProfile,
  listItemCategories,
  MEDICAL_ITEM_MIGRATION_KEY,
  toCategoryIds,
} from "@/lib/calculator-settings";
import { captureEvent } from "@/lib/posthog-client";
import {
  getPersistedSelectedItemIds,
  parsePersistedSelectedItemIds,
  restoreSelectedItemsFromIds,
  SELECTED_ITEM_IDS_STORAGE_KEY,
} from "@/lib/persisted-selected-items";
import { clearRitualHistory } from "@/lib/ritual-tracker-db";
import { importTrackerBackup } from "@/lib/ritual-tracker-export";
import {
  clampSacrificeSlotCount,
  parseSacrificeSlotCount,
  SACRIFICE_SLOT_COUNT_KEY,
} from "@/lib/sacrifice-slots";

const CATEGORY_STORAGE = {
  serialize: (ids: string[]) => JSON.stringify(ids),
  deserialize: (stored: string) => toCategoryIds(JSON.parse(stored)),
};
// The built-in exclusions always apply, as on the calculator.
const ITEM_STORAGE = {
  serialize: (names: Set<string>) => JSON.stringify(Array.from(names)),
  deserialize: (stored: string) =>
    new Set<string>([...JSON.parse(stored), ...DEFAULT_EXCLUDED_ITEMS]),
};

/** The settings panel for pages other than the calculator, saved straight away. */
export default function StoredSettingsPane({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t, language } = useLanguage();
  const settings = useAppSettings();
  const { data: items, mutate } = useItemsData(settings.gameMode);
  const [excludedCategories, setExcludedCategories] = useLocalStorageState<
    string[]
  >(
    "excludedCategories",
    Array.from(DEFAULT_EXCLUDED_CATEGORY_IDS),
    CATEGORY_STORAGE,
  );
  const [excludeIncompatible, setExcludeIncompatible] =
    useLocalStorageState<boolean>("excludeIncompatible", true);
  const [excludedItems, setExcludedItems] = useLocalStorageState<Set<string>>(
    "excludedItems",
    DEFAULT_EXCLUDED_ITEMS,
    ITEM_STORAGE,
  );

  const changeCategories = useCallback(
    (ids: string[]) => {
      // This choice is current, so the calculator must not add to it.
      localStorage.setItem(MEDICAL_ITEM_MIGRATION_KEY, "1");
      setExcludedCategories(ids);
    },
    [setExcludedCategories],
  );

  const fleaOpen = isFleaOpen(settings.gameMode);
  const { setPriceMode } = settings;
  // While the flea is shut the panel shows traders; keep the saved choice.
  const changePriceMode = useCallback(
    (next: PriceMode) => {
      if (fleaOpen) setPriceMode(next);
    },
    [fleaOpen, setPriceMode],
  );

  const { priceMode, useLevelFilter, playerLevel, useLastOfferCountFilter } =
    settings;
  const lowOfferCount = useMemo(() => {
    const { levelFiltered, lowOfferFiltered } = applyItemFilters(items, {
      excludedCategories: new Set(excludedCategories),
      useLevelFilter,
      playerLevel,
      priceMode,
      useLastOfferCountFilter,
    });
    return levelFiltered.length - lowOfferFiltered.length;
  }, [
    items,
    excludedCategories,
    useLevelFilter,
    playerLevel,
    priceMode,
    useLastOfferCountFilter,
  ]);
  const allCategories = useMemo(
    () => listItemCategories(items, (name) => t(name), language),
    [items, t, language],
  );

  async function exportData() {
    const loaded = items.length > 0 ? items : ((await mutate()) ?? []);
    await downloadProfile({
      selectedItems: restoreSelectedItemsFromIds(
        parsePersistedSelectedItemIds(
          localStorage.getItem(SELECTED_ITEM_IDS_STORAGE_KEY),
        ),
        loaded,
      ),
      pinnedItems: Array(5).fill(false),
      sortOption: settings.sortOption,
      sacrificeSlotCount: parseSacrificeSlotCount(
        localStorage.getItem(SACRIFICE_SLOT_COUNT_KEY),
      ),
      excludedCategories,
      excludeIncompatible,
      excludedItems: Array.from(excludedItems),
      fleaPriceType: settings.fleaPriceType,
      priceMode: settings.savedPriceMode,
      traderLevels: settings.traderLevels,
      useLastOfferCountFilter,
      useLevelFilter,
      playerLevel,
    });
  }

  async function importData(data: string) {
    const parsed = JSON.parse(data);
    if (parsed.format === "cultist-circle-ritual-tracker") {
      await importTrackerBackup(parsed);
      return;
    }
    if (parsed.sacrificeSlotCount !== undefined)
      setStoredValue(
        SACRIFICE_SLOT_COUNT_KEY,
        String(clampSacrificeSlotCount(parsed.sacrificeSlotCount)),
      );
    if (parsed.selectedItems) {
      const slots = parseSacrificeSlotCount(
        localStorage.getItem(SACRIFICE_SLOT_COUNT_KEY),
      );
      setStoredValue(
        SELECTED_ITEM_IDS_STORAGE_KEY,
        JSON.stringify(
          getPersistedSelectedItemIds(parsed.selectedItems.slice(0, slots)),
        ),
      );
    }
    if (parsed.sortOption) settings.setSortOption(parsed.sortOption);
    if (parsed.excludedCategories) changeCategories(parsed.excludedCategories);
    if (parsed.excludeIncompatible !== undefined)
      setExcludeIncompatible(parsed.excludeIncompatible);
    if (parsed.excludedItems) setExcludedItems(new Set(parsed.excludedItems));
    if (parsed.fleaPriceType) settings.setFleaPriceType(parsed.fleaPriceType);
    if (parsed.priceMode) settings.setPriceMode(parsed.priceMode);
    if (parsed.traderLevels) settings.setTraderLevels(parsed.traderLevels);
    if (parsed.useLastOfferCountFilter !== undefined)
      settings.setUseLastOfferCountFilter(parsed.useLastOfferCountFilter);
    if (parsed.useLevelFilter !== undefined)
      settings.setUseLevelFilter(parsed.useLevelFilter);
    if (parsed.playerLevel !== undefined)
      settings.setPlayerLevel(parsed.playerLevel);
    if (parsed.ritualTracker) await importTrackerBackup(parsed.ritualTracker);
  }

  async function resetEverything() {
    captureEvent("user_data_reset");
    try {
      await fetch("/api/expire-cookies");
    } catch (error) {
      console.error("Error clearing cookies:", error);
    }
    localStorage.clear();
    // Whatever page this is starts again from the cleared storage.
    window.location.reload();
  }

  return (
    <SettingsPane
      isOpen
      onClose={onClose}
      onHardReset={resetEverything}
      onClearLocalStorage={resetEverything}
      onExportData={exportData}
      onImportData={importData}
      onClearRitualHistory={async () => {
        await clearRitualHistory();
        toast.success(t("Ritual history deleted"), {
          description: t(
            "Active countdowns and completed records were removed.",
          ),
        });
      }}
      onSortChange={settings.setSortOption}
      currentSortOption={settings.sortOption}
      fleaPriceType={settings.fleaPriceType}
      onFleaPriceTypeChange={settings.setFleaPriceType}
      priceMode={priceMode}
      onPriceModeChange={changePriceMode}
      fleaOpen={fleaOpen}
      traderLevels={settings.traderLevels}
      onTraderLevelsChange={settings.setTraderLevels}
      excludedCategories={excludedCategories}
      onCategoryChange={changeCategories}
      allCategories={allCategories}
      excludeIncompatible={excludeIncompatible}
      onExcludeIncompatibleChange={setExcludeIncompatible}
      excludedItems={excludedItems}
      items={items}
      onExcludedItemsChange={setExcludedItems}
      useLastOfferCountFilter={useLastOfferCountFilter}
      onUseLastOfferCountFilterChange={settings.setUseLastOfferCountFilter}
      lowOfferCountFilteredCount={lowOfferCount}
      useLevelFilter={useLevelFilter}
      onUseLevelFilterChange={settings.setUseLevelFilter}
      playerLevel={playerLevel}
      onPlayerLevelChange={settings.setPlayerLevel}
    />
  );
}
