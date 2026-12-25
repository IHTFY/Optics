import { expect, test } from "@playwright/test";

/**
 * Where the element is drawn; fails the test when it isn't.
 * @param {import("@playwright/test").Locator} locator
 */
async function boxOf(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("the element is not drawn");
  return box;
}

/**
 * Press the deck's card and pull it far enough to start a drag. Returns where the pointer is.
 * @param {import("@playwright/test").Page} page
 * @param {string | undefined} baseURL
 */
async function pickUp(page, baseURL) {
  if (!baseURL) throw new Error("these tests need the config's baseURL");
  const { origin } = new URL(baseURL);
  await page.route("**/*", (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  const deck = await boxOf(page.locator(".deck .slot"));
  const x = Math.round(deck.x + deck.width / 2);
  const y = Math.round(deck.y + deck.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 4, { steps: 3 });
  await expect(page.locator(".drag-ghost")).toHaveCount(1);
  return { x: x + 12, y: y + 4 };
}

test("moving a dragged card lays nothing out", async ({ page, baseURL, browserName }) => {
  // Only Chromium counts layouts.
  test.skip(browserName !== "chromium", "only Chromium counts layouts");
  const { x, y } = await pickUp(page, baseURL);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const layouts = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const count = metrics.find((m) => m.name === "LayoutCount");
    if (!count) throw new Error("the browser reported no layout count");
    return count.value;
  };
  // Let the drag's own start (the empty slot's outline, the Place button leaving) finish first: no
  // layout for 200 ms.
  let before = await layouts();
  let quietSince = Date.now();
  await expect
    .poll(async () => {
      const count = await layouts();
      if (count !== before) quietSince = Date.now();
      before = count;
      return Date.now() - quietSince;
    }, { intervals: [50] })
    .toBeGreaterThan(200);

  // One move each frame, over the deck, where no slot opens.
  await page.evaluate(
    async ([x, y]) => {
      for (let i = 1; i <= 40; i++) {
        window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: x + i, clientY: y }));
        await new Promise(requestAnimationFrame);
      }
    },
    /** @type {const} */ ([x, y])
  );
  const moved = await boxOf(page.locator(".drag-ghost"));
  expect(moved.x + moved.width / 2).toBeGreaterThan(x + 20);
  expect((await layouts()) - before).toBeLessThan(10);
});

test("a dragged card held still stops changing", async ({ page, baseURL }) => {
  await pickUp(page, baseURL);
  const ghost = page.locator(".drag-ghost");
  await expect.poll(() => ghost.evaluate((el) => Math.abs(parseFloat(el.style.getPropertyValue("--tilt"))))).toBeLessThan(0.05);
  const changes = await ghost.evaluate(async (el) => {
    await new Promise((done) => setTimeout(done, 200));
    let count = 0;
    const observer = new MutationObserver((records) => {
      count += records.length;
    });
    observer.observe(el, { attributes: true });
    await new Promise((done) => setTimeout(done, 500));
    observer.disconnect();
    return count;
  });
  expect(changes).toBe(0);
});

test("a dragged card sits on whole screen pixels, so its art stays sharp", async ({ page, baseURL }) => {
  const { x, y } = await pickUp(page, baseURL);
  for (const [dx, dy] of /** @type {const} */ ([[5.3, 2.7], [9.5, 4.1], [14.8, 6.45]])) {
    await page.mouse.move(x + dx, y + dy);
    const off = await page.locator(".drag-ghost").evaluate(async (el) => {
      await new Promise(requestAnimationFrame);
      const { left, top } = el.getBoundingClientRect();
      return Math.max(...[left, top].map((px) => Math.abs(px * devicePixelRatio - Math.round(px * devicePixelRatio))));
    });
    expect(off).toBeLessThan(0.02);
  }
});

test("the glide after a drop starts where the card was let go", async ({ page, baseURL }) => {
  // Hold every glide at its first frame.
  await page.addInitScript(() => {
    /** @type {{ animate: (this: Element, ...args: Parameters<Element["animate"]>) => Animation }} */
    const proto = Element.prototype;
    const animate = proto.animate;
    proto.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (this.classList.contains("drag-ghost")) animation.pause();
      return animation;
    };
  });
  await pickUp(page, baseURL);
  const line = await boxOf(page.locator(".line"));
  await page.mouse.move(line.x + line.width / 2, line.y + line.height * 0.8, { steps: 6 });
  // The empty slot flies over from the deck: let go once it has arrived, so the glide ends where the slot stays.
  const slot = page.locator(".line .slot.is-pending");
  await expect(slot).toHaveCount(1);
  await expect.poll(() => slot.evaluate((el) => el.getAnimations().length)).toBe(0);
  const ghost = page.locator(".drag-ghost");
  const held = await boxOf(ghost);
  await page.mouse.up();
  await expect.poll(() => ghost.evaluate((el) => el.getAnimations().length)).toBe(1);
  const gliding = await boxOf(ghost);
  expect(Math.abs(gliding.x - held.x)).toBeLessThan(1);
  expect(Math.abs(gliding.y - held.y)).toBeLessThan(1);

  // And ends on the slot.
  const { end, target } = await ghost.evaluate((el) => {
    const [glide] = el.getAnimations();
    const pending = document.querySelector(".line .slot.is-pending");
    if (!glide || !pending) throw new Error("no glide or no empty slot");
    // Just short of the end: reaching it drops the card.
    glide.currentTime = 179.99;
    const [from, to] = [el.getBoundingClientRect(), pending.getBoundingClientRect()];
    return { end: { x: from.x, y: from.y }, target: { x: to.x, y: to.y } };
  });
  expect(Math.abs(end.x - target.x)).toBeLessThan(1);
  expect(Math.abs(end.y - target.y)).toBeLessThan(1);
});
