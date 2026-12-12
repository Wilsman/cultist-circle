"use client";

import React, { useEffect, useState } from "react";
import { cva } from "class-variance-authority";
import {
  BarChart3,
  Check,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  useRecipeFeedback,
  useRecipeFeedbackLifecycle,
  type TranslatableMessage,
} from "@/hooks/use-recipe-feedback";
import { useLanguage } from "@/contexts/language-context";
import {
  GAME_MODE_LABELS,
  isGameModeAvailable,
  type GameMode,
} from "@/lib/game-mode";
import {
  formatCompactRecency,
  formatLatestReport,
  getLatestReport,
  getUnspecifiedModeCounts,
} from "@/lib/recipe-feedback";
import { cn } from "@/lib/utils";
import {
  RESTRICTED_RECIPE_MODE,
  type RecipeModeRestriction,
} from "@/lib/recipe-mode-restriction";
import type { UserVote } from "@/types/recipe-feedback";

interface RecipeFeedbackProps {
  recipeId: string;
  modeRestriction?: RecipeModeRestriction;
}

const FEEDBACK_MODES: { value: GameMode; label: string; title: string }[] = [
  { value: "pvp", label: "PVP", title: "PVP" },
  { value: "pve", label: "PVE", title: "PVE" },
  { value: "season", label: "PVP-S", title: "PVP Season" },
];

export const RECIPE_FEEDBACK_MODES = FEEDBACK_MODES;

export function RecipeFeedbackProvider({ children }: React.PropsWithChildren) {
  useRecipeFeedbackLifecycle();
  return <>{children}</>;
}

const voteButtonVariants = cva(
  "h-10 gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-all sm:h-7",
  {
    variants: {
      tone: {
        worked:
          "hover:border-emerald-500/40 hover:bg-emerald-950/25 hover:text-emerald-300",
        didnt_work:
          "hover:border-rose-500/40 hover:bg-rose-950/25 hover:text-rose-300",
      },
      selected: {
        false: "border-gray-700/70 bg-gray-800/50 text-gray-300",
        true: "",
      },
    },
    compoundVariants: [
      {
        tone: "worked",
        selected: true,
        className:
          "border-emerald-500/60 bg-emerald-500/20 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.15)]",
      },
      {
        tone: "didnt_work",
        selected: true,
        className:
          "border-rose-500/60 bg-rose-500/20 text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.15)]",
      },
    ],
  },
);

interface VoteButtonProps {
  vote: UserVote;
  count: number;
  selected: boolean;
  disabled: boolean;
  loading: boolean;
}

const VoteButton = React.forwardRef<
  HTMLButtonElement,
  VoteButtonProps & React.ComponentPropsWithoutRef<"button">
>(function VoteButton(
  { vote, count, selected, disabled, loading, ...triggerProps },
  ref,
) {
  const { t } = useLanguage();
  const worked = vote === "worked";
  const label = worked ? t("Worked") : t("Didn't work");
  const Icon = worked ? ThumbsUp : ThumbsDown;
  return (
    <Button
      {...triggerProps}
      ref={ref}
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={selected}
      aria-label={t("Mark as {vote} (currently {count})", {
        vote: label.toLowerCase(),
        count,
      })}
      disabled={disabled}
      className={voteButtonVariants({ tone: vote, selected })}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
      <span
        className={cn(
          "ml-0.5 rounded px-1 text-[10px] font-semibold",
          selected
            ? worked
              ? "bg-emerald-500/30 text-emerald-200"
              : "bg-rose-500/30 text-rose-200"
            : "bg-gray-700/60 text-gray-300",
        )}
      >
        {loading ? "–" : count}
      </span>
    </Button>
  );
});

interface VoteModePickerProps extends VoteButtonProps {
  userVote: UserVote | undefined;
  userMode: GameMode | undefined;
  modeRestriction?: RecipeModeRestriction;
  onSelect: (mode: GameMode) => void;
  onRemove: () => void;
}

function VoteModePicker({
  vote,
  count,
  selected,
  disabled,
  loading,
  userVote,
  userMode,
  modeRestriction,
  onSelect,
  onRemove,
}: VoteModePickerProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const worked = vote === "worked";
  const label = worked ? t("Worked") : t("Didn't work");
  const isCurrentVote = userVote === vote;
  const allowedMode = modeRestriction
    ? RESTRICTED_RECIPE_MODE[modeRestriction]
    : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <VoteButton
          vote={vote}
          count={count}
          selected={selected}
          disabled={disabled}
          loading={loading}
        />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className="w-56 border-gray-700/60 bg-gray-900/95 p-3 text-gray-200 shadow-xl backdrop-blur-md"
      >
        <p className="text-xs font-semibold text-gray-100">
          {t("Report as {vote}", { vote: label.toLowerCase() })}
        </p>
        <p className="mt-0.5 text-[10px] text-gray-500">
          {t("Choose game mode")}
        </p>
        <div
          className="mt-2 grid grid-cols-3 gap-1.5"
          role="radiogroup"
          aria-label={t("Game mode for {vote} report", {
            vote: label.toLowerCase(),
          })}
        >
          {FEEDBACK_MODES.map((mode) => {
            const restricted =
              allowedMode !== undefined && mode.value !== allowedMode;
            const current = isCurrentVote && userMode === mode.value;
            // Recipes that only work in Season still take Season reports.
            const unavailable =
              allowedMode === undefined && !isGameModeAvailable(mode.value);
            return (
              <button
                key={mode.value}
                type="button"
                role="radio"
                title={
                  restricted
                    ? modeRestriction === "season-only"
                      ? t("This recipe is available in PVP Season only")
                      : t("This recipe is available in PVP only")
                    : mode.title
                }
                aria-checked={current}
                disabled={restricted || unavailable || current}
                onClick={() => {
                  onSelect(mode.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex h-10 items-center justify-center gap-1 rounded-md border text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70 sm:h-8",
                  current
                    ? "border-blue-400/40 bg-blue-500/20 text-blue-200"
                    : "border-gray-700/80 bg-gray-950/45 text-gray-400 hover:border-gray-600 hover:bg-gray-800 hover:text-gray-100",
                  (restricted || (unavailable && !current)) &&
                    "cursor-not-allowed border-gray-800 text-gray-700 opacity-60 hover:border-gray-800 hover:bg-gray-950/45 hover:text-gray-700",
                )}
              >
                {current && <Check className="h-3 w-3" />}
                {mode.label}
              </button>
            );
          })}
        </div>
        {modeRestriction && (
          <p className="mt-2 text-[10px] text-amber-300/90">
            {modeRestriction === "season-only"
              ? t("This recipe can only be reported for PVP Season.")
              : t("This recipe can only be reported for PVP.")}
          </p>
        )}
        {isCurrentVote && userMode && (
          <button
            type="button"
            onClick={() => {
              onRemove();
              setOpen(false);
            }}
            className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-[10px] font-semibold text-rose-300 transition-colors hover:bg-rose-950/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
          >
            <Trash2 className="h-3 w-3" />
            {t("Remove my {mode} report", {
              mode: t(GAME_MODE_LABELS[userMode]),
            })}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export const RecipeFeedback = React.memo(function RecipeFeedback({
  recipeId,
  modeRestriction,
}: RecipeFeedbackProps) {
  const { t } = useLanguage();
  const tm = (message?: TranslatableMessage | null) =>
    message ? t(message.key, message.vars) : "";
  const {
    stats,
    userVote,
    userMode,
    now,
    castVote,
    formattedRecency,
    formattedModeRecency,
    isRecentlyActive,
    isLoading,
    canVote,
    retry,
    isPending,
    loadError,
    voteError,
    message,
  } = useRecipeFeedback(recipeId, t);
  const controlsDisabled = !canVote || isPending;
  const unspecified = getUnspecifiedModeCounts(stats);
  const latestReport = React.useMemo(() => getLatestReport(stats), [stats]);
  const latestLine = React.useMemo(
    () => formatLatestReport(stats, now, t),
    [stats, now, t],
  );
  const totalReports = stats.workedCount + stats.didntWorkCount;
  const thanksKey =
    message?.key === "Report saved." && userVote
      ? `${userVote}-${stats.workedCount}-${stats.didntWorkCount}`
      : null;
  const [dismissedThanksKey, setDismissedThanksKey] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!thanksKey) return;
    const timer = setTimeout(() => setDismissedThanksKey(thanksKey), 4000);
    return () => clearTimeout(timer);
  }, [thanksKey]);

  const showThanks =
    !!thanksKey && dismissedThanksKey !== thanksKey && !voteError;

  return (
    <div className="mt-3.5 border-t border-gray-700/40 pt-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {loadError ? (
            <div className="flex flex-wrap items-center gap-2 text-rose-300">
              <span>{tm(loadError)}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void retry()}
                className="h-9 px-2 text-[11px] text-rose-200 hover:bg-rose-950/40 sm:h-7"
              >
                <RefreshCw className="mr-1 h-3 w-3" /> {t("Retry")}
              </Button>
            </div>
          ) : isLoading ? (
            <span className="inline-flex items-center text-gray-400">
              <span className="mr-1.5 h-1.5 w-1.5 animate-pulse rounded-full bg-gray-500" />
              {t("Loading community reports…")}
            </span>
          ) : (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={t("View community report details")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md px-1 text-left text-gray-300 transition-colors hover:bg-gray-800/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70 sm:h-7"
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      isRecentlyActive
                        ? "bg-emerald-400"
                        : stats.didntWorkCount > 0
                          ? "bg-rose-400"
                          : "bg-gray-500",
                    )}
                  />
                  <span>{formattedRecency}</span>
                  <BarChart3 className="h-3 w-3 text-gray-500" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                side="top"
                align="start"
                className="w-64 border-gray-700/60 bg-gray-900/95 p-3 text-gray-200 shadow-xl backdrop-blur-md"
              >
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    {t("Community reports")}
                  </p>
                  <p className="text-[10px] text-gray-500">
                    {totalReports === 0
                      ? t("No reports yet")
                      : totalReports === 1
                        ? t("{count} report", { count: totalReports })
                        : t("{count} reports", { count: totalReports })}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  {FEEDBACK_MODES.map((mode) => {
                    const counts = stats.modes?.[mode.value] ?? {
                      worked: 0,
                      didntWork: 0,
                    };
                    const isLatestMode = latestReport?.mode === mode.value;
                    return (
                      <ModeCountRow
                        key={mode.value}
                        label={mode.label}
                        title={mode.title}
                        worked={counts.worked}
                        didntWork={counts.didntWork}
                        workedRecency={formatCompactRecency(
                          counts.lastWorkedAt ?? null,
                          now,
                          t,
                        )}
                        didntWorkRecency={formatCompactRecency(
                          counts.lastDidntWorkAt ?? null,
                          now,
                          t,
                        )}
                        latestVote={
                          isLatestMode ? (latestReport?.vote ?? null) : null
                        }
                      />
                    );
                  })}
                  {(unspecified.worked > 0 || unspecified.didntWork > 0) && (
                    <ModeCountRow
                      label={t("Unspecified")}
                      title={t("Reports without a game mode (legacy)")}
                      worked={unspecified.worked}
                      didntWork={unspecified.didntWork}
                      workedRecency={null}
                      didntWorkRecency={null}
                      latestVote={null}
                    />
                  )}
                </div>
                {latestLine && (
                  <p className="mt-2 border-t border-gray-700/50 pt-2 text-[10px] leading-snug text-gray-400">
                    {latestLine}
                  </p>
                )}
              </PopoverContent>
            </Popover>
          )}
          {formattedModeRecency && !loadError && !isLoading && (
            <p className="mt-0.5 pl-3 text-[10px] text-gray-500">
              {formattedModeRecency}
            </p>
          )}
          {voteError && (
            <p className="mt-1 text-[11px] text-rose-300">{tm(voteError)}</p>
          )}
          {showThanks && userVote && thanksKey && (
            <p
              aria-hidden="true"
              key={thanksKey}
              className={cn(
                "mt-1.5 flex animate-in items-center gap-1.5 text-[11px] font-medium fade-in-0 slide-in-from-bottom-1 duration-300",
                userVote === "worked"
                  ? "text-emerald-300/90"
                  : "text-rose-300/90",
              )}
            >
              <Check className="h-3 w-3 shrink-0" />
              {userVote === "worked"
                ? t("Thanks - the Circle approves.")
                : t("Noted - thanks for keeping the Circle honest.")}
            </p>
          )}
          <span className="sr-only" role="status" aria-live="polite">
            {tm(voteError ?? message)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <VoteModePicker
            vote="worked"
            count={stats.workedCount}
            selected={userVote === "worked"}
            disabled={controlsDisabled}
            loading={isLoading}
            userVote={userVote}
            userMode={userMode}
            modeRestriction={modeRestriction}
            onSelect={(mode) => void castVote("worked", mode)}
            onRemove={() => {
              if (userMode) void castVote("worked", userMode);
            }}
          />
          <VoteModePicker
            vote="didnt_work"
            count={stats.didntWorkCount}
            selected={userVote === "didnt_work"}
            disabled={controlsDisabled}
            loading={isLoading}
            userVote={userVote}
            userMode={userMode}
            modeRestriction={modeRestriction}
            onSelect={(mode) => void castVote("didnt_work", mode)}
            onRemove={() => {
              if (userMode) void castVote("didnt_work", userMode);
            }}
          />
        </div>
      </div>
    </div>
  );
});

function ModeCountRow({
  label,
  title,
  worked,
  didntWork,
  workedRecency,
  didntWorkRecency,
  latestVote,
}: {
  label: string;
  title?: string;
  worked: number;
  didntWork: number;
  workedRecency: string | null;
  didntWorkRecency: string | null;
  latestVote: "worked" | "didnt_work" | null;
}) {
  const { t } = useLanguage();
  const hasReports = worked > 0 || didntWork > 0;
  return (
    <div
      className={cn(
        "rounded-md px-1.5 py-1.5",
        latestVote === "worked" && "bg-emerald-500/10",
        latestVote === "didnt_work" && "bg-rose-500/10",
      )}
    >
      <div className="flex items-center justify-between gap-3 text-[11px]">
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            className="font-semibold text-gray-300"
            title={title ?? label}
          >
            {label}
          </span>
          {latestVote && (
            <span
              className={cn(
                "rounded px-1 py-px text-[9px] font-bold uppercase tracking-wide",
                latestVote === "worked"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-rose-500/20 text-rose-300",
              )}
            >
              {t("Latest")}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
            <ThumbsUp className="h-3 w-3" />
            {worked}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-rose-300">
            <ThumbsDown className="h-3 w-3" />
            {didntWork}
          </span>
        </span>
      </div>
      <div className="mt-0.5 flex flex-col gap-px text-[10px] leading-snug">
        {hasReports ? (
          <>
            <span
              className={cn(
                latestVote === "worked"
                  ? "font-medium text-emerald-300"
                  : "text-gray-500",
              )}
            >
              {worked > 0
                ? `${t("Worked")} ${workedRecency ?? t("· no time recorded")}`
                : t("No successes yet")}
            </span>
            <span
              className={cn(
                latestVote === "didnt_work"
                  ? "font-medium text-rose-300"
                  : "text-gray-500",
              )}
            >
              {didntWork > 0
                ? `${t("Failed")} ${didntWorkRecency ?? t("· no time recorded")}`
                : t("No failures yet")}
            </span>
          </>
        ) : (
          <span className="text-gray-600">{t("No reports yet")}</span>
        )}
      </div>
    </div>
  );
}
