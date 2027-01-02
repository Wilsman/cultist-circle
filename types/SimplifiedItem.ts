// types/SimplifiedItem.ts

export interface TraderVendorInfo {
  normalizedName: string;
  minTraderLevel?: number;
}

export interface TraderBuyOffer {
  priceRUB: number;
  vendor: TraderVendorInfo;
}

export interface TraderSellOffer {
  priceRUB: number;
  vendor: Pick<TraderVendorInfo, "normalizedName">;
}

export interface SimplifiedItem {
  // Database fields
  id: string;
  name: string;
  shortName: string;
  // Language-agnostic fields for filtering
  englishName?: string;
  englishShortName?: string;
  basePrice: number;
  /** `basePrice` is a gun's tested minimum, not its listed value. */
  testedMinimum?: boolean;
  lastLowPrice?: number;
  updated?: string; // Upstream timestamps are serialized as strings
  lastOfferCount?: number;
  /** Player level that unlocks this item on the flea. 0 means no extra limit. */
  minLevelForFlea?: number;
  height?: number;
  width?: number;
  categories?: string[]; // Made optional to match DB schema
  iconLink?: string;
  avg24hPrice?: number;
  link?: string;
  /** Uses or resource units when full (keys, meds, food and drink). */
  maxUses?: number;
  // Trader offers (buy prices from traders). Present when fetched via minimal data merge.
  buyFor?: TraderBuyOffer[];
  // Trader offers for selling the item. Used to snapshot realised reward value.
  sellFor?: TraderSellOffer[];

  /** Gun presets only: ids of the parts on it, without the gun itself. */
  parts?: string[];

  // UI-specific fields
  tags?: string[];
  isExcluded?: boolean;
  categories_display?: Array<{ id?: string; name: string }>; // For UI display of categories (id optional)
  // English categories for stable filtering across languages
  categories_display_en?: Array<{ id?: string; name: string }>;
}
