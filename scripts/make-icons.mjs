// Generates the app icons and iOS splash screens as PNG files (no extra tools needed).
// Run with:  node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

// ── Minimal PNG encoder ──
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ── Drawing helpers ──
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
const TEAL_TOP = [20, 184, 166], TEAL_BOTTOM = [15, 118, 110], WHITE = [255, 255, 255];

/** Icon artwork in unit coordinates (0..1): a check mark resting on a desk line. */
function iconPixel(u, v, px) {
  let c = mix(TEAL_TOP, TEAL_BOTTOM, v);
  const aa = 1.2 / px; // anti-alias width in unit space
  const check = Math.min(distSeg(u, v, 0.27, 0.50, 0.43, 0.66), distSeg(u, v, 0.43, 0.66, 0.74, 0.33)) - 0.055;
  const desk = distSeg(u, v, 0.22, 0.80, 0.78, 0.80) - 0.03;
  const d = Math.min(check, desk);
  if (d < aa) c = mix(c, WHITE, Math.min(1, (aa - d) / (2 * aa)));
  return c;
}

mkdirSync('public/icons', { recursive: true });
mkdirSync('public/splash', { recursive: true });
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  writeFileSync(`public/icons/${name}.png`, png(size, size, (x, y) => iconPixel(x / size, y / size, size)));
}

// Splash: light background with a rounded icon in the middle.
const BG = [248, 250, 252];
for (const [w, h] of [[1290, 2796], [1179, 2556], [1170, 2532], [750, 1334], [1640, 2360], [2048, 2732]]) {
  const s = Math.round(w * 0.28), x0 = (w - s) / 2, y0 = (h - s) / 2, r = s * 0.22;
  writeFileSync(`public/splash/splash-${w}x${h}.png`, png(w, h, (x, y) => {
    const u = (x - x0) / s, v = (y - y0) / s;
    if (u < 0 || v < 0 || u > 1 || v > 1) return BG;
    // rounded-corner mask
    const cx = Math.min(Math.max(x, x0 + r), x0 + s - r), cy = Math.min(Math.max(y, y0 + r), y0 + s - r);
    const out = Math.hypot(x - cx, y - cy) - r;
    if (out > 1) return BG;
    const c = iconPixel(u, v, s);
    return out > 0 ? mix(c, BG, out) : c;
  }));
}
console.log('Icons and splash screens written to public/');
