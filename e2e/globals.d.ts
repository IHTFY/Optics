/** What the tests read from the page: the running game (dev builds only) and the geometry from ring-geometry.js. */
interface Window {
  __game: { line: object[]; pending: object | null; slot: number | null };
  __ring: { tightest: (faces: HTMLElement[]) => { clear: number; cards: [number, number] } | null };
}
