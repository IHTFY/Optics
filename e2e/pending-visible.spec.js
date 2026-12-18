import { expect, test } from "@playwright/test";

const slots = (page) => page.locator(".line .slot");
const pending = (page) => page.locator(".line .slot.is-pending");

async function placeCards(page, count) {
  // The same cards every run: a random streak of look-alike cards empties the deck queue.
  await page.addInitScript(() => {
    let seed = 0;
    crypto.getRandomValues = (array) => { array[0] = ++seed; return array; };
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

/** Checks the settled position: no move animation running and the line no longer scrolling. */
async function expectSettledInsideLine(page) {
  let lastScroll = null;
  await expect
    .poll(async () => {
      const state = await page.evaluate(() => {
        const card = document.querySelector(".line .is-pending");
        const button = document.querySelector("button.place:not([inert])");
        const line = document.querySelector(".line");
        const animating = [card, button].some((el) => el.getAnimations().length > 0);
        const lineBox = line.getBoundingClientRect();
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
  test.skip(isMobile);
  await page.setViewportSize({ width: 412, height: 800 });
  await placeCards(page, 8);
  const overflow = await page.locator(".line").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeGreaterThan(0);

  const slot = () => page.evaluate(() => window.__game.slot);
  const end = await page.evaluate(() => window.__game.line.length);
  // Left to the first slot, then right across the whole line, then back left.
  for (const [key, target] of [["ArrowLeft", 0], ["ArrowRight", end], ["ArrowLeft", 0]]) {
    while ((await slot()) !== target) {
      await page.keyboard.press(key);
      await expectSettledInsideLine(page);
    }
  }
});

for (const [width, height] of [[360, 640], [412, 800], [320, 480]]) {
  test(`the Place button fits at 200% text size on ${width}x${height}`, async ({ page, isMobile }) => {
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
        const line = document.querySelector(".line").getBoundingClientRect();
        const box = button.getBoundingClientRect();
        return {
          inside: box.top >= line.top && box.bottom <= line.bottom - 1 && box.left >= line.left && box.right <= line.right,
          labelFits: button.scrollWidth <= button.clientWidth,
        };
      });
    await expect.poll(fits).toEqual({ inside: true, labelFits: true });
  });
}
