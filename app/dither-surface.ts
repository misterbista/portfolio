// Hands a canvas to the shared dither worker and feeds it frames. Where a browser
// can't transfer canvases to a worker, the same renderers draw on the main thread.

import type { FromWorker, ToWorker } from "./dither.worker";
import { renderFrame, type Frame } from "./renderers";

export type Surface = {
  /** Draws a frame. While the worker is busy, only the newest pending frame is kept. */
  draw: (frame: Frame) => void;
};

type Entry = Surface & { id: number; refs: number; pending: boolean; next?: Frame };

let worker: Worker | null | undefined;
let nextId = 1;
const entries = new Map<HTMLCanvasElement, Entry>();
const byId = new Map<number, Entry>();

function getWorker() {
  if (worker !== undefined) return worker;
  const supported = typeof OffscreenCanvas !== "undefined" && "transferControlToOffscreen" in HTMLCanvasElement.prototype;
  if (!supported) return (worker = null);
  // Bundled from app/dither.worker.ts by Bun (see the build:worker script).
  worker = new Worker("/dither-worker.js", { type: "module" });
  worker.addEventListener("message", ({ data }: MessageEvent<FromWorker>) => {
    const entry = byId.get(data.id);
    if (!entry) return;
    entry.pending = false;
    const next = entry.next;
    entry.next = undefined;
    if (next) entry.draw(next);
  });
  return worker;
}

const send = (message: ToWorker, transfer: Transferable[] = []) => getWorker()?.postMessage(message, transfer);

function mainThreadSurface(canvas: HTMLCanvasElement): Surface {
  const ctx = canvas.getContext("2d");
  let image: ImageData | undefined;
  let pixels = new Uint32Array(0);
  return {
    draw(frame) {
      if (!ctx) return;
      if (!image || canvas.width !== frame.cols || canvas.height !== frame.rows) {
        canvas.width = frame.cols;
        canvas.height = frame.rows;
        image = ctx.createImageData(frame.cols, frame.rows);
        pixels = new Uint32Array(image.data.buffer);
      }
      renderFrame(pixels, frame);
      ctx.putImageData(image, 0, 0);
    },
  };
}

/**
 * The drawing surface for a canvas. A canvas can only be handed to a worker once,
 * so the surface outlives React's development double-mount: acquire it in an
 * effect and release it in that effect's cleanup.
 */
export function acquireSurface(canvas: HTMLCanvasElement): Surface {
  const existing = entries.get(canvas);
  if (existing) {
    existing.refs++;
    return existing;
  }
  const id = nextId++;
  let entry: Entry;
  if (getWorker()) {
    const offscreen = canvas.transferControlToOffscreen();
    send({ type: "init", id, canvas: offscreen }, [offscreen]);
    entry = {
      id,
      refs: 1,
      pending: false,
      draw(frame) {
        if (entry.pending) {
          entry.next = frame;
          return;
        }
        entry.pending = true;
        send({ type: "frame", id, frame });
      },
    };
  } else {
    entry = { id, refs: 1, pending: false, ...mainThreadSurface(canvas) };
  }
  entries.set(canvas, entry);
  byId.set(id, entry);
  return entry;
}

export function releaseSurface(canvas: HTMLCanvasElement) {
  const entry = entries.get(canvas);
  if (!entry) return;
  entry.refs--;
  // Wait a tick: a development re-mount acquires it again straight away.
  setTimeout(() => {
    if (entry.refs > 0) return;
    entries.delete(canvas);
    byId.delete(entry.id);
    send({ type: "dispose", id: entry.id });
  });
}
