// @ts-nocheck -- existing strict-lint exception, tracked in #59
import { expect, test } from "@playwright/test";

const LOADER = "https://ihtfy.com/ads/v1.js";

// The Challenge button shows while the next round's cards are still being drawn, so wait for play.
const HELPERS = `
  window.__reveal = async () => {
    const game = window.__game;
    while (game.phase !== "play") await new Promise((r) => setTimeout(r, 20));
    const card = game.line[0];
    game.line = [3, 1, 2].map((amount, i) => ({ ...card, id: \`ad-\${i}\`, counts: { ...card.counts, [game.target]: amount * 10000 } }));
    game.challenge();
  };
`;

const stubLoader = (page, body = "window.ihtfyAds = { show: (box, key) => (window.__shown ??= []).push(key) };") =>
  page.route(LOADER, (route) => route.fulfill({ contentType: "text/javascript", body }));

/** Phone sizes and the desktop size, with the box each should get. */
const SCREENS = [
  [360, 640, "320x100"],
  [390, 750, "320x100"],
  [412, 800, "300x250"],
  [1280, 800, "300x250"],
];

test("the ad slot appears only after a challenge, in a reserved box, and asks for one ad", async ({ page }) => {
  const loads = [];
  await page.route(LOADER, (route) => {
    loads.push(route.request().url());
    route.fulfill({
      contentType: "text/javascript",
      body: "window.ihtfyAds = { show: (box, key) => (window.__shown ??= []).push(key) };",
    });
  });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await expect(page.locator(".ad")).toHaveCount(0);
  expect(loads).toEqual([]);

  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  const box = page.locator(".ad-box");
  await expect(box).toHaveAttribute("data-ad-slot", "6470163205");
  await expect(page.locator(".ad p")).toHaveText("Advertisements");
  await expect.poll(() => page.evaluate(() => window.__shown?.length)).toBe(1);
  expect(loads).toHaveLength(1);
});

for (const [width, height, size] of SCREENS) {
  test(`at ${width}×${height} the ${size} box, the result, and Next round are all in view, 50px from every control`, async ({ page }) => {
    await stubLoader(page);
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".deck .slot")).toHaveCount(1);
    await page.evaluate(HELPERS);
    await page.evaluate(() => window.__reveal());
    const box = page.locator(".ad-box");
    await expect(box).toHaveAttribute("data-ad-size", size);
    await expect(page.locator(".primary")).toBeVisible();
    await page.waitForTimeout(1200);

    const m = await page.evaluate(() => {
      const rect = (el) => {
        const { top, bottom, left, right } = el.getBoundingClientRect();
        return { top, bottom, left, right };
      };
      const box = rect(document.querySelector(".ad-box"));
      const gap = (r) => Math.max(r.top - box.bottom, box.top - r.bottom, r.left - box.right, box.left - r.right);
      const controls = [...document.querySelectorAll("button, a[href], input")]
        .filter((el) => !el.closest("dialog") && el.getBoundingClientRect().width > 0)
        .map((el) => ({ name: el.textContent.trim() || el.getAttribute("aria-label"), gap: gap(rect(el)), clear: rect(el).bottom <= box.top || rect(el).right <= box.left }));
      return {
        box,
        view: [innerWidth, innerHeight],
        line: rect(document.querySelector(".line")),
        next: rect(document.querySelector(".primary")),
        controls,
        scrolls: document.querySelector(".page").scrollHeight > document.querySelector(".page").clientHeight,
      };
    });
    expect([m.box.right - m.box.left, m.box.bottom - m.box.top]).toEqual(size.split("x").map(Number));
    expect(m.box.top).toBeGreaterThanOrEqual(0);
    expect(m.box.bottom).toBeLessThanOrEqual(m.view[1]);
    expect(m.box.left).toBeGreaterThanOrEqual(0);
    expect(m.box.right).toBeLessThanOrEqual(m.view[0]);
    for (const part of [m.line, m.next]) {
      expect(part.top).toBeGreaterThanOrEqual(0);
      expect(part.bottom).toBeLessThanOrEqual(m.view[1]);
      expect(part.right).toBeLessThanOrEqual(m.view[0]);
      expect(part.bottom <= m.box.top || part.right <= m.box.left, "the result and Next round never sit under or across the box").toBe(true);
    }
    expect(m.scrolls).toBe(false);
    for (const control of m.controls) {
      expect(control.clear, `${control.name} sits above or left of the box, never beside the row it is in`).toBe(true);
      expect(control.gap, `${control.name} is 50px or more from the box`).toBeGreaterThanOrEqual(50);
    }
    expect(m.controls.map((c) => c.name)).toEqual(expect.arrayContaining(["Privacy", "Next round"]));
  });
}

test("an ad filling the box moves nothing", async ({ page }) => {
  // Fills the box on demand the way the shared loader does: an inline-block unit of the box's own size.
  await stubLoader(
    page,
    `window.ihtfyAds = { show(box) {
      window.__fill = () => {
        const ins = document.createElement("ins");
        const [w, h] = box.dataset.adSize.split("x");
        Object.assign(ins.style, { display: "inline-block", width: w + "px", height: h + "px" });
        box.appendChild(ins);
      };
    } };`,
  );
  for (const [width, height] of SCREENS) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".deck .slot")).toHaveCount(1);
    await page.evaluate(HELPERS);
    await page.evaluate(() => window.__reveal());
    await expect(page.locator(".ad-box")).toBeVisible();
    await page.waitForFunction(() => window.__fill);
    await page.waitForTimeout(1200);
    const rects = () =>
      page.evaluate(() => [".ad", ".ad-box", ".app", ".primary"].map((q) => JSON.stringify(document.querySelector(q).getBoundingClientRect())));
    await expect(page.locator(".ad-box ins")).toHaveCount(0);
    const before = await rects();
    await page.evaluate(() => window.__fill());
    await expect(page.locator(".ad-box ins")).toHaveCount(1);
    await page.waitForTimeout(200);
    expect(await rects()).toEqual(before);
  }
});

/** Reveals a result at `width`×`height` with a loader that records each request and can fill the box. */
async function revealWithLoader(page, width, height) {
  await stubLoader(
    page,
    `window.ihtfyAds = { show(box, key) {
      (window.__shown ??= []).push(key);
      const ins = document.createElement("ins");
      ins.className = "filled";
      box.appendChild(ins);
    } };`,
  );
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad-box ins.filled")).toHaveCount(1);
}

test("turning the phone so the box no longer fits hides the whole ad, and turning back shows the same ad", async ({ page }) => {
  await revealWithLoader(page, 412, 800);
  await expect(page.locator(".ad-box")).toHaveAttribute("data-ad-size", "300x250");
  await page.evaluate(() => (document.querySelector(".ad-box").dataset.mark = "first"));

  await page.setViewportSize({ width: 800, height: 412 });
  await expect(page.locator(".ad")).toBeHidden();
  await expect(page.locator(".ad p")).toBeHidden();
  await expect(page.locator(".primary")).toBeVisible();

  await page.setViewportSize({ width: 412, height: 800 });
  await expect(page.locator(".ad")).toBeVisible();
  await expect(page.locator(".ad p")).toHaveText("Advertisements");
  await expect(page.locator(".ad-box")).toHaveAttribute("data-mark", "first");
  await expect(page.locator(".ad-box ins.filled")).toHaveCount(1);
  expect(await page.evaluate(() => window.__shown.length), "a turn of the phone never asks for another ad").toBe(1);
});

test("turning the phone keeps a box that still fits, with its ad, and asks for no new ad", async ({ page }) => {
  await revealWithLoader(page, 800, 412);
  await expect(page.locator(".ad-box")).toHaveAttribute("data-ad-size", "320x50");
  await page.evaluate(() => (document.querySelector(".ad-box").dataset.mark = "first"));

  await page.setViewportSize({ width: 412, height: 800 });
  await expect(page.locator(".ad")).toBeVisible();
  await expect(page.locator(".ad-box")).toHaveAttribute("data-mark", "first");
  await expect(page.locator(".ad-box")).toHaveAttribute("data-ad-size", "320x50");
  await expect(page.locator(".ad-box ins.filled")).toHaveCount(1);
  const box = await page.locator(".ad-box").boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  expect(await page.evaluate(() => window.__shown.length)).toBe(1);
});

test("no ad on the play screen, and the box goes with the results", async ({ page }) => {
  await stubLoader(page);
  await page.setViewportSize({ width: 390, height: 750 });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await expect(page.locator(".ad")).toHaveCount(0);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad")).toHaveCount(1);
  await page.locator(".primary").click();
  await expect(page.locator(".ad")).toHaveCount(0);
  await expect(page.locator(".challenge")).toBeVisible();
  const [page_, app] = await page.evaluate(() => [
    document.querySelector(".page").clientHeight,
    document.querySelector(".app").getBoundingClientRect().height,
  ]);
  expect(app).toBe(page_);
});

test("the help dialog never holds an ad", async ({ page }) => {
  await stubLoader(page);
  await page.goto("/");
  await page.locator('button[aria-label="How to play"]').click();
  await expect(page.locator("dialog [data-ad-slot], dialog aside")).toHaveCount(0);
});

test("a buyer gets no box and no reserved space", async ({ page }) => {
  // Hides the aside the way the shared loader does for a buyer.
  await stubLoader(
    page,
    `window.ihtfyAds = { show() {} };
     const sheet = new CSSStyleSheet();
     sheet.replaceSync("aside:has([data-ad-slot]) { display: none !important; }");
     document.adoptedStyleSheets = [sheet];`,
  );
  await page.setViewportSize({ width: 390, height: 750 });
  await page.addInitScript(() => localStorage.setItem("ihtfy-ad-free", "x.y"));
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".primary")).toBeVisible();
  await expect(page.locator(".ad")).toBeHidden();
  const [page_, app] = await page.evaluate(() => [
    document.querySelector(".page").clientHeight,
    document.querySelector(".app").getBoundingClientRect().height,
  ]);
  expect(app).toBe(page_);
});

test("Enter on the Privacy link follows the link instead of starting the next round", async ({ page }) => {
  await page.route(LOADER, (route) => route.fulfill({ contentType: "text/javascript", body: "window.ihtfyAds = { show() {} };" }));
  await page.route("https://ihtfy.com/privacy/", (route) => route.fulfill({ contentType: "text/html", body: "privacy" }));
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await page.locator(".ad a").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("https://ihtfy.com/privacy/");
});

test("a stored ad-free token with the loader blocked shows no empty Advertisements box", async ({ page }) => {
  await page.route(LOADER, (route) => route.abort());
  await page.setViewportSize({ width: 390, height: 750 });
  await page.addInitScript(() => localStorage.setItem("ihtfy-ad-free", "x.y"));
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".primary")).toBeVisible();
  await expect(page.locator(".ad")).toBeHidden();
});

test("without a token and with the loader blocked, the box stays (nothing to hide it)", async ({ page }) => {
  await page.route(LOADER, (route) => route.abort());
  await page.setViewportSize({ width: 390, height: 750 });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad")).toBeVisible();
});

test("a token the loader rejects brings the box back", async ({ page }) => {
  await stubLoader(page, "window.ihtfyAds = { show() {}, adFree: async () => false };");
  await page.setViewportSize({ width: 390, height: 750 });
  await page.addInitScript(() => localStorage.setItem("ihtfy-ad-free", "bad"));
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await expect(page.locator("html")).not.toHaveClass(/ad-free/);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad")).toBeVisible();
});

test("a token the loader rejects brings the box back when the loader only arrives with the results", async ({ page }) => {
  // The startup request fails (a network blip), and the one made for the first results goes through.
  let requests = 0;
  await page.route(LOADER, (route) =>
    requests++
      ? route.fulfill({
          contentType: "text/javascript",
          body: "window.ihtfyAds = { show: (box, key) => (window.__shown ??= []).push(key), adFree: async () => false };",
        })
      : route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 750 });
  await page.addInitScript(() => localStorage.setItem("ihtfy-ad-free", "expired"));
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await expect.poll(() => requests).toBe(1);
  await expect(page.locator('script[src="https://ihtfy.com/ads/v1.js"]')).toHaveCount(0);
  await expect(page.locator("html")).toHaveClass(/ad-free/);

  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator("html")).not.toHaveClass(/ad-free/);
  await expect(page.locator(".ad")).toBeVisible();
  await expect(page.locator(".ad p")).toHaveText("Advertisements");
  await expect.poll(() => page.evaluate(() => window.__shown?.length)).toBe(1);
});

/** Windows with room for no box: narrower than the box that would fit their height, or too short for the game above the smallest. */
const NO_ROOM = [
  [318, 640],
  [320, 480],
  [568, 280],
  [844, 390],
];

for (const [width, height] of NO_ROOM) {
  test(`at ${width}×${height} the results carry no ad, and the game keeps the whole screen`, async ({ page }) => {
    const loads = [];
    await page.route(LOADER, (route) => {
      loads.push(route.request().url());
      route.fulfill({ contentType: "text/javascript", body: "window.ihtfyAds = { show: (box, key) => (window.__shown ??= []).push(key) };" });
    });
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".deck .slot")).toHaveCount(1);
    await page.evaluate(HELPERS);
    await page.evaluate(() => window.__reveal());
    await expect(page.locator(".primary")).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(page.locator(".ad")).toHaveCount(0);
    expect(loads, "no box, so nothing asks for the loader").toEqual([]);
    const m = await page.evaluate(() => {
      const page_ = document.querySelector(".page");
      const next = document.querySelector(".primary").getBoundingClientRect();
      return { page: page_.clientHeight, scroll: page_.scrollHeight, app: document.querySelector(".app").getBoundingClientRect().height, next: next.bottom, view: innerHeight };
    });
    expect(m.app).toBe(m.page);
    expect(m.scroll).toBe(m.page);
    expect(m.next).toBeLessThanOrEqual(m.view);
  });
}

test("a turn of the phone that makes room during the results brings the box, with one ad", async ({ page }) => {
  await stubLoader(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".primary")).toBeVisible();
  await expect(page.locator(".ad")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".ad-box")).toHaveAttribute("data-ad-size", "300x250");
  await expect.poll(() => page.evaluate(() => window.__shown?.length)).toBe(1);
  const box = await page.locator(".ad-box").boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(844);

  // Back on its side, the box hides again; it asks for no second ad either way.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".ad")).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".ad")).toBeVisible();
  expect(await page.evaluate(() => window.__shown.length)).toBe(1);
});

test("a resize that changes width, height, and layout at once picks the box for the window it ends in", async ({ page }) => {
  await stubLoader(page);
  await page.setViewportSize({ width: 318, height: 640 });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".primary")).toBeVisible();
  await expect(page.locator(".ad")).toHaveCount(0);

  // The old width with the new height would take no box, and the new width with the old height a 320x100 one.
  await page.setViewportSize({ width: 640, height: 412 });
  await expect(page.locator(".ad-box")).toHaveAttribute("data-ad-size", "320x50");
  await expect(page.locator(".ad")).toBeVisible();
});

test("a bottom safe area deeper than the box's padding counts against the room for the box", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "safe-area insets are set through the Chromium debugging protocol");
  await stubLoader(page);
  await page.setViewportSize({ width: 390, height: 800 });
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__reveal());
  // 800 px takes the 300x250 box (the SCREENS test at 412×800); 34 px of safe area leaves the game too little above it.
  await expect(page.locator(".ad-box")).toHaveAttribute("data-ad-size", "320x100");
  await expect(page.locator(".primary")).toBeVisible();
  await page.waitForTimeout(1200);
  const [app, pad] = await page.evaluate(() => [
    document.querySelector(".app").getBoundingClientRect().height,
    getComputedStyle(document.querySelector(".ad")).paddingBottom,
  ]);
  expect(pad).toBe("34px");
  expect(app).toBeGreaterThanOrEqual(450);
});

/** Stand-in loader with full-screen break support; `__break` holds the active break. */
const withBreaks = (page) =>
  page.route(LOADER, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `(() => {
        const isBuyer = () => Boolean(localStorage.getItem("ihtfy-ad-free"));
        const hideForBuyer = () => {
          if (!isBuyer() || window.__hiding) return;
          window.__hiding = true;
          const sheet = new CSSStyleSheet();
          sheet.replaceSync("aside:has([data-ad-slot]) { display: none !important; }");
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        };
        hideForBuyer();
        window.ihtfyAds = {
          adFree: async () => isBuyer(),
          show(box, key) {
            hideForBuyer();
            if (isBuyer()) return;
            (window.__shown ??= []).push(key);
          },
          prepareBreaks(options) {
            if (isBuyer()) return;
            (window.__prepared ??= []).push(options);
          },
          breakReady: () => Boolean(window.__prepared?.length) && !window.__active && Boolean(window.__ready),
          adBreak(options) {
            window.__ready = false;
            window.__asked = (window.__asked ?? 0) + 1;
            window.__lastBreak = { type: options.type, name: options.name };
            if (isBuyer()) {
              window.__blockedBuyer = (window.__blockedBuyer ?? 0) + 1;
              return Promise.resolve(false);
            }
            window.__active = true;
            window.__adStarted = (window.__adStarted ?? 0) + 1;
            return new Promise((resolve) => {
              let done = false;
              const finish = (showed) => {
                if (done) return;
                done = true;
                window.__active = false;
                resolve(showed);
              };
              window.__break = {
                start() {
                  if (options.beforeAd() === false) {
                    finish(false);
                    return false;
                  }
                  return true;
                },
                end() {
                  document.getElementById("fake-ad")?.remove();
                  options.afterAd();
                  finish(true);
                },
                // A real full-screen ad lays its frame over the whole page, outside #app; an ad
                // blocker can then hide that frame.
                cover() {
                  const ad = document.createElement("div");
                  ad.id = "fake-ad";
                  Object.assign(ad.style, { position: "fixed", inset: "0", zIndex: "2147483647", background: "#000c" });
                  document.body.appendChild(ad);
                },
                hide() {
                  document.getElementById("fake-ad").style.display = "none";
                },
                none: () => finish(false),
                // A real full-screen ad adds #google_vignette to the address as it shows, and
                // steps Back off it with history.back() when it closes. That Back can land
                // before or after the ad says it ended.
                vignette() {
                  location.hash = "google_vignette";
                },
                async closeVignette(backFirst) {
                  const landed = new Promise((done) => addEventListener("popstate", done, { once: true }));
                  history.back();
                  if (backFirst) await landed;
                  options.afterAd();
                  finish(true);
                  await landed;
                },
              };
            });
          },
        };
      })();`,
    }),
  );

const breakDue = (page) => page.evaluate(() => (window.__ready = true));
const breakCall = (page, step) => page.evaluate((s) => window.__break[s](), step);

async function openForBreaks(page) {
  await withBreaks(page);
  await page.setViewportSize({ width: 390, height: 750 });
  await page.goto("/");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await page.evaluate(HELPERS);
}

test("a full-screen ad may come between two rounds, never on top of a results ad", async ({ page }) => {
  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__shown?.length)).toBe(1);
  expect(await page.evaluate(() => window.__prepared)).toEqual([{ sound: false }]);

  // A break that comes due while this screen's own ad is up waits for a later round.
  await breakDue(page);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();
  expect(await page.evaluate(() => window.__asked)).toBeUndefined();

  await page.evaluate(() => window.__reveal());
  const next = page.locator(".primary");
  await expect(next).toBeVisible();
  await expect(page.locator(".ad")).toHaveCount(0);
  expect(await page.evaluate(() => window.__shown.length)).toBe(1);

  await next.click();
  expect(await breakCall(page, "start")).toBe(true);
  await expect(next).not.toBeFocused();
  await expect(next).toBeVisible();
  // Shortcuts do not run behind the ad.
  await page.keyboard.press("s");
  expect(await page.evaluate(() => window.__game.sorted)).toBe(false);

  await breakCall(page, "end");
  await expect(page.locator(".challenge")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__game.phase)).toBe("play");
  expect(await page.evaluate(() => window.__asked)).toBe(1);
  expect(await page.evaluate(() => window.__lastBreak)).toEqual({ type: "next", name: "next-round" });
});

for (const backFirst of [false, true]) {
  test(`closing a full-screen ad that marked the address starts the next round (${backFirst ? "Back lands first" : "Back lands last"})`, async ({ page }) => {
    await openForBreaks(page);
    await page.evaluate(() => {
      window.__sameDoc = true;
      window.__reveal();
    });
    await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
    await page.locator(".primary").click();
    await expect(page.locator(".challenge")).toBeVisible();

    await breakDue(page);
    await page.evaluate(() => window.__reveal());
    await expect(page.locator(".ad")).toHaveCount(0);
    await page.locator(".primary").click();
    expect(await breakCall(page, "start")).toBe(true);
    await page.evaluate(() => window.__break.vignette());
    await expect(page).toHaveURL(/#google_vignette$/);
    await expect(page.locator(".primary")).toBeVisible();
    expect(await page.evaluate(() => window.__game.phase)).toBe("reveal");

    await page.evaluate((first) => window.__break.closeVignette(first), backFirst);
    await expect(page.locator(".challenge")).toBeVisible();
    await expect(page.locator(".deck .slot")).toHaveCount(1);
    await expect(page).not.toHaveURL(/#/);
    // Settling after the pop never leaves the new round or reloads the page.
    await page.waitForTimeout(300);
    await expect(page.locator(".challenge")).toBeVisible();
    await expect.poll(() => page.evaluate(() => ({ phase: window.__game.phase, sameDoc: window.__sameDoc }))).toEqual({
      phase: "play",
      sameDoc: true,
    });
  });
}

test("a leftover #google_vignette mark is dropped, so the next ad's close stays on this page", async ({ page }) => {
  await withBreaks(page);
  await page.setViewportSize({ width: 390, height: 750 });
  await page.goto("/#google_vignette");
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  await expect(page).not.toHaveURL(/#/);
  await page.evaluate(HELPERS);
  await page.evaluate(() => {
    window.__sameDoc = true;
    window.__reveal();
  });
  await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();

  await breakDue(page);
  await page.evaluate(() => window.__reveal());
  await page.locator(".primary").click();
  expect(await breakCall(page, "start")).toBe(true);
  await page.evaluate(() => window.__break.vignette());
  await expect(page).toHaveURL(/#google_vignette$/);
  await page.evaluate(() => window.__break.closeVignette(false));

  await expect(page.locator(".challenge")).toBeVisible();
  await expect(page).not.toHaveURL(/#/);
  await expect.poll(() => page.evaluate(() => ({ phase: window.__game.phase, sameDoc: window.__sameDoc }))).toEqual({
    phase: "play",
    sameDoc: true,
  });
});

test("a leftover #google_vignette mark on a path starting with // is dropped and the game still starts", async ({ page, baseURL }) => {
  await withBreaks(page);
  await page.goto(`${baseURL}//?from=old#google_vignette`);
  await expect(page.locator(".deck .slot")).toHaveCount(1);
  expect(new URL(page.url())).toMatchObject({ pathname: "//", search: "?from=old", hash: "" });
});

test("leaving the reveal before or during a full-screen ad starts no extra round", async ({ page }) => {
  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();

  // Leaving before beforeAd refuses the ad.
  await breakDue(page);
  await page.evaluate(() => window.__reveal());
  await page.locator(".primary").click();
  await page.evaluate(() => window.__game.newRound());
  await expect(page.locator(".challenge")).toBeVisible();
  expect(await breakCall(page, "start")).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__game.phase)).toBe("play");

  // Leaving while the ad is up skips starting another round when it ends.
  await breakDue(page);
  await page.evaluate(() => window.__reveal());
  await page.locator(".primary").click();
  expect(await breakCall(page, "start")).toBe(true);
  await page.evaluate(() => window.__game.newRound());
  await expect(page.locator(".challenge")).toBeVisible();
  const cardId = await page.evaluate(() => window.__game.line[0].id);
  await breakCall(page, "end");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => ({ phase: window.__game.phase, cardId: window.__game.line[0].id }))).toEqual({
    phase: "play",
    cardId,
  });
});

test("a buyer gets no full-screen ad when opening with a token", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ihtfy-ad-free", "x.y"));
  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad")).toBeHidden();
  await breakDue(page);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();

  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad")).toBeHidden();
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();
  expect(await page.evaluate(() => ({ prepared: window.__prepared, asked: window.__asked, started: window.__adStarted }))).toEqual({
    prepared: undefined,
    asked: undefined,
    started: undefined,
  });
});

test("someone who buys ad-free mid-game gets no full-screen ad and moves on to the next round", async ({ page }) => {
  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();

  await breakDue(page);
  await page.evaluate(() => localStorage.setItem("ihtfy-ad-free", "paid.token"));
  await page.evaluate(() => window.__reveal());
  await expect(page.locator(".ad")).toHaveCount(0);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();
  await expect(page).not.toHaveURL(/#/);
  expect(await page.evaluate(() => ({ blocked: window.__blockedBuyer, started: window.__adStarted }))).toEqual({
    blocked: 1,
    started: undefined,
  });
});

test("keyboard Tab, Enter, Space, and shortcuts after 2 s during a live ad break never focus or activate game buttons", async ({ page, browserName }) => {
  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();

  await breakDue(page);
  await page.evaluate(() => window.__reveal());
  await page.locator(".primary").click();
  expect(await breakCall(page, "start")).toBe(true);
  await breakCall(page, "cover");

  // Wait past AD_COVERS_MS (2000 ms) while the full-screen ad is still live.
  await page.waitForTimeout(2100);

  // Tabbing forward and backward must never focus any control inside #app, and Enter/Space must not activate buttons.
  for (const key of ["Tab", "Tab", "Tab", "Tab", "Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("#app")))).toBe(false);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    expect(await page.evaluate(() => ({ phase: window.__game.phase, sorted: window.__game.sorted }))).toEqual({
      phase: "reveal",
      sorted: false,
    });
    await expect(page.locator("dialog[open]")).toHaveCount(0);
  }

  // Even a direct keyboard click (detail === 0) on game buttons must not disarm the break or run them.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('#app button[aria-label="How to play"], #app .toggle button, #app .primary')) {
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
    }
  });
  expect(await page.evaluate(() => ({ phase: window.__game.phase, sorted: window.__game.sorted }))).toEqual({
    phase: "reveal",
    sorted: false,
  });
  await expect(page.locator("dialog[open]")).toHaveCount(0);

  // App keyboard shortcuts are still blocked, proving isBreaking() was not disarmed.
  await page.keyboard.press("s");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => ({ phase: window.__game.phase, sorted: window.__game.sorted }))).toEqual({
    phase: "reveal",
    sorted: false,
  });

  // An ad overlay button outside #app can still receive focus and keyboard activation.
  await page.evaluate(() => {
    const close = document.createElement("button");
    close.id = "ad-close";
    close.textContent = "Close ad";
    close.addEventListener("click", () => (window.__adClosed = Number(window.__adClosed ?? 0) + 1));
    document.getElementById("fake-ad").appendChild(close);
  });
  if (browserName === "chromium") {
    await page.keyboard.press("Tab");
    await expect(page.locator("#ad-close")).toBeFocused();
  } else {
    await page.locator("#ad-close").focus();
  }
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.__adClosed)).toBe(1);
  await page.evaluate(() => document.getElementById("ad-close")?.remove());

  // Normal ad completion still starts the next round and restores #app tab order.
  await breakCall(page, "end");
  await expect(page.locator(".challenge")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__game.phase)).toBe("play");
  expect(await page.evaluate(() => document.querySelectorAll('#app [tabindex="-1"]').length)).toBe(0);
});

test("a real pointer press on Sorted after 2 s still recovers if an ad blocker hides the ad", async ({ page, hasTouch }) => {
  const press = (locator) => (hasTouch ? locator.tap() : locator.click());

  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
  await press(page.locator(".primary"));
  await expect(page.locator(".challenge")).toBeVisible();

  await breakDue(page);
  await page.evaluate(() => window.__reveal());
  await press(page.locator(".primary"));
  expect(await breakCall(page, "start")).toBe(true);

  // Before AD_COVERS_MS (2000 ms), a pointer press inside #app is still swallowed.
  await press(page.locator(".toggle button", { hasText: "Sorted" }));
  expect(await page.evaluate(() => window.__game.sorted)).toBe(false);

  // After AD_COVERS_MS, a real pointer press on a button recovers and runs that button.
  await page.waitForTimeout(2100);
  await press(page.locator(".toggle button", { hasText: "Sorted" }));
  await expect.poll(() => page.evaluate(() => window.__game.sorted)).toBe(true);
  expect(await page.evaluate(() => document.querySelectorAll('#app [tabindex="-1"]').length)).toBe(0);

  // Keyboard shortcuts work again once recovered.
  await page.keyboard.press("s");
  expect(await page.evaluate(() => window.__game.sorted)).toBe(false);

  // Advancing via Next round works cleanly after recovery.
  await press(page.locator(".primary"));
  await expect(page.locator(".challenge")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__game.phase)).toBe("play");
});

test("a real pointer press on Next round after 2 s recovers and starts the next round if an ad blocker hides the ad", async ({ page, hasTouch }) => {
  const press = (locator) => (hasTouch ? locator.tap() : locator.click());

  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
  await press(page.locator(".primary"));
  await expect(page.locator(".challenge")).toBeVisible();

  await breakDue(page);
  await page.evaluate(() => window.__reveal());
  await press(page.locator(".primary"));
  expect(await breakCall(page, "start")).toBe(true);

  await page.waitForTimeout(2100);
  await press(page.locator(".primary"));
  await expect(page.locator(".challenge")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__game.phase)).toBe("play");
  expect(await page.evaluate(() => document.querySelectorAll('#app [tabindex="-1"]').length)).toBe(0);
});

test("a keyboard player gets the game back after 2 s if an ad blocker hides the ad, and the ad's late end moves nothing", async ({ page }) => {
  await openForBreaks(page);
  await page.evaluate(() => window.__reveal());
  await expect.poll(() => page.evaluate(() => window.__prepared?.length)).toBe(1);
  await page.locator(".primary").click();
  await expect(page.locator(".challenge")).toBeVisible();

  await breakDue(page);
  await page.evaluate(() => window.__reveal());
  await page.locator(".primary").click();
  expect(await breakCall(page, "start")).toBe(true);
  await breakCall(page, "cover");
  await breakCall(page, "hide");
  const state = () => page.evaluate(() => ({ phase: window.__game.phase, sorted: window.__game.sorted }));

  // In the first 2 s the game still takes no keys.
  await page.keyboard.press("s");
  expect(await state()).toEqual({ phase: "reveal", sorted: false });

  // After that, with nothing covering the game, the next key does its own work.
  await page.waitForTimeout(2100);
  await page.keyboard.press("s");
  expect(await state()).toEqual({ phase: "reveal", sorted: true });
  expect(await page.evaluate(() => document.querySelectorAll('#app [tabindex="-1"]').length)).toBe(0);
  // Tab starts after Next round, the last control, so it may first leave the page and wrap round.
  const inApp = () => page.evaluate(() => Boolean(document.activeElement?.closest("#app")));
  for (let i = 0; i < 3 && !(await inApp()); i++) await page.keyboard.press("Tab");
  expect(await inApp()).toBe(true);

  // The loader reporting the hidden ad's end later changes no screen.
  await breakCall(page, "end");
  await page.waitForTimeout(300);
  expect(await state()).toEqual({ phase: "reveal", sorted: true });

  // Next round works from the keyboard.
  await page.locator(".primary").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".challenge")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__game.phase)).toBe("play");
});
