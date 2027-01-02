/* eslint-disable @next/next/no-img-element */
"use client";

import React, {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
  useImperativeHandle,
  forwardRef,
} from "react";
import {
  Copy,
  X as XIcon,
  Pin,
  Edit,
  CircleSlash,
  Trash2,
  Search,
  ListFilter,
  ExternalLink,
  MoreHorizontal,
  Ban,
  CopyPlus,
  CornerDownLeft,
} from "lucide-react";
import Fuse from "fuse.js";
import { rankSearchResults } from "@/lib/item-search-rank";
import {
  pushRecentItemId,
  readRecentItemIds,
  SELECTOR_RECENTS_STORAGE_KEY,
} from "@/lib/item-lookup";
import { SimplifiedItem } from "@/types/SimplifiedItem";
import { TraderLevels } from "@/components/ui/trader-level-selector";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { GunPreview, GunPreviewButton } from "@/components/gun-preview";
import { ItemTooltip } from "@/components/ui/item-tooltip";
import { getRelativeDate, cn } from "@/lib/utils";
import { toast as sonnerToast } from "sonner";
import { useLanguage } from "@/contexts/language-context";

// Import Dropdown components
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

// Import react-window for virtualization
import {
  FixedSizeList as List,
  type FixedSizeList as FixedSizeListInstance,
  type ListChildComponentProps,
} from "react-window";
import AutoSizer from "react-virtualized-auto-sizer";
import { TRADER_AVATARS } from "@/lib/trader-avatars";
import {
  filterManualDiscoveryItems,
  getAccessibleTraderOffer,
  prioritizeDefaultWeapons,
  ALL_CATEGORIES_FILTER,
  type SelectorTraderFilter,
  WEAPON_CATEGORY_ID,
} from "@/lib/item-selector-filters";
import {
  getItemFleaLevel,
  getItemRisks,
  isBrokenExcludedItem,
} from "@/lib/item-risk";

const TRADER_FILTERS: Array<{
  value: keyof TraderLevels;
  label: string;
}> = [
  { value: "prapor", label: "Prapor" },
  { value: "therapist", label: "Therapist" },
  { value: "skier", label: "Skier" },
  { value: "peacekeeper", label: "Peacekeeper" },
  { value: "mechanic", label: "Mechanic" },
  { value: "ragman", label: "Ragman" },
  { value: "jaeger", label: "Jaeger" },
];

export interface ItemSelectorProps {
  /** Every item search can offer; built-in broken exclusions are hidden here. */
  manualDiscoveryItems: SimplifiedItem[];
  selectedItem: SimplifiedItem | null;
  onSelect: (
    selectedItem: SimplifiedItem | null,
    overriddenPrice: number | null | undefined
  ) => void;
  onCopy: () => void;
  onCopyWithToast?: () => void;
  onPin: () => void;
  isPinned: boolean;
  overriddenPrice?: number;
  isAutoPickActive: boolean;
  overriddenPrices: Record<string, number>;
  isExcluded: boolean;
  onToggleExclude: () => void;
  excludedItems: Set<string>;
  fleaPriceType: "lastLowPrice" | "avg24hPrice";
  priceMode: "flea" | "trader";
  traderLevels: TraderLevels;
  remainingThreshold: number;
  itemBonusPercent: number;
  hasAttachedSuggestions?: boolean;
  categoryFilter: string;
  categoryFilterLabel: string;
  traderFilter: SelectorTraderFilter;
  /** Owned count by item id; owned items sort first and get a badge. */
  stashCounts?: ReadonlyMap<string, number>;
  /** How many calculator slots currently hold each item id. */
  stashSelectedCounts?: ReadonlyMap<string, number>;
  /** Player level for "Flea Lv" tags; null when the level filter is off. */
  playerLevel?: number | null;
  /** Tag items with fewer than {@link LOW_OFFER_COUNT} flea offers. */
  flagLowOffers?: boolean;
  /** Nearest filled slot above this one, offered as a one-click repeat. */
  itemAbove?: SimplifiedItem | null;
}

export const LOW_OFFER_COUNT = 5;

/** Recent picks shown when an empty slot's search opens. */
const QUICK_PICK_RECENT_LIMIT = 5;

/** Shortest hidden-item search that gets a "not shown" note. */
const MIN_HIDDEN_MATCH_LENGTH = 3;

export interface ItemSelectorHandle {
  focus: () => void;
}

const ItemSelector = forwardRef<ItemSelectorHandle, ItemSelectorProps>(
  (
    {
      manualDiscoveryItems,
      selectedItem,
      onSelect,
      onCopy,
      onCopyWithToast,
      onPin,
      isPinned,
      overriddenPrice,
      overriddenPrices,
      isExcluded,
      onToggleExclude,
      excludedItems,
      fleaPriceType,
      priceMode,
      traderLevels,
      remainingThreshold,
      itemBonusPercent,
      hasAttachedSuggestions = false,
      categoryFilter,
      categoryFilterLabel,
      traderFilter,
      stashCounts,
      stashSelectedCounts,
      playerLevel = null,
      flagLowOffers = false,
      itemAbove = null,
    },
    ref
  ) => {
    const { t } = useLanguage();
    useEffect(() => {
      if (!Array.isArray(manualDiscoveryItems)) {
        console.debug(
          "Manual discovery items prop is not an array, defaulting to empty array"
        );
      }
    }, [manualDiscoveryItems]);

    const [searchTerm, setSearchTerm] = useState("");
    const [isFocused, setIsFocused] = useState(false);
    // Read on focus so picks made in other slots show up here.
    const [recentIds, setRecentIds] = useState<string[]>([]);
    const [showThresholdMatchesOnly, setShowThresholdMatchesOnly] =
      useState(false);

    // Reset the threshold-only view when focus is lost. Render-phase
    // adjustment replaces the effect to avoid cascading renders.
    const [wasFocused, setWasFocused] = useState(false);
    if (isFocused !== wasFocused) {
      setWasFocused(isFocused);
      if (!isFocused) {
        setShowThresholdMatchesOnly(false);
      }
    }

    useImperativeHandle(ref, () => ({
      focus: () => {
        inputRef.current?.focus();
      },
    }));
    const [priceOverride, setPriceOverride] = useState<string>("");
    const [isPriceOverrideActive, setIsPriceOverrideActive] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(-1);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<FixedSizeListInstance<number> | null>(null);

    const getSearchableNames = useCallback((item: SimplifiedItem) => {
      return [
        item.name,
        item.shortName,
        item.englishName,
        item.englishShortName,
      ].filter(Boolean) as string[];
    }, []);

    const excludedLookup = useMemo(() => {
      return new Set(Array.from(excludedItems, (name) => name.toLowerCase()));
    }, [excludedItems]);

    const bonusMultiplier = useMemo(
      () => 1 + itemBonusPercent / 100,
      [itemBonusPercent]
    );

    // Helper: compute effective price and chosen vendor info
    const getEffectivePriceInfo = useCallback(
      (
        item: SimplifiedItem | null | undefined
      ): {
        price: number | null;
        vendorName?: keyof TraderLevels;
        minTraderLevel?: number;
      } => {
        if (!item) return { price: null };
        if (priceMode === "flea") {
          const fleaVal = item[fleaPriceType as "lastLowPrice" | "avg24hPrice"];
          return { price: typeof fleaVal === "number" ? fleaVal : null };
        }
        // trader mode
        const offers = item.buyFor ?? [];
        let best: {
          price: number;
          vendorName: keyof TraderLevels;
          minTraderLevel?: number;
        } | null = null;
        for (const offer of offers) {
          const vendorName = offer.vendor?.normalizedName as string | undefined;
          const minLevel =
            offer.vendor && "minTraderLevel" in offer.vendor
              ? (offer.vendor as { minTraderLevel?: number }).minTraderLevel
              : undefined;
          if (!vendorName) continue;
          const key = vendorName as keyof TraderLevels;
          const userLevel = traderLevels[key as keyof TraderLevels];
          if (userLevel === undefined) continue; // not a trader or unknown vendor
          if (minLevel !== undefined && minLevel > userLevel) continue; // not eligible
          const price = offer.priceRUB;
          if (typeof price === "number") {
            if (best === null || price > best.price)
              best = { price, vendorName: key, minTraderLevel: minLevel };
          }
        }
        return best
          ? {
              price: best.price,
              vendorName: best.vendorName,
              minTraderLevel: best.minTraderLevel,
            }
          : { price: null };
      },
      [fleaPriceType, priceMode, traderLevels]
    );

    useEffect(() => {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (cancelled) return;
        if (selectedItem && overriddenPrice !== undefined) {
          const next = overriddenPrice.toString();
          setIsPriceOverrideActive(true);
          setPriceOverride(next);
        } else {
          setIsPriceOverrideActive(false);
          setPriceOverride("");
        }
      });
      return () => {
        cancelled = true;
      };
    }, [selectedItem, overriddenPrice]);

    const filteredDiscoveryItems = useMemo(() => {
      return filterManualDiscoveryItems(
        Array.isArray(manualDiscoveryItems) ? manualDiscoveryItems : [],
        categoryFilter === ALL_CATEGORIES_FILTER ? null : categoryFilter,
        traderFilter === "any" ? null : traderFilter,
        traderLevels
      );
    }, [categoryFilter, manualDiscoveryItems, traderFilter, traderLevels]);

    // Search shows everything except the built-in items that can't be used
    // in the circle; those are kept aside so a search can explain them.
    const { normalCandidateItems, hiddenBrokenItems } = useMemo(() => {
      const shown: SimplifiedItem[] = [];
      const hidden: SimplifiedItem[] = [];
      for (const item of filteredDiscoveryItems) {
        if (isBrokenExcludedItem(item, excludedLookup)) {
          hidden.push(item);
        } else if (item.basePrice > 0) {
          shown.push(item);
        }
      }
      return { normalCandidateItems: shown, hiddenBrokenItems: hidden };
    }, [excludedLookup, filteredDiscoveryItems]);

    // Quick picks ignore the search filters: they are items the user chose.
    const quickPicks = useMemo(() => {
      const usable = (item: SimplifiedItem | null | undefined) =>
        !!item &&
        item.basePrice > 0 &&
        !isBrokenExcludedItem(item, excludedLookup);
      const above = usable(itemAbove) ? itemAbove : null;
      const byId = new Map(
        (Array.isArray(manualDiscoveryItems) ? manualDiscoveryItems : []).map(
          (item) => [item.id, item] as const
        )
      );
      const recents: SimplifiedItem[] = [];
      for (const id of recentIds) {
        if (recents.length >= QUICK_PICK_RECENT_LIMIT) break;
        if (id === above?.id) continue;
        const item = byId.get(id);
        if (usable(item)) recents.push(item as SimplifiedItem);
      }
      return { above, recents };
    }, [excludedLookup, itemAbove, manualDiscoveryItems, recentIds]);

    const thresholdCandidateItems = useMemo(() => {
      return [...normalCandidateItems]
        .filter(
          (item) => item.basePrice * bonusMultiplier >= remainingThreshold
        )
        .sort((a, b) => {
          const priceA = getEffectivePriceInfo(a).price;
          const priceB = getEffectivePriceInfo(b).price;
          const ratioA =
            typeof priceA === "number" && priceA > 0
              ? (a.basePrice * bonusMultiplier) / priceA
              : null;
          const ratioB =
            typeof priceB === "number" && priceB > 0
              ? (b.basePrice * bonusMultiplier) / priceB
              : null;

          if (ratioA !== null && ratioB !== null && ratioA !== ratioB) {
            return ratioB - ratioA;
          }
          if (ratioA !== null && ratioB === null) return -1;
          if (ratioA === null && ratioB !== null) return 1;

          return a.basePrice - b.basePrice || a.name.localeCompare(b.name);
        });
    }, [
      bonusMultiplier,
      getEffectivePriceInfo,
      normalCandidateItems,
      remainingThreshold,
    ]);

    const searchableItems = useMemo(() => {
      const candidates = showThresholdMatchesOnly
        ? thresholdCandidateItems
        : normalCandidateItems;

      return categoryFilter === WEAPON_CATEGORY_ID
        ? prioritizeDefaultWeapons(candidates)
        : candidates;
    }, [
      categoryFilter,
      normalCandidateItems,
      showThresholdMatchesOnly,
      thresholdCandidateItems,
    ]);

    // Initialize Fuse.js for searching
    const fuse = useMemo(() => {
      try {
        return new Fuse(searchableItems, {
          keys: [
            { name: "name", weight: 0.7 },
            { name: "shortName", weight: 0.3 },
            { name: "englishName", weight: 0.7 },
            { name: "englishShortName", weight: 0.3 },
          ],
          threshold: 0.4,
          includeScore: true,
          ignoreLocation: true,
          minMatchCharLength: 1,
        });
      } catch (e) {
        console.debug("Fuse initialization error or empty items array", e);
        return null;
      }
    }, [searchableItems]);

    // Debounce the search term
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState(searchTerm);

    useEffect(() => {
      const handler = setTimeout(() => {
        setDebouncedSearchTerm(searchTerm);
      }, 150);
      return () => {
        clearTimeout(handler);
      };
    }, [searchTerm]);

    // Filter items based on search
    const filteredItems = useMemo(() => {
      if (searchableItems.length === 0) return [];

      // Owned stash items first, preserving the existing order within each part.
      const stashFirst = (list: SimplifiedItem[]): SimplifiedItem[] => {
        if (!stashCounts?.size) return list;
        const owned: SimplifiedItem[] = [];
        const rest: SimplifiedItem[] = [];
        for (const item of list) {
          (stashCounts.has(item.id) ? owned : rest).push(item);
        }
        return owned.concat(rest);
      };

      let results: SimplifiedItem[];
      if (isFocused && !debouncedSearchTerm) {
        results = searchableItems;
      } else if (!debouncedSearchTerm) {
        return [];
      } else if (!fuse) {
        results = searchableItems;
      } else {
        results = rankSearchResults(
          fuse.search(debouncedSearchTerm),
          debouncedSearchTerm,
          getSearchableNames
        );
      }
      if (!showThresholdMatchesOnly) {
        return stashFirst(
          categoryFilter === WEAPON_CATEGORY_ID
            ? prioritizeDefaultWeapons(results)
            : results,
        );
      }
      const thresholdSorted = [...results].sort((a, b) => {
        const ratioA =
          (getEffectivePriceInfo(a).price ?? 0) > 0
            ? (a.basePrice * bonusMultiplier) /
              (getEffectivePriceInfo(a).price as number)
            : Number.NEGATIVE_INFINITY;
        const ratioB =
          (getEffectivePriceInfo(b).price ?? 0) > 0
            ? (b.basePrice * bonusMultiplier) /
              (getEffectivePriceInfo(b).price as number)
            : Number.NEGATIVE_INFINITY;

        if (ratioA !== ratioB) {
          return ratioB - ratioA;
        }

        return a.basePrice - b.basePrice || a.name.localeCompare(b.name);
      });

      return stashFirst(
        categoryFilter === WEAPON_CATEGORY_ID
          ? prioritizeDefaultWeapons(thresholdSorted)
          : thresholdSorted,
      );
    }, [
      bonusMultiplier,
      categoryFilter,
      debouncedSearchTerm,
      fuse,
      getEffectivePriceInfo,
      getSearchableNames,
      isFocused,
      searchableItems,
      showThresholdMatchesOnly,
      stashCounts,
    ]);

    const inlineSuggestionItem = useMemo(() => {
      const normalizedTerm = searchTerm.trim().toLowerCase();
      if (!normalizedTerm) return null;
      for (const item of searchableItems) {
        const searchableNames = getSearchableNames(item);
        const matches = searchableNames.some((name) =>
          name.toLowerCase().startsWith(normalizedTerm)
        );
        if (matches) {
          return item;
        }
      }
      return null;
    }, [getSearchableNames, searchableItems, searchTerm]);

    const inlineSuggestionText = inlineSuggestionItem?.name ?? "";
    const hasInlineSuggestion =
      !!inlineSuggestionText &&
      inlineSuggestionText.toLowerCase() !== searchTerm.trim().toLowerCase();
    const suggestionRemainder = hasInlineSuggestion
      ? inlineSuggestionText.slice(
          Math.min(inlineSuggestionText.length, searchTerm.trim().length)
        )
      : "";

    useEffect(() => {
      // Nothing is pre-highlighted before typing, so Enter on an empty search
      // repeats the item above instead of picking the first of 5,000 items.
      let nextIndex = -1;
      if (isFocused && filteredItems.length > 0 && debouncedSearchTerm.trim()) {
        nextIndex = 0;
      }
      let cancelled = false;
      Promise.resolve().then(() => {
        if (!cancelled) {
          setHighlightedIndex(nextIndex);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [
      categoryFilter,
      debouncedSearchTerm,
      filteredItems.length,
      isFocused,
      traderFilter,
    ]);

    useEffect(() => {
      if (!isFocused || highlightedIndex < 0) return;
      listRef.current?.scrollToItem(highlightedIndex);
    }, [highlightedIndex, isFocused]);

    // Handle selection
    const handleSelect = useCallback(
      (item: SimplifiedItem | null) => {
        let overriddenPriceToPass: number | undefined | null = undefined;
        if (item) {
          pushRecentItemId(item.id, SELECTOR_RECENTS_STORAGE_KEY);
          if (overriddenPrice !== undefined) {
            overriddenPriceToPass = overriddenPrice;
          } else if (priceOverride) {
            overriddenPriceToPass = Number(priceOverride);
          }
        }
        onSelect(item, overriddenPriceToPass);
        setSearchTerm("");
        setIsFocused(false);
        setShowThresholdMatchesOnly(false);
        setPriceOverride(
          overriddenPriceToPass !== undefined && overriddenPriceToPass !== null
            ? overriddenPriceToPass.toString()
            : ""
        );
      },
      [onSelect, overriddenPrice, priceOverride]
    );

    // Handle removing the selected item
    const handleRemove = useCallback(() => {
      if (isPinned) {
        onPin();
      }
      handleSelect(null);
    }, [isPinned, onPin, handleSelect]);

    // Clear price override
    const clearPriceOverride = useCallback(() => {
      setPriceOverride("");
      setIsPriceOverrideActive(false);
      if (selectedItem) {
        onSelect(selectedItem, null);
      }
    }, [onSelect, selectedItem]);

    // Toggle price override
    const togglePriceOverride = useCallback(() => {
      if (!isPriceOverrideActive) {
        setIsPriceOverrideActive(true);
        if (selectedItem && overriddenPrice !== undefined) {
          setPriceOverride(overriddenPrice.toString());
        }
      } else {
        setIsPriceOverrideActive(false);
        if (selectedItem) {
          onSelect(selectedItem, null);
          setPriceOverride("");
        }
      }
    }, [isPriceOverrideActive, selectedItem, overriddenPrice, onSelect]);

    // Debounce price override updates
    useEffect(() => {
      const handler = setTimeout(() => {
        if (!selectedItem || !isPriceOverrideActive || !priceOverride) return;
        const nextValue = Number(priceOverride) || 0;
        if (overriddenPrice !== undefined && overriddenPrice === nextValue)
          return;
        onSelect(selectedItem, nextValue);
      }, 500);
      return () => clearTimeout(handler);
    }, [
      priceOverride,
      selectedItem,
      isPriceOverrideActive,
      overriddenPrice,
      onSelect,
    ]);

    // Handle changes in the override input
    const handlePriceOverride = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        if (/^\d*$/.test(value)) {
          setPriceOverride(value);
        }
      },
      []
    );

    // Copy item name (with optional toast)
    const handleCopy = useCallback(() => {
      onCopy();
      if (onCopyWithToast) {
        onCopyWithToast();
      } else {
        sonnerToast(t("Name Copied"), {
          description: selectedItem
            ? t("{name} copied to clipboard", { name: selectedItem.name })
            : t("Item copied to clipboard"),
        });
      }
    }, [onCopy, onCopyWithToast, selectedItem, t]);

    const acceptInlineSuggestion = useCallback(() => {
      if (!hasInlineSuggestion) return false;
      setSearchTerm(inlineSuggestionText);
      requestAnimationFrame(() => {
        const length = inlineSuggestionText.length;
        inputRef.current?.setSelectionRange(length, length);
      });
      return true;
    }, [hasInlineSuggestion, inlineSuggestionText]);

    const handleInputKeyDown = useCallback(
      (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "ArrowDown") {
          if (!filteredItems.length) return;
          event.preventDefault();
          setHighlightedIndex((prev) => {
            if (filteredItems.length === 0) return -1;
            const next =
              prev < 0 ? 0 : prev >= filteredItems.length - 1 ? 0 : prev + 1;
            return next;
          });
          return;
        }
        if (event.key === "ArrowUp") {
          if (!filteredItems.length) return;
          event.preventDefault();
          setHighlightedIndex((prev) => {
            if (filteredItems.length === 0) return -1;
            const next =
              prev <= 0 ? filteredItems.length - 1 : Math.max(prev - 1, 0);
            return next;
          });
          return;
        }
        if (event.key === "Enter") {
          if (highlightedIndex >= 0 && filteredItems[highlightedIndex]) {
            event.preventDefault();
            handleSelect(filteredItems[highlightedIndex]);
            return;
          }
          if (inlineSuggestionItem) {
            event.preventDefault();
            handleSelect(inlineSuggestionItem);
            return;
          }
          if (!searchTerm.trim() && quickPicks.above) {
            event.preventDefault();
            handleSelect(quickPicks.above);
          }
          return;
        }
        if (event.key === "Tab") {
          if (acceptInlineSuggestion()) {
            event.preventDefault();
          }
          return;
        }
        if (
          event.key === "ArrowRight" &&
          hasInlineSuggestion &&
          inputRef.current &&
          inputRef.current.selectionStart === inputRef.current.value.length &&
          inputRef.current.selectionEnd === inputRef.current.value.length
        ) {
          event.preventDefault();
          acceptInlineSuggestion();
          return;
        }
        if (event.key === "Escape") {
          if (searchTerm) {
            event.preventDefault();
            setSearchTerm("");
          } else {
            inputRef.current?.blur();
            setIsFocused(false);
          }
        }
      },
      [
        acceptInlineSuggestion,
        filteredItems,
        handleSelect,
        hasInlineSuggestion,
        highlightedIndex,
        inlineSuggestionItem,
        quickPicks.above,
        searchTerm,
      ]
    );

    const selectedTraderLabel =
      traderFilter === "any"
        ? null
        : TRADER_FILTERS.find((trader) => trader.value === traderFilter)?.label;
    const selectedCategoryLabel =
      categoryFilter === ALL_CATEGORIES_FILTER ? null : categoryFilterLabel;
    const activeDiscoveryFilterCount =
      (selectedCategoryLabel ? 1 : 0) + (selectedTraderLabel ? 1 : 0);
    const activeDiscoveryFilterLabel = [
      selectedCategoryLabel,
      selectedTraderLabel
        ? `${selectedTraderLabel} LL${traderLevels[traderFilter as keyof TraderLevels]}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");

    const emptyStateMessage = useMemo(() => {
      if (!showThresholdMatchesOnly) {
        if (selectedCategoryLabel && selectedTraderLabel) {
          return t("No {category} items match this search and {trader}", {
            category: selectedCategoryLabel,
            trader: selectedTraderLabel,
          });
        }
        if (selectedCategoryLabel) {
          return t("No {category} items match your search", {
            category: selectedCategoryLabel,
          });
        }
        if (selectedTraderLabel) {
          return t("No items match this search and {trader}", {
              trader: selectedTraderLabel,
          });
        }
        return t("No items matching your search");
      }
      if (thresholdCandidateItems.length === 0) {
        return remainingThreshold > 0
          ? t("No single item can hit the remaining ₽{amount}", {
              amount: Math.ceil(remainingThreshold).toLocaleString(),
            })
          : t("No valid items available for the threshold view");
      }
      if (debouncedSearchTerm.trim()) {
        return t('No threshold-matching items found for "{term}"', {
          term: debouncedSearchTerm.trim(),
        });
      }
      return t("No items matching your threshold view");
    }, [
      debouncedSearchTerm,
      remainingThreshold,
      selectedCategoryLabel,
      selectedTraderLabel,
      showThresholdMatchesOnly,
      t,
      thresholdCandidateItems.length,
    ]);

    const thresholdStatusLabel =
      remainingThreshold > 0
        ? t("Need ₽{amount} more", {
            amount: Math.ceil(remainingThreshold).toLocaleString(),
          })
        : t("Target met");

    const highlightMatch = useCallback(
      (text: string): React.ReactNode => {
        const term = debouncedSearchTerm.trim();
        if (!term) return text;
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(`(${escaped})`, "ig");
        return text.split(regex).map((segment, idx) => {
          if (!segment) {
            return <React.Fragment key={`empty-${idx}`}></React.Fragment>;
          }
          if (idx % 2 === 1) {
            return (
              <span key={`${segment}-${idx}`} className="text-primary">
                {segment}
              </span>
            );
          }
          return <span key={`${segment}-${idx}`}>{segment}</span>;
        });
      },
      [debouncedSearchTerm]
    );

    const getRowTags = useCallback(
      (item: SimplifiedItem) => {
        const tags: Array<{
          key: string;
          label: string;
          title: string;
          tone: "good" | "warn" | "info";
        }> = [];
        for (const risk of getItemRisks(item)) {
          if (risk === "unverified-value") {
            tags.push({
              key: risk,
              label: t("Unverified"),
              title: t("Base value isn't confirmed, so the timer may not match"),
              tone: "warn",
            });
          } else if (risk === "tested-minimum") {
            tags.push({
              key: risk,
              label: t("Tested min"),
              title: t(
                "This is the least these guns are worth in our tests. It only counts for the exact gun as sold: every factory part on, unloaded and at 100% durability."
              ),
              tone: "good",
            });
          } else if (risk === "has-uses") {
            tags.push({
              key: risk,
              label: t("Has uses"),
              title: t("The cheapest flea listing may be a partly used copy"),
              tone: "warn",
            });
          } else {
            tags.push({
              key: risk,
              label: t("Per round"),
              title: t("Price and base value are for a single round"),
              tone: "info",
            });
          }
        }
        if (playerLevel !== null) {
          const fleaLevel = getItemFleaLevel(item);
          if (fleaLevel > playerLevel) {
            tags.push({
              key: "flea-level",
              label: t("Flea Lv {level}", { level: fleaLevel }),
              title: t("You can't buy this on the flea market until level {level}", {
                level: fleaLevel,
              }),
              tone: "info",
            });
          }
        }
        if (
          flagLowOffers &&
          priceMode === "flea" &&
          (item.lastOfferCount ?? 0) < LOW_OFFER_COUNT
        ) {
          tags.push({
            key: "few-offers",
            label: t("Few offers"),
            title: t("Fewer than {count} flea offers, so the price may not hold", {
              count: LOW_OFFER_COUNT,
            }),
            tone: "info",
          });
        }
        return tags;
      },
      [flagLowOffers, playerLevel, priceMode, t]
    );

    // Built-in broken items that match the search, named so users know why
    // they are missing.
    const hiddenSearchMatches = useMemo(() => {
      const term = debouncedSearchTerm.trim().toLowerCase();
      if (term.length < MIN_HIDDEN_MATCH_LENGTH) return [];
      return hiddenBrokenItems
        .filter((item) =>
          getSearchableNames(item).some((name) =>
            name.toLowerCase().includes(term)
          )
        )
        .slice(0, 3)
        .map((item) => item.name);
    }, [debouncedSearchTerm, getSearchableNames, hiddenBrokenItems]);

    // Row component for react-window (dropdown list item). The highlighted
    // index comes in as data: a new Row would rebuild every row on hover.
    const Row = useCallback(
      ({
        index,
        style,
        data: highlightedRow,
      }: ListChildComponentProps<number>) => {
        const item = filteredItems[index];
        const itemOverriddenPrice = overriddenPrices[item.id];
        const effectiveInfo = getEffectivePriceInfo(item);
        const displayedPrice =
          itemOverriddenPrice !== undefined
            ? itemOverriddenPrice
            : effectiveInfo.price ?? null;
        const isOverridden = itemOverriddenPrice !== undefined;
        const selectedTraderOffer =
          traderFilter === "any"
            ? undefined
            : getAccessibleTraderOffer(item, traderFilter, traderLevels);
        const rowTraderLabel =
          traderFilter === "any"
            ? null
            : TRADER_FILTERS.find((trader) => trader.value === traderFilter)
                ?.label;

        return (
          <div
            style={style}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleSelect(item)}
            className={cn(
              "group px-3 py-2 cursor-pointer flex items-center transition-all active:scale-[0.98]",
              highlightedRow === index ? "bg-white/10" : "hover:bg-white/5"
            )}
            onMouseEnter={() => setHighlightedIndex(index)}
          >
            {item.iconLink && (
              <div className="relative p-1 bg-white/5 border border-white/10 rounded-md mr-3 group-hover:border-primary/30 transition-colors">
                <GunPreview item={item} keepFocus>
                  <img
                    src={item.iconLink}
                    alt={item.name}
                    className="w-10 h-10 object-contain"
                  />
                </GunPreview>
              </div>
            )}
            <div className="flex-1 min-w-0 flex flex-col justify-center">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-semibold text-sm text-slate-100 group-hover:text-primary transition-colors">
                  {highlightMatch(item.name)}
                </span>
                {getRowTags(item).map((tag) => (
                  <span
                    key={tag.key}
                    title={tag.title}
                    className={cn(
                      "shrink-0 rounded border px-1 text-[9px] font-bold uppercase tracking-wider",
                      tag.tone === "warn"
                        ? "border-amber-400/25 bg-amber-400/[0.08] text-amber-300/90"
                        : tag.tone === "good"
                          ? "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300/90"
                          : "border-white/15 bg-white/5 text-slate-300/80"
                    )}
                  >
                    {tag.label}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] font-extrabold text-emerald-500/90 uppercase tracking-wider">
                  <span className="mr-1 font-semibold text-emerald-500/60">
                    {t("Base")}
                  </span>
                  ₽{(item.basePrice || 0).toLocaleString()}
                </span>
                {stashCounts?.has(item.id) && (
                  <span className="rounded border border-cyan-300/20 bg-cyan-300/[0.07] px-1 text-[9px] font-bold uppercase tracking-wider text-cyan-300/90">
                    {t("In stash ×{count}", {
                      count: stashCounts.get(item.id) ?? 0,
                    })}
                  </span>
                )}
                <span className="h-0.5 w-0.5 rounded-full bg-white/10" />
                <span
                  className={cn(
                    "text-[9px] font-semibold uppercase tracking-widest opacity-60",
                    isOverridden ? "text-amber-400/80" : "text-primary/90"
                  )}
                >
                  {priceMode === "flea" ? t("Flea") : t("Trader")}:{" "}
                  {typeof displayedPrice === "number"
                    ? `₽${displayedPrice.toLocaleString()}`
                    : "N/A"}
                </span>
                {selectedTraderOffer &&
                  traderFilter !== "any" &&
                  rowTraderLabel && (
                    <>
                      <span className="h-0.5 w-0.5 shrink-0 rounded-full bg-white/10" />
                      <span className="flex min-w-0 items-center gap-1 text-[9px] font-semibold text-amber-200/80">
                        <img
                          src={TRADER_AVATARS[traderFilter]}
                          alt=""
                          aria-hidden
                          className="h-3.5 w-3.5 shrink-0 rounded-full object-cover"
                        />
                        <span className="truncate">
                          {rowTraderLabel} LL
                          {selectedTraderOffer.vendor.minTraderLevel ?? 1}
                        </span>
                      </span>
                    </>
                  )}
              </div>
            </div>
            <GunPreviewButton item={item} />
          </div>
        );
      },
      [
        filteredItems,
        getEffectivePriceInfo,
        getRowTags,
        handleSelect,
        highlightMatch,
        overriddenPrices,
        priceMode,
        stashCounts,
        t,
        traderFilter,
        traderLevels,
      ]
    );

    return (
      <TooltipProvider>
        <div className="relative w-full">
          {!selectedItem ? (
            <div className="relative">
              <div
                data-suggestions-attached={
                  hasAttachedSuggestions ? "true" : undefined
                }
                className={cn(
                  "flex items-center gap-3 px-4 py-3 bg-black/40 border transition-all duration-200 rounded-xl",
                  hasAttachedSuggestions && "rounded-b-none",
                  isFocused
                    ? "border-primary/50 shadow-[0_0_20px_rgba(0,255,255,0.1)]"
                    : "border-white/10"
                )}
              >
                <Search
                  className={cn(
                    "h-4 w-4 transition-colors",
                    isFocused ? "text-primary" : "text-white/30"
                  )}
                />
                <div className="relative flex-1">
                  {isFocused && hasInlineSuggestion && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 left-0 flex items-center text-sm font-medium text-white/25"
                    >
                      <span className="text-transparent">{searchTerm}</span>
                      <span>{suggestionRemainder}</span>
                    </span>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      ref={inputRef}
                      onFocus={() => {
                        setRecentIds(
                          readRecentItemIds(SELECTOR_RECENTS_STORAGE_KEY)
                        );
                        setIsFocused(true);
                      }}
                      onBlur={() =>
                        setTimeout(() => {
                          setIsFocused(false);
                        }, 200)
                      }
                      type="text"
                      value={searchTerm}
                      onKeyDown={handleInputKeyDown}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder={t("Search items...")}
                      className={cn(
                        "relative z-10 w-full bg-transparent text-sm font-medium text-white outline-none placeholder:text-white/20",
                        activeDiscoveryFilterCount > 0
                          ? "pr-10 sm:pr-28"
                          : "sm:pr-6"
                      )}
                    />
                    {!isFocused &&
                      !searchTerm &&
                      (activeDiscoveryFilterCount > 0 || !quickPicks.above) && (
                      <div className="pointer-events-none absolute right-0 flex items-center">
                        {activeDiscoveryFilterCount > 0 ? (
                          <span
                            className="flex items-center gap-1 rounded-md border border-amber-400/25 bg-amber-400/10 px-1.5 py-1 text-[8px] font-bold uppercase tracking-[0.1em] text-amber-200"
                            aria-label={t("Search filters active: {filters}", {
                              filters: activeDiscoveryFilterLabel,
                            })}
                          >
                            <ListFilter className="h-3 w-3" aria-hidden />
                            <span className="hidden sm:inline">
                              {t("Search filter")}
                            </span>
                            <span>{activeDiscoveryFilterCount}</span>
                          </span>
                        ) : (
                          <span className="hidden rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-tighter text-white/20 sm:inline">
                            /
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {!isFocused && !searchTerm && quickPicks.above && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(quickPicks.above)}
                    title={t("Add {name} again", {
                      name: quickPicks.above.name,
                    })}
                    className="group/repeat flex max-w-[60%] shrink-0 items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 py-1 pl-2 pr-1 text-primary transition-colors hover:border-primary/60 hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60"
                  >
                    <CopyPlus className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider">
                      {t("Same as above")}
                    </span>
                    <span className="flex min-w-0 items-center gap-1 rounded-md bg-black/30 py-0.5 pl-0.5 pr-0.5 text-[11px] font-semibold text-slate-200 group-hover/repeat:text-white sm:pr-1.5">
                      {quickPicks.above.iconLink && (
                        <img
                          src={quickPicks.above.iconLink}
                          alt=""
                          aria-hidden
                          className="h-5 w-5 shrink-0 object-contain"
                        />
                      )}
                      <span className="hidden truncate sm:inline">
                        {quickPicks.above.shortName || quickPicks.above.name}
                      </span>
                    </span>
                  </button>
                )}
              </div>

              {isFocused && hasInlineSuggestion && (
                <div className="flex items-center gap-2 px-4 pt-2 text-[11px] text-white/50">
                  <span className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-white/70">
                    {t("Tab")}
                  </span>
                  <span className="truncate">
                    {t('Autocomplete to "{value}"', {
                      value: inlineSuggestionText,
                    })}
                  </span>
                </div>
              )}

              {isFocused && (
                <div className="absolute top-full left-0 right-0 z-[100] bg-black border border-white/10 rounded-xl shadow-2xl overflow-hidden">
                  <div
                    className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3"
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-200">
                      <Checkbox
                        aria-label={t("Show items that hit threshold first")}
                        checked={showThresholdMatchesOnly}
                        onCheckedChange={(checked) =>
                          setShowThresholdMatchesOnly(checked === true)
                        }
                        className="border-white/20 data-[state=checked]:bg-emerald-400 data-[state=checked]:text-slate-950"
                      />
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          setShowThresholdMatchesOnly((current) => !current)
                        }
                        className="truncate text-left text-xs font-medium text-slate-200 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/20"
                      >
                        {t("Show items that hit threshold first")}
                      </button>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]",
                        remainingThreshold > 0
                          ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                          : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                      )}
                    >
                      {thresholdStatusLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-slate-950/35 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <ListFilter
                        className={cn(
                          "h-3.5 w-3.5 shrink-0",
                          activeDiscoveryFilterCount > 0
                            ? "text-amber-300"
                            : "text-slate-600"
                        )}
                        aria-hidden
                      />
                      <span className="truncate text-[10px] font-semibold text-slate-400">
                        {activeDiscoveryFilterCount > 0
                          ? activeDiscoveryFilterLabel
                          : t("All categories · Any trader")}
                      </span>
                    </div>
                    <span
                      className="shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-1 font-mono text-[9px] text-slate-400"
                      aria-label={t("{count} matching items", {
                        count: filteredItems.length.toLocaleString(),
                      })}
                    >
                      {filteredItems.length.toLocaleString()}
                    </span>
                  </div>
                  {!searchTerm.trim() &&
                    (quickPicks.above || quickPicks.recents.length > 0) && (
                      <div
                        className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-slate-950/40 px-3 py-2"
                        onMouseDown={(e) => e.preventDefault()}
                        data-testid="selector-quick-picks"
                      >
                        {quickPicks.above && (
                          <button
                            type="button"
                            onClick={() => handleSelect(quickPicks.above)}
                            aria-label={t("Add {name} again", {
                              name: quickPicks.above.name,
                            })}
                            className="flex min-w-0 max-w-full items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 py-1 pl-1.5 pr-2 text-[11px] font-semibold text-white transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60"
                          >
                            <CopyPlus
                              className="h-3.5 w-3.5 shrink-0 text-primary"
                              aria-hidden
                            />
                            <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-primary/90">
                              {t("Same as above")}
                            </span>
                            {quickPicks.above.iconLink && (
                              <img
                                src={quickPicks.above.iconLink}
                                alt=""
                                aria-hidden
                                className="h-5 w-5 shrink-0 object-contain"
                              />
                            )}
                            <span className="truncate">
                              {quickPicks.above.shortName ||
                                quickPicks.above.name}
                            </span>
                            <CornerDownLeft
                              className="hidden h-3 w-3 shrink-0 text-white/40 sm:block"
                              aria-label={t("Enter")}
                            />
                          </button>
                        )}
                        {quickPicks.recents.length > 0 && (
                          <span className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {t("Recent")}
                          </span>
                        )}
                        {quickPicks.recents.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelect(item)}
                            title={item.name}
                            aria-label={t("Add {name} again", {
                              name: item.name,
                            })}
                            className="flex min-w-0 max-w-[10rem] items-center gap-1 rounded-md border border-white/10 bg-white/5 py-1 pl-1 pr-2 text-[11px] font-semibold text-slate-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60"
                          >
                            {item.iconLink && (
                              <img
                                src={item.iconLink}
                                alt=""
                                aria-hidden
                                className="h-5 w-5 shrink-0 object-contain"
                              />
                            )}
                            <span className="truncate">
                              {item.shortName || item.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  {hiddenSearchMatches.length > 0 && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 border-b border-amber-400/25 bg-amber-500/10 px-4 py-2.5"
                      onMouseDown={(e) => e.preventDefault()}
                    >
                      <Ban
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-amber-100">
                          {t("Can't be sacrificed: {names}", {
                            names: hiddenSearchMatches.join(", "),
                          })}
                        </p>
                        <p className="text-[11px] text-amber-200/70">
                          {t(
                            "The circle doesn't accept these items, so they aren't in this list."
                          )}
                        </p>
                      </div>
                    </div>
                  )}
                  <div className="max-h-[268px]">
                    {filteredItems.length > 0 ? (
                      <AutoSizer disableHeight>
                        {({ width }) => (
                          <List
                            ref={listRef}
                            height={Math.min(filteredItems.length * 56, 268)}
                            itemCount={filteredItems.length}
                            itemData={highlightedIndex}
                            itemSize={56}
                            width={width}
                          >
                            {Row}
                          </List>
                        )}
                      </AutoSizer>
                    ) : (
                      <div className="p-8 text-center text-white/30 text-sm font-medium">
                        {emptyStateMessage}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              className={cn(
                "relative group bg-black/40 border rounded-xl overflow-hidden transition-all duration-300",
                isPinned
                  ? "border-amber-500/50 shadow-[0_0_20px_rgba(245,158,11,0.1)]"
                  : "border-white/10 hover:border-white/20"
              )}
            >
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center p-3 sm:p-4 gap-4">
                  {/* Item Icon & Basic Info */}
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="relative shrink-0 w-16 h-16 sm:w-20 sm:h-20 bg-white/5 border border-white/10 rounded-lg flex items-center justify-center group-hover:border-primary/30 transition-colors">
                      {selectedItem.parts?.length ? (
                        <GunPreview item={selectedItem} tap>
                          <img
                            src={selectedItem.iconLink || undefined}
                            alt={selectedItem.name}
                            className="w-full h-full object-contain p-1"
                          />
                        </GunPreview>
                      ) : (
                        <ItemTooltip
                          item={selectedItem}
                          iconUrl={selectedItem.iconLink || undefined}
                        >
                          <img
                            src={selectedItem.iconLink || undefined}
                            alt={selectedItem.name}
                            className="w-full h-full object-contain p-1"
                          />
                        </ItemTooltip>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                      <h3 className="text-white font-bold text-sm sm:text-base truncate tracking-tight">
                        {selectedItem.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded uppercase tracking-wider flex items-center shadow-[0_0_15px_rgba(16,185,129,0.05)] border border-emerald-500/20">
                          {t("Base")}: {(selectedItem.basePrice || 0).toLocaleString()}
                        </span>
                        {(() => {
                          const owned = stashCounts?.get(selectedItem.id);
                          if (!owned) return null;
                          const selected = stashSelectedCounts?.get(selectedItem.id) ?? 0;
                          return selected > owned ? (
                            <span className="rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300">
                              {t("Only {count} in stash", { count: owned })}
                            </span>
                          ) : (
                            <span className="rounded border border-cyan-300/20 bg-cyan-300/[0.07] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cyan-300/90">
                              {t("In stash ×{count}", { count: owned })}
                            </span>
                          );
                        })()}
                        {isPriceOverrideActive ? (
                          <div className="flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/40 rounded-md px-2 py-0.5 ring-1 ring-amber-500/20">
                              <span className="text-[10px] text-amber-400 font-bold">
                                ₽
                              </span>
                              <input
                                autoFocus
                                type="text"
                                value={priceOverride}
                                onChange={handlePriceOverride}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    if (selectedItem) {
                                      onSelect(
                                        selectedItem,
                                        Number(priceOverride) || 0
                                      );
                                    }
                                    setIsPriceOverrideActive(false);
                                  }
                                  if (e.key === "Escape") clearPriceOverride();
                                }}
                                className="w-20 bg-transparent text-[10px] font-bold text-amber-400 outline-none placeholder:text-amber-400/30 font-mono"
                                placeholder={t("Manual...")}
                              />
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  clearPriceOverride();
                                }}
                                className="text-amber-400/60 hover:text-red-400 transition-colors ml-1"
                              >
                                <XIcon className="h-3 w-3" />
                              </button>
                          </div>
                        ) : (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePriceOverride();
                            }}
                            className={cn(
                                "flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-widest cursor-pointer hover:scale-[1.03] active:scale-[0.97] transition-all",
                                isPriceOverrideActive
                                  ? "bg-amber-500/15 border-amber-500/40 text-amber-400 opacity-100 ring-1 ring-amber-500/20"
                                  : "bg-primary/5 border-primary/20 text-primary/90 opacity-80 hover:opacity-100 hover:border-primary/40 hover:bg-primary/10"
                              )}
                            >
                              <span className="text-[8px] text-white/60 mr-0.5">
                                {priceMode === "flea" ? t("Flea") : t("Trader")}
                              </span>
                              <span>
                                {((isPriceOverrideActive && priceOverride
                                  ? Number(priceOverride)
                                  : null) ??
                                  overriddenPrices[selectedItem.id] ??
                                  getEffectivePriceInfo(selectedItem).price ??
                                  null) !== null
                                  ? `₽${(
                                      (isPriceOverrideActive && priceOverride
                                        ? Number(priceOverride)
                                        : null) ??
                                      overriddenPrices[selectedItem.id] ??
                                      getEffectivePriceInfo(selectedItem)
                                        .price ??
                                      0
                                    ).toLocaleString()}`
                                  : "N/A"}
                              </span>
                              <Edit
                                className={cn(
                                  "h-2 w-2 ml-1 transition-opacity",
                                  isPriceOverrideActive
                                    ? "opacity-100"
                                    : "opacity-40"
                                )}
                              />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Toolbar Section */}
                  <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-1 pl-0 sm:pl-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/5">
                    <div className="flex items-center gap-1 bg-white/5 border border-white/10 rounded-lg p-0.5 h-9 sm:h-auto">
                      {/* Desktop Toolbar (visible on md+) */}
                      <div className="hidden sm:flex items-center gap-1">
                        <ActionButton
                          icon={<Copy className="h-3.5 w-3.5" />}
                          onClick={handleCopy}
                          tooltip={t("Copy name")}
                        />
                        {selectedItem.link && (
                          <ActionButton
                            icon={<ExternalLink className="h-3.5 w-3.5" />}
                            onClick={() =>
                              window.open(selectedItem.link, "_blank")
                            }
                            tooltip={t("View on Tarkov.dev")}
                          />
                        )}
                        <div className="w-px h-4 bg-white/10 mx-0.5" />
                      </div>

                      {/* Primary Actions (always visible) */}
                      <ActionButton
                        icon={<Pin className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                        onClick={onPin}
                        active={isPinned}
                        activeClass="text-amber-400 bg-amber-500/10"
                        tooltip={isPinned ? t("Unpin item") : t("Pin item")}
                        className="h-8 w-8 sm:h-7 sm:w-7"
                      />

                      {/* Desktop-only Exclude button (part of expanded toolbar) */}
                      <div className="hidden sm:flex items-center">
                        <ActionButton
                          icon={<CircleSlash className="h-3.5 w-3.5" />}
                          onClick={onToggleExclude}
                          active={isExcluded}
                          activeClass="text-red-400 bg-red-500/10"
                          tooltip={
                            isExcluded
                              ? t("Include in auto-pick")
                              : t("Exclude from auto-pick")
                          }
                        />
                      </div>

                      <div className="w-px h-4 bg-white/10 mx-0.5" />

                      {/* Mobile-only More Actions Dropdown */}
                      <div className="flex sm:hidden">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-white/40 hover:text-white"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-48 bg-black/90 border-white/10 backdrop-blur-xl"
                          >
                            <DropdownMenuItem
                              onClick={handleCopy}
                              className="gap-2 text-white/70 focus:text-white focus:bg-white/10"
                            >
                              <Copy className="h-4 w-4" />
                              <span>{t("Copy Name")}</span>
                            </DropdownMenuItem>
                            {selectedItem.link && (
                              <DropdownMenuItem
                                onClick={() =>
                                  window.open(selectedItem.link, "_blank")
                                }
                                className="gap-2 text-white/70 focus:text-white focus:bg-white/10"
                              >
                                <ExternalLink className="h-4 w-4" />
                                <span>{t("View on Tarkov.dev")}</span>
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={onToggleExclude}
                              className={cn(
                                "gap-2 focus:bg-white/10",
                                isExcluded
                                  ? "text-red-400 focus:text-red-300"
                                  : "text-white/70 focus:text-white"
                              )}
                            >
                              <CircleSlash className="h-4 w-4" />
                              <span>
                                {isExcluded
                                  ? t("Include in Autopick")
                                  : t("Exclude from Autopick")}
                              </span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Always visible Trash */}
                      <ActionButton
                        icon={<Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                        onClick={handleRemove}
                        className="h-8 w-8 sm:h-7 sm:w-7 text-red-400 hover:bg-red-500/10"
                        tooltip={t("Remove")}
                      />
                    </div>
                  </div>

                  {/* Price Override Input removed - integrated into badge area */}
                </div>

                {/* Metadata Row */}
                <div className="px-3 sm:px-4 pb-3 flex items-center gap-3 text-[10px] text-white/30 font-medium">
                  {priceMode === "trader" &&
                    getEffectivePriceInfo(selectedItem).vendorName && (
                      <div className="flex items-center gap-1.5">
                        <img
                          src={
                            TRADER_AVATARS[
                              getEffectivePriceInfo(selectedItem).vendorName!
                            ]
                          }
                          alt=""
                          className="w-3.5 h-3.5 rounded-full ring-1 ring-white/10"
                        />
                        <span className="capitalize">
                          {getEffectivePriceInfo(selectedItem).vendorName}
                          {getEffectivePriceInfo(selectedItem).minTraderLevel
                            ? ` L${
                                getEffectivePriceInfo(selectedItem)
                                  .minTraderLevel
                              }`
                            : ""}
                        </span>
                      </div>
                    )}
                  {priceMode === "flea" && selectedItem.updated && (
                    <span>
                      {t("Updated {date}", {
                        date: getRelativeDate(selectedItem.updated.toString()),
                      })}
                    </span>
                  )}
                  {isExcluded && (
                    <span className="text-red-400 font-bold uppercase tracking-wider">
                      {t("Excluded from Autopick")}
                    </span>
                  )}
                </div>
              </div>
            )}
        </div>
      </TooltipProvider>
    );
  }
);

ItemSelector.displayName = "ItemSelector";

const ActionButton: React.FC<{
  icon: React.ReactNode;
  onClick: () => void;
  tooltip: string;
  active?: boolean;
  activeClass?: string;
  className?: string;
}> = ({ icon, onClick, tooltip, active, activeClass, className }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <Button
        size="icon"
        variant="ghost"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={cn(
          "h-7 w-7 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition-all",
          active && activeClass,
          className
        )}
      >
        {icon}
      </Button>
    </TooltipTrigger>
    <TooltipContent side="top" className="text-[10px] px-2 py-1">
      {tooltip}
    </TooltipContent>
  </Tooltip>
);

export default React.memo(ItemSelector);
