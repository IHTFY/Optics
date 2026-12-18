import { expect, test } from "@playwright/test";

const slots = (page) => page.locator(".line .slot");
const pending = (page) => page.locator(".line .slot.is-pending");

async function placeCards(page, count) {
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
  await page.keyboard.press("ArrowRight");
  await expect(pending(page)).toHaveCount(1);
}

async function expectInsideLine(page, locator) {
  await expect
    .poll(async () => {
      const line = await page.locator(".line").boundingBox();
      const box = await locator.boundingBox();
      return box && box.x >= line.x - 0.5 && box.x + box.width <= line.x + line.width + 0.5;
    })
    .toBe(true);
}

test("the pending card stays in view as it moves across an overflowing line", async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 412, height: 800 });
  await placeCards(page, 8);
  const overflow = await page.locator(".line").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeGreaterThan(0);

  for (const key of ["Home", "ArrowLeft", "ArrowLeft", "ArrowRight"]) {
    if (key === "Home") for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowLeft");
    else await page.keyboard.press(key);
    await expectInsideLine(page, pending(page));
    await expectInsideLine(page, page.locator("button.place:not([inert])"));
  }
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
  await expectInsideLine(page, pending(page));
  await expectInsideLine(page, page.locator("button.place:not([inert])"));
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
