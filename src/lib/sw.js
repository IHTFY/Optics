/**
 * Registers the service worker and checks for updates when returning to the foreground.
 * @param {Pick<ServiceWorkerContainer, "register"> | undefined} sw
 * @param {Pick<Document, "addEventListener" | "visibilityState">} doc
 */
export function registerServiceWorker(sw, doc = document) {
  if (!sw) return;
  sw.register("/sw.js", { scope: "/" })
    .then((reg) => {
      doc.addEventListener("visibilitychange", () => {
        if (doc.visibilityState === "visible") reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}
