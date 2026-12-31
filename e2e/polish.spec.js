import { expect, test } from '@playwright/test';

/** @param {import('@playwright/test').Page} page */
async function reveal(page) {
  await page.goto('/');
  await expect(page.locator('.deck .slot')).toHaveCount(1);
  await page.evaluate(() => {
    const game = window.__game;
    const card = game.line[0];
    if (!card) throw new Error('No card in the line');
    game.line = [8, 2, 7, 3, 6, 4, 5, 1].map((amount, i) => ({
      ...card, id: 1000 + i, counts: { ...card.counts, [game.target]: amount * 10000 },
    }));
    game.challenge();
  });
  await expect(page.locator('.wedge')).toHaveAttribute('data-state', 'graph');
}

test('arrowhead follows the visible line segment while scrolling', async ({ page }) => {
  await reveal(page);
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    await page.locator('.line').evaluate((line, fraction) => {
      line.scrollLeft = (line.scrollWidth - line.clientWidth) * fraction;
    }, fraction);
    await expect.poll(() => page.evaluate(() => {
      const line = [...document.querySelectorAll('.wedge svg > line')].at(-1);
      const polygon = document.querySelector('.wedge svg > polygon:last-child');
      if (!(line instanceof SVGLineElement && polygon instanceof SVGPolygonElement)) throw new Error('No arrow');
      const [left, tip, right] = polygon.points;
      if (!left || !tip || !right) throw new Error('The arrowhead is not a triangle');
      const baseX = (left.x + right.x) / 2;
      const baseY = (left.y + right.y) / 2;
      const dx = line.x2.baseVal.value - line.x1.baseVal.value;
      const dy = line.y2.baseVal.value - line.y1.baseVal.value;
      const hx = tip.x - baseX;
      const hy = tip.y - baseY;
      return Math.abs(dx * hy - dy * hx) / (Math.hypot(dx, dy) * Math.hypot(hx, hy));
    })).toBeLessThan(0.001);
  }
});

test('played and sorted can be dragged and still clicked', async ({ page, isMobile, browserName }) => {
  // Playwright can only send a touch drag through Chromium's debugging protocol.
  test.skip(isMobile && browserName !== 'chromium', 'touch input requires CDP');
  await reveal(page);
  const played = page.getByRole('button', { name: 'Played', exact: true });
  const sorted = page.getByRole('button', { name: 'Sorted', exact: true });
  const a = await played.boundingBox();
  const b = await sorted.boundingBox();
  if (!a || !b) throw new Error('The buttons are not on screen');
  const x = a.x + a.width / 2;
  const y = a.y + a.height / 2;
  const toX = b.x + b.width / 2;
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (toX - x) * i / 10, y }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(toX, y, { steps: 10 });
    await page.mouse.up();
  }
  await expect(sorted).toHaveAttribute('aria-pressed', 'true');
  await played.click();
  await expect(played).toHaveAttribute('aria-pressed', 'true');
  await sorted.click();
  await expect(sorted).toHaveAttribute('aria-pressed', 'true');
});

test('next round gathers cards and returns them to the deck before dealing', async ({ page }) => {
  await reveal(page);
  await page.getByRole('button', { name: 'Next round' }).click();
  const collection = page.locator('[data-round-collection]');
  await expect(collection).toBeVisible();
  await expect(collection.locator('.card')).toHaveCount(9);
  // Wrong cards are shrunk and leaning in the line; their copies gather at full size and upright like the rest.
  const poses = await collection.locator('.face').evaluateAll((faces) =>
    faces.map((face) => {
      const { scale, translate, rotate } = getComputedStyle(face);
      return [scale, translate, rotate].join(' ');
    }));
  expect(poses).toEqual(Array(9).fill('none none none'));
  await expect(page.getByRole('button', { name: 'Next round' })).toBeDisabled();
  await expect(page.locator('.line .slot').first()).toBeHidden();
  await expect(collection).toHaveCount(0);
  await expect(page.locator('.line .slot')).toHaveCount(1);
  await expect(page.locator('.deck .slot')).toHaveCount(1);
});

test('reduced motion skips card collection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await reveal(page);
  await page.getByRole('button', { name: 'Next round' }).click();
  await expect(page.locator('[data-round-collection]')).toHaveCount(0);
  await expect(page.locator('.line .slot')).toHaveCount(1);
});

test('only the blue arrow wears a paper rim, wide enough to show around it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.deck .slot')).toHaveCount(1);
  // Every part of the rim, the shaft, its segments, and the head, with how far it reaches past the arrow's own edge.
  const rim = () =>
    page.locator('.wedge svg').evaluate((svg) => {
      const arrow = [...svg.querySelectorAll(':scope > polygon, :scope > line')];
      const width = (/** @type {Element | undefined} */ e) => (e ? parseFloat(getComputedStyle(e).strokeWidth) : NaN);
      return [...svg.querySelectorAll('.rim polygon, .rim line')].map((el, i) => ({
        tag: el.tagName,
        stroke: getComputedStyle(el).stroke,
        past: el.tagName === 'line' ? width(el) - width(arrow[i]) : width(el),
      }));
    });
  for (const color of ['red', 'blue', 'yellow', 'cyan']) {
    await page.evaluate((c) => { window.__game.target = c; }, color);
    const stroke = color === 'blue' ? 'rgb(251, 244, 232)' : 'rgba(0, 0, 0, 0)';
    await expect.poll(async () => (await rim()).every((part) => part.stroke === stroke), { message: color }).toBe(true);
    const parts = await rim();
    expect(parts.filter((part) => part.tag === 'polygon'), color).toHaveLength(2);
    if (color === 'blue') expect(Math.min(...parts.map((part) => part.past)), JSON.stringify(parts)).toBeGreaterThanOrEqual(3);
  }
});
