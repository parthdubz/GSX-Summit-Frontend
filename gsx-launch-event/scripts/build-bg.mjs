// Rebuilds the background image files in public/bg from assets-src/gate.jpg. Run: node scripts/build-bg.mjs
// The painting is only 834 px wide, so it is exported at its own size: more pixels would only add weight, not detail.
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const src = "assets-src/gate.jpg";
mkdirSync("public/bg", { recursive: true });
const jobs = [
  ["gate.avif", (s) => s.avif({ quality: 55, effort: 8 })],
  ["gate.webp", (s) => s.webp({ quality: 76, effort: 6 })],
];
for (const [name, encode] of jobs) {
  const info = await encode(sharp(src).removeAlpha()).toFile(`public/bg/${name}`);
  console.log(name, info.width + "x" + info.height, (info.size / 1024).toFixed(1) + " KB");
}
// A 32 px wide blurred copy, small enough to inline in the page so there is never an empty frame.
const tiny = await sharp(src).resize({ width: 32 }).blur(1).webp({ quality: 40 }).toBuffer();
console.log("tiny data URI (paste into components/CityBackground.tsx):\n" + `data:image/webp;base64,${tiny.toString("base64")}`);
