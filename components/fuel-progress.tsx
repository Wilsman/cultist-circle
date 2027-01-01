"use client";

import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { FuelTank } from "@/components/fuel-tank";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useLanguage } from "@/contexts/language-context";

// The community fuel goal that opens the Season flea. Read by the browser
// straight from EFT Chat Bot, so it adds no Vercel usage.
const FUEL_API_URL = "https://eftchatbot.com/api/fuel?summary=1";
const REFRESH_MS = 10 * 60 * 1000;

interface FuelSummary {
  goal: number;
  current: { liters: number } | null;
  /** `goalAt` is unix seconds, or null while the counter is flat. */
  estimate: { goalAt: number | null } | null;
}

async function fetchFuel(url: string): Promise<FuelSummary> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Fuel request failed: ${response.status}`);
  return response.json();
}

/**
 * The fuel bar. Hovering, tapping or pressing Enter on it shows `message`, the
 * count and the expected date. Shows `fallback` until the counter is read.
 */
export function FuelProgress({
  message,
  fallback = null,
}: {
  message: string;
  fallback?: ReactNode;
}) {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useSWR(FUEL_API_URL, fetchFuel, {
    refreshInterval: REFRESH_MS,
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const liters = data?.current?.liters;
  // As tall as the bar, so the page doesn't jump when it arrives.
  if (isLoading) return <div className="min-h-[52px]">{fallback}</div>;
  if (!data || typeof liters !== "number" || !(data.goal > 0)) return fallback;

  // Rounded down, so it only says 100% once the goal is reached.
  const percent = Math.min(100, Math.floor((liters / data.goal) * 1000) / 10);
  const label = t(
    "Fuel to open the flea: {liters} of {goal} liters ({percent}%)",
    {
      liters: liters.toLocaleString(language),
      goal: data.goal.toLocaleString(language),
      percent: percent.toLocaleString(language),
    },
  );
  const goalAt = data.estimate?.goalAt;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative">
        <FuelTank
          liters={liters}
          goal={data.goal}
          percent={percent}
          label={label}
        />
        <PopoverTrigger
          aria-label={message}
          className="absolute inset-0 z-20 cursor-help rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50"
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setOpen(true);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setOpen(false);
          }}
          onClick={(event) => {
            // Hovering opened it already, so a mouse click must not close it.
            const { pointerType } = event.nativeEvent as PointerEvent;
            if (pointerType === "mouse") event.preventDefault();
          }}
        />
      </div>
      <PopoverContent
        className="w-[min(26rem,calc(100vw-1.5rem))] space-y-1.5 border-amber-400/30 bg-[#1c0f05] p-3 text-xs leading-relaxed text-amber-200/90"
        // Hovering must not move the keyboard focus.
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <p className="text-sm text-amber-100">{message}</p>
        <p className="tabular-nums">{label}</p>
        {goalAt ? (
          <p className="text-amber-200/70">
            {t("At this rate, the goal is reached around {date}.", {
              date: new Date(goalAt * 1000).toLocaleDateString(language, {
                day: "numeric",
                month: "long",
              }),
            })}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
