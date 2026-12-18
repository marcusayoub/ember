// Draws the app icon: a night skyline of hard vertical towers in one turquoise light, on black.
import fs from "node:fs";
import zlib from "node:zlib";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, pad) {
  const px = Buffer.alloc(size * size * 3);
  const set = (x, y, [r, g, b]) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 3;
    px[i] = r; px[i + 1] = g; px[i + 2] = b;
  };
  const neon = [0, 245, 212];
  const dim = [28, 43, 45];
  const inner = size - pad * 2;
  const u = inner / 16;
  // Towers: [x start, width, height] in a 16 unit grid
  const towers = [[1, 2, 6], [3.5, 2, 9], [6, 4, 13], [10.5, 2, 8], [13, 2, 5]];
  const base = pad + inner * 0.86;
  for (const [x0, w, h] of towers) {
    const left = Math.round(pad + x0 * u), right = Math.round(pad + (x0 + w) * u);
    const top = Math.round(base - h * u);
    for (let y = top; y < base; y++) for (let x = left; x < right; x++) set(x, y, x0 === 6 ? neon : dim);
    // Stepped crown on the tall tower
    if (x0 === 6) {
      const step = Math.max(2, Math.round(u * 0.8));
      for (let s = 1; s <= 2; s++) {
        for (let y = top - s * step; y < top - (s - 1) * step; y++)
          for (let x = left + s * step; x < right - s * step; x++) set(x, y, neon);
      }
    }
  }
  // Ground line
  for (let y = Math.round(base); y < Math.round(base + Math.max(2, u * 0.4)); y++) for (let x = pad; x < size - pad; x++) set(x, y, neon);
  const rows = [];
  for (let y = 0; y < size; y++) rows.push(Buffer.concat([Buffer.from([0]), px.subarray(y * size * 3, (y + 1) * size * 3)]));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

fs.mkdirSync("public/icons", { recursive: true });
fs.writeFileSync("public/icons/icon-192.png", png(192, 24));
fs.writeFileSync("public/icons/icon-512.png", png(512, 64));
fs.writeFileSync("public/icons/maskable-512.png", png(512, 110));
fs.writeFileSync("public/icons/apple-touch-icon.png", png(180, 22));
console.log("icons written");
