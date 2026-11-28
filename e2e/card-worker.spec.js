import { expect, test } from "@playwright/test";

const SEEDS = [1, 2, 3, 12345, 7919];

// Counts every pixel read on the page's own thread, and every card worker started.
const countMainThreadWork = () => {
  window.__mainReads = 0;
  window.__workers = 0;
  for (const proto of [CanvasRenderingContext2D.prototype, OffscreenCanvasRenderingContext2D.prototype]) {
    const read = proto.getImageData;
    proto.getImageData = function (...args) {
      window.__mainReads++;
      return read.apply(this, args);
    };
  }
  const Real = Worker;
  window.Worker = class extends Real {
    constructor(...args) {
      super(...args);
      window.__workers++;
    }
  };
};

const countsFor = (page) =>
  page.evaluate(async (seeds) => {
    const { createCard } = await import("/src/lib/card.js");
    const out = [];
    for (const seed of seeds) out.push((await createCard(seed)).counts);
    return out;
  }, SEEDS);

test("cards are drawn on a worker, not on the page's own thread", async ({ page }) => {
  await page.addInitScript(countMainThreadWork);
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.waitForFunction(() => window.__game.pending.src.startsWith("blob:"));
  await countsFor(page);
  expect(await page.evaluate(() => ({ reads: window.__mainReads, workers: window.__workers }))).toEqual({ reads: 0, workers: 1 });
});

test("a worker, no Worker, and a worker that cannot start or cannot encode all draw the same cards", async ({ browser }) => {
  const modes = {
    worker: () => {},
    // No Worker: the page draws on its own thread.
    none: () => delete window.Worker,
    // A Worker whose script never loads: its error event hands the drawing to the page.
    broken: () => {
      const Real = Worker;
      window.Worker = class extends Real {
        constructor(url, options) {
          super("/missing-card-worker.js", options);
        }
      };
    },
    // A Worker constructor that throws, as a content security policy can make it.
    blocked: () => {
      window.Worker = class {
        constructor() {
          throw new DOMException("Blocked", "SecurityError");
        }
      };
    },
    // A worker that draws but cannot encode: it sends the counts without an image.
    unencoded: () => {},
  };
  const counts = {};
  for (const [mode, setup] of Object.entries(modes)) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(setup);
    if (mode === "unencoded") {
      await page.route(/card\.worker\.js/, async (route) => {
        const script = await (await route.fetch()).text();
        const fail = "OffscreenCanvas.prototype.convertToBlob = () => Promise.reject(new Error('No encoder'));\n";
        await route.fulfill({ body: fail + script, contentType: "text/javascript" });
      });
    }
    await page.goto("/");
    counts[mode] = await countsFor(page);
    await context.close();
  }
  expect(counts.worker).toHaveLength(SEEDS.length);
  expect(counts.worker[0]).not.toEqual(counts.worker[1]);
  expect(counts.none).toEqual(counts.worker);
  expect(counts.broken).toEqual(counts.worker);
  expect(counts.blocked).toEqual(counts.worker);
  expect(counts.unencoded).toEqual(counts.worker);
});

test("the game starts when the card worker cannot", async ({ page }) => {
  await page.addInitScript(() => {
    const Real = Worker;
    window.Worker = class extends Real {
      constructor(url, options) {
        super("/missing-card-worker.js", options);
      }
    };
  });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.waitForFunction(() => window.__game.pending.src.startsWith("blob:"));
});

test("the game starts when the card worker's script never arrives", async ({ page }) => {
  await page.addInitScript(() => {
    window.__workerErrors = 0;
    window.__terminated = 0;
    const Real = Worker;
    window.Worker = class extends Real {
      constructor(...args) {
        super(...args);
        this.addEventListener("error", () => window.__workerErrors++);
      }
      terminate() {
        window.__terminated++;
        super.terminate();
      }
    };
  });
  // Requests for the worker script are never answered, so the worker neither starts nor fails.
  let requested = 0;
  await page.route(/card\.worker\.js/, () => requested++);
  await page.goto("/");
  await page.waitForFunction(() => window.__game.pending?.src.startsWith("blob:"), null, { timeout: 20000 });
  expect(requested).toBe(1);
  expect(await page.evaluate(() => ({ errors: window.__workerErrors, terminated: window.__terminated }))).toEqual({ errors: 0, terminated: 1 });
});
