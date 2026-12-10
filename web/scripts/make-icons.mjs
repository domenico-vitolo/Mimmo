// Renders the PWA icons from assets/icon.svg (run: npm run icons -w web).
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const svg = readFileSync(new URL('../assets/icon.svg', import.meta.url));
const out = (name) =>
  new URL(`../public/${name}`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const BG = '#0A0A0B';

for (const size of [64, 192, 512]) {
  await sharp(svg)
    .resize(size, size)
    .png()
    .toFile(out(`pwa-${size}x${size}.png`));
}
// Maskable + Apple icons: artwork shrunk into the safe zone on a full background.
async function padded(size, artRatio, name) {
  const art = await sharp(svg)
    .resize(Math.round(size * artRatio))
    .png()
    .toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: art, gravity: 'center' }])
    .png()
    .toFile(out(name));
}
await padded(512, 0.8, 'maskable-icon-512x512.png');
await padded(180, 0.86, 'apple-touch-icon-180x180.png');
console.log('Icons written to web/public');
