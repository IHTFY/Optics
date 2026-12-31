import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COLORS, PALETTE, hexToRgb } from "./lib/colors.js";

const css = readFileSync(new URL("./app.css", import.meta.url), "utf8");
const token = (/** @type {string} */ name) => {
  const hex = new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)?.[1];
  if (!hex) throw new Error(`app.css has no six-digit --${name}`);
  return hex;
};

// WCAG 2 relative luminance and contrast ratio.
const linear = (/** @type {number} */ channel) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (/** @type {string} */ hex) => {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};
const contrast = (/** @type {string} */ a, /** @type {string} */ b) => {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("text colors", () => {
  it("measures contrast as WCAG does", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  // Each text color against every background it is printed on.
  it.each([
    ["brand", "masthead"],
    ["ink", "masthead"],
    ["text", "bg"],
    ["text", "panel"],
    ["muted", "bg"],
    ["muted", "panel"],
    ["on-accent", "accent"],
    ["ink", "card-paper"],
    ["accent", "panel"],
  ])("--%s reaches 4.5:1 on --%s", (text, background) => {
    expect(contrast(token(text), token(background))).toBeGreaterThanOrEqual(4.5);
  });
});

// The arrow is the round's color cue (WCAG 1.4.11 asks 3:1 for graphics). Blue is too dark for the board,
// so Wedge.svelte gives the blue arrow a paper rim; every other ink must stand out on its own.
describe("arrow colors", () => {
  it.each(COLORS)("the %s arrow reaches 3:1 on --bg", (color) => {
    const edge = color === "blue" ? token("card-paper") : PALETTE[color];
    expect(contrast(edge, token("bg"))).toBeGreaterThanOrEqual(3);
    if (color === "blue") expect(contrast(PALETTE.blue, edge)).toBeGreaterThanOrEqual(3);
  });
});
