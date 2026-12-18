/* ==========================================================================
   VILLAGE — the home screen
   ==========================================================================
   Your day, as a place.

   Each dose slot is a building on an isometric island. Doses due put a coin
   over the roof; tapping the building opens the collect panel; logging a
   dose sends the coin to the HUD and ticks the counter. That is not a
   metaphor bolted onto the app — "tap the building with the coin over it"
   is the most trained gesture in this genre, and "log the doses that are
   due" is exactly that shape.

   Three things make it read as a game rather than as an illustration:

   PROJECTION.  One isometric camera, one light direction, one outline
   weight, everything computed through iso.js. See that file for why.

   TIME.        The island is lit by the real clock. Dawn is peach and long
   shadows, midday is bright, dusk goes orange, night goes blue with the
   windows lit from inside. This is not mood lighting for its own sake — the
   buildings ARE times of day, so the scene agreeing with the clock is the
   fastest possible read of "what is due now".

   LIFE.        Nothing in the frame is completely still: chimney smoke,
   water shimmer, a staggered idle bob, birds, drifting cloud shadow. A
   still scene reads as a screenshot of a game. All of it stops dead under
   prefers-reduced-motion.
   ========================================================================== */
import { S, UI, SLOTS, esc, $, today, addDays, save, toast } from '../state/store.js';
import { dosesFor, taken, toggleDose, adherence } from '../engine/scheduling.js';
import { computeFlags } from '../engine/interactions.js';
import { missionDefault, msProgress } from '../engine/goal-layer.js';
import { applySchedule } from '../engine/decision.js';
import { timingConflicts } from '../engine/interactions.js';
import { prog, levelState, award, quests, nowAction, streakState, dueOn, dayComplete,
  heldOn, hold, HOLD_REASONS, fieldReport, freshStart, grantFreeze, nextUnlock, unlocked,
  UNLOCKS, XP, fmtMins } from '../engine/progression.js';
import { dayClose, levelUp, report, xpPop, confetti } from './celebrate.js';
import { ico } from './icons.js';
import { P, W, H, box, roof, eaves, tile, shadow, poly, face, OUT, INK } from './iso.js';

const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches;
const N = 12;                                   // island is N x N tiles

/* ── time of day ──────────────────────────────────────────────────────────
   Four states. Each supplies a sky, a sun, a global tint laid over the
   whole scene (this is what makes the lighting coherent — one multiply pass
   rather than per-object colour choices) and whether windows are lit. */
export const HOURS = [
  { k:'dawn',  from:5,  sky:['#ffd9a3','#ffb27a','#7fc4e8'], tint:'rgba(255,170,90,.18)', blend:'soft-light',
    sun:'#fff0c2', sunY:0.30, lit:false },
  { k:'day',   from:8,  sky:['#8fdcfa','#4aa8dd','#2e86c1'], tint:'rgba(255,250,220,.06)', blend:'soft-light',
    sun:'#fffbe0', sunY:0.10, lit:false },
  { k:'dusk',  from:17, sky:['#ffb46b','#ef7a58','#7a5aa8'], tint:'rgba(255,132,64,.34)', blend:'soft-light',
    sun:'#ffd9a0', sunY:0.46, lit:true },
  { k:'night', from:20, sky:['#2a3f78','#1b2a54','#101a36'], tint:'rgba(46,58,128,.58)', blend:'multiply',
    sun:'#eaf2ff', sunY:0.16, lit:true }
];
export function timeOfDay(h){
  /* __todHour is a test hook: the four lighting states are the most
     visible thing on this screen and the hardest to review, because three
     of them only exist at hours nobody is looking. */
  if (h == null && window.__todHour != null) h = window.__todHour;
  h = h == null ? new Date().getHours() : h;
  if (h >= 20 || h < 5) return HOURS[3];
  if (h >= 17) return HOURS[2];
  if (h >= 8)  return HOURS[1];
  return HOURS[0];
}
/* ── palettes ─────────────────────────────────────────────────────────────
   Roof hue per slot, walking the day: sunrise gold, midday green,
   pre-workout red, evening violet, night blue, teal for as-needed. Each is
   a full material — top, lit face, shaded face — rather than one colour
   lightened twice, because a hand-picked shadow hue is most of what stops
   flat vector art looking flat. */
const MAT = {
  am : { rt:'#ffd479', rr:'#f0a92a', rl:'#c4780e', wt:'#fdf3dc', wr:'#efdcb4', wl:'#cdb68c' },
  mid: { rt:'#a8e86b', rr:'#5fb033', rl:'#3c7a1c', wt:'#f7fae6', wr:'#e6ecc9', wl:'#c3cca4' },
  pre: { rt:'#ff9f7a', rr:'#e2542f', rl:'#a53112', wt:'#ffeee3', wr:'#f2d7c6', wl:'#cfb0a0' },
  pm : { rt:'#cfa4f5', rr:'#8b52c9', rl:'#5c2e91', wt:'#f6edfd', wr:'#e2d3ef', wl:'#bfaed0' },
  bed: { rt:'#8dc0f2', rr:'#3f74c4', rl:'#24477d', wt:'#eaf1fb', wr:'#d2dff0', wl:'#adbcd2' },
  prn: { rt:'#8ce8d9', rr:'#2fa596', rl:'#166b60', wt:'#e8faf6', wr:'#cfe9e3', wl:'#aac7c1' }
};

/* Footprint, storey height and silhouette per slot. Six buildings that
   differ only in hue read as one building recoloured; differing in mass and
   roof pitch is what makes the skyline legible from across the room. */
/* PROPORTION IS THE WHOLE GAME HERE. The first isometric pass gave every
   building a 0.34-tile eave overhang and a rise taller than its walls, and
   the result was six roofs with houses hiding under them — adjacent roofs
   even overlapped each other. The reference keeps walls and roof at roughly
   1:0.7 and the overhang under a fifth of the footprint, so the wall (which
   is where the door, the windows and the colour identity live) stays the
   thing you actually see. */
/* PLACEMENT IS SCREEN GEOMETRY, NOT TILE GEOMETRY. Laying buildings out on
   a tile grid and hoping looks fine until you add labels: in isometric, the
   space directly BELOW a building on screen is the +x+y direction, so a
   plate under the back-left hut lands on top of whatever stands nearer the
   camera — which in the first pass was the town hall, every time.

   So positions are chosen in screen space and converted back. With
       u = x - y   (screen x / W)      v = x + y   (screen y / H)
   a constant v is a horizontal band on screen. Three bands at v = 8, 12.5
   and 18 give three clean rows with ~100px of vertical air between them,
   which is exactly where the plates go. The island is a diamond, so the
   usable |u| is bounded by v — hence the narrower outer rows. */
const at = (u, v, w) => ({ x: (u + v) / 2 - w / 2, y: (v - u) / 2 - w / 2, w, d: w });
const PLOT = {
  am : { ...at(-5.5,  8.0, 1.8), wall:48, rise:30, ov:0.20, chimney:1, flag:0 },
  mid: { ...at( 5.5,  8.0, 1.8), wall:42, rise:24, ov:0.26, chimney:0, flag:1 },
  pre: { ...at(-9.5, 12.5, 1.8), wall:44, rise:28, ov:0.18, chimney:1, flag:0 },
  pm : { ...at( 9.5, 12.5, 1.8), wall:56, rise:30, ov:0.20, chimney:0, flag:1 },
  bed: { ...at(-4.5, 18.0, 1.8), wall:46, rise:40, ov:0.16, chimney:1, flag:0 },
  prn: { ...at( 4.5, 18.0, 1.5), wall:62, rise:22, ov:0.20, chimney:0, flag:1 }
};
const HALL = { ...at(0, 12, 2.5), wall:66, rise:40, ov:0.24 };

/* ── face helpers ────────────────────────────────────────────────────────
   A door or a window is a quad lying in one of the two visible wall planes,
   so it has to be projected the same way the wall was rather than pasted on
   as a screen-space rectangle. */
const faceR = (xc, y0, y1, z0, z1, fill, sw = 2.6, extra = '') =>
  poly([P(xc, y0, z1), P(xc, y1, z1), P(xc, y1, z0), P(xc, y0, z0)], fill, sw, extra);
const faceL = (yc, x0, x1, z0, z1, fill, sw = 2.6, extra = '') =>
  poly([P(x0, yc, z1), P(x1, yc, z1), P(x1, yc, z0), P(x0, yc, z0)], fill, sw, extra);

/* ── one building ────────────────────────────────────────────────────────── */
function building(o, tod, lights){
  const m = o.mat, base = 9;
  const zW = base + o.wall;                       // top of the walls
  const lit = tod.lit;
  const glass = lit ? '#ffd98a' : '#a9e0f7';
  const glow  = lit ? ` filter="url(#winGlow)"` : '';
  let s = '';

  s += shadow(o.x - 0.1, o.y - 0.1, o.w + 0.2, o.d + 0.2);
  /* stone footing */
  s += box(o.x - 0.14, o.y - 0.14, o.w + 0.28, o.d + 0.28, 0, base, '#cdbb96', '#b4a07a', '#93805e');
  /* walls */
  s += box(o.x, o.y, o.w, o.d, base, zW, m.wt, m.wr, m.wl);
  /* a timber band under the eaves — reads as construction, and gives the
     wall a horizontal it badly needs at this size */
  s += faceR(o.x + o.w, o.y, o.y + o.d, zW - 9, zW - 3, 'rgba(70,40,14,.30)', 0);
  s += faceL(o.y + o.d, o.x, o.x + o.w, zW - 9, zW - 3, 'rgba(70,40,14,.38)', 0);

  /* door on the lit face, arched */
  const dy = o.y + o.d * 0.32, dh = Math.min(30, o.wall - 8);
  s += faceR(o.x + o.w + 0.002, dy, dy + o.d * 0.36, base, base + dh, '#6b4423', 2.6);
  s += faceR(o.x + o.w + 0.004, dy + o.d * 0.08, dy + o.d * 0.28, base + dh * 0.55, base + dh * 0.92, 'rgba(255,220,140,.28)', 0);

  /* windows on the shaded face — the only thing in the scene that changes
     material with the clock, which is what sells nightfall */
  /* faceL takes an X range. Deriving it from o.y (as the first pass did)
     only lines up for buildings sitting on the u = 0 diagonal; everywhere
     else the windows detached and floated across the lawn. */
  const wx = o.x + o.w * 0.16, ww = o.w * 0.26;
  const wz0 = base + o.wall * 0.34, wz1 = base + o.wall * 0.70;
  const win = faceL(o.y + o.d + 0.002, wx, wx + ww, wz0, wz1, glass, 2.6, glow) +
              faceL(o.y + o.d + 0.002, wx + ww * 1.8, wx + ww * 2.8, wz0, wz1, glass, 2.6, glow);
  s += win;
  /* After dark the same two quads are re-drawn above the tint, plus a pool
     of warm light on the ground. Windows that go out at night are worse
     than no night at all. */
  if (lit && lights){
    const gp = P(o.x + o.w / 2, o.y + o.d + 0.5, 0);
    lights.push(`<ellipse cx="${gp[0].toFixed(1)}" cy="${gp[1].toFixed(1)}" rx="${(o.w * 40).toFixed(0)}" ry="${(o.w * 20).toFixed(0)}"
      fill="url(#lampPool)" style="mix-blend-mode:screen"/>` + win);
  }

  s += eaves(o.x, o.y, o.w, o.d, zW, o.ov, 7, m.rr, m.rl);
  s += roof(o.x, o.y, o.w, o.d, zW, o.rise, o.ov, m.rt, m.rr);

  if (o.chimney){
    const cx = o.x + o.w * 0.16, cy = o.y + o.d * 0.16, cw = 0.34;
    s += box(cx, cy, cw, cw, zW + o.rise * 0.30, zW + o.rise * 0.92, '#b4634a', '#9b4c36', '#7a3826');
    const [px, py] = P(cx + cw / 2, cy + cw / 2, zW + o.rise * 0.92);
    s += `<g class="vSmoke">${[0,1,2].map(i =>
      `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${5 + i * 2}" fill="rgba(255,255,255,.5)" style="--i:${i}"/>`).join('')}</g>`;
  }
  if (o.flag){
    const [px, py] = P(o.x + o.w / 2, o.y + o.d / 2, zW + o.rise);
    s += `<g class="vFlag"><rect x="${(px - 2).toFixed(1)}" y="${(py - 34).toFixed(1)}" width="4" height="34" rx="2" fill="#6b4423" ${OUT(2.2)}/>` +
         `<path d="M${(px + 2).toFixed(1)} ${(py - 32).toFixed(1)} l22 6 -22 6z" fill="${m.rr}" ${OUT(2.4)}/></g>`;
  }
  return s;
}

/* ── the town hall ───────────────────────────────────────────────────────
   Bigger, stone, gold roof, banner over the door carrying today's Energy.
   It is the centre of the plot and the centre of gravity of the read. */
function townHall(energy, tod, lights){
  const o = HALL, base = 12, zW = base + o.wall;
  const glass = tod.lit ? '#ffd98a' : '#a9e0f7';
  const glow = tod.lit ? ` filter="url(#winGlow)"` : '';
  let s = shadow(o.x - 0.2, o.y - 0.2, o.w + 0.4, o.d + 0.4);
  s += box(o.x - 0.24, o.y - 0.24, o.w + 0.48, o.d + 0.48, 0, base, '#cdbb96', '#b4a07a', '#93805e');
  s += box(o.x, o.y, o.w, o.d, base, zW, '#f0e6cf', '#dccdad', '#b9a887');
  /* corner buttresses give the hall mass the huts do not have */
  [[o.x - 0.1, o.y - 0.1], [o.x + o.w - 0.3, o.y - 0.1], [o.x - 0.1, o.y + o.d - 0.3], [o.x + o.w - 0.3, o.y + o.d - 0.3]]
    .forEach(([bx, by]) => { s += box(bx, by, 0.4, 0.4, base, zW - 6, '#e0d2b4', '#c6b492', '#a08e6f'); });
  s += faceR(o.x + o.w + 0.004, o.y + o.d * 0.3, o.y + o.d * 0.7, base, base + 40, '#6b4423', 2.8);
  s += faceR(o.x + o.w + 0.006, o.y + o.d * 0.38, o.y + o.d * 0.62, base + 22, base + 36, 'rgba(255,220,140,.30)', 0);
  const hw = faceL(o.y + o.d + 0.004, o.x + 0.35, o.x + 0.85, base + 22, base + 44, glass, 2.6, glow) +
             faceL(o.y + o.d + 0.004, o.x + 1.9, o.x + 2.4, base + 22, base + 44, glass, 2.6, glow);
  s += hw;
  if (tod.lit && lights){
    const gp = P(o.x + o.w / 2, o.y + o.d + 0.6, 0);
    lights.push(`<ellipse cx="${gp[0].toFixed(1)}" cy="${gp[1].toFixed(1)}" rx="130" ry="65"
      fill="url(#lampPool)" style="mix-blend-mode:screen"/>` + hw);
  }
  const gilded = unlocked('gold');
  s += eaves(o.x, o.y, o.w, o.d, zW, o.ov, 9, gilded ? '#ffc93c' : '#e8a020', gilded ? '#d19100' : '#b46f06');
  s += roof(o.x, o.y, o.w, o.d, zW, o.rise, o.ov, gilded ? '#fff0a8' : '#ffdd8c', gilded ? '#ffc93c' : '#e8a020');
  /* gold banner over the door with the number on it */
  const [bx, by] = P(o.x + o.w, o.y + o.d / 2, base + o.wall * 0.72);
  s += `<g class="vBanner"><rect x="${(bx - 34).toFixed(1)}" y="${(by - 20).toFixed(1)}" width="68" height="34" rx="15"
        fill="url(#gold)" ${OUT(3)}/>
        <text x="${bx.toFixed(1)}" y="${(by + 5).toFixed(1)}" text-anchor="middle" class="vBannerT">${energy == null ? '—' : energy}</text></g>`;
  const [fx, fy] = P(o.x + o.w / 2, o.y + o.d / 2, zW + o.rise);
  s += `<g class="vFlag"><rect x="${(fx - 2.5).toFixed(1)}" y="${(fy - 46).toFixed(1)}" width="5" height="46" rx="2.5" fill="#6b4423" ${OUT(2.4)}/>` +
       `<path d="M${(fx + 3).toFixed(1)} ${(fy - 44).toFixed(1)} l30 8 -30 8z" fill="#d92d3f" ${OUT(2.6)}/></g>`;
  return s;
}

/* ── scenery ─────────────────────────────────────────────────────────────── */
function treeIso(x, y, kind, sc = 1){
  const trunk = box(x + 0.18, y + 0.18, 0.16, 0.16, 0, 22 * sc, '#8a5a2c', '#7a4d24', '#5e3a1a', 2.4);
  const [cx, cy] = P(x + 0.26, y + 0.26, 22 * sc);
  const dark = kind === 'dark';
  const c1 = dark ? '#7ec24a' : '#a2dd63', c2 = dark ? '#4d8f28' : '#63ab30', c3 = dark ? '#356a19' : '#478020';
  if (kind === 'pine'){
    return shadow(x, y, 0.6, 0.6) + trunk +
      [0, 1, 2].map(i => `<path d="M${cx.toFixed(1)} ${(cy - 62 * sc + i * 17 * sc).toFixed(1)}
        l${(26 - i * 3) * sc} ${26 * sc} h-${(52 - i * 6) * sc}z" fill="${i ? c2 : c1}" ${OUT(2.6)}/>`).join('');
  }
  return shadow(x, y, 0.6, 0.6) + trunk +
    `<ellipse cx="${cx.toFixed(1)}" cy="${(cy - 26 * sc).toFixed(1)}" rx="${28 * sc}" ry="${24 * sc}" fill="${c2}" ${OUT(2.8)}/>` +
    `<ellipse cx="${(cx - 9 * sc).toFixed(1)}" cy="${(cy - 34 * sc).toFixed(1)}" rx="${18 * sc}" ry="${15 * sc}" fill="${c1}" stroke="none"/>` +
    `<ellipse cx="${(cx + 12 * sc).toFixed(1)}" cy="${(cy - 20 * sc).toFixed(1)}" rx="${12 * sc}" ry="${10 * sc}" fill="${c3}" stroke="none"/>`;
}
function rockIso(x, y, sc = 1){
  const [cx, cy] = P(x + 0.3, y + 0.3, 0);
  return `<ellipse cx="${cx.toFixed(1)}" cy="${(cy + 3).toFixed(1)}" rx="${22 * sc}" ry="${10 * sc}" fill="rgba(24,52,18,.26)" stroke="none"/>` +
    `<path d="M${(cx - 20 * sc).toFixed(1)} ${cy.toFixed(1)} q2 -${18 * sc} ${14 * sc} -${20 * sc} q${14 * sc} -4 ${20 * sc} ${8 * sc}
      q${8 * sc} ${6 * sc} ${5 * sc} ${12 * sc}z" fill="#b9b2a4" ${OUT(2.8)}/>` +
    `<path d="M${(cx - 12 * sc).toFixed(1)} ${(cy - 7 * sc).toFixed(1)} q${8 * sc} -${9 * sc} ${17 * sc} -${5 * sc}"
      fill="none" stroke="rgba(255,255,255,.5)" stroke-width="${2.4 * sc}" stroke-linecap="round"/>`;
}

/* ── unlockable props ─────────────────────────────────────────────────── */
function windmill(x, y){
  const [cx, cy] = P(x + 0.3, y + 0.3, 96);
  return shadow(x, y, 0.7, 0.7) +
    box(x, y, 0.6, 0.6, 0, 88, '#efe3cb', '#d6c5a2', '#b09c79') +
    box(x - 0.06, y - 0.06, 0.72, 0.72, 88, 100, '#e8a020', '#c47f0c', '#96600a') +
    `<g class="vMill" style="transform-origin:${cx.toFixed(1)}px ${cy.toFixed(1)}px">` +
    [0, 90, 180, 270].map(a =>
      `<rect x="${(cx - 3).toFixed(1)}" y="${(cy - 40).toFixed(1)}" width="6" height="40" rx="3"
         fill="#fdf3dc" ${OUT(2.4)} transform="rotate(${a} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`).join('') +
    `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="#6b4423" ${OUT(2.2)}/></g>`;
}
function fountain(x, y){
  const [cx, cy] = P(x + 0.4, y + 0.4, 16);
  return shadow(x, y, 0.8, 0.8) +
    box(x, y, 0.8, 0.8, 0, 10, '#d8cbb0', '#bfae8e', '#9c8b6c') +
    tile(x + 0.12, y + 0.12, 0.56, 0.56, '#6cc6f5', 10) +
    box(x + 0.3, y + 0.3, 0.2, 0.2, 10, 26, '#d8cbb0', '#bfae8e', '#9c8b6c', 2.2) +
    `<g class="vJet"><ellipse cx="${cx.toFixed(1)}" cy="${(cy - 16).toFixed(1)}" rx="4" ry="11"
       fill="rgba(150,220,255,.75)"/><ellipse cx="${(cx - 9).toFixed(1)}" cy="${(cy - 6).toFixed(1)}" rx="3" ry="7"
       fill="rgba(150,220,255,.5)"/><ellipse cx="${(cx + 9).toFixed(1)}" cy="${(cy - 6).toFixed(1)}" rx="3" ry="7"
       fill="rgba(150,220,255,.5)"/></g>`;
}
function jetty(x, y){
  let s = '';
  for (let i = 0; i < 4; i++) s += box(x, y + i * 0.55, 0.7, 0.45, -18, 4, '#c8a86e', '#a8874f', '#836639', 2.4);
  const [bx, by] = P(x + 0.35, y + 2.5, 0);
  s += `<path d="M${(bx - 26).toFixed(1)} ${by.toFixed(1)} q26 16 52 0 q-8 14 -26 14 q-18 0 -26 -14z"
        fill="#e2542f" ${OUT(2.8)}/><rect x="${(bx - 2).toFixed(1)}" y="${(by - 34).toFixed(1)}"
        width="4" height="34" rx="2" fill="#6b4423" ${OUT(2.2)}/>`;
  return s;
}
function garden(x, y){
  let s = shadow(x, y, 1.5, 0.9);
  for (let i = 0; i < 3; i++){
    s += box(x + i * 0.5, y, 0.4, 0.8, 0, 7, '#8a5a2c', '#734920', '#573418', 2.2);
    const [gx, gy] = P(x + i * 0.5 + 0.2, y + 0.4, 7);
    s += `<path d="M${gx.toFixed(1)} ${gy.toFixed(1)} l-5 -12 M${gx.toFixed(1)} ${gy.toFixed(1)} l0 -15
          M${gx.toFixed(1)} ${gy.toFixed(1)} l6 -11" stroke="#5fb033" stroke-width="3" stroke-linecap="round" fill="none"/>`;
  }
  return s;
}

/* ── the island ──────────────────────────────────────────────────────────
   Grass plate with a tile grid, a sand rim, a dirt cliff face and water
   below. The cliff is what makes it an island rather than a green rug —
   without a visible thickness the plot has no relationship to the ground
   it is supposedly sitting on. */
function island(){
  const CLIFF = 54;
  let s = '';
  /* cliff sides */
  const B = P(N, 0, 0), C = P(N, N, 0), D = P(0, N, 0);
  const b = P(N, 0, -CLIFF), c = P(N, N, -CLIFF), d = P(0, N, -CLIFF);
  s += poly([B, C, c, b], '#8a6134', 3.4) + poly([D, C, c, d], '#6d4a26', 3.4);
  /* strata on the cliff face, so it is rock rather than a brown wall */
  for (let i = 1; i <= 3; i++){
    const z = -CLIFF * i / 4;
    s += `<path d="M${P(N,0,z)[0].toFixed(1)} ${P(N,0,z)[1].toFixed(1)} L${P(N,N,z)[0].toFixed(1)} ${P(N,N,z)[1].toFixed(1)} L${P(0,N,z)[0].toFixed(1)} ${P(0,N,z)[1].toFixed(1)}"
         fill="none" stroke="rgba(0,0,0,.13)" stroke-width="3"/>`;
  }
  /* boulders along the waterline — a clean brown edge reads as a cardboard
     cutout; broken rock is what makes it geology */
  for (let i = 0; i < 14; i++){
    const h = (i * 2246822519) >>> 0;
    const t = (h % 1000) / 1000;
    const side = i % 2;
    const [rx, ry] = side ? P(N, t * N, -CLIFF + 6) : P(t * N, N, -CLIFF + 6);
    const r = 9 + (h % 7);
    s += `<ellipse cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" rx="${r}" ry="${(r * .68).toFixed(1)}" fill="#a89c8b" ${OUT(2.6)}/>`;
  }
  /* grass plate */
  s += poly([P(0,0,0), P(N,0,0), P(N,N,0), P(0,N,0)], '#7dc44a', 3.4);
  /* per-tile variation — a deterministic hash, not Math.random(), so the
     island looks identical on every load and a visual regression is
     something you can see rather than argue about */
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++){
    const h = (x * 73856093 ^ y * 19349663) >>> 0;
    const v = h % 100;
    if (v < 34) s += tile(x, y, 1, 1, v < 17 ? 'rgba(255,255,255,.055)' : 'rgba(0,0,0,.035)');
  }
  /* sand rim */
  s += `<path d="M${P(0,0,0)[0]} ${P(0,0,0)[1]} L${P(N,0,0)[0]} ${P(N,0,0)[1]} L${P(N,N,0)[0]} ${P(N,N,0)[1]} L${P(0,N,0)[0]} ${P(0,N,0)[1]} Z"
        fill="none" stroke="#e8d9a8" stroke-width="9"/>`;
  s += poly([P(0,0,0), P(N,0,0), P(N,N,0), P(0,N,0)], 'none', 3.4);
  /* tuft texture */
  for (let i = 0; i < 46; i++){
    const h = (i * 2654435761) >>> 0;
    const gx = (h % 1000) / 1000 * N, gy = ((h >> 10) % 1000) / 1000 * N;
    const [px, py] = P(gx, gy, 0);
    s += `<path d="M${px.toFixed(1)} ${py.toFixed(1)} l-3 -7 M${px.toFixed(1)} ${py.toFixed(1)} l3 -8 M${px.toFixed(1)} ${py.toFixed(1)} l6 -5"
          stroke="rgba(255,255,255,.30)" stroke-width="2" stroke-linecap="round" fill="none"/>`;
  }
  /* the path from the gate to the hall */
  const road = [[1.6,6.6],[3.4,5.4],[5.4,4.0],[6.6,6.0],[6.0,8.4],[8.0,9.6],[10.0,8.0]]
    .map(([x,y]) => P(x,y,0)).map(p => p[0].toFixed(0) + ' ' + p[1].toFixed(0));
  s += `<polyline points="${road.join(' ')}" fill="none" stroke="#c8a86e" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>` +
       `<polyline points="${road.join(' ')}" fill="none" stroke="#d9bd88" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>`;
  return s;
}

/* ── state ───────────────────────────────────────────────────────────────── */
function slotState(slot, date){
  const all = dosesFor(date).filter(d => d.slot === slot);
  const t = taken(date);
  const done = all.filter(d => t.includes(d.key)).length;
  return { all, done, due: all.length - done, total: all.length };
}
/* A building's "level" is the run of consecutive days this slot was
   completed. Levelling on a real behaviour is the only kind of levelling
   worth showing — a number that goes up because time passed is noise. */
function slotLevel(slot){
  let n = 0;
  for (let i = 1; i < 400; i++){
    const d = addDays(today(), -i);
    const st = slotState(slot, d);
    if (!st.total || st.due) break;
    n++;
  }
  const st0 = slotState(slot, today());
  return n + (st0.total && !st0.due ? 1 : 0);
}
export function uniquePairs(flags){
  const seen = new Set(), out = [];
  for (const f of flags){
    const k = f.pair ? f.pair.slice().sort().join('~') : 't:' + f.t;
    if (seen.has(k)) continue;
    seen.add(k); out.push(f);
  }
  return out;
}

/* ── plate + badge, drawn in scene space so they scale with the island ─── */
/* dy is a SCREEN offset, deliberately. Offsetting in tile space would push
   the label toward the camera and into the next building. */
function plate(x, y, dy, label, sub, lvl, key){
  const p0 = P(x, y, 0), px = p0[0], py = p0[1] + dy;
  const w = Math.max(72, label.length * 6.9 + 26 + (lvl > 0 ? 16 : 0));
  return `<g class="vPlate" data-plate="${key}" transform="translate(${px.toFixed(1)},${py.toFixed(1)})">
    <rect x="${(-w/2 - 5).toFixed(1)}" y="-4" width="${(w + 10).toFixed(1)}" height="48" rx="16" fill="rgba(24,14,3,.26)"/>
    <rect x="${(-w/2).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="23" rx="11" fill="url(#wood)" ${OUT(2.6)}/>
    <text x="${(lvl > 0 ? 7 : 0)}" y="16" text-anchor="middle" class="vPlateT">${esc(label)}</text>
    ${lvl > 0 ? `<g transform="translate(${(-w/2 + 1).toFixed(1)},1.5)">
      <circle cx="0" cy="10" r="11.5" fill="url(#gold)" ${OUT(2.6)}/>
      <text x="0" y="14.5" text-anchor="middle" class="vLvl">${lvl}</text></g>` : ''}
    <text x="0" y="37" text-anchor="middle" class="vSub">${esc(sub)}</text>
  </g>`;
}
function coin(x, y, z, due, i){
  const [px, py] = P(x, y, z);
  const inner = due
    ? `<g class="vBadge" style="--i:${i}">
         <ellipse cy="30" rx="12" ry="4" fill="rgba(0,0,0,.20)"/>
         <circle r="17" fill="url(#gold)" ${OUT(3)}/>
         <circle r="11" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.4"/>
         <text y="6" text-anchor="middle" class="vBadgeT">${due}</text></g>`
    : `<g class="vBadge done">
         <circle r="14" fill="url(#green)" ${OUT(3)}/>
         <path d="M-6 0 l4 5 8 -10" fill="none" stroke="#12400a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  return `<g transform="translate(${px.toFixed(1)},${(py - (due ? 34 : 28)).toFixed(1)})">${inner}</g>`;
}

/* ── scene ───────────────────────────────────────────────────────────────── */
function scene(date, energy, tod, lights){
  const slots = SLOTS.filter(s => slotState(s.k, date).total > 0);
  const objs = [];

  slots.forEach((s, i) => {
    const p = PLOT[s.k]; if (!p) return;
    const st = slotState(s.k, date);
    const time = (S.slots && S.slots[s.k]) || '';
    objs.push({
      ...p, key: s.k, sort: p.x + p.w / 2 + p.y + p.d / 2,
      svg: `<g class="vBld${st.due ? '' : ' spent'}" data-slot="${s.k}" style="--i:${i}"
              role="button" tabindex="0" aria-label="${esc(s.n)}, ${st.due} of ${st.total} doses still to log">
              ${building({ ...p, mat: MAT[s.k] || MAT.am }, tod, lights)}
              ${coin(p.x + p.w / 2, p.y + p.d / 2, 9 + p.wall + p.rise, st.due, i)}
            </g>`,
      plate: plate(p.x + p.w / 2, p.y + p.d / 2, p.d * 17 + 18, s.n + (time ? '  ' + time : ''),
                   st.done + '/' + st.total + ' collected', slotLevel(s.k), s.k)
    });
  });

  objs.push({ ...HALL, sort: HALL.x + HALL.w / 2 + HALL.y + HALL.d / 2,
    svg: `<g class="vBld" data-view="mission" role="button" tabindex="0" aria-label="Mission control">
            ${townHall(energy, tod, lights)}
          </g>`,
    plate: plate(HALL.x + HALL.w / 2, HALL.y + HALL.d / 2, HALL.d * 17 + 20, 'MISSION CONTROL',
                 energy == null ? 'log today to bring this alive' : 'energy today', 0, 'mission') });

  /* Scenery, kept clear of every footprint. A tree growing through a roof is
     the fastest way to make a generated scene look unsupervised. */
  const props = [
    [3.2, 0.5, 'pine', 1.0], [0.5, 3.2, 'dark', .95], [9.0, 0.4, 'dark', .8],
    [0.4, 9.0, 'leafy', .9], [11.6, 3.6, 'pine', .9], [3.6, 11.6, 'leafy', 1.05],
    [8.6, 8.6, 'leafy', 1.0], [3.4, 3.4, 'rock', .95], [9.4, 4.2, 'rock', .8],
    [4.2, 9.4, 'pine', .8], [0.4, 0.4, 'rock', .9], [11.6, 11.6, 'rock', .85],
    [8.6, 3.0, 'leafy', .78], [3.0, 8.6, 'dark', .78]
  ].map(([x, y, k, sc]) => ({ sort: x + y + .3, svg: k === 'rock' ? rockIso(x, y, sc) : treeIso(x, y, k, sc) }));

  /* ── unlocked decorations ──────────────────────────────────────────────
     Cosmetic, and that is exactly why they are safe to use as the reward.
     People overvalue what they assembled themselves, so an island that
     visibly accumulates is a real reason to come back — and a fountain
     cannot talk anybody into a dose. */
  if (unlocked('grove')) props.push(
    { sort: 2.4, svg: treeIso(1.6, 0.8, 'dark', .82) },
    { sort: 21.6, svg: treeIso(10.4, 11.2, 'pine', .95) },
    { sort: 12.6, svg: treeIso(6.2, 6.4, 'leafy', .62) });
  if (unlocked('windmill')) props.push({ sort: 7.0, svg: windmill(3.2, 3.8) });
  if (unlocked('fountain')) props.push({ sort: 13.2, svg: fountain(6.1, 7.1) });
  if (unlocked('dock')) props.push({ sort: 23.6, svg: jetty(6.2, 11.4) });
  if (unlocked('garden')) props.push({ sort: 10.4, svg: garden(4.2, 6.2) });

  const solids = [...objs, ...props].sort((a, b) => a.sort - b.sort).map(o => o.svg).join('');
  /* Labels last, as one layer. Sorted into the scene they were being painted
     over by whichever building happened to stand in front. */
  return solids + '<g class="vPlates">' + objs.map(o => o.plate || '').join('') + '</g>';
}

/* ── render ─────────────────────────────────────────────────────────────── */
export function renderVillage(){
  const host = $('#village');
  if (!host) return;
  const date = UI.viewDate || today();
  const tod = timeOfDay();
  const en = (window.energyModel ? window.energyModel(date) : null);
  const energy = en && en.hasData ? Math.round(en.overall) : null;
  const flags = computeFlags();
  const bad = uniquePairs(flags.filter(f => f.s === 'crit' || f.s === 'high'));
  const adh = adherence(30);
  const st = streakState();
  const slots = SLOTS.filter(s => slotState(s.k, date).total > 0);
  const allDoses = dosesFor(date);
  const collected = slots.reduce((a, s) => a + slotState(s.k, date).done, 0);

  document.documentElement.dataset.tod = tod.k;

  const lights = [];
  const body = scene(date, energy, tod, lights);
  const svg = `<svg class="vScene" viewBox="-683 -190 1366 799" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffe9a8"/><stop offset="55%" stop-color="#f5a623"/><stop offset="100%" stop-color="#bd7404"/></linearGradient>
      <linearGradient id="green" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#a8ef74"/><stop offset="100%" stop-color="#4e9e2b"/></linearGradient>
      <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#8a5c33"/><stop offset="100%" stop-color="#573418"/></linearGradient>
      <filter id="winGlow" x="-160%" y="-160%" width="420%" height="420%">
        <feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="lampPool"><stop offset="0%" stop-color="rgba(255,196,96,.55)"/>
        <stop offset="60%" stop-color="rgba(255,170,70,.18)"/><stop offset="100%" stop-color="rgba(255,170,70,0)"/></radialGradient>
    </defs>
    <g class="vWorldTilt">${island()}${body}</g>
    <rect class="vTint" x="-683" y="-190" width="1366" height="799" fill="${tod.tint}" style="mix-blend-mode:${tod.blend}"/>
    <g class="vLights">${lights.join('')}</g>
  </svg>`;

  const M = S.mission || missionDefault();
  const miles = (M.milestones || []).map(m => ({ m, p: msProgress(m) })).filter(x => x.p.pct != null);
  const nextMile = miles.sort((a, b) => b.p.pct - a.p.pct).find(x => !x.p.done) || miles[0];
  const dueNow = allDoses.length - collected;

  /* ── THE NOW CARD ──────────────────────────────────────────────────────
     Implementation intentions beat goal intentions by a wide margin: a
     plan with a time and a place attached gets acted on, a good intention
     does not. The app knows the clock, the slot and the conflicts, so it
     states the intention instead of leaving you to assemble one from four
     screens. This is the single most useful object in the build, so it is
     also the only thing on the home screen shaped like this — one loud
     element among quiet ones gets looked at (von Restorff); six loud ones
     get ignored. */
  const na = nowAction(date);
  const nowCard = (() => {
    if (!na || na.done)
      return `<div class="now done"><div class="now-h">${ico('check')} Nothing due</div>
        <div class="now-b"><b>You are clear until tomorrow.</b>
        <span>Every dose you were meant to take today is logged.</span></div></div>`;
    const names = na.due.slice(0, 4).map(d => `<span class="now-pill">${esc(d.it.name)}<em>${esc(d.it.dose || '')}</em></span>`).join('');
    const more = na.due.length > 4 ? `<span class="now-pill more">+${na.due.length - 4}</span>` : '';
    const state = na.upcoming ? 'soon' : (na.late >= 2 ? 'late' : 'due');
    const head = na.upcoming ? 'NEXT UP · ' + na.atLabel
      : na.late >= 1 ? 'DUE ' + na.late + 'H AGO · ' + na.atLabel : 'DUE NOW · ' + na.atLabel;
    return `<div class="now ${state}">
      <div class="now-h">${ico('clock')} ${head}<span class="sp"></span><em>${na.due.length} left</em></div>
      <div class="now-b">
        <div class="now-pills">${names}${more}</div>
        ${na.notes.map(n => `<div class="now-note">${ico('alert')}<span>${esc(n.msg)}</span></div>`).join('')}
        <button class="gbtn green now-go" data-slot="${na.slot}">${ico('checks')}Collect ${na.due.length}</button>
      </div></div>`;
  })();

  /* ── QUEST BOARD ───────────────────────────────────────────────────────
     Three, derived from real state, and the partial ones stay visibly
     partial: an unfinished bar is held in memory in a way a finished one
     is not, which is the entire Zeigarnik result and is free to use. */
  const qs = quests(date);
  const questCard = `<div class="quests">
    <h4>${ico('target')} Today’s objectives<span class="sp"></span>
      <em>${qs.filter(q => q.done).length}/${qs.length}</em></h4>
    ${qs.map(q => `<button class="quest${q.done ? ' done' : ''}" ${q.go ? 'data-view="' + q.go + '"' : 'data-questgo="' + q.k + '"'}>
        <span class="quest-ic">${q.done ? ico('check') : ico(q.ic)}</span>
        <span class="quest-t"><b>${esc(q.n)}</b><span>${esc(q.d)}</span>
          ${q.need > 1 ? `<span class="quest-bar"><i style="width:${Math.round(q.have / q.need * 100)}%"></i></span>` : ''}</span>
        <span class="quest-xp">${q.need > 1 ? q.have + '/' + q.need : '+' + q.xp}</span>
      </button>`).join('')}
  </div>`;

  const fs = freshStart();
  const left = nowCard + questCard +
    (fs ? `<div class="vg-card fresh" data-view="rec"><h4>${ico('sparkles')} ${esc(fs.t)}</h4>
      <div class="vg-body"><div class="dim">${esc(fs.d)}</div></div></div>` : '');

  /* Loss framing, and an action rather than a diagnosis. "Moderate
     interaction" is a label; "you are losing part of this dose, tap to fix
     the schedule" is something a person can act on — and losses move people
     roughly twice as hard as equivalent gains, so the framing is doing real
     work here rather than being dramatic. */
  const sameSlot = timingConflicts().filter(c => c.same);
  const right =
    (sameSlot.length
      ? `<div class="vg-card leak"><h4>${ico('alert')} You are losing doses<span class="sp"></span><em>${sameSlot.length}</em></h4>
           <div class="vg-body">
             <div class="leak-l">${esc(sameSlot[0].a)} + ${esc(sameSlot[0].b)}</div>
             <div class="dim">Scheduled in the same slot. A large part of the ${esc(sameSlot[0].b)} dose is not being absorbed.</div>
             <button class="gbtn blue fixbtn" data-fix="1">${ico('sparkles')}Fix my schedule</button>
           </div></div>`
      : '') +
    `<div class="vg-card ${bad.length ? 'threat' : ''}" data-view="ix">
       <h4>${ico('alert')} Threat report<span class="sp"></span><em>${uniquePairs(flags).length} total</em></h4>
       <div class="vg-body">
         ${bad.length
           ? `<div class="big bad">${bad.length}</div><div class="dim">high or critical in your stack</div>` +
             bad.slice(0, 2).map(f => `<div class="vg-row"><span class="vg-dot" style="background:${f.s === 'crit' ? '#d92d3f' : '#e8621a'}"></span>
                <span class="pairn">${esc(f.pair ? f.pair.join(' + ') : f.t)}</span></div>`).join('')
           : `<div class="big good">clear</div><div class="dim">nothing high or critical flagged</div>`}
       </div></div>` +
    `<div class="vg-card" data-view="ach">
       <h4>${ico('shield')} Streak<span class="sp"></span><em>${st.freezes} freeze${st.freezes === 1 ? '' : 's'}</em></h4>
       <div class="vg-body">
         <div class="big">${st.cur}<span class="of"> day${st.cur === 1 ? '' : 's'}</span></div>
         <div class="dim">${st.atRisk
            ? 'Not safe yet today — but a dose you were told to hold never breaks it.'
            : 'Held doses never count against this.'}</div>
       </div></div>`;

  host.innerHTML = svg +
    `<div class="vg-rail left">${left}</div><div class="vg-rail right">${right}</div>` +
    (dueNow ? `<button class="vCollectAll" data-all="1">${ico('checks')}Collect all ${dueNow}</button>` : '');
}

/* ── coin flight ─────────────────────────────────────────────────────────
   A collected dose is worth a receipt, and the receipt has to land
   somewhere — a particle that fades in place says "nice", a particle that
   flies into the counter that just changed says "this is what you moved". */
function flyTo(fromEl, targetSel, n = 6){
  if (RM || !fromEl) return;
  const a = fromEl.getBoundingClientRect();
  const t = ($(targetSel) || {}).getBoundingClientRect ? $(targetSel).getBoundingClientRect() : null;
  if (!t) return;
  for (let i = 0; i < n; i++){
    const c = document.createElement('span');
    c.className = 'flyCoin';
    c.style.left = (a.left + a.width / 2) + 'px';
    c.style.top = (a.top + a.height / 2) + 'px';
    c.style.setProperty('--tx', (t.left + t.width / 2 - a.left - a.width / 2) + 'px');
    c.style.setProperty('--ty', (t.top + t.height / 2 - a.top - a.height / 2) + 'px');
    c.style.setProperty('--sx', ((Math.random() - .5) * 90).toFixed(0) + 'px');
    c.style.animationDelay = (i * 0.045) + 's';
    c.addEventListener('animationend', () => {
      c.remove();
      const g = $(targetSel); if (!g) return;
      g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop');
    }, { once: true });
    document.body.appendChild(c);
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   THE LOOP
   trigger -> action -> reward -> investment. The trigger is the Now card,
   the action is one tap, the reward is below, and the investment is the
   journal quest — the thing you do today that makes tomorrow's numbers
   worth reading. Every award below is bound to an action that was worth
   taking anyway; none of it pays out for opening the app.
   ═══════════════════════════════════════════════════════════════════════ */
/** One dose. No celebration here — a collect-all of nine doses must fire
 *  one reward, not nine, or the reward stops meaning anything. */
export function collectDose(date, key){
  if (taken(date).includes(key)) return false;
  toggleDose(date, key);
  return true;
}

/** Everything that should happen after a batch of doses lands. Called once,
 *  by the thing that did the collecting. */
export function afterCollect(date, n, slotKey, srcEl){
  if (!n) return;
  const p = prog();
  const before = levelState().lv;
  award('dose', n);

  const slotDone = slotKey && !slotState(slotKey, date).due;
  if (slotDone) award('slot');
  const closed = dayComplete(date);

  /* The number has to appear where the eye already is. Feedback in a
     corner the user has to go looking for is not feedback. */
  if (srcEl){
    const b = srcEl.getBoundingClientRect();
    xpPop(b.left + b.width / 2, b.top - 6, XP.dose * n + (slotDone ? XP.slot : 0));
  }

  if (closed){
    /* THE END. Peak-end says this is the moment the whole day gets
       remembered by, so it is the loudest thing the app does. */
    award('day');
    const freezeEarned = grantFreeze();
    const total = XP.dose * n + (slotDone ? XP.slot : 0) + XP.day;
    setTimeout(() => dayClose({
      doses: dueOn(date).length, streak: streakState().cur,
      xp: total, freezeEarned, report: fieldReport()
    }), 340);
  } else if (slotDone){
    /* Variable ratio with a floor: roughly one slot-close in two produces
       a report, and closing the day always does. Unpredictable timing,
       but the payload is a real finding rather than a flourish. */
    p.slotCloses = (p.slotCloses || 0) + 1; save();
    if (p.slotCloses % 2 === 0) setTimeout(() => report(fieldReport()), 500);
  }

  const after = levelState().lv;
  if (after > before)
    setTimeout(() => levelUp(after, UNLOCKS.find(u => u.lv === after) || null), closed ? 1700 : 420);

  window.render(); renderVillage();
}

/* ── the collect panel ───────────────────────────────────────────────────
   Deliberately not a route into the Today view. Tapping a collector opens a
   small panel over the world and leaves you on the world; the whole loop is
   meant to take four seconds.

   The HOLD control is the ethical centre of the whole design. Without it,
   the only way to protect a streak is to take the dose or to lie, and a
   medication log people lie to poisons every number downstream of it. With
   it, "my endocrinologist said stop" is a first-class answer that costs
   nothing. */
export function openSlot(slotKey){
  const date = UI.viewDate || today();
  const s = SLOTS.find(x => x.k === slotKey);
  if (!s) return;
  const time = (S.slots && S.slots[slotKey]) || '';
  const el = document.createElement('div');
  el.className = 'menu'; el.id = 'slotMenu';

  const paint = () => {
    const st = slotState(slotKey, date), t = taken(date), held = heldOn(date);
    const conflicts = timingConflicts().filter(c => c.same &&
      st.all.some(d => d.it.name === c.a) && st.all.some(d => d.it.name === c.b));
    el.innerHTML =
      `<div class="menu-frame collect-frame">
         <div class="menu-bar"><h3>${esc(s.n)}${time ? ' · ' + esc(time) : ''}</h3>
           <span class="lvlchip">LV ${slotLevel(slotKey)}</span>
           <span class="tag">${st.done}/${st.total}</span>
           <button class="win-x" data-close="1" aria-label="Close">${ico('x')}</button></div>
         ${conflicts.length ? `<div class="collect-warn">${ico('alert')}
            <span><b>${esc(conflicts[0].a)}</b> and <b>${esc(conflicts[0].b)}</b> are both in this slot —
            you lose a large part of the ${esc(conflicts[0].b)} dose that way.</span>
            <button class="gbtn blue sm" data-fix="1">Fix</button></div>` : ''}
         <div class="collect-list">${st.all.map(d => {
           const on = t.includes(d.key), hd = held[d.key];
           return `<div class="collect${on ? ' on' : ''}${hd ? ' held' : ''}">
             <button class="collect-main" data-key="${esc(d.key)}" ${hd ? 'disabled' : ''}>
               <span class="chk${on ? ' on' : ''}">${on ? ico('check') : ''}</span>
               <span class="collect-txt"><b>${esc(d.it.name)}</b>
                 <span>${esc(d.it.dose || '')}${d.it.food ? ' · ' + esc(d.it.food) : ''}</span></span>
               <span class="collect-state">${hd ? 'held' : on ? 'collected' : 'due'}</span>
             </button>
             <button class="collect-hold" data-hold="${esc(d.key)}"
               title="${hd ? 'Resume this dose' : 'Hold this dose — it will not count against you'}">${hd ? ico('arrow') : ico('clock')}</button>
           </div>${hd ? `<div class="held-why">${esc((HOLD_REASONS.find(r => r.k === hd) || {}).n || hd)} — does not count against your streak</div>` : ''}`;
         }).join('')}</div>
         <div class="menu-foot">
           ${st.due ? `<button class="gbtn green" data-all="1">${ico('checks')}Collect all ${st.due}</button>` : ''}
           <span class="sp"></span>
           <button class="gbtn stone" data-goto="today">${ico('today')}Open full day</button>
         </div></div>`;
  };
  paint();
  document.body.appendChild(el);

  const holdMenu = key => {
    const m = document.createElement('div');
    m.className = 'menu'; m.style.zIndex = 90;
    m.innerHTML = `<div class="menu-frame" style="width:min(440px,92vw)">
      <div class="menu-bar"><h3>Why are you holding it?</h3>
        <button class="win-x" data-close="1">${ico('x')}</button></div>
      <div class="collect-list">${HOLD_REASONS.map(r =>
        `<button class="collect" data-reason="${r.k}"><span class="collect-txt"><b>${esc(r.n)}</b></span></button>`).join('')}</div>
      <div class="menu-foot"><span class="hold-note">${ico('shield')} A held dose is removed from your adherence and never breaks your streak.</span></div>
    </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => {
      if (e.target === m || e.target.closest('[data-close]')) { m.remove(); return; }
      const r = e.target.closest('[data-reason]');
      if (r){ hold(date, key, r.dataset.reason); m.remove(); paint(); window.render(); renderVillage(); }
    });
  };

  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('[data-close]')) { el.remove(); return; }
    const gt = e.target.closest('[data-goto]');
    if (gt) { el.remove(); window.go(gt.dataset.goto); return; }
    if (e.target.closest('[data-fix]')){ el.remove(); fixSchedule(); return; }
    const hb = e.target.closest('[data-hold]');
    if (hb){
      const k = hb.dataset.hold;
      if (heldOn(date)[k]) { hold(date, k, null); paint(); window.render(); renderVillage(); }
      else holdMenu(k);
      return;
    }
    if (e.target.closest('[data-all]')){
      const src = e.target.closest('[data-all]');
      const before = slotState(slotKey, date).all.filter(d => !taken(date).includes(d.key) && !heldOn(date)[d.key]);
      before.forEach(d => collectDose(date, d.key));
      flyTo(src, '#res-adh', 9);
      el.remove();
      afterCollect(date, before.length, slotKey, src);
      return;
    }
    const row = e.target.closest('.collect-main');
    if (row){
      const wasOn = taken(date).includes(row.dataset.key);
      toggleDose(date, row.dataset.key);
      if (!wasOn){ flyTo(row, '#res-adh', 5); paint(); afterCollect(date, 1, slotKey, row); }
      else { paint(); window.render(); renderVillage(); }
    }
  });
}

/* ── one-tap schedule repair ──────────────────────────────────────────────
   The decision engine could already solve this; nothing surfaced it where
   a person would meet the problem. Reading "separate by four hours" and
   then hand-editing six items is where good intentions die. */
export function fixSchedule(){
  const n = applySchedule();
  if (n){
    award('schedule');
    confetti(60);
    toast(n + ' compound' + (n === 1 ? '' : 's') + ' moved to clear the conflicts');
  } else {
    toast('Your schedule is already the best this engine can do');
  }
  window.render(); renderVillage();
}

export function initVillage(){
  const host = $('#village');
  if (!host) return;
  const act = t => {
    if (t.closest('[data-fix]')) { fixSchedule(); return true; }
    const all = t.closest('[data-all]');
    if (all){
      const date = UI.viewDate || today();
      const held = heldOn(date);
      const pending = dosesFor(date).filter(d => !taken(date).includes(d.key) && !held[d.key]);
      pending.forEach(d => collectDose(date, d.key));
      flyTo(all, '#res-adh', 12);
      afterCollect(date, pending.length, null, all);
      return true;
    }
    const b = t.closest('[data-slot]'); if (b) { openSlot(b.dataset.slot); return true; }
    const q = t.closest('[data-questgo]'); if (q) { openSlot((nowAction() || {}).slot || 'am'); return true; }
    const v = t.closest('[data-view]'); if (v) { window.go(v.dataset.view); return true; }
    return false;
  };
  host.addEventListener('click', e => act(e.target));
  host.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { if (act(e.target)) e.preventDefault(); }
  });
  /* The sky has to keep up with the clock, and so does the Now card — both
     go stale the moment a slot time passes. */
  setInterval(() => {
    if (UI.curView === 'home') renderVillage();
  }, 60000);
}
