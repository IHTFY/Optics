// @ts-nocheck -- existing strict-lint exception, tracked in #59
import { expect, test } from "@playwright/test";
import { installRingGeometry } from "./ring-geometry.js";

// The verdict ring around a challenged card is an outline, and the cards sit --line-gap apart. A ring that reaches
// farther than that gap paints over its neighbor's art; one with a negative offset would sit on its own art.
const SIZES = [[320, 568], [360, 640], [390, 844], [412, 915], [800, 360], [1280, 800]];

for (const [width, height] of SIZES) {
  test(`verdict ring stays between the art of neighboring cards at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".deck .slot")).toHaveCount(1);
    await page.evaluate(() => {
      const game = window.__game;
      const card = game.line[0];
      // Four cards with two out of order, so the line holds both right and wrong cards.
      game.line = [5, 9, 1, 7].map((amount, i) => ({
        ...card, id: `ring-${i}`, counts: { ...card.counts, [game.target]: amount * 10000 },
      }));
      game.challenge();
    });
    await expect(page.locator(".line .face.bad").first()).toBeVisible();
    await expect(page.locator(".line .face.good").first()).toBeVisible();
    // The colors fade in, so wait until both rings are drawn and differ.
    await expect.poll(() => page.evaluate(() => {
      const color = (selector) => getComputedStyle(document.querySelector(selector)).outlineColor;
      const [good, bad] = [color(".line .face.good"), color(".line .face.bad")];
      return good !== bad && ![good, bad].includes("rgba(0, 0, 0, 0)");
    })).toBe(true);

    // Layout boxes (offsetLeft, offsetWidth) ignore the shake and bump transforms.
    const rings = await page.locator(".line .slot").evaluateAll((slots) =>
      slots.flatMap((slot, i) => {
        const face = slot.querySelector(".face");
        const verdict = face.classList.contains("bad") ? "bad" : face.classList.contains("good") ? "good" : null;
        const prev = slots[i - 1];
        if (!verdict || !prev) return [];
        const style = getComputedStyle(face);
        return [{
          card: i,
          verdict,
          offset: parseFloat(style.outlineOffset),
          reach: parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth),
          gap: slot.offsetLeft - (prev.offsetLeft + prev.offsetWidth),
        }];
      })
    );

    expect(rings.map((r) => r.verdict)).toEqual(expect.arrayContaining(["good", "bad"]));
    for (const ring of rings) {
      expect(ring.offset, JSON.stringify(ring)).toBeGreaterThan(0);
      expect(ring.reach, JSON.stringify(ring)).toBeLessThanOrEqual(ring.gap);
    }
  });
}

// Wrong cards shake and then lean out of line, so the layout check above isn't enough: follow each card's drawn
// shape through that motion.
const MOTION_SIZES = [[320, 568], [360, 640], [390, 844], [844, 390]];
// Two next to each other that lean toward each other ([1, 9, 2, 8, 3]) are the tightest pair. Sorting the line before
// the shake starts puts two wrong cards (8 and 9) side by side, no longer leaning; tapping Sorted also ends the shake.
const LINES = {
  "wrong cards side by side": { amounts: [5, 9, 1, 7] },
  "wrong cards leaning together": { amounts: [1, 9, 2, 8, 3] },
  "wrong cards sorted before they shake": { amounts: [1, 9, 2, 8, 3], sorted: true },
};

for (const [width, height] of MOTION_SIZES) {
  for (const [name, { amounts, sorted = false }] of Object.entries(LINES)) {
    test(`verdict ring stays off the next card's art while ${name} move at ${width}x${height}`, async ({ page }) => {
      await installRingGeometry(page);
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(page.locator(".deck .slot")).toHaveCount(1);
      await page.evaluate((amounts) => {
        const game = window.__game;
        const card = game.line[0];
        game.line = amounts.map((amount, i) => ({
          // The fragment names the card on the page without changing the image.
          ...card, id: `ring-${i}`, src: `${card.src}#${amount}`, counts: { ...card.counts, [game.target]: amount * 10000 },
        }));
      }, amounts);

      const worst = await page.evaluate(async (sorted) => {
        window.__game.challenge();
        if (sorted) {
          // Show the line in played order first, as a player sees it before tapping Sorted.
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          if (document.querySelector(".line .face.knocked") === null) throw new Error("played order never showed");
          const button = [...document.querySelectorAll("[aria-label='Line order'] button")].find((b) => b.textContent === "Sorted");
          button.click();
          while (button.getAttribute("aria-pressed") !== "true") await new Promise(requestAnimationFrame);
        }
        // Hold the cards' own motion (shake, bump, lean), let the revealed line finish flying in, then step through
        // that motion from its start in fixed increments, so a slow machine can't skip the frames that matter.
        const ownMotion = () => document.getAnimations().filter((a) => a.effect.target.matches(".line .face"));
        // Tapping Sorted ends the shake, so there may be no motion left of the cards' own to hold.
        while (!sorted && !ownMotion().some((a) => a.animationName?.endsWith("shake"))) await new Promise(requestAnimationFrame);
        const animations = ownMotion();
        // Each animation's start on the shared timeline (a finished one's current time stops at its end, so it can't
        // say when it started); the replay counts from the one that started first.
        const now = document.timeline.currentTime;
        const starts = animations.map((a) => a.startTime ?? now - a.currentTime);
        animations.forEach((a) => a.pause());
        const first = Math.min(...starts);
        const settled = () => !document.querySelector(".line .slot[inert]") &&
          [...document.querySelectorAll(".line .slot")].every((slot) => !slot.getAnimations().length);
        while (!settled()) await new Promise(requestAnimationFrame);
        const faces = [...document.querySelectorAll(".line .slot .face")];
        const sortedPressed = [...document.querySelectorAll("[aria-label='Line order'] button")]
          .find((b) => b.textContent === "Sorted").getAttribute("aria-pressed") === "true";
        const order = faces.map((face) => Number(face.querySelector("img").getAttribute("src").split("#").pop()));
        let worst = { clear: Infinity, faces: faces.length, sortedPressed, order };
        for (let t = 0; t <= 2500; t += 10) {
          animations.forEach((a, i) => { a.currentTime = first - starts[i] + t; });
          const tight = window.__ring.tightest(faces);
          if (tight.clear < worst.clear) worst = { ...worst, ...tight, at: t };
        }
        return worst;
      }, sorted);

      expect(worst.faces).toBe(amounts.length);
      expect(worst.sortedPressed).toBe(sorted);
      expect(worst.order).toEqual(sorted ? [...amounts].sort((a, b) => a - b) : amounts);
      expect(worst.clear, JSON.stringify(worst)).toBeGreaterThanOrEqual(0);
    });
  }
}

// Tapping Sorted and then Played (or `s` twice) brings the lean back 120 ms after the tap, sooner than on an untouched
// reveal, and the cards that moved would shake again from the start. With both running the motions add up and the ring
// paints over the next card, so the shake must end at the first tap.
const TOGGLE_SIZES = [[390, 844], [844, 390]];
// Milliseconds after the line is challenged: before any card shakes, while the first ones do, and while the last
// ones do (the five-card line below shakes from 300 to 1140 ms).
const TOGGLE_AT = [0, 150, 400, 700, 1000];

for (const [width, height] of TOGGLE_SIZES) {
  for (const at of TOGGLE_AT) {
    test(`verdict ring stays off the next card's art after Sorted then Played ${at} ms into the reveal at ${width}x${height}`, async ({ page }) => {
      await installRingGeometry(page);
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(page.locator(".deck .slot")).toHaveCount(1);
      const amounts = [1, 9, 2, 8, 3];
      await page.evaluate((amounts) => {
        const game = window.__game;
        const card = game.line[0];
        game.line = amounts.map((amount, i) => ({
          ...card, id: `ring-${i}`, src: `${card.src}#${amount}`, counts: { ...card.counts, [game.target]: amount * 10000 },
        }));
      }, amounts);
      await expect(page.locator(".line .slot:not([inert])")).toHaveCount(amounts.length);

      const worst = await page.evaluate(async (at) => {
        const frame = () => new Promise(requestAnimationFrame);
        const button = (name) => [...document.querySelectorAll("[aria-label='Line order'] button")].find((b) => b.textContent === name);
        window.__game.challenge();
        const start = performance.now();
        while (performance.now() - start < at) await frame();
        while (!button("Sorted")) await frame();
        button("Sorted").click();
        while (button("Sorted").getAttribute("aria-pressed") !== "true") await frame();
        button("Played").click();
        // No frame wait here: a slow machine could let the lean finish before the motion below is held. Reading the
        // animations brings the styles up to date, so the lean's transitions exist by then.
        await Promise.resolve();
        await Promise.resolve();
        if (button("Played").getAttribute("aria-pressed") !== "true") throw new Error("Played never showed");

        // Hold the cards' own motion, let the line finish moving back into played order, then step through that
        // motion in fixed increments, so a slow machine can't skip the frames that matter.
        const ownMotion = () => document.getAnimations().filter((a) => a.effect.target.matches(".line .face"));
        const animations = ownMotion();
        const now = document.timeline.currentTime;
        const starts = animations.map((a) => a.startTime ?? now - a.currentTime);
        animations.forEach((a) => a.pause());
        const first = Math.min(...starts);
        const settled = () => !document.querySelector(".line .slot[inert]") &&
          [...document.querySelectorAll(".line .slot")].every((slot) => !slot.getAnimations().length);
        while (!settled()) await frame();
        const faces = [...document.querySelectorAll(".line .slot .face")];
        const order = faces.map((face) => Number(face.querySelector("img").getAttribute("src").split("#").pop()));
        let worst = { clear: Infinity, order, knocked: document.querySelectorAll(".line .face.knocked").length, held: animations.length };
        for (let t = 0; t <= 2500; t += 10) {
          animations.forEach((a, i) => { a.currentTime = first - starts[i] + t; });
          const tight = window.__ring.tightest(faces);
          if (tight.clear < worst.clear) worst = { ...worst, ...tight, at: t };
        }
        return worst;
      }, at);

      // The line must be leaning and its motion held, or there was nothing to measure.
      expect(worst.knocked, JSON.stringify(worst)).toBeGreaterThan(0);
      expect(worst.held, JSON.stringify(worst)).toBeGreaterThan(0);
      expect(worst.order).toEqual(amounts);
      // The lean's overshoot brings the ring within 0.06px of the next card by design, and WebKit's rounding can push
      // it just past that, so the check allows under a tenth of a pixel, less than one device pixel. Faces that overlap
      // at all score -1, so this can't hide the bug, which overlapped by several pixels.
      expect(worst.clear, JSON.stringify(worst)).toBeGreaterThan(-0.1);
    });
  }
}

// Ending the shake must stay with the reveal it was tapped in: a correct line still gets its celebration bump after a
// wrong round was toggled, and pressing `s` on a correct line (where the order can't flip) changes nothing.
const bumping = (page) => page.evaluate(() =>
  [...document.querySelectorAll(".line .face.good")].some((face) => face.getAnimations().some((a) => a.animationName?.endsWith("bump"))));
const showLine = (page, amounts) => page.evaluate((amounts) => {
  const game = window.__game;
  const card = game.line[0];
  game.line = amounts.map((amount, i) => ({
    ...card, id: `bump-${amounts.join("")}-${i}`, src: `${card.src}#${amount}`, counts: { ...card.counts, [game.target]: amount * 10000 },
  }));
}, amounts);

test("the correct line still bumps in the round after a toggled wrong one", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await showLine(page, [1, 9, 2, 8, 3]);
  await page.evaluate(() => window.__game.challenge());
  await page.getByRole("button", { name: "Sorted" }).click();
  await expect(page.getByRole("button", { name: "Sorted" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Next round" }).click();
  await expect.poll(() => page.evaluate(() => window.__game.phase)).toBe("play");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await showLine(page, [1, 2, 3, 4]);
  await page.evaluate(() => window.__game.challenge());
  await expect(page.locator(".line .face.good")).toHaveCount(4);
  await expect.poll(() => bumping(page)).toBe(true);
});

test("pressing s on a correct line doesn't stop its bump", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await showLine(page, [1, 2, 3, 4]);
  await page.evaluate(() => window.__game.challenge());
  await expect(page.locator(".line .face.good")).toHaveCount(4);
  await expect.poll(() => bumping(page)).toBe(true);
  await page.keyboard.press("s");
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await bumping(page)).toBe(true);
});
