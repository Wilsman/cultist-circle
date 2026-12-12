// The shared lab data and the tester's saved settings, used by the lab and
// its charts page.

import {
  parseState,
  type LabMode,
  type LabTest,
  type Subject,
} from "@/lib/base-value-lab";
import { AVAILABLE_GAME_MODES, type GameMode } from "@/lib/game-mode";
import type { BaseValueTestSubmission } from "@/lib/base-value-submission";

export const LAB_ENDPOINT = `${process.env.NODE_ENV === "development" ? "" : "https://cultist-circle-feedback.cultistcircle.workers.dev"}/api/base-value-lab`;
/** Invite that opens the lab's own channel. */
export const DISCORD_URL = "https://discord.gg/MQa7WFbDkf";
export const DISCORD_CHANNEL = "#basevalue-lab";
const PREFS_KEY = "base-value-lab:prefs";

export type SharedTest = LabTest & {
  source?: string;
  gameVersion?: string;
  contributor?: string;
  prediction?: BaseValueTestSubmission["prediction"];
};
export type ApiBody = { success?: boolean; error?: string; data?: unknown };

export interface Prefs {
  /** Game mode the tester plays, if they said. Optional. */
  played: GameMode | null;
  name: string;
  skill: string;
  /** Player level, to keep the flea out of suggestions until it unlocks. */
  level: string;
  /** Filler items the tester can't get, so suggestions avoid them. */
  blocked: string[];
  /** A trusted tester's private code. Their tests count straight away. */
  code: string;
  /** Random id that groups one browser's tests during review. */
  clientId: string;
}

export const EMPTY_PREFS: Prefs = {
  played: null,
  name: "",
  skill: "",
  level: "",
  blocked: [],
  code: "",
  clientId: "",
};

export function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return {
      played: AVAILABLE_GAME_MODES.find((mode) => mode === raw.played) ?? null,
      name: typeof raw.name === "string" ? raw.name : "",
      skill: typeof raw.skill === "string" ? raw.skill : "",
      level: typeof raw.level === "string" ? raw.level : "",
      blocked: Array.isArray(raw.blocked)
        ? raw.blocked.filter((id: unknown) => typeof id === "string")
        : [],
      code: typeof raw.code === "string" ? raw.code : "",
      clientId: typeof raw.clientId === "string" ? raw.clientId : "",
    };
  } catch {
    return EMPTY_PREFS;
  }
}

export function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: the choice just isn't remembered.
  }
}

/** Every subject, and the tests that only name known subjects. */
export async function fetchLab(): Promise<{
  subjects: Subject[];
  tests: SharedTest[];
  acceptsPredictions: boolean;
  acceptsPublicTests: boolean;
}> {
  const response = await fetch(LAB_ENDPOINT, { cache: "no-store" });
  const body = (await response.json()) as ApiBody;
  if (!response.ok || !body?.success) throw new Error(body?.error);
  const raw = body.data as {
    subjects: Subject[];
    tests: SharedTest[];
    acceptsPredictions?: boolean;
    acceptsPublicTests?: boolean;
  };
  const ids = new Set(raw.subjects.map((s) => s.id));
  const usable = raw.tests.filter((t) =>
    t.entries?.every((e) => ids.has(e.subjectId)),
  );
  // Validates the rows the same way the local lab's import does.
  const state = parseState({
    version: 1,
    subjects: raw.subjects,
    tests: usable,
  });
  const extra = new Map(usable.map((t) => [t.id, t]));
  return {
    acceptsPredictions: raw.acceptsPredictions === true,
    acceptsPublicTests: raw.acceptsPublicTests === true,
    subjects: state.subjects,
    tests: state.tests.map((t) => ({
      ...t,
      source: extra.get(t.id)?.source,
      contributor: extra.get(t.id)?.contributor,
      prediction: extra.get(t.id)?.prediction,
      gameVersion: extra.get(t.id)?.gameVersion,
    })),
  };
}

/**
 * The set of items under test. Base values don't change between modes, so a
 * tester's game mode only picks this when that mode has its own items.
 */
export function labMode(
  subjects: readonly Subject[],
  played: GameMode | null,
): LabMode {
  const modes = (["pvp", "pve"] as const).filter((m) =>
    subjects.some((s) => s.mode === m),
  );
  return played && played !== "season" && modes.includes(played)
    ? played
    : (modes[0] ?? "pve");
}
