/* ==========================================================================
   ISO — isometric primitives
   ==========================================================================
   The first pass drew buildings as flat front-facing shapes: a rectangle
   with a triangle on top. That is an ICON, and it is why the village read
   as a diagram rather than as a place. This genre is isometric, and
   isometric is not a style you approximate — either the projection is
   consistent across every object and the scene has a coherent light
   direction, or the eye rejects the whole thing.

   So: one projection, one light. Screen position is

       sx = (x - y) · W          sy = (x + y) · H - z

   with W = 2H, the standard 2:1 dimetric ratio. Every surface in the scene
   goes through P(). The camera sits south of the plot, so from any solid
   the visible faces are the TOP, the +x wall (lit, facing right) and the
   +y wall (shaded, facing left). Light comes from the upper left, which is
   why the +x face carries the highlight and the +y face the shadow.

   Everything is generated rather than hand-drawn because the app ships as
   one double-click HTML file with no asset directory — and because a
   building whose geometry is computed can be resized, restacked and
   re-tinted by time of day without anybody redrawing it.
   ========================================================================== */

export const W = 34, H = 17;                       // half-width, half-height of a tile
export const P = (x, y, z = 0) => [ (x - y) * W, (x + y) * H - z ];
const f = n => (Math.round(n * 100) / 100);
const pts = arr => arr.map(p => f(p[0]) + ',' + f(p[1])).join(' ');

/* Outline weight is uniform across the whole scene. Varying it reads as
   sloppy vector art; holding it constant is what makes disparate shapes
   look like one asset set. */
export const INK = '#2c1a08';
export const OUT = (w = 3) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

export function poly(points, fill, sw = 3, extra = ''){
  return `<polygon points="${pts(points)}" fill="${fill}" ${OUT(sw)} ${extra}/>`;
}
/* A face with no outline — used for the inner highlight and shading passes
   that sit on top of an already-outlined solid. */
export function face(points, fill, extra = ''){
  return `<polygon points="${pts(points)}" fill="${fill}" stroke="none" ${extra}/>`;
}

/* ── a solid box ──────────────────────────────────────────────────────────
   Three visible faces, drawn back to front. `t` is the top colour, `r` the
   lit +x wall, `l` the shaded +y wall. Drawing the two walls before the top
   means the top's outline sits over their upper edges, which is what gives
   a chunky object its carved silhouette instead of a wireframe look. */
export function box(x, y, w, d, z0, z1, t, r, l, sw = 3){
  const A = P(x, y, z1), B = P(x + w, y, z1), C = P(x + w, y + d, z1), D = P(x, y + d, z1);
  const b = P(x + w, y, z0), c = P(x + w, y + d, z0), e = P(x, y + d, z0);
  return poly([B, C, c, b], r, sw) + poly([D, C, c, e], l, sw) + poly([A, B, C, D], t, sw);
}

/* ── a hip roof ───────────────────────────────────────────────────────────
   Apex over the centre, eaves overhanging by `ov`. Two faces visible; the
   ridge from the near corner to the apex gets a highlight so the roof reads
   as two planes meeting rather than as a flat pentagon. */
export function roof(x, y, w, d, z, rise, ov, r, l, sw = 3){
  const x0 = x - ov, y0 = y - ov, x1 = x + w + ov, y1 = y + d + ov;
  const B = P(x1, y0, z), C = P(x1, y1, z), D = P(x0, y1, z), A = P(x0, y0, z);
  const K = P(x + w / 2, y + d / 2, z + rise);
  return (
    poly([A, B, K], r, sw) +                                   // back-right, mostly hidden
    poly([A, D, K], l, sw) +
    poly([B, C, K], r, sw) +
    poly([D, C, K], l, sw) +
    `<path d="M${f(C[0])} ${f(C[1])} L${f(K[0])} ${f(K[1])}" stroke="rgba(255,255,255,.42)" stroke-width="${sw}" stroke-linecap="round" fill="none"/>` +
    `<path d="M${f(D[0])} ${f(D[1])} L${f(K[0])} ${f(K[1])}" stroke="rgba(0,0,0,.16)" stroke-width="${sw * 0.8}" stroke-linecap="round" fill="none"/>`
  );
}

/* Eave fascia: the thin lip under the roof edge. Small detail, but it is
   the difference between "roof" and "coloured triangle". */
export function eaves(x, y, w, d, z, ov, th, r, l){
  const x0 = x - ov, y0 = y - ov, x1 = x + w + ov, y1 = y + d + ov;
  const B = P(x1, y0, z), C = P(x1, y1, z), D = P(x0, y1, z);
  const b = P(x1, y0, z - th), c = P(x1, y1, z - th), e = P(x0, y1, z - th);
  return poly([B, C, c, b], r, 3) + poly([D, C, c, e], l, 3);
}

/* A flat diamond on the ground — tiles, shadows, plots. */
export function tile(x, y, w, d, fill, z = 0, sw = 0){
  const p = [P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)];
  return sw ? poly(p, fill, sw) : face(p, fill);
}

/* Soft contact shadow. A hard diamond reads as a hole in the ground, so
   this is an ellipse in screen space, matched to the footprint. */
export function shadow(x, y, w, d){
  const c = P(x + w / 2, y + d / 2, 0);
  return `<ellipse cx="${f(c[0])}" cy="${f(c[1])}" rx="${f((w + d) * W * 0.42)}" ry="${f((w + d) * H * 0.42)}" fill="rgba(24,52,18,.28)" stroke="none"/>`;
}

/* Draw order. Isometric scenes have no z-buffer, so depth is entirely a
   question of what you paint last: greater (x + y) is nearer the camera. */
export function depth(o){ return (o.x + o.w / 2) + (o.y + o.d / 2); }
