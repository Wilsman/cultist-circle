"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { FuelTank } from "@/components/fuel-tank";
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

const COUNT_UP_MS = 2000;

/** Runs from the last number shown up to `target`, like a pump counter. */
function useCountUp(target: number): number {
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);
  useEffect(() => {
    const from = shownRef.current;
    const skip = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let start: number | null = null;
    let frame = requestAnimationFrame(function tick(now) {
      start ??= now;
      const progress = skip ? 1 : Math.min(1, (now - start) / COUNT_UP_MS);
      const eased = 1 - (1 - progress) ** 4;
      shownRef.current = Math.round(from + (target - from) * eased);
      setShown(shownRef.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

/** Fuel collected so far. Shows nothing when the counter can't be read. */
export function FuelProgress() {
  const { t, language } = useLanguage();
  const { data } = useSWR(FUEL_API_URL, fetchFuel, {
    refreshInterval: REFRESH_MS,
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const liters = data?.current?.liters;
  const shownLiters = useCountUp(liters ?? 0);
  if (!data || typeof liters !== "number" || !(data.goal > 0)) return null;

  // Rounded down, so it only says 100% once the goal is reached.
  const percentOf = (amount: number) =>
    Math.min(100, Math.floor((amount / data.goal) * 1000) / 10);
  const labelFor = (amount: number) =>
    t("Fuel to open the flea: {liters} of {goal} liters ({percent}%)", {
      liters: amount.toLocaleString(language),
      goal: data.goal.toLocaleString(language),
      percent: percentOf(amount).toLocaleString(language),
    });
  const goalAt = data.estimate?.goalAt;

  return (
    <div className="mt-2 text-xs text-amber-200/90">
      {/* The tank carries the total for screen readers; this one keeps moving. */}
      <p className="tabular-nums" aria-hidden>
        {labelFor(shownLiters)}
      </p>
      <FuelTank
        liters={liters}
        goal={data.goal}
        percent={percentOf(liters)}
        label={labelFor(liters)}
      />
      {goalAt ? (
        <p className="mt-1 text-amber-200/70">
          {t("At this rate, the goal is reached around {date}.", {
            date: new Date(goalAt * 1000).toLocaleDateString(language, {
              day: "numeric",
              month: "long",
            }),
          })}
        </p>
      ) : null}
    </div>
  );
}
