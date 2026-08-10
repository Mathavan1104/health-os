/* ==========================================================================
   BODY ENGINE — WebGL biological renderer
   A real Three.js scene, not an illustration: layered anatomy, per-organ
   state driven by the user's actual stack, particle transport along
   circulatory paths, and a camera that flies rather than teleports.

   Two constraints shaped every decision here:

   1. ALL GEOMETRY IS PROCEDURAL. No .glb/.gltf/.obj assets, because the app
      ships as one double-click HTML file and a mesh asset would have to be
      a second file or a multi-megabyte base64 blob. Everything below is
      built from primitives and lathe profiles at runtime.

   2. IT IS DATA-DRIVEN, NOT DECORATIVE. Organ colour, glow and pulse come
      from SYSTEMS + the compounds actually in your stack and the interaction
      flags that actually fire — so the body is a readout, not an animation
      playing next to the data.

   The engine owns no app state. It exposes an imperative API and takes a
   plain descriptor array, so it can be reused for any future scene.
   ========================================================================== */
import {
  Scene, PerspectiveCamera, WebGLRenderer, Color, Fog, Group, Mesh,
  MeshStandardMaterial, MeshBasicMaterial, SphereGeometry, CapsuleGeometry,
  LatheGeometry, BoxGeometry, TorusGeometry, Vector2, Vector3, Raycaster,
  AmbientLight, DirectionalLight, PointLight, HemisphereLight,
  BufferGeometry, BufferAttribute, Points, PointsMaterial, AdditiveBlending,
  CatmullRomCurve3, TubeGeometry, DoubleSide, BackSide, MathUtils, Clock
} from 'three';
/* Postprocessing — bloom is what turns flat emissive organs into something
   that reads as volumetric glow. These live in three/examples/jsm and are
   bundled by Vite like any other module, so the single-file build is
   unaffected. */
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/* ── layer registry ─────────────────────────────────────────────────────
   Each anatomical layer is an independently toggleable Group, which is what
   makes "peel the body apart" work without rebuilding the scene. */
export const LAYERS = [
  { k: 'skin',     n: 'Skin',           d: 'Translucent outer surface' },
  { k: 'skeleton', n: 'Skeleton',       d: 'Skull, spine, ribcage, pelvis' },
  { k: 'organs',   n: 'Organs',         d: 'Driven by your stack' },
  { k: 'glands',   n: 'Glands',         d: 'Endocrine sources — hypothalamus to gonads' },
  { k: 'vascular', n: 'Circulation',    d: 'Transport paths and flow' },
  { k: 'hormones', n: 'Hormone flow',   d: 'Live secretion and feedback loops' },
  { k: 'nervous',  n: 'Nervous system', d: 'Central signalling' }
];

const TISSUE = 0x6f8299;

/** Human proportions in engine units (1 unit ~= 10 cm, ~17.5 units tall).
 *  Kept in one place so organ placement below reads against known landmarks
 *  rather than magic numbers scattered through the builders. */
const P = {
  headY: 7.35, headR: 0.62,
  neckY: 6.62,
  shoulderY: 6.25, hipY: 1.62,
  chestZ: 0.60          // torso is elliptical, not circular
};

/* ── procedural anatomy ─────────────────────────────────────────────────── */

/** Torso as a lathe profile — narrows at the waist and widens at the chest,
 *  which a scaled capsule cannot do. Profile is (radius, height) pairs. */
function torsoGeometry(){
  const pts = [
    [0.06, 1.50], [0.86, 1.66], [1.02, 2.30], [0.96, 3.05], [0.88, 3.70],
    [0.94, 4.45], [1.08, 5.25], [1.16, 5.85], [1.02, 6.24], [0.62, 6.46], [0.06, 6.54]
  ].map(([x, y]) => new Vector2(x, y));
  return new LatheGeometry(pts, 48);
}

function buildSkin(){
  const g = new Group();
  const mat = new MeshStandardMaterial({
    color: TISSUE, transparent: true, opacity: 0.13, roughness: 0.55,
    metalness: 0.05, side: DoubleSide, depthWrite: false
  });
  // faint rim shell so the silhouette reads even at low opacity
  const rim = new MeshBasicMaterial({ color: 0x8fb6cc, transparent: true, opacity: 0.055, side: BackSide, depthWrite: false });

  const torso = new Mesh(torsoGeometry(), mat);
  torso.scale.z = P.chestZ; g.add(torso);
  const torsoRim = new Mesh(torsoGeometry(), rim);
  torsoRim.scale.set(1.03, 1.01, P.chestZ * 1.06); g.add(torsoRim);

  const head = new Mesh(new SphereGeometry(P.headR, 32, 24), mat);
  head.position.y = P.headY; head.scale.z = 0.88; g.add(head);
  const headRim = new Mesh(new SphereGeometry(P.headR * 1.05, 24, 18), rim);
  headRim.position.y = P.headY; headRim.scale.z = 0.88; g.add(headRim);

  const neck = new Mesh(new CapsuleGeometry(0.24, 0.34, 6, 14), mat);
  neck.position.y = P.neckY; g.add(neck);

  // limbs, mirrored
  for (const s of [-1, 1]){
    const upperArm = new Mesh(new CapsuleGeometry(0.21, 1.35, 6, 14), mat);
    upperArm.position.set(s * 1.28, 5.15, 0); upperArm.rotation.z = s * 0.13; g.add(upperArm);
    const foreArm = new Mesh(new CapsuleGeometry(0.175, 1.25, 6, 14), mat);
    foreArm.position.set(s * 1.52, 3.65, 0); foreArm.rotation.z = s * 0.06; g.add(foreArm);
    const thigh = new Mesh(new CapsuleGeometry(0.3, 1.6, 6, 14), mat);
    thigh.position.set(s * 0.44, 0.72, 0); g.add(thigh);
    const shin = new Mesh(new CapsuleGeometry(0.235, 1.55, 6, 14), mat);
    shin.position.set(s * 0.46, -0.98, 0); g.add(shin);
  }
  return g;
}

function buildSkeleton(){
  const g = new Group();
  const bone = new MeshStandardMaterial({ color: 0xdfe7ef, roughness: 0.85, metalness: 0.02,
    transparent: true, opacity: 0.72 });

  const skull = new Mesh(new SphereGeometry(P.headR * 0.86, 24, 18), bone);
  skull.position.y = P.headY; skull.scale.z = 0.9; g.add(skull);

  // spine as stacked vertebrae — reads as anatomy at zoom, cheap at distance
  for (let i = 0; i < 18; i++){
    const t = i / 17;
    const v = new Mesh(new BoxGeometry(0.17, 0.14, 0.17), bone);
    v.position.set(0, MathUtils.lerp(P.hipY, P.neckY - 0.1, t), -0.30 + Math.sin(t * Math.PI) * 0.10);
    g.add(v);
  }
  // ribcage
  for (let i = 0; i < 7; i++){
    const y = 4.28 + i * 0.30;
    const r = 0.98 - Math.abs(i - 2.6) * 0.055;
    const rib = new Mesh(new TorusGeometry(r, 0.032, 6, 40, Math.PI * 1.24), bone);
    rib.position.set(0, y, -0.06); rib.rotation.set(Math.PI / 2, 0, -Math.PI * 0.62);
    rib.scale.z = P.chestZ; g.add(rib);
  }
  const pelvis = new Mesh(new TorusGeometry(0.62, 0.13, 8, 28, Math.PI * 1.1), bone);
  pelvis.position.set(0, 1.66, 0); pelvis.rotation.set(Math.PI / 2, 0, -Math.PI * 0.55);
  pelvis.scale.z = 0.72; g.add(pelvis);

  for (const s of [-1, 1]){
    const clav = new Mesh(new CapsuleGeometry(0.045, 0.62, 4, 8), bone);
    clav.position.set(s * 0.44, 6.14, 0.18); clav.rotation.z = Math.PI / 2 + s * 0.18; g.add(clav);
    const femur = new Mesh(new CapsuleGeometry(0.075, 1.5, 4, 8), bone);
    femur.position.set(s * 0.44, 0.72, 0); g.add(femur);
    const tibia = new Mesh(new CapsuleGeometry(0.062, 1.45, 4, 8), bone);
    tibia.position.set(s * 0.46, -0.98, 0); g.add(tibia);
    const humerus = new Mesh(new CapsuleGeometry(0.055, 1.2, 4, 8), bone);
    humerus.position.set(s * 1.28, 5.15, 0); humerus.rotation.z = s * 0.13; g.add(humerus);
  }
  return g;
}

/** Anatomical placement + a builder per organ. Keys match SYSTEMS[].k in
 *  bodysystems.js so the view can bind live stack data straight onto these
 *  without a translation table. */
const ORGANS = {
  cns: { label: 'Brain & nervous system', pos: [0, P.headY, 0.02], focus: 2.5,
    build: () => { const g = new Group();
      const l = new SphereGeometry(0.30, 20, 16);
      const a = new Mesh(l); a.position.x = -0.16; g.add(a);
      const b = new Mesh(l); b.position.x = 0.16; g.add(b);
      const stem = new Mesh(new CapsuleGeometry(0.075, 0.3, 4, 10)); stem.position.y = -0.32; g.add(stem);
      const cbl = new Mesh(new SphereGeometry(0.17, 14, 10)); cbl.position.set(0, -0.22, -0.26); cbl.scale.y = 0.62; g.add(cbl);
      return g; } },
  thyroid: { label: 'Thyroid', pos: [0, 6.52, 0.2], focus: 1.5,
    build: () => { const g = new Group();
      for (const s of [-1, 1]){ const lobe = new Mesh(new SphereGeometry(0.13, 14, 10));
        lobe.position.set(s * 0.13, 0, 0); lobe.scale.set(0.72, 1.35, 0.72); g.add(lobe); }
      const isth = new Mesh(new BoxGeometry(0.16, 0.09, 0.09)); g.add(isth); return g; } },
  heart: { label: 'Heart & vessels', pos: [-0.16, 5.05, 0.12], focus: 2.0,
    build: () => { const g = new Group();
      const v = new Mesh(new SphereGeometry(0.30, 20, 16)); v.scale.set(0.92, 1.16, 0.86); g.add(v);
      const at = new Mesh(new SphereGeometry(0.17, 14, 10)); at.position.set(0.11, 0.25, 0); g.add(at);
      const ao = new Mesh(new TorusGeometry(0.17, 0.055, 8, 20, Math.PI * 1.1));
      ao.position.set(0, 0.32, 0); ao.rotation.set(0, 0, -0.3); g.add(ao);
      return g; } },
  liver: { label: 'Liver & metabolism', pos: [0.30, 4.10, 0.10], focus: 2.2,
    build: () => { const g = new Group();
      const big = new Mesh(new SphereGeometry(0.46, 18, 14)); big.scale.set(1.28, 0.60, 0.74); g.add(big);
      const small = new Mesh(new SphereGeometry(0.26, 14, 10));
      small.position.set(-0.44, -0.07, 0.04); small.scale.set(0.92, 0.58, 0.72); g.add(small);
      return g; } },
  kidney: { label: 'Kidneys & electrolytes', pos: [0, 3.30, -0.22], focus: 2.0,
    build: () => { const g = new Group();
      for (const s of [-1, 1]){ const k = new Mesh(new SphereGeometry(0.19, 14, 10));
        k.position.set(s * 0.46, 0, 0); k.scale.set(0.62, 1.22, 0.72); g.add(k); }
      return g; } },
  metab: { label: 'Pancreas & glucose', pos: [-0.06, 3.66, 0.02], focus: 1.8,
    build: () => { const g = new Group();
      const p = new Mesh(new CapsuleGeometry(0.10, 0.62, 5, 12));
      p.rotation.z = Math.PI / 2 - 0.24; g.add(p); return g; } },
  gut: { label: 'Gut & absorption', pos: [0, 2.85, 0.06], focus: 2.2,
    build: () => { const g = new Group();
      const st = new Mesh(new SphereGeometry(0.26, 16, 12));
      st.position.set(-0.22, 0.52, 0); st.scale.set(1.05, 0.78, 0.72); g.add(st);
      // coiled intestine — a real curve, so it reads as anatomy up close
      const pts = [];
      for (let i = 0; i <= 60; i++){ const t = i / 60, ang = t * Math.PI * 6.2;
        pts.push(new Vector3(Math.cos(ang) * (0.44 - t * 0.10), 0.24 - t * 0.72, Math.sin(ang) * 0.20)); }
      const tube = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 90, 0.085, 8, false));
      g.add(tube); return g; } },
  immune: { label: 'Immune system', pos: [0.52, 4.05, -0.12], focus: 1.8,
    build: () => { const g = new Group();
      const spleen = new Mesh(new SphereGeometry(0.20, 14, 10)); spleen.scale.set(0.82, 1.18, 0.66); g.add(spleen);
      for (const n of [[-0.9, 1.15], [-0.66, 0.42], [-1.0, -1.05]]){
        const node = new Mesh(new SphereGeometry(0.055, 8, 6)); node.position.set(n[0], n[1], 0); g.add(node); }
      return g; } },
  endo: { label: 'Hormones & gonads', pos: [0, 1.58, 0.10], focus: 1.8,
    build: () => { const g = new Group();
      for (const s of [-1, 1]){ const gd = new Mesh(new SphereGeometry(0.115, 12, 9));
        gd.position.set(s * 0.17, 0, 0); g.add(gd); }
      const adr = new Mesh(new SphereGeometry(0.10, 10, 8));
      adr.position.set(0, 2.0, -0.2); g.add(adr); return g; } },
  /* Skin is a surface, not a lump — represented as small patches on the
     sun-exposed sites (deltoids, forearms) rather than a slab on the chest.
     An earlier chest-plate version physically occluded every other organ
     from the front, which is why this is deliberately peripheral and thin. */
  skin: { label: 'Skin & photosensitivity', pos: [0, 5.2, 0], focus: 3.8,
    build: () => { const g = new Group();
      for (const s of [-1, 1]){
        const delt = new Mesh(new SphereGeometry(0.22, 14, 10));
        delt.position.set(s * 1.34, -0.05, 0.06); delt.scale.set(0.85, 1.1, 0.55); g.add(delt);
        const fore = new Mesh(new SphereGeometry(0.17, 12, 9));
        fore.position.set(s * 1.55, -1.5, 0.04); fore.scale.set(0.8, 1.25, 0.5); g.add(fore);
      }
      return g; } }
};

/* ── endocrine gland system ─────────────────────────────────────────────
   Glands are modelled separately from the SYSTEMS-derived organs above
   because they are *sources* in the hormone-transport simulation, not just
   targets of compound load. Each has a secretion colour and a list of the
   hormones it releases, which the particle system reads directly. Positions
   are anatomical against the same landmarks as ORGANS. */
export const GLANDS = {
  hypothalamus: { label: 'Hypothalamus', pos: [0, 7.22, -0.05], r: 0.085, color: 0xc084fc,
    secretes: ['TRH', 'CRH', 'GnRH'], d: 'Master regulator — releases the releasing-hormones that drive the pituitary.' },
  pituitary: { label: 'Pituitary', pos: [0, 7.02, 0.02], r: 0.075, color: 0x818cf8,
    secretes: ['TSH', 'ACTH', 'LH', 'FSH', 'GH'], d: 'Relays hypothalamic signals into the tropic hormones that drive peripheral glands.' },
  pineal: { label: 'Pineal', pos: [0, 7.18, -0.30], r: 0.06, color: 0x60a5fa,
    secretes: ['Melatonin'], d: 'Secretes melatonin on a circadian schedule, signalling biological night.' },
  thyroidG: { label: 'Thyroid', pos: [0, 6.52, 0.20], r: 0.10, color: 0xfbbf24,
    secretes: ['T4', 'T3'], d: 'Produces T4 and T3, setting metabolic rate across essentially every tissue.' },
  parathyroid: { label: 'Parathyroids', pos: [0, 6.60, 0.10], r: 0.038, color: 0xfcd34d,
    secretes: ['PTH'], d: 'Four small glands behind the thyroid controlling calcium via parathyroid hormone.' },
  adrenal: { label: 'Adrenals', pos: [0, 3.72, -0.22], r: 0.09, color: 0xfb7185,
    secretes: ['Cortisol', 'Aldosterone', 'DHEA'], d: 'Sit atop each kidney; cortisol output is the downstream end of the HPA axis.' },
  pancreasG: { label: 'Pancreas (islets)', pos: [-0.06, 3.66, 0.02], r: 0.075, color: 0x34d399,
    secretes: ['Insulin', 'Glucagon'], d: 'Islet cells release insulin and glucagon, holding blood glucose in range.' },
  gonad: { label: 'Gonads', pos: [0, 1.58, 0.10], r: 0.085, color: 0xf472b6,
    secretes: ['Testosterone', 'Estradiol'], d: 'Sex-steroid production, driven by pituitary LH/FSH.' }
};

/* Endocrine axes: the feedback loops the spec asks to animate in real time.
   `stim` edges travel downward (a gland driving the next), `feedback` edges
   travel back up and are what makes it a *loop* rather than a chain. */
export const AXES = [
  { k: 'HPT', label: 'HPT axis (thyroid)', color: 0xfbbf24,
    chain: ['hypothalamus', 'pituitary', 'thyroidG'], marker: 'TSH',
    d: 'Hypothalamus releases TRH, driving pituitary TSH, driving thyroid T4/T3. Rising T4/T3 feeds back to suppress both — which is why TSH runs high when thyroid output is low.' },
  { k: 'HPA', label: 'HPA axis (stress)', color: 0xfb7185,
    chain: ['hypothalamus', 'pituitary', 'adrenal'], marker: 'Cortisol',
    d: 'CRH drives ACTH drives cortisol. Cortisol then suppresses both upstream glands — the loop that chronic stress blunts.' },
  { k: 'HPG', label: 'HPG axis (gonadal)', color: 0xf472b6,
    chain: ['hypothalamus', 'pituitary', 'gonad'], marker: 'Testosterone',
    d: 'GnRH drives LH/FSH drives testosterone/estradiol, which feed back to suppress GnRH. Exogenous testosterone suppresses this loop; enclomiphene deliberately blocks the feedback to raise it.' }
];

/* ── engine ─────────────────────────────────────────────────────────────── */

export function createBodyEngine(canvas, opts){
  opts = opts || {};
  const reduced = !!opts.reducedMotion;
  const scene = new Scene();
  scene.background = new Color(0x070a0f);
  scene.fog = new Fog(0x070a0f, 16, 42);

  const camera = new PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(0, 4.6, 14.5);

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x070a0f, 1);

  /* Bloom chain. Threshold is set high (0.72) so only genuinely emissive
     things — loaded organs, hormone particles, the energy core — bleed
     light, rather than the whole body turning into a haze. Disabled
     entirely under reduced-motion, where the composer is skipped and we
     render straight through. */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.72, 0.55, 0.72);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* lighting: cool key + warm rim reads as clinical-but-alive */
  scene.add(new HemisphereLight(0x9fd4ff, 0x0a1018, 0.55));
  scene.add(new AmbientLight(0x223044, 0.5));
  const key = new DirectionalLight(0xdfefff, 1.15); key.position.set(4, 9, 7); scene.add(key);
  const rim = new DirectionalLight(0x2f6f8f, 0.85); rim.position.set(-6, 3, -6); scene.add(rim);
  /* Ambient core glow. Kept well clear of the organ volume (z=3.4, not 1.1)
     and short-range — sitting it close to the chest blew out whichever organ
     happened to be nearest instead of lighting the scene. */
  const core = new PointLight(0x00e5b0, 0.55, 9, 2); core.position.set(0, 4.6, 3.4); scene.add(core);

  const root = new Group(); scene.add(root);

  /* layers */
  const layerGroups = {};
  for (const l of LAYERS){ const g = new Group(); layerGroups[l.k] = g; root.add(g); }
  layerGroups.skin.add(buildSkin());
  layerGroups.skeleton.add(buildSkeleton());

  /* organs — one Group each, material owned per organ so state can drive it */
  const organs = {};
  for (const [k, def] of Object.entries(ORGANS)){
    const mat = new MeshStandardMaterial({
      color: new Color(0x5b6b7d), emissive: new Color(0x000000),
      roughness: 0.42, metalness: 0.12, transparent: true, opacity: 0.97
    });
    const g = def.build();
    g.traverse(o => { if (o.isMesh) o.material = mat; });
    g.position.set(def.pos[0], def.pos[1], def.pos[2]);
    g.userData = { organKey: k, label: def.label, focus: def.focus, baseY: def.pos[1] };
    layerGroups.organs.add(g);
    organs[k] = { group: g, mat, def, state: null, pulse: 0 };
  }

  /* ── glands ────────────────────────────────────────────────────────────
     Their own layer so the endocrine system can be isolated from the bulk
     organs. Each gland is emissive in its secretion colour, which the bloom
     pass then blooms — the visual language is "this thing is a source". */
  const glands = {};
  for (const [k, def] of Object.entries(GLANDS)){
    const mat = new MeshStandardMaterial({
      color: new Color(def.color).multiplyScalar(0.5),
      emissive: new Color(def.color), emissiveIntensity: 0.9,
      roughness: 0.35, metalness: 0.1
    });
    const g = new Group();
    if (k === 'parathyroid'){
      // four small glands, anatomically posterior to the thyroid lobes
      for (const [dx, dy] of [[-0.13, 0.07], [0.13, 0.07], [-0.13, -0.07], [0.13, -0.07]]){
        const m = new Mesh(new SphereGeometry(def.r, 8, 6), mat);
        m.position.set(dx, dy, -0.07); g.add(m);
      }
    } else if (k === 'adrenal'){
      for (const s of [-1, 1]){
        const m = new Mesh(new SphereGeometry(def.r, 12, 9), mat);
        m.position.set(s * 0.46, 0, 0); m.scale.set(1.2, 0.7, 1); g.add(m);
      }
    } else if (k === 'gonad'){
      for (const s of [-1, 1]){
        const m = new Mesh(new SphereGeometry(def.r, 12, 9), mat);
        m.position.set(s * 0.17, 0, 0); g.add(m);
      }
    } else {
      g.add(new Mesh(new SphereGeometry(def.r, 14, 10), mat));
    }
    g.position.set(def.pos[0], def.pos[1], def.pos[2]);
    g.userData = { glandKey: k, label: def.label, focus: 1.3 };
    layerGroups.glands.add(g);
    glands[k] = { group: g, mat, def, active: 0 };
  }

  /* vascular transport paths: heart -> each organ, as real curves that the
     particle system samples. Also the geometry of the vessels themselves. */
  const heartPos = new Vector3(...ORGANS.heart.pos);
  const paths = [];
  const vesselMat = new MeshBasicMaterial({ color: 0x1e4b63, transparent: true, opacity: 0.30 });
  for (const [k, def] of Object.entries(ORGANS)){
    if (k === 'heart') continue;
    const target = new Vector3(...def.pos);
    const mid = heartPos.clone().lerp(target, 0.5);
    mid.x += (target.x - heartPos.x) * 0.35 + 0.22;
    mid.z += 0.30;
    const curve = new CatmullRomCurve3([heartPos.clone(), mid, target.clone()]);
    paths.push({ key: k, curve });
    const tube = new Mesh(new TubeGeometry(curve, 24, 0.022, 6, false), vesselMat);
    layerGroups.vascular.add(tube);
  }

  /* nervous system: brain -> spine -> peripheral, glowing */
  {
    const nerveMat = new MeshBasicMaterial({ color: 0x8b6fe8, transparent: true, opacity: 0.42 });
    const spine = new CatmullRomCurve3([
      new Vector3(0, P.headY - 0.35, -0.05), new Vector3(0, 5.6, -0.26),
      new Vector3(0, 3.9, -0.30), new Vector3(0, 2.2, -0.24), new Vector3(0, 1.7, -0.14)
    ]);
    layerGroups.nervous.add(new Mesh(new TubeGeometry(spine, 40, 0.032, 6, false), nerveMat));
    for (const s of [-1, 1]){
      const arm = new CatmullRomCurve3([new Vector3(0, 5.7, -0.24), new Vector3(s * 0.9, 5.5, 0),
        new Vector3(s * 1.35, 4.4, 0), new Vector3(s * 1.6, 3.1, 0)]);
      layerGroups.nervous.add(new Mesh(new TubeGeometry(arm, 26, 0.019, 5, false), nerveMat));
      const leg = new CatmullRomCurve3([new Vector3(0, 1.9, -0.2), new Vector3(s * 0.42, 1.2, 0),
        new Vector3(s * 0.46, -0.4, 0), new Vector3(s * 0.47, -1.9, 0)]);
      layerGroups.nervous.add(new Mesh(new TubeGeometry(leg, 26, 0.019, 5, false), nerveMat));
    }
    paths.push({ key: '_spine', curve: spine, nerve: true });
  }

  /* ── particle transport ──────────────────────────────────────────────
     One Points cloud for the whole body. Each particle is assigned a path
     and a phase; every frame it advances along its curve. This is what
     makes transport legible — particles follow the actual vessel geometry
     rather than drifting randomly. */
  const PARTICLE_N = reduced ? 0 : 420;
  let particles = null, pState = [];
  if (PARTICLE_N){
    const pos = new Float32Array(PARTICLE_N * 3);
    const col = new Float32Array(PARTICLE_N * 3);
    for (let i = 0; i < PARTICLE_N; i++){
      const p = paths[i % paths.length];
      pState.push({ path: p, t: (i * 0.137) % 1, speed: 0.055 + (i % 7) * 0.011 });
      const c = p.nerve ? new Color(0x9b7bff) : new Color(0x00e5b0);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('color', new BufferAttribute(col, 3));
    particles = new Points(geo, new PointsMaterial({
      size: 0.085, vertexColors: true, transparent: true, opacity: 0.9,
      blending: AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    layerGroups.vascular.add(particles);
  }

  /* ── endocrine axes: geometry + live feedback animation ────────────────
     Each axis is drawn as a descending "stimulate" chain plus an ascending
     "feedback" return path, so the loop is visually closed rather than a
     one-way arrow. Particles run down the stimulate legs and back up the
     feedback leg at a rate set by axisDrive() below — which reads REAL lab
     values, so a suppressed axis visibly slows down. */
  const axisCurves = [];
  {
    const axisMatFor = c => new MeshBasicMaterial({ color: c, transparent: true, opacity: 0.22 });
    for (const ax of AXES){
      const pts = ax.chain.map(g => new Vector3(...GLANDS[g].pos));
      for (let i = 0; i < pts.length - 1; i++){
        const a = pts[i], b = pts[i + 1];
        const mid = a.clone().lerp(b, 0.5); mid.x += 0.30; mid.z += 0.16;
        const curve = new CatmullRomCurve3([a.clone(), mid, b.clone()]);
        layerGroups.hormones.add(new Mesh(new TubeGeometry(curve, 20, 0.016, 6, false), axisMatFor(ax.color)));
        axisCurves.push({ axis: ax.k, curve, dir: 'stim', color: ax.color });
      }
      // feedback leg: peripheral gland back up to the hypothalamus, bowed
      // the opposite way so it reads as a distinct return path
      const top = new Vector3(...GLANDS[ax.chain[0]].pos);
      const bottom = new Vector3(...GLANDS[ax.chain[ax.chain.length - 1]].pos);
      const fbMid = bottom.clone().lerp(top, 0.5); fbMid.x -= 0.42; fbMid.z -= 0.22;
      const fb = new CatmullRomCurve3([bottom.clone(), fbMid, top.clone()]);
      layerGroups.hormones.add(new Mesh(new TubeGeometry(fb, 26, 0.011, 6, false),
        new MeshBasicMaterial({ color: ax.color, transparent: true, opacity: 0.13 })));
      axisCurves.push({ axis: ax.k, curve: fb, dir: 'feedback', color: ax.color });
    }
  }

  /* Hormone particles ride the axis curves. Separate cloud from the
     vascular one because they carry per-axis colour and their speed is
     driven by lab data rather than being decorative. */
  const HORMONE_N = reduced ? 0 : 260;
  let hormoneParticles = null, hState = [];
  if (HORMONE_N && axisCurves.length){
    const pos = new Float32Array(HORMONE_N * 3), col = new Float32Array(HORMONE_N * 3);
    for (let i = 0; i < HORMONE_N; i++){
      const seg = axisCurves[i % axisCurves.length];
      hState.push({ seg, t: (i * 0.211) % 1, speed: 0.12 + (i % 5) * 0.03 });
      const c = new Color(seg.color);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('color', new BufferAttribute(col, 3));
    hormoneParticles = new Points(geo, new PointsMaterial({
      size: 0.07, vertexColors: true, transparent: true, opacity: 0.95,
      blending: AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    layerGroups.hormones.add(hormoneParticles);
  }

  /* axisDrive: 0..1 activity multiplier per axis, set from real data by the
     view. Defaults to 1 (normal) when nothing is known, so an unpopulated
     app still animates rather than sitting dead. */
  const axisDrive = { HPT: 1, HPA: 1, HPG: 1 };
  function setAxisDrive(k, v){ if (k in axisDrive) axisDrive[k] = Math.max(0.05, Math.min(2, v)); }

  /* ── camera flight ───────────────────────────────────────────────────
     The camera never jumps. A flight is a cubic-eased interpolation of both
     position and look-at target; orbit input applies on top once it lands. */
  const camState = {
    target: new Vector3(0, 4.3, 0), dist: 14.5, yaw: 0, pitch: 0.06,
    flight: null, autoSpin: !reduced
  };
  function flyTo(targetVec, dist, ms){
    camState.autoSpin = false;
    if (reduced){ camState.target.copy(targetVec); camState.dist = dist; return; }
    camState.flight = {
      fromT: camState.target.clone(), toT: targetVec.clone(),
      fromD: camState.dist, toD: dist, t: 0, dur: (ms || 1100) / 1000
    };
  }
  function focusOrgan(key){
    const o = organs[key]; if (!o) return;
    const p = new Vector3(...o.def.pos);
    flyTo(p, o.def.focus, 1150);
  }
  function focusGland(key){
    const g = glands[key]; if (!g) return;
    flyTo(new Vector3(...g.def.pos), 1.15, 1100);
  }
  /** Deepest zoom tier — flies the camera right into an organ/gland so the
   *  cell-scale overlay the view draws on top has something to sit against.
   *  This is the "keep zooming past the organ" step the body-explorer
   *  ladder needs; the cellular detail itself is 2D overlay, not geometry,
   *  because modelling real ultrastructure procedurally would be inventing
   *  anatomy rather than showing it. */
  function focusCell(key){
    const src = organs[key] || glands[key]; if (!src) return;
    flyTo(new Vector3(...src.def.pos), 0.42, 1250);
  }
  function resetView(){ flyTo(new Vector3(0, 4.3, 0), 14.5, 1300); }

  /* pointer: orbit-drag + click-to-select via raycasting */
  const ray = new Raycaster(), ndc = new Vector2();
  let drag = null, moved = 0;
  const onDown = e => { drag = { x: e.clientX, y: e.clientY }; moved = 0; camState.autoSpin = false; };
  const onMove = e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    moved += Math.abs(dx) + Math.abs(dy);
    camState.yaw -= dx * 0.006;
    camState.pitch = MathUtils.clamp(camState.pitch + dy * 0.004, -0.75, 1.05);
    drag = { x: e.clientX, y: e.clientY };
  };
  const onUp = e => {
    const wasDrag = moved > 6;
    drag = null;
    if (wasDrag) return;
    // treat as a click: raycast against organ meshes
    const r = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ndc, camera);
    // glands first: they're small and sit inside/near larger organs, so
    // testing them first stops the thyroid lobe swallowing every click
    // meant for the parathyroids behind it
    const gHits = ray.intersectObjects(layerGroups.glands.children, true);
    if (gHits.length && layerGroups.glands.visible){
      let o = gHits[0].object;
      while (o && !o.userData.glandKey) o = o.parent;
      if (o && o.userData.glandKey){
        if (opts.onSelectGland) opts.onSelectGland(o.userData.glandKey);
        return;
      }
    }
    const hits = ray.intersectObjects(layerGroups.organs.children, true);
    if (hits.length){
      let o = hits[0].object;
      while (o && !o.userData.organKey) o = o.parent;
      if (o && o.userData.organKey && opts.onSelect) opts.onSelect(o.userData.organKey);
    } else if (opts.onSelect) opts.onSelect(null);
  };
  const onWheel = e => {
    e.preventDefault();
    camState.flight = null;
    camState.dist = MathUtils.clamp(camState.dist * (1 + Math.sign(e.deltaY) * 0.12), 1.1, 30);
  };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  /* ── state binding ───────────────────────────────────────────────────
     `states` is [{ key, color, load, severity }] — load 0..1 drives glow,
     severity ('crit'|'high'|null) drives the alert pulse. Nothing here
     invents data; the view passes through what the stack actually says. */
  function setOrganStates(states){
    for (const o of Object.values(organs)){ o.state = null; }
    for (const s of (states || [])){
      const o = organs[s.key]; if (!o) continue;
      o.state = s;
      const base = new Color(s.color || 0x5b6b7d);
      o.mat.color.copy(base).multiplyScalar(0.55);
      const glow = MathUtils.clamp(s.load || 0, 0, 1);
      o.mat.emissive.copy(base).multiplyScalar(0.18 + glow * 0.72);
    }
    for (const [k, o] of Object.entries(organs)){
      if (!o.state){ o.mat.color.set(0x46525f); o.mat.emissive.set(0x0a0f14); o.mat.opacity = 0.55; }
      else o.mat.opacity = 0.98;
      void k;
    }
  }

  function setLayer(key, visible){ if (layerGroups[key]) layerGroups[key].visible = visible; }
  function highlight(key){
    for (const [k, o] of Object.entries(organs)) o.group.scale.setScalar(k === key ? 1.16 : 1);
  }

  /* ── render loop ─────────────────────────────────────────────────────
     Runs only while running===true; the view stops it when navigating away
     so a hidden canvas never burns GPU or battery. */
  const clock = new Clock();
  let running = false, raf = 0;
  function resize(){
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)){
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      bloom.setSize(w, h);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  function frame(){
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    resize();

    if (camState.flight){
      const f = camState.flight; f.t += dt / f.dur;
      const e = f.t >= 1 ? 1 : 1 - Math.pow(1 - f.t, 3);      // ease-out cubic
      camState.target.copy(f.fromT).lerp(f.toT, e);
      camState.dist = MathUtils.lerp(f.fromD, f.toD, e);
      if (f.t >= 1) camState.flight = null;
    }
    if (camState.autoSpin && !reduced) camState.yaw += dt * 0.085;

    const cp = Math.cos(camState.pitch), sp = Math.sin(camState.pitch);
    camera.position.set(
      camState.target.x + Math.sin(camState.yaw) * camState.dist * cp,
      camState.target.y + sp * camState.dist + 0.5,
      camState.target.z + Math.cos(camState.yaw) * camState.dist * cp
    );
    camera.lookAt(camState.target);

    if (!reduced){
      // organ pulse — rate tracks load, alert organs pulse harder
      for (const o of Object.values(organs)){
        if (!o.state) continue;
        const sev = o.state.severity;
        const rate = sev === 'crit' ? 5.2 : sev === 'high' ? 3.4 : 1.7;
        const amp = sev === 'crit' ? 0.30 : sev === 'high' ? 0.19 : 0.09;
        const s = 1 + Math.sin(t * rate + o.def.pos[1]) * amp * 0.14;
        o.group.scale.setScalar(s);
        o.mat.emissiveIntensity = 1 + Math.sin(t * rate + o.def.pos[1]) * amp;
      }
      core.intensity = 0.75 + Math.sin(t * 1.9) * 0.28;

      if (particles){
        const arr = particles.geometry.attributes.position.array;
        const v = new Vector3();
        for (let i = 0; i < pState.length; i++){
          const s = pState[i];
          s.t += dt * s.speed;
          if (s.t > 1) s.t -= 1;
          s.path.curve.getPoint(s.t, v);
          arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
        }
        particles.geometry.attributes.position.needsUpdate = true;
      }

      /* glands breathe at their own rate, brighter when their axis is
         driving harder — a suppressed axis visibly dims its glands */
      for (const [k, gl] of Object.entries(glands)){
        const ax = AXES.find(a => a.chain.includes(k));
        const drive = ax ? axisDrive[ax.k] : 1;
        gl.mat.emissiveIntensity = (0.55 + Math.sin(t * (1.2 + drive) + gl.def.pos[1]) * 0.25) * (0.5 + drive * 0.75);
      }

      /* hormone particles: speed scales with that axis's real drive, so a
         suppressed HPT axis literally moves slower than a normal one */
      if (hormoneParticles){
        const arr = hormoneParticles.geometry.attributes.position.array;
        const v = new Vector3();
        for (let i = 0; i < hState.length; i++){
          const s = hState[i];
          const drive = axisDrive[s.seg.axis] ?? 1;
          s.t += dt * s.speed * drive;
          if (s.t > 1) s.t -= 1;
          // feedback legs run in reverse — that's what closes the loop visually
          s.seg.curve.getPoint(s.seg.dir === 'feedback' ? 1 - s.t : s.t, v);
          arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
        }
        hormoneParticles.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (reduced) renderer.render(scene, camera);
    else composer.render();
  }

  function start(){ if (running) return; running = true; clock.getDelta(); frame(); }
  function stop(){ running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

  /** Full teardown — geometries, materials and the GL context. Called when
   *  the view unmounts so repeated navigation doesn't leak GPU memory. */
  function dispose(){
    stop();
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('wheel', onWheel);
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material){ (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); }
    });
    composer.dispose();
    renderer.dispose();
  }

  return { start, stop, dispose, setOrganStates, setLayer, focusOrgan, focusGland,
    focusCell, resetView, highlight, setAxisDrive,
    organKeys: Object.keys(organs), glandKeys: Object.keys(glands), camState };
}
