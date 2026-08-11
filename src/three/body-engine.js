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
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, SphereGeometry, CapsuleGeometry,
  LatheGeometry, BoxGeometry, TorusGeometry, Vector2, Vector3, Raycaster,
  AmbientLight, DirectionalLight, PointLight, HemisphereLight,
  BufferGeometry, BufferAttribute, Points, PointsMaterial, AdditiveBlending,
  CatmullRomCurve3, TubeGeometry, DoubleSide, BackSide, MathUtils, Clock,
  ACESFilmicToneMapping, PMREMGenerator
} from 'three';
/* Postprocessing — bloom is what turns flat emissive organs into something
   that reads as volumetric glow. These live in three/examples/jsm and are
   bundled by Vite like any other module, so the single-file build is
   unaffected. */
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ORGANS, buildMuscle } from './organs-def.js';
import { blob } from './organic.js';

/* ── layer registry ─────────────────────────────────────────────────────
   Each anatomical layer is an independently toggleable Group, which is what
   makes "peel the body apart" work without rebuilding the scene. */
export const LAYERS = [
  { k: 'skin',     n: 'Skin',           d: 'Translucent outer surface' },
  { k: 'skeleton', n: 'Skeleton',       d: 'Skull, spine, ribcage, pelvis' },
  { k: 'muscle',   n: 'Muscles',        d: 'Major muscle groups' },
  { k: 'organs',   n: 'Organs',         d: 'Driven by your stack' },
  { k: 'glands',   n: 'Glands',         d: 'Endocrine sources — hypothalamus to gonads' },
  { k: 'vascular', n: 'Circulation',    d: 'Transport paths and flow' },
  { k: 'hormones', n: 'Hormone flow',   d: 'Live secretion and feedback loops' },
  { k: 'nervous',  n: 'Nervous system', d: 'Central signalling' }
];

const TISSUE = 0x6f8299;

/** Resting colour per organ, approximating real tissue rather than the UI's
 *  system-coding palette. Without this every organ takes its system's brand
 *  colour and the body reads as a toy: mint intestines, a purple brain. */
const TISSUE_TINT = {
  cns:     0xbe9a9e,   // pinkish-grey cortex
  thyroid: 0x9c574f,   // dark vascular red-brown
  heart:   0x8d3236,   // deep cardiac muscle
  liver:   0x6d3227,   // characteristic red-brown
  kidney:  0x7a3a33,
  metab:   0xc39468,   // pancreas — pale tan
  gut:     0xc4867a,   // pinkish tan
  immune:  0x6a394a,   // spleen — dark purple-red
  endo:    0xa8807c,
  skin:    0xbb9583
};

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
  /* The earlier profile ran ~0.88–1.16 over its whole height, which is a
     cylinder with a bump — that is why the silhouette read as a box. A body
     reads as a body because of ratios: shoulders clearly the widest point,
     a waist meaningfully narrower than both chest and hips, and a shoulder
     line that slopes rather than terminating in a corner. */
  const pts = [
    [0.10, 1.32], [0.72, 1.42], [0.95, 1.78],   // hip / pelvic girdle
    [0.90, 2.35], [0.80, 2.95],                  // taper into the waist
    [0.76, 3.42],                                // narrowest point
    [0.86, 3.95], [1.02, 4.60],                  // ribcage flares back out
    [1.14, 5.30], [1.22, 5.80],                  // chest, widest at shoulders
    [1.18, 6.10], [0.94, 6.40], [0.52, 6.58], [0.10, 6.66]  // sloped shoulder line
  ].map(([x, y]) => new Vector2(x, y));
  return new LatheGeometry(pts, 64);
}

/** Fresnel shell material. A flat-opacity skin is the thing that makes the
 *  body read as a grey slab: every pixel gets the same alpha, so the form
 *  has no edge and the silhouette dies. Real translucent surfaces are
 *  nearly invisible face-on and bright at grazing angles, which is exactly
 *  what a fresnel term gives — the body then reads as a volume you're
 *  seeing *into*, and the organs stay legible through the middle.
 *
 *  Done as an onBeforeCompile patch over MeshBasicMaterial rather than a
 *  full ShaderMaterial so it still respects fog and tone mapping. */
function fresnelSkin(color, strength, power){
  const m = new MeshBasicMaterial({
    color, transparent: true, side: DoubleSide, depthWrite: false,
    blending: AdditiveBlending, opacity: 1
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uStrength = { value: strength };
    sh.uniforms.uPower = { value: power };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldNrm;\nvarying vec3 vWorldPos;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vWorldNrm = normalize(mat3(modelMatrix) * normal);
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldNrm;\nvarying vec3 vWorldPos;\nuniform float uStrength;\nuniform float uPower;')
      .replace('#include <fog_fragment>', `
        vec3 vDir = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - abs(dot(normalize(vWorldNrm), vDir)), uPower);
        gl_FragColor.rgb *= fres * uStrength;
        gl_FragColor.a = fres * uStrength;
        #include <fog_fragment>`);
  };
  return m;
}

function buildSkin(){
  const g = new Group();
  // Face-on this is almost fully transparent; at the silhouette it lifts to
  // a cool edge light. Power 2.6 keeps the falloff tight so the middle of
  // the torso stays clear for the organs.
  const mat = fresnelSkin(0x9ad4f0, 0.55, 2.6);
  // Slightly wider, softer outer shell — a second falloff at a different
  // power reads as atmosphere around the body rather than a hard outline.
  const rim = fresnelSkin(0x5fa8d8, 0.30, 3.6);

  const torso = new Mesh(torsoGeometry(), mat);
  torso.scale.z = P.chestZ; g.add(torso);
  const torsoRim = new Mesh(torsoGeometry(), rim);
  torsoRim.scale.set(1.03, 1.01, P.chestZ * 1.06); g.add(torsoRim);

  const head = new Mesh(new SphereGeometry(P.headR, 32, 24), mat);
  head.position.y = P.headY; head.scale.z = 0.88; g.add(head);
  const headRim = new Mesh(new SphereGeometry(P.headR * 1.05, 24, 18), rim);
  headRim.position.y = P.headY; headRim.scale.z = 0.88; g.add(headRim);

  /* Limb material is SOLID, not a fresnel shell. Additive fresnel is only
     correct for one enclosing volume: two overlapping shells each draw
     their own silhouette, so a shoulder sphere sitting inside an arm
     capsule renders as a visible ring floating in the body. The torso and
     head stay transparent because organs live inside them; arms and legs
     have nothing to show through, so they become opaque and get real
     shading — which also gives the figure the solid mass it was missing. */
  const limb = new MeshPhysicalMaterial({
    /* Deliberately dark and matte. The limbs are context, not content —
       every bit of brightness they take is brightness the organs lose, and
       a pale limb reads as a shop mannequin. */
    color: 0x101a26, roughness: 0.85, metalness: 0.0,
    clearcoat: 0.15, clearcoatRoughness: 0.7,
    sheen: 0.5, sheenRoughness: 0.85, sheenColor: new Color(0x5f92b8)
  });

  const neck = new Mesh(new CapsuleGeometry(0.24, 0.34, 8, 18), limb);
  neck.position.y = P.neckY; g.add(neck);

  /* Limbs, mirrored. A shoulder cap is added where the arm meets the torso:
     without it the capsule butts into the lathe at a right angle and the
     silhouette gets the square corner that made this read as a mannequin.
     Limb radii taper down the chain (upper > fore, thigh > shin) because
     uniform-width limbs are another thing that reads as a mannequin. */
  for (const s of [-1, 1]){
    const deltoid = new Mesh(new SphereGeometry(0.30, 20, 16), limb);
    deltoid.position.set(s * 1.16, 5.86, 0); deltoid.scale.set(1, 0.92, 0.82); g.add(deltoid);

    const upperArm = new Mesh(new CapsuleGeometry(0.215, 1.30, 8, 20), limb);
    upperArm.position.set(s * 1.30, 5.10, 0); upperArm.rotation.z = s * 0.10; g.add(upperArm);
    const elbow = new Mesh(new SphereGeometry(0.185, 14, 12), limb);
    elbow.position.set(s * 1.44, 4.38, 0); g.add(elbow);
    const foreArm = new Mesh(new CapsuleGeometry(0.165, 1.20, 8, 18), limb);
    foreArm.position.set(s * 1.50, 3.68, 0); foreArm.rotation.z = s * 0.05; g.add(foreArm);
    const hand = new Mesh(new SphereGeometry(0.17, 14, 12), limb);
    hand.position.set(s * 1.55, 2.90, 0); hand.scale.set(0.72, 1.25, 0.5); g.add(hand);

    const thigh = new Mesh(new CapsuleGeometry(0.325, 1.55, 8, 20), limb);
    thigh.position.set(s * 0.42, 0.66, 0); thigh.rotation.z = s * 0.045; g.add(thigh);
    const knee = new Mesh(new SphereGeometry(0.245, 14, 12), limb);
    knee.position.set(s * 0.46, -0.20, 0); g.add(knee);
    const shin = new Mesh(new CapsuleGeometry(0.225, 1.50, 8, 18), limb);
    shin.position.set(s * 0.47, -1.02, 0); g.add(shin);
    const foot = new Mesh(new SphereGeometry(0.22, 14, 12), limb);
    foot.position.set(s * 0.47, -1.92, 0.14); foot.scale.set(0.78, 0.5, 1.7); g.add(foot);
  }
  return g;
}

function buildSkeleton(){
  const g = new Group();
  /* Bone is deliberately well below white. At 0xdfe7ef it sat above the
     bloom threshold under the new key light, so the skull became a glowing
     lamp — brighter than any organ and drawing the eye to the least
     informative part of the scene. */
  const bone = new MeshStandardMaterial({ color: 0x8e9aa8, roughness: 0.9, metalness: 0.02,
    transparent: true, opacity: 0.7 });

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
/* Organ definitions live in organs-def.js — real anatomical form built
   from the organic toolkit rather than raw primitives. */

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
  /* ACES filmic tonemapping is the difference between "colours clip to flat
     white" and a rolled-off highlight that keeps detail in the bright wet
     spots. Exposure sits slightly under 1 so bloom has headroom. */
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  /* Image-based lighting. Clearcoat and transmission are specular effects —
     with only point/directional lights they have nothing to reflect and the
     material collapses back to looking like matte plastic. A PMREM-filtered
     room environment gives every curved surface something to catch, which is
     what actually sells "wet tissue". Intensity is held low so the scene
     stays dark and clinical rather than turning into a photo studio. */
  const pmrem = new PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.34;
  pmrem.dispose();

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

  /* Lighting rig — a real three-point setup rather than "some lights".
     Ambient is now near-zero: flat ambient fill is the single biggest cause
     of CG looking cheap, because it lifts the shadow side uniformly and
     destroys form. Shape comes from the key/fill ratio instead, and the
     environment map above supplies the soft indirect term ambient used to
     fake. */
  scene.add(new HemisphereLight(0x9fd4ff, 0x0a1018, 0.32));
  scene.add(new AmbientLight(0x1a2434, 0.16));
  // KEY: high, front-right, slightly cool white — defines the form
  const key = new DirectionalLight(0xeaf4ff, 2.05); key.position.set(5.5, 9.5, 7.5); scene.add(key);
  // FILL: opposite side, dim and cool — keeps the shadow side readable
  // without flattening it. ~1:5 against the key.
  const fill = new DirectionalLight(0x4f7fa8, 0.42); fill.position.set(-7, 2.5, 5); scene.add(fill);
  // RIM / kicker: behind and off-axis — separates the silhouette from the
  // dark background, which is what gives the body depth on a black field.
  const rim = new DirectionalLight(0x86e8ff, 1.35); rim.position.set(-5.5, 5, -8); scene.add(rim);
  // Warm underlight: a faint bounce from below so the abdomen doesn't fall
  // into featureless black. Real bodies are lit from more than one hemisphere.
  const bounce = new DirectionalLight(0xff9a7a, 0.3); bounce.position.set(1.5, -6, 3); scene.add(bounce);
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
  /* Muscle. buildMuscle() returns bare Meshes — the material is assigned
     here rather than in the definition so every layer's look stays owned by
     the engine. Without this they take Three's default white basic material
     and the bloom pass turns the whole layer into a glowing blur. */
  const muscleMat = new MeshPhysicalMaterial({
    color: 0x7d2b30, roughness: 0.52, metalness: 0.0,
    clearcoat: 0.3, clearcoatRoughness: 0.45,        // fascia sheen
    sheen: 0.55, sheenRoughness: 0.65, sheenColor: new Color(0xd4646a),
    transparent: true, opacity: 0.92
  });
  const muscleGroup = buildMuscle();
  muscleGroup.traverse(o => { if (o.isMesh) o.material = muscleMat; });
  layerGroups.muscle.add(muscleGroup);

  /* organs — one Group each, material owned per organ so state can drive it.
     MeshPhysicalMaterial (not Standard) because tissue needs three things a
     standard PBR lobe can't give: a clearcoat for the wet peritoneal sheen,
     sheen itself for the soft velvet falloff at grazing angles, and
     transmission/thickness so thin edges glow the way real translucent
     tissue does. Together these are what stop an organ reading as painted
     plastic. */
  const organs = {};
  for (const [k, def] of Object.entries(ORGANS)){
    const mat = new MeshPhysicalMaterial({
      color: new Color(0x7d5560), emissive: new Color(0x000000),
      roughness: 0.34, metalness: 0.0,
      clearcoat: 0.55, clearcoatRoughness: 0.28,       // wet serosal surface
      sheen: 0.6, sheenRoughness: 0.7, sheenColor: new Color(0xff9aa8),
      transmission: 0.18, thickness: 0.55, ior: 1.38,  // subsurface-ish depth
      transparent: true, opacity: 0.98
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
        const m = new Mesh(blob(def.r, { seg: 20, relief: 0.09, seed: 31 }), mat);
        m.position.set(dx, dy, -0.07); g.add(m);
      }
    } else if (k === 'adrenal'){
      for (const s of [-1, 1]){
        const m = new Mesh(blob(def.r, { seg: 26, relief: 0.08, sy: 1.15, seed: 17 }), mat);
        m.position.set(s * 0.46, 0, 0); m.scale.set(1.2, 0.7, 1); g.add(m);
      }
    } else if (k === 'gonad'){
      for (const s of [-1, 1]){
        const m = new Mesh(blob(def.r, { seg: 26, relief: 0.08, sy: 1.15, seed: 17 }), mat);
        m.position.set(s * 0.17, 0, 0); g.add(m);
      }
    } else {
      g.add(new Mesh(blob(def.r, { seg: 30, relief: 0.07, bias: 0.12, seed: 23 }), mat));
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
    target: new Vector3(0, 3.15, 0), dist: 16.2, yaw: 0, pitch: 0.05,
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
  function resetView(){ flyTo(new Vector3(0, 3.15, 0), 16.2, 1300); }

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
    /* This listener is on WINDOW, not the canvas, so that an orbit drag
       which wanders off the canvas still terminates correctly. The cost is
       that it also fires for clicks everywhere else in the app — and
       without this guard it would raycast those, hit nothing, and call
       onSelect(null).

       That was a real bug: clicking a row in the "systems under load" list
       set the selection via the row's own handler, and then this handler
       immediately cleared it, so the panel appeared completely dead. Only
       gestures that BEGAN on the canvas are ours to interpret. */
    const startedOnCanvas = !!drag;
    const wasDrag = moved > 6;
    drag = null;
    if (!startedOnCanvas || wasDrag) return;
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
      /* Resting colour is the organ's real tissue colour; the system's
         coding colour is blended in proportion to how loaded it is. An
         untouched organ therefore looks like tissue, and a heavily-loaded
         one visibly shifts toward its system hue — the colour carries the
         data instead of replacing the anatomy with it. */
      const glow = MathUtils.clamp(s.load || 0, 0, 1);
      const tissue = new Color(TISSUE_TINT[s.key] || 0x8a5a55);
      const coded = new Color(s.color || 0x5b6b7d);
      o.mat.color.copy(tissue).lerp(coded, 0.20 + glow * 0.55).multiplyScalar(0.9);
      o.mat.emissive.copy(coded).multiplyScalar(0.05 + glow * 0.62);
    }
    for (const [k, o] of Object.entries(organs)){
      if (!o.state){
        // Idle: real tissue colour, dimmed and slightly translucent so
        // loaded organs read as the foreground without going grey.
        o.mat.color.set(TISSUE_TINT[k] || 0x8a5a55).multiplyScalar(0.62);
        o.mat.emissive.set(0x0a0f14);
        o.mat.opacity = 0.72;
      }
      else o.mat.opacity = 0.98;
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
