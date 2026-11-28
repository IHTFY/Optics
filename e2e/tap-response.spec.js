import { expect, test } from "@playwright/test";
import { watchCards } from "./card-hooks.js";

for (const mode of ["worker", "main"]) test(`placing a card draws no new card until the placed card has been shown (${mode})`, async ({ page, baseURL }) => {
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort()
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(watchCards, { mode });
  await page.addInitScript(() => {
    // The same cards every run. A random streak of three look-alike cards would empty the queue and draw the next card during the key press.
    let seed = 0;
    crypto.getRandomValues = (array) => { array[0] = ++seed; return array; };
    Math.random = () => 0;
    window.__drawsBeforeFrame = 0;
    // From a key press or click until the next frame has painted: a task queued from that frame's animation callback runs after its paint, ahead of the game's own, which is queued later.
    let answering = false;
    for (const type of ["keydown", "click"]) {
      addEventListener(type, () => {
        answering = true;
        requestAnimationFrame(() => setTimeout(() => (answering = false)));
      }, { capture: true });
    }
    // Every card is asked for once, then encoded as the last step of drawing it.
    window.__cards.onStart = () => {
      if (answering) window.__drawsBeforeFrame++;
    };
  });
  await page.goto("/");
  // The game keeps three cards drawn ahead; card ids count up from 1 in the order drawn. Waiting for their images too keeps a slow encode out of the timed steps below.
  const drawnAhead = () =>
    page.waitForFunction(
      () => window.__game.pending && window.__cards.started === window.__game.pending.id + 3 && window.__cards.finished === window.__cards.started
    );

  for (let placed = 1; placed <= 6; placed++) {
    await drawnAhead();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page.locator(".line .slot:not(.is-pending)")).toHaveCount(placed + 1);
    await expect(page.locator(".deck .slot")).toHaveCount(1);
  }
  await drawnAhead();
  expect(await page.evaluate(() => window.__drawsBeforeFrame)).toBe(0);
});
