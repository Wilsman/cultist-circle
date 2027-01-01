// Scans screenshots on the visitor's own computer. The item index is one
// cached static file, so any number of screenshots costs no server time. When
// this cannot run (old browser, blocked canvas, index missing from the build)
// callers fall back to the API route.

import type { WorkerRequest, WorkerResponse } from "./scan-worker";
import type { ScanImageResult, ScanRect } from "./types";

/** Written by scripts/build-stash-scan-index.ts. */
export const BROWSER_INDEX_MANIFEST = "/stash-scan/index.json";

const MAX_WORKERS = 3;

/** The image itself is broken; the server could not read it either. */
export class UnreadableScreenshotError extends Error {}

interface Job {
  file: Blob;
  rects?: ScanRect[];
  resolve: (result: ScanImageResult) => void;
  reject: (error: Error) => void;
}

export interface BrowserScanner {
  /** Screenshots scanned at the same time. */
  concurrency: number;
  scan: (file: Blob, rects?: ScanRect[]) => Promise<ScanImageResult>;
}

async function fetchIndex(): Promise<ArrayBuffer> {
  const manifest = await fetch(BROWSER_INDEX_MANIFEST, { cache: "no-cache" });
  if (!manifest.ok) throw new Error("No browser index in this build.");
  const { url } = (await manifest.json()) as { url: string };
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error("The index did not load.");
  // Gzipped by the build: hosts don't compress unknown binary files.
  return new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}

function startWorker(index: ArrayBuffer): Promise<Worker> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./scan-worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onerror = () => reject(new Error("The scan worker did not start."));
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === "ready") resolve(worker);
      else {
        worker.terminate();
        reject(new Error("This browser cannot scan screenshots."));
      }
    };
    worker.postMessage({ type: "init", index } satisfies WorkerRequest);
  });
}

async function createScanner(): Promise<BrowserScanner> {
  const index = await fetchIndex();
  const size = Math.min(
    MAX_WORKERS,
    Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)),
  );
  const idle = await Promise.all(Array.from({ length: size }, () => startWorker(index)));
  const waiting: Job[] = [];
  let nextId = 0;

  const run = (worker: Worker, job: Job) => {
    const id = nextId++;
    const finish = () => {
      const next = waiting.shift();
      if (next) run(worker, next);
      else idle.push(worker);
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === "result" && data.id === id) job.resolve(data.result);
      else job.reject(new UnreadableScreenshotError());
      finish();
    };
    worker.onerror = () => {
      job.reject(new Error("The scan worker stopped."));
      finish();
    };
    worker.postMessage({
      type: "scan",
      id,
      file: job.file,
      rects: job.rects,
    } satisfies WorkerRequest);
  };

  return {
    concurrency: size,
    scan: (file, rects) =>
      new Promise((resolve, reject) => {
        const job: Job = { file, rects, resolve, reject };
        const worker = idle.pop();
        if (worker) run(worker, job);
        else waiting.push(job);
      }),
  };
}

let scanner: Promise<BrowserScanner | null> | null = null;

/** The page's scanner, or null when this browser has to use the server. */
export function getBrowserScanner(): Promise<BrowserScanner | null> {
  if (
    typeof Worker === "undefined" ||
    typeof OffscreenCanvas === "undefined" ||
    typeof DecompressionStream === "undefined"
  ) {
    return Promise.resolve(null);
  }
  scanner ??= createScanner().catch((error) => {
    console.warn("[stash-scan] scanning on the server instead:", error);
    // A dropped connection may work next time.
    scanner = null;
    return null;
  });
  return scanner;
}
