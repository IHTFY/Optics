import { CARD_HEIGHT, CARD_WIDTH, drawCard } from "./draw-card.js";

// A worker that can't draw fails to start, and the page draws on its own thread instead.
if (typeof OffscreenCanvas === "undefined" || !new OffscreenCanvas(1, 1).getContext("2d")) {
  throw new Error("No 2D OffscreenCanvas in this worker");
}

// A request is { job, seed }; the reply is { job, counts, blob }, with no blob if encoding failed.
self.onmessage = ({ data: { job, seed } }) => {
  const canvas = new OffscreenCanvas(CARD_WIDTH, CARD_HEIGHT);
  const counts = drawCard(canvas.getContext("2d", { willReadFrequently: true }), seed);
  canvas.convertToBlob({ type: "image/png" }).then(
    (blob) => self.postMessage({ job, counts, blob }),
    () => self.postMessage({ job, counts }),
  );
};
