/* eslint-disable @next/next/no-img-element */
"use client";

// Where the owner reads what people sent and decides on the recipes. The
// server only answers their account, so hiding the page is only a courtesy.

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Loader2, RefreshCw, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { tarkovRecipes } from "@/data/recipes";
import { checkAccount, loginUrl, useAccount } from "@/hooks/use-account";
import { GAME_MODE_LABELS, type GameMode } from "@/lib/game-mode";
import { UNKNOWN_ITEM_ICON } from "@/lib/item-icon";
import { LAB_API } from "@/lib/lab-api";
import {
  SPECIAL_RECIPE_TIMERS,
  type RecipeSubmissionItem,
} from "@/lib/recipe-submission";
import type { RecipeFeedbackMap } from "@/types/recipe-feedback";

// The same public counts the Recipes page shows.
const VOTES_ENDPOINT = `${process.env.NODE_ENV === "development" ? "" : "https://cultist-circle-feedback.cultistcircle.workers.dev"}/api/recipe-feedback`;

interface Feedback {
  id: number;
  /** Empty on a couple of old entries. */
  type: string;
  title: string | null;
  description: string;
  version: string | null;
  sentAt: string;
}
type Status = "pending" | "approved" | "rejected";
interface Submission {
  id: string;
  status: Status;
  gameMode: GameMode;
  timerSeconds: number;
  sacrifices: RecipeSubmissionItem[];
  rewards: RecipeSubmissionItem[];
  sentAt: string;
}
interface Inbox {
  feedback: Feedback[];
  submissions: Submission[];
  totals: { feedback: number; submissions: number };
}

const TYPE_STYLES: Record<string, string> = {
  Issue: "border-rose-400/60 text-rose-300",
  Feature: "border-sky-400/60 text-sky-300",
  Suggestion: "border-amber-400/60 text-amber-200",
  Recipe: "border-emerald-400/60 text-emerald-300",
};
const STATUS_LABELS: Record<Status, string> = {
  pending: "Waiting",
  approved: "Approved",
  rejected: "Rejected",
};
const CHIP =
  "rounded-full border px-3 py-1.5 text-sm transition-colors border-gray-700 text-gray-400 hover:text-gray-100 aria-pressed:border-gray-400 aria-pressed:bg-gray-800 aria-pressed:text-gray-100";
const PILL = "rounded-full border px-2.5 py-0.5 text-xs font-medium";
const LIST = "divide-y divide-gray-800 rounded-xl border border-gray-800";
const EMPTY =
  "rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function duration(seconds: number) {
  const special = SPECIAL_RECIPE_TIMERS.find((t) => t.seconds === seconds);
  if (special) return special.label;
  const parts = [
    [Math.floor(seconds / 3600), "h"],
    [Math.floor(seconds / 60) % 60, "m"],
    [seconds % 60, "s"],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .map(([n, unit]) => `${n}${unit}`)
    .join(" ");
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const json = (await response.json().catch(() => null)) as {
    data?: T;
    error?: string;
  } | null;
  if (!response.ok || !json?.data)
    throw new Error(json?.error ?? "Something went wrong. Please try again.");
  return json.data;
}

export function FeedbackInbox() {
  const { user, checked } = useAccount();
  useEffect(() => {
    void checkAccount();
  }, []);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 text-gray-100 sm:px-6">
      {user?.isOwner ? (
        <InboxTabs />
      ) : !checked ? (
        <Loading />
      ) : (
        <div className="space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight">Feedback</h1>
          <p className="text-sm text-gray-400">
            Only the site owner can open this page.
          </p>
          {!user && (
            <Button
              asChild
              className="bg-[#5865F2] text-white hover:bg-[#4752C4]"
            >
              <a href={loginUrl("/feedback")}>Log in with Discord</a>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Loading() {
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-gray-400">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading…
    </p>
  );
}

function InboxTabs() {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [votes, setVotes] = useState<RecipeFeedbackMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    const [nextInbox, nextVotes] = await Promise.allSettled([
      fetchJson<Inbox>(`${LAB_API}/auth/feedback`, {
        credentials: "include",
        cache: "no-store",
      }),
      fetchJson<RecipeFeedbackMap>(VOTES_ENDPOINT),
    ]);
    if (nextInbox.status === "fulfilled") setInbox(nextInbox.value);
    if (nextVotes.status === "fulfilled") setVotes(nextVotes.value);
    const failed = [nextInbox, nextVotes].find((r) => r.status === "rejected");
    setError(
      failed
        ? failed.reason instanceof Error && failed.reason.message
          ? failed.reason.message
          : "Could not load everything. Try again."
        : null,
    );
    setBusy(false);
  }, []);
  useEffect(() => {
    // State is only set after the fetches settle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function decide(
    submission: Submission,
    action: "approve" | "reject" | "undo",
  ) {
    setBusy(true);
    try {
      const { status } = await fetchJson<{ status: Status }>(
        `${LAB_API}/auth/feedback`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: submission.id, action }),
        },
      );
      setInbox(
        (current) =>
          current && {
            ...current,
            submissions: current.submissions.map((s) =>
              s.id === submission.id ? { ...s, status } : s,
            ),
            totals: {
              ...current.totals,
              submissions:
                current.totals.submissions + (status === "pending" ? 1 : -1),
            },
          },
      );
      toast.success(
        status === "pending"
          ? "Recipe is waiting again"
          : `Recipe ${STATUS_LABELS[status].toLowerCase()}`,
      );
      setBusy(false);
    } catch (e) {
      toast.error(
        e instanceof Error && e.message ? e.message : "Could not save that.",
      );
      // It may have been decided in another tab.
      await load();
    }
  }

  const count = (n: number | undefined) =>
    n !== undefined && (
      <span className="ml-1.5 tabular-nums text-gray-400">{n}</span>
    );
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Feedback</h1>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void load();
          }}
        >
          <RefreshCw className={`mr-1 h-4 w-4 ${busy ? "animate-spin" : ""}`} />{" "}
          Reload
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-amber-200">
          {error}
        </p>
      )}
      <Tabs defaultValue="feedback">
        <TabsList className="flex-wrap border-gray-800">
          <TabsTrigger value="feedback">
            Messages{count(inbox?.totals.feedback)}
          </TabsTrigger>
          <TabsTrigger value="submissions">
            Sent recipes{count(inbox?.totals.submissions)}
          </TabsTrigger>
          <TabsTrigger value="votes">Recipe votes</TabsTrigger>
        </TabsList>
        <TabsContent value="feedback">
          {inbox ? <Messages inbox={inbox} /> : !error && <Loading />}
        </TabsContent>
        <TabsContent value="submissions">
          {inbox ? (
            <Submissions
              inbox={inbox}
              busy={busy}
              onDecide={(submission, action) => void decide(submission, action)}
            />
          ) : (
            !error && <Loading />
          )}
        </TabsContent>
        <TabsContent value="votes">
          {votes ? <Votes votes={votes} /> : !error && <Loading />}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Messages({ inbox }: { inbox: Inbox }) {
  const [type, setType] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const { feedback, totals } = inbox;
  const wanted = search.trim().toLowerCase();
  const shown = feedback.filter(
    (f) =>
      (!type || f.type === type) &&
      `${f.title ?? ""} ${f.description} ${f.version ?? ""}`
        .toLowerCase()
        .includes(wanted),
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[null, ...Object.keys(TYPE_STYLES)].map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={type === option}
            onClick={() => setType(option)}
            className={CHIP}
          >
            {option ?? "All"}{" "}
            <span className="tabular-nums text-gray-400">
              {option
                ? feedback.filter((f) => f.type === option).length
                : feedback.length}
            </span>
          </button>
        ))}
        <Input
          type="search"
          aria-label="Search messages"
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-9 w-full sm:ml-auto sm:w-56"
        />
      </div>
      {totals.feedback > feedback.length && (
        <p className="text-sm text-gray-400">
          Showing the newest {feedback.length} of {totals.feedback}.
        </p>
      )}
      {shown.length === 0 ? (
        <p className={EMPTY}>No messages match.</p>
      ) : (
        <ul className={LIST}>
          {shown.map((f) => (
            <li key={f.id} className="space-y-2 px-4 py-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
                <span
                  className={`${PILL} ${TYPE_STYLES[f.type] ?? "border-gray-600 text-gray-300"}`}
                >
                  {f.type || "No type"}
                </span>
                <time dateTime={f.sentAt}>{when(f.sentAt)}</time>
                {f.version && <span>Version {f.version}</span>}
              </div>
              {f.title && <p className="break-words font-medium">{f.title}</p>}
              <p className="whitespace-pre-wrap break-words text-sm text-gray-200 [overflow-wrap:anywhere]">
                {f.description}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Items({ items }: { items: RecipeSubmissionItem[] }) {
  return (
    <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-2.5">
          <img
            src={`https://assets.tarkov.dev/${item.id}-icon.webp`}
            alt=""
            loading="lazy"
            onError={(event) => {
              if (!event.currentTarget.src.endsWith(UNKNOWN_ITEM_ICON))
                event.currentTarget.src = UNKNOWN_ITEM_ICON;
            }}
            className="h-9 w-9 shrink-0 object-contain"
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {item.quantity}× {item.name}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Submissions({
  inbox,
  busy,
  onDecide,
}: {
  inbox: Inbox;
  busy: boolean;
  onDecide: (
    submission: Submission,
    action: "approve" | "reject" | "undo",
  ) => void;
}) {
  const [status, setStatus] = useState<Status>("pending");
  const { submissions, totals } = inbox;
  const shown = submissions.filter((s) => s.status === status);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(STATUS_LABELS) as Status[]).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={status === option}
            onClick={() => setStatus(option)}
            className={CHIP}
          >
            {STATUS_LABELS[option]}{" "}
            <span className="tabular-nums text-gray-400">
              {submissions.filter((s) => s.status === option).length}
            </span>
          </button>
        ))}
      </div>
      <p className="text-sm text-gray-400">
        Approving a recipe doesn’t put it on the Recipes page. It still has to
        be added to the site.
        {status === "pending" &&
          totals.submissions > shown.length &&
          ` Showing ${shown.length} of ${totals.submissions} waiting.`}
      </p>
      {shown.length === 0 && (
        <p className={EMPTY}>
          {status === "pending"
            ? "No recipes are waiting."
            : `No ${status} recipes.`}
        </p>
      )}
      <ul className={shown.length > 0 ? LIST : "hidden"}>
        {shown.map((s) => (
          <li key={s.id} className="space-y-3 px-4 py-4">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
              <span className={`${PILL} border-gray-600 text-gray-300`}>
                {GAME_MODE_LABELS[s.gameMode]}
              </span>
              <span className="text-sm font-medium text-amber-300">
                {duration(s.timerSeconds)}
              </span>
              <time dateTime={s.sentAt}>{when(s.sentAt)}</time>
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
              <Items items={s.sacrifices} />
              <ArrowRight
                role="img"
                aria-label="gives"
                className="h-4 w-4 shrink-0 rotate-90 text-gray-500 sm:rotate-0"
              />
              <Items items={s.rewards} />
            </div>
            <div className="flex flex-wrap gap-2">
              {s.status === "pending" ? (
                <>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => onDecide(s, "approve")}
                    className="bg-emerald-700 text-white hover:bg-emerald-600"
                  >
                    <Check className="mr-1 h-4 w-4" /> Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => onDecide(s, "reject")}
                  >
                    <X className="mr-1 h-4 w-4" /> Reject
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onDecide(s, "undo")}
                >
                  <Undo2 className="mr-1 h-4 w-4" /> Undo
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function recipeName(id: string) {
  const recipe = tarkovRecipes.find((r) => r.id === id);
  if (!recipe) return { needs: "Removed recipe", gives: id };
  const gives = recipe.producedItems.flatMap((entry) =>
    typeof entry === "string" ? [entry] : entry.items,
  );
  return {
    needs: recipe.requiredItems.join(" + "),
    gives: gives.join(", ") || "Unknown reward",
  };
}

function Votes({ votes }: { votes: RecipeFeedbackMap }) {
  const rows = useMemo(
    () =>
      Object.entries(votes)
        .filter(([, v]) => v.workedCount + v.didntWorkCount > 0)
        .map(([id, v]) => ({
          id,
          ...v,
          ...recipeName(id),
          latest: [v.lastWorkedAt ?? "", v.lastDidntWorkAt ?? ""].sort()[1],
        }))
        .sort((a, b) => b.latest.localeCompare(a.latest)),
    [votes],
  );
  if (rows.length === 0) return <p className={EMPTY}>No votes yet.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-400">
        Most recently voted on first. Everyone can see these counts on the
        Recipes page.
      </p>
      <ul className={LIST}>
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-col gap-3 px-4 py-3 text-sm sm:flex-row sm:items-center sm:gap-6"
          >
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <p>{row.needs}</p>
              <p className="text-xs text-gray-400">Gives {row.gives}</p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-4 sm:w-96">
              <VoteCount
                count={row.workedCount}
                label="worked"
                last={row.lastWorkedAt}
                className="text-emerald-300"
              />
              <VoteCount
                count={row.didntWorkCount}
                label="didn’t work"
                last={row.lastDidntWorkAt}
                className="text-rose-300"
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VoteCount({
  count,
  label,
  last,
  className,
}: {
  count: number;
  label: string;
  last?: string | null;
  className: string;
}) {
  return (
    <p className={count > 0 ? className : "text-gray-500"}>
      <span className="font-medium tabular-nums">{count}</span> {label}
      {last && (
        <span className="block text-xs text-gray-400">Last {when(last)}</span>
      )}
    </p>
  );
}
