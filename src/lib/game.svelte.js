// @ts-nocheck -- existing strict-lint exception, tracked in #ISSUE
import { COLORS, createCard } from "./card.js";
import { checkLine, isDistinct } from "./order.js";

const PREFETCH = 3;
// Safety net so an unlucky streak of look-alike cards can never hang the game.
const MAX_REDRAWS = 50;

export class Game {
  target = $state(COLORS[0]);
  /** Committed cards, left (least) to right (most). */
  line = $state.raw([]);
  /** The card waiting to be placed. */
  pending = $state.raw(null);
  /** Where the pending card sits in the line, or null while it is in the deck. */
  slot = $state(null);
  /** "loading" | "play" | "reveal" */
  phase = $state("loading");
  result = $state.raw(null);
  /** During a reveal, show the line in its correct order instead of as played. */
  sorted = $state(false);

  #queue = [];
  #refilling = false;
  #round = 0;

  /** The line as displayed, including the pending card when it has a slot. */
  row = $derived.by(() => {
    if (this.phase === "reveal" && this.sorted) {
      const amount = (card) => card.counts[this.target];
      return [...this.line].sort((a, b) => amount(a) - amount(b)).map((card) => ({ card, pending: false }));
    }
    const row = this.line.map((card) => ({ card, pending: false }));
    if (this.pending && this.slot !== null) {
      row.splice(this.slot, 0, { card: this.pending, pending: true });
    }
    return row;
  });

  canPlace = $derived(this.phase === "play" && this.pending !== null && this.slot !== null);
  canChallenge = $derived(this.phase === "play" && this.line.length >= 2);

  /** Ids of the cards in an out-of-order pair, once revealed. */
  badIds = $derived(new Set(this.result ? [...this.result.bad].map((i) => this.line[i].id) : []));

  /** The next card, skipping any whose target amount is too close to one in `taken`. */
  async #draw(taken) {
    const target = this.target;
    const amounts = taken.map((card) => card.counts[target]);
    for (let redraws = 0; ; redraws++) {
      // Only an empty queue draws here, in the caller's own task.
      const card = await (this.#queue.shift() ?? createCard());
      this.#refill();
      if (redraws >= MAX_REDRAWS || isDistinct(card.counts[target], amounts)) return card;
      release(card);
    }
  }

  /** Tops the queue up one card per frame, once that frame has painted: drawing a card is slow enough to hold up the response to a tap. */
  #refill() {
    if (this.#refilling || this.#queue.length >= PREFETCH) return;
    this.#refilling = true;
    requestAnimationFrame(() =>
      setTimeout(() => {
        this.#refilling = false;
        this.#queue.push(createCard());
        this.#refill();
      })
    );
  }

  async newRound() {
    this.#round++;
    const discarded = [...this.line, this.pending].filter(Boolean);
    const others = COLORS.filter((c) => c !== this.target || this.phase === "loading");

    this.phase = "loading";
    this.result = null;
    this.sorted = false;
    this.slot = null;
    this.line = [];
    this.pending = null;

    this.target = others[Math.floor(Math.random() * others.length)];
    const first = await this.#draw([]);
    const next = await this.#draw([first]);
    this.line = [first];
    this.pending = next;
    this.phase = "play";

    // Let exit animations finish before freeing the images.
    setTimeout(() => discarded.forEach(release), 2000);
  }

  moveTo(slot) {
    if (this.phase !== "play" || !this.pending) return;
    this.slot = slot === null ? null : Math.max(0, Math.min(slot, this.line.length));
  }

  step(direction) {
    if (this.phase !== "play" || !this.pending) return;
    if (this.slot === null) {
      this.slot = direction > 0 ? 0 : this.line.length;
    } else {
      this.moveTo(this.slot + direction);
    }
  }

  async place() {
    if (!this.canPlace) return;
    const line = [...this.line];
    line.splice(this.slot, 0, this.pending);
    this.line = line;
    this.pending = null;
    this.slot = null;
    const round = this.#round;
    const next = await this.#draw(line);
    if (this.phase === "play" && round === this.#round) this.pending = next;
    else release(next);
  }

  challenge() {
    if (!this.canChallenge) return;
    this.slot = null;
    this.result = checkLine(this.line.map((card) => card.counts[this.target]));
    this.sorted = false;
    this.phase = "reveal";
  }

  toggleSorted() {
    if (this.phase === "reveal" && this.result && !this.result.correct) this.sorted = !this.sorted;
  }
}

function release(card) {
  if (card.src.startsWith("blob:")) URL.revokeObjectURL(card.src);
}
