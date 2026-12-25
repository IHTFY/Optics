// @ts-nocheck -- existing strict-lint exception, tracked in #59
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let added;
let shown;
let storage;
let cookie;
let events;
let now;

async function loadAds() {
  vi.resetModules();
  return import("./ads.js");
}

const tick = () => new Promise((resolve) => setTimeout(resolve));
// Stands in for a box in the page; `isConnected` flips when it is removed.
const box = () => ({ isConnected: true });

beforeEach(() => {
  added = [];
  storage = {};
  cookie = "";
  shown = [];
  events = new EventTarget();
  now = 0;
  // Record script tags instead of fetching them.
  vi.stubGlobal("localStorage", { getItem: (key) => storage[key] ?? null });
  vi.stubGlobal("document", {
    get cookie() {
      return cookie;
    },
    createElement: () => {
      const listeners = {};
      return {
        addEventListener: (name, fn) => (listeners[name] = fn),
        dispatch: (name) => listeners[name](),
        remove() {},
      };
    },
    head: { appendChild: (el) => added.push(el) },
  });
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("window", {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    ihtfyAds: { show: (b, key) => shown.push([b, key]) },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("showsAd", () => {
  it("is true on the results screen", async () => {
    const { showsAd } = await loadAds();
    expect(showsAd("reveal")).toBe(true);
    expect(showsAd("reveal", true)).toBe(true);
  });

  it("is never true on the play screen, even right after results", async () => {
    const { showsAd } = await loadAds();
    expect(showsAd("play")).toBe(false);
    expect(showsAd("play", true)).toBe(false);
    expect(showsAd(undefined, true)).toBe(false);
  });

  it("holds through loading only when results were showing, so startup has no ad", async () => {
    const { showsAd } = await loadAds();
    expect(showsAd("loading", true)).toBe(true);
    expect(showsAd("loading", false)).toBe(false);
  });

  it("is false on the results screen when a full-screen ad may follow", async () => {
    const { showsAd } = await loadAds();
    expect(showsAd("reveal", false, true)).toBe(false);
    expect(showsAd("reveal", true, true)).toBe(false);
    expect(showsAd("reveal", false, false)).toBe(true);
  });
});

describe("adSizeFor", () => {
  it.each([
    [800, "300x250"],
    [915, "300x250"],
    [750, "320x100"],
    [640, "320x100"],
    [588, "320x50"],
  ])("a 360 px wide, %i px tall screen gets a %s box", async (height, name) => {
    const { adSizeFor } = await loadAds();
    expect(adSizeFor({ width: 360, height }).name).toBe(name);
  });

  it.each([
    [360, 587],
    [320, 480],
    [360, 300],
  ])("a %i×%i screen is too short for any box under the game, so it gets none", async (width, height) => {
    const { adSizeFor } = await loadAds();
    expect(adSizeFor({ width, height })).toBeNull();
  });

  it("gives no box wider than the screen", async () => {
    const { adSizeFor } = await loadAds();
    // 318 px is narrower than both 320 px boxes, and 640 px is too short for the 300 px one.
    expect(adSizeFor({ width: 318, height: 640 })).toBeNull();
    expect(adSizeFor({ width: 318, height: 800 }).name).toBe("300x250");
    expect(adSizeFor({ width: 299, height: 800 })).toBeNull();
  });

  it("gives a phone on its side the smallest box only while the game keeps its landscape height", async () => {
    const { adSizeFor } = await loadAds();
    expect(adSizeFor({ width: 800, height: 412, landscape: true }).name).toBe("320x50");
    expect(adSizeFor({ width: 568, height: 280, landscape: true })).toBeNull();
    expect(adSizeFor({ width: 844, height: 390, landscape: true })).toBeNull();
  });

  it("gives the 300x250 box beside the game on a wide window, whatever its height", async () => {
    const { AD_CHROME, AD_SIZES, adSizeFor } = await loadAds();
    expect(adSizeFor({ width: 1000, height: 400, side: true, landscape: true })).toBe(AD_SIZES[0]);
    expect(adSizeFor({ width: 1280, height: 720, side: true, landscape: true }).name).toBe("300x250");
    // It stands on its own column: label, links, and box fit the shortest window that uses it.
    expect(AD_CHROME + AD_SIZES[0].height).toBeLessThanOrEqual(400);
  });

  it("counts a bottom safe area deeper than the padding under the box", async () => {
    const { adSizeFor } = await loadAds();
    // 800 − 88 − 250 leaves the game 462 px; a 34 px safe area takes 22 px more than the 12 px padding.
    expect(adSizeFor({ width: 390, height: 800 }).name).toBe("300x250");
    expect(adSizeFor({ width: 390, height: 800, inset: 12 }).name).toBe("300x250");
    expect(adSizeFor({ width: 390, height: 800, inset: 34 }).name).toBe("320x100");
    expect(adSizeFor({ width: 360, height: 600, inset: 34 })).toBeNull();
    expect(adSizeFor({ width: 1000, height: 400, side: true, inset: 34 }).name).toBe("300x250");
  });

  it("leaves the game its minimum height under any box it picks", async () => {
    const { AD_CHROME, MIN_GAME_HEIGHT, MIN_LANDSCAPE_GAME_HEIGHT, adSizeFor } = await loadAds();
    for (let height = 200; height <= 1200; height += 10) {
      const size = adSizeFor({ width: 360, height });
      if (size) expect(height - AD_CHROME - size.height).toBeGreaterThanOrEqual(MIN_GAME_HEIGHT);
      const turned = adSizeFor({ width: 900, height, landscape: true });
      if (turned) expect(height - AD_CHROME - turned.height).toBeGreaterThanOrEqual(MIN_LANDSCAPE_GAME_HEIGHT);
    }
  });

  it("only picks sizes the shared loader accepts", async () => {
    const { AD_SIZES } = await loadAds();
    const accepted = ["300x250", "320x50", "320x100", "160x600", "300x600", "728x90"];
    for (const size of AD_SIZES) {
      expect(accepted).toContain(size.name);
      expect(size.name).toBe(`${size.width}x${size.height}`);
    }
  });
});

describe("adFits", () => {
  it("keeps a box the window has room for and drops a taller one", async () => {
    const { AD_SIZES, adFits } = await loadAds();
    const [tall, middle, small] = AD_SIZES;
    // 750 px allows the 320x100 box.
    expect(adFits(tall, { width: 360, height: 750 })).toBe(false);
    expect(adFits(middle, { width: 360, height: 750 })).toBe(true);
    expect(adFits(small, { width: 360, height: 750 })).toBe(true);
    // 412 px (a phone turned on its side) allows only the smallest box.
    expect(adFits(tall, { width: 800, height: 412, landscape: true })).toBe(false);
    expect(adFits(middle, { width: 800, height: 412, landscape: true })).toBe(false);
    expect(adFits(small, { width: 800, height: 412, landscape: true })).toBe(true);
  });

  it("drops every box when the window has room for none", async () => {
    const { AD_SIZES, adFits } = await loadAds();
    for (const size of AD_SIZES) {
      expect(adFits(size, { width: 568, height: 280, landscape: true })).toBe(false);
      expect(adFits(size, { width: 360, height: 480 })).toBe(false);
    }
  });

  it("drops a box wider than the window", async () => {
    const { AD_SIZES, adFits } = await loadAds();
    const [tall, middle] = AD_SIZES;
    expect(adFits(middle, { width: 318, height: 800 })).toBe(false);
    expect(adFits(tall, { width: 318, height: 800 })).toBe(true);
  });

  it("keeps any box beside the game, where the window always gives the biggest", async () => {
    const { AD_SIZES, adFits } = await loadAds();
    for (const size of AD_SIZES) expect(adFits(size, { width: 1000, height: 400, side: true, landscape: true })).toBe(true);
  });
});

describe("showAd", () => {
  it("loads the shared loader once, then hands it each box", async () => {
    const { showAd } = await loadAds();
    const a = box();
    showAd(a, "a");
    showAd(a, "b");
    expect(added).toHaveLength(1);
    expect(added[0].src).toBe("https://ihtfy.com/ads/v1.js");
    added[0].dispatch("load");
    await tick();
    expect(shown).toEqual([
      [a, "a"],
      [a, "b"],
    ]);
  });

  it("skips a box that left the page before the loader arrived", async () => {
    const { showAd } = await loadAds();
    const gone = box();
    const back = box();
    showAd(gone, "a");
    gone.isConnected = false;
    showAd(back, "a");
    added[0].dispatch("load");
    await tick();
    expect(shown).toEqual([[back, "a"]]);
  });

  it("loads nothing offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const { showAd } = await loadAds();
    showAd(box(), "a");
    expect(added).toHaveLength(0);
  });

  it("stays quiet when the loader fails, and tries again on the next game over", async () => {
    const { showAd } = await loadAds();
    showAd(box(), "a");
    added[0].dispatch("error");
    await tick();
    expect(shown).toEqual([]);
    showAd(box(), "b");
    expect(added).toHaveLength(2);
  });
});

describe("loadForBuyer", () => {
  it("loads nothing for a visitor without an ad-free token", async () => {
    const { loadForBuyer } = await loadAds();
    loadForBuyer();
    expect(added).toHaveLength(0);
  });

  it("loads the loader at startup when localStorage holds a token, and showAd reuses it", async () => {
    storage["ihtfy-ad-free"] = "x.y.z";
    const { loadForBuyer, showAd } = await loadAds();
    loadForBuyer();
    expect(added).toHaveLength(1);
    expect(added[0].src).toBe("https://ihtfy.com/ads/v1.js");
    showAd(box(), "a");
    expect(added).toHaveLength(1);
  });

  it("loads the loader at startup when only the cookie holds a token", async () => {
    cookie = "a=1; ihtfy-ad-free=x.y.z";
    const { loadForBuyer } = await loadAds();
    loadForBuyer();
    expect(added).toHaveLength(1);
  });

  it("has the loader check the token when a later load succeeds after the startup load failed", async () => {
    storage["ihtfy-ad-free"] = "expired";
    const classes = new Set(["ad-free"]);
    document.documentElement = { classList: { remove: (name) => classes.delete(name) } };
    let checks = 0;
    window.ihtfyAds.adFree = async () => {
      checks++;
      return false;
    };
    const { loadForBuyer, showAd } = await loadAds();
    loadForBuyer();
    added[0].dispatch("error");
    await tick();
    expect(classes.has("ad-free")).toBe(true);

    const a = box();
    showAd(a, "a");
    added[1].dispatch("load");
    await tick();
    expect(checks).toBe(1);
    expect(classes.has("ad-free")).toBe(false);
    expect(shown).toEqual([[a, "a"]]);

    // Checked once: later results only ask for their ad.
    showAd(a, "b");
    await tick();
    expect(checks).toBe(1);
  });

  it("keeps the box hidden when the later check accepts the token", async () => {
    storage["ihtfy-ad-free"] = "x.y.z";
    const classes = new Set(["ad-free"]);
    document.documentElement = { classList: { remove: (name) => classes.delete(name) } };
    window.ihtfyAds.adFree = async () => true;
    const { loadForBuyer, showAd } = await loadAds();
    loadForBuyer();
    added[0].dispatch("error");
    await tick();
    showAd(box(), "a");
    added[1].dispatch("load");
    await tick();
    expect(classes.has("ad-free")).toBe(true);
  });

  it("leaves the box hidden, with no unhandled error, when the check itself fails", async () => {
    storage["ihtfy-ad-free"] = "x.y.z";
    const classes = new Set(["ad-free"]);
    document.documentElement = { classList: { remove: (name) => classes.delete(name) } };
    window.ihtfyAds.adFree = () => Promise.reject(new Error("no cookies in this frame"));
    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    const { loadForBuyer, showAd } = await loadAds();
    loadForBuyer();
    added[0].dispatch("error");
    await tick();
    const a = box();
    showAd(a, "a");
    added[1].dispatch("load");
    await tick();
    process.off("unhandledRejection", onUnhandled);
    expect(unhandled).toEqual([]);
    expect(classes.has("ad-free")).toBe(true);
    expect(shown).toEqual([[a, "a"]]);
  });

  it("still starts when the cookie cannot be read", async () => {
    Object.defineProperty(document, "cookie", {
      get() {
        throw new Error("SecurityError");
      },
    });
    const { loadForBuyer } = await loadAds();
    expect(() => loadForBuyer()).not.toThrow();
    expect(added).toHaveLength(0);
  });
});

/** A loader with break support, recording the calls; `ask` holds the last break asked for. */
function breakLoader({ ready = true } = {}) {
  const ads = { calls: [], ready, ask: null, finish: null };
  window.ihtfyAds = {
    show: (_, key) => ads.calls.push(key),
    prepareBreaks: (options) => ads.calls.push(options),
    breakReady: () => ads.ready,
    adBreak: (options) => {
      ads.ask = options;
      return new Promise((resolve) => (ads.finish = resolve));
    },
  };
  return ads;
}

/** A game that records what a break does to it. */
const fakeGame = () => {
  const log = [];
  return {
    log,
    here: () => true,
    pause: () => log.push("pause"),
    resume: () => log.push("resume"),
    go: () => log.push("go"),
  };
};

/** A click inside or outside `#app`; true when the game received it. */
function click({ inApp = true, button = true, detail = 1 } = {}) {
  const event = new Event("click", { cancelable: true });
  const target = {
    closest: (selector) => {
      if (selector === "#app") return inApp ? {} : null;
      if (selector === "button") return button ? {} : null;
      return null;
    },
  };
  Object.defineProperty(event, "target", { value: target });
  Object.defineProperty(event, "detail", { value: detail });
  let received = true;
  event.stopPropagation = () => (received = false);
  events.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(!received);
  return received;
}

/** A key press while `top` is the element at the middle of the page. */
function keyDown(top) {
  document.elementFromPoint = (x, y) => {
    expect([x, y]).toEqual([200, 400]);
    return top;
  };
  window.innerWidth = 400;
  window.innerHeight = 800;
  events.dispatchEvent(new Event("keydown"));
}

/** A focusin inside or outside `#app`; true when the break blurred it. */
function focusIn({ inApp = true } = {}) {
  const event = new Event("focusin");
  let blurred = false;
  const target = {
    closest: (selector) => (selector === "#app" && inApp ? {} : null),
    blur: () => (blurred = true),
  };
  Object.defineProperty(event, "target", { value: target });
  events.dispatchEvent(event);
  return blurred;
}

/**
 * Minimal fake DOM element for tabindex save/restore tests.
 * @param {string | null} [tabindex]
 */
function fakeControl(tabindex = null, { tabIndex, scrollable = false } = {}) {
  let attr = tabindex;
  return {
    get tabIndex() {
      if (attr !== null) return Number(attr);
      return tabIndex ?? 0;
    },
    scrollWidth: scrollable ? 400 : 100,
    clientWidth: 100,
    scrollHeight: 100,
    clientHeight: 100,
    getAttribute: (name) => (name === "tabindex" ? attr : null),
    setAttribute: (name, value) => {
      if (name === "tabindex") attr = String(value);
    },
    removeAttribute: (name) => {
      if (name === "tabindex") attr = null;
    },
  };
}

describe("full-screen ad breaks", () => {
  it("prepares full-screen ads before the first box is shown, with sound off", async () => {
    const ads = breakLoader();
    const { showAd } = await loadAds();
    showAd(box(), "a");
    added[0].dispatch("load");
    await tick();
    expect(ads.calls).toEqual([{ sound: false }, "a"]);
  });

  it("does not prepare full-screen ads during a buyer's startup load", async () => {
    const ads = breakLoader();
    storage["ihtfy-ad-free"] = "token";
    const { loadForBuyer } = await loadAds();
    loadForBuyer();
    added[0].dispatch("load");
    await tick();
    expect(ads.calls).toEqual([]);
  });

  it("ignores a blocker that answers with an empty loader", async () => {
    window.ihtfyAds = undefined;
    const { showAd, breakDue } = await loadAds();
    showAd(box(), "a");
    added[0].dispatch("load");
    await tick();
    expect(breakDue()).toBe(false);
  });

  it("starts the next round at once with no loader, an older one, or no ad ready", async () => {
    const { breakDue, breakThen } = await loadAds();
    for (const stub of [undefined, { show() {} }, { breakReady: () => false }, { breakReady: () => true }]) {
      window.ihtfyAds = stub;
      const g = fakeGame();
      breakThen(g);
      expect(g.log).toEqual(["go"]);
    }
    window.ihtfyAds = { breakReady: () => false };
    expect(breakDue()).toBe(false);
  });

  it("pauses the game, ignores extra calls, then resumes and goes on once", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    const g = fakeGame();
    breakThen(g);
    breakThen(g);
    expect(isBreaking()).toBe(true);
    expect(ads.ask.type).toBe("next");
    expect(ads.ask.name).toBe("next-round");
    expect(g.log).toEqual([]);
    ads.ask.beforeAd();
    expect(g.log).toEqual(["pause"]);
    ads.ask.afterAd();
    ads.finish?.(true);
    await tick();
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual(["pause", "resume", "go"]);
  });

  it("goes on without pausing when the break shows no ad (such as a mid-game buyer)", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    const g = fakeGame();
    breakThen(g);
    ads.finish?.(false);
    await tick();
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual(["go"]);
  });

  it("recovers cleanly if adBreak rejects", async () => {
    const { breakThen, isBreaking } = await loadAds();
    window.ihtfyAds = {
      breakReady: () => true,
      adBreak: () => Promise.reject(new Error("boom")),
    };
    const g = fakeGame();
    breakThen(g);
    await tick();
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual(["go"]);
  });

  it("lets clicks outside #app through, and recovers on a later button press if the ad does not cover the game", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    const g = fakeGame();
    now = 5000;
    breakThen(g);
    expect(click({ inApp: false })).toBe(true);
    expect(click()).toBe(false);
    ads.ask.beforeAd();
    now = 6900;
    expect(click()).toBe(false);
    now = 7000;
    click({ button: false });
    expect(isBreaking()).toBe(true);
    expect(g.log).toEqual(["pause"]);
    expect(click({ button: true })).toBe(true);
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual(["pause", "resume"]);
    ads.ask.afterAd();
    ads.finish?.(true);
    await tick();
    expect(g.log).toEqual(["pause", "resume"]);
    ads.ready = false;
    breakThen(g);
    expect(g.log).toEqual(["pause", "resume", "go"]);
  });

  it("blocks keyboard clicks inside #app even after 2 s without ending the break, while keeping pointer recovery", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    const g = fakeGame();
    now = 5000;
    breakThen(g);
    ads.ask.beforeAd();
    now = 8000;

    // Keyboard activation (detail === 0) on a button or link in #app must stay blocked.
    expect(click({ inApp: true, button: true, detail: 0 })).toBe(false);
    expect(click({ inApp: true, button: false, detail: 0 })).toBe(false);
    expect(isBreaking()).toBe(true);
    expect(g.log).toEqual(["pause"]);

    // Keyboard activation outside #app (such as the ad's own Close button) still goes through.
    expect(click({ inApp: false, button: true, detail: 0 })).toBe(true);
    expect(isBreaking()).toBe(true);

    // A real pointer click (detail > 0) on a button inside #app still recovers.
    expect(click({ inApp: true, button: true, detail: 1 })).toBe(true);
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual(["pause", "resume"]);
  });

  it("gives keyboard players the game back on a key press after 2 s if nothing covers it", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    const controls = [fakeControl(null)];
    const app = { querySelectorAll: () => controls };
    document.getElementById = (id) => (id === "app" ? app : null);
    const ad = { closest: () => null };
    const game = { closest: (selector) => (selector === "#app" ? {} : null) };
    const g = fakeGame();
    now = 5000;
    breakThen(g);

    // Before the ad starts, and in its first 2 s, a key press changes nothing.
    keyDown(game);
    ads.ask.beforeAd();
    now = 6900;
    keyDown(game);
    expect(isBreaking()).toBe(true);
    expect(controls[0].getAttribute("tabindex")).toBe("-1");

    // While the ad is on top of the page, key presses stay blocked.
    now = 9000;
    keyDown(ad);
    expect(isBreaking()).toBe(true);
    expect(g.log).toEqual(["pause"]);

    // With the ad hidden, the next key press ends the break without starting a round.
    keyDown(game);
    expect(isBreaking()).toBe(false);
    expect(controls[0].getAttribute("tabindex")).toBeNull();
    expect(g.log).toEqual(["pause", "resume"]);

    // An ad that reports its end later moves nothing.
    ads.ask.afterAd();
    ads.finish?.(true);
    await tick();
    expect(g.log).toEqual(["pause", "resume"]);
  });

  it("treats a press on the empty page around #app as uncovered", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    document.getElementById = () => null;
    document.body = { closest: () => null };
    const g = fakeGame();
    breakThen(g);
    ads.ask.beforeAd();
    now = 2000;
    keyDown(document.body);
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual(["pause", "resume"]);
  });

  it("blurs focus inside #app and removes #app controls from tab order until the break ends", async () => {
    const ads = breakLoader();
    const { breakThen } = await loadAds();
    let activeBlurred = false;
    const controls = [
      fakeControl(null),
      fakeControl("0"),
      fakeControl("-1"),
      fakeControl(null, { tabIndex: -1, scrollable: true }),
      fakeControl(null, { tabIndex: -1, scrollable: false }),
    ];
    document.activeElement = {
      closest: (selector) => (selector === "#app" ? {} : null),
      blur: () => (activeBlurred = true),
    };
    const app = { querySelectorAll: () => controls };
    document.getElementById = (id) => (id === "app" ? app : null);

    const g = fakeGame();
    breakThen(g);
    expect(activeBlurred).toBe(true);
    expect(focusIn({ inApp: true })).toBe(true);
    expect(focusIn({ inApp: false })).toBe(false);

    ads.ask.beforeAd();
    expect(controls.map((el) => el.getAttribute("tabindex"))).toEqual(["-1", "-1", "-1", "-1", null]);
    expect(focusIn({ inApp: true })).toBe(true);

    ads.ask.afterAd();
    ads.finish?.(true);
    await tick();
    expect(controls.map((el) => el.getAttribute("tabindex"))).toEqual([null, "0", "-1", null, null]);
    expect(focusIn({ inApp: true })).toBe(false);
  });

  it("refuses the ad when the player left before it started", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    const g = { ...fakeGame(), here: () => false };
    breakThen(g);
    expect(click()).toBe(true);
    expect(focusIn({ inApp: true })).toBe(false);
    expect(ads.ask.beforeAd()).toBe(false);
    ads.finish?.(false);
    await tick();
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual([]);
    expect(click()).toBe(true);
  });

  it("resumes without starting a new round if the player left while the ad was showing", async () => {
    const ads = breakLoader();
    const { breakThen, isBreaking } = await loadAds();
    let onScreen = true;
    const g = { ...fakeGame(), here: () => onScreen };
    breakThen(g);
    ads.ask.beforeAd();
    onScreen = false;
    ads.ask.afterAd();
    ads.finish?.(true);
    await tick();
    expect(isBreaking()).toBe(false);
    expect(g.log).toEqual(["pause", "resume"]);
  });
});
