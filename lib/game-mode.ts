export const GAME_MODES = ["pvp", "pve", "season"] as const;

export type GameMode = (typeof GAME_MODES)[number];

// On for Season 2 (December 2026). Set to false between seasons to grey Season
// out. Saved rituals, votes and share codes keep their Season mode.
const SEASON_ACTIVE: boolean = true;

/** Whether a mode can be picked right now. Pickers grey out the others. */
export function isGameModeAvailable(mode: GameMode): boolean {
  return SEASON_ACTIVE || mode !== "season";
}

// The flea market is switched off in Season for now (December 2026). Set to
// true once it opens; everyone's saved price mode then applies again.
const SEASON_FLEA_OPEN: boolean = false;

/** Whether the mode has a flea market right now. Without one, use traders. */
export function isFleaOpen(mode: GameMode): boolean {
  return SEASON_FLEA_OPEN || mode !== "season";
}

/** The price mode to use: the saved choice, or traders while the flea is shut. */
export function getActivePriceMode(
  mode: GameMode,
  saved: "flea" | "trader",
): "flea" | "trader" {
  return isFleaOpen(mode) ? saved : "trader";
}

export const AVAILABLE_GAME_MODES = GAME_MODES.filter(isGameModeAvailable);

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
    return isGameModeAvailable(storedMode) ? storedMode : "pvp";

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
