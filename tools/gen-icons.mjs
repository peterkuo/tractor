import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function roundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function rot(px, py, cx, cy, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const x = px - cx, y = py - cy;
  return [cx + x * c - y * s, cy + x * s + y * c];
}

function inDiamond(x, y) {
  return Math.abs(x) * 1.15 + Math.abs(y) * 0.85 < 0.34;
}

function inStar(x, y) {
  const a = Math.atan2(y, x);
  const r = Math.hypot(x, y);
  const starR = 0.24 + 0.10 * Math.cos(a * 4);
  return r < starR;
}

function renderPNG(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const bg = [0x2c, 0x4e, 0x41];       // Deep pine felt
  const bgDark = [0x1c, 0x35, 0x2c];   // Vignette
  const cardFront = [0xfb, 0xf9, 0xf4];
  const goldCard = [0xfd, 0xf5, 0xe0];
  const border = [0xc9, 0xc0, 0xae];
  const gold = [0xc9, 0x97, 0x33];
  const red = [0xb8, 0x32, 0x27];
  const ink = [0x22, 0x20, 0x1d];

  const ss = 2;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let rAcc = 0, gAcc = 0, bAcc = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const rad = Math.hypot(u - 0.5, v - 0.5);
          const t = Math.min(1, rad / 0.72);
          let col = [
            bg[0] + (bgDark[0] - bg[0]) * t * 0.62,
            bg[1] + (bgDark[1] - bg[1]) * t * 0.62,
            bg[2] + (bgDark[2] - bg[2]) * t * 0.62
          ];

          // Subtle twin gold chevron bars symbolizing Tractor upgrade steps
          const bx = u - 0.5;
          if (Math.abs(bx) < 0.36 && Math.abs(v - 0.80) < 0.022) col = gold;
          if (Math.abs(bx) < 0.24 && Math.abs(v - 0.86) < 0.020) col = [0xe4, 0xc2, 0x70];

          // Back stacked pair card (left)
          const [lx, ly] = rot(u, v, 0.38, 0.45, -13);
          const dLeft = roundedRect(lx, ly, 0.38, 0.45, 0.19, 0.26, 0.036);
          if (dLeft < 0) {
            col = dLeft > -0.012 ? gold : cardFront;
            if (inDiamond(lx - 0.38, ly - 0.45)) col = red;
          }

          // Front stacked pair card (right, Joker/Trump star)
          const [rx, ry] = rot(u, v, 0.59, 0.44, 11);
          const dShadow = roundedRect(rx - 0.016, ry - 0.02, 0.59, 0.44, 0.19, 0.26, 0.036);
          if (dShadow < 0 && roundedRect(rx, ry, 0.59, 0.44, 0.19, 0.26, 0.036) >= 0) {
            col = [col[0] * 0.56, col[1] * 0.56, col[2] * 0.56];
          }
          const dRight = roundedRect(rx, ry, 0.59, 0.44, 0.19, 0.26, 0.036);
          if (dRight < 0) {
            col = dRight > -0.012 ? gold : goldCard;
            if (inStar(rx - 0.59, ry - 0.44)) col = red;
            else if (roundedRect(rx, ry, 0.59, 0.44, 0.15, 0.22, 0.025) > -0.008 &&
                     roundedRect(rx, ry, 0.59, 0.44, 0.15, 0.22, 0.025) < 0) {
              col = border;
            }
            // Top-left mini rank bar
            if (Math.abs(rx - 0.47) < 0.025 && Math.abs(ry - 0.27) < 0.04) col = ink;
          }

          rAcc += col[0]; gAcc += col[1]; bAcc += col[2];
        }
      }
      const off = y * (size * 3 + 1) + 1 + x * 3;
      raw[off] = Math.round(rAcc / (ss * ss));
      raw[off + 1] = Math.round(gAcc / (ss * ss));
      raw[off + 2] = Math.round(bAcc / (ss * ss));
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  writeFileSync(`icons/app-${n}.png`, renderPNG(n));
}
