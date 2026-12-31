import { COLORS, INK, PALETTE, hexToRgb } from "./colors.js";

// A pixel's class is its color's position in COLORS.
const INK_FLAT = Int16Array.from(COLORS.flatMap((name) => INK[name]));
const PALETTE_RGB = COLORS.map((name) => hexToRgb(PALETTE[name]));
// Each palette color as one opaque pixel, in the machine's own byte order.
const PALETTE_PIXELS = new Uint32Array(
  Uint8Array.from(PALETTE_RGB.flatMap(([r, g, b]) => [r, g, b, 255])).buffer
);

/**
 * The class of the ink nearest to a color; the first of equally near ones.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
function nearestInk(r, g, b) {
  let best = 0;
  let bestDist = Infinity;
  for (let c = 0, o = 0; o < INK_FLAT.length; c++, o += 3) {
    const dr = r - /** @type {number} */ (INK_FLAT[o]);
    const dg = g - /** @type {number} */ (INK_FLAT[o + 1]);
    const db = b - /** @type {number} */ (INK_FLAT[o + 2]);
    const d = dr * dr + dg * dg + db * db;
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

/**
 * Snap every RGBA pixel to the nearest ink class. Canvas shapes are always
 * anti-aliased, so edge pixels are blends; snapping removes them so each
 * pixel belongs to exactly one color and the counts are exact integers.
 * @param {Uint8ClampedArray} rgba
 */
export function classify(rgba) {
  const n = rgba.length / 4;
  const classes = new Uint8Array(n);
  const counts = COLORS.map(() => 0);
  // Cards are large flat areas, so most pixels repeat the one before them.
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, n);
  let prev = -1;
  let ink = 0;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const pixel = /** @type {number} */ (pixels[i]);
    if (pixel !== prev) {
      prev = pixel;
      ink = nearestInk(
        /** @type {number} */ (rgba[j]),
        /** @type {number} */ (rgba[j + 1]),
        /** @type {number} */ (rgba[j + 2])
      );
    }
    classes[i] = ink;
    counts[ink] = (counts[ink] ?? 0) + 1;
  }
  return {
    classes,
    counts: /** @type {Record<import("./colors.js").Color, number>} */ (
      Object.fromEntries(COLORS.map((name, i) => [name, counts[i]]))
    ),
  };
}

/**
 * Write the display palette for each class into an RGBA buffer.
 * @param {Uint8Array} classes
 */
export function paint(classes, rgba = new Uint8ClampedArray(classes.length * 4)) {
  // Sized to rgba itself, so a short buffer drops the extra pixels, as byte writes would.
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);
  for (let i = 0; i < classes.length; i++) pixels[i] = /** @type {number} */ (PALETTE_PIXELS[/** @type {number} */ (classes[i])]);
  return rgba;
}
