// @ts-nocheck -- existing strict-lint exception, tracked in #59
// The ad under the revealed line comes from the shared IHTFY loader, which
// ihtfy.com serves for all the games (its source is in the IHTFY/com.ihtfy
// repo). Nothing ad-related loads before the first challenge: the loader
// arrives then, and AdSense after it at browser idle. A visitor who may have
// bought ad-free gets the loader at startup instead (loadForBuyer), so it can
// hide the ad before it shows.
const LOADER = import.meta.env.VITE_ADS_LOADER || "https://ihtfy.com/ads/v1.js";

// The shared 300×250 display unit for the games' result screens.
export const AD_SLOT = "6470163205";

/** Boxes the results screen may use, tallest first, as `data-ad-size` and pixels. */
export const AD_SIZES = [
  { name: "300x250", width: 300, height: 250 },
  { name: "320x100", width: 320, height: 100 },
  { name: "320x50", width: 320, height: 50 },
];

/** Space the ad's aside takes besides the box: Privacy link, label, the 50px clearances, and AD_PAD under the box. */
export const AD_CHROME = 88;

/** The padding under the box. A phone's bottom safe area (`--safe-bottom` in app.css) replaces it when larger. */
export const AD_PAD = 12;

/** The least height the board, cards, and Next round button need to stay readable. */
export const MIN_GAME_HEIGHT = 450;

/** The same in landscape, where the hand stands beside the line instead of under it: the cards come out as large as at the portrait minimum. */
export const MIN_LANDSCAPE_GAME_HEIGHT = 270;

/**
 * Whether the results ad is on the page in `phase`, given whether it was just before.
 * Only the results screen carries one, never the play screen, where a phone is mid-game,
 * and never when a full-screen ad may follow Next round (one ad at a time).
 * It stays through "loading" so the page doesn't resize while the next round's cards arrive.
 */
export const showsAd = (phase, was = false, breakNext = false) =>
  (phase === "reveal" && !breakNext) || (phase === "loading" && was);

/** Windows where the ad stands to the right of the game instead of below it (App.svelte's CSS repeats this query). */
export const SIDE_LAYOUT = "(min-aspect-ratio: 5/4) and (min-width: 1000px) and (min-height: 400px)";

/** Windows where the hand stands beside the line (App.svelte's CSS repeats this query). */
export const LANDSCAPE_LAYOUT = "(min-aspect-ratio: 5/4)";

/**
 * Whether `size` has room in a viewport: no wider than the page, and the game keeps its least height above it.
 * `inset` is the bottom safe area in px. Beside the game, the full height is the game's, and the biggest box fits the least window that layout has.
 */
export const adFits = (size, { width, height, side = false, landscape = false, inset = 0 }) =>
  side ||
  (width >= size.width &&
    height - AD_CHROME - Math.max(0, inset - AD_PAD) - size.height >= (landscape ? MIN_LANDSCAPE_GAME_HEIGHT : MIN_GAME_HEIGHT));

/** The tallest box with room in the viewport, or null when none has: that results screen carries no ad. */
export const adSizeFor = (viewport) => AD_SIZES.find((size) => adFits(size, viewport)) ?? null;

let loader = null;

const load = () =>
  (loader ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = LOADER;
    script.addEventListener("load", resolve);
    script.addEventListener("error", () => {
      script.remove();
      loader = null;
      reject(new Error("The ad loader did not load"));
    });
    document.head.appendChild(script);
  }));

// Set while the head script in index.html hides the box for a token the loader has yet to check.
let unchecked = false;

/** Has the loader, now on the page, check the token; one it rejects gets the box back. */
async function checkToken() {
  if (!unchecked) return;
  unchecked = false;
  try {
    if (!(await window.ihtfyAds.adFree())) document.documentElement.classList.remove("ad-free");
  } catch {
    // A check that fails leaves the box hidden, as the head script set it.
  }
}

/** Loads the loader now if this browser holds an ad-free token; the loader checks it. */
export function loadForBuyer() {
  let found = false;
  try {
    found = !!localStorage.getItem("ihtfy-ad-free");
  } catch {
    // Storage off: the cookie may still hold the token.
  }
  try {
    found ||= /(?:^|;\s*)ihtfy-ad-free=/.test(document.cookie);
  } catch {
    // A sandboxed frame may not read cookies.
  }
  if (!found) return;
  unchecked = true;
  // If this load fails, the token is checked when a later one succeeds (showAd).
  load().then(checkToken, () => {});
}

/** Fills `box` with an ad for the game over named `key`; offline or on failure it stays empty. */
export function showAd(box, key) {
  if (!navigator.onLine) return;
  load().then(
    () => {
      checkToken();
      // A blocker can answer with an empty script.
      if (!box.isConnected || !window.ihtfyAds?.show) return;
      // First, since AdSense must load with what a full-screen ad needs. Optics has no sound.
      window.ihtfyAds.prepareBreaks?.({ sound: false });
      window.ihtfyAds.show(box, key);
    },
    () => {},
  );
}

// Full-screen ads between rounds. The loader keeps them at least three minutes
// apart, the first three minutes after this tab's first ad, and shows none to a buyer.

/** Whether a full-screen ad may come before the next round. */
export const breakDue = () => window.ihtfyAds?.breakReady?.() ?? false;

// An ad blocker can hide the ad once it has started, leaving the game in view and waiting, and
// the loader then never hears that the ad ended. A pointer press of a game button this long after
// the start shows that; so does a key press while nothing outside #app is on top of the page.
const AD_COVERS_MS = 2000;

/** Whether something outside #app, such as the full-screen ad, is on top of the middle of the page. */
const covered = () => {
  const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  return Boolean(el) && el !== document.body && el !== document.documentElement && !el.closest("#app");
};
let onBreak = false;

/** Whether a full-screen ad break is waiting to start or showing. */
export const isBreaking = () => onBreak;

/**
 * Shows a full-screen ad, if one is ready, and then calls `go`; with none it calls it at once.
 * `pause` runs as the ad starts and `resume` as it ends. If the player has left by then
 * (`here` is false), the ad is refused, or `go` is skipped. Until the ad covers the game, the
 * game takes no clicks, and keyboard focus and presses never reach `#app` while the break is
 * live. If it turns out not to cover the game, the next pointer press on a button, or the next
 * key press, ends the wait and does its own work instead of `go`.
 */
export function breakThen({ here, pause, resume, go }) {
  if (onBreak) return;
  if (!breakDue() || !window.ihtfyAds?.adBreak) return go();
  onBreak = true;
  let over = false;
  let started;
  const untabbed = [];
  const blurApp = () => {
    if (document.activeElement?.closest?.("#app")) document.activeElement.blur();
  };
  const end = (moveOn = true) => {
    if (over) return;
    over = true;
    onBreak = false;
    window.removeEventListener("click", onClick, { capture: true });
    window.removeEventListener("focusin", onFocusIn, { capture: true });
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    for (const [el, prev] of untabbed) {
      if (prev === null) el.removeAttribute("tabindex");
      else el.setAttribute("tabindex", prev);
    }
    untabbed.length = 0;
    if (started !== undefined) resume?.();
    if (moveOn && here()) go();
  };
  const onClick = (event) => {
    const target = event.target;
    if (!target?.closest?.("#app")) return;
    // The player left this screen while Google was answering: no ad will start.
    if (started === undefined && !here()) return;
    // Only a real pointer click (`detail > 0`) proves no full-screen ad covers the game;
    // keyboard activation (`detail === 0`) passes straight through an overlay to `#app`.
    if (started === undefined || performance.now() - started < AD_COVERS_MS || !(event.detail > 0)) {
      event.stopPropagation();
      event.preventDefault();
    } else if (target.closest("button")) end(false);
  };
  const onFocusIn = (event) => {
    const target = event.target;
    if (!target?.closest?.("#app")) return;
    if (started === undefined && !here()) return;
    target.blur?.();
  };
  // Keyboard players have no press that reaches #app, so look for the ad instead. Ending here,
  // before the key's own handling, lets that key work: Tab moves into the game, a shortcut runs.
  const onKeyDown = () => {
    if (started === undefined || performance.now() - started < AD_COVERS_MS || covered()) return;
    end(false);
  };
  window.addEventListener("click", onClick, { capture: true });
  window.addEventListener("focusin", onFocusIn, { capture: true });
  window.addEventListener("keydown", onKeyDown, { capture: true });
  if (here()) blurApp();
  window.ihtfyAds
    .adBreak({
      type: "next",
      name: "next-round",
      beforeAd() {
        if (over || !here()) return false;
        started = performance.now();
        blurApp();
        const app = document.getElementById?.("app");
        if (app) {
          for (const el of app.querySelectorAll("*")) {
            const prev = el.getAttribute("tabindex");
            if (prev === "-1") continue;
            // Include scrollable containers too: Chromium puts overflowing elements in Tab order.
            if (el.tabIndex >= 0 || (prev === null && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight))) {
              untabbed.push([el, prev]);
              el.setAttribute("tabindex", "-1");
            }
          }
        }
        pause?.();
      },
      afterAd: () => end(),
    })
    .then(
      () => end(),
      () => end(),
    );
}
