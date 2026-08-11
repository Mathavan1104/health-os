/* ==========================================================================
   ORGAN DEFINITIONS
   Real anatomical form, built from the organic toolkit rather than raw
   primitives. Every organ here is asymmetric, has surface relief, and gets
   its silhouette from a profile curve or a displaced blob — the three
   things that separate "anatomy" from "a diagram made of spheres".

   Positions are in the same body-space as body-engine.js (1 unit ~= 10cm).
   Each build() returns a Group; the engine assigns the shared material.
   ========================================================================== */
import { Group, Mesh, Vector3 } from 'three';
import { blob, lathe, tube, displace, squash, addThickness } from './organic.js';

const m = (geo) => new Mesh(addThickness(geo));

export const ORGANS = {
  /* Brain: two hemispheres with a real longitudinal fissure, gyral relief
     from high-frequency displacement, plus cerebellum and brainstem. */
  cns: {
    label: 'Brain & nervous system', pos: [0, 7.35, 0.02], focus: 2.5,
    build: () => {
      const g = new Group();
      for (const s of [-1, 1]) {
        const h = m(blob(0.30, { seg: 56, sx: 0.92, sy: 0.86, sz: 1.06, relief: 0.085, freq: 9.5, seed: s > 0 ? 3 : 8 }));
        h.position.set(s * 0.155, 0.02, -0.02);
        g.add(h);
      }
      const cbl = m(blob(0.175, { seg: 40, sy: 0.58, sz: 0.82, relief: 0.10, freq: 16, seed: 5 }));
      cbl.position.set(0, -0.235, -0.27); g.add(cbl);
      const stem = m(tube([[0, -0.16, -0.10], [0, -0.32, -0.13], [0, -0.50, -0.10]], { r: 0.072, taper: 0.25, steps: 40 }));
      g.add(stem);
      return g;
    }
  },

  /* Thyroid: butterfly — two tapered lobes joined by a thin isthmus. */
  thyroid: {
    label: 'Thyroid', pos: [0, 6.52, 0.20], focus: 1.5,
    build: () => {
      const g = new Group();
      for (const s of [-1, 1]) {
        const lobe = m(blob(0.13, { seg: 36, sx: 0.66, sy: 1.45, sz: 0.70, bias: 0.45, relief: 0.05, freq: 7, seed: s > 0 ? 11 : 12 }));
        lobe.position.set(s * 0.125, -0.01, 0);
        lobe.rotation.z = s * 0.20;
        g.add(lobe);
      }
      const isth = m(tube([[-0.10, -0.05, 0], [0, -0.045, 0.012], [0.10, -0.05, 0]], { r: 0.035, steps: 24 }));
      g.add(isth);
      return g;
    }
  },

  /* Heart: lathe-profiled ventricular mass (apex down), atrial bulge, and
     an aortic arch that actually arches. */
  heart: {
    label: 'Heart & vessels', pos: [-0.16, 5.05, 0.12], focus: 2.0,
    build: () => {
      const g = new Group();
      const ventricles = m(lathe([
        [0.02, -0.36], [0.13, -0.30], [0.24, -0.16], [0.30, 0.02],
        [0.29, 0.16], [0.22, 0.27], [0.10, 0.32], [0.02, 0.33]
      ], { seg: 56, relief: 0.035, freq: 5, seed: 21 }));
      squash(ventricles.geometry, 1.0, 1.0, 0.86);
      ventricles.rotation.z = 0.20;
      g.add(ventricles);
      const atrium = m(blob(0.165, { seg: 36, sy: 0.82, sz: 0.88, relief: 0.05, freq: 7, seed: 22 }));
      atrium.position.set(0.12, 0.26, -0.02); g.add(atrium);
      const aorta = m(tube([
        [0.02, 0.30, 0], [0.04, 0.46, -0.02], [-0.06, 0.56, -0.06],
        [-0.18, 0.50, -0.10], [-0.21, 0.34, -0.12]
      ], { r: 0.062, steps: 48, taper: 0.15 }));
      g.add(aorta);
      return g;
    }
  },

  /* Liver: the large right lobe and smaller left lobe, separated by a
     falciform notch, with the characteristic wedge silhouette. */
  liver: {
    label: 'Liver & metabolism', pos: [0.30, 4.10, 0.10], focus: 2.2,
    build: () => {
      const g = new Group();
      const right = m(blob(0.46, { seg: 52, sx: 1.30, sy: 0.58, sz: 0.76, bias: -0.30, relief: 0.05, freq: 4.2, seed: 31 }));
      right.rotation.z = -0.13; g.add(right);
      const left = m(blob(0.255, { seg: 40, sx: 0.98, sy: 0.50, sz: 0.72, bias: -0.20, relief: 0.055, freq: 5.5, seed: 32 }));
      left.position.set(-0.47, -0.055, 0.03); left.rotation.z = -0.22; g.add(left);
      const gall = m(blob(0.075, { seg: 24, sy: 1.35, relief: 0.03, freq: 8, seed: 33 }));
      gall.position.set(-0.05, -0.17, 0.16); g.add(gall);
      return g;
    }
  },

  /* Kidneys: true bean shape — a blob with a medial hilar indentation. */
  kidney: {
    label: 'Kidneys & electrolytes', pos: [0, 3.30, -0.22], focus: 2.0,
    build: () => {
      const g = new Group();
      for (const s of [-1, 1]) {
        const geo = blob(0.195, { seg: 44, sx: 0.62, sy: 1.22, sz: 0.74, relief: 0.035, freq: 6, seed: s > 0 ? 41 : 42 });
        // carve the hilum: pull vertices on the medial face inward
        const pos = geo.attributes.position, v = new Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          const medial = -s * v.x;                       // +ve on the inward face
          const band = Math.exp(-(v.y * v.y) / 0.004);   // concentrated at mid-height
          if (medial > 0) {
            const k = 1 - 0.55 * band * (medial / 0.13);
            pos.setXYZ(i, v.x * Math.max(0.35, k), v.y, v.z * Math.max(0.6, 1 - 0.25 * band));
          }
        }
        pos.needsUpdate = true; geo.computeVertexNormals();
        const k = m(geo); k.position.set(s * 0.46, 0, 0); k.rotation.z = s * -0.08;
        g.add(k);
      }
      return g;
    }
  },

  /* Pancreas: a tapering comma — head, body, tail. */
  metab: {
    label: 'Pancreas & glucose', pos: [-0.06, 3.66, 0.02], focus: 1.8,
    build: () => {
      const g = new Group();
      const body = m(tube([
        [-0.34, -0.06, 0.02], [-0.12, 0.03, 0], [0.10, 0.05, -0.02], [0.32, -0.02, -0.05]
      ], { r: 0.105, steps: 56, taper: 0.55, radial: 14 }));
      g.add(body);
      const head = m(blob(0.115, { seg: 32, sy: 0.9, relief: 0.05, freq: 8, seed: 51 }));
      head.position.set(-0.36, -0.07, 0.02); g.add(head);
      return g;
    }
  },

  /* Gut: stomach as a lathe-profiled J, plus a genuinely coiled intestine
     that folds back on itself rather than spiralling flat. */
  gut: {
    label: 'Gut & absorption', pos: [0, 2.85, 0.06], focus: 2.2,
    build: () => {
      const g = new Group();
      const stomach = m(lathe([
        [0.02, -0.26], [0.13, -0.20], [0.22, -0.05], [0.245, 0.10],
        [0.20, 0.22], [0.11, 0.30], [0.03, 0.32]
      ], { seg: 48, relief: 0.045, freq: 5, seed: 61 }));
      squash(stomach.geometry, 1.05, 1.0, 0.74);
      stomach.position.set(-0.22, 0.52, 0); stomach.rotation.z = 0.30; g.add(stomach);

      const pts = [];
      for (let i = 0; i <= 120; i++) {
        const t = i / 120, ang = t * Math.PI * 5.4;
        const r = 0.46 - t * 0.16;
        pts.push([
          Math.cos(ang) * r * (1 + 0.16 * Math.sin(ang * 2.7)),
          0.26 - t * 0.80 + 0.05 * Math.sin(ang * 3.1),
          Math.sin(ang) * r * 0.42
        ]);
      }
      g.add(m(tube(pts, { r: 0.088, steps: 200, radial: 12 })));
      return g;
    }
  },

  immune: {
    label: 'Immune system', pos: [0.52, 4.05, -0.12], focus: 1.8,
    build: () => {
      const g = new Group();
      const spleen = m(blob(0.205, { seg: 40, sx: 0.80, sy: 1.16, sz: 0.64, bias: 0.25, relief: 0.05, freq: 6, seed: 71 }));
      spleen.rotation.z = 0.22; g.add(spleen);
      for (const n of [[-0.9, 1.15], [-0.66, 0.42], [-1.0, -1.05], [-0.42, -0.62]]) {
        const node = m(blob(0.055, { seg: 20, sy: 1.2, relief: 0.06, freq: 12, seed: 72 }));
        node.position.set(n[0], n[1], 0); g.add(node);
      }
      return g;
    }
  },

  endo: {
    label: 'Hormones & gonads', pos: [0, 1.58, 0.10], focus: 1.8,
    build: () => {
      const g = new Group();
      for (const s of [-1, 1]) {
        const gd = m(blob(0.12, { seg: 32, sy: 1.15, sz: 0.92, relief: 0.03, freq: 7, seed: s > 0 ? 81 : 82 }));
        gd.position.set(s * 0.17, 0, 0); g.add(gd);
      }
      return g;
    }
  },

  /* Skin: sun-exposed patches on the deltoids and forearms. Deliberately
     peripheral — an earlier chest-plate version occluded every organ. */
  skin: {
    label: 'Skin & photosensitivity', pos: [0, 5.2, 0], focus: 3.8,
    build: () => {
      const g = new Group();
      /* Thin, curved patches that lie ON the limb surface. Earlier these
         were rounded blobs and read as white lumps stuck to the arms — skin
         is a sheet, so the geometry has to be a sheet. sz is small and they
         sit proud of the limb radius, not centred in it. */
      for (const s of [-1, 1]) {
        const delt = m(blob(0.235, { seg: 32, sx: 0.90, sy: 1.25, sz: 0.16, relief: 0.02, freq: 9, seed: 91 }));
        delt.position.set(s * 1.30, -0.05, 0.30); g.add(delt);
        const fore = m(blob(0.175, { seg: 28, sx: 0.85, sy: 1.35, sz: 0.15, relief: 0.02, freq: 10, seed: 92 }));
        fore.position.set(s * 1.53, -1.5, 0.24); g.add(fore);
      }
      return g;
    }
  }
};

/* Muscle layer — the spec called for it and it was missing. Major groups
   only, as smoothed forms wrapping the skeleton; enough to read as
   musculature without pretending to be an anatomy atlas. */
export function buildMuscle() {
  const g = new Group();
  const add = (geo, x, y, z, rz) => { const mm = m(geo); mm.position.set(x, y, z); if (rz) mm.rotation.z = rz; g.add(mm); return mm; };
  for (const s of [-1, 1]) {
    add(blob(0.30, { seg: 32, sx: 0.78, sy: 1.05, sz: 0.62, relief: 0.04, freq: 5, seed: 101 }), s * 0.60, 5.55, 0.02, s * 0.12);   // pectoral
    add(blob(0.26, { seg: 32, sx: 0.82, sy: 0.95, sz: 0.70, relief: 0.04, freq: 5.5, seed: 102 }), s * 1.06, 5.90, 0);              // deltoid
    add(blob(0.20, { seg: 28, sx: 0.72, sy: 1.45, sz: 0.66, relief: 0.045, freq: 6, seed: 103 }), s * 1.28, 5.10, 0.03, s * 0.13);  // biceps
    add(blob(0.17, { seg: 28, sx: 0.70, sy: 1.40, sz: 0.62, relief: 0.045, freq: 6.5, seed: 104 }), s * 1.52, 3.70, 0.02);          // forearm
    add(blob(0.31, { seg: 32, sx: 0.80, sy: 1.55, sz: 0.78, relief: 0.04, freq: 4.5, seed: 105 }), s * 0.44, 0.78, 0.02);           // quadriceps
    add(blob(0.24, { seg: 28, sx: 0.78, sy: 1.30, sz: 0.76, relief: 0.045, freq: 5, seed: 106 }), s * 0.46, -0.90, -0.02);          // calf
  }
  add(blob(0.34, { seg: 36, sx: 1.32, sy: 0.92, sz: 0.62, relief: 0.05, freq: 4, seed: 107 }), 0, 3.55, 0.10);                      // abdominal
  add(blob(0.40, { seg: 36, sx: 1.18, sy: 0.85, sz: 0.66, relief: 0.045, freq: 4, seed: 108 }), 0, 5.05, -0.22);                    // lats/back
  return g;
}

export default ORGANS;
