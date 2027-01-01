// Web worker that scans screenshots in the browser, with the same pipeline the
// API route runs. See browser-scan.ts for the page's side.

import type { RgbImage } from "./grid";
import { decodeIndex } from "./index-file";
import type { IconIndex } from "./matcher";
import { targetSize } from "./prepare-screenshot";
import { scanImage, scanRects } from "./scan";
import type { ScanImageResult, ScanRect } from "./types";

export type WorkerRequest =
  | { type: "init"; index: ArrayBuffer }
  | { type: "scan"; id: number; file: Blob; rects?: ScanRect[] };

export type WorkerResponse =
  | { type: "ready" }
  | { type: "unavailable" }
  | { type: "result"; id: number; result: ScanImageResult }
  | { type: "unreadable"; id: number };

const post = (message: WorkerResponse) => self.postMessage(message);

let index: IconIndex | null = null;

/**
 * Privacy settings in some browsers return noise instead of canvas pixels.
 * Slight noise is harmless; anything more would scan as garbage.
 */
function canReadCanvas(): boolean {
  const context = new OffscreenCanvas(8, 8).getContext("2d");
  if (!context) return false;
  context.fillStyle = "rgb(20, 120, 220)";
  context.fillRect(0, 0, 8, 8);
  const { data } = context.getImageData(0, 0, 8, 8);
  return data.every((value, i) => Math.abs(value - [20, 120, 220, 255][i % 4]) <= 8);
}

/** Decodes a screenshot at the size the API would receive it in. */
async function decode(file: Blob): Promise<RgbImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = targetSize(bitmap.width, bitmap.height);
    const context = new OffscreenCanvas(width, height).getContext("2d", {
      willReadFrequently: true,
    });
    if (!context) throw new Error("Canvas 2D is not available.");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    const data = new Uint8Array(width * height * 3);
    for (let from = 0, to = 0; to < data.length; from += 4, to += 3) {
      data[to] = rgba[from];
      data[to + 1] = rgba[from + 1];
      data[to + 2] = rgba[from + 2];
    }
    return { data, width, height };
  } finally {
    bitmap.close();
  }
}

self.onmessage = async ({ data: request }: MessageEvent<WorkerRequest>) => {
  if (request.type === "init") {
    try {
      index = decodeIndex(new Uint8Array(request.index))?.index ?? null;
      post({ type: index && canReadCanvas() ? "ready" : "unavailable" });
    } catch {
      post({ type: "unavailable" });
    }
    return;
  }
  const { id, file, rects } = request;
  try {
    const image = await decode(file);
    const result = rects
      ? await scanRects(image, rects, index!)
      : await scanImage(image, index!);
    post({ type: "result", id, result });
  } catch {
    post({ type: "unreadable", id });
  }
};
