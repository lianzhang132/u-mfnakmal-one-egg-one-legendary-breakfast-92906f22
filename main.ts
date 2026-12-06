// One Egg, One Legendary Breakfast
// Paints a plated one-egg breakfast and writes it to /output/entry.png:
// a sunny-side-up egg with a glossy yolk, golden toast soldiers, herbs and
// a pinch of chilli on a plate, steam rising, captioned "ONE EGG, ONE LEGEND".
// Gate: a whole PNG (or JPEG), at most 1 MiB and 1024x1024 pixels.
//
// Everything is drawn pixel by pixel with plain arithmetic — no image
// library, no downloaded picture, no randomness, no clock — so two runs
// produce byte-identical output. PNG encoding uses node:zlib (stdlib).

import { mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const OUT_DIR = "/output";
const OUT_FILE = join(OUT_DIR, "entry.png");
const W = 800;
const H = 800;
const MAX_BYTES = 1048576;

// ---------------------------------------------------------------- canvas
const buf = Buffer.alloc(W * H * 3);

function put(x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b;
}

function blend(x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  buf[i] = Math.round(buf[i] * (1 - a) + r * a);
  buf[i + 1] = Math.round(buf[i + 1] * (1 - a) + g * a);
  buf[i + 2] = Math.round(buf[i + 2] * (1 - a) + b * a);
}

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpColor(c1, c2, t) {
  return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

// Ellipse test: returns normalised radius (<=1 inside), or Infinity.
function ellipseR(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return Math.sqrt(dx * dx + dy * dy);
}

// Point in triangle (barycentric sign test).
function inTri(x, y, ax, ay, bx, by, cx, cy) {
  const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  const a = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
  const b = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
  const c = 1 - a - b;
  return a >= 0 && b >= 0 && c >= 0;
}

// ---------------------------------------------------------------- palette
const CREAM_TOP = [255, 243, 214];
const CREAM_BOTTOM = [240, 199, 120];
const TABLE = [227, 172, 85];
const PLATE = [251, 247, 238];
const PLATE_INNER = [255, 253, 247];
const RIM = [239, 230, 210];
const TOAST = [240, 190, 85];
const CRUST = [192, 138, 46];
const WHITE = [255, 253, 246];
const WHITE_EDGE = [243, 234, 210];
const YOLK_EDGE = [243, 156, 18];
const YOLK_MID = [255, 197, 61];
const YOLK_CORE = [255, 224, 138];
const HERB = [85, 123, 51];
const HERB_LIGHT = [107, 158, 74];
const CHILLI = [176, 58, 46];
const CAPTION = [138, 90, 43];

// Herbs: small leaves scattered on the plate (fixed positions).
const HERBS = [
  [250, 520, 0.5, 16], [560, 540, -0.7, 14], [300, 330, 0.9, 13],
  [520, 350, -0.4, 15], [620, 470, 0.6, 12], [200, 430, -1.1, 13],
  [470, 590, 0.3, 14], [350, 590, -0.8, 12],
];
// Chilli flakes on the egg white (fixed positions).
const FLAKES = [[300, 380, 4], [520, 400, 5], [330, 500, 4], [490, 520, 5], [560, 450, 4]];

// ---------------------------------------------------------------- painting
function paint() {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // Warm kitchen backdrop, lighter at the top.
      let c = lerpColor(CREAM_TOP, CREAM_BOTTOM, y / (H - 1));
      // Wooden table band along the bottom.
      if (y > 620) c = lerpColor(c, TABLE, smooth((y - 620) / 120) * 0.55);

      // Soft shadow under the plate.
      const sh = ellipseR(x, y, 400, 668, 330, 55);
      if (sh <= 1) c = lerpColor(c, [120, 80, 30], 0.14 * (1 - sh));

      // Plate with a rim ring.
      const pr = ellipseR(x, y, 400, 440, 310, 215);
      if (pr <= 1) {
        c = pr > 0.93 ? RIM : PLATE_INNER;
        if (pr > 0.93 && pr <= 0.97) c = lerpColor(PLATE_INNER, RIM, 0.5);
      }

      // Toast soldiers peeking out behind the egg, left and right.
      if (inTri(x, y, 185, 600, 255, 395, 360, 605) || inTri(x, y, 615, 600, 545, 395, 440, 605)) {
        c = CRUST;
      }
      if (inTri(x, y, 200, 585, 260, 415, 340, 590) || inTri(x, y, 600, 585, 540, 415, 460, 590)) {
        c = TOAST;
      }

      // Egg white: a wobbly blob, deterministic sine wobble on the radius.
      const dx = x - 400, dy = y - 435;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      const wobble = 1 + 0.07 * Math.sin(5 * ang + 0.6) + 0.05 * Math.sin(8 * ang + 2.1) + 0.03 * Math.sin(13 * ang + 0.9);
      const edge = 165 * wobble;
      if (dist <= edge) {
        c = WHITE;
        if (dist > edge * 0.93) c = lerpColor(WHITE, WHITE_EDGE, (dist / edge - 0.93) / 0.07);
        // Gentle shading low on the white.
        if (dy > 60) c = lerpColor(c, [244, 236, 214], smooth((dy - 60) / 90) * 0.35);
      }

      // Yolk: radial gradient, bright core, glossy highlight.
      const ydx = x - 400, ydy = y - 425;
      const yd = Math.sqrt(ydx * ydx + ydy * ydy);
      if (yd <= 80) {
        const t = yd / 80;
        c = t < 0.55 ? lerpColor(YOLK_CORE, YOLK_MID, t / 0.55) : lerpColor(YOLK_MID, YOLK_EDGE, (t - 0.55) / 0.45);
        if (t > 0.92) c = lerpColor(c, [214, 120, 8], (t - 0.92) / 0.08);
      }
      const hl = ellipseR(x, y, 372, 392, 30, 18);
      if (hl <= 1) c = lerpColor(c, [255, 255, 255], 0.5 * (1 - hl));
      const hl2 = ellipseR(x, y, 432, 456, 14, 8);
      if (hl2 <= 1) c = lerpColor(c, [255, 255, 255], 0.28 * (1 - hl2));

      // Herbs and chilli flakes.
      for (const [hx, hy, rot, len] of HERBS) {
        const ca = Math.cos(rot), sa = Math.sin(rot);
        const lx = (x - hx) * ca + (y - hy) * sa;
        const ly = -(x - hx) * sa + (y - hy) * ca;
        if ((lx * lx) / (len * len) + (ly * ly) / ((len * 0.38) * (len * 0.38)) <= 1) {
          c = (hx + hy) % 2 === 0 ? HERB : HERB_LIGHT;
        }
      }
      for (const [fx, fy, fr] of FLAKES) {
        const fd = Math.sqrt((x - fx) * (x - fx) + (y - fy) * (y - fy));
        if (fd <= fr) c = CHILLI;
      }

      // Steam: three soft wavy columns rising above the egg.
      for (const [sx, phase] of [[330, 0], [400, 1.4], [470, 2.8]]) {
        if (y >= 150 && y <= 335) {
          const cx = sx + 22 * Math.sin(y / 55 + phase);
          const fade = smooth((y - 150) / 60) * (1 - smooth((y - 280) / 55));
          if (Math.abs(x - cx) < 6) {
            const a = 0.16 * fade * (1 - Math.abs(x - cx) / 6);
            c = lerpColor(c, [255, 255, 255], a);
          }
        }
      }

      put(x, y, c[0], c[1], c[2]);
    }
  }
}

// Melting butter on the left toast and a golden drizzle across the white.
function garnish() {
  // Butter pat: soft yellow ellipse with a bright top, plus a melt drip.
  for (let y = 520; y <= 575; y++) {
    for (let x = 225; x <= 290; x++) {
      const r = ellipseR(x, y, 257, 540, 28, 15);
      if (r <= 1) {
        const c = r < 0.55 ? [255, 236, 150] : [255, 214, 110];
        blend(x, y, c[0], c[1], c[2], 0.95);
      }
      const d = ellipseR(x, y, 268, 563, 6, 12);
      if (d <= 1) blend(x, y, 255, 214, 110, 0.9);
    }
  }
  // Golden drizzle arcing across the egg white, never over the yolk.
  for (let x = 250; x <= 550; x++) {
    const cy = Math.round(492 + 26 * Math.sin((x - 250) / 60));
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        if (dx * dx + dy * dy > 16) continue;
        const px = x + dx, py = cy + dy;
        const wdx = px - 400, wdy = py - 435;
        const dist = Math.sqrt(wdx * wdx + wdy * wdy);
        const ang = Math.atan2(wdy, wdx);
        const edge = 165 * (1 + 0.07 * Math.sin(5 * ang + 0.6) + 0.05 * Math.sin(8 * ang + 2.1) + 0.03 * Math.sin(13 * ang + 0.9));
        const yd = Math.sqrt((px - 400) * (px - 400) + (py - 425) * (py - 425));
        if (dist <= edge && yd > 82) blend(px, py, 245, 185, 66, 0.8);
      }
    }
  }
}

// ---------------------------------------------------------------- caption
// Tiny 5x7 pixel font, only the glyphs the caption needs.
const GLYPHS = {
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  ",": [".....", ".....", ".....", ".....", ".##..", ".##..", ".#..."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};

function drawText(text, scale, y0) {
  const adv = 5 * scale + scale; // glyph + one column gap
  const total = text.length * adv - scale;
  let x0 = Math.floor((W - total) / 2);
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) { x0 += adv; continue; }
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "#") {
          for (let dy = 0; dy < scale; dy++) {
            for (let dx = 0; dx < scale; dx++) {
              put(x0 + col * scale + dx, y0 + r * scale + dy, CAPTION[0], CAPTION[1], CAPTION[2]);
            }
          }
        }
      }
    }
    x0 += adv;
  }
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePNG() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- main
function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function main() {
  paint();
  garnish();
  drawText("ONE EGG, ONE LEGEND", 4, 712);
  const png = encodePNG();

  // Gate: whole PNG, at most 1 MiB, at most 1024x1024.
  if (png.length > MAX_BYTES) fail(`PNG is ${png.length} bytes, gate is ${MAX_BYTES}`);
  if (W > 1024 || H > 1024) fail(`image is ${W}x${H}, gate is 1024x1024`);
  if (png.subarray(1, 4).toString("ascii") !== "PNG") fail("not a PNG");

  // Prepare /output: create it if missing, clear files inside it,
  // never delete the directory itself.
  mkdirSync(OUT_DIR, { recursive: true });
  for (const name of readdirSync(OUT_DIR)) {
    rmSync(join(OUT_DIR, name), { recursive: true, force: true });
  }

  writeFileSync(OUT_FILE, png, { mode: 0o644 });
  const back = readFileSync(OUT_FILE);
  if (!back.equals(png)) fail("round-trip check failed");
  console.log(`wrote ${OUT_FILE} (${W}x${H}, ${png.length} bytes)`);
}

main();
