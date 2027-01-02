import { describe, expect, it, vi } from "vitest";
import { registerServiceWorker } from "./sw.js";

describe("registerServiceWorker", () => {
  it("ignores a rejected registration without an unhandled rejection", async () => {
    /** @type {unknown[]} */
    const rejections = [];
    /** @param {unknown} reason */
    const onRejection = (reason) => {
      rejections.push(reason);
    };
    process.on("unhandledRejection", onRejection);

    const doc = Object.assign(new EventTarget(), { visibilityState: /** @type {DocumentVisibilityState} */ ("visible") });
    const addListener = vi.spyOn(doc, "addEventListener");
    const register = vi.fn(() => Promise.reject(new DOMException("blocked", "SecurityError")));

    try {
      registerServiceWorker({ register }, doc);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
      expect(addListener).not.toHaveBeenCalled();
      expect(rejections).toEqual([]);
    } finally {
      process.off("unhandledRejection", onRejection);
    }
  });

  it("checks for updates on foreground return and ignores rejected update calls", async () => {
    /** @type {unknown[]} */
    const rejections = [];
    /** @param {unknown} reason */
    const onRejection = (reason) => {
      rejections.push(reason);
    };
    process.on("unhandledRejection", onRejection);

    const doc = Object.assign(new EventTarget(), { visibilityState: /** @type {DocumentVisibilityState} */ ("hidden") });
    const update = vi.fn(() => Promise.reject(new TypeError("offline")));
    const reg = /** @type {ServiceWorkerRegistration} */ (/** @type {unknown} */ ({ update }));
    const register = vi.fn(() => Promise.resolve(reg));

    try {
      registerServiceWorker({ register }, doc);
      await Promise.resolve();

      doc.dispatchEvent(new Event("visibilitychange"));
      expect(update).not.toHaveBeenCalled();

      doc.visibilityState = "visible";
      doc.dispatchEvent(new Event("visibilitychange"));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(update).toHaveBeenCalledTimes(1);
      expect(rejections).toEqual([]);
    } finally {
      process.off("unhandledRejection", onRejection);
    }
  });
});
