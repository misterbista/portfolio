import { deflateSync } from "node:zlib";
import { ImageResponse } from "next/og";
import { BAYER, smoothstep } from "./dither";
import { SCENES, network, setLineWidth } from "./scenes";
import { siteConfig } from "./site-config";

export const alt = `${siteConfig.name}, ${siteConfig.role}: My Story`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#171717";
const MUTED = "#717171";
const STAGE = { width: 560, height: 630 };

// Light theme ink at the stage's opacity, as a grey level on white.
const grey = (opacity: number) => Math.round(255 - opacity * (255 - 0x17));
const DOT = grey(0.42);
const FAINT = grey(0.42 * (145 / 255));
// Keep the fine network legible when a social feed scales the card down.
const DETAIL = grey(0.65);

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = ~0;
  for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(~crc >>> 0, body.length + 4);
  return out;
};

/**
 * The opening scene as the site shows it: a screen of coarse static, with
 * the lens revealing the network behind it at full resolution.
 */
function stageImage() {
  const { width, height } = STAGE;
  const cell = 12;
  const s = Math.min(width, height) * 0.38;
  // Freeze the orbit as the lens crosses the lower edge of the screen.
  const phase = 0.72;
  const lens = {
    x: width / 2 + s * 0.62 * Math.cos(phase),
    y: height / 2 + s * 0.55 * Math.sin(phase),
    r: 92,
  };
  const focus = new Float32Array(2);
  const scene = (x: number, y: number) => SCENES[0](x, y, s, 3.2, 0.5, focus);
  const fade = (px: number, py: number) =>
    smoothstep(0, 60, py) * smoothstep(height, height - 60, py) * smoothstep(0, 40, px) * smoothstep(width - 40, width - 76, px);

  // One grey byte per pixel, each row prefixed by PNG filter type 0.
  const raw = Buffer.alloc((width + 1) * height, 255);
  for (let y = 0; y < height; y++) raw[y * (width + 1)] = 0;

  setLineWidth(cell * 0.69);
  for (let by = 0; by * cell < height; by++) {
    for (let bx = 0; bx * cell < width; bx++) {
      const px = (bx + 0.5) * cell;
      const py = (by + 0.5) * cell;
      const density = scene(px - width / 2, py - height / 2);
      const v = (density + (density - 0.2) * 0.09) * fade(px, py);
      if (v <= BAYER[(by & 7) * 8 + (bx & 7)]) continue;
      for (let y = by * cell; y < Math.min(height, (by + 1) * cell); y++) {
        raw.fill(v < 0.18 ? FAINT : DOT, y * (width + 1) + 1 + bx * cell, y * (width + 1) + 1 + Math.min(width, (bx + 1) * cell));
      }
    }
  }

  setLineWidth(2.4);
  // Align both axes to the two-pixel grid so the dotted rim has integer indices.
  for (let y = 2 * Math.floor((lens.y - lens.r - 3) / 2); y < lens.y + lens.r + 3; y += 2) {
    for (let x = 2 * Math.floor((lens.x - lens.r - 3) / 2); x < lens.x + lens.r + 3; x += 2) {
      const d = Math.hypot(x + 1 - lens.x, y + 1 - lens.y);
      if (d > lens.r + 3) continue;
      const lx = x + 1 - width / 2;
      const ly = y + 1 - height / 2;
      const v =
        d > lens.r - 1.5
          ? ((x + y) / 2) % 3 === 0 ? 1 : 0
          : Math.max(scene(lx, ly), network(lx, ly, 3.2)) * fade(x, y);
      const on = v > BAYER[((y / 2) & 7) * 8 + ((x / 2) & 7)];
      for (let yy = y; yy < y + 2; yy++) raw.fill(on ? DETAIL : 255, yy * (width + 1) + 1 + x, yy * (width + 1) + 1 + x + 2);
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // greyscale
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

// The site's typeface, so the card reads like the page. Falls back to the default font when offline.
async function geistMono(weight: number) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Geist+Mono:wght@${weight}`)).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : undefined;
  } catch {
    return undefined;
  }
}

export default async function OpenGraphImage() {
  const [regular, medium] = await Promise.all([geistMono(400), geistMono(500)]);
  const fonts = [
    ...(regular ? [{ name: "Geist Mono", data: regular, weight: 400 as const }] : []),
    ...(medium ? [{ name: "Geist Mono", data: medium, weight: 500 as const }] : []),
  ];

  return new ImageResponse(
    (
      <div style={{ background: "#ffffff", color: INK, display: "flex", fontFamily: "Geist Mono", height: "100%", width: "100%" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "72px 0 104px 80px",
            width: 1200 - STAGE.width,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 28, fontWeight: 500, letterSpacing: "-1px" }}>{siteConfig.name}</span>
            <span style={{ color: MUTED, fontSize: 21, letterSpacing: "-0.4px" }}>
              {siteConfig.role} · {siteConfig.location}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            <div style={{ display: "flex", fontSize: 104, fontWeight: 500, letterSpacing: "-9px", lineHeight: 1 }}>
              My Story<span style={{ color: MUTED }}>.</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", fontSize: 29, letterSpacing: "-1.45px", lineHeight: 1.5 }}>
              <span>Curiosity brought me to software.</span>
              <span>Ownership keeps me here.</span>
            </div>
          </div>
        </div>
        <img src={stageImage()} width={STAGE.width} height={STAGE.height} alt="" />
      </div>
    ),
    { ...size, fonts },
  );
}
