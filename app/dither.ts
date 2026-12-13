// Shared pieces for the dithered canvases.

// 8x8 ordered (Bayer) threshold matrix, normalised to 0..1.
export const BAYER = Float32Array.from(
  [
    0, 32, 8, 40, 2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44, 4, 36, 14, 46, 6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47, 7, 39, 13, 45, 5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
  ],
  (v) => (v + 0.5) / 64,
);

export const smoothstep = (e0: number, e1: number, v: number) => {
  const x = Math.min(Math.max((v - e0) / (e1 - e0), 0), 1);
  return x * x * (3 - 2 * x);
};

// A stable pseudo-random value in 0..1 for a pair of integers.
export const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

// The theme's --ink colour as a packed pixel (ImageData is little-endian RGBA on every browser platform).
// Read through a private 1x1 canvas: the visible canvases may belong to the dither worker.
let scratch: CanvasRenderingContext2D | null = null;
export const readInk = () => {
  scratch ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!scratch) return 0xff000000;
  scratch.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
  scratch.fillRect(0, 0, 1, 1);
  const [r, g, b] = scratch.getImageData(0, 0, 1, 1).data;
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
};
