/* ==========================================================================
   ORGANIC FORM TOOLKIT
   The body engine originally drew organs as raw primitives — a 14-segment
   sphere for the brain, ellipsoids for kidneys. That reads as a diagram,
   not anatomy, because real organs have three properties primitives lack:
   they are ASYMMETRIC, they have SURFACE RELIEF, and their silhouettes are
   built from continuous curves rather than a single radius.

   This module supplies those three things as reusable builders, so organ
   definitions stay declarative and the quality lives in one place.

   Everything is still procedural — no mesh assets — because the app ships
   as a folder you double-click, and a sculpted GLB would be megabytes.
   ========================================================================== */
import {
  BufferAttribute, CatmullRomCurve3, LatheGeometry, SphereGeometry,
  TubeGeometry, Vector2, Vector3
} from 'three';

/* ── deterministic value noise ────────────────────────────────────────────
   Seeded so the body looks identical every load — anatomy that reshuffles
   on refresh would read as broken rather than organic. */
function hash3(x, y, z, seed) {
  let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.13) * 43758.5453;
  return h - Math.floor(h);
}
function smooth(t) { return t * t * (3 - 2 * t); }
function valueNoise(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = smooth(xf), v = smooth(yf), w = smooth(zf);
  let n = 0;
  for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
    const wgt = (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
    n += wgt * hash3(xi + dx, yi + dy, zi + dz, seed);
  }
  return n * 2 - 1;
}
/** Two octaves is enough for organ-scale relief and stays cheap. */
function fbm(x, y, z, seed) {
  return valueNoise(x, y, z, seed) * 0.65 + valueNoise(x * 2.3, y * 2.3, z * 2.3, seed + 7) * 0.35;
}

/** Displaces every vertex along its normal by seeded noise, then
 *  recomputes normals so lighting follows the new surface. This is what
 *  turns a sphere into something that reads as tissue. */
export function displace(geo, amount, freq, seed) {
  const pos = geo.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const len = v.length() || 1e-6;
    const n = fbm(v.x * freq, v.y * freq, v.z * freq, seed || 1);
    const scale = 1 + n * amount;
    pos.setXYZ(i, v.x * scale, v.y * scale, v.z * scale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Non-uniform scale applied to the geometry itself (not the mesh), so
 *  displacement above operates in the organ's real proportions. */
export function squash(geo, sx, sy, sz) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * sx, pos.getY(i) * sy, pos.getZ(i) * sz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** A smooth, high-resolution blob: the base form for most soft organs.
 *  `bias` shifts mass toward one end so it isn't a symmetric ball. */
export function blob(r, opts) {
  opts = opts || {};
  const geo = new SphereGeometry(r, opts.seg || 48, opts.seg ? Math.round(opts.seg * 0.75) : 36);
  if (opts.bias) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / r;                       // -1..1
      const k = 1 + opts.bias * y;                      // taper one end
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
    }
    pos.needsUpdate = true;
  }
  squash(geo, opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  displace(geo, opts.relief ?? 0.045, opts.freq ?? 3.2, opts.seed ?? 1);
  return geo;
}

/** Lathe a silhouette from (radius, height) pairs — the right tool for
 *  anything whose profile is its defining feature (torso, stomach, heart
 *  chambers). Points are smoothed through a spline so the surface has no
 *  visible facets between control points. */
export function lathe(profile, opts) {
  opts = opts || {};
  const pts = profile.map(([x, y]) => new Vector3(x, y, 0));
  const curve = new CatmullRomCurve3(pts);
  const n = opts.samples || 64;
  const sampled = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n);
    sampled.push(new Vector2(Math.max(0.0001, p.x), p.y));
  }
  const geo = new LatheGeometry(sampled, opts.seg || 56);
  if (opts.relief) displace(geo, opts.relief, opts.freq ?? 3, opts.seed ?? 2);
  geo.computeVertexNormals();
  return geo;
}

/** A tapered, curving tube along a spline — vessels, intestine, nerves,
 *  gland stalks. Radius can vary along the length. */
export function tube(points, opts) {
  opts = opts || {};
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(p[0], p[1], p[2])), !!opts.closed);
  const geo = new TubeGeometry(curve, opts.steps || 96, opts.r || 0.05, opts.radial || 12, !!opts.closed);
  if (opts.taper) {
    // taper radius along the tube by scaling each ring toward its centre
    const pos = geo.attributes.position;
    const steps = opts.steps || 96, radial = (opts.radial || 12) + 1;
    const v = new Vector3(), c = new Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const k = 1 - opts.taper * t;
      curve.getPoint(t, c);
      for (let j = 0; j < radial; j++) {
        const idx = i * radial + j;
        if (idx >= pos.count) continue;
        v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k).add(c);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

/** Adds a per-vertex "thickness" attribute driven by how far a vertex sits
 *  from the form's core. The body engine feeds this into a fresnel-style
 *  rim term so thin edges glow the way translucent tissue does — a cheap
 *  stand-in for subsurface scattering that costs one attribute. */
export function addThickness(geo) {
  const pos = geo.attributes.position;
  const t = new Float32Array(pos.count);
  let max = 0;
  for (let i = 0; i < pos.count; i++) {
    const d = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i));
    t[i] = d; if (d > max) max = d;
  }
  for (let i = 0; i < t.length; i++) t[i] = max ? t[i] / max : 1;
  geo.setAttribute('aThickness', new BufferAttribute(t, 1));
  return geo;
}
