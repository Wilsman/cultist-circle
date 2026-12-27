import { describe, expect, test } from "vitest";
import {
  fromTarkovJsonGameMode,
  getActivePriceMode,
  getStoredGameMode,
  isGameModeAvailable,
  toTarkovJsonGameMode,
} from "@/lib/game-mode";

function storage(values: Record<string, string>) {
  return {
    getItem(key: string) {
      return values[key] ?? null;
    },
  };
}

describe("game mode", () => {
  test("maps UI modes to their JSON endpoints", () => {
    expect(toTarkovJsonGameMode("pvp")).toBe("regular");
    expect(toTarkovJsonGameMode("pve")).toBe("pve");
    expect(toTarkovJsonGameMode("season")).toBe("pvp-season");
    expect(fromTarkovJsonGameMode("pvp-season")).toBe("season");
  });

  test("restores valid persisted modes", () => {
    expect(getStoredGameMode(storage({ gameMode: "pvp" }))).toBe("pvp");
    expect(getStoredGameMode(storage({ gameMode: "pve" }))).toBe("pve");
  });

  // Season is on while a season runs. Update these when Season 2 ends.
  test("every mode is available during a season", () => {
    expect(isGameModeAvailable("pvp")).toBe(true);
    expect(isGameModeAvailable("pve")).toBe(true);
    expect(isGameModeAvailable("season")).toBe(true);
  });

  test("restores a saved Season choice during a season", () => {
    expect(
      getStoredGameMode(storage({ gameMode: "season", isPVE: "true" })),
    ).toBe("season");
  });

  // The flea is switched off in Season. Update this when it opens.
  test("uses trader prices in Season and the saved choice elsewhere", () => {
    expect(getActivePriceMode("season", "flea")).toBe("trader");
    expect(getActivePriceMode("pvp", "flea")).toBe("flea");
    expect(getActivePriceMode("pve", "trader")).toBe("trader");
  });

  test("migrates the legacy PVE boolean and defaults invalid values to PVP", () => {
    expect(getStoredGameMode(storage({ isPVE: "true" }))).toBe("pve");
    expect(
      getStoredGameMode(storage({ gameMode: "invalid", isPVE: "false" })),
    ).toBe("pvp");
  });
});
