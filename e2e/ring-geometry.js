// Runs in the page: where each card face is drawn and how far apart two drawn faces are. Sent to the page as source,
// so it can't use anything outside itself.
function ringGeometry() {
  // Where a card face is drawn: its slot's place in the line, then the face's own translate, rotate, scale and
  // transform about its transform origin.
  const shape = (face) => {
    const style = getComputedStyle(face);
    const [w, h] = [face.offsetWidth, face.offsetHeight];
    const slot = face.closest(".slot").getBoundingClientRect();
    const [ox, oy] = style.transformOrigin.split(" ").map(parseFloat);
    const [tx, ty = "0px"] = style.translate === "none" ? ["0px"] : style.translate.split(" ");
    const length = (v, size) => (v.endsWith("%") ? (parseFloat(v) / 100) * size : parseFloat(v));
    const [sx, sy = sx] = style.scale === "none" ? ["1"] : style.scale.split(" ");
    const matrix = new DOMMatrix()
      .translate(slot.left + face.offsetLeft + ox, slot.top + face.offsetTop + oy)
      .translate(length(tx, w), length(ty, h))
      .rotate(style.rotate === "none" ? 0 : parseFloat(style.rotate))
      .scale(Number(sx), Number(sy))
      .multiply(new DOMMatrix(style.transform === "none" ? undefined : style.transform))
      .translate(-ox, -oy);
    // The rounded corners, sampled along the outline, clockwise.
    const r = parseFloat(style.borderTopLeftRadius);
    const points = [];
    for (const [cx, cy, from] of [[w - r, r, -90], [w - r, h - r, 0], [r, h - r, 90], [r, r, 180]]) {
      for (let k = 0; k <= 8; k++) {
        const a = ((from + k * 90 / 8) * Math.PI) / 180;
        const p = matrix.transformPoint({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
        points.push([p.x, p.y]);
      }
    }
    const ring = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    return { points, ring: ring * Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) };
  };
  const inside = (p, poly) => poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0;
  });
  const toSegment = (p, a, b) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  // Distance between two shapes; negative when they overlap.
  const apart = (A, B) => {
    if (A.some((p) => inside(p, B)) || B.some((p) => inside(p, A))) return -1;
    let d = Infinity;
    for (const [P, Q] of [[A, B], [B, A]]) {
      for (let i = 0; i < P.length; i++) for (const q of Q) d = Math.min(d, toSegment(q, P[i], P[(i + 1) % P.length]));
    }
    return d;
  };
  // The tightest clearance between neighboring faces (ring included), or null with fewer than two faces.
  const tightest = (faces) => {
    const shapes = faces.map(shape);
    let worst = null;
    for (let i = 1; i < shapes.length; i++) {
      const [a, b] = [shapes[i - 1], shapes[i]];
      const rings = [faces[i - 1], faces[i]].map((face, k) => (face.matches(".good, .bad") ? [a, b][k].ring : 0));
      const clear = apart(a.points, b.points) - Math.max(...rings);
      if (!worst || clear < worst.clear) worst = { clear: +clear.toFixed(2), cards: [i - 1, i] };
    }
    return worst;
  };
  return { tightest };
}

/** Makes `window.__ring.tightest(faces)` available on every page the test opens. */
export const installRingGeometry = (page) => page.addInitScript(`window.__ring = (${ringGeometry})()`);
