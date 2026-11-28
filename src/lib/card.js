import { COLORS } from "./colors.js";
import { CARD_HEIGHT, CARD_PIXELS, CARD_WIDTH, drawCard } from "./draw-card.js";
import { randomSeed } from "./rng.js";

export { CARD_HEIGHT, CARD_PIXELS, CARD_WIDTH };

let nextId = 1;

function makeCanvas(width, height) {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function toUrl(canvas) {
  if (canvas.convertToBlob) {
    return URL.createObjectURL(await canvas.convertToBlob({ type: "image/png" }));
  }
  return canvas.toDataURL("image/png");
}

/** The fallback: draw on this thread. */
async function renderHere(seed) {
  const canvas = makeCanvas(CARD_WIDTH, CARD_HEIGHT);
  const counts = drawCard(canvas.getContext("2d", { willReadFrequently: true }), seed);
  return { counts, src: await toUrl(canvas) };
}

// The worker draws and encodes, so a card never holds up a tap or a frame.
// undefined: not started yet; null: unusable here, or failed to start.
let worker;
let nextJob = 1;
const jobs = new Map();
// A worker script that never arrives fires no error, so the worker gets this long to answer its first card.
const FIRST_REPLY_MS = 10000;

function openWorker() {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return null;
  const opened = new Worker(new URL("./card.worker.js", import.meta.url), { type: "module" });
  const giveUp = () => {
    clearTimeout(deadline);
    worker = null;
    opened.terminate();
    const stranded = [...jobs.values()];
    jobs.clear();
    for (const { seed, resolve } of stranded) resolve(renderHere(seed));
  };
  const deadline = setTimeout(giveUp, FIRST_REPLY_MS);
  opened.addEventListener("error", giveUp);
  opened.addEventListener("message", ({ data: { job, counts, blob } }) => {
    clearTimeout(deadline);
    const { seed, resolve } = jobs.get(job);
    jobs.delete(job);
    // No blob: the worker drew the card but could not encode it.
    resolve(blob ? { counts, src: URL.createObjectURL(blob) } : renderHere(seed));
  });
  return opened;
}

function render(seed) {
  if (worker === undefined) {
    try {
      worker = openWorker();
    } catch {
      worker = null; // For example, a content security policy that blocks workers.
    }
  }
  if (!worker) return renderHere(seed);
  return new Promise((resolve) => {
    const job = nextJob++;
    jobs.set(job, { seed, resolve });
    worker.postMessage({ job, seed });
  });
}

/** Render a card from a seed. Returns its image URL and exact pixel counts. */
export async function createCard(seed = randomSeed()) {
  const id = nextId++;
  const { counts, src } = await render(seed);
  return { id, seed, src, counts };
}

export const percent = (count) => (100 * count) / CARD_PIXELS;

// One decimal, in the browser's own locale: "47.3%" in US English, "47,3 %" in French.
const percentFormat = new Intl.NumberFormat(undefined, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const formatPercent = (count) => percentFormat.format(count / CARD_PIXELS);

export { COLORS };
