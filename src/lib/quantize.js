// @ts-nocheck -- existing strict-lint exception, tracked in #59
import { COLORS, INK, PALETTE, hexToRgb } from "./colors.js";

// A pixel's class is its color's position in COLORS.
const INK_FLAT = Int16Array.from(COLORS.flatMap((name) => INK[name]));
const PALETTE_RGB = COLORS.map((name) => hexToRgb(PALETTE[name]));
// Each palette color as one opaque pixel, in the machine's own byte order.
const PALETTE_PIXELS = new Uint32Array(
  Uint8Array.from(PALETTE_RGB.flatMap(([r, g, b]) => [r, g, b, 255])).buffer
);

/**
 * Snap every RGBA pixel to the nearest ink class. Canvas shapes are always
 * anti-aliased, so edge pixels are blends; snapping removes them so each
 * pixel belongs to exactly one color and the counts are exact integers.
 */
export function classify(rgba) {
  const n = rgba.length / 4;
  const classes = new Uint8Array(n);
  const counts = new Array(COLORS.length).fill(0);
  const k = INK_FLAT.length / 3;
  // Cards are large flat areas, so most pixels repeat the one before them.
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, n);
  let prev = -1;
  let prevBest = 0;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    if (pixels[i] === prev) {
      classes[i] = prevBest;
      counts[prevBest]++;
      continue;
    }
    const r = rgba[j];
    const g = rgba[j + 1];
    const b = rgba[j + 2];
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0, o = 0; c < k; c++, o += 3) {
      const dr = r - INK_FLAT[o];
      const dg = g - INK_FLAT[o + 1];
      const db = b - INK_FLAT[o + 2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    classes[i] = best;
    counts[best]++;
    prev = pixels[i];
    prevBest = best;
  }
  return {
    classes,
    counts: Object.fromEntries(COLORS.map((name, i) => [name, counts[i]])),
  };
}

/** Write the display palette for each class into an RGBA buffer. */
export function paint(classes, rgba = new Uint8ClampedArray(classes.length * 4)) {
  // Sized to rgba itself, so a short buffer drops the extra pixels, as byte writes would.
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);
  for (let i = 0; i < classes.length; i++) pixels[i] = PALETTE_PIXELS[classes[i]];
  return rgba;
}
