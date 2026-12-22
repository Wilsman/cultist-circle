/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { evidence } from "@/lib/base-value-evidence";
import type { LabTest, Subject } from "@/lib/base-value-lab";
import type { Theories } from "@/lib/base-value-rule";
import { gunVersion } from "@/lib/base-value-site";
import { itemImage } from "./item-picture";
import { DISCORD_CHANNEL, DISCORD_URL } from "./lab-data";
import { LAB_WIDTH } from "./lab-nav";
import { GoalCards, MinimumExplained, MinimumTable } from "./minimums";

const MP5 = "59411aa786f7747aeb37f9a5";

const num = (n: number) => Math.round(n).toLocaleString("en-US");

const QUESTIONS = [
  {
    question: "Do I lose the items?",
    answer: "Yes, it is a normal ritual. You still get the usual reward.",
  },
  {
    question: "Do I have to wait for it to finish?",
    answer: "No. Send us the timer as soon as the ritual starts.",
  },
  {
    question: "What if my timer looks wrong?",
    answer: "Send it anyway. Surprising timers teach us the most.",
  },
  {
    question: "Why log in with Discord?",
    answer:
      "To match your test to your screenshots. We only see your name, picture and ID, and your username shows next to tests that count.",
  },
];

interface Finding {
  id: string;
  name: string;
  itemId?: string;
  listed: number;
  lo: number;
  hi: number;
}

/** Default guns with a measured value, furthest from their listed one first. */
function findFindings(theories: Theories): Finding[] {
  const found: Finding[] = [];
  for (const row of theories.rows) {
    const version = gunVersion(row.subject);
    const listed = row.subject.apiBaseValue;
    const { range, precision } = evidence(row);
    if (version?.tone !== "default" || !listed || !range) continue;
    if (precision === "Conflict" || !Number.isFinite(range.hi)) continue;
    found.push({
      id: row.subject.id,
      name: version.name,
      itemId: row.subject.itemId,
      listed,
      lo: range.lo,
      hi: range.hi,
    });
  }
  return found.sort((a, b) => b.lo / b.listed - a.lo / a.listed);
}

/** A point on the dial, where 12 hours is one full turn from the top. */
function onDial(hour: number, radius: number) {
  const angle = (hour / 12) * 2 * Math.PI;
  // Rounded so the server and the browser print the same attributes.
  return {
    x: Number((200 + radius * Math.sin(angle)).toFixed(2)),
    y: Number((200 - radius * Math.cos(angle)).toFixed(2)),
  };
}

function Arc({
  hours,
  radius,
  className,
}: {
  hours: number;
  radius: number;
  className: string;
}) {
  const from = onDial(0, radius);
  const to = onDial(hours, radius);
  return (
    <path
      d={`M${from.x} ${from.y}A${radius} ${radius} 0 0 1 ${to.x} ${to.y}`}
      pathLength={1}
      strokeDasharray={1}
      fill="none"
      strokeWidth={14}
      className={`motion-safe:animate-lab-dial ${className}`}
    />
  );
}

/** The whole idea in one picture: a real test of one default MP5 on its own. */
function TimerDial() {
  return (
    <figure className="grid items-center gap-x-8 gap-y-6 sm:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <svg
        viewBox="0 0 400 400"
        role="img"
        aria-label="A 12-hour dial. The listed value of an MP5 should give 4 hours, but the game gave 5 hours."
        className="mx-auto w-full max-w-[22rem] 2xl:max-w-none"
      >
        <defs>
          <radialGradient id="lab-dial-face">
            <stop offset="0" stopColor="#64748b" />
            <stop offset="1" stopColor="#1e293b" />
          </radialGradient>
        </defs>
        <circle cx="200" cy="200" r="126" fill="url(#lab-dial-face)" />
        {Array.from({ length: 12 }, (_, hour) => {
          const from = onDial(hour, 178);
          const to = onDial(hour, hour % 3 ? 184 : 190);
          return (
            <line
              key={hour}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              strokeWidth={2}
              className="stroke-gray-500"
            />
          );
        })}
        <circle
          cx="200"
          cy="200"
          r="164"
          fill="none"
          strokeWidth={14}
          className="stroke-gray-800"
        />
        <circle
          cx="200"
          cy="200"
          r="144"
          fill="none"
          strokeWidth={14}
          className="stroke-gray-800"
        />
        <Arc hours={4} radius={144} className="stroke-gray-400" />
        <Arc hours={5} radius={164} className="stroke-amber-400" />
        <image
          href={itemImage(MP5)}
          x="86"
          y="124"
          width="228"
          height="152"
          className="[image-rendering:auto]"
        />
      </svg>

      <figcaption className="mx-auto w-full max-w-[22rem] space-y-4">
        <p className="text-gray-300">We put one HK MP5 in the circle.</p>
        <dl className="space-y-4">
          <div className="flex gap-3">
            <span
              aria-hidden
              className="w-1.5 shrink-0 rounded-full bg-gray-400"
            />
            <div>
              <dt className="text-sm text-gray-400">
                Expected from the listed <Rub>{num(41_548)}</Rub>
              </dt>
              <dd className="text-3xl font-semibold text-gray-100">4 hours</dd>
            </div>
          </div>
          <div className="flex gap-3">
            <span
              aria-hidden
              className="w-1.5 shrink-0 rounded-full bg-amber-400"
            />
            <div>
              <dt className="text-sm text-gray-400">What the game gave</dt>
              <dd className="text-3xl font-semibold text-gray-100">5 hours</dd>
            </div>
          </div>
        </dl>
        <p className="text-gray-300">
          You need more than <Rub>50,000</Rub> for 5 hours, so the listed value
          is wrong.
        </p>
      </figcaption>
    </figure>
  );
}

/** Keeps an amount and its rouble sign on one line. */
function Rub({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap">{children} ₽</span>;
}

/** One strip, because the three steps are one job. */
function Steps() {
  return (
    <ol className="grid divide-y divide-gray-800 overflow-hidden rounded-2xl border border-gray-800 bg-gray-900/50 md:grid-cols-3 md:divide-x md:divide-y-0">
      <Step
        number={1}
        title="Pick a test"
        text="We tell you which gun and items to put in."
      >
        <img
          src={itemImage(MP5)}
          alt=""
          className="h-28 w-auto brightness-200 [image-rendering:auto]"
          loading="lazy"
        />
      </Step>
      <Step
        number={2}
        title="Start the ritual"
        text="Screenshot the items first, then the timer."
      >
        <span className="text-4xl font-semibold tabular-nums tracking-tight text-amber-300">
          05:00:00
        </span>
      </Step>
      <Step
        number={3}
        title="Send the timer"
        text={
          <>
            Then post both screenshots in{" "}
            <a
              href={DISCORD_URL}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap text-sky-300 underline"
            >
              {DISCORD_CHANNEL}
            </a>
            . We check them before your test counts.
          </>
        }
      >
        <span className="flex gap-2">
          {["Items", "Timer"].map((label) => (
            <span
              key={label}
              className="flex h-16 w-24 flex-col items-center justify-center gap-1 rounded-md border border-gray-600 bg-gray-800 text-xs text-gray-300"
            >
              <ImageIcon className="size-5 text-gray-400" />
              {label}
            </span>
          ))}
        </span>
      </Step>
    </ol>
  );
}

function Step({
  number,
  title,
  text,
  children,
}: {
  number: number;
  title: string;
  text: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col">
      <div
        aria-hidden
        className="flex h-32 items-center justify-center bg-gray-800/40"
      >
        {children}
      </div>
      <div className="flex gap-4 p-5">
        <span className="text-3xl font-semibold leading-none text-amber-300">
          {number}
        </span>
        <div>
          <h3 className="text-lg font-medium leading-tight text-gray-100">
            {title}
          </h3>
          <p className="mt-1.5 text-pretty text-sm leading-6 text-gray-300">
            {text}
          </p>
        </div>
      </div>
    </li>
  );
}

const ROW =
  "grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 lg:grid-cols-[7rem_13rem_6rem_minmax(0,1fr)_12rem] lg:gap-x-6 2xl:grid-cols-[8rem_17rem_7rem_minmax(0,1fr)_14rem] 2xl:gap-x-8";

/** Each gun's real value as a multiple of its listed one. */
function Findings({ findings }: { findings: Finding[] }) {
  const ratios = findings.flatMap((f) => [f.lo / f.listed, f.hi / f.listed]);
  const min = Math.min(1, ...ratios);
  const max = Math.max(2, ...ratios);
  const at = (ratio: number) => ((ratio - min) / (max - min)) * 100;
  const ticks = Array.from({ length: Math.floor(max) }, (_, i) => i + 1).filter(
    (tick) => tick >= min,
  );

  return (
    <div>
      <div aria-hidden className={`${ROW} pb-2 text-sm text-gray-400`}>
        <span className="col-start-3 hidden text-right lg:block">Listed</span>
        <span className="relative col-span-2 h-5 lg:col-span-1">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute whitespace-nowrap"
              style={{
                left: `${at(tick)}%`,
                transform: tick === 1 ? undefined : "translateX(-50%)",
              }}
            >
              {tick === 1 ? (
                <>
                  <span className="sm:hidden">Listed</span>
                  <span className="hidden sm:inline">Same as listed</span>
                </>
              ) : (
                `${tick}× listed`
              )}
            </span>
          ))}
        </span>
        <span className="hidden text-right lg:block">Real value</span>
      </div>
      <ul className="divide-y divide-gray-800 border-y border-gray-800">
        {findings.map((f) => (
          <li key={f.id} className={`${ROW} py-3 lg:py-0`}>
            <span className="flex h-14 items-center justify-center lg:h-16">
              {f.itemId && (
                <img
                  src={itemImage(f.itemId)}
                  alt=""
                  loading="lazy"
                  className="max-h-full max-w-full object-contain brightness-200 [image-rendering:auto] lg:max-h-12"
                />
              )}
            </span>
            <span className="min-w-0 lg:contents">
              <span className="block font-medium text-gray-100">{f.name}</span>
              <span className="block text-sm text-gray-400 lg:text-right lg:tabular-nums">
                <span className="lg:sr-only">Listed </span>
                <Rub>{num(f.listed)}</Rub>
              </span>
              <span className="block text-sm text-gray-100 lg:order-last lg:text-right lg:tabular-nums">
                <span className="lg:sr-only">Really </span>
                {num(f.lo)} to <Rub>{num(f.hi)}</Rub>
              </span>
            </span>
            <span
              aria-hidden
              className="relative col-span-2 h-4 lg:col-span-1 lg:h-full"
            >
              {ticks.map((tick) => (
                <span
                  key={tick}
                  className={`absolute inset-y-0 w-px ${tick === 1 ? "bg-gray-400" : "bg-gray-800"}`}
                  style={{ left: `${at(tick)}%` }}
                />
              ))}
              <span
                className="absolute top-1/2 h-px bg-gray-600"
                style={{
                  left: `${at(Math.min(1, f.lo / f.listed))}%`,
                  width: `${Math.abs(at(f.lo / f.listed) - at(1))}%`,
                }}
              />
              <span
                className="absolute top-1/2 h-2.5 min-w-2 -translate-y-1/2 rounded-full bg-amber-400"
                style={{
                  left: `${at(f.lo / f.listed)}%`,
                  width: `${at(f.hi / f.listed) - at(f.lo / f.listed)}%`,
                }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The lab's front page, written for someone who has never heard of it. The
 * explanation never waits for data; the findings fill in once it loads.
 */
export function LabOverview({
  theories,
  subjects,
  tests,
}: {
  theories: Theories | null;
  subjects: Subject[];
  tests: LabTest[];
}) {
  const findings = theories && findFindings(theories);
  const count = tests.filter((test) => test.timer && !test.excluded).length;

  return (
    <div className="space-y-12 pb-16 text-base leading-7 text-gray-300 lg:space-y-16">
      <section className="border-b border-gray-800 bg-gray-900/50">
        <div
          className={`${LAB_WIDTH} grid items-center gap-x-12 gap-y-10 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-14`}
        >
          <div>
            <h2 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight text-gray-100 xl:text-5xl xl:leading-[1.1] 2xl:text-6xl 2xl:leading-[1.1]">
              Help us find out what guns are really worth
            </h2>
            <p className="mt-5 max-w-[46ch] text-lg leading-8">
              Most players want a sacrifice worth 350k or 400k. Guns can be a
              cheap way there, but the listed value of many guns is wrong. Your
              timers prove the least a gun is worth, so the calculator can use
              it safely.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/base-value-lab/test">Start a test</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/base-value-lab/results">See the results</Link>
              </Button>
            </div>
          </div>
          <TimerDial />
        </div>
      </section>

      <section className={LAB_WIDTH}>
        <h2 className="mb-5 text-2xl font-semibold text-gray-100">
          How to help
        </h2>
        <Steps />
      </section>

      <section className={LAB_WIDTH}>
        <h2 className="mb-5 text-2xl font-semibold text-gray-100">
          What we are aiming for
        </h2>
        <GoalCards />
      </section>

      <section className={LAB_WIDTH}>
        <h2 className="text-2xl font-semibold text-gray-100">
          How a gun gets into the calculator
        </h2>
        <div className="mb-6 mt-3 max-w-4xl text-base leading-7">
          <MinimumExplained />
        </div>
        {theories ? (
          <>
            <MinimumTable subjects={subjects} tests={tests} provenOnly />
            <p className="mt-4">
              <Link
                href="/base-value-lab/results"
                className="text-sky-300 underline"
              >
                See every gun
              </Link>
            </p>
          </>
        ) : (
          <div className="h-[32rem] rounded-2xl bg-gray-900/50 motion-safe:animate-pulse" />
        )}
      </section>

      {findings?.length !== 0 && (
        <section className={LAB_WIDTH}>
          <h2 className="text-2xl font-semibold text-gray-100">
            How far off the listed values are
          </h2>
          <p className="mb-6 mt-1">
            {findings
              ? `From ${count} checked tests. The gun’s real value is somewhere in the bar. `
              : "Loading the results. "}
            <Link
              href="/base-value-lab/research"
              className="whitespace-nowrap text-sky-300 underline"
            >
              Read the research
            </Link>
          </p>
          {findings ? (
            <Findings findings={findings} />
          ) : (
            <div className="h-[32rem] rounded-2xl bg-gray-900/50 motion-safe:animate-pulse" />
          )}
        </section>
      )}

      <section className={LAB_WIDTH}>
        <h2 className="mb-5 text-2xl font-semibold text-gray-100">
          Good to know
        </h2>
        <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {QUESTIONS.map(({ question, answer }) => (
            <div key={question}>
              <dt className="font-medium text-gray-100">{question}</dt>
              <dd className="mt-1 text-sm leading-6">{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
