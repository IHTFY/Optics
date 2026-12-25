<script>
  // @ts-nocheck -- existing strict-lint exception, tracked in #59
  import { onMount, tick } from "svelte";
  import { flip } from "svelte/animate";
  import Card from "./components/Card.svelte";
  import Help from "./components/Help.svelte";
  import Wedge from "./components/Wedge.svelte";
  import OrderToggle from "./components/OrderToggle.svelte";
  import { AD_SLOT, LANDSCAPE_LAYOUT, SIDE_LAYOUT, adFits, adSizeFor, breakDue, breakThen, isBreaking, showAd, showsAd } from "./lib/ads.js";
  import { Game } from "./lib/game.svelte.js";
  import { outOfOrder } from "./lib/order.js";
  import { backOut } from "svelte/easing";
  import { ms, receive, send, collectCards } from "./lib/motion.js";

  const game = new Game();

  let lineEl = $state();
  let deckEl = $state();
  let ghostEl = $state();

  // Pointer that went down on the pending card; becomes a drag once it moves.
  let press = null;
  let drag = $state(null);
  // The glide of a dropped card, while it runs.
  let settling = null;
  // True while the glide runs: the gliding card takes presses so it can be grabbed where it is.
  let gliding = $state(false);
  let frame = 0;
  let suppressClick = false;

  let help = $state();
  let adBox = $state();
  let adShown = $state(false);
  // The window's size and layout, read together on each resize, so a box is never picked from a half-updated pair.
  const measure = () => ({
    width: innerWidth,
    height: innerHeight,
    side: matchMedia(SIDE_LAYOUT).matches,
    landscape: matchMedia(LANDSCAPE_LAYOUT).matches,
    inset: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-bottom")) || 0,
  });
  let viewport = $state.raw(measure());
  // The box keeps the size it was given for the whole results screen, so a turn of the phone never swaps it for an empty one.
  let adSize = $state(null);
  const adFit = $derived(adSize && adFits(adSize, viewport));
  // Decided once as each reveal opens: a full-screen ad skips this screen's own box, and a screen with a box gets no break after it.
  const breakNext = $derived(game.result ? breakDue() : false);
  $effect.pre(() => {
    adShown = showsAd(game.phase, adShown, breakNext);
    if (!adShown) adSize = null;
    // A window with room for no box gets none; if a turn of the phone makes room during the results, the box comes then.
    else if (game.phase === "reveal") adSize ??= adSizeFor(viewport);
  });

  // One ad per challenge: the box is new each reveal, and the key names the line.
  $effect(() => {
    if (adBox && game.phase === "reveal") showAd(adBox, `${game.target}:${game.line.map((card) => card.id).join(",")}`);
  });
  let collecting = $state(false);

  async function startNextRound() {
    if (collecting || game.phase !== "reveal") return;
    collecting = true;
    try {
      await collectCards(lineEl, deckEl);
      const round = game.newRound();
      await tick();
      collecting = false;
      await round;
    } finally {
      collecting = false;
    }
  }

  function nextRound() {
    if (collecting || game.phase !== "reveal") return;
    if (!breakNext) return startNextRound();
    const { result } = game;
    breakThen({
      here: () => game.phase === "reveal" && game.result === result && !collecting,
      go: startNextRound,
    });
  }

  // Appears once the card has landed in the line.
  const placeIn = (node, params, { direction }) => ({
    delay: direction === "in" ? ms(220) : 0,
    duration: ms(260),
    easing: backOut,
    css: (t) => `opacity: ${t}; transform: translate(-50%, ${(1 - t) * -12}px) scale(${0.7 + 0.3 * t});`,
  });

  // The arrow bends into a graph as the amounts show.
  const graphDelay = $derived(Math.min(1250, game.line.length * 90));

  // Cards shake first, then get knocked out of line; later toggles are quicker.
  let toggled = $state(false);
  const knockDelay = (i) => (toggled ? 120 : i * 90 + 750);

  function toggleSorted() {
    if (collecting || isBreaking()) return;
    const before = game.sorted;
    game.toggleSorted();
    if (game.sorted !== before) toggled = true;
  }

  /** Target amounts of the line in played order. */
  const amounts = $derived(game.line.map((card) => card.counts[game.target]));

  /** For each played position, whether it is out of order with its right neighbour. */
  const clashes = $derived(
    game.result && !game.sorted ? amounts.map((a, i) => i < amounts.length - 1 && outOfOrder(a, amounts[i + 1])) : []
  );

  /** How a misplaced card is knocked: away from each card it clashes with, or null. */
  function knock(i) {
    if (!clashes.length || !game.result.bad.has(i)) return null;
    return (clashes[i - 1] ? 1 : 0) - (clashes[i] ? 1 : 0);
  }


  onMount(() => {
    game.newRound();
    if (import.meta.env.DEV) window.__game = game;

    // Let a vertical mouse wheel scroll the line sideways on desktop.
    const onWheel = (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && lineEl.scrollWidth > lineEl.clientWidth) {
        e.preventDefault();
        lineEl.scrollLeft += e.deltaY;
      }
    };
    lineEl.addEventListener("wheel", onWheel, { passive: false });

    // Text size can resize the line without a window resize. Ignore scrollbar changes.
    const resize = new ResizeObserver(() => scrollPendingIntoView("instant"));
    resize.observe(lineEl, { box: "border-box" });
    return () => {
      resize.disconnect();
      lineEl.removeEventListener("wheel", onWheel);
    };
  });

  function scrollPendingIntoView(behavior) {
    if (drag || !game.canPlace) return;
    const el = lineEl?.querySelector(".is-pending:not([inert])");
    if (!el) return;
    // Measure the layout box: a move animation still has the card transformed to its old slot.
    const pad = parseFloat(getComputedStyle(lineEl).paddingLeft) || 0;
    const min = el.offsetLeft + el.offsetWidth + pad - lineEl.clientWidth;
    const max = el.offsetLeft - pad;
    const target = Math.max(0, Math.min(max, Math.max(min, lineEl.scrollLeft)));
    if (target !== lineEl.scrollLeft) lineEl.scrollTo({ left: target, behavior });
  }

  // Keep the pending card in view when it moves by tap or keyboard.
  $effect(() => {
    game.slot;
    if (drag) return;
    tick().then(() => scrollPendingIntoView(ms(1) ? "smooth" : "auto"));
  });

  // After a challenge, bring the first misplaced card into view.
  $effect(() => {
    const result = game.result;
    // Every new result starts untouched, correct or not, so a toggle never carries into the next round.
    toggled = false;
    if (!result || result.correct) return;
    const first = Math.min(...result.bad);
    tick().then(() => {
      lineEl.children[first]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    });
  });

  /** `px` on a whole screen pixel: the dragged card is its own layer, and a layer between two pixels blurs. */
  const snap = (px) => Math.round(px * devicePixelRatio) / devicePixelRatio;

  /** Layout of the committed cards as if the pending card were not in the line. */
  function lineGeometry() {
    const style = getComputedStyle(lineEl);
    const first = lineEl.querySelector(".slot");
    const width = first ? first.offsetWidth : 0;
    const gap = parseFloat(style.columnGap) || 0;
    const start = lineEl.getBoundingClientRect().left + parseFloat(style.paddingLeft) - lineEl.scrollLeft;
    return { width, step: width + gap, start };
  }

  /** Slot nearest to a card whose centre is at `x`. */
  function slotNear(x) {
    const { width, step, start } = lineGeometry();
    if (!step) return 0;
    return Math.max(0, Math.min(game.line.length, Math.round((x - start - width / 2) / step)));
  }

  /** Slot for a tap: before the first displayed card whose centre is right of `x`. */
  function slotForTap(x) {
    const committed = lineEl.querySelectorAll(".slot:not(.is-pending)");
    const rectLeft = lineEl.getBoundingClientRect().left - lineEl.scrollLeft;
    let i = 0;
    for (const el of committed) {
      if (x < rectLeft + el.offsetLeft + el.offsetWidth / 2) break;
      i++;
    }
    return i;
  }

  function onLineClick(e) {
    if (suppressClick || game.phase !== "play") return;
    if (e.target.closest(".is-pending")) return;
    game.moveTo(slotForTap(e.clientX));
  }

  function onDeckClick() {
    if (suppressClick) return;
    game.moveTo(null);
  }

  function onPointerDown(e) {
    if (game.phase !== "play" || e.button > 0 || press) return;
    // Measure before the glide is cancelled: the gliding card's bounds include its glide so far.
    const rect = e.currentTarget.getBoundingClientRect();
    const held = drag && e.currentTarget === ghostEl ? drag : null;
    // A drag with no press is still gliding into place: finish it so this press starts its own drag.
    if (drag) {
      settling?.cancel();
      cancelAnimationFrame(frame);
      gliding = false;
      drag = null;
    }
    // A tilted card's bounds are wider than the card: place it by its center.
    const width = held ? held.width : rect.width;
    const height = held ? held.height : rect.height;
    press = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      offsetX: e.clientX - (rect.left + rect.width / 2) + width / 2,
      offsetY: e.clientY - (rect.top + rect.height / 2) + height / 2,
      width,
      height,
    };
    // The gliding card has no slot under it to show: hold it still where it was pressed until the pointer moves.
    if (held) drag = { ...press, card: held.card, x: e.clientX, y: e.clientY, tilt: held.tilt, frozen: true };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }

  function onPointerMove(e) {
    if (!press || e.pointerId !== press.id) return;
    if (!drag || drag.frozen) {
      if (Math.hypot(e.clientX - press.x0, e.clientY - press.y0) < 6) return;
      drag = { ...press, card: game.pending, x: e.clientX, y: e.clientY, tilt: 0 };
      frame = requestAnimationFrame(dragFrame);
    }
    const dx = e.clientX - drag.x;
    drag.tilt = Math.max(-10, Math.min(10, drag.tilt * 0.7 + dx * 0.6));
    drag.x = e.clientX;
    drag.y = e.clientY;
  }

  // Move the pending card to the slot under the dragged one, or back to the deck.
  function followDrag(line) {
    const margin = line.height * 0.35;
    if (drag.y > line.top - margin && drag.y < line.bottom + margin) {
      const center = drag.x - drag.offsetX + drag.width / 2;
      const slot = slotNear(center);
      if (slot !== game.slot) game.moveTo(slot);
    } else {
      const deck = deckEl.getBoundingClientRect();
      const overDeck =
        drag.x > deck.left - 20 && drag.x < deck.right + 20 && drag.y > deck.top - 20 && drag.y < deck.bottom + 20;
      if (overDeck && game.slot !== null) game.moveTo(null);
    }
  }

  function dragFrame() {
    if (!drag) return;
    // After release the drag only glides into place: no more scrolling or slot changes.
    if (press) {
      const line = lineEl.getBoundingClientRect();
      const margin = line.height * 0.35;
      if (drag.y > line.top - margin && drag.y < line.bottom + margin) {
        // Scroll the line when dragging near its edges.
        const edge = Math.min(64, line.width / 5);
        if (drag.x < line.left + edge) lineEl.scrollLeft -= ((line.left + edge - drag.x) / edge) * 14;
        else if (drag.x > line.right - edge) lineEl.scrollLeft += ((drag.x - line.right + edge) / edge) * 14;
      }
      followDrag(line);
    }
    // Below what shows on screen, stop: a card held still then needs no more painting.
    drag.tilt = Math.abs(drag.tilt) < 0.05 ? 0 : drag.tilt * 0.9;
    frame = requestAnimationFrame(dragFrame);
  }

  async function onPointerUp(e) {
    if (!press || e.pointerId !== press.id) return;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    press = null;
    if (drag) suppressClick = true;
    setTimeout(() => (suppressClick = false));
    if (!drag) return;
    const released = drag;
    // A press on the gliding card that never moved glides on from where it was held to the slot it was heading for.
    if (!drag.frozen) {
      drag.x = e.clientX;
      drag.y = e.clientY;
      // Settle the slot for the final position before measuring where the glide ends.
      followDrag(lineEl.getBoundingClientRect());
    } else {
      // Straighten the held card's tilt as it glides on.
      frame = requestAnimationFrame(dragFrame);
    }

    // Glide the ghost into the pending card's spot, then drop it.
    const ghost = ghostEl;
    await tick();
    // A slot the card just left stays in the page while it fades out: look only where the card is now.
    const target = (game.slot === null ? deckEl : lineEl)?.querySelector(".slot.is-pending");
    if (ghost && target && ms(1)) {
      const from = ghost.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const glide = ghost.animate(
        [
          { transform: "translate(0, 0)" },
          { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px)` },
        ],
        { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" }
      );
      settling = glide;
      gliding = true;
      // Cancelling the glide rejects this wait; the next press has already ended the drag.
      await glide.finished.catch(() => {});
      if (settling === glide) {
        settling = null;
        gliding = false;
      }
    }
    if (drag === released) drag = null;
  }

  function place() {
    if (!game.canPlace) return;
    // Keep the press until pointerup so its click cannot move the next card.
    if (press) suppressClick = true;
    window.removeEventListener("pointermove", onPointerMove);
    drag = null;
    game.place();
  }

  function onKeydown(e) {
    if (isBreaking() || e.target.closest?.("input, textarea, select, dialog, a[href]") || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (game.phase === "play") {
      if (key === "arrowleft") game.step(-1);
      else if (key === "arrowright") game.step(1);
      else if (key === "escape") game.moveTo(null);
      else if (key === "enter" && !e.target.closest?.("button")) place();
      else if (key === "c") game.challenge();
      else return;
    } else if (game.phase === "reveal") {
      if (key === "enter" && !e.target.closest?.("button")) nextRound();
      else if (key === "s") toggleSorted();
      else return;
    } else return;
    e.preventDefault();
  }

  const verdict = (card) => (game.result ? (game.badIds.has(card.id) ? "bad" : "good") : null);
</script>

<svelte:window onkeydown={onKeydown} onresize={() => (viewport = measure())} />

<div class="page">
<main class="app" class:dragging={drag} class:collecting class:reveal={adShown}>
  <header>
    <h1>Optics</h1>
    <div class="links">
      <button class="icon" aria-label="How to play" onclick={() => help.open()}>
        <svg viewBox="0 0 24 24" width="24" height="24">
          <circle cx="12" cy="12" r="10.5" />
          <path d="M9.2 9.3a2.9 2.9 0 1 1 3.9 2.7c-.7.3-1.1.9-1.1 1.6v.6" />
          <circle class="dot" cx="12" cy="17.4" r="1.2" />
        </svg>
      </button>
      <a class="icon" aria-label="GitHub" href="https://github.com/IHTFY/optics">
        <svg viewBox="0 0 32 32" width="22" height="22" fill="currentColor">
          <path
            d="M16 0C7.2 0 0 7.2 0 16c0 7.1 4.6 13 11 15 .8 .14 1.1-.34 1.1-.76 0-.38-.02-1.6-.02-3-4 .74-5.1-.98-5.4-1.9-.18-.46-.96-1.9-1.6-2.3-.56-.3-1.4-1-.02-1.1 1.3-.02 2.2 1.2 2.5 1.6 1.4 2.4 3.7 1.7 4.7 1.3 .14-1 .56-1.7 1-2.1-3.6-.4-7.3-1.8-7.3-7.9 0-1.7 .62-3.2 1.6-4.3-.16-.4-.72-2 .16-4.2 0 0 1.3-.42 4.4 1.6 1.3-.36 2.6-.54 4-.54 1.4 0 2.7 .18 4 .54 3.1-2.1 4.4-1.6 4.4-1.6 .88 2.2 .32 3.8 .16 4.2 1 1.1 1.6 2.5 1.6 4.3 0 6.1-3.7 7.5-7.3 7.9 .58 .5 1.1 1.5 1.1 3 0 2.1-.02 3.9-.02 4.4 0 .42 .3 .92 1.1 .76A16 16 0 0 0 32 16c0-8.8-7.2-16-16-16z"
          />
        </svg>
      </a>
    </div>
  </header>

  <section class="board">
    <Wedge
      color={game.target}
      values={game.result ? game.row.map((item) => item.card.counts[game.target]) : null}
      perfect={game.result?.correct}
      line={lineEl}
      delay={graphDelay}
    />
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="line" class:choosing={game.phase === "play" && game.pending} bind:this={lineEl} onclick={onLineClick}>
      {#each game.row as item, i (item.card.id)}
        <div
          class="slot"
          class:is-pending={item.pending}
          class:lifted={item.pending && drag}
          animate:flip={{ duration: ms(game.phase === "reveal" ? 650 : 280) }}
          in:receive={{ key: item.card.id }}
          out:send={{ key: item.card.id, discard: collecting }}
          onpointerdown={item.pending ? onPointerDown : undefined}
        >
          <Card
            card={item.card}
            target={game.target}
            pending={item.pending}
            reveal={game.phase === "reveal"}
            verdict={verdict(item.card)}
            order={i}
            knock={knock(i)}
            knockDelay={knockDelay(i)}
            dim={game.sorted && !game.badIds.has(item.card.id)}
            still={toggled}
          />
          {#if clashes[i]}
            <span class="clash" style:animation-delay="{ms(i * 90 + 500)}ms" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg>
            </span>
          {/if}
          {#if item.pending && !drag}
            <button
              class="place"
              transition:placeIn
              onpointerdown={(e) => e.stopPropagation()}
              onclick={(e) => {
                e.stopPropagation();
                place();
              }}
            >
              Place
            </button>
          {/if}
        </div>
      {/each}
    </div>
  </section>

  <section class="hand">
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="deck" bind:this={deckEl} onclick={onDeckClick}>
      {#if game.pending && game.slot === null}
        <!-- Fixed now: the exit runs after the game has cleared its pending card. -->
        {@const key = game.pending.id}
        <div
          class="slot is-pending"
          class:lifted={drag}
          class:resting={game.phase !== "play"}
          in:receive={{ key }}
          out:send={{ key, discard: collecting }}
          onpointerdown={onPointerDown}
        >
          <Card card={game.pending} target={game.target} />
        </div>
      {/if}
    </div>

    <div class="controls">
      {#if game.phase === "reveal"}
        {#if game.result && !game.result.correct}
          <OrderToggle sorted={game.sorted} disabled={collecting} onchange={(sorted) => sorted !== game.sorted && toggleSorted()} />
        {/if}
        <button class="primary" disabled={collecting} onclick={nextRound}>Next round</button>
      {:else}
        <button
          class="challenge"
          disabled={!game.canChallenge}
          onclick={(e) => {
            // The reveal removes this button. Removing a focused element makes the browser lay out the half-built reveal to move focus, so let go of focus first.
            e.currentTarget.blur();
            game.challenge();
          }}
        >
          Challenge
        </button>
      {/if}
    </div>
  </section>

  <Help bind:this={help} color={game.target} />

  {#if drag}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="drag-ghost"
      class:gliding
      bind:this={ghostEl}
      onpointerdown={gliding ? onPointerDown : undefined}
      style:translate="{snap(drag.x - drag.offsetX)}px {snap(drag.y - drag.offsetY)}px"
      style:width="{drag.width}px"
      style:height="{drag.height}px"
      style:--tilt="{drag.tilt}deg"
    >
      <Card card={drag.card} target={game.target} ghost />
    </div>
  {/if}
</main>

  <!-- Under the whole game, so the box is in view with the result and never between two controls. The box keeps its size whether or not an ad fills it. -->
  {#if adShown && adSize}
    <!-- A turn of the phone keeps the box and its ad while it fits; when it no longer fits the whole aside hides, and it comes back with the same ad. No second ad is asked for. -->
    <aside class="ad" class:unfit={!adFit}>
      <a href="https://ihtfy.com/privacy/">Privacy</a>
      <p>Advertisements</p>
      <div
        class="ad-box"
        bind:this={adBox}
        data-ad-slot={AD_SLOT}
        data-ad-size={adSize.name}
        style:width="{adSize.width}px"
        style:height="{adSize.height}px"
        style:min-height="{adSize.height}px"
        style:max-height="{adSize.height}px"
      ></div>
    </aside>
  {/if}
</div>

<style>
  /* Sized from the viewport, not the parents: AdSense sets `height: auto` on an ad's ancestors, so the floor and ceiling hold the height too. */
  .page {
    height: 100dvh;
    min-height: 100dvh;
    max-height: 100dvh;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  /* A browser holding an ad-free token never shows the box, whether or not the loader arrives (index.html sets the class). */
  :global(:root.ad-free) .ad {
    display: none;
  }

  /* A turn of the phone left no room for this box: hide the label and Privacy link with it, so no empty box shows. */
  .ad.unfit {
    display: none;
  }

  /* Privacy, then the label and box, at least 50px apart. Every control is above or to the left of the box. */
  .ad {
    flex: none;
    display: grid;
    justify-items: center;
    padding: 8px 0 max(12px, var(--safe-bottom));
    color: var(--muted);
    font-family: var(--display);
    font-size: 0.85rem;
    line-height: 16px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .ad p {
    margin: 32px 0 4px;
  }

  .ad a {
    color: inherit;
  }

  /* No line box around the ad: it adds no strut below the unit. */
  .ad-box {
    line-height: 0;
  }

  .app {
    --gap: clamp(10px, 2.5vmin, 20px);
    --line-gap: clamp(8px, 2.2vmin, 18px);
    --pad-x: 10px;
    --pad-top: 18px;
    --pad-bottom: 64px;
    /* Portrait: size cards so two and a bit fit across the line. */
    --card-w: calc((100cqi - 2 * var(--gap) - 2 * var(--pad-x) - 2 * var(--line-gap)) / 2.4);
    --card-h: calc(var(--card-w) * 1.6);
    container-type: inline-size;
    flex: 1 1 0;
    min-height: 0;
    display: grid;
    grid-template:
      "header" auto
      "board" 1fr
      "hand" auto / minmax(0, 1fr);
    --edge-top: max(var(--gap), env(safe-area-inset-top));
    --edge-right: max(var(--gap), env(safe-area-inset-right));
    --edge-left: max(var(--gap), env(safe-area-inset-left));
    gap: var(--gap);
    padding: var(--edge-top) var(--edge-right) max(var(--gap), env(safe-area-inset-bottom)) var(--edge-left);
    overflow: hidden;
  }

  /* No Place button under the cards once they are revealed. */
  .app.reveal {
    --pad-bottom: 18px;
  }

  .app.dragging {
    cursor: grabbing;
    user-select: none;
    -webkit-user-select: none;
  }

  /* The cream masthead runs to the window's edges, under a phone's status bar. */
  header {
    grid-area: header;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    margin: calc(-1 * var(--edge-top)) calc(-1 * var(--edge-right)) 0 calc(-1 * var(--edge-left));
    padding: env(safe-area-inset-top) var(--edge-right) 0 var(--edge-left);
    background: var(--masthead);
  }

  /* The title's size follows the window's height too, so a short window keeps its room for the cards. */
  h1 {
    grid-column: 2;
    margin: 0;
    color: var(--brand);
    font-family: var(--display);
    font-size: min(14vmin, 9dvh, 6rem);
    font-weight: 400;
    line-height: 1.3;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .links {
    grid-column: 3;
    justify-self: end;
    display: flex;
  }

  .icon {
    color: var(--ink);
    display: grid;
    padding: 6px;
    min-height: 0;
    border: none;
    background: none;
    transition: color 150ms;
  }

  .icon:hover {
    color: var(--brand);
  }

  header .icon:focus-visible {
    outline-color: var(--ink);
  }

  .icon svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: round;
  }

  .icon .dot,
  a.icon svg {
    fill: currentColor;
    stroke: none;
  }

  .board {
    grid-area: board;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: calc(var(--gap) / 2);
  }

  .line {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    max-height: calc(var(--card-h) + var(--pad-top) + var(--pad-bottom));
    display: flex;
    gap: var(--line-gap);
    padding: var(--pad-top) var(--pad-x) var(--pad-bottom);
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--muted) transparent;
    border-radius: 14px;
    background: var(--surface);
    box-shadow: inset 0 0 0 3px var(--card-paper);
    touch-action: pan-x;
  }

  .line.choosing {
    cursor: pointer;
  }

  .slot {
    position: relative;
    flex: none;
    height: 100%;
    aspect-ratio: 5 / 8;
    border-radius: 7%;
    /* A slot gains and loses a transform whenever a move animation starts or stops, and each such change lays out the whole card again. A constant one that moves nothing avoids that. */
    translate: 0;
  }

  .slot:has(:global(.knocked)) {
    z-index: 1;
  }

  /* Between two cards that are in the wrong order. */
  .clash {
    position: absolute;
    z-index: 2;
    top: 0;
    left: calc(100% + var(--line-gap) / 2);
    width: clamp(28px, 4.5vmin, 42px);
    height: clamp(28px, 4.5vmin, 42px);
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--bad);
    box-shadow:
      0 0 0 3px var(--card-paper),
      0 4px 10px #0008;
    transform: translate(-50%, -50%);
    animation: pop 420ms cubic-bezier(0.3, 1.6, 0.5, 1) both;
  }

  .clash svg {
    width: 60%;
    height: 60%;
    fill: none;
    stroke: #fff;
    stroke-width: 3.2;
    stroke-linecap: round;
  }

  @keyframes pop {
    from {
      transform: translate(-50%, -50%) scale(0);
    }
  }

  /* Below the card, clear of where it is grabbed. */
  .place {
    position: absolute;
    top: calc(100% + 14px);
    left: 50%;
    transform: translateX(-50%);
    width: min(100%, 140px);
    min-height: 40px;
    padding: 0 12px;
    border-radius: 10px;
    background: var(--accent);
    color: var(--on-accent);
    /* Capped so the button still fits the line's bottom padding and a narrow slot at large text sizes. */
    font-size: min(1.1rem, 22px);
  }

  .slot .place:active {
    transform: translateX(-50%) scale(0.95);
  }

  .slot.is-pending {
    cursor: grab;
    touch-action: none;
  }

  .slot.lifted {
    outline: 2px dashed var(--accent);
    outline-offset: 4px;
  }

  .slot.lifted :global(.face) {
    opacity: 0;
  }

  .hand {
    grid-area: hand;
    display: flex;
    gap: var(--gap);
    height: clamp(130px, min(29dvh, var(--card-h)), 300px);
  }

  .deck {
    flex: none;
    height: 100%;
    aspect-ratio: 5 / 8;
    border-radius: 7%;
    padding: 0;
    outline: 2px dashed var(--border);
    outline-offset: 4px;
  }

  .slot.resting {
    opacity: 0.5;
    transform: scale(0.94);
    transition:
      opacity 300ms,
      transform 300ms;
  }

  .controls {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: calc(var(--gap) * 0.8);
    min-width: 0;
  }

  button {
    min-height: 52px;
    border-radius: 10px;
    border: 2px solid transparent;
    font-family: var(--display);
    font-size: clamp(1.15rem, 3.6vmin, 1.5rem);
    font-weight: 400;
    letter-spacing: 0.03em;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      transform 120ms ease,
      background-color 200ms,
      opacity 200ms,
      box-shadow 200ms;
  }

  button:active:not(:disabled) {
    transform: scale(0.96);
  }

  button:disabled {
    background: transparent;
    border-color: var(--border);
    color: var(--muted);
    box-shadow: none;
    cursor: default;
  }

  button:focus-visible {
    outline: 3px solid #fff;
    outline-offset: 2px;
  }

  .primary,
  .challenge {
    background: var(--accent);
    color: var(--on-accent);
  }

  .challenge {
    min-height: 58px;
  }

  .primary:not(:disabled):hover,
  .challenge:not(:disabled):hover {
    filter: brightness(1.06);
  }

  .collecting .line,
  .collecting .deck { pointer-events: none; }

  .collecting .slot { visibility: hidden; }

  /* Moved with `translate`, which needs no layout. The glide after a drop animates `transform` on top of it. */
  .drag-ghost {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 10;
    will-change: translate;
    pointer-events: none;
  }

  .drag-ghost.gliding {
    pointer-events: auto;
    touch-action: none;
  }

  @media (prefers-reduced-motion: reduce) {
    button { transition: none; }
    .clash { animation: none; }
  }

  /* The ad takes room below, and the revealed hand is only the resting deck and two buttons. */
  @media not (min-aspect-ratio: 5 / 4) {
    .app.reveal .hand {
      height: 132px;
    }
  }

  /* A wide, short window: the ad stands to the right of the game, so the game keeps its full height. Keep in step with SIDE_LAYOUT in ads.js. */
  @media (min-aspect-ratio: 5 / 4) and (min-width: 1000px) and (min-height: 400px) {
    .page {
      flex-direction: row;
    }

    .ad {
      align-self: center;
      padding: 0 24px;
    }
  }

  /* Landscape: hand on the left, line fills the rest. Keep in step with LANDSCAPE_LAYOUT in ads.js. */
  @media (min-aspect-ratio: 5 / 4) {
    .app {
      grid-template:
        "header header" auto
        "hand board" 1fr / auto minmax(0, 1fr);
    }

    .hand {
      flex-direction: column;
      height: auto;
      min-height: 0;
      /* Wide enough for the order toggle's two labels at the reader's text size: 3.7rem each covers the widest label measured (Played in DejaVu Sans Bold, WebKit's fallback on Linux), plus the toggle's 4px padding and 1px border on each side. */
      width: max(clamp(120px, 20vw, 220px), calc(7.4rem + 10px));
    }

    .deck {
      flex: 1 1 0;
      min-height: 0;
      max-height: 340px;
      height: auto;
      width: auto;
      max-width: 100%;
      align-self: center;
    }

    .controls {
      flex: none;
      justify-content: flex-end;
    }

    .board {
      justify-content: center;
    }

    .line {
      max-height: min(100%, 420px + var(--pad-bottom));
    }
  }

  /* A short landscape window, such as a phone on its side: the masthead tops the hand's column only, so the line keeps the window's full height. */
  @media (min-aspect-ratio: 5 / 4) and (max-height: 499px) {
    .app {
      grid-template:
        "header board" auto
        "hand board" 1fr / auto minmax(0, 1fr);
    }

    header {
      grid-template-columns: auto auto;
      justify-content: space-between;
      margin-right: 0;
      padding-right: 4px;
      border-bottom-right-radius: 14px;
    }

    h1 {
      grid-column: 1;
    }

    .links {
      grid-column: 2;
    }
  }
</style>
