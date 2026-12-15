import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';
const svg = readFileSync('assets/icons/logo.svg');
const png = await sharp(svg).resize(256, 256).png().toBuffer();
writeFileSync('assets/icons/logo.png', png);
await sharp(svg).resize(32, 32).png().toFile('assets/icons/tray.png');
await sharp('assets/icons/logo-light.svg')
  .resize(256, 256)
  .png()
  .toFile('assets/icons/logo-light.png');
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header[6] = 0;
header[7] = 0;
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(22, 18);
writeFileSync('assets/icons/app.ico', Buffer.concat([header, png]));
await sharp('assets/icons/logo-light.svg')
  .resize(512, 512)
  .png()
  .toFile('assets/icons/logo-transparent.png');
async function bmp(input, file, width, height) {
  const raw = await sharp(input)
    .resize(width, height)
    .flatten({ background: '#294c3c' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const stride = Math.ceil((width * 3) / 4) * 4,
    pixels = Buffer.alloc(stride * height),
    head = Buffer.alloc(54);
  head.write('BM');
  head.writeUInt32LE(54 + pixels.length, 2);
  head.writeUInt32LE(54, 10);
  head.writeUInt32LE(40, 14);
  head.writeInt32LE(width, 18);
  head.writeInt32LE(height, 22);
  head.writeUInt16LE(1, 26);
  head.writeUInt16LE(24, 28);
  head.writeUInt32LE(pixels.length, 34);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 3,
        to = (height - y - 1) * stride + x * 3;
      pixels[to] = raw[from + 2];
      pixels[to + 1] = raw[from + 1];
      pixels[to + 2] = raw[from];
    }
  writeFileSync(file, Buffer.concat([head, pixels]));
}
await bmp('assets/icons/installer.svg', 'assets/icons/installer-sidebar.bmp', 164, 314);
console.log('Generated original AD folded-paper PNG, ICO and tray branding.');
