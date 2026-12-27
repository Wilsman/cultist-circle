import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ComponentProps } from "react";
import type SettingsPane from "@/components/settings-pane";

let pane: ComponentProps<typeof SettingsPane>;
vi.mock("@/components/settings-pane", () => ({
  default: (props: ComponentProps<typeof SettingsPane>) => {
    pane = props;
    return null;
  },
}));
vi.mock("@/hooks/use-items-data", () => ({
  useItemsData: () => ({ data: [], mutate: vi.fn() }),
}));
vi.mock("@/contexts/language-context", () => {
  const t = (key: string) => key;
  return { useLanguage: () => ({ t, language: "en" }) };
});

import StoredSettingsPane from "@/components/stored-settings-pane";
import { DEFAULT_EXCLUDED_ITEMS } from "@/config/excluded-items";
import { CATEGORY_ID_BY_NAME } from "@/config/item-categories";
import { useAppSettings } from "@/hooks/use-app-settings";

const saved = (key: string) => JSON.parse(localStorage.getItem(key)!);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("settings away from the calculator", () => {
  test("shows what the calculator saved", () => {
    localStorage.setItem("playerLevel", "31");
    localStorage.setItem("excludeIncompatible", "false");
    localStorage.setItem("excludedItems", JSON.stringify(["Salewa"]));
    // Early versions saved category names.
    localStorage.setItem("excludedCategories", JSON.stringify(["Flyer"]));
    render(<StoredSettingsPane onClose={vi.fn()} />);

    expect(pane.playerLevel).toBe(31);
    expect(pane.excludeIncompatible).toBe(false);
    expect(pane.excludedItems).toEqual(
      new Set(["Salewa", ...DEFAULT_EXCLUDED_ITEMS]),
    );
    expect(pane.excludedCategories).toEqual([CATEGORY_ID_BY_NAME.get("Flyer")]);
  });

  test("saves changes and updates the page behind it", () => {
    const page = renderHook(() => useAppSettings());
    render(<StoredSettingsPane onClose={vi.fn()} />);
    act(() => {
      pane.onPlayerLevelChange(42);
      pane.onPriceModeChange("trader");
      pane.onTraderLevelsChange({ ...pane.traderLevels, prapor: 2 });
      pane.onCategoryChange([]);
      pane.onExcludedItemsChange(new Set(["Salewa"]));
    });

    expect(page.result.current.playerLevel).toBe(42);
    expect(page.result.current.priceMode).toBe("trader");
    expect(page.result.current.traderLevels.prapor).toBe(2);
    // The page behind must not write its older values back.
    page.rerender();
    expect(localStorage.getItem("playerLevel")).toBe("42");
    expect(saved("traderLevels").prapor).toBe(2);
    expect(saved("excludedCategories")).toEqual([]);
    expect(saved("excludedItems")).toContain("Salewa");
  });

  test("shows trader prices in Season without losing the saved choice", () => {
    localStorage.setItem("gameMode", "season");
    localStorage.setItem("priceMode", "flea");
    render(<StoredSettingsPane onClose={vi.fn()} />);
    expect(pane.priceMode).toBe("trader");
    expect(pane.fleaOpen).toBe(false);

    // The panel reports its current choice as soon as it opens.
    act(() => pane.onPriceModeChange("trader"));
    expect(localStorage.getItem("priceMode")).toBe("flea");
  });

  test("imports a profile, keeping the items to the saved slots", async () => {
    render(<StoredSettingsPane onClose={vi.fn()} />);
    await act(() =>
      Promise.resolve(
        pane.onImportData(
          JSON.stringify({
            format: "cultist-circle-profile",
            selectedItems: [{ id: "a" }, { id: "b" }, { id: "c" }],
            sacrificeSlotCount: 2,
            sortOption: "most-recent",
            playerLevel: 12,
          }),
        ),
      ),
    );
    expect(saved("selectedItemIds")).toEqual(["a", "b", null, null, null]);
    expect(localStorage.getItem("sacrificeSlotCount")).toBe("2");
    expect(localStorage.getItem("sortOption")).toBe("most-recent");
    expect(localStorage.getItem("playerLevel")).toBe("12");
  });
});
