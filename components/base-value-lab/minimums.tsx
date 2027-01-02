import type { LabTest, Subject } from "@/lib/base-value-lab";
import {
  canPublish,
  GOALS,
  gunMinimum,
  gunsNeeded,
  type GunMinimum,
} from "@/lib/base-value-minimum";
import { gunVersion } from "@/lib/base-value-site";
import { verifiedAlone } from "@/components/hot-sacrifices-panel";
import { publishedMinimum } from "@/lib/gun-minimums";
import { ItemPicture } from "./item-picture";

const rub = (n: number) => `${Math.round(n).toLocaleString("en-US")} ₽`;

/** What the two totals give, the same as in the calculator. */
export function GoalCards() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-xl border border-amber-400/40 bg-gray-900/70 p-5">
        <h3 className="text-xl font-semibold text-amber-300">
          350,001 ₽ or more
        </h3>
        <p className="mt-1">
          Always a 14h ritual with <strong>high value items</strong>.
        </p>
      </div>
      <div className="rounded-xl border border-amber-400/40 bg-gray-900/70 p-5">
        <h3 className="text-xl font-semibold text-amber-300">
          400,000 ₽ or more
        </h3>
        <p className="mt-1">
          25% chance of a 6h ritual with{" "}
          <strong>quest and hideout items</strong>. If you miss it, you still
          get the 14h one.
        </p>
      </div>
    </div>
  );
}

interface GunRow {
  subject: Subject;
  name: string;
  listed: number;
  minimum: GunMinimum;
  status: { text: string; className: string };
}

function statusOf(
  subject: Subject,
  listed: number,
  { state, value }: GunMinimum,
): GunRow["status"] {
  if (state === "disagree")
    return {
      text: "Tests disagree, so we use none of them",
      className: "text-rose-300",
    };
  if (state === "one-person")
    return { text: "Needs one more person", className: "text-amber-300" };
  if (state === "none")
    return { text: "Needs more tests", className: "text-gray-400" };
  return publishedMinimum(subject.itemId, listed) === value
    ? { text: "In the calculator", className: "text-emerald-300" }
    : {
        text: "Ready for the next calculator update",
        className: "text-emerald-300",
      };
}

const ORDER: readonly GunMinimum["state"][] = [
  "safe",
  "one-person",
  "disagree",
  "none",
];

function gunRows(subjects: readonly Subject[], tests: readonly LabTest[]) {
  return subjects
    .flatMap((subject): GunRow[] => {
      const version = gunVersion(subject);
      const listed = subject.apiBaseValue;
      if (!version || !canPublish(subject) || !listed) return [];
      const minimum = gunMinimum(
        subject.id,
        listed,
        tests,
        verifiedAlone(subject.name),
      );
      return [
        {
          subject,
          name: version.name,
          listed,
          minimum,
          status: statusOf(subject, listed, minimum),
        },
      ];
    })
    .sort(
      (a, b) =>
        ORDER.indexOf(a.minimum.state) - ORDER.indexOf(b.minimum.state) ||
        b.minimum.value - a.minimum.value ||
        b.listed - a.listed,
    );
}

// The header and every row share these columns from md up.
const COLUMNS =
  "md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)]";
const CELL_LABEL = "block text-xs text-gray-400 md:hidden";

/** Every default gun's and trader preset's safe minimum, and how many reach each goal. */
export function MinimumTable({
  subjects,
  tests,
  provenOnly = false,
}: {
  subjects: readonly Subject[];
  tests: readonly LabTest[];
  /** Leave out guns no test has raised above their listed value. */
  provenOnly?: boolean;
}) {
  const rows = gunRows(subjects, tests).filter(
    ({ minimum }) => !provenOnly || minimum.state !== "none",
  );
  return (
    <div className="divide-y divide-gray-800 rounded-xl border border-gray-800 text-sm tabular-nums">
      <div
        aria-hidden
        className={`hidden gap-4 px-4 py-2 text-xs text-gray-400 md:grid ${COLUMNS}`}
      >
        <span>Gun</span>
        <span>Listed</span>
        <span className="text-amber-300">Safe minimum</span>
        {GOALS.map(({ label }) => (
          <span key={label}>For {label}</span>
        ))}
        <span>Status</span>
      </div>
      {rows.map(({ subject, name, listed, minimum, status }) => {
        const safe = minimum.state === "safe";
        return (
          <div
            key={subject.id}
            className={`grid grid-cols-2 gap-x-4 gap-y-2 p-4 md:items-center md:py-2 ${COLUMNS}`}
          >
            <span className="col-span-full flex min-w-0 items-center gap-3 md:col-span-1">
              <ItemPicture
                itemId={subject.itemId}
                className="h-10 w-20 shrink-0"
              />
              <span className="min-w-0 font-medium text-gray-100">{name}</span>
            </span>
            <span>
              <span className={CELL_LABEL}>Listed</span>
              {rub(listed)}
            </span>
            <span className={safe ? "font-semibold text-gray-100" : ""}>
              <span className={`${CELL_LABEL} font-normal`}>Safe minimum</span>
              {safe ? rub(minimum.value) : "Not yet"}
              {minimum.state === "one-person" && (
                <span className="block text-xs text-gray-400">
                  one person got {rub(minimum.best)}
                </span>
              )}
            </span>
            {GOALS.map(({ label, total }) => {
              const count = safe ? gunsNeeded(minimum.value, total) : null;
              return (
                <span key={label}>
                  <span className={CELL_LABEL}>For {label}</span>
                  {!safe ? "–" : count ? `${count} of them` : "Add other items"}
                </span>
              );
            })}
            <span className={`col-span-full md:col-span-1 ${status.className}`}>
              {status.text}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** How a minimum is worked out, with one real sum. */
export function MinimumExplained() {
  return (
    <ul className="list-disc space-y-1 pl-5">
      <li>
        Every timer proves a total. A 12h ritual means everything in the circle
        was worth at least 200,001 ₽ together.
      </li>
      <li>
        Take off the other items, and what is left is the least the gun can be
        worth. With 58,000 ₽ of other items, the gun is worth at least 142,001
        ₽.
      </li>
      <li>
        It only counts once <strong>two different people</strong> each prove it,
        and no test says otherwise. A gun that is on our Hot Sacrifices list by
        itself only needs one test.
      </li>
      <li>
        It is not the gun’s exact value. The real one can be higher, and going
        over 350k or 400k costs you nothing.
      </li>
    </ul>
  );
}
