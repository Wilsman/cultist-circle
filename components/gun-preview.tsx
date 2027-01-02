"use client";

/* eslint-disable @next/next/no-img-element */
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import * as HoverCardPrimitive from "@radix-ui/react-hover-card";
import { Check, Info, Lock, X, ZoomIn } from "lucide-react";
import { toast } from "sonner";
import { ItemPicture } from "@/components/base-value-lab/item-picture";
import { lookalikeOf, unlockOf } from "@/components/hot-sacrifices-panel";
import { UnlockNote } from "@/components/unlock-note";
import { HoverCard, HoverCardContent } from "@/components/ui/hover-card";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useLanguage } from "@/contexts/language-context";
import { cheapestTrader } from "@/lib/trader-label";
import { cn } from "@/lib/utils";
import type { SimplifiedItem } from "@/types/SimplifiedItem";

interface GunItems {
  byId: ReadonlyMap<string, SimplifiedItem>;
  byName: ReadonlyMap<string, SimplifiedItem>;
}

const GunItemsContext = createContext<GunItems>({
  byId: new Map(),
  byName: new Map(),
});

const englishName = (item: SimplifiedItem) => item.englishName ?? item.name;

/** Gives every gun preview below it the items to look parts up in. */
export function GunPreviewProvider({
  items,
  children,
}: {
  items: readonly SimplifiedItem[] | undefined;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      byId: new Map((items ?? []).map((item) => [item.id, item])),
      byName: new Map((items ?? []).map((item) => [englishName(item), item])),
    }),
    [items],
  );
  return (
    <GunItemsContext.Provider value={value}>
      {children}
    </GunItemsContext.Provider>
  );
}

const TOUCH_ONLY = "(hover: none)";

function useTouchOnly() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia?.(TOUCH_ONLY);
      query?.addEventListener("change", onChange);
      return () => query?.removeEventListener("change", onChange);
    },
    () => window.matchMedia?.(TOUCH_ONLY).matches ?? false,
    () => false,
  );
}

/** Where the gun is sold and for how much, e.g. "Skier LL1 · ₽137,285". */
function traderLine(item: SimplifiedItem) {
  const trader = cheapestTrader(item);
  return trader && `${trader.label} · ₽${trader.priceRUB.toLocaleString()}`;
}

function Verdict({ right }: { right: boolean }) {
  const { t } = useLanguage();
  const Icon = right ? Check : X;
  return (
    <span
      className={cn(
        "flex items-center gap-1 text-xs font-bold",
        right ? "text-emerald-300" : "text-rose-300",
      )}
    >
      <Icon aria-hidden className="h-4 w-4" />
      {right ? t("This one") : t("Not this one")}
    </span>
  );
}

/** What the gun looks like, its parts, and the gun it gets mistaken for. */
export function GunPreviewCard({ item }: { item: SimplifiedItem }) {
  const { t } = useLanguage();
  const touchOnly = useTouchOnly();
  const { byId, byName } = useContext(GunItemsContext);
  const [shownPart, setShownPart] = useState<SimplifiedItem | null>(null);
  const lookalike = lookalikeOf(englishName(item));
  const other = lookalike?.other && byName.get(lookalike.other);
  const unlock = unlockOf(englishName(item));

  const pickPart = (part: SimplifiedItem) => {
    setShownPart(part);
    // On a touch screen a tap is how you look at a part, so it doesn't copy.
    if (touchOnly) return;
    navigator.clipboard.writeText(part.name).then(
      () =>
        toast(t("Name Copied"), {
          description: t("{name} copied to clipboard", { name: part.name }),
        }),
      () => toast.error(t("Copy failed")),
    );
  };

  // The same part can be on a gun more than once.
  const counts = new Map<string, number>();
  for (const id of item.parts ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  const parts = [...counts].flatMap(([id, count]) => {
    const part = byId.get(id);
    return part ? [{ part, count }] : [];
  });

  return (
    <div data-gun-preview className="space-y-3 text-left text-xs">
      <div>
        <div className="text-sm font-semibold leading-5 text-slate-100">
          {item.name}
        </div>
        <div className="text-slate-400">{traderLine(item)}</div>
        {unlock && (
          <div className="mt-1 flex gap-1.5 text-amber-200">
            <Lock aria-hidden className="mt-0.5 h-3 w-3 shrink-0" />
            <UnlockNote unlock={unlock} />
          </div>
        )}
      </div>

      <div
        className={cn(
          "rounded-lg border bg-black/40 p-2",
          !lookalike?.other
            ? "border-white/10"
            : lookalike.right
              ? "border-emerald-400/40"
              : "border-rose-400/40",
        )}
      >
        {lookalike?.other && <Verdict right={lookalike.right} />}
        <ItemPicture itemId={item.id} className="h-32 w-full" />
      </div>

      {lookalike?.other && (
        <div className="flex items-center gap-3">
          {other && (
            <ItemPicture itemId={other.id} className="h-14 w-32 shrink-0" />
          )}
          <div className="min-w-0 space-y-0.5">
            {other && (
              <>
                <Verdict right={!lookalike.right} />
                <div className="text-slate-400">{traderLine(other)}</div>
              </>
            )}
            <div className="text-slate-200">{t(lookalike.note)}</div>
          </div>
        </div>
      )}

      {parts.length > 0 && (
        <div className="space-y-1.5">
          {/* One height for both, so the parts stay put under the mouse. */}
          <div className="flex h-16 items-center gap-3">
            {shownPart ? (
              <>
                <ItemPicture
                  itemId={shownPart.id}
                  className="h-16 w-24 shrink-0"
                />
                <div
                  data-shown-part
                  className="line-clamp-3 min-w-0 text-sm font-semibold leading-5 text-slate-100"
                >
                  {shownPart.name}
                </div>
              </>
            ) : (
              <div className="self-end">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {t("Comes with {count} parts", { count: item.parts!.length })}
                </div>
                <div className="text-xs text-slate-400">
                  {touchOnly
                    ? t("Tap a part to see what it is")
                    : t("Hover over a part to see what it is")}
                </div>
                {!touchOnly && (
                  <div className="text-xs text-slate-400">
                    {t("Click a part to copy its name")}
                  </div>
                )}
              </div>
            )}
          </div>
          <ul className="grid grid-cols-5 gap-1">
            {parts.map(({ part, count }) => (
              <li key={part.id} className="min-w-0">
                <button
                  type="button"
                  aria-label={part.name}
                  onPointerEnter={() => setShownPart(part)}
                  onClick={() => pickPart(part)}
                  className={cn(
                    "block w-full rounded border bg-slate-950/60 p-1 text-center",
                    lookalike?.right && englishName(part) === lookalike.keyPart
                      ? "border-emerald-400/70 text-emerald-200"
                      : "border-slate-700/70 text-slate-400",
                    shownPart?.id === part.id && "bg-slate-700/70 text-white",
                  )}
                >
                  <img
                    src={part.iconLink}
                    alt=""
                    className="mx-auto h-8 w-full object-contain"
                  />
                  <span className="block truncate text-[9px] leading-3">
                    {part.shortName}
                    {count > 1 && ` ×${count}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The gun's picture with a small magnifier, to show there is more to see. */
function WithMagnifier({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <ZoomIn
        aria-hidden
        // On the left, as pictures in a combo overlap on the right.
        className="pointer-events-none absolute bottom-0 left-0 h-3.5 w-3.5 rounded-sm bg-slate-950/80 p-px text-slate-400 transition-colors group-hover/gun:text-cyan-200"
      />
    </>
  );
}

const CARD =
  "z-[100] overflow-y-auto w-[min(24rem,calc(100vw-1.5rem))] border-slate-700 bg-slate-900 p-3 shadow-2xl";
// When there is no room for all of it, it scrolls instead of being cut off.
const POPOVER_CARD = cn(
  CARD,
  "max-h-[var(--radix-popover-content-available-height)]",
);
const HOVER_CARD = cn(
  CARD,
  "max-h-[var(--radix-hover-card-content-available-height)]",
);

/**
 * Shows the gun's picture and parts when the mouse is over `children`. On a
 * touch screen, tapping `children` opens it when `tap` is set; where a tap
 * already does something else, use a `GunPreviewButton` next to it.
 * `keepFocus` is for the search, which closes when its input loses focus. Text
 * in the card can't be selected then.
 */
export function GunPreview({
  item,
  tap = false,
  keepFocus = false,
  children,
}: {
  item: SimplifiedItem | null | undefined;
  tap?: boolean;
  keepFocus?: boolean;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const touchOnly = useTouchOnly();
  if (!item?.parts?.length) return children;

  if (touchOnly)
    return tap ? (
      <Popover>
        <PopoverTrigger
          className="relative h-full w-full"
          aria-label={t("What this gun looks like")}
        >
          <WithMagnifier>{children}</WithMagnifier>
        </PopoverTrigger>
        <PopoverContent collisionPadding={12} className={POPOVER_CARD}>
          <GunPreviewCard item={item} />
        </PopoverContent>
      </Popover>
    ) : (
      children
    );

  return (
    <HoverCard openDelay={150} closeDelay={200}>
      <HoverCardPrimitive.Trigger asChild>
        <span className="group/gun relative block h-full w-full">
          <WithMagnifier>{children}</WithMagnifier>
        </span>
      </HoverCardPrimitive.Trigger>
      <HoverCardPrimitive.Portal>
        <HoverCardContent
          side="left"
          sideOffset={12}
          collisionPadding={12}
          className={HOVER_CARD}
          // React passes events in here up to the row the picture is in, where
          // a click would pick the gun.
          onClick={(event) => event.stopPropagation()}
          onMouseDown={
            keepFocus ? (event) => event.preventDefault() : undefined
          }
        >
          <GunPreviewCard item={item} />
        </HoverCardContent>
      </HoverCardPrimitive.Portal>
    </HoverCard>
  );
}

/** Opens the preview on touch screens, where there is no hover. */
export function GunPreviewButton({
  item,
}: {
  item: SimplifiedItem | null | undefined;
}) {
  const { t } = useLanguage();
  const touchOnly = useTouchOnly();
  if (!touchOnly || !item?.parts?.length) return null;
  return (
    // Taps in here must not reach the row, which would pick the gun.
    <span className="shrink-0" onClick={(event) => event.stopPropagation()}>
      <Popover>
        <PopoverTrigger
          aria-label={t("What this gun looks like")}
          className="flex h-9 w-9 items-center justify-center rounded-md text-slate-400"
        >
          <Info aria-hidden className="h-4 w-4" />
        </PopoverTrigger>
        <PopoverContent
          collisionPadding={12}
          className={POPOVER_CARD}
          // Keeps the search open behind it.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
        >
          <GunPreviewCard item={item} />
        </PopoverContent>
      </Popover>
    </span>
  );
}
