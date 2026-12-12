export const GAME_MODES = ["pvp", "pve", "season"] as const;

export type GameMode = (typeof GAME_MODES)[number];

// Hidden between seasons (Season 1 ended 7 Dec 2026). Set back to true once
// Season 2 starts. Saved rituals, votes and share codes keep their Season mode.
const SEASON_ACTIVE: boolean = false;

/**
 * The modes to offer in a picker. `current` is always included, so a mode set
 * some other way (an old share link) still shows as selected.
 */
export function pickableGameModes(current?: GameMode): GameMode[] {
  return GAME_MODES.filter(
    (mode) => SEASON_ACTIVE || mode !== "season" || mode === current,
  );
}

export type TarkovJsonGameMode = "regular" | "pve" | "pvp-season";
export type TarkovGraphqlGameMode = Exclude<TarkovJsonGameMode, "pvp-season">;

export const GAME_MODE_STORAGE_KEY = "gameMode";
export const LEGACY_PVE_STORAGE_KEY = "isPVE";

export const GAME_MODE_LABELS: Record<GameMode, string> = {
  pvp: "PVP",
  pve: "PVE",
  season: "Season",
};

const JSON_GAME_MODES: Record<GameMode, TarkovJsonGameMode> = {
  pvp: "regular",
  pve: "pve",
  season: "pvp-season",
};

export function isGameMode(value: string | null): value is GameMode {
  return GAME_MODES.includes(value as GameMode);
}

export function getStoredGameMode(storage: Pick<Storage, "getItem">): GameMode {
  const storedMode = storage.getItem(GAME_MODE_STORAGE_KEY);
  if (isGameMode(storedMode))
    return pickableGameModes().includes(storedMode) ? storedMode : "pvp";

  return storage.getItem(LEGACY_PVE_STORAGE_KEY) === "true" ? "pve" : "pvp";
}

export function toTarkovJsonGameMode(mode: GameMode): TarkovJsonGameMode {
  return JSON_GAME_MODES[mode];
}

export function fromTarkovJsonGameMode(mode: TarkovJsonGameMode): GameMode {
  if (mode === "pve") return "pve";
  if (mode === "pvp-season") return "season";
  return "pvp";
}
