// Tested minimums for default guns, used in place of their listed base value.
// `config/gun-minimums.json` is written by `bun run lab:minimums`, so a new
// test never changes the calculator until we publish it.

import minimums from "@/config/gun-minimums.json";

export interface PublishedMinimum {
  name: string;
  /** The listed base value when this was tested. */
  listed: number;
  minimum: number;
}

const PUBLISHED: Readonly<Record<string, PublishedMinimum>> = minimums;

interface ValuedItem {
  id: string;
  basePrice: number;
  testedMinimum?: boolean;
}

/**
 * The published minimum for an item, or null. A changed listed value means a
 * patch changed the gun or its parts, so the old tests no longer count.
 */
export function publishedMinimum(
  itemId: string | undefined,
  listed: number | undefined,
  published = PUBLISHED,
): number | null {
  const entry =
    itemId && Object.hasOwn(published, itemId) ? published[itemId] : undefined;
  return entry && entry.listed === listed && entry.minimum > entry.listed
    ? entry.minimum
    : null;
}

/** Swaps in tested minimums. Returns the same array when nothing changes. */
export function applyGunMinimums<T extends ValuedItem>(
  items: T[],
  published = PUBLISHED,
): T[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.testedMinimum) return item;
    const minimum = publishedMinimum(item.id, item.basePrice, published);
    if (minimum === null) return item;
    changed = true;
    return { ...item, basePrice: minimum, testedMinimum: true };
  });
  return changed ? next : items;
}
