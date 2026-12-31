/** What the tests read from the page: the running game (dev builds only) and the geometry from ring-geometry.js. */
interface Window {
  __game: {
    line: { id: number; counts: Record<string, number> }[];
    pending: { id: number; seed: number; src: string } | null;
    slot: number | null;
    target: string;
    challenge: () => void;
  };
  /** Counted by tap-response.spec.js. */
  __draws: number;
  __encoded: number;
  __drawsBeforeFrame: number;
  /** Set by stale-draw.spec.js, which holds back one card's encoding. */
  __releaseHeldCard?: () => void;
  __heldBlob?: Blob;
  __heldSrc?: string;
  __revoked: string[];
  __ring: { tightest: (faces: HTMLElement[]) => { clear: number; cards: [number, number] } | null };
}
