// Draws the app icons: the marble peg in ink on the glass green of the screen, with the hard
// leaf shadow the buttons have. Plain pixels written out as PNG with node:zlib, no dependencies.
//
//   node packages/client/scripts/make-icons.mjs
//
// The pictures are kept in git (public/icons); run this again only when the look changes.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const GLASS = [0xcb, 0xdc, 0x7a];
const INK = [0x16, 0x29, 0x1c];
const LEAF = [0x8f, 0xae, 0x45];
const PALETTE = [GLASS, INK, LEAF];

/** The marble head, as in core/src/art.ts (STOCK_ART.orb): 0 empty, 1 ink, 2 leaf. */
const HEAD = ['00111100', '01221110', '12111111', '12111111', '11111111', '11111111', '01111110', '00111100'];
/** The stand every peg shares, as in ui/Peg.tsx. */
const STAND = ['00011000', '00011000', '01111110', '12222211', '11111111', '01111110'];
const PEG = [...HEAD, ...STAND];
const PEG_W = 8;
const PEG_H = PEG.length;

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, sum]);
}

/** A PNG of `size` x `size` pixels, each one an index into the palette. */
function png(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 3, 0, 0, 0], 8); // 8 bits per pixel, palette colour, no interlace
  const rows = Buffer.alloc(size * (size + 1)); // every row starts with its filter byte: 0, none
  for (let y = 0; y < size; y++) rows.set(pixels.subarray(y * size, (y + 1) * size), y * (size + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(PALETTE.flat())),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * The icon at `size` pixels. The peg takes about three fifths of the height and sits in the middle,
 * inside the circle a launcher may cut the picture down to; the green runs to every edge.
 */
function icon(size) {
  const u = Math.floor((size * 0.6) / PEG_H);
  const left = Math.round((size - PEG_W * u - u) / 2);
  const top = Math.round((size - PEG_H * u - u) / 2);
  const pixels = new Uint8Array(size * size); // all glass
  const paint = (tone, dx, dy) => {
    for (let y = 0; y < PEG_H; y++) {
      for (let x = 0; x < PEG_W; x++) {
        const dot = PEG[y][x];
        if (dot === '0') continue;
        const colour = tone ?? Number(dot);
        for (let py = 0; py < u; py++) pixels.fill(colour, (top + dy + y * u + py) * size + left + dx + x * u, (top + dy + y * u + py) * size + left + dx + (x + 1) * u);
      }
    }
  };
  paint(2, u, u); // the shadow: the whole peg in leaf, one peg pixel down and to the right
  paint(null, 0, 0);
  return png(size, pixels);
}

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
await mkdir(out, { recursive: true });
for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  const file = icon(size);
  await writeFile(path.join(out, name), file);
  console.log(`${name}  ${size}x${size}  ${file.length} bytes`);
}
