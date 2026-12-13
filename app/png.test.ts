import { describe, expect, test } from "bun:test";
import { crc32, inflateSync } from "node:zlib";
import { encodeGreyPng } from "./png";

// Walk the chunks of a PNG, checking each CRC independently of the encoder.
function chunks(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const found: { type: string; data: Uint8Array }[] = [];
  for (let at = 8; at < png.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const data = png.subarray(at + 8, at + 8 + length);
    expect(view.getUint32(at + 8 + length)).toBe(crc32(png.subarray(at + 4, at + 8 + length)));
    found.push({ type, data });
    at += length + 12;
  }
  return found;
}

describe("encodeGreyPng", () => {
  const width = 3;
  const height = 2;
  const pixels = Uint8Array.from([0, 128, 255, 10, 20, 30]);
  const png = encodeGreyPng(pixels, width, height);

  test("starts with the PNG signature", () => {
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  test("has IHDR, IDAT and IEND chunks with valid CRCs", () => {
    expect(chunks(png).map((c) => c.type)).toEqual(["IHDR", "IDAT", "IEND"]);
  });

  test("describes an 8-bit greyscale image of the right size", () => {
    const header = new DataView(chunks(png)[0].data.buffer, chunks(png)[0].data.byteOffset);
    expect(header.getUint32(0)).toBe(width);
    expect(header.getUint32(4)).toBe(height);
    expect(header.getUint8(8)).toBe(8);
    expect(header.getUint8(9)).toBe(0);
  });

  test("stores the pixels as zlib-compressed, unfiltered scanlines", () => {
    const scanlines = inflateSync(chunks(png)[1].data);
    expect([...scanlines]).toEqual([0, 0, 128, 255, 0, 10, 20, 30]);
  });
});
