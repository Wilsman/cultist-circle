#!/usr/bin/env bun
/**
 * Publishes tested gun minimums to the calculator. Reads the live lab, keeps
 * the default guns and trader presets that enough different people back or the Hot
 * Sacrifices list verifies, and writes
 * config/gun-minimums.json. Check the diff, then commit it.
 *
 * Usage: bun run lab:minimums
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { verifiedAlone } from "../../components/hot-sacrifices-panel";
import type { LabTest, Subject } from "../../lib/base-value-lab";
import { canPublish, gunMinimum } from "../../lib/base-value-minimum";
import type { PublishedMinimum } from "../../lib/gun-minimums";
import { shopName } from "../../lib/shop-names";

const FILE = fileURLToPath(
  new URL("../../config/gun-minimums.json", import.meta.url),
);
const response = await fetch(
  "https://api.cultistcircle.com/api/base-value-lab",
);
if (!response.ok) throw new Error(`The lab answered ${response.status}.`);
const { data } = (await response.json()) as {
  data: {
    subjects: Subject[];
    tests: (LabTest & { contributor?: string })[];
  };
};

const before = JSON.parse(readFileSync(FILE, "utf8")) as Record<
  string,
  PublishedMinimum
>;
const after: Record<string, PublishedMinimum> = {};
const guns = data.subjects
  .filter(canPublish)
  .sort((a, b) => a.name.localeCompare(b.name));
for (const { id, itemId, name: listedName, apiBaseValue: listed } of guns) {
  if (!itemId || !listed) continue;
  const name = shopName(itemId, listedName);
  const { state, value } = gunMinimum(
    id,
    listed,
    data.tests,
    verifiedAlone(name),
  );
  const was = before[itemId]?.minimum;
  if (state === "safe") after[itemId] = { name, listed, minimum: value };
  if (was !== after[itemId]?.minimum)
    console.log(
      `${name}: ${was ?? "none"} -> ${after[itemId]?.minimum ?? "none"}`,
    );
}
writeFileSync(FILE, `${JSON.stringify(after, null, 2)}\n`);
console.log(`${Object.keys(after).length} guns published to ${FILE}`);
