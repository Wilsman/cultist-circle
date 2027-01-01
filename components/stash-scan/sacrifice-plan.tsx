/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Clock,
  Loader2,
  Minus,
  Plus,
  Shuffle,
  X,
} from "lucide-react";
import { REWARD_TIERS } from "@/components/rewards-chart";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";
import { MAX_SACRIFICE_SLOTS } from "@/lib/sacrifice-slots";
import type { PlacedItem } from "@/lib/stash-scan/combos";
import type { SacrificePlan as Plan } from "@/lib/stash-scan/optimize";
import { sacrificeBaseValue, type CellKey } from "@/lib/stash-scan/owned-items";
import type { ScanImageResult } from "@/lib/stash-scan/types";
import type { SimplifiedItem } from "@/types/SimplifiedItem";
import { ItemMap, PinNumber, type MapPin } from "./item-map";

/** The button that started a search: one of these, or an item's "keep". */
export type ComboSearch = "another" | "previous" | CellKey;

interface SacrificePlanProps {
  plan: Plan | null;
  /** The plan's items, one entry per copy, with where each one is. */
  placed: PlacedItem[];
  images: ReadonlyArray<{ url: string }>;
  results: readonly ScanImageResult[];
  threshold: number;
  slots: number;
  /** Extra value in percent, as on the plan's totals. */
  itemBonus: number;
  itemsById: Map<string, SimplifiedItem>;
  /** Cells whose match nobody has confirmed. */
  unchecked: ReadonlySet<CellKey>;
  hasItems: boolean;
  /** Best reachable total with the included items, for the failure message. */
  bestReachable: number;
  busy: boolean;
  /** Set while the next combo is being worked out. */
  finding: ComboSearch | null;
  onUse: () => void;
  onAnother: () => void;
  /** Left out on the first combo. */
  onPrevious?: () => void;
  /** The player wants to keep this item: plan without it. */
  onKeep: (itemId: string, key: CellKey) => void;
  onCheck: (key: CellKey) => void;
  onLowerThreshold: () => void;
  onAddSlot: () => void;
}

const rub = (value: number) => `₽${Math.round(value).toLocaleString()}`;

/** The answer to a scan: what to put in the circle, and where to find it. */
export function SacrificePlan({
  plan,
  placed,
  images,
  results,
  threshold,
  slots,
  itemBonus,
  itemsById,
  unchecked,
  hasItems,
  bestReachable,
  busy,
  finding,
  onUse,
  onAnother,
  onPrevious,
  onKeep,
  onCheck,
  onLowerThreshold,
  onAddSlot,
}: SacrificePlanProps) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState<number | null>(null);
  const [enlarged, setEnlarged] = useState<number | null>(null);

  if (!hasItems) {
    return (
      <p className="text-sm text-slate-400">
        {t(
          "No usable items yet. Include some items or identify the unrecognised ones.",
        )}
      </p>
    );
  }

  if (!plan) {
    return (
      <div className="space-y-2">
        <p className="text-lg font-semibold text-amber-200">
          {t("These items cannot reach {threshold} with {slots} slots.", {
            threshold: rub(threshold),
            slots,
          })}
        </p>
        <p className="text-sm text-slate-400">
          {t(
            "The best you can do is {total}. Add screenshots with more valuable items, allow excluded ones, or lower the threshold.",
            { total: rub(bestReachable) },
          )}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {bestReachable > 0 && (
            <Button
              onClick={onLowerThreshold}
              className="bg-amber-400 font-semibold text-slate-950 hover:bg-amber-300"
            >
              <Minus className="mr-1.5 h-4 w-4" />
              {t("Use {total} threshold", { total: rub(bestReachable) })}
            </Button>
          )}
          {slots < MAX_SACRIFICE_SLOTS && (
            <Button
              variant="outline"
              onClick={onAddSlot}
              className="border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              {t("Try {count} slots", { count: slots + 1 })}
            </Button>
          )}
          <Button
            variant="outline"
            disabled={busy}
            onClick={onUse}
            className="border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white"
          >
            {t("Save stash")}
          </Button>
        </div>
      </div>
    );
  }

  const timer = REWARD_TIERS.findLast(
    (tier) => plan.totalBaseValue >= tier.thresholdValue,
  )?.timer;
  const pins = placed.map(({ cell }, index): MapPin => ({
    number: index + 1,
    cell,
  }));
  const shots = [...new Set(placed.map(({ cell }) => cell.imageIndex))];
  const mapFor = (imageIndex: number, focus: number | null, large = false) => (
    <ItemMap
      url={images[imageIndex].url}
      width={results[imageIndex].width}
      height={results[imageIndex].height}
      pins={pins.filter((pin) => pin.cell.imageIndex === imageIndex)}
      focus={focus}
      large={large}
    />
  );
  const shotName = (imageIndex: number) =>
    t("Screenshot {number}", { number: imageIndex + 1 });
  const nameOf = (itemId: string) => itemsById.get(itemId)?.name ?? itemId;
  const open = enlarged ? placed[enlarged - 1] : undefined;

  return (
    <div className="space-y-4" aria-busy={finding !== null}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-xl font-bold text-white sm:text-2xl">
          {plan.itemCount === 1
            ? t("Put this item in the circle")
            : t("Put these {count} items in the circle", {
                count: plan.itemCount,
              })}
        </h2>
        {timer && (
          <p className="flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-sm font-semibold text-emerald-300">
            <Clock className="h-4 w-4" aria-hidden />
            {t(timer)}
          </p>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <ol
            className={cn(
              "space-y-1.5 transition-opacity",
              finding && "opacity-60",
            )}
          >
            {placed.map(({ itemId, cell }, index) => {
              const number = index + 1;
              const item = itemsById.get(itemId);
              return (
                <li
                  key={cell.key}
                  onMouseEnter={() => setHovered(number)}
                  onMouseLeave={() => setHovered(null)}
                  className="flex items-center rounded-xl border border-white/10 bg-white/[0.03] pr-1 transition-colors hover:border-amber-300/40 hover:bg-amber-300/[0.06]"
                >
                  <button
                    type="button"
                    onClick={() => setEnlarged(number)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                  >
                    <PinNumber number={number} />
                    {item?.iconLink ? (
                      <img
                        src={item.iconLink}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded bg-black/40 object-contain"
                      />
                    ) : (
                      <span className="h-11 w-11 shrink-0 rounded bg-black/40" />
                    )}
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-medium text-slate-100">
                        {nameOf(itemId)}
                      </span>
                      {item && (
                        <span
                          title={t("Base value")}
                          className="block text-[11px] tabular-nums text-slate-400"
                        >
                          <span className="sr-only">{t("Base value")} </span>
                          {rub(sacrificeBaseValue(item, itemBonus))}
                        </span>
                      )}
                      {shots.length > 1 && (
                        <span className="block text-xs text-amber-200/80">
                          {shotName(cell.imageIndex)}
                        </span>
                      )}
                    </span>
                  </button>
                  {unchecked.has(cell.key) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onCheck(cell.key)}
                      className="h-8 shrink-0 px-2 text-xs text-orange-300 hover:bg-orange-300/10 hover:text-orange-200"
                    >
                      <AlertTriangle className="mr-1 h-3.5 w-3.5" />
                      {t("Check")}
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => onKeep(itemId, cell.key)}
                    title={t("Keep this item")}
                    aria-label={t("Keep {item}", { item: nameOf(itemId) })}
                    className="h-9 w-9 shrink-0 text-slate-500 hover:bg-white/10 hover:text-white"
                  >
                    {finding === cell.key ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                    ) : (
                      <X className="h-4 w-4" />
                    )}
                  </Button>
                </li>
              );
            })}
          </ol>

          <p className="flex flex-wrap justify-between gap-x-4 text-xs text-slate-400">
            <span>
              {t("Total Base Value")}{" "}
              <b className="tabular-nums text-emerald-400">
                {rub(plan.totalBaseValue)}
              </b>
            </span>
            <span>
              {t("Value given up")}{" "}
              <b className="tabular-nums text-slate-200">
                {rub(plan.totalCost)}
              </b>
            </span>
          </p>

          <Button
            onClick={onUse}
            disabled={busy || finding !== null}
            className="h-12 w-full bg-amber-400 text-base font-bold text-slate-950 hover:bg-amber-300"
          >
            <Check className="mr-2 h-5 w-5" />
            {t("Use this combo")}
          </Button>
          <div className="flex gap-2">
            {onPrevious && (
              <Button
                variant="outline"
                onClick={onPrevious}
                aria-label={t("Previous combo")}
                title={t("Previous combo")}
                className="h-11 border-white/10 bg-white/5 px-3 text-slate-200 hover:bg-white/10 hover:text-white"
              >
                {finding === "previous" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <ChevronLeft className="h-5 w-5" />
                )}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={onAnother}
              className="h-11 flex-1 border-white/10 bg-white/5 text-slate-100 hover:bg-white/10 hover:text-white"
            >
              {finding === "another" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Shuffle className="mr-2 h-4 w-4" />
              )}
              {t("Another combo")}
            </Button>
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          {shots.map((imageIndex) => (
            <figure key={imageIndex} className="space-y-1">
              {images.length > 1 && (
                <figcaption className="text-sm font-semibold text-amber-200">
                  {shotName(imageIndex)}
                </figcaption>
              )}
              <button
                type="button"
                onClick={() =>
                  setEnlarged(
                    pins.find((pin) => pin.cell.imageIndex === imageIndex)!
                      .number,
                  )
                }
                aria-label={t("Zoom into screenshot")}
                className="block w-full cursor-zoom-in rounded-lg ring-1 ring-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                {mapFor(imageIndex, hovered)}
              </button>
            </figure>
          ))}
        </div>
      </div>

      <Dialog open={!!open} onOpenChange={(next) => !next && setEnlarged(null)}>
        {open && (
          <DialogContent className="max-w-[96vw] gap-3 border-white/10 bg-[#0f141d] p-3 2xl:max-w-[1700px]">
            <DialogTitle className="flex items-center gap-2 pr-10 text-base text-white">
              <PinNumber number={enlarged!} />
              {nameOf(open.itemId)}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {shotName(open.cell.imageIndex)}
            </DialogDescription>
            {mapFor(open.cell.imageIndex, enlarged, true)}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
