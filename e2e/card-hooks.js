// An init script that watches cards being made and can hold one. In "worker" mode it
// sits where the page talks to the card worker; in "main" mode there is no Worker, so
// cards are drawn on the page's own thread and it sits at the PNG encode instead.
//
// window.__cards: { started, finished, onStart, release, heldBlob }.
// started counts cards requested (worker) or encoded (main), finished the ones back with their image.
// `hold` is the number of the card (1 is the first) whose image is held until window.__cards.release() runs.
export function watchCards({ mode, hold = 0 }) {
  const cards = (window.__cards = { started: 0, finished: 0, onStart() {}, release: null, heldBlob: null });
  const start = () => {
    cards.started++;
    cards.onStart();
  };

  if (mode === "main") {
    delete window.Worker;
    const encode = OffscreenCanvas.prototype.convertToBlob;
    OffscreenCanvas.prototype.convertToBlob = async function (...args) {
      start();
      const held = cards.started === hold;
      if (held) await new Promise((resolve) => (cards.release = resolve));
      const blob = await encode.apply(this, args);
      if (held) cards.heldBlob = blob;
      cards.finished++;
      return blob;
    };
    return;
  }

  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (...args) {
    start();
    return post.apply(this, args);
  };
  const Real = Worker;
  window.Worker = class extends Real {
    constructor(...args) {
      super(...args);
      // First in line, ahead of the page's own listener. The worker answers in order, so reply n is card n.
      this.addEventListener("message", (event) => {
        if (event.redelivered) return;
        cards.finished++;
        if (cards.finished !== hold) return;
        event.stopImmediatePropagation();
        cards.release = () => {
          cards.heldBlob = event.data.blob;
          const again = new MessageEvent("message", { data: event.data });
          again.redelivered = true;
          this.dispatchEvent(again);
        };
      });
    }
  };
}
