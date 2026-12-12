// The Results page: every gun's measured range next to each theory, with the
// tests behind it, and the timer list for a test aimed between the theories.

import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  fits,
  type PickedTest,
  type Theories,
  type TheoryRow,
} from "@/lib/base-value-rule";
import { evidence, testRange } from "@/lib/base-value-evidence";
import { fillerTotal, type Range } from "@/lib/base-value-lab";
import { gunVersion } from "@/lib/base-value-site";
import { ItemPicture } from "./item-picture";
import type { SharedTest } from "./lab-data";
import { Glyph, mult, span } from "./labels";

type Rule = "nested" | "flat";

export const ruleName = (rule: Rule, multiplier: number | null) =>
  rule === "nested"
    ? "Nested"
    : multiplier === null
      ? "Flat"
      : `Flat ${mult(multiplier)}`;

const number = (value?: number | null) =>
  value == null
    ? "–"
    : value.toLocaleString("en-US", { maximumFractionDigits: 20 });

function interval({ lo, hi }: Range) {
  if (hi < lo) return "No possible value";
  if (hi === Infinity) return `${number(lo)}+`;
  return lo === hi ? number(lo) : `${number(lo)}–${number(hi)}`;
}

function Prediction({ row, rule }: { row: TheoryRow; rule: Rule }) {
  const value = row[rule];
  if (value === null) return <span className="text-gray-600">–</span>;
  const ok = fits(row, rule);
  return (
    <span
      className={
        ok === null
          ? "text-gray-500"
          : ok
            ? "text-gray-100"
            : "text-rose-300 line-through decoration-rose-300/50"
      }
    >
      {Number.isInteger(value)
        ? number(value)
        : `≈${number(Math.round(value))}`}
      {ok === false && <span className="sr-only"> (misses)</span>}
    </span>
  );
}

interface ResultsProps {
  theories: Theories;
  tests: SharedTest[];
  describe: (test: SharedTest) => string;
}

const RULES: Rule[] = ["nested", "flat"];
// The header and every row share these columns from lg up.
const COLUMNS =
  "lg:grid-cols-[minmax(0,3.2fr)_minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]";
// Shown on smaller screens, where the column headings don't fit.
const CELL_LABEL = "block text-xs text-gray-400 lg:hidden";

const isConflict = (row: TheoryRow) => evidence(row).precision === "Conflict";
const tagOf = (row: TheoryRow) => gunVersion(row.subject)?.tag ?? "Other";
const nameOf = (row: TheoryRow) =>
  gunVersion(row.subject)?.name ?? row.subject.name;

export function TheoryResults({ theories, tests, describe }: ResultsProps) {
  const [filter, setFilter] = useState("All");
  // Versions of the same gun sit next to each other.
  const rows = useMemo(
    () =>
      [...theories.rows].sort(
        (a, b) =>
          nameOf(a).localeCompare(nameOf(b)) ||
          tagOf(a).localeCompare(tagOf(b)),
      ),
    [theories.rows],
  );
  // A custom build only has the bare gun's picture, so borrow the default's.
  const pictureId = (row: TheoryRow) =>
    (row.subject.build &&
      rows.find((r) => tagOf(r) === "Default" && nameOf(r) === nameOf(row))
        ?.subject.itemId) ||
    row.subject.itemId;
  const filters = [
    { label: "All", rows },
    ...[...new Set(rows.map(tagOf))].map((tag) => ({
      label: tag,
      rows: rows.filter((r) => tagOf(r) === tag),
    })),
    { label: "Conflicts", rows: rows.filter(isConflict) },
  ].filter((f) => f.label === "All" || f.rows.length > 0);
  const shown = filters.find((f) => f.label === filter) ?? filters[0];

  // Rows only exist once the data has loaded, so the browser can't follow a
  // link to one by itself.
  useEffect(() => {
    const row = document.getElementById(window.location.hash.slice(1));
    if (!(row instanceof HTMLDetailsElement)) return;
    row.open = true;
    row.scrollIntoView();
  }, []);

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-gray-100">
          Results by gun
        </h2>
        <p className="text-sm text-gray-400">
          Open a gun to see its tests. Values are in ₽. A struck-through
          prediction misses the measured range.
        </p>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {filters.map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={f === shown}
            onClick={() => setFilter(f.label)}
            className={`rounded-full border px-3 py-1 text-xs ${
              f === shown
                ? "border-gray-100 bg-gray-100 text-gray-900"
                : "border-gray-700 text-gray-300 hover:border-gray-500 hover:text-gray-100"
            }`}
          >
            {f.label} <span className="tabular-nums">{f.rows.length}</span>
          </button>
        ))}
      </div>
      <div className="divide-y divide-gray-800 rounded-xl border border-gray-800 text-sm tabular-nums">
        <div
          aria-hidden
          className={`hidden gap-4 px-4 py-2 text-xs text-gray-400 lg:grid ${COLUMNS}`}
        >
          <span className="pl-6">Gun</span>
          <span className="text-amber-300">Measured</span>
          <span>API</span>
          {RULES.map((rule) => (
            <span key={rule}>
              <Glyph mark={rule} /> {ruleName(rule, theories.multiplier)}
            </span>
          ))}
        </div>
        {shown.rows.map((row) => {
          const { subject, result } = row;
          const { range, width, precision, repeated, readiness } =
            evidence(row);
          const history = tests.filter((t) =>
            t.entries.some((e) => e.subjectId === subject.id),
          );
          return (
            <details
              key={subject.id}
              id={subject.id}
              className="group scroll-mt-16 open:bg-gray-900 sm:scroll-mt-28"
            >
              <summary
                className={`grid cursor-pointer list-none grid-cols-2 gap-x-4 gap-y-2 p-4 hover:bg-gray-900 sm:grid-cols-4 lg:items-center lg:py-3 [&::-webkit-details-marker]:hidden ${COLUMNS}`}
              >
                <span className="col-span-full flex items-center gap-2 lg:col-span-1">
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-open:rotate-90" />
                  <ItemPicture
                    itemId={pictureId(row)}
                    className="mr-1 h-12 w-24 shrink-0 sm:w-28"
                  />
                  <span className="min-w-0">
                    <strong className="font-medium text-gray-100">
                      {nameOf(row)}
                    </strong>{" "}
                    <span className="text-gray-400">{tagOf(row)}</span>
                    <span
                      className={`block text-xs ${precision === "Conflict" ? "text-rose-300" : "text-gray-400"}`}
                    >
                      {precision} · {result?.testCount ?? 0} counted
                    </span>
                  </span>
                </span>
                <span>
                  <span className={CELL_LABEL}>Measured</span>
                  {range ? interval(range) : "–"}
                </span>
                <span>
                  <span className={CELL_LABEL}>API</span>
                  {number(subject.apiBaseValue)}
                </span>
                {RULES.map((rule) => (
                  <span key={rule}>
                    <span className={CELL_LABEL}>
                      <Glyph mark={rule} /> {ruleName(rule, null)}
                    </span>
                    <Prediction row={row} rule={rule} />
                  </span>
                ))}
              </summary>
              <div className="mx-4 space-y-2 border-t border-gray-700 py-3 text-gray-300 md:ml-10">
                {row.flat !== null && !Number.isInteger(row.flat) && (
                  <p className="break-words">
                    Unrounded flat estimate: {number(row.flat)} ₽
                  </p>
                )}
                <p>
                  Calculator: {readiness}.{" "}
                  {range && (
                    <>
                      Spread:{" "}
                      {Number.isFinite(width)
                        ? `${number(width)} ₽`
                        : "open-ended"}
                      .
                      {repeated
                        ? " Both limits survive removing any one test."
                        : " Limits not independently established."}
                    </>
                  )}
                </p>
                {precision === "Conflict" && (
                  <p className="text-rose-300">
                    No single value satisfies all counted tests. Flagged reports
                    are still included.
                  </p>
                )}
                {history.length === 0 && <p>No reports yet.</p>}
                {history.map((test) => {
                  const bound = testRange(test);
                  const snapshot = test.prediction;
                  return (
                    <article
                      key={test.id}
                      className="space-y-1 border-t border-gray-800 py-2"
                    >
                      <p>
                        <strong className="text-amber-300">
                          {test.timer ?? "Pending"}
                        </strong>{" "}
                        {describe(test)}
                      </p>
                      <p className="text-xs text-gray-400">
                        {test.createdAt.slice(0, 10)} ·{" "}
                        {test.contributor || test.source || "Unknown source"}
                        {test.playedMode && ` · ${test.playedMode}`}
                        {test.gameVersion && ` · Patch ${test.gameVersion}`}
                        {test.hideoutSkill != null &&
                          ` · Hideout ${test.hideoutSkill}`}
                        {" · "}Fillers: {number(fillerTotal(test.fillers))} ₽
                      </p>
                      {test.excluded && (
                        <p>Excluded · {test.notes || "No reason recorded"}</p>
                      )}
                      {result?.suspects.includes(test.id) && (
                        <p className="text-rose-300">
                          Check this report: removing it resolves the conflict.
                        </p>
                      )}
                      {bound ? (
                        <p>
                          Implied per item: {interval(bound)} ₽
                          {!test.excluded &&
                            range &&
                            bound.lo > 0 &&
                            bound.lo === range.lo &&
                            " · Lower limit"}
                          {!test.excluded &&
                            range &&
                            Number.isFinite(bound.hi) &&
                            bound.hi === range.hi &&
                            " · Upper limit"}
                        </p>
                      ) : (
                        test.timer && (
                          <p>Mixed test: constrains the combined value only.</p>
                        )
                      )}
                      <p className="text-xs text-gray-400">
                        {snapshot
                          ? `Suggested test snapshot: API ${number(snapshot.api)}, Nested ${number(snapshot.nested)}, Flat ${number(snapshot.flat)}`
                          : "No saved prediction. Comparisons are retrospective."}
                      </p>
                    </article>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
      <details className="text-sm text-gray-400">
        <summary className="cursor-pointer hover:text-gray-100">
          What the labels mean
        </summary>
        <p className="mt-2 max-w-2xl">
          High precision means a spread of up to 500 ₽, narrowed up to 5,000 ₽.
          Exact means one possible whole value; verified also requires
          independent review. Nothing publishes automatically.
        </p>
      </details>
    </section>
  );
}

/** What each timer this test can show would mean. */
export function TimerMeaning({ next }: { next: PickedTest }) {
  const { plan, theory } = next;
  const backs = (r: { lo: number; hi: number }) => {
    if (!theory) return span(r);
    const n = r.lo <= theory.nested && theory.nested <= r.hi;
    const f = r.lo <= theory.flat && theory.flat <= r.hi;
    if (n && f) return "Both rules";
    if (n) return ruleName("nested", theory.multiplier);
    if (f) return ruleName("flat", theory.multiplier);
    return "Neither rule";
  };
  return (
    <ul className="divide-y divide-gray-800 text-sm">
      {plan.outcomes.map((o) => (
        <li key={o.timer} className="flex items-baseline gap-4 py-2">
          <span className="w-8 shrink-0 font-semibold text-amber-300">
            {o.timer}
          </span>
          <span className="text-gray-100">{backs(o.implies)}</span>
        </li>
      ))}
    </ul>
  );
}
