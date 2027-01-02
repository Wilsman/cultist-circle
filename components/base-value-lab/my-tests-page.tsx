"use client";

// Everything the logged-in person has sent, to check, edit or undo. The server
// only ever returns and changes their own tests.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Copy, Pencil, RotateCcw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  checkAccount,
  loginUrl,
  useAccount,
  type Account,
} from "@/hooks/use-account";
import {
  fetchMinimalTarkovData,
  type MinimalItem,
} from "@/hooks/use-tarkov-api";
import type { LabMode, Subject } from "@/lib/base-value-lab";
import { testReference } from "@/lib/base-value-submission";
import { toTarkovJsonGameMode } from "@/lib/game-mode";
import { amuletLabel } from "./amulet-field";
import { ItemPicture, subjectPicture } from "./item-picture";
import { fetchLab, LAB_ENDPOINT, type SharedTest } from "./lab-data";
import { LAB_WIDTH } from "./lab-nav";
import { OtherTestForm, type OtherTest } from "./other-test-form";
import { copyReference, label, Loading, PILL, when } from "./review-page";

interface MyTest {
  id: string;
  test: SharedTest;
  status: "pending" | "approved" | "rejected";
  sentAt: string;
  editedAt: string | null;
  /** The sender took it back. */
  withdrawn: boolean;
}
type Change =
  | { id: string; action: "withdraw" | "restore" }
  | { id: string; action: "edit"; test: OtherTest };

const STATUS = {
  approved: {
    text: "Counted",
    className: "border-emerald-500/60 text-emerald-300",
  },
  pending: {
    text: "Waiting for review",
    className: "border-amber-400/60 text-amber-200",
  },
  rejected: {
    text: "Not accepted",
    className: "border-rose-400/60 text-rose-300",
  },
  withdrawn: {
    text: "Undone, not counted",
    className: "border-gray-600 text-gray-300",
  },
  amulet: {
    text: "Saved, not counted",
    className: "border-gray-600 text-gray-300",
  },
} as const;

async function request(change?: Change) {
  const response = await fetch(`${LAB_ENDPOINT}?view=mine`, {
    credentials: "include",
    cache: "no-store",
    ...(change && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    }),
  });
  const json = (await response.json().catch(() => null)) as {
    data?: MyTest[];
    error?: string;
  } | null;
  if (!response.ok || !json?.data)
    throw new Error(json?.error ?? "Something went wrong. Please try again.");
  return json.data;
}

export function MyTestsPage() {
  const { user, checked } = useAccount();
  useEffect(() => {
    void checkAccount();
  }, []);

  return (
    <main className={`${LAB_WIDTH} space-y-6 py-8 text-gray-100`}>
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">My tests</h2>
        <p className="max-w-2xl text-sm text-gray-400">
          Every test you have sent. Edit one if you made a mistake, or undo it
          so it doesn’t count.
        </p>
      </div>
      {user ? (
        <TestList user={user} />
      ) : !checked ? (
        <Loading />
      ) : (
        <Button asChild className="bg-[#5865F2] text-white hover:bg-[#4752C4]">
          <a href={loginUrl("/base-value-lab/my-tests")}>Log in with Discord</a>
        </Button>
      )}
    </main>
  );
}

function TestList({ user }: { user: Account }) {
  const [tests, setTests] = useState<MyTest[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [items, setItems] = useState<Partial<Record<LabMode, MinimalItem[]>>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [mine, lab] = await Promise.all([request(), fetchLab()]);
      setSubjects(lab.subjects);
      setTests(mine);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Could not load your tests.",
      );
    }
  }, []);
  useEffect(() => {
    // State is only set after the fetches resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(change: Change, done: string) {
    setBusy(true);
    try {
      setTests(await request(change));
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save that.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function edit({ id, test: { mode } }: MyTest) {
    setEditing(id);
    // Only needed to add an item, so loaded on the first edit.
    if (items[mode]) return;
    fetchMinimalTarkovData(toTarkovJsonGameMode(mode), "en")
      .then((list) => setItems((current) => ({ ...current, [mode]: list })))
      .catch(() =>
        toast.error("Could not load the item list, so you can't add items."),
      );
  }

  if (error)
    return (
      <div
        role="alert"
        className="flex items-center gap-3 text-sm text-amber-200"
      >
        {error}
        <Button size="sm" variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  if (!tests) return <Loading />;
  if (tests.length === 0)
    return (
      <div className="space-y-3 rounded-xl border border-gray-800 p-6 text-sm text-gray-400">
        <p>You haven’t sent a test yet.</p>
        <Button asChild variant="outline">
          <Link href="/base-value-lab/test">Get a test to do</Link>
        </Button>
      </div>
    );

  return (
    <ul className="divide-y divide-gray-800 rounded-xl border border-gray-800">
      {tests.map((mine) => {
        const { id, test, withdrawn } = mine;
        const reference = testReference(id);
        const status =
          STATUS[
            withdrawn
              ? "withdrawn"
              : mine.status === "approved" && test.amuletLevel
                ? "amulet"
                : mine.status
          ];
        const first = subjects.find((s) => s.id === test.entries[0]?.subjectId);
        // An item that has left the lab can't be picked in the form.
        const known = test.entries.every((e) =>
          subjects.some((s) => s.id === e.subjectId),
        );
        return (
          <li key={id} className="p-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div
                className={`flex min-w-0 flex-1 basis-80 items-center gap-4 ${withdrawn ? "opacity-60" : ""}`}
              >
                <span className="w-10 shrink-0 text-lg font-semibold text-amber-300">
                  {test.timer}
                </span>
                <ItemPicture
                  itemId={first && subjectPicture(first, subjects)}
                  className="h-12 w-20 shrink-0"
                />
                <div className="min-w-0 text-sm">
                  {test.entries.map((e) => (
                    <p key={e.subjectId} className="font-medium">
                      {e.qty}× {label(e.subjectId, subjects)}
                    </p>
                  ))}
                  {test.fillers.map((f, i) => (
                    <p key={i} className="text-gray-300">
                      {f.qty}× {f.name}
                    </p>
                  ))}
                  {test.amuletLevel && (
                    <p className="text-gray-300">
                      {amuletLabel(test.amuletLevel)}
                    </p>
                  )}
                  {test.notes && (
                    <p className="break-words text-gray-400">“{test.notes}”</p>
                  )}
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-400">
                    <button
                      type="button"
                      title="Copy the reference for Discord"
                      aria-label={`Copy ${reference}`}
                      onClick={() => void copyReference(reference)}
                      className="inline-flex items-center gap-1 font-mono hover:text-gray-100"
                    >
                      {reference} <Copy aria-hidden className="h-3 w-3" />
                    </button>
                    <span>
                      {when(mine.sentAt)}
                      {mine.editedAt && `, edited ${when(mine.editedAt)}`}
                    </span>
                  </p>
                </div>
              </div>
              <span className={`${PILL} ${status.className}`}>
                {status.text}
              </span>
              <div className="flex gap-2">
                {withdrawn ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-label={`Put back ${reference}`}
                    onClick={() =>
                      void save(
                        { id, action: "restore" },
                        `${reference} is back`,
                      )
                    }
                  >
                    <RotateCcw className="mr-1 h-4 w-4" /> Put back
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !known || editing === id}
                      title={
                        known ? undefined : "This item is no longer in the lab"
                      }
                      aria-label={`Edit ${reference}`}
                      onClick={() => edit(mine)}
                    >
                      <Pencil className="mr-1 h-4 w-4" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Undo ${reference}`}
                      onClick={async () => {
                        if (
                          (await save(
                            { id, action: "withdraw" },
                            `${reference} no longer counts`,
                          )) &&
                          editing === id
                        )
                          setEditing(null);
                      }}
                    >
                      <Undo2 className="mr-1 h-4 w-4" /> Undo
                    </Button>
                  </>
                )}
              </div>
            </div>
            {editing === id && !withdrawn && (
              <OtherTestForm
                subjects={subjects.filter((s) => s.mode === test.mode)}
                items={items[test.mode] ?? []}
                sending={busy}
                editing={{
                  test: {
                    entries: test.entries,
                    fillers: test.fillers,
                    timer: test.timer,
                    notes: test.notes ?? "",
                    amuletLevel: test.amuletLevel,
                  },
                  note:
                    user.trusted && mine.status === "approved"
                      ? "Your changes count straight away."
                      : "We check the test again before it counts. Make sure it matches your screenshots.",
                  onClose: () => setEditing(null),
                }}
                hideoutLevel={test.hideoutSkill}
                onSubmit={async ({
                  entries,
                  fillers,
                  timer,
                  notes,
                  amuletLevel,
                }) => {
                  const saved = await save(
                    {
                      id,
                      action: "edit",
                      // Only the fields the server takes.
                      test: {
                        entries: entries.map(({ subjectId, qty }) => ({
                          subjectId,
                          qty,
                        })),
                        fillers: fillers.map(
                          ({ itemId, name, baseValue, qty }) => ({
                            ...(itemId ? { itemId } : {}),
                            name,
                            baseValue,
                            qty,
                          }),
                        ),
                        timer,
                        notes,
                        ...(amuletLevel ? { amuletLevel } : {}),
                      },
                    },
                    `${reference} saved`,
                  );
                  if (saved) setEditing(null);
                  return saved;
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
