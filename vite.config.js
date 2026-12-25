import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { VitePWA } from "vite-plugin-pwa";

const icons = [
  ...[192, 512].map((size) => ({
    src: `/images/icons/icon-${String(size)}x${String(size)}.png`,
    sizes: `${String(size)}x${String(size)}`,
    type: "image/png",
  })),
  // Made by scripts/icons.mjs: the art inside the safe zone on a full background.
  { src: "/images/icons/icon-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: {
        name: "Optics",
        short_name: "Optics",
        description: "Optics: a game based on the Illusion card game",
        id: "/",
        start_url: "/",
        display: "standalone",
        background_color: "#181a1e",
        theme_color: "#fdeacc",
        icons,
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,woff2}"],
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
});
