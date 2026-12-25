// @ts-nocheck -- existing strict-lint exception, tracked in #59
import { expect, test } from "@playwright/test";

const LOADER = "https://ihtfy.com/ads/v1.js";

/** Reveals a line of cards holding the given amounts of the target color: by default a correct three-card line of 3.9%, 11.7%, and 47.3%. */
async function reveal(page, amounts = [10000, 30000, 121000]) {
  await page.route(LOADER, (route) => route.fulfill({ contentType: "text/javascript", body: "window.ihtfyAds = { show() {} };" }));
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate((amounts) => {
    const game = window.__game;
    const card = game.line[0];
    game.line = amounts.map((amount, i) => ({ ...card, id: `pct-${i}`, counts: { ...card.counts, [game.target]: amount } }));
    game.challenge();
  }, amounts);
  await expect(page.locator(".line .stats")).toHaveCount(amounts.length);
}

const mains = (page) => page.locator(".line .stats .main").allTextContents();

test("revealed percentages use US English formatting in a US English browser", async ({ page }) => {
  await reveal(page);
  expect((await mains(page)).map((text) => text.trim())).toEqual(["3.9%", "11.7%", "47.3%"]);
});

test.describe("in a French browser", () => {
  test.use({ locale: "fr-FR" });

  test("revealed percentages use a decimal comma and a space before the sign, and the copy stays English", async ({ page }) => {
    await reveal(page);
    // Browsers differ on which no-break space French puts before the sign.
    expect((await mains(page)).map((text) => text.trim().replace(/[  ]/, " "))).toEqual(["3,9 %", "11,7 %", "47,3 %"]);
    const others = await page.locator(".line .stats .others span").allTextContents();
    expect(others).toHaveLength(9);
    for (const text of others) expect(text.trim()).toMatch(/^\d{1,3},\d[  ]%$/);
    await expect(page.getByRole("button", { name: "Next round" })).toBeVisible();
  });
});

for (const [rootFont, least] of [
  [16, { main: 16, others: 12 }],
  [24, { main: 22, others: 13 }],
]) {
  test(`on a 320×480 phone with a ${rootFont}px default font, every revealed percentage is readable and inside its card`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await reveal(page);
    await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}px`), rootFont);
    await page.waitForTimeout(1200);
    const cards = await page.locator(".line .slot").evaluateAll((slots) =>
      slots.map((slot) => {
        // The box of an element's content, which is wider than the element itself when the text overflows it.
        const content = (el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const { left, right, top } = range.getBoundingClientRect();
          return { left, right, top };
        };
        const { left, right, top, height } = slot.getBoundingClientRect();
        const size = (q) => parseFloat(getComputedStyle(slot.querySelector(q)).fontSize);
        return {
          card: { left, right, top, height },
          stats: slot.querySelector(".stats").getBoundingClientRect().height,
          main: size(".main"),
          others: size(".others"),
          texts: [slot.querySelector(".main"), ...slot.querySelectorAll(".others span")].map(content),
        };
      }),
    );
    expect(cards).toHaveLength(3);
    for (const { card, stats, main, others, texts } of cards) {
      expect(main).toBeGreaterThanOrEqual(least.main);
      expect(others).toBeGreaterThanOrEqual(least.others);
      for (const text of texts) {
        expect(text.left).toBeGreaterThanOrEqual(card.left);
        expect(text.right).toBeLessThanOrEqual(card.right);
        expect(text.top).toBeGreaterThanOrEqual(card.top);
      }
      // The numbers never take over the card: most of the art stays in view.
      expect(stats).toBeLessThanOrEqual(card.height * 0.6);
    }
  });
}

// The order toggle sits in the landscape hand column, which is narrow on a phone on its side.
for (const [width, height] of [[568, 320], [640, 360], [667, 375]]) {
  for (const rootFont of [16, 20, 24]) {
    test(`on a ${width}×${height} landscape phone with a ${rootFont}px default font, the Played and Sorted labels stay apart and inside the toggle`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // A wrong line, so the order toggle shows.
      await reveal(page, [80000, 20000, 70000, 30000]);
      await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}px`), rootFont);
      await expect(page.locator("[aria-label='Line order']")).toBeVisible();
      await page.waitForTimeout(500);
      const layout = await page.evaluate(() => {
        const toggle = document.querySelector("[aria-label='Line order']");
        // The box of an element's text, which is wider than the element itself when the text overflows it.
        const text = (el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        const box = toggle.getBoundingClientRect();
        const [played, sorted] = [...toggle.querySelectorAll("button")].map((button) => ({ button: button.getBoundingClientRect(), text: text(button) }));
        const lit = [...toggle.querySelectorAll(".lit span")].map((span) => text(span));
        return {
          toggle: { left: box.left, right: box.right },
          played: { text: played.text, half: played.button },
          sorted: { text: sorted.text, half: sorted.button },
          lit: lit.map((rect) => ({ left: rect.left, right: rect.right })),
          page: document.documentElement.scrollWidth - innerWidth,
        };
      });
      for (const label of [layout.played, layout.sorted]) {
        expect(label.text.left, JSON.stringify(layout)).toBeGreaterThanOrEqual(label.half.left);
        expect(label.text.right, JSON.stringify(layout)).toBeLessThanOrEqual(label.half.right);
      }
      expect(layout.played.text.right, JSON.stringify(layout)).toBeLessThanOrEqual(layout.sorted.text.left);
      expect(layout.sorted.text.right, JSON.stringify(layout)).toBeLessThanOrEqual(layout.toggle.right);
      // The lit copy draws at the same place as the buttons' own text, so the thumb never shows a shifted letter.
      expect(layout.lit[0].left).toBeCloseTo(layout.played.text.left, 0);
      expect(layout.lit[1].left).toBeCloseTo(layout.sorted.text.left, 0);
      expect(layout.page).toBeLessThanOrEqual(0);
    });
  }
}
