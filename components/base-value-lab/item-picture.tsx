/* eslint-disable @next/next/no-img-element */
import { UNKNOWN_ITEM_ICON } from "@/lib/item-icon";

/** A transparent picture, straight from tarkov.dev (no Vercel resizing). */
export const itemImage = (id: string) =>
  `https://assets.tarkov.dev/${id}-512.webp`;

/** The item's name is always next to it, so it needs no alt text. */
export function ItemPicture({
  itemId,
  className = "",
}: {
  itemId: string | undefined;
  className?: string;
}) {
  return (
    <img
      key={itemId}
      src={itemId ? itemImage(itemId) : UNKNOWN_ITEM_ICON}
      alt=""
      onError={(event) => {
        if (!event.currentTarget.src.endsWith(UNKNOWN_ITEM_ICON))
          event.currentTarget.src = UNKNOWN_ITEM_ICON;
      }}
      // Most guns are near black, so lift them off the dark card.
      className={`object-contain brightness-200 [image-rendering:auto] ${className}`}
    />
  );
}
