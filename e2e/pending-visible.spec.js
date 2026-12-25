import { expect, test } from "@playwright/test";

/** @param {import("@playwright/test").Page} page */
const slots = (page) => page.locator(".line .slot");
/** @param {import("@playwright/test").Page} page */
const pending = (page) => page.locator(".line .slot.is-pending");

/**
 * @param {import("@playwright/test").Page} page
 * @param {number} count
 */
async function placeCards(page, count) {
  // The same cards every run: a random streak of look-alike cards empties the deck queue.
  await page.addInitScript(() => {
    let seed = 0;
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array) array[0] = ++seed;
      return array;
    };
    Math.random = () => 0;
  });
  await page.goto("/");
  for (let placed = 1; placed <= count; placed++) {
    await expect(page.locator(".deck .slot")).toHaveCount(1);
    await page.waitForFunction(() => window.__game.pending);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("button.place:not([inert])")).toBeVisible();
    await page.keyboard.press("Enter");
    await page.waitForFunction((n) => window.__game.line.length === n, placed + 1);
  }
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.waitForFunction(() => window.__game.pending);
  await page.keyboard.press("ArrowRight");
  await expect(pending(page)).toHaveCount(1);
}

/**
 * Checks the settled position: no move animation running and the line no longer scrolling.
 * @param {import("@playwright/test").Page} page
 */
async function expectSettledInsideLine(page) {
  /** @type {number | null} */
  let lastScroll = null;
  await expect
    .poll(async () => {
      const state = await page.evaluate(() => {
        const card = document.querySelector(".line .is-pending");
        const button = document.querySelector("button.place:not([inert])");
        const line = document.querySelector(".line");
        if (!card || !button || !line) throw new Error("the line, the pending card, or the Place button is missing");
        const animating = [card, button].some((el) => el.getAnimations().length > 0);
        const lineBox = line.getBoundingClientRect();
        /** @param {Element} el */
        const inside = (el) => {
          const box = el.getBoundingClientRect();
          return box.left >= lineBox.left - 0.5 && box.right <= lineBox.right + 0.5;
        };
        return { animating, scroll: line.scrollLeft, inside: inside(card) && inside(button) };
      });
      const settled = !state.animating && state.scroll === lastScroll;
      lastScroll = state.scroll;
      return settled && state.inside;
    })
    .toBe(true);
}

test("the pending card stays in view as it moves across an overflowing line", async ({ page, isMobile }) => {
  // The test sets its own window size, so one desktop run covers it.
  test.skip(isMobile);
  await page.setViewportSize({ width: 412, height: 800 });
  await placeCards(page, 8);
  const overflow = await page.locator(".line").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeGreaterThan(0);

  const slot = () => page.evaluate(() => window.__game.slot);
  const end = await page.evaluate(() => window.__game.line.length);
  // Left to the first slot, then right across the whole line, then back left.
  for (const [key, target] of /** @type {const} */ ([["ArrowLeft", 0], ["ArrowRight", end], ["ArrowLeft", 0]])) {
    while ((await slot()) !== target) {
      await page.keyboard.press(key);
      await expectSettledInsideLine(page);
    }
  }
});

for (const [width, height] of /** @type {const} */ ([[360, 640], [412, 800], [320, 480]])) {
  test(`the Place button fits at 200% text size on ${String(width)}x${String(height)}`, async ({ page, isMobile }) => {
    // The test sets its own window size, so one desktop run covers it.
    test.skip(isMobile);
    await page.setViewportSize({ width, height });
    await page.goto("/?adtest=on");
    await page.addStyleTag({ content: "html { font-size: 32px !important; }" });
    await expect(slots(page)).toHaveCount(1);
    await page.keyboard.press("ArrowRight");
    const place = page.locator("button.place:not([inert])");
    await expect(place).toBeVisible();
    const fits = () =>
      page.evaluate(() => {
        const button = document.querySelector("button.place:not([inert])");
        const lineBox = document.querySelector(".line");
        if (!button || !lineBox) throw new Error("the line or the Place button is missing");
        const box = button.getBoundingClientRect();
        const line = lineBox.getBoundingClientRect();
        return {
          inside: box.top >= line.top && box.bottom <= line.bottom - 1 && box.left >= line.left && box.right <= line.right,
          labelFits: button.scrollWidth <= button.clientWidth,
        };
      });
    await expect.poll(fits).toEqual({ inside: true, labelFits: true });
  });
}
