import { cn } from "@/lib/utils";

const PRESENTS = [
  { box: "#dc2626", side: "#991b1b", ribbon: "#fcd34d", className: "xmas-present-a" },
  { box: "#2563eb", side: "#1e40af", ribbon: "#f1f5f9", className: "xmas-present-b" },
] as const;

/**
 * Two wrapped presents that stand in for the Auto Select dice at Christmas.
 * While `rolling` they tumble around each other; `onCycle` fires at the end of
 * each lap, when both are back in place and can stop without a jump.
 */
export function RollingPresents({
  rolling,
  onCycle,
}: {
  rolling: boolean;
  onCycle: () => void;
}) {
  return (
    <span
      aria-hidden
      data-rolling={rolling ? "" : undefined}
      className="xmas-presents relative mr-2.5 inline-block h-5 w-9 shrink-0"
    >
      {PRESENTS.map((present, i) => (
        <span
          key={present.className}
          className={cn(
            "absolute bottom-0 block h-[18px] w-4",
            present.className,
            i === 0 ? "left-0" : "right-0",
          )}
          onAnimationIteration={i === 0 ? onCycle : undefined}
          onAnimationEnd={i === 0 ? onCycle : undefined}
        >
          {/* !size: Button shrinks any svg inside it to 1rem. */}
          <svg viewBox="0 0 16 18" className="block !h-[18px] !w-4">
            <rect x={1.5} y={8} width={13} height={9.5} rx={1} fill={present.box} />
            <path d="M10.5 8H14.5V16.5A1 1 0 0 1 13.5 17.5H10.5Z" fill={present.side} />
            <rect x={0.5} y={5} width={15} height={3.6} rx={0.9} fill={present.box} />
            <path d="M1.5 8.6H14.5V9.5H1.5Z" fill="#000" opacity={0.25} />
            <path d="M6.7 5H9.3V17.5H6.7Z" fill={present.ribbon} />
            <path
              d="M8 5C5.6 5 2.9 4.2 3.4 2.2 3.9 0.5 6.9 1.4 8 5 9.1 1.4 12.1 0.5 12.6 2.2 13.1 4.2 10.4 5 8 5Z"
              fill="none"
              stroke={present.ribbon}
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
          </svg>
        </span>
      ))}
    </span>
  );
}
