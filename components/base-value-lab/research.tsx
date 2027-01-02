import Link from "next/link";
import { defaultRows, score } from "@/lib/base-value-evidence";
import type { LabTest } from "@/lib/base-value-lab";
import type { Theories } from "@/lib/base-value-rule";
import { sharedMultiplier } from "@/lib/base-value-site";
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
        <p className="max-w-3xl">
          These are our guesses at how the game values a gun with parts on. We
          use them to choose which test to ask for next. The calculator never
          uses them. It only uses{" "}
          <Link
            className="text-sky-300 underline"
            href="/base-value-lab/results"
          >
            minimums that two different people proved
          </Link>
          .
        </p>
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
            Where exactly is the 350k line? Every minimum relies on it, and on
            the listed values of normal items. Two gun-free tests on the Test
            page check both.
          </p>
          <p>
            Do parts five levels down count exactly 5×? One test says at least
            4.84×, but nothing sets an upper limit yet. The TOZ-106 with an ACOG
            on the Test page can.
          </p>
          <p>
            Do skill, game mode or durability change the result? We count PvP
            and PvE tests together. Tests that used a Sacred Amulet are saved
            but not counted.
          </p>
          <p>
            Do values change between patches? If a gun’s listed value changes,
            the calculator stops using its old minimum until it is tested again.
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
    <section id="log" className={`max-w-5xl space-y-4 ${ANCHOR}`}>
      <h3 className="text-lg font-medium text-gray-100">Research log</h3>
      <article className="space-y-2 border-l-2 border-emerald-400 pl-4">
        <h4 className="font-medium text-gray-100">
          2 January 2027 · First look at the fifth level
        </h4>
        <p>
          One MP5 SD with the Aimpoint PRO sight, from Mechanic, returned 14h,
          so it is worth at least 350,001 ₽. Nested predicts 351,000 ₽. Its sight sits five levels down.
          If that level only counted 4×, the gun would be worth 324,220 ₽ and
          return 12h. Letting every level vary, the timers need at least 4.84×
          for the fifth.
        </p>
        <p>
          One AK-74 Krechet from Prapor returned 12h, which puts it at
          200,001–350,000 ₽. Nested predicts 260,310 ₽. Its listed value would
          have given 8h.
        </p>
        <p>
          That makes 62 of 62 counted tests of guns with parts on that fit
          Nested. Both new results also fit Flat, which other guns already rule
          out. The MP5 SD is now on the Hot Sacrifices list. The Krechet needs a
          second person before the calculator uses it.
        </p>
      </article>
      <article className="space-y-2 border-l-2 border-emerald-400 pl-4">
        <h4 className="font-medium text-gray-100">
          2 January 2027 · Nested fits everything so far
        </h4>
        <p>
          All 59 counted tests of guns with parts on fit Nested. Listed values
          fit 20 of them. We also let each level count for any amount and asked
          what the timers allow. Parts on the gun came out at 1.97–2.02×, parts
          on those at 2.94–3.06× and the next level at 3.88–4.12×.
        </p>
        <p>
          The answer is just as tight without our own tests, and Hideout levels
          12 and 51 agree. Nothing has measured parts five levels down yet, so
          we added a TOZ-106 build that does.
        </p>
      </article>
      <article className="space-y-2 border-l-2 border-emerald-400 pl-4">
        <h4 className="font-medium text-gray-100">
          22 December 2026 · From theories to safe minimums
        </h4>
        <p>
          Two new tests of the TOZ-106 with a PK-120 sight returned 8h and 12h.
          That puts the build between 108,166 and 113,288 ₽, and Nested predicts
          110,810 ₽. An older 12h report needed at least 170,086 ₽, which the
          new 8h rules out, so we took it out of the results.
        </p>
        <p>
          That is good news for Nested, but one person ran both tests. So the
          calculator does not rely on it. It uses the least a gun can be worth,
          and only once two different people have proved it.
        </p>
      </article>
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
