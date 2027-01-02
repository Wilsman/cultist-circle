// Traders list two guns as "MP5 SD": a plain one, and one with an Aimpoint PRO
// sight that is worth far more. tarkov.dev calls the second one "MP5 PRO", a
// name the shop never shows, and gives the same name to a loaded preset nobody
// sells. This name matches the shop and fits only the one you can buy.
const MP5_SD_AIMPOINT_PRO = "707265736574000000000084";

const rename = (name: string) => name.replace(/ PRO$/, " SD (Aimpoint PRO)");

interface NamedItem {
  id: string;
  name: string;
  shortName: string;
  englishName?: string;
  englishShortName?: string;
}

/** The name to show for an item, closer to what the shop calls it. */
export function shopName(itemId: string | undefined, name: string): string {
  return itemId === MP5_SD_AIMPOINT_PRO ? rename(name) : name;
}

/** Applies `shopName` to items. Returns the same array when nothing changes. */
export function applyShopNames<T extends NamedItem>(items: T[]): T[] {
  const at = items.findIndex((item) => item.id === MP5_SD_AIMPOINT_PRO);
  if (at < 0) return items;
  const item = items[at];
  return items.with(at, {
    ...item,
    name: rename(item.name),
    shortName: rename(item.shortName),
    ...(item.englishName ? { englishName: rename(item.englishName) } : {}),
    ...(item.englishShortName
      ? { englishShortName: rename(item.englishShortName) }
      : {}),
  });
}
