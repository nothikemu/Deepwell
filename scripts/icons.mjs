/** Draws the app icon (a lit window on a rig) and writes the PNG sizes the desktop bundle needs. */
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const ART = [
  "................",
  "................",
  "...ssssssssss...",
  "...sddddddddsr..",
  "...sdyyyyyydsr..",
  "...sdyYYyYydsr..",
  "...sdyyyyyydsr..",
  "...sdyYYyYydsr..",
  "...sdyyyyyydsr..",
  "...sddddddddsr..",
  "...ssssssssss...",
  "....p......p....",
  "....p......p....",
  "bbbbpbbbbbbpbbbb",
  "BBBBpBBBBBBpBBBB",
  "BBBBBBBBBBBBBBBB",
];
const COLOURS = {
  ".": [16, 28, 48],
  s: [115, 128, 138],
  d: [57, 74, 85],
  y: [255, 216, 141],
  Y: [214, 140, 66],
  r: [82, 46, 50],
  p: [169, 82, 60],
  b: [33, 67, 101],
  B: [23, 33, 43],
};

const table = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8);
  out.writeUInt32BE(data.length, 0);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body), 0);
  return Buffer.concat([out.subarray(0, 4), body, sum]);
};

function png(size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    for (let x = 0; x < size; x += 1) {
      const key = ART[Math.floor((y * 16) / size)][Math.floor((x * 16) / size)];
      row.set([...COLOURS[key], 255], 1 + x * 4);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const [name, size] of [
  ["32x32", 32],
  ["128x128", 128],
  ["128x128@2x", 256],
  ["icon", 512],
]) {
  writeFileSync(new URL(`../src-tauri/icons/${name}.png`, import.meta.url), png(size));
}
