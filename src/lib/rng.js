/**
 * Small seeded PRNG (mulberry32) so a card can be regenerated from its seed.
 * @param {number} seed
 */
export function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    range: (/** @type {number} */ min, /** @type {number} */ max) => min + next() * (max - min),
    int: (/** @type {number} */ min, /** @type {number} */ max) => Math.floor(min + next() * (max - min + 1)),
    /**
     * @template T
     * @param {T[]} items Never empty.
     */
    pick: (items) => /** @type {T} */ (items[Math.floor(next() * items.length)]),
    chance: (/** @type {number} */ p) => next() < p,
    /**
     * @template T
     * @param {T[]} items
     */
    shuffle: (items) => {
      const a = [...items];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [/** @type {T} */ (a[j]), /** @type {T} */ (a[i])];
      }
      return a;
    },
  };
}

export function randomSeed() {
  return /** @type {number} */ (crypto.getRandomValues(new Uint32Array(1))[0]);
}
