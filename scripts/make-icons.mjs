// Draws the IRON SPARK app icons in code and writes them as PNGs (no image libraries needed).
//   public/icons/icon-192.png, icon-512.png       purpose "any"
//   public/icons/icon-maskable-512.png             purpose "maskable" (art kept inside the 80 % safe zone)
//   public/icons/apple-touch-icon.png (180)
// Run: node scripts/make-icons.mjs   (also runs automatically before `npm run build`)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

// ---------------------------------------------------------------- PNG encoder (RGBA, 8-bit)
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------- vector art (unit square 0..1)
const inPoly = (x, y, pts) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const distToPoly = (x, y, pts) => {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
};
const hexagon = (r) => Array.from({ length: 6 }, (_, i) => [0.5 + r * Math.cos((i / 6) * Math.PI * 2 - Math.PI / 2), 0.5 + r * Math.sin((i / 6) * Math.PI * 2 - Math.PI / 2)]);
// the spark: a chunky lightning bolt
const BOLT = [
  [0.57, 0.14],
  [0.33, 0.53],
  [0.48, 0.53],
  [0.41, 0.86],
  [0.68, 0.44],
  [0.52, 0.44],
  [0.6, 0.14],
];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Colour of the icon at (x, y) in the unit square. `k` shrinks the art toward the centre (maskable safe zone). */
function shade(x, y, k) {
  // art space
  const ax = 0.5 + (x - 0.5) / k, ay = 0.5 + (y - 0.5) / k;
  const r = Math.hypot(x - 0.5, y - 0.5);
  // background: deep navy radial gradient
  let c = mix([22, 40, 78], [5, 7, 13], Math.min(1, r / 0.72));
  // outer hex frame: dark plate with a cyan rim
  const hexO = hexagon(0.44), hexI = hexagon(0.395);
  if (inPoly(ax, ay, hexO)) {
    c = mix([16, 26, 48], [8, 12, 22], Math.min(1, Math.hypot(ax - 0.5, ay - 0.35) / 0.5));
    if (!inPoly(ax, ay, hexI)) c = [85, 230, 255];
  }
  // red visor stripe behind the bolt (Vanguard colours)
  if (inPoly(ax, ay, hexI) && Math.abs(ay - 0.62) < 0.035 && Math.abs(ax - 0.5) < 0.3) c = mix(c, [255, 58, 76], 0.9);
  // glow around the bolt
  const d = inPoly(ax, ay, BOLT) ? 0 : distToPoly(ax, ay, BOLT);
  if (d > 0 && d < 0.09) c = mix(c, [255, 200, 60], 0.55 * (1 - d / 0.09) ** 2);
  // the bolt: white-hot core to gold edge
  if (d === 0) {
    const e = distToPoly(ax, ay, BOLT);
    c = mix([255, 176, 32], [255, 250, 225], Math.min(1, e / 0.045));
  }
  return c;
}

function render(size, k) {
  const buf = Buffer.alloc(size * size * 4);
  const S = 4; // 4×4 supersampling for anti-aliasing
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const c = shade((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size, k);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      const o = (py * size + px) * 4;
      buf[o] = Math.round(r / (S * S));
      buf[o + 1] = Math.round(g / (S * S));
      buf[o + 2] = Math.round(b / (S * S));
      buf[o + 3] = 255;
    }
  return png(size, buf);
}

mkdirSync(OUT, { recursive: true });
const files = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.78],
  ['apple-touch-icon.png', 180, 0.9],
];
for (const [name, size, k] of files) {
  writeFileSync(join(OUT, name), render(size, k));
  console.log('icon', name, `${size}×${size}`);
}
