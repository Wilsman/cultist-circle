import type { CSSProperties } from "react";
import { Store } from "lucide-react";
import { cn } from "@/lib/utils";

const MARK_EVERY = 1_000_000;

// Fixed spots and timings, so server and browser render the same bubbles.
const BUBBLES = [
  { left: "6%", size: 4, seconds: 2.6, delay: 0 },
  { left: "17%", size: 6, seconds: 3.4, delay: 1.1 },
  { left: "26%", size: 3, seconds: 2.2, delay: 0.5 },
  { left: "38%", size: 5, seconds: 3, delay: 1.8 },
  { left: "47%", size: 4, seconds: 2.4, delay: 0.9 },
  { left: "58%", size: 6, seconds: 3.2, delay: 0.2 },
  { left: "67%", size: 3, seconds: 2.3, delay: 1.5 },
  { left: "76%", size: 5, seconds: 2.8, delay: 0.7 },
  { left: "85%", size: 4, seconds: 2.5, delay: 2 },
  { left: "93%", size: 5, seconds: 3.1, delay: 1.3 },
];

function Jerrycan() {
  return (
    <svg viewBox="0 0 24 24" className="fuel-can h-7 w-7" aria-hidden>
      <path
        d="M11 8V5h7v3"
        fill="none"
        stroke="#a3b18a"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <rect x="5" y="3" width="4" height="6" rx="1" fill="#a3b18a" />
      <rect
        x="4.5"
        y="8"
        width="15.5"
        height="14"
        rx="2.5"
        fill="#4b5d32"
        stroke="#a3b18a"
        strokeWidth="1.2"
      />
      <path
        d="m8.5 11.5 7.5 7m0-7-7.5 7"
        stroke="#a3b18a"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** One edge of sloshing liquid; it repeats every 32px, the tank's height. */
function SloshingEdge({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 10 64"
      className={cn("absolute left-full top-0 -ml-px h-16 w-2.5", className)}
      aria-hidden
    >
      <path d="M0 0H5Q10 8 5 16T5 32T5 48T5 64H0Z" fill="currentColor" />
    </svg>
  );
}

/** A fuel tank that fills towards `goal`, with a jerrycan pouring it in. */
export function FuelTank({
  liters,
  goal,
  percent,
  label,
}: {
  liters: number;
  goal: number;
  percent: number;
  label: string;
}) {
  const isFull = percent >= 100;
  const marks = Array.from(
    { length: Math.max(0, Math.ceil(goal / MARK_EVERY) - 1) },
    (_, i) => (i + 1) * MARK_EVERY,
  );

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="relative pt-5"
      // A full tank hides the sloshing edge past its end.
      style={
        {
          "--fuel": isFull ? "calc(100% + 5px)" : `${percent}%`,
        } as CSSProperties
      }
    >
      {!isFull && (
        <div className="fuel-can-spot absolute top-0 z-10" aria-hidden>
          <Jerrycan />
          {[0, 0.3, 0.6].map((delay) => (
            <span
              key={delay}
              className="fuel-drop"
              style={{ animationDelay: `${delay}s` }}
            />
          ))}
        </div>
      )}

      <div
        className="relative h-8 overflow-hidden rounded-full border border-amber-400/40 bg-[#1c0f05] shadow-[inset_0_2px_6px_rgba(0,0,0,0.7)]"
        aria-hidden
      >
        <div className="fuel-level absolute inset-y-0 left-0">
          <SloshingEdge className="fuel-slosh-back text-amber-600/70" />
          <SloshingEdge className="fuel-slosh text-amber-400" />
          <div className="absolute inset-0 overflow-hidden bg-gradient-to-r from-orange-700 via-amber-500 to-amber-400">
            {BUBBLES.map((bubble) => (
              <span
                key={bubble.left}
                className="fuel-bubble"
                style={{
                  left: bubble.left,
                  width: bubble.size,
                  height: bubble.size,
                  animationDuration: `${bubble.seconds}s`,
                  animationDelay: `${bubble.delay}s`,
                }}
              />
            ))}
            <span className="fuel-glint" />
          </div>
        </div>

        {marks.map((mark) => (
          <span
            key={mark}
            className={cn(
              "absolute inset-y-0 flex items-end border-r pb-0.5 pr-1 text-[9px] font-semibold leading-none",
              liters >= mark
                ? "border-black/30 text-black/60"
                : "border-amber-200/15 text-amber-200/40",
            )}
            style={{ right: `${100 - (mark / goal) * 100}%` }}
          >
            {mark / MARK_EVERY}M
          </span>
        ))}

        {/* Light on the glass. */}
        <span className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
        <Store
          className={cn(
            "absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2",
            percent >= 98 ? "text-black/70" : "fuel-goal text-amber-300/60",
          )}
        />
      </div>
    </div>
  );
}
