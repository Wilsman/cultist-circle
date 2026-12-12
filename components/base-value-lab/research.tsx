import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { defaultRows, evidence, score } from "@/lib/base-value-evidence";
import type { LabTest } from "@/lib/base-value-lab";
import type { Theories } from "@/lib/base-value-rule";
import { gunVersion, sharedMultiplier } from "@/lib/base-value-site";
import { Glyph } from "./labels";
import { ruleName } from "./theories";

interface ResearchProps {
  theories: Theories;
  tests: LabTest[];
}

const RULES = ["nested", "flat", "api"] as const;
type Rule = (typeof RULES)[number];

/** Keeps a jumped-to heading clear of the sticky bars. */
const ANCHOR = "scroll-mt-16 sm:scroll-mt-32";

const title = (rule: Rule, multiplier: number | null) =>
  rule === "api" ? "Raw API value" : ruleName(rule, multiplier);

function scores(theories: Theories) {
  const defaults = defaultRows(theories.rows);
  return {
    nested: score(defaults, "nested"),
    flat: score(defaults, "flat"),
    api: score(defaults, "api"),
  };
}

const fraction = ({ fit, of }: { fit: number; of: number }) =>
  of ? `${fit} / ${of}` : "No score";

const PAGES = [
  {
    href: "/base-value-lab/results",
    title: "Results",
    text: "Every gun, its measured range and the tests behind it.",
  },
  {
    href: "/base-value-lab/charts",
    title: "Charts",
    text: "The theories drawn against the measurements.",
  },
  {
    href: "/base-value-lab/research",
    title: "Research",
    text: "What each theory says, the log and open questions.",
  },
];

/** The lab's front page: where things stand and where to go next. */
export function LabOverview({ theories, tests }: ResearchProps) {
  const { rows, multiplier } = theories;
  const result = scores(theories);
  const conflicts = rows.filter(
    (row) => evidence(row).precision === "Conflict",
  );
  const stats = [
    ["Tests logged", tests.filter((test) => test.timer).length],
    ["Default presets measured", defaultRows(rows).length],
    ["Conflicts", conflicts.length],
    [
      "Values verified",
      rows.filter((row) => evidence(row).precision === "Verified").length,
    ],
  ];

  return (
    <div className="space-y-8 text-sm leading-6 text-gray-300">
      <section className="max-w-2xl space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight text-gray-100">
          Which base values can we trust?
        </h2>
        <p>
          We use Escape from Tarkov ritual timers to narrow down each weapon’s
          base value. The goal is an exact, independently checked number for the
          calculator. A prediction inside a wide range is only a clue.
        </p>
        <Button asChild>
          <Link href="/base-value-lab/test">Run a test</Link>
        </Button>
      </section>

      {/* On phones the tabs above already show every page at once. */}
      <nav
        aria-label="Lab pages"
        className="hidden gap-3 sm:grid sm:grid-cols-3"
      >
        {PAGES.map((page) => (
          <Link
            key={page.href}
            href={page.href}
            className="group rounded-xl border border-gray-800 bg-gray-900/70 p-4 hover:border-gray-600"
          >
            <span className="flex items-center justify-between font-medium text-gray-100">
              {page.title}
              <ArrowRight className="h-4 w-4 text-gray-500 group-hover:text-gray-100" />
            </span>
            <span className="mt-1 block text-xs leading-5 text-gray-400">
              {page.text}
            </span>
          </Link>
        ))}
      </nav>

      <dl className="grid grid-cols-2 gap-4 border-y border-gray-800 py-4 sm:grid-cols-4">
        {stats.map(([label, count]) => (
          <div key={label} className="flex flex-col justify-between">
            <dt className="text-xs text-gray-400">{label}</dt>
            <dd className="mt-1 text-2xl font-medium tabular-nums text-gray-100">
              {count}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="space-y-3">
          <h3 className="font-medium text-gray-100">
            Default presets each theory gets right
          </h3>
          <ul className="divide-y divide-gray-800 rounded-xl border border-gray-800 bg-gray-900/70 px-4">
            {RULES.map((rule) => (
              <li key={rule} className="flex justify-between gap-4 py-3">
                <span className="text-gray-100">
                  <Glyph mark={rule} /> {title(rule, multiplier)}
                </span>
                <span className="tabular-nums text-gray-100">
                  {fraction(result[rule])}
                </span>
              </li>
            ))}
          </ul>
          <Link
            className="inline-block text-sky-300 underline"
            href="/base-value-lab/research#theories"
          >
            What the theories mean
          </Link>
        </section>
        <section className="space-y-3">
          <h3 className="font-medium text-gray-100">What needs checking</h3>
          <ul className="list-disc space-y-2 pl-4">
            {conflicts.map(({ subject }) => {
              const version = gunVersion(subject);
              return (
                <li key={subject.id}>
                  <Link
                    className="text-rose-300 underline"
                    href={`/base-value-lab/results#${subject.id}`}
                  >
                    Resolve conflicting timers:{" "}
                    {version
                      ? `${version.name} (${version.tag})`
                      : subject.name}
                  </Link>
                </li>
              );
            })}
            <li>
              Narrow the widest ranges and independently repeat both limits.
            </li>
            <li>Check predictions on previously untested presets.</li>
            <li>
              Compare identical tests across game modes and Hideout Management
              levels.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}

const SECTIONS = [
  ["theories", "Theories"],
  ["questions", "Open questions"],
  ["log", "Research log"],
];

/** The theories in full, what is still open and the dated findings. */
export function LabResearch({ theories, tests }: ResearchProps) {
  const { rows, multiplier } = theories;
  const result = scores(theories);
  const universal = sharedMultiplier(defaultRows(rows).map((row) => row.parts));
  const completed = tests.filter((test) => test.timer);
  const excluded = completed.filter((test) => test.excluded).length;

  return (
    <div className="space-y-6 text-sm leading-6 text-gray-300">
      <div className="space-y-3">
        <h2 className="text-2xl font-semibold tracking-tight text-gray-100">
          Theories and evidence
        </h2>
        <nav aria-label="On this page" className="flex flex-wrap gap-2 text-xs">
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-full border border-gray-700 px-3 py-1 text-gray-300 hover:border-gray-500 hover:text-gray-100"
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <section id="theories" className={`min-w-0 space-y-4 ${ANCHOR}`}>
          <div>
            <h3 className="text-lg font-medium text-gray-100">
              Default presets inside the measured range
            </h3>
            <p className="text-xs leading-5 text-gray-400">
              One vote per preset with a prediction and a consistent range.
              Excludes stripped items, custom builds and {excluded} excluded
              tests. Scores use today’s models, not historical forecasts.
            </p>
          </div>
          <div className="divide-y divide-gray-800 rounded-xl border border-gray-800 bg-gray-900/70 px-4">
            {RULES.map((rule) => {
              const { fit, of } = result[rule];
              return (
                <article key={rule} className="space-y-1 py-4">
                  <h4 className="flex justify-between gap-4 font-medium text-gray-100">
                    <span>
                      <Glyph mark={rule} /> {title(rule, multiplier)}
                    </span>
                    <span className="tabular-nums">
                      {fraction(result[rule])}
                    </span>
                  </h4>
                  <p>
                    {rule === "nested" ? (
                      <>
                        {of === 0
                          ? "No comparable predictions yet."
                          : fit === of
                            ? "Consistent with every scored default preset."
                            : "Some default presets contradict this theory."}{" "}
                        The game may count an item once for itself and again for
                        every parent in its inventory hierarchy. There is no
                        adjustable multiplier. Custom builds are a separate
                        check.
                      </>
                    ) : rule === "flat" ? (
                      <>
                        The frame keeps its API value and all attached items
                        share one multiplier, fitted to as many measurements as
                        possible.{" "}
                        {universal === "conflict"
                          ? "Ruled out for these defaults: the required multiplier ranges do not overlap. Changing the number cannot fix that."
                          : "Compare the required multiplier ranges on Charts."}
                      </>
                    ) : (
                      <>
                        The simplest baseline is to use the reported preset
                        price as-is.{" "}
                        {fit < of
                          ? "At least one timer range rules this out as a universal rule."
                          : "More independent measurements can test this baseline."}
                      </>
                    )}
                  </p>
                </article>
              );
            })}
          </div>
          <p>
            {completed.length - excluded} tests included.{" "}
            <Link
              className="text-sky-300 underline"
              href="/base-value-lab/charts"
            >
              Compare charts
            </Link>
          </p>
        </section>
        <section
          id="questions"
          className={`space-y-3 rounded-xl border border-gray-800 p-4 ${ANCHOR}`}
        >
          <h3 className="font-medium text-gray-100">Open questions</h3>
          <p>
            Inconclusive: do skill, game mode or durability change the result?
            Current ranges pool reported modes and assume no sacrifice bonus.
          </p>
          <p>
            Assumptions to check: integer rounding, exact timer boundaries and
            whether values change between patches. Older tests may lack a game
            version.
          </p>
          <p>Untested here: does the same rule apply to armour?</p>
          <Link
            className="text-sky-300 underline"
            href="/base-value-lab/results"
          >
            Inspect the experiments
          </Link>
        </section>
      </div>
      <ResearchLog />
    </div>
  );
}

function ResearchLog() {
  return (
    <section id="log" className={`space-y-4 ${ANCHOR}`}>
      <h3 className="text-lg font-medium text-gray-100">Research log</h3>
      <article className="space-y-2 border-l-2 border-amber-400 pl-4">
        <h4 className="font-medium text-gray-100">
          11 December 2026 · Review of 50 live reports
        </h4>
        <p>
          Of 48 counted reports, 39 covered seven default presets. Nested
          matched all seven ranges, Flat matched two and raw API values matched
          none. The tightest checks were Glock 17 (22,111–22,300 ₽) and PL-15
          (27,670–28,040 ₽). Neither range establishes an exact price.
        </p>
        <p>
          The custom TOZ reports implied a minimum of 170,086 ₽ and a maximum of
          169,642 ₽. The limits cross by 444 ₽. We kept both reports and left
          this build out of the comparison pending an independent repeat.
        </p>
      </article>
      <article className="space-y-2 border-l-2 border-sky-400 pl-4">
        <h4 className="font-medium text-gray-100">
          Before the lab · Our weapon testing sheet
        </h4>
        <p>
          We started by logging 53 rituals across 33 weapons and builds. In 36
          of them the timer did not match the API value, which is why this lab
          exists.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Small parts matter.</strong> A default P226R returned 4h.
            Without its 500&nbsp;₽ front sight, it returned 3h. The first test
            was in PvP and the second in PvE.
          </li>
          <li>
            <strong>So does the part you remove.</strong> Four default MP5s
            returned 14h. They stayed at 14h without cocking handles, but
            dropped to 12h without magazines.
          </li>
          <li>
            <strong>Our tightest range was the PB pistol.</strong> Adding
            15,050&nbsp;₽ of loose items returned 4h and 15,300&nbsp;₽ returned
            5h. That puts the pistol between 34,701 and 34,950&nbsp;₽. Nested
            predicts 34,838&nbsp;₽.
          </li>
          <li>
            <strong>Our first idea did not hold up.</strong> We tried a bonus
            based on part rarity, but the PB needed 1.3× and the MP5 needed 1.5×
            for each rare part.
          </li>
        </ul>
        <p>
          Checked again with current item prices, Nested matches 53 of the 56
          sheet results we could score, including follow-up tests from its other
          tabs. The misses are a bare TOZ-106, five bare Vityaz and one SR-1MP
          Gyurza. These tests are undated and many ranges are wide, so they are
          not counted in the live scores.
        </p>
      </article>
      <p>
        Ziran_Zzz reported these experiments on Discord in this order. Dates and
        game versions are unknown. These are supporting reports, not lab
        submissions, and do not change the solver’s bounds.
      </p>
      {reports.map(([title, text]) => (
        <article key={title} className="border-l-2 border-gray-700 pl-4">
          <h4 className="font-medium text-gray-100">{title}</h4>
          <p>{text}</p>
        </article>
      ))}
    </section>
  );
}

const reports = [
  [
    "Bare items: consistent with normal value",
    "A combined API value of 49,490 ₽ returned 4h. With a 50,000 ₽ ceiling, a shared bonus could be at most about 1.03%. This does not establish either individual value.",
  ],
  [
    "Loose accessories: supports the filler assumption",
    "49,945 ₽ returned 4h, leaving only 55 ₽ of headroom. That supports using these loose items as known values, but does not validate every filler.",
  ],
  [
    "Functionality required? Contradicted by one report",
    "A non-functional preset reportedly returned 8h rather than 5h. The proposed total was 99,435 ₽. We still need the final item list and an independent repeat before scoring this result.",
  ],
];
