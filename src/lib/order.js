/**
 * Cards show their amounts to 0.1%, so two cards closer than that look equal.
 * That is 0.1% of a 400x640 card (256,000 pixels). Cards in a line are always
 * drawn at least this far apart, and anything closer is scored as a tie.
 */
export const TIE_PIXELS = 256;

/**
 * Whether `a` should come after `b`, ignoring differences too small to see.
 * @param {number} a
 * @param {number} b
 */
export function outOfOrder(a, b) {
  return a - b >= TIE_PIXELS;
}

/**
 * Whether `amount` is clearly different from every amount in `others`.
 * @param {number} amount
 * @param {number[]} others
 */
export function isDistinct(amount, others) {
  return others.every((other) => Math.abs(amount - other) >= TIE_PIXELS);
}

/**
 * The line must go from least to most of the target color, left to right.
 * Amounts within a tie of each other may be in either order. Returns the
 * positions of every card in an out-of-order neighboring pair.
 * @param {number[]} amounts
 */
export function checkLine(amounts) {
  /** @type {Set<number>} */
  const bad = new Set();
  for (const [i, amount] of amounts.entries()) {
    if (outOfOrder(amount, amounts[i + 1] ?? Infinity)) {
      bad.add(i);
      bad.add(i + 1);
    }
  }
  return { correct: bad.size === 0, bad };
}

/**
 * Insertion positions where a card with `amount` keeps the line in order.
 * @param {number[]} amounts
 * @param {number} amount
 */
export function correctSlots(amounts, amount) {
  /** @type {number[]} */
  const slots = [];
  for (let i = 0; i <= amounts.length; i++) {
    const before = amounts[i - 1] ?? -Infinity;
    const after = amounts[i] ?? Infinity;
    if (!outOfOrder(before, amount) && !outOfOrder(amount, after)) slots.push(i);
  }
  return slots;
}
