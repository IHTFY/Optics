// @ts-nocheck -- existing strict-lint exception, tracked in #ISSUE
import { describe, expect, it } from "vitest";
import { classify, paint } from "./quantize.js";
import { COLORS, INK, hexToRgb, PALETTE } from "./colors.js";

const rgba = (...pixels) => new Uint8ClampedArray(pixels.flatMap((p) => [...p, 255]));

describe("classify", () => {
  it("counts pure ink pixels exactly", () => {
    const { counts } = classify(
      rgba([255, 0, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255], [0, 0, 0], [255, 0, 0])
    );
    expect(counts).toEqual({ red: 2, blue: 1, yellow: 1, cyan: 1 });
  });

  it("snaps anti-aliased blends to the nearest ink", () => {
    const { classes } = classify(rgba([200, 30, 10], [40, 40, 220], [230, 240, 20], [20, 20, 20]));
    expect([...classes]).toEqual([1, 2, 3, 0]);
  });

  it("assigns every pixel to exactly one class", () => {
    const pixels = Array.from({ length: 1000 }, (_, i) => [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256]);
    const { classes, counts } = classify(rgba(...pixels));
    const background = [...classes].filter((c) => c === 0).length;
    const total = Object.values(counts).reduce((a, b) => a + b, 0) + background;
    expect(total).toBe(1000);
  });
});

// The straightforward version: squared distance to each ink, first nearest wins.
function reference(data) {
  const inks = ["background", ...COLORS].map((name) => INK[name]);
  return Uint8Array.from({ length: data.length / 4 }, (_, i) => {
    let best = 0;
    let bestDist = Infinity;
    inks.forEach(([ir, ig, ib], c) => {
      const d = (data[i * 4] - ir) ** 2 + (data[i * 4 + 1] - ig) ** 2 + (data[i * 4 + 2] - ib) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    });
    return best;
  });
}

describe("classify against the plain nearest-ink rule", () => {
  it("matches on every channel value, including exact ties", () => {
    const data = new Uint8ClampedArray(256 * 256 * 4);
    for (let i = 0; i < 256 * 256; i++) {
      data[i * 4] = i & 255;
      data[i * 4 + 1] = i >> 8;
      data[i * 4 + 2] = (i * 7) & 255;
      data[i * 4 + 3] = 255;
    }
    const { classes, counts } = classify(data);
    const expected = reference(data);
    expect(classes).toEqual(expected);
    COLORS.forEach((name, i) => {
      expect(counts[name]).toBe(expected.filter((c) => c === i + 1).length);
    });
  });
});

describe("paint", () => {
  it("paints snapped classes with the display palette", () => {
    const out = paint(new Uint8Array([0, 1]));
    expect([...out.slice(0, 3)]).toEqual(hexToRgb(PALETTE.background));
    expect([...out.slice(4, 7)]).toEqual(hexToRgb(PALETTE.red));
    expect(out[7]).toBe(255);
  });

  it("stays inside a destination too short for every class", () => {
    const buffer = new Uint8ClampedArray(8);
    paint(new Uint8Array([1, 1]), buffer.subarray(0, 4));
    expect([...buffer.slice(0, 3)]).toEqual(hexToRgb(PALETTE.red));
    expect([...buffer.slice(4)]).toEqual([0, 0, 0, 0]);
  });
});
