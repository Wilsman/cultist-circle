// Builds the icon index from the Tarkov.dev catalog. Shared by the build-time
// script (scripts/build-stash-scan-index.ts) and the self-hosted runtime store.

import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { FEATURE_VERSION } from "./features";
import type { RgbImage } from "./grid";
import type { IndexMetadata } from "./index-file";
import { addCatalogIcon, createIconIndex, type IconIndex } from "./matcher";

// `||`, not `??`: hosts often define these variables with an empty value.
const JSON_API_URL = (
  process.env.TARKOV_JSON_URL ||
  process.env.NEXT_PUBLIC_TARKOV_JSON_URL ||
  "https://json.tarkov.dev"
).replace(/\/+$/, "");

/** Grid images are re-downloaded after this long. */
const IMAGE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** An index with items missing upstream is rebuilt after this long, to pick them up. */
const MISSING_RETRY_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_CONCURRENCY = 8;
const REQUEST_TIMEOUT_MS = 20000;

export interface CatalogEntry {
  id: string;
  shortName: string;
  width: number;
  height: number;
  gridImageLink: string;
}

interface JsonEnvelope<T> {
  data: T;
}

interface JsonItem {
  id: string;
  shortName: string;
  width?: number;
  height?: number;
  gridImageLink?: string;
}

export type Logger = (message: string) => void;

const yieldToEventLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function fetchWithTimeout(url: string): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new HttpStatusError(response.status, `${response.status} ${response.statusText} (${url})`);
  }
  return response;
}

/** The catalog links a grid image that Tarkov.dev doesn't serve (yet). */
const MISSING_UPSTREAM = Symbol("missing upstream");

/**
 * Whether a saved index can stand in for a new build of this catalog: same
 * catalog, nothing failed, and any items missing upstream retried daily.
 */
export function canReuseIndex(
  metadata: IndexMetadata | undefined,
  hash: string,
  now = Date.now(),
): boolean {
  if (metadata?.catalogHash !== hash || metadata.complete !== true) return false;
  if (!metadata.missing) return true;
  return now - Date.parse(metadata.builtAt) < MISSING_RETRY_MS;
}

export async function fetchCatalog(): Promise<CatalogEntry[]> {
  const [itemsResponse, englishResponse] = await Promise.all([
    fetchWithTimeout(`${JSON_API_URL}/regular/items`),
    fetchWithTimeout(`${JSON_API_URL}/regular/items_en`),
  ]);
  const items = (await itemsResponse.json()) as JsonEnvelope<{
    items: Record<string, JsonItem>;
  }>;
  const english = (await englishResponse.json()) as JsonEnvelope<Record<string, string>>;

  const entries: CatalogEntry[] = [];
  for (const item of Object.values(items.data.items)) {
    if (!item.gridImageLink || !item.width || !item.height) continue;
    entries.push({
      id: item.id,
      shortName: english.data[item.shortName] ?? item.shortName,
      width: item.width,
      height: item.height,
      gridImageLink: item.gridImageLink,
    });
  }
  entries.sort((a, b) => a.id.localeCompare(b.id));
  return entries;
}

export function catalogHash(entries: CatalogEntry[]): string {
  const hash = createHash("sha256");
  hash.update(`v${FEATURE_VERSION}\n`);
  for (const e of entries) {
    hash.update(`${e.id}\t${e.shortName}\t${e.width}\t${e.height}\t${e.gridImageLink}\n`);
  }
  return hash.digest("hex").slice(0, 16);
}

async function cachedGridImage(
  entry: CatalogEntry,
  imageDir: string,
  log: Logger,
): Promise<Buffer | typeof MISSING_UPSTREAM | null> {
  const file = path.join(/* turbopackIgnore: true */ imageDir, `${entry.id}.webp`);
  try {
    const info = await stat(file);
    if (Date.now() - info.mtimeMs < IMAGE_MAX_AGE_MS) return await readFile(file);
  } catch {
    // Not cached yet.
  }

  try {
    const response = await fetchWithTimeout(entry.gridImageLink);
    const bytes = Buffer.from(await response.arrayBuffer());
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, bytes);
    await rename(temporary, file);
    return bytes;
  } catch (error) {
    // Fall back to a stale copy rather than dropping the item.
    try {
      return await readFile(file);
    } catch {
      if (error instanceof HttpStatusError && error.status === 404) return MISSING_UPSTREAM;
      log(`could not fetch grid image for ${entry.id}: ${String(error)}`);
      return null;
    }
  }
}

/** Decodes an image to packed RGB. */
export async function decodeRgb(bytes: Buffer, maxPixels?: number): Promise<RgbImage> {
  const { data, info } = await sharp(bytes, maxPixels ? { limitInputPixels: maxPixels } : {})
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // Keep sharp's Buffer itself: under Bun, a separate Uint8Array view over it
  // was seen to read garbage once many decodes had run.
  return { data, width: info.width, height: info.height };
}

/**
 * Builds an index for `catalog`, keeping grid images under `imageDir`.
 * Downloads and decodes run concurrently; feature extraction is synchronous,
 * so the event loop is handed back after every item.
 */
export async function buildIndex(
  catalog: CatalogEntry[],
  imageDir: string,
  log: Logger,
): Promise<{ index: IconIndex; metadata: IndexMetadata }> {
  await mkdir(imageDir, { recursive: true });
  const index = createIconIndex();
  let items = 0;
  let failed = 0;
  let missing = 0;
  let next = 0;
  await Promise.all(
    Array.from({ length: DOWNLOAD_CONCURRENCY }, async () => {
      while (next < catalog.length) {
        const entry = catalog[next++];
        const bytes = await cachedGridImage(entry, imageDir, log);
        if (bytes === MISSING_UPSTREAM) {
          missing++;
          continue;
        }
        if (!bytes) {
          failed++;
          continue;
        }
        try {
          if (addCatalogIcon(index, { ...entry, grid: await decodeRgb(bytes) })) {
            items++;
          } else {
            log(`grid image has the wrong size for ${entry.id}`);
          }
        } catch (error) {
          failed++;
          log(`could not index ${entry.id}: ${String(error)}`);
        }
        await yieldToEventLoop();
      }
    }),
  );
  if (missing > 0) log(`${missing} items have no grid image on Tarkov.dev yet; left out`);
  return {
    index,
    metadata: {
      featureVersion: FEATURE_VERSION,
      catalogHash: catalogHash(catalog),
      builtAt: new Date().toISOString(),
      items,
      complete: failed === 0,
      missing,
    },
  };
}
