/* ==========================================================================
   CLASH FX — the behavioural half of clash-pass3.css

   The stylesheet was written against a JS companion that did not exist, so
   roughly half of it styled elements nothing ever created: the world layer,
   the coin payout, the badge pop. This is that companion.

   Everything here is INERT unless data-theme is clash. The world layer is
   built on entry and torn down on exit, no listener survives a theme change,
   and no other theme ever sees an element from this file — dark and light
   stay exactly the app they were.

   Motion respects prefers-reduced-motion at the source rather than only in
   CSS: under reduced motion the world is still built (it is scenery, and a
   static village is the point) but the drifting, the parallax and every
   particle are skipped entirely, so nothing animates and nothing is spawned.
   ========================================================================== */

/* Guarded exactly like ui/fx.js and ui/charts.js do it — same convention,
   and the fallback keeps this module inert rather than throwing if the
   media query API is unavailable. */
const RMQ = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener(){} };
const isClash = () => document.documentElement.getAttribute('data-theme') === 'clash';

let world = null;
let scrollBound = false;
let rafPending = false;

/* ── the world ───────────────────────────────────────────────────────────
   Six clouds, each with its own vertical band, scale, speed and opacity so
   the sky does not read as a repeating pattern. The negative animation
   delay is the important bit: without it every cloud starts off-screen left
   and the sky takes a full drift cycle to populate, so the first minute of
   the app looks broken rather than calm. Seeding the delay to a fraction of
   each cloud's own duration means the sky is already full on frame one. */
/* Vertical bands are tuned to the sky strip that clash-pass3.css opens up
   under the topbar (topbar ~63px + 104px of .page padding, so roughly 7%
   to 18% of a 900px viewport). Scattering them further down looks better
   in isolation and is invisible in practice, because the card grid starts
   immediately below. Change the padding in that file and these must move
   with it. */
const CLOUDS = [
  { y: '7.5%',  s: 1.15, dur: 165, o: .82 },
  { y: '11%',   s: .68,  dur: 240, o: .52 },
  { y: '14.5%', s: 1.32, dur: 130, o: .86 },
  { y: '9%',    s: .55,  dur: 300, o: .44 },
  { y: '16.5%', s: .92,  dur: 200, o: .68 },
  { y: '12.5%', s: 1.05, dur: 150, o: .76 }
];

function buildWorld(){
  if (world || !isClash()) return;
  const reduced = RMQ.matches;
  const el = document.createElement('div');
  el.id = 'clWorld';
  el.setAttribute('aria-hidden', 'true');   // pure scenery, never announced

  const clouds = CLOUDS.map((c, i) => {
    /* Deterministic offsets rather than Math.random(): the sky looks the
       same on every load, which makes a visual regression something you can
       actually see instead of something you argue about. */
    const delay = -((i * 0.37 + 0.11) % 1) * c.dur;
    return `<i style="--y:${c.y};--s:${c.s};--dur:${c.dur}s;--o:${c.o};--delay:${delay.toFixed(1)}s"></i>`;
  }).join('');

  /* Deterministic star field — same sky on every load, so a visual
     regression is something you can see rather than argue about. */
  let stars = '';
  for (let i = 0; i < 54; i++){
    const h = (i * 2654435761) >>> 0;
    stars += '<i style="left:' + ((h % 1000) / 10).toFixed(1) + '%;top:' +
      (((h >> 11) % 1000) / 10 * 0.9).toFixed(1) + '%;--d:' + (2.4 + (h % 40) / 10).toFixed(1) +
      's;--dl:' + ((h % 70) / 10).toFixed(1) + 's"></i>';
  }

  el.innerHTML =
    '<div class="clSun"></div>' +
    '<div class="clStars">' + stars + '</div>' +
    '<div class="clClouds">' + clouds + '</div>' +
    '<div class="clHills"></div>' +
    '<div class="clHills2"></div>' +
    '<div class="clGround"></div>' +
    '<div class="clVig"></div>';

  /* First child of body so it sits behind everything in DOM order too, not
     only by z-index. */
  document.body.insertBefore(el, document.body.firstChild);
  world = el;

  if (reduced){
    /* Freeze the drift rather than leaving six infinite animations running
       for someone who asked for no motion. The clouds stay where their
       negative delay put them, which is a populated sky, just a still one. */
    el.querySelectorAll('.clClouds i').forEach(c => { c.style.animation = 'none'; });
  } else if (!scrollBound){
    window.addEventListener('scroll', onScroll, { passive: true });
    scrollBound = true;
    onScroll();
  }
}

function destroyWorld(){
  if (world){ world.remove(); world = null; }
  if (scrollBound){ window.removeEventListener('scroll', onScroll); scrollBound = false; }
}

/* ── parallax ────────────────────────────────────────────────────────────
   Three bands at three rates. Written to CSS custom properties and consumed
   by transform:translateY, so this never touches layout — the whole point
   of the stylesheet's "transform and opacity only" rule. rAF-coalesced so a
   fast scroll cannot queue more work than it can paint. */
function onScroll(){
  if (rafPending || !world) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    if (!world) return;
    const y = window.scrollY;
    world.style.setProperty('--par-far',  (y * -0.02).toFixed(1) + 'px');
    world.style.setProperty('--par-mid',  (y * -0.06).toFixed(1) + 'px');
    world.style.setProperty('--par-near', (y * -0.12).toFixed(1) + 'px');
  });
}

/* ── payout ──────────────────────────────────────────────────────────────
   A completed dose gets a visible receipt: a ring at the click point and a
   short arc of coins. Spawned at fixed coordinates from the pointer event,
   cleaned up on animationend so nothing accumulates in the DOM.

   Deliberately only fires on a dose being turned ON. Rewarding the un-tick
   would be rewarding the wrong thing. */
const COIN_COUNT = 5;

function payout(x, y){
  if (!isClash() || RMQ.matches) return;

  const ring = document.createElement('span');
  ring.className = 'clRing';
  ring.style.left = x + 'px';
  ring.style.top = y + 'px';
  ring.addEventListener('animationend', () => ring.remove(), { once: true });
  document.body.appendChild(ring);

  for (let i = 0; i < COIN_COUNT; i++){
    const coin = document.createElement('span');
    coin.className = 'clCoin';
    /* Fan the coins across an arc centred on straight-up, so they read as
       one burst rather than five identical particles. */
    const spread = (i - (COIN_COUNT - 1) / 2) / ((COIN_COUNT - 1) / 2);   // -1 .. 1
    coin.style.left = (x - 7) + 'px';
    coin.style.top = (y - 7) + 'px';
    coin.style.setProperty('--dx', (spread * 62).toFixed(0) + 'px');
    /* Centre coins fly highest, outer ones lower — an arc, not a fan. */
    coin.style.setProperty('--dy', (-96 + Math.abs(spread) * 26).toFixed(0) + 'px');
    coin.style.setProperty('--dur', (0.82 + i * 0.06).toFixed(2) + 's');
    coin.addEventListener('animationend', () => coin.remove(), { once: true });
    document.body.appendChild(coin);
  }
}

/* Delegated, so it keeps working across the app's frequent re-renders — the
   views rebuild their DOM wholesale and a directly-bound listener would be
   discarded with it. Reads the checkbox state AFTER the app's own handler
   has run, hence the microtask hop. */
function onPointerUp(e){
  if (!isClash() || RMQ.matches) return;
  const chk = e.target.closest && e.target.closest('.chk');
  if (!chk) return;
  const wasOn = chk.classList.contains('on');
  window.queueMicrotask(() => {
    if (!chk.isConnected) return;
    if (!wasOn && chk.classList.contains('on')) payout(e.clientX, e.clientY);
  });
}

/* ── badge pop ───────────────────────────────────────────────────────────
   The stylesheet defines .cnt.clPop for "this number just changed". Nothing
   was adding it. A MutationObserver on the nav counts is cheaper and far
   more robust than trying to find every call site that writes a count. */
let badgeObserver = null;

function watchBadges(){
  if (badgeObserver || !('MutationObserver' in window)) return;
  badgeObserver = new window.MutationObserver(muts => {
    if (!isClash() || RMQ.matches) return;
    for (const m of muts){
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const badge = el && el.closest && el.closest('.cnt');
      if (!badge) continue;
      badge.classList.remove('clPop');
      void badge.offsetWidth;              // restart the animation
      badge.classList.add('clPop');
      badge.addEventListener('animationend', () => badge.classList.remove('clPop'), { once: true });
    }
  });
  badgeObserver.observe(document.body, { subtree: true, characterData: true, childList: true });
}

/* ── lifecycle ───────────────────────────────────────────────────────────
   syncClashFx runs on boot and after every theme change. Idempotent in both
   directions, so calling it twice is harmless. */
export function syncClashFx(){
  if (isClash()){ buildWorld(); watchBadges(); }
  else destroyWorld();
}

export function initClashFx(){
  window.addEventListener('pointerup', onPointerUp, true);
  /* Rebuild if the user flips their motion preference mid-session, which is
     the only way the world's animation state can go stale. */
  RMQ.addEventListener('change', () => { destroyWorld(); syncClashFx(); });
  syncClashFx();
}
