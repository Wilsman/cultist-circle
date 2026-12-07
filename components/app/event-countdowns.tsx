"use client";

import { useSyncExternalStore } from "react";
import { useLanguage } from "@/contexts/language-context";

// League ranks change every 7 days. Anchor derived from the in-game
// "Time until rank change" timer (6d 12h 19m at 2026-09-28 08:41 UTC).
// Same anchor as the EFT Boss footer.
const RANK_CHANGE_ANCHOR_MS = Date.UTC(2026, 9, 4, 21, 0, 0);
const RANK_CHANGE_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;
// Hidden between seasons (Season 1 ended 7 Dec 2026). Set back to true
// once Season 2 starts, and re-check the anchor.
const SHOW_RANK_CHANGE = false;

// Season 1 ends 7 December 2026, 15:00 MSK. Hidden once it has passed.
const SEASON_END_MS = Date.UTC(2026, 11, 7, 12, 0, 0);

// A clock that ticks every 15 s. The snapshot is rounded to the tick so it
// stays stable between ticks, as useSyncExternalStore requires.
const TICK_MS = 15000;

function subscribeClock(onChange: () => void) {
  const id = window.setInterval(onChange, TICK_MS);
  return () => window.clearInterval(id);
}

function getClock() {
  return Math.floor(Date.now() / TICK_MS) * TICK_MS;
}

function getServerClock() {
  return null;
}

function nextRankChange(now: number) {
  const periods = Math.ceil(
    (now - RANK_CHANGE_ANCHOR_MS) / RANK_CHANGE_PERIOD_MS,
  );
  const next = RANK_CHANGE_ANCHOR_MS + periods * RANK_CHANGE_PERIOD_MS;
  return next <= now ? next + RANK_CHANGE_PERIOD_MS : next;
}

function formatRemaining(ms: number) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return `${days}d ${hours}h ${minutes}m`;
}

function Countdown({
  label,
  now,
  target,
}: {
  label: string;
  now: number;
  target: number;
}) {
  return (
    <span
      className="whitespace-nowrap"
      title={new Date(target).toLocaleString()}
    >
      {label}{" "}
      <time
        dateTime={new Date(target).toISOString()}
        className="font-medium tabular-nums text-slate-200"
      >
        {formatRemaining(target - now)}
      </time>
    </span>
  );
}

/** League rank change and Season 1 end countdowns, separated by a bar. */
export function EventCountdowns({ className = "" }: { className?: string }) {
  const { t } = useLanguage();
  // null on the server so the server render and hydration match.
  const now = useSyncExternalStore(subscribeClock, getClock, getServerClock);

  if (now === null) return null;

  const seasonActive = now < SEASON_END_MS;

  if (!SHOW_RANK_CHANGE && !seasonActive) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-slate-400 ${className}`}
    >
      {SHOW_RANK_CHANGE && (
        <Countdown
          label={t("League rank change in")}
          now={now}
          target={nextRankChange(now)}
        />
      )}
      {seasonActive && (
        <>
          {SHOW_RANK_CHANGE && (
            <span className="select-none text-slate-700" aria-hidden>
              |
            </span>
          )}
          <Countdown
            label={t("Season 1 ends in")}
            now={now}
            target={SEASON_END_MS}
          />
        </>
      )}
    </div>
  );
}
