import type { SimplifiedItem } from "@/types/SimplifiedItem";

/** The cheapest trader selling the item, e.g. "Skier LL1", and its price. */
export function cheapestTrader(
  item: SimplifiedItem,
): { label: string; priceRUB: number } | null {
  const offers = (item.buyFor ?? []).filter(
    ({ vendor, priceRUB }) =>
      vendor.normalizedName !== "flea-market" && priceRUB > 0,
  );
  if (offers.length === 0) return null;
  const { vendor, priceRUB } = offers.reduce((a, b) =>
    b.priceRUB < a.priceRUB ? b : a,
  );
  const name = vendor.normalizedName;
  const level = vendor.minTraderLevel;
  return {
    label: `${name.charAt(0).toUpperCase()}${name.slice(1)}${level ? ` LL${level}` : ""}`,
    priceRUB,
  };
}
