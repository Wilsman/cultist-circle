"use client";

// Where reviewers approve or reject the tests other people sent. The server
// checks every request, so hiding the page is only a courtesy.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Loader2, RefreshCw, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { checkAccount, loginUrl, useAccount } from "@/hooks/use-account";
import { fetchMinimalTarkovData } from "@/hooks/use-tarkov-api";
import type { LabMode, Range, Subject } from "@/lib/base-value-lab";
import {
  reviewQueue,
  type Impact,
  type Verdict,
} from "@/lib/base-value-review";
import { gunVersion } from "@/lib/base-value-site";
import { testReference } from "@/lib/base-value-submission";
import { toTarkovJsonGameMode } from "@/lib/game-mode";
import { amuletLabel } from "./amulet-field";
import { ItemPicture, subjectPicture } from "./item-picture";
import {
  DISCORD_CHANNEL,
  DISCORD_URL,
  fetchLab,
  LAB_ENDPOINT,
  type SharedTest,
} from "./lab-data";
import { LAB_WIDTH } from "./lab-nav";
import { MODE_LABELS } from "./labels";

interface Review {
  id: string;
  test: SharedTest;
  status: "pending" | "approved" | "rejected";
  sentAt: string;
  username: string | null;
  displayName: string | null;
  /** Sent by the reviewer who is looking, so someone else must decide. */
  own: boolean;
  approvedBefore: number;
  rejectedBefore: number;
  reviewedAt: string | null;
  /** When the sender last changed it. */
  editedAt: string | null;
  reviewer: string | null;
}
interface Reviews {
  waiting: Review[];
  decided: Review[];
}
type Action = "approve" | "reject" | "undo";
/** Base value of every item in a game mode, by item id. */
type Values = Partial<Record<LabMode, Map<string, number>>>;

const VERDICTS: Record<Verdict, { text: string; className: string }> = {
  conflict: {
    text: "Conflicts with the results",
    className: "border-rose-400/60 text-rose-300",
  },
  unknown: {
    text: "Item is no longer in the lab",
    className: "border-rose-400/60 text-rose-300",
  },
  settles: {
    text: "Helps settle a conflict",
    className: "border-amber-400/60 text-amber-200",
  },
  narrows: {
    text: "Narrows the range",
    className: "border-amber-400/60 text-amber-200",
  },
  agrees: {
    text: "Agrees, changes nothing",
    className: "border-gray-600 text-gray-300",
  },
  amulet: {
    text: "Used an amulet, won’t count",
    className: "border-gray-600 text-gray-300",
  },
};
export const PILL = "rounded-full border px-2.5 py-0.5 text-xs font-medium";

const rub = (n: number) => `${Math.round(n).toLocaleString("en-US")} ₽`;
function range({ lo, hi }: Range) {
  if (hi < Infinity) return `${rub(lo)} to ${rub(hi)}`;
  return lo > 0 ? `over ${rub(lo)}` : "not measured";
}
export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

async function request(body?: {
  id: string;
  action: Action;
  editedAt: string | null;
}) {
  const response = await fetch(`${LAB_ENDPOINT}?view=review`, {
    credentials: "include",
    cache: "no-store",
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const json = (await response.json().catch(() => null)) as {
    data?: Reviews;
    error?: string;
  } | null;
  if (!response.ok || !json?.data)
    throw new Error(json?.error ?? "Something went wrong. Please try again.");
  return json.data;
}

export async function copyReference(reference: string) {
  try {
    await navigator.clipboard.writeText(reference);
    toast.success(`Copied ${reference}`);
  } catch {
    toast.error("Could not copy. Select the reference by hand.");
  }
}

export function ReviewPage() {
  const { user, checked } = useAccount();
  useEffect(() => {
    void checkAccount();
  }, []);

  return (
    <main className={`${LAB_WIDTH} py-8 text-gray-100`}>
      {user?.canReview ? (
        <ReviewList />
      ) : !checked ? (
        <Loading />
      ) : (
        <div className="space-y-3">
          <h2 className="text-2xl font-semibold tracking-tight">
            Review tests
          </h2>
          <p className="text-sm text-gray-400">
            Only people we have asked to review tests can open this page.
          </p>
          {!user && (
            <Button
              asChild
              className="bg-[#5865F2] text-white hover:bg-[#4752C4]"
            >
              <a href={loginUrl("/base-value-lab/review")}>
                Log in with Discord
              </a>
            </Button>
          )}
        </div>
      )}
    </main>
  );
}

export function Loading() {
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-gray-400">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading…
    </p>
  );
}

function ReviewList() {
  const [lab, setLab] = useState<{
    subjects: Subject[];
    tests: SharedTest[];
  } | null>(null);
  const [reviews, setReviews] = useState<Reviews | null>(null);
  const [values, setValues] = useState<Values>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [nextReviews, nextLab] = await Promise.all([request(), fetchLab()]);
      setReviews(nextReviews);
      setLab(nextLab);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error && e.message ? e.message : "Could not load the lab.",
      );
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    // State is only set after the fetches resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // The sender's browser reported each item's value, so check them.
  const modes = [...new Set(reviews?.waiting.map((r) => r.test.mode))]
    .sort()
    .join();
  useEffect(() => {
    let cancelled = false;
    for (const mode of modes.split(",").filter(Boolean) as LabMode[])
      fetchMinimalTarkovData(toTarkovJsonGameMode(mode), "en")
        .then((items) => {
          if (cancelled || items.length === 0) return;
          const byId = new Map(
            items.map((item) => [item.id, Math.round(item.basePrice)]),
          );
          setValues((current) => ({ ...current, [mode]: byId }));
        })
        .catch(() => {
          // Each item then says its value wasn't checked.
        });
    return () => {
      cancelled = true;
    };
  }, [modes]);

  const queue = useMemo(
    () =>
      lab && reviews
        ? reviewQueue(lab.subjects, lab.tests, reviews.waiting)
        : null,
    [lab, reviews],
  );

  async function decide(review: Review, action: Action) {
    setBusy(true);
    try {
      setReviews(
        await request({ id: review.id, action, editedAt: review.editedAt }),
      );
      const reference = testReference(review.id);
      toast.success(
        action === "undo"
          ? `${reference} is waiting again`
          : `${reference} ${action === "approve" ? "approved" : "rejected"}`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save that.");
    }
    // The results changed, or someone else got there first.
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight">
            Review tests
          </h2>
          <p className="max-w-2xl text-sm text-gray-400">
            Find the reference in{" "}
            <a
              href={DISCORD_URL}
              target="_blank"
              rel="noreferrer"
              className="text-sky-300 underline"
            >
              {DISCORD_CHANNEL}
            </a>
            . Check the same person posted it and the screenshots match the
            items and timer here. A test can be right even when it conflicts.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void load();
          }}
        >
          <RefreshCw className="mr-1 h-4 w-4" /> Reload
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-amber-200">
          {error}
        </p>
      )}

      {!queue || !lab ? (
        !error && <Loading />
      ) : (
        <>
          <section className="space-y-3">
            <h3 className="font-medium">
              Waiting{" "}
              <span className="tabular-nums text-gray-400">{queue.length}</span>
            </h3>
            {queue.length === 0 ? (
              <p className="rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400">
                Nothing is waiting for review.
              </p>
            ) : (
              <ul className="grid items-start gap-4 xl:grid-cols-2">
                {queue.map((review) => (
                  <WaitingTest
                    key={review.id}
                    review={review}
                    subjects={lab.subjects}
                    values={values[review.test.mode]}
                    busy={busy}
                    onDecide={(action) => void decide(review, action)}
                  />
                ))}
              </ul>
            )}
          </section>

          {reviews && reviews.decided.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-medium">Recent decisions</h3>
              <ul className="divide-y divide-gray-800 rounded-xl border border-gray-800 text-sm">
                {reviews.decided.map((review) => (
                  <li
                    key={review.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1 basis-60">
                      <p>
                        <span
                          className={
                            review.status === "approved"
                              ? "text-emerald-300"
                              : "text-rose-300"
                          }
                        >
                          {review.status === "approved"
                            ? "Approved"
                            : "Rejected"}
                        </span>{" "}
                        by {review.reviewer ?? "the review tool"}
                        {review.reviewedAt && (
                          <span className="text-gray-400">
                            {" "}
                            on {when(review.reviewedAt)}
                          </span>
                        )}
                      </p>
                      <p className="break-words text-xs text-gray-400">
                        {testReference(review.id)} from{" "}
                        {review.displayName ?? review.username ?? "unknown"}:{" "}
                        {summary(review.test, lab.subjects)},{" "}
                        {review.test.timer}
                      </p>
                    </div>
                    {!review.own && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Undo ${testReference(review.id)}`}
                        onClick={() => void decide(review, "undo")}
                      >
                        <Undo2 className="mr-1 h-4 w-4" /> Undo
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export function label(id: string, subjects: readonly Subject[]) {
  const subject = subjects.find((s) => s.id === id);
  if (!subject) return "Unknown item";
  const version = gunVersion(subject);
  return version ? `${version.name} (${version.tag})` : subject.name;
}

const summary = (test: SharedTest, subjects: readonly Subject[]) =>
  [
    ...test.entries.map((e) => `${e.qty}× ${label(e.subjectId, subjects)}`),
    ...test.fillers.map((f) => `${f.qty}× ${f.name}`),
    ...(test.amuletLevel ? [amuletLabel(test.amuletLevel)] : []),
  ].join(" + ");

function valueProblem(
  filler: SharedTest["fillers"][number],
  values?: Map<string, number>,
) {
  if (!values) return "value not checked";
  const value = filler.itemId ? values.get(filler.itemId) : undefined;
  if (value === undefined) return "unknown item";
  return value === filler.baseValue ? null : `item data says ${rub(value)}`;
}

function WaitingTest({
  review,
  subjects,
  values,
  busy,
  onDecide,
}: {
  review: Review & { impact: Impact; matches: number };
  subjects: Subject[];
  values?: Map<string, number>;
  busy: boolean;
  onDecide: (action: "approve" | "reject") => void;
}) {
  const { test, impact, matches } = review;
  const reference = testReference(review.id);
  const verdict = VERDICTS[impact.verdict];
  const extra = [
    test.amuletLevel && amuletLabel(test.amuletLevel),
    test.playedMode && `Plays ${MODE_LABELS[test.playedMode]}`,
    test.hideoutSkill != null && `Hideout Management ${test.hideoutSkill}`,
    test.gameVersion && `Version ${test.gameVersion}`,
  ].filter(Boolean);
  return (
    <li className="space-y-4 rounded-xl border border-gray-700 bg-gray-900/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          title="Copy the reference to search for it on Discord"
          aria-label={`Copy ${reference}`}
          onClick={() => void copyReference(reference)}
          className="inline-flex items-center gap-2 rounded-md bg-gray-950 px-2.5 py-1 font-mono text-sm font-semibold text-amber-300 hover:text-amber-200"
        >
          {reference} <Copy aria-hidden className="h-3.5 w-3.5" />
        </button>
        <span className={`${PILL} ${verdict.className}`}>{verdict.text}</span>
        {matches > 0 && (
          <span className={`${PILL} border-gray-600 text-gray-300`}>
            {matches} matching {matches === 1 ? "report" : "reports"}
          </span>
        )}
      </div>

      <p className="text-sm text-gray-300">
        <strong className="font-medium text-gray-100">
          {review.displayName ?? review.username ?? "Unknown sender"}
        </strong>
        {review.displayName && review.username && (
          <span className="text-gray-400"> @{review.username}</span>
        )}
        <span className="block text-xs text-gray-400">
          {when(review.sentAt)} · {review.approvedBefore} approved,{" "}
          {review.rejectedBefore} rejected before
          {review.editedAt && ` · edited ${when(review.editedAt)}`}
        </span>
      </p>

      <div className="flex items-center gap-4">
        <ul className="min-w-0 flex-1 space-y-2 text-sm">
          {test.entries.map((e) => {
            const subject = subjects.find((s) => s.id === e.subjectId);
            return (
              <li key={e.subjectId} className="flex items-center gap-3">
                <ItemPicture
                  itemId={subject && subjectPicture(subject, subjects)}
                  className="h-12 w-20 shrink-0"
                />
                <strong className="min-w-0 font-medium">
                  {e.qty}× {label(e.subjectId, subjects)}
                </strong>
              </li>
            );
          })}
          {test.fillers.map((f) => {
            const problem = valueProblem(f, values);
            return (
              <li key={f.itemId ?? f.name} className="flex items-center gap-3">
                <ItemPicture itemId={f.itemId} className="h-12 w-20 shrink-0" />
                <span className="min-w-0">
                  {f.qty}× {f.name}
                  <span className="block text-xs text-gray-400">
                    {rub(f.baseValue)} each
                    {problem && (
                      <span className="text-amber-300"> ({problem})</span>
                    )}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="shrink-0 text-center text-xs text-gray-400">
          Timer
          <span className="block text-3xl font-semibold text-amber-300">
            {test.timer}
          </span>
        </p>
      </div>

      <div className="space-y-1 text-xs text-gray-400">
        {impact.changes.map((change) => (
          <p key={change.subjectId}>
            {impact.changes.length > 1 &&
              `${label(change.subjectId, subjects)}: `}
            {change.disputed
              ? "The counted tests already disagree"
              : `Range now ${range(change.before)}`}
            {change.verdict === "narrows" &&
              `, would be ${range(change.after)}`}
          </p>
        ))}
        {extra.length > 0 && <p>{extra.join(" · ")}</p>}
      </div>
      {test.notes && (
        <p className="break-words text-sm text-gray-300">“{test.notes}”</p>
      )}

      {review.own ? (
        <p className="text-sm text-gray-400">
          You sent this one, so someone else has to review it.
        </p>
      ) : (
        <div className="flex gap-2">
          <Button
            disabled={busy}
            aria-label={`Approve ${reference}`}
            onClick={() => onDecide("approve")}
            className="bg-emerald-700 text-white hover:bg-emerald-600"
          >
            <Check className="mr-1 h-4 w-4" /> Approve
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            aria-label={`Reject ${reference}`}
            onClick={() => onDecide("reject")}
          >
            <X className="mr-1 h-4 w-4" /> Reject
          </Button>
        </div>
      )}
    </li>
  );
}
