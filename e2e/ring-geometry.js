/** @typedef {[x: number, y: number]} Point */

// Runs in the page: where each card face is drawn and how far apart two drawn faces are. Sent to the page as source,
// so it can't use anything outside itself.
function ringGeometry() {
  /**
   * A computed style value, with `none` read as `unset`.
   * @param {string} value
   * @param {string} unset
   */
  const orUnset = (value, unset) => (value === "none" ? unset : value);
  /**
   * The two parts of a computed value; the second is left out when it equals `omitted`, or the first when not given.
   * @param {string} value
   * @param {string} [omitted]
   * @returns {[string, string]}
   */
  const parts = (value, omitted) => {
    const [x = "", y = omitted ?? x] = value.split(" ");
    return [x, y];
  };
  /**
   * A length in pixels, with percentages taken of `size`.
   * @param {string} value
   * @param {number} size
   */
  const length = (value, size) => (value.endsWith("%") ? (parseFloat(value) / 100) * size : parseFloat(value));

  /**
   * The face's own translate, rotate, scale and transform about its transform origin, from its slot's place in the line.
   * @param {HTMLElement} face
   * @param {CSSStyleDeclaration} style
   */
  const drawnMatrix = (face, style) => {
    const slot = face.closest(".slot");
    if (!slot) throw new Error("the card face is not in a slot");
    const { left, top } = slot.getBoundingClientRect();
    const [ox = 0, oy = 0] = style.transformOrigin.split(" ").map(parseFloat);
    const [tx, ty] = parts(orUnset(style.translate, "0px"), "0px");
    const [sx, sy] = parts(orUnset(style.scale, "1"));
    return new DOMMatrix()
      .translate(left + face.offsetLeft + ox, top + face.offsetTop + oy)
      .translate(length(tx, face.offsetWidth), length(ty, face.offsetHeight))
      .rotate(parseFloat(orUnset(style.rotate, "0deg")))
      .scale(Number(sx), Number(sy))
      .multiply(new DOMMatrix(style.transform))
      .translate(-ox, -oy);
  };

  /**
   * The face's rounded corners, sampled along the outline, clockwise.
   * @param {number} w
   * @param {number} h
   * @param {number} r
   * @param {DOMMatrix} matrix
   */
  const outline = (w, h, r, matrix) => {
    /** @type {[cx: number, cy: number, from: number][]} */
    const corners = [[w - r, r, -90], [w - r, h - r, 0], [r, h - r, 90], [r, r, 180]];
    /** @type {Point[]} */
    const points = [];
    for (const [cx, cy, from] of corners) {
      for (let k = 0; k <= 8; k++) {
        const a = ((from + (k * 90) / 8) * Math.PI) / 180;
        const p = matrix.transformPoint({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
        points.push([p.x, p.y]);
      }
    }
    return points;
  };

  /**
   * Where a card face is drawn, and how far its verdict ring reaches (0 without a verdict).
   * @param {HTMLElement} face
   */
  const shape = (face) => {
    const style = getComputedStyle(face);
    const matrix = drawnMatrix(face, style);
    const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    return {
      points: outline(face.offsetWidth, face.offsetHeight, parseFloat(style.borderTopLeftRadius), matrix),
      ring: face.matches(".good, .bad") ? reach * Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) : 0,
    };
  };

  /**
   * @param {Point[]} poly
   * @returns {[Point, Point][]}
   */
  const edges = (poly) => poly.map((a, i) => [a, poly[(i + 1) % poly.length] ?? a]);
  /**
   * @param {Point} p
   * @param {Point[]} poly
   */
  const inside = (p, poly) =>
    edges(poly).every(([a, b]) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0);
  /**
   * @param {Point} p
   * @param {Point} a
   * @param {Point} b
   */
  const toSegment = (p, a, b) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  /**
   * The shortest distance from a corner point of `Q` to an edge of `P`.
   * @param {Point[]} P
   * @param {Point[]} Q
   */
  const nearest = (P, Q) => Math.min(...edges(P).flatMap(([a, b]) => Q.map((q) => toSegment(q, a, b))));
  /**
   * Distance between two shapes; negative when they overlap.
   * @param {Point[]} A
   * @param {Point[]} B
   */
  const apart = (A, B) => {
    if (A.some((p) => inside(p, B)) || B.some((p) => inside(p, A))) return -1;
    return Math.min(nearest(A, B), nearest(B, A));
  };

  /**
   * The tightest clearance between neighboring faces (ring included), or null with fewer than two faces.
   * @type {Window["__ring"]["tightest"]}
   */
  const tightest = (faces) => {
    const shapes = faces.map(shape);
    /** @type {ReturnType<typeof tightest>} */
    let worst = null;
    for (const [i, a] of shapes.entries()) {
      const b = shapes[i + 1];
      if (!b) break;
      const clear = apart(a.points, b.points) - Math.max(a.ring, b.ring);
      if (!worst || clear < worst.clear) worst = { clear: Number(clear.toFixed(2)), cards: [i, i + 1] };
    }
    return worst;
  };
  return { tightest };
}

/**
 * Makes `window.__ring.tightest(faces)` available on every page the test opens.
 * @param {import("@playwright/test").Page} page
 */
export const installRingGeometry = (page) => page.addInitScript(`window.__ring = (${ringGeometry.toString()})()`);
