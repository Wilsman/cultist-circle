import { Copy } from "lucide-react";
import type { BuildPart, BuildSteps } from "@/lib/base-value-build";
import { ItemPicture } from "./item-picture";

interface NumberedPart extends Omit<BuildPart, "children"> {
  step: number;
  children: NumberedPart[];
}

/** Numbers parts so each comes after the one it goes on. */
function number(parts: readonly BuildPart[], from = 1): NumberedPart[] {
  let step = from;
  const count = (part: BuildPart): number =>
    part.children.reduce((n, child) => n + count(child), 1);
  return parts.map((part) => {
    const own = step;
    step += count(part);
    return { ...part, step: own, children: number(part.children, own + 1) };
  });
}

/**
 * A custom build laid out like the game's modding screen: the gun to start
 * from, then each part to add, joined to what it goes on.
 */
export function BuildDiagram({
  gun,
  pictureId,
  steps,
  onCopy,
}: {
  /** Short gun name. */
  gun: string;
  pictureId?: string;
  steps: BuildSteps;
  onCopy: (name: string) => void;
}) {
  const { factory, add } = steps;
  return (
    <div className="mt-3 rounded-md border border-gray-700/70 bg-black/40 p-3">
      <p className="text-sm font-semibold">
        {factory
          ? `Start with the default ${gun}`
          : `Start with the ${gun}, all parts taken off`}
      </p>
      {factory && (
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
          <ItemPicture itemId={pictureId} className="h-20 w-44" />
          <div>
            <p className="text-xs text-gray-400">Already on it, leave these:</p>
            <ul className="mt-1 list-disc pl-4 text-xs text-gray-300">
              {factory.map((part, i) => (
                <li key={`${part.itemId}-${i}`}>{part.name}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <p className="mt-4 text-sm font-semibold">
        Then attach {steps.addCount === 1 ? "this part" : "these in order"}
      </p>
      <Branch parts={number(add)} host={gun} onCopy={onCopy} />
    </div>
  );
}

function Branch({
  parts,
  host,
  onCopy,
}: {
  parts: readonly NumberedPart[];
  host: string;
  onCopy: (name: string) => void;
}) {
  return (
    <ul className="space-y-3 pt-3 sm:min-w-0">
      {parts.map((part) => (
        <li
          key={part.step}
          className="flex flex-col sm:flex-row sm:items-start"
        >
          <PartTile part={part} host={host} onCopy={onCopy} />
          {part.children.length > 0 && (
            <>
              {/* The line to whatever hangs from this part. */}
              <span
                aria-hidden
                className="ml-12 h-3 w-px shrink-0 bg-emerald-400/70 sm:ml-0 sm:mt-[3.75rem] sm:h-px sm:w-4"
              />
              <div className="-mt-3 min-w-0 flex-1">
                <Branch
                  parts={part.children}
                  host={part.name}
                  onCopy={onCopy}
                />
              </div>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function PartTile({
  part,
  host,
  onCopy,
}: {
  part: NumberedPart;
  host: string;
  onCopy: (name: string) => void;
}) {
  return (
    <div className="flex gap-3 sm:w-36 sm:shrink-0 sm:flex-col sm:gap-1.5">
      <div className="relative h-24 w-24 shrink-0 border border-emerald-400/70 bg-gray-950 sm:w-full">
        <span className="absolute left-1 top-0.5 text-[11px] uppercase text-gray-300">
          {part.slot}
        </span>
        <span className="absolute bottom-0 left-0 bg-emerald-400 px-1.5 text-xs font-bold text-gray-950">
          {part.step}
        </span>
        <ItemPicture itemId={part.itemId} className="h-full w-full p-4" />
      </div>
      <div className="min-w-0">
        <p className="text-sm leading-snug text-gray-100">
          {part.name}{" "}
          <button
            type="button"
            aria-label={`Copy name of ${part.name}`}
            title="Copy the name to paste into the in-game search"
            className="inline-block align-middle text-gray-400 hover:text-gray-100"
            onClick={() => onCopy(part.name)}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        </p>
        <p className="mt-0.5 text-xs text-gray-400">Goes on the {host}</p>
      </div>
    </div>
  );
}
