// Greyscale PNG encoding on Bun's built-in DEFLATE, CRC-32 and Adler-32.

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

// A PNG chunk: length, type, data, and a CRC-32 over type and data.
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(data.length + 8, Bun.hash.crc32(out.subarray(4, data.length + 8)));
  return out;
}

// PNG wants a zlib stream; Bun.deflateSync gives raw DEFLATE, so add the header and Adler-32 trailer.
function zlib(data: Uint8Array<ArrayBuffer>) {
  const raw = Bun.deflateSync(data);
  const out = new Uint8Array(raw.length + 6);
  out.set([0x78, 0x9c]);
  out.set(raw, 2);
  new DataView(out.buffer).setUint32(raw.length + 2, Bun.hash.adler32(data));
  return out;
}

/** Encodes `width × height` grey levels (0–255, row by row) as an 8-bit greyscale PNG. */
export function encodeGreyPng(pixels: Uint8Array, width: number, height: number) {
  // Each scanline is prefixed with filter type 0 (none).
  const scanlines = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) scanlines.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);

  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8; // bit depth
  header[9] = 0; // greyscale

  const parts = [
    Uint8Array.from(SIGNATURE),
    chunk("IHDR", header),
    chunk("IDAT", zlib(scanlines)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}
