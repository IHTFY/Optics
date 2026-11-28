import { drawArt } from "./art.js";
import { inkCss } from "./colors.js";
import { classify, paint } from "./quantize.js";
import { createRng } from "./rng.js";

// Fixed internal resolution (5:8 like a playing card). Counts never depend
// on the device or on the size the card is displayed at.
export const CARD_WIDTH = 400;
export const CARD_HEIGHT = 640;
export const CARD_PIXELS = CARD_WIDTH * CARD_HEIGHT;

/** Draw a card from its seed onto a 2D context, snapped to the four inks. Returns its exact pixel counts. */
export function drawCard(ctx, seed) {
  ctx.fillStyle = inkCss("background");
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  drawArt(ctx, createRng(seed), CARD_WIDTH, CARD_HEIGHT);

  const image = ctx.getImageData(0, 0, CARD_WIDTH, CARD_HEIGHT);
  const { classes, counts } = classify(image.data);
  paint(classes, image.data);
  ctx.putImageData(image, 0, 0);
  return counts;
}
