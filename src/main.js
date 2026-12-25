// @ts-nocheck -- existing strict-lint exception, tracked in #59
import { mount } from "svelte";
import "@fontsource/anton/latin-400.css";
import "./app.css";
import App from "./App.svelte";
import { loadForBuyer } from "./lib/ads.js";

// A full-screen ad adds #google_vignette to the address while it shows and steps Back off it as it
// closes. A reload or a restored tab can bring that mark back with no ad up; drop it, or the next
// ad's Back would leave this page. An absolute address, since a path such as "//" would read as a host.
if (location.hash === "#google_vignette") {
  const url = new URL(location.href);
  url.hash = "";
  history.replaceState(history.state, "", url.href);
}

loadForBuyer();

export default mount(App, { target: document.getElementById("app") });

// The worker skips waiting and claims clients, so an update takes effect on the
// next launch without reloading a round in progress. Installed PWAs are rarely
// reloaded, so re-check for a new worker whenever the app returns to the foreground.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  });
}
