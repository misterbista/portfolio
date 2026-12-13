// Draws every dithered canvas off the main thread, so scrolling and input never
// wait on pixel work. The page sends a canvas once, then a small frame snapshot
// whenever it wants a new picture; the worker replies when each frame is on screen.

import { renderFrame, type Frame } from "./renderers";

export type ToWorker =
  | { type: "init"; id: number; canvas: OffscreenCanvas }
  | { type: "frame"; id: number; frame: Frame }
  | { type: "dispose"; id: number };

export type FromWorker = { type: "done"; id: number };

type Target = {
  canvas: OffscreenCanvas;
  ctx: OffscreenCanvasRenderingContext2D;
  image?: ImageData;
  pixels?: Uint32Array;
};

const targets = new Map<number, Target>();
const scope = self as unknown as {
  onmessage: (event: MessageEvent<ToWorker>) => void;
  postMessage: (message: FromWorker) => void;
};

scope.onmessage = ({ data }) => {
  if (data.type === "init") {
    const ctx = data.canvas.getContext("2d");
    if (ctx) targets.set(data.id, { canvas: data.canvas, ctx });
    return;
  }
  if (data.type === "dispose") {
    targets.delete(data.id);
    return;
  }
  const target = targets.get(data.id);
  if (target) {
    const { cols, rows } = data.frame;
    // Resizing clears the canvas, so it only happens alongside a fresh frame.
    if (!target.image || target.canvas.width !== cols || target.canvas.height !== rows) {
      target.canvas.width = cols;
      target.canvas.height = rows;
      target.image = target.ctx.createImageData(cols, rows);
      target.pixels = new Uint32Array(target.image.data.buffer);
    }
    renderFrame(target.pixels!, data.frame);
    target.ctx.putImageData(target.image, 0, 0);
  }
  scope.postMessage({ type: "done", id: data.id });
};
