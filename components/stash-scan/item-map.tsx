/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef } from "react";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";
import type { DisplayCell } from "@/lib/stash-scan/owned-items";

export interface MapPin {
  number: number;
  cell: DisplayCell;
}

interface ItemMapProps {
  url: string;
  width: number;
  height: number;
  pins: MapPin[];
  /** Number of the item to point out among the pins. */
  focus?: number | null;
  /** Enlarged: big enough to read, scrolled to the focused item. */
  large?: boolean;
}

/** The player's own screenshot, dark except for the numbered items to grab. */
export function ItemMap({
  url,
  width,
  height,
  pins,
  focus = null,
  large = false,
}: ItemMapProps) {
  const { t } = useLanguage();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const focused = pins.find((pin) => pin.number === focus)?.cell;

  const showFocused = () => {
    const scroller = scrollerRef.current;
    if (!large || !scroller || !focused) return;
    const scale = scroller.scrollWidth / width;
    scroller.scrollTo({
      left: (focused.x + focused.width / 2) * scale - scroller.clientWidth / 2,
      top: (focused.y + focused.height / 2) * scale - scroller.clientHeight / 2,
    });
  };
  useEffect(showFocused);

  // One path with the items cut out of it.
  const shade = [
    `M0 0H${width}V${height}H0Z`,
    ...pins.map(
      ({ cell }) =>
        `M${cell.x} ${cell.y}h${cell.width}v${cell.height}h${-cell.width}Z`,
    ),
  ].join("");

  return (
    <div
      ref={scrollerRef}
      className={cn("rounded-lg", large && "max-h-[82vh] overflow-auto")}
    >
      <div className={cn("relative", large && "min-w-[1100px]")}>
        <img
          src={url}
          alt={t("Scanned screenshot")}
          onLoad={showFocused}
          className="block h-auto w-full rounded-lg"
        />
        <svg
          aria-hidden
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full rounded-lg"
        >
          <path d={shade} fillRule="evenodd" fill="rgba(2, 6, 23, 0.55)" />
          {pins.map(({ number, cell }) => (
            <rect
              key={number}
              x={cell.x}
              y={cell.y}
              width={cell.width}
              height={cell.height}
              fill="none"
              stroke={focus === number ? "#ffffff" : "#fbbf24"}
              strokeWidth={focus === number ? 4 : 2.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {pins.map(({ number, cell }) => (
          <span
            key={number}
            aria-hidden
            className={cn(
              "pointer-events-none absolute -translate-x-1/2 -translate-y-full",
              focus === number && "z-10",
            )}
            style={{
              left: `${((cell.x + cell.width / 2) / width) * 100}%`,
              top: `${(cell.y / height) * 100}%`,
            }}
          >
            {/* Separate element: the animation replaces the pin's transform. */}
            <span
              className={cn(
                "flex flex-col items-center",
                focus === number && "animate-bounce motion-reduce:animate-none",
              )}
            >
              <PinNumber number={number} />
              <span className="-mt-px h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-amber-400" />
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The number that ties a row in the list to its pin on the screenshot. */
export function PinNumber({
  number,
  className,
}: {
  number: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-sm font-bold tabular-nums text-slate-950 shadow-lg shadow-black/50",
        className,
      )}
    >
      {number}
    </span>
  );
}
