<script>
  import { fly } from "svelte/transition";
  import { backOut } from "svelte/easing";
  import { COLORS, formatPercent } from "../lib/card.js";
  import { PALETTE } from "../lib/colors.js";
  import { ms } from "../lib/motion.js";

  /**
   * @typedef {import("../lib/colors.js").Color} Color
   * @typedef {object} Props
   * @property {{ src: string, counts: Record<Color, number> }} card
   * @property {Color} target
   * @property {boolean} [pending]
   * @property {boolean} [reveal]
   * @property {"good" | "bad" | null} [verdict]
   * @property {number} [order]
   * @property {boolean} [ghost]
   * @property {number | null} [knock]
   * @property {number} [knockDelay]
   * @property {boolean} [dim]
   * @property {boolean} [still]
   */

  /** @type {Props} */
  let { card, target, pending = false, reveal = false, verdict = null, order = 0, ghost = false,
    knock = null, knockDelay = 0, dim = false, still = false } = $props();

  const others = $derived(COLORS.filter((c) => c !== target));
</script>

<div class="card">
<div
  class="face"
  class:pending
  class:ghost
  class:good={verdict === "good"}
  class:bad={verdict === "bad"}
  class:knocked={knock !== null}
  class:dim
  class:still
  style:--order={order}
  style:--knock={knock}
  style:--knock-delay="{ms(knockDelay)}ms"
>
  <img src={card.src} alt="" draggable="false" />
  {#if reveal}
    <div class="stats" in:fly={{ y: 24, duration: ms(380), delay: ms(order * 90), easing: backOut }}>
      <div class="main">
        <i style:background={PALETTE[target]}></i>{formatPercent(card.counts[target])}
      </div>
      <div class="others">
        {#each others as color (color)}
          <span><i style:background={PALETTE[color]}></i>{formatPercent(card.counts[color])}</span>
        {/each}
      </div>
    </div>
  {/if}
</div>
</div>

<style>
  .card {
    container-type: inline-size;
    width: 100%;
    height: 100%;
  }

  .face {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 7cqi;
    overflow: hidden;
    background: var(--card-paper);
    box-shadow:
      0 0 0 4cqi var(--card-paper),
      0 4px 14px #0006;
    transition:
      transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1.3),
      box-shadow 220ms ease,
      outline-color 220ms ease,
      translate 480ms cubic-bezier(0.3, 1.5, 0.5, 1),
      rotate 480ms cubic-bezier(0.3, 1.5, 0.5, 1),
      scale 220ms ease,
      opacity 300ms ease;
    outline: 3px solid transparent;
    /* Just outside the art. On a phone this reaches past the paper rim, so wrong cards shrink (.bad) to keep it off the next card's art. */
    outline-offset: 2px;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .pending {
    outline-color: var(--accent);
    transform: translateY(-3%);
    box-shadow:
      0 0 0 4cqi var(--card-paper),
      0 10px 24px #000a;
  }

  .ghost {
    transform: rotate(var(--tilt, 0deg)) scale(1.06);
    box-shadow:
      0 0 0 4cqi var(--card-paper),
      0 18px 36px #000c;
    outline-color: var(--accent);
    transition: none;
  }

  .good {
    outline-color: var(--good);
    animation: bump 420ms calc(var(--order) * 90ms + 300ms) both;
  }

  /* Shrinking before the shake starts keeps the shake, the lean and the wider ring clear of the next card on a phone,
     where cards sit only 8px apart. It stays shrunk in the sorted line too. */
  .bad {
    outline-color: var(--bad);
    outline-width: 4px;
    scale: 0.88;
    animation: shake 480ms calc(var(--order) * 90ms + 300ms) both;
  }

  /* Once the order is toggled, the cards that move would shake again from the start, and the lean now comes 120ms
     after the tap: the two would add up and push the ring over the next card. So the reveal's shake ends there. */
  .still {
    animation: none;
  }

  /* Knocked out of line, leaning the way it should have gone. */
  .knocked {
    translate: calc(var(--knock) * 3%) 5%;
    rotate: calc(var(--knock) * 3deg);
    transition-delay: 0ms, 0ms, 0ms, var(--knock-delay), var(--knock-delay), 0ms, 0ms;
  }

  .dim {
    opacity: 0.4;
  }

  .stats {
    position: absolute;
    inset: auto 0 0 0;
    padding: 4cqi 4cqi 5cqi;
    background: var(--card-paper);
    color: var(--ink);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  /* Both sizes follow the card but never go under a readable size, which follows the reader's own font size as far as the card has room. */
  .main {
    font-family: var(--display);
    font-size: max(17cqi, min(1rem, 24cqi));
    font-weight: 400;
    line-height: 1.15;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3cqi;
  }

  .main i {
    width: 10cqi;
    height: 10cqi;
  }

  .others {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 1cqi 4cqi;
    margin-top: 2cqi;
    font-size: max(7cqi, min(0.75rem, 13cqi));
    font-weight: 600;
    white-space: nowrap;
  }

  .others span {
    display: inline-flex;
    align-items: center;
    gap: 1.5cqi;
  }

  i {
    display: inline-block;
    width: 5cqi;
    height: 5cqi;
    border-radius: 50%;
    box-shadow: 0 0 0 0.6cqi #0003;
  }

  @keyframes shake {
    0%,
    100% {
      transform: translateX(0);
    }
    20%,
    60% {
      transform: translateX(-5%);
    }
    40%,
    80% {
      transform: translateX(5%);
    }
  }

  @keyframes bump {
    0%,
    100% {
      transform: translateY(0);
    }
    40% {
      transform: translateY(-5%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .face {
      transition: none;
      animation: none;
    }
  }
</style>
