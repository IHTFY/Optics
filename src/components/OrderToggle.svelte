<script>
  // @ts-nocheck -- existing strict-lint exception, tracked in #59
  let { sorted = false, onchange, disabled = false } = $props();
  let position = $state(null);
  let pointer = null;
  let moved = false;
  let suppressClick = false;
  const value = $derived(position ?? (sorted ? 1 : 0));

  function start(event) {
    if (disabled || event.button > 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointer = { id: event.pointerId, x: event.clientX, width: (rect.width - 8) / 2, initial: sorted ? 1 : 0 };
    moved = false;
  }

  function move(event) {
    if (!pointer || event.pointerId !== pointer.id) return;
    const delta = event.clientX - pointer.x;
    if (!moved && Math.abs(delta) > 4) {
      moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (moved) position = Math.max(0, Math.min(1, pointer.initial + delta / pointer.width));
  }

  function finish(event) {
    if (!pointer || event.pointerId !== pointer.id) return;
    if (moved && event.type !== 'pointercancel') onchange(value >= 0.5);
    suppressClick = moved;
    setTimeout(() => suppressClick = false, 0);
    position = null;
    pointer = null;
  }

  function choose(next) {
    if (!suppressClick && !disabled) onchange(next);
  }
</script>

<div class="toggle" class:sliding={position !== null} role="group" aria-label="Line order"
  style:--position={value} onpointerdown={start} onpointermove={move}
  onpointerup={finish} onpointercancel={finish}
  onlostpointercapture={(event) => event.target === event.currentTarget && finish(event)}>
  <button {disabled} aria-pressed={!sorted} onclick={() => choose(false)}>Played</button>
  <button {disabled} aria-pressed={sorted} onclick={() => choose(true)}>Sorted</button>
  <!-- The thumb is a lit copy of the labels clipped to its rectangle, so a letter on its edge is two-tone, never faded. -->
  <span class="thumb" aria-hidden="true">
    <span class="lit"><span>Played</span><span>Sorted</span></span>
  </span>
</div>

<style>
  .toggle {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    padding: 4px;
    border-radius: 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    touch-action: pan-y;
    user-select: none;
  }
  .thumb {
    position: absolute;
    inset: 4px 0;
    pointer-events: none;
    filter: drop-shadow(0 2px 4px #0003);
  }
  .lit {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    padding: 0 4px;
    background: var(--accent);
    color: var(--on-accent);
    clip-path: inset(0 calc(4px + (1 - var(--position)) * (50% - 4px)) 0 calc(4px + var(--position) * (50% - 4px)) round 10px);
    transition: clip-path 380ms cubic-bezier(0.22, 1.15, 0.36, 1);
  }
  .lit span { display: grid; place-items: center; text-align: center; }
  .sliding .lit { transition: none; }
  button, .lit {
    font-size: 0.95rem;
    font-weight: 600;
  }
  button {
    min-height: 40px;
    padding: 0;
    border: none;
    border-radius: 10px;
    background: transparent;
    color: var(--muted);
    font-family: inherit;
    line-height: inherit;
    cursor: pointer;
    touch-action: pan-y;
  }
  button:focus-visible { outline: 2px solid var(--text); outline-offset: 1px; }
  /* The thumb paints over the other half, so an unselected ring stays inside its own. */
  button[aria-pressed="false"]:focus-visible { outline-offset: -2px; }
  button:disabled { cursor: default; }
  @media (prefers-reduced-motion: reduce) {
    .lit { transition: none; }
  }
</style>
