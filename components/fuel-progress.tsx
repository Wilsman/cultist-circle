"use client";

import useSWR from "swr";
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

/** Fuel collected so far. Shows nothing when the counter can't be read. */
export function FuelProgress() {
  const { t, language } = useLanguage();
  const { data } = useSWR(FUEL_API_URL, fetchFuel, {
    refreshInterval: REFRESH_MS,
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const liters = data?.current?.liters;
  if (!data || typeof liters !== "number" || !(data.goal > 0)) return null;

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
    <div className="mt-2 text-xs text-amber-200/90">
      <p>{label}</p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-amber-950"
      >
        <div
          className="h-full rounded-full bg-amber-400"
          style={{ width: `${percent}%` }}
        />
      </div>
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
