import { expect, test } from "@playwright/test";

// The image a player sees must contain exactly the pixel counts used for scoring, and no color but the four.
test("card image pixels match the scored counts", async ({ page }) => {
  await page.goto("/");
  const results = await page.evaluate(async () => {
    const { createCard, CARD_WIDTH, CARD_HEIGHT } = await import("/src/lib/card.js");
    const { PALETTE, COLORS, hexToRgb } = await import("/src/lib/colors.js");
    const key = (/** @type {ArrayLike<number>} */ data, at = 0) =>
      ((data[at] ?? 0) << 16) | ((data[at + 1] ?? 0) << 8) | (data[at + 2] ?? 0);
    const lookup = new Map(COLORS.map((name) => [key(hexToRgb(PALETTE[name])), name]));

    const out = [];
    for (let seed = 1; seed <= 40; seed++) {
      const card = await createCard(seed * 7919);
      const img = new Image();
      img.src = card.src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = CARD_WIDTH;
      canvas.height = CARD_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No 2D canvas");
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, CARD_WIDTH, CARD_HEIGHT).data;
      const seen = { red: 0, blue: 0, yellow: 0, cyan: 0, other: 0 };
      for (let i = 0; i < data.length; i += 4) {
        seen[lookup.get(key(data, i)) ?? "other"]++;
      }
      out.push({ counts: card.counts, seen, width: img.naturalWidth, height: img.naturalHeight });
    }
    return out;
  });

  for (const { counts, seen, width, height } of results) {
    expect(width).toBe(400);
    expect(height).toBe(640);
    expect(seen).toEqual({ ...counts, other: 0 });
  }
});

test("the same seed always renders the same card", async ({ page }) => {
  await page.goto("/");
  const [a, b] = await page.evaluate(async () => {
    const { createCard } = await import("/src/lib/card.js");
    return [(await createCard(12345)).counts, (await createCard(12345)).counts];
  });
  expect(a).toEqual(b);
});

// Card art must make a fair, interesting game: every color equally likely to
// be big or small, widely spread shares, and most cards with 3+ colors.
test("card art color shares are balanced and widely spread", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  const shares = await page.evaluate(async () => {
    const { CARD_WIDTH: W, CARD_HEIGHT: H } = await import("/src/lib/card.js");
    const { drawArt } = await import("/src/lib/art.js");
    const { classify } = await import("/src/lib/quantize.js");
    const { createRng } = await import("/src/lib/rng.js");
    const { COLORS } = await import("/src/lib/colors.js");
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("No 2D canvas");
    const out = [];
    for (let s = 1; s <= 300; s++) {
      drawArt(ctx, createRng(s * 104729 + 7), W, H);
      const { counts } = classify(ctx.getImageData(0, 0, W, H).data);
      out.push(COLORS.map((c) => (100 * counts[c]) / (W * H)));
    }
    return out;
  });

  const n = shares.length;
  const column = (/** @type {number} */ i) => shares.map((row) => row[i] ?? NaN);
  const mean = (/** @type {number[]} */ xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = (/** @type {number[]} */ xs) => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)));

  // Every color gets the same share on average.
  const means = [0, 1, 2, 3].map((i) => mean(column(i)));
  for (const m of means) expect(m).toBeGreaterThan(15);
  expect(Math.max(...means) - Math.min(...means)).toBeLessThan(6);

  // Each color ranges from (nearly) absent to dominant.
  for (let i = 0; i < 4; i++) {
    const col = column(i);
    expect(sd(col)).toBeGreaterThan(12);
    expect(col.filter((v) => v < 5).length / n).toBeGreaterThan(0.05);
    expect(col.filter((v) => v > 50).length / n).toBeGreaterThan(0.05);
  }

  // Most cards show at least three colors; none shows just one.
  const colorsPresent = shares.map((row) => row.filter((v) => v >= 1).length);
  expect(colorsPresent.filter((k) => k >= 3).length / n).toBeGreaterThan(0.85);
  expect(Math.min(...colorsPresent)).toBeGreaterThanOrEqual(2);
});

// Twisted rays from any point on the card, in any widths, cover the whole card.
test("twisted rays leave no part of the card unpainted", async ({ page }) => {
  await page.goto("/");
  const unpainted = await page.evaluate(async () => {
    const { CARD_WIDTH: W, CARD_HEIGHT: H } = await import("/src/lib/card.js");
    const { rays } = await import("/src/lib/art.js");
    const { createRng } = await import("/src/lib/rng.js");
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("No 2D canvas");
    const rng = createRng(11);
    const worst = [];
    for (let s = 0; s < 30; s++) {
      ctx.clearRect(0, 0, W, H);
      const bands = ["red", "blue", "yellow"].map((c) => ({ c, wt: rng.range(0.05, 1) }));
      const twist = rng.pick([1, -1]) * rng.range(2, 4);
      const cx = W / 2 + rng.range(-W * 0.2, W * 0.2);
      const cy = H / 2 + rng.range(-H * 0.2, H * 0.2);
      rays(ctx, cx, cy, bands, rng.int(1, 3), twist, rng.range(0, 2 * Math.PI), Math.hypot(W, H), 96);
      const { data } = ctx.getImageData(0, 0, W, H);
      const clear = data.filter((v, i) => i % 4 === 3 && v < 128).length;
      worst.push(clear / (W * H));
    }
    return Math.max(...worst);
  });
  expect(unpainted).toBeLessThan(0.001);
});

// Each pattern on its own already makes a card worth judging: two or more colors, none covering it all.
test("every card pattern draws several colors", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  const results = await page.evaluate(async () => {
    const { CARD_WIDTH: W, CARD_HEIGHT: H } = await import("/src/lib/card.js");
    const { PATTERNS, makePalette } = await import("/src/lib/art.js");
    const { classify } = await import("/src/lib/quantize.js");
    const { createRng } = await import("/src/lib/rng.js");
    const { COLORS } = await import("/src/lib/colors.js");
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("No 2D canvas");
    const patterns = /** @type {[(...args: unknown[]) => void, number][]} */ (PATTERNS);
    /** The share of the card left unpainted, and each color's share, for one draw of a pattern. */
    const drawOnce = (/** @type {(...args: unknown[]) => void} */ pattern, /** @type {number} */ seed) => {
      ctx.clearRect(0, 0, W, H);
      const rng = createRng(seed);
      pattern(ctx, rng, W, H, makePalette(rng));
      const { data } = ctx.getImageData(0, 0, W, H);
      const clear = data.filter((v, i) => i % 4 === 3 && v < 128).length / (W * H);
      const { counts } = classify(data);
      return { clear, shares: COLORS.map((c) => counts[c] / (W * H)) };
    };
    return patterns.map(([pattern]) => {
      const drawn = Array.from({ length: 40 }, (_, i) => drawOnce(pattern, (i + 1) * 7907 + 3));
      return {
        name: pattern.name,
        draws: drawn.map((d) => d.shares),
        unpainted: Math.max(...drawn.map((d) => d.clear)),
      };
    });
  });

  for (const { name, draws, unpainted } of results) {
    expect.soft(unpainted, `${name} covers the card`).toBeLessThan(0.001);
    const several = draws.filter((shares) => shares.filter((v) => v >= 0.01).length >= 2).length;
    expect(several / draws.length, name).toBeGreaterThanOrEqual(0.9);
    for (const shares of draws) expect(Math.max(...shares), name).toBeLessThan(0.98);
  }
});
