"use client";

import { CheckCircle2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Subject } from "@/lib/base-value-lab";
import type { RepeatRequest } from "@/lib/base-value-review";
import { gunVersion } from "@/lib/base-value-site";
import {
  WANTED_RESULTS,
  type WantedKind,
  type WantedRequest,
} from "@/lib/base-value-wanted";
import { DISCORD_CHANNEL, DISCORD_URL } from "./lab-data";

const STEPS = [
  "Put exactly the listed items in the circle, with no Sacred Amulet.",
  "Screenshot the items before you start.",
  "Start the ritual and screenshot the timer.",
  "Pick that timer here and send it.",
  `Post both screenshots in ${DISCORD_CHANNEL} on our Discord.`,
];

export function HowItWorks({ loggedIn }: { loggedIn: boolean }) {
  const steps = loggedIn ? STEPS : ["Log in with Discord.", ...STEPS];
  return (
    <section className="space-y-3 rounded-xl border border-gray-700 bg-gray-900/70 p-5">
      <h2 className="font-medium">How to do a test</h2>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-300">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="text-sm text-gray-400">
        You lose the items, as in any ritual. We check every test before it
        counts.
      </p>
    </section>
  );
}

/** One gun the tester could test instead. */
export interface GunChoice {
  subject: Subject;
  qty: number;
  /** Gun and extra items together, when the gun has a price. */
  total: number | null;
  /** Extra items only. */
  extraCost: number;
}

const rub = (n: number) => `${Math.round(n).toLocaleString("en-US")} ₽`;

/** Every gun there is a test for, cheapest first, so testers pick one. */
export function GunList({
  choices,
  chosen,
  onChoose,
}: {
  choices: readonly GunChoice[];
  chosen?: string;
  onChoose: (subjectId: string) => void;
}) {
  if (choices.length < 2) return null;
  return (
    <section className="space-y-3 rounded-xl border border-gray-700 bg-gray-900/70 p-5">
      <h2 className="font-medium">Or pick another gun</h2>
      <p className="text-sm text-gray-400">
        Cheapest first. These narrow down what each gun is worth.
      </p>
      <ul className="space-y-2">
        {choices.map(({ subject, qty, total, extraCost }) => {
          const version = gunVersion(subject);
          return (
            <li key={subject.id}>
              <button
                type="button"
                aria-pressed={chosen === subject.id}
                onClick={() => onChoose(subject.id)}
                className="w-full rounded-lg border border-gray-700 bg-gray-800/70 px-3 py-2 text-left text-sm hover:border-gray-500 aria-pressed:border-amber-400"
              >
                <span className="block text-gray-100">
                  {qty}× {version?.name ?? subject.name}
                </span>
                <span className="block text-xs text-gray-400">
                  {[
                    version?.tag,
                    total !== null
                      ? `about ${rub(total)} in all`
                      : extraCost > 0
                        ? `extra items about ${rub(extraCost)}`
                        : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface SetupListProps<T> {
  requests: readonly T[];
  chosen: string | null;
  onChoose: (testId: string) => void;
}

const WANTED_TEXT: Record<
  WantedKind,
  { className: string; title: string; intro: string }
> = {
  gun: {
    className: "border-amber-400/40",
    title: "Most needed right now",
    intro: `Guns that could be a cheap way to reach 350k or 400k. A gun goes in the calculator once ${WANTED_RESULTS} different people have tested it.`,
  },
  check: {
    className: "border-gray-700",
    title: "Help us check our method",
    intro: `These don’t add a gun. They check what we rely on. Each needs ${WANTED_RESULTS} different people.`,
  },
};

/** The setups we want most. Never says what timer to expect. */
export function WantedList({
  kind,
  requests,
  ...props
}: SetupListProps<WantedRequest> & { kind: WantedKind }) {
  return (
    <SetupList
      {...props}
      {...WANTED_TEXT[kind]}
      requests={requests.filter((request) => request.kind === kind)}
      detail={({ people }) => `${people.length} of ${WANTED_RESULTS} people`}
    />
  );
}

/** Setups that need someone else's result. Never says what timer to expect. */
export function RepeatList(props: SetupListProps<RepeatRequest>) {
  return (
    <SetupList
      {...props}
      className="border-gray-700"
      title="Please repeat one of these"
      intro="We need another result for these. Don’t worry if yours is different."
    />
  );
}

function SetupList<T extends Pick<RepeatRequest, "subject" | "test">>({
  requests,
  chosen,
  onChoose,
  className,
  title,
  intro,
  detail,
}: SetupListProps<T> & {
  className: string;
  title: string;
  intro: string;
  detail?: (request: T) => string;
}) {
  if (requests.length === 0) return null;
  return (
    <section
      className={`space-y-3 rounded-xl border bg-gray-900/70 p-5 ${className}`}
    >
      <h2 className="font-medium">{title}</h2>
      <p className="text-sm text-gray-400">{intro}</p>
      <ul className="space-y-2">
        {requests.map((request) => {
          const { subject, test } = request;
          const version = gunVersion(subject);
          const extra = test.fillers.reduce((n, f) => n + f.qty, 0);
          return (
            <li key={test.id}>
              <button
                type="button"
                aria-pressed={chosen === test.id}
                onClick={() => onChoose(test.id)}
                className="w-full rounded-lg border border-gray-700 bg-gray-800/70 px-3 py-2 text-left text-sm hover:border-gray-500 aria-pressed:border-amber-400"
              >
                <span className="block text-gray-100">
                  {test.entries[0].qty}× {version?.name ?? subject.name}
                </span>
                <span className="block text-xs text-gray-400">
                  {[
                    version?.tag,
                    extra > 0 &&
                      `${extra} other ${extra === 1 ? "item" : "items"}`,
                    detail?.(request),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Shown after a public test is saved, until the tester moves on. */
export function TestSent({
  reference,
  onCopy,
  onAnother,
}: {
  reference: string;
  onCopy: (text: string) => void;
  onAnother: () => void;
}) {
  return (
    <section
      role="status"
      className="space-y-4 rounded-xl border border-emerald-400/40 bg-gray-900/70 p-5"
    >
      <div className="flex items-center gap-2">
        <CheckCircle2 className="h-6 w-6 text-emerald-400" />
        <h2 className="text-lg font-medium">Saved. One step left</h2>
      </div>
      <p className="text-gray-300">
        Post your two screenshots in{" "}
        <strong className="text-gray-100">{DISCORD_CHANNEL}</strong> on our
        Discord with this reference:
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <code className="rounded-md bg-gray-950 px-3 py-2 text-lg font-semibold text-amber-300">
          {reference}
        </code>
        <Button
          type="button"
          variant="outline"
          onClick={() => onCopy(reference)}
        >
          <Copy className="mr-1 h-4 w-4" /> Copy
        </Button>
      </div>
      <p className="text-sm text-gray-400">
        Your test is waiting for us to check it. It will not show in the results
        until then.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={DISCORD_URL} target="_blank" rel="noreferrer">
            Open {DISCORD_CHANNEL}
          </a>
        </Button>
        <Button type="button" variant="ghost" onClick={onAnother}>
          Do another test
        </Button>
      </div>
    </section>
  );
}
