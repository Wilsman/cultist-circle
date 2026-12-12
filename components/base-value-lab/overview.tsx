import Link from "next/link";
import { Button } from "@/components/ui/button";
import { evidence } from "@/lib/base-value-evidence";
import type { LabTest } from "@/lib/base-value-lab";
import type { Theories } from "@/lib/base-value-rule";
import { gunVersion } from "@/lib/base-value-site";
import { DISCORD_CHANNEL, DISCORD_URL } from "./lab-data";

const rub = (n: number) => `${Math.round(n).toLocaleString("en-US")} ₽`;

const STEPS = [
  {
    title: "Pick a test",
    text: "We tell you exactly which gun and items to put in the circle.",
  },
  {
    title: "Run it in the game",
    text: "Screenshot the items, start the ritual, then screenshot the timer.",
  },
  {
    title: "Send us the timer",
    text: `Tell us the timer here, then post both screenshots in ${DISCORD_CHANNEL} on our Discord.`,
  },
];

const QUESTIONS = [
  {
    question: "Do I lose the items?",
    answer:
      "Yes. It is a normal ritual, so the circle takes what you put in and you get its usual reward. Check the list before you buy anything.",
  },
  {
    question: "Do I have to wait for the ritual to finish?",
    answer:
      "No. We only need the timer it starts with, so you can send your result straight away.",
  },
  {
    question: "Why do you check every test?",
    answer:
      "One wrong result can throw off a gun’s value for everyone. We compare your screenshots with what you sent, and only then does it count.",
  },
  {
    question: "What if my timer looks wrong?",
    answer:
      "Send it anyway. A surprising timer is often the most useful one, and we will ask someone else to repeat it.",
  },
];

/** The default gun we know best whose listed value the tests rule out. */
function findExample(theories: Theories | null) {
  let best: {
    name: string;
    listed: number;
    lo: number;
    hi: number;
    width: number;
  } | null = null;
  for (const row of theories?.rows ?? []) {
    const version = gunVersion(row.subject);
    const listed = row.subject.apiBaseValue;
    const { range, width, precision } = evidence(row);
    if (version?.tone !== "default" || listed === undefined || !range) continue;
    if (precision === "Conflict" || !Number.isFinite(width)) continue;
    if (range.lo <= listed && listed <= range.hi) continue;
    if (!best || width < best.width)
      best = {
        name: version.name,
        listed,
        lo: range.lo,
        hi: range.hi,
        width,
      };
  }
  return best;
}

/**
 * The lab's front page, written for someone who has never heard of it. The
 * explanation never waits for data; the example appears once it loads.
 */
export function LabOverview({
  theories,
  tests,
}: {
  theories: Theories | null;
  tests: LabTest[];
}) {
  const example = findExample(theories);
  const count = tests.filter((test) => test.timer && !test.excluded).length;

  return (
    <div className="mx-auto max-w-3xl space-y-10 text-base leading-7 text-gray-300">
      <section className="space-y-4">
        <h2 className="text-balance text-3xl font-semibold tracking-tight text-gray-100">
          Help us find out what guns are really worth
        </h2>
        <p>
          The more valuable your sacrifice, the longer the Cultist Circle timer.
          But for guns, the value we can look up is often wrong, so our
          calculator can be wrong too.
        </p>
        <p>
          The timer gives the real value away. Put in a gun, read the timer, and
          we can work out what the game thinks it is worth.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button asChild size="lg">
            <Link href="/base-value-lab/test">Start a test</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/base-value-lab/results">See the results</Link>
          </Button>
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-xl font-medium text-gray-100">How to help</h3>
        <ol className="grid gap-3 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className="rounded-xl border border-gray-800 bg-gray-900/70 p-4"
            >
              <span className="text-2xl font-semibold text-amber-300">
                {i + 1}
              </span>
              <h4 className="mt-1 font-medium text-gray-100">{step.title}</h4>
              <p className="mt-1 text-sm leading-6">{step.text}</p>
            </li>
          ))}
        </ol>
        <p>
          We check your screenshots before your test counts.{" "}
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noreferrer"
            className="text-sky-300 underline"
          >
            Join our Discord
          </a>{" "}
          first if you are not in it yet.
        </p>
      </section>

      {example && (
        <section className="space-y-3 rounded-xl border border-gray-800 p-4">
          <h3 className="text-xl font-medium text-gray-100">
            What we have found so far
          </h3>
          <p>
            A default {example.name} is listed at {rub(example.listed)}. Our
            timers show the game counts it as {rub(example.lo)} to{" "}
            {rub(example.hi)}.
          </p>
          <p className="text-sm text-gray-400">
            We have {count} checked tests so far, across all guns.{" "}
            <Link
              href="/base-value-lab/research"
              className="text-sky-300 underline"
            >
              Read the research
            </Link>
          </p>
        </section>
      )}

      <section className="space-y-4">
        <h3 className="text-xl font-medium text-gray-100">Good to know</h3>
        <dl className="space-y-4">
          {QUESTIONS.map(({ question, answer }) => (
            <div key={question}>
              <dt className="font-medium text-gray-100">{question}</dt>
              <dd>{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
