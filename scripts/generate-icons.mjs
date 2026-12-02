/**
 * Generates the PWA icons (a simple "LO" monogram, drawn with shapes so no font is
 * needed) as SVG, and as PNG when `sharp` is available:
 *
 *   npm install --no-save sharp && node scripts/generate-icons.mjs
 *
 * The generated files are committed, so normal builds do not need sharp.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const outDir = fileURLToPath(new URL("../public/icons/", import.meta.url));
const TEAL = "#0f766e";

// L: two bars. O: a ring. Coordinates on a 512 × 512 canvas.
const glyphs = `
  <rect x="96" y="150" width="56" height="212" rx="6" fill="#fff"/>
  <rect x="96" y="306" width="124" height="56" rx="6" fill="#fff"/>
  <circle cx="338" cy="256" r="80" fill="none" stroke="#fff" stroke-width="52"/>`;

const svg = ({ maskable }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  ${maskable ? `<rect width="512" height="512" fill="${TEAL}"/>` : `<rect width="512" height="512" rx="112" fill="${TEAL}"/>`}
  <g${maskable ? ' transform="translate(256 256) scale(0.8) translate(-256 -256)"' : ""}>${glyphs}
  </g>
</svg>
`;

await mkdir(outDir, { recursive: true });
const anySvg = svg({ maskable: false });
const maskableSvg = svg({ maskable: true });
await writeFile(new URL("icon.svg", `file://${outDir}`), anySvg);
await writeFile(new URL("maskable.svg", `file://${outDir}`), maskableSvg);

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.log("Wrote SVG icons. Install sharp (npm install --no-save sharp) to also write PNGs.");
  process.exit(0);
}

const targets = [
  ["icon-192.png", anySvg, 192],
  ["icon-512.png", anySvg, 512],
  ["maskable-192.png", maskableSvg, 192],
  ["maskable-512.png", maskableSvg, 512],
  ["apple-touch-icon.png", maskableSvg, 180],
];
for (const [name, source, size] of targets) {
  await sharp(Buffer.from(source)).resize(size, size).png({ compressionLevel: 9 }).toFile(`${outDir}${name}`);
  console.log(`Wrote public/icons/${name}`);
}
