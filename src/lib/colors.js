/** @typedef {"red" | "blue" | "yellow" | "cyan"} Color */
/** @typedef {[r: number, g: number, b: number]} Rgb */

/** @type {Color[]} */
export const COLORS = ["red", "blue", "yellow", "cyan"];

// Pure "ink" colors used while drawing. Every pixel is later snapped to the
// nearest ink, so these only need to be far apart.
/** @type {Record<Color, Rgb>} */
export const INK = {
  red: [255, 0, 0],
  blue: [0, 0, 255],
  yellow: [255, 255, 0],
  cyan: [0, 255, 255],
};

// Display colors the snapped pixels are painted with.
/** @type {Record<Color, string>} */
export const PALETTE = {
  red: "#f31e28",
  blue: "#0132ad",
  yellow: "#fbc002",
  cyan: "#03b7ce",
};

export const inkCss = (/** @type {Color} */ name) => `rgb(${INK[name].join(",")})`;

/**
 * @param {string} hex
 * @returns {Rgb}
 */
export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
