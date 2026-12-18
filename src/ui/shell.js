/* ==========================================================================
   SHELL — HUD, dock, tile menu, view window
   ==========================================================================
   What this replaces: a 30-row scrolling sidebar. Thirty destinations in a
   flat list is not navigation, it is an index — you cannot see what matters,
   you cannot find anything without reading all of it, and it takes a third
   of the screen forever.

   The structure here is the reference's:

     HUD    four resources, always visible, always the same four.
     DOCK   five objects. Four are the things you open daily; the fifth
            opens a tile grid holding the other twenty-four.
     WINDOW every view is a framed window over the world, with one title.

   The views themselves are untouched — all thirty <section data-p> blocks
   still live in index.html and still render through go()/render(). This file
   only changes how you get to them and what they sit on.
   ========================================================================== */
import { S, UI, $, $$, save } from '../state/store.js';
import { dosesFor, taken, adherence } from '../engine/scheduling.js';
import { computeFlags } from '../engine/interactions.js';
import { energyModel } from '../engine/goal-layer.js';
import { levelState, streakState, dueOn, tickDay, nextUnlock } from '../engine/progression.js';
import { ico } from './icons.js';
import { renderVillage, initVillage, uniquePairs } from './village.js';

export const HOME = 'home';

/* ── the dock ─────────────────────────────────────────────────────────────
   Five slots is not an arbitrary number: it is how many chunky objects fit
   across the bottom at a size you can hit without aiming. Everything that
   did not earn a slot is one tap deeper, in the tile grid — which is
   strictly better than row 22 of a sidebar. */
const DOCK = [
  { v: HOME,  n: 'Village',      ic: 'grid'  },
  { v: 'today', n: 'Today',      ic: 'today', cnt: 'n-today' },
  { v: 'ix',    n: 'Interactions', ic: 'alert', cnt: 'n-ix' },
  { v: 'stack', n: 'Stack',      ic: 'stack', cnt: 'n-stack' },
  { m: 'more', n: 'More',        ic: 'settings' }
];

/* Tile grid. Grouped, described, and colour-coded by group — the sidebar
   had section labels but every row looked identical underneath them, so the
   grouping did no work. */
const T = {
  blue:  ['#6cc6f5', '#2a90d4'], green: ['#8ede5c', '#4e9e2b'], gold: ['#ffdc7a', '#e8951f'],
  red:   ['#ff9a86', '#d92d3f'], violet:['#c79bf0', '#8b52c9'], teal: ['#7fe0d2', '#2fa596']
};
const TILES = [
  ['sec', 'Daily'],
  ['mission', 'Mission Control', 'Energy, streaks, the whole picture', 'target', T.gold],
  ['energy',  'Energy',          'The number everything else moves',   'zap',    T.gold],
  ['rec',     'What to fix next','Highest-return change available',    'sparkles', T.gold],
  ['log',     'Journal',         'Rate the day, note effects',         'pen',    T.green],
  ['cal',     'Calendar',        'Adherence and cycles by month',      'calendar', T.green],
  ['cog',     'Cognitive',       'Five tests, two minutes',            'target', T.green],

  ['sec', 'Your stack'],
  ['sim',   'Simulator',   'Pharmacokinetics and what-ifs',   'flask', T.violet],
  ['labs',  'Biomarkers',  'The numbers your stack should move', 'drop', T.violet],
  ['proto', 'Protocols',   'Starter templates to load',        'checks', T.violet],

  ['sec', 'Intelligence'],
  ['discover','Active knowledge', 'What the system noticed',     'sparkles', T.blue],
  ['causal',  'Causal inference', 'What actually caused what',   'chart',    T.blue],
  ['decide',  'Decision engine',  'Scored action space',         'target',   T.blue],
  ['hypo',    'Hypotheses',       'Self-designed n-of-1 trials', 'sparkles', T.blue],
  ['mc',      'Simulation',       'Distributions, not guesses',  'flask',    T.blue],
  ['council', 'Specialist council','Five reasoners, independently','shield', T.blue],
  ['engines', 'Engines',          'The machine underneath',      'grid',     T.blue],

  ['sec', 'Systems'],
  ['body3d','Body explorer', 'Where your stack acts, in 3D',  'body',  T.teal],
  ['sims',  'Simulations',   'Biology as animation',           'flask', T.teal],
  ['brain', 'Brain network', 'Neurotransmitter systems',       'body',  T.teal],
  ['sys',   'Body systems',  'Which system each compound hits','body',  T.teal],
  ['smap',  'Systems map',   'Find the lowest broken layer',   'grid',  T.teal],
  ['know',  'Knowledge graph','Targets, pathways, outcomes',   'book',  T.teal],

  ['sec', 'Progress & reference'],
  ['viz',  'Insights',      'Your stack in aggregate',        'chart',  T.gold],
  ['work', 'Work',          'Deep work and what predicts it', 'chart',  T.gold],
  ['ach',  'Achievements',  'Streaks and milestones',         'shield', T.gold],
  ['lib',  'Library',       'Reference monographs',           'book',   T.red, 'n-lib'],
  ['kb',   'Knowledge base','Deep cited compound records',    'grid',   T.red, 'n-kb'],
  ['methodology','Methodology','How every number is computed','book',   T.red],
  ['set',  'Data & settings','Backup, profile, danger zone',  'settings', T.red]
];

/* ── HUD ──────────────────────────────────────────────────────────────────
   Four gauges. Energy and adherence are bounded 0-100 so they get a fill;
   streak and flags are counts so they get a chip. Mixing the two shapes is
   deliberate — a bar that never fills would lie about the streak. */
function resEl(k, label, icon, opts){
  return `<button class="res ${opts.cls || ''}" data-view="${opts.go}" title="${opts.title}"
      style="--f1:${opts.f[0]};--f2:${opts.f[1]};--f3:${opts.f[2]}">
      <span class="res-ico">${ico(icon)}</span>
      <span class="res-fill"><i style="--pct:${opts.pct}%"></i></span>
      <span class="res-txt"><span class="res-k">${label}</span><span class="res-v" id="res-${k}">${opts.v}</span></span>
    </button>`;
}

/* ── the level rail ───────────────────────────────────────────────────────
   An accumulator that only ever goes up, sitting where the eye lands first.
   Its whole job is to make the time you have already put in visible — the
   endowment effect does not work on an invisible endowment. The bar under
   it is deliberately never full: an unfinished bar is retained in a way a
   finished one is not. */
function renderLevel(){
  const host = $('#hudLevel');
  if (!host) return;
  const L = levelState(), nu = nextUnlock();
  host.innerHTML =
    `<button class="lvl" data-view="ach" title="${nu ? 'Level ' + nu.lv + ' unlocks: ' + nu.n : 'Everything unlocked'}">
       <span class="lvl-badge"><b>${L.lv}</b><em>LV</em></span>
       <span class="lvl-bars">
         <span class="lvl-track"><i style="width:${L.pct}%"></i></span>
         <span class="lvl-txt">${L.into} / ${L.need} XP${nu ? ' · next: ' + nu.n : ''}</span>
       </span>
     </button>`;
}

export function renderHud(){
  renderLevel();
  const host = $('#hudRes');
  if (!host) return;
  const en = energyModel();
  const adh = adherence(30);
  const st = streakState();
  const flags = computeFlags();
  /* Deduped by pair, matching the village card and the Interactions list.
     Three different numbers for the same thing on one screen is how you
     teach someone to stop trusting all three. */
  const bad = uniquePairs(flags.filter(f => f.s === 'crit' || f.s === 'high')).length;

  host.innerHTML =
    resEl('energy', 'ENERGY', 'zap', {
      go: 'energy', v: en && en.hasData ? en.overall : '—', pct: en && en.hasData ? en.overall : 0,
      f: ['#ffdc7a', '#f5a623', '#bd7404'], title: 'Energy today — click for the breakdown' }) +
    resEl('adh', 'PROTOCOL', 'checks', {
      go: 'today', v: adh ? adh.pct + '%' : '—', pct: adh ? adh.pct : 0, cls: adh && adh.pct >= 80 ? 'calm' : '',
      f: ['#8ede5c', '#5cb032', '#3a7a1e'], title: '30-day adherence — click to open today' }) +
    resEl('streak', 'STREAK', 'sparkles', {
      go: 'ach', v: st.cur, pct: Math.min(100, (st.cur % 7) / 7 * 100), cls: st.atRisk ? 'atrisk' : '',
      f: ['#ffb9f0', '#c95cd8', '#7d2a91'],
      title: 'Consecutive full-protocol days. ' + st.freezes + ' streak freeze' +
             (st.freezes === 1 ? '' : 's') + ' in hand — and a dose you deliberately held never breaks it.' }) +
    resEl('flags', 'FLAGS', 'alert', {
      go: 'ix', v: bad, pct: bad ? 100 : 0, cls: bad ? 'danger' : 'calm',
      f: ['#ff7d6b', '#d92d3f', '#951525'], title: 'High and critical interaction flags' });
}

/* ── dock ─────────────────────────────────────────────────────────────── */
function buildDock(){
  const dock = $('#dock');
  if (!dock) return;
  dock.innerHTML = DOCK.map(d =>
    `<button class="dbtn" ${d.v ? 'data-v="' + d.v + '"' : 'data-menu="' + d.m + '"'}>
       ${ico(d.ic)}<span>${d.n}</span>${d.cnt ? '<span class="cnt" id="' + d.cnt + '">0</span>' : ''}
     </button>`).join('');
  dock.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.menu) openMenu();
    else window.go(b.dataset.v);
  });
}

/* ── tile menu ────────────────────────────────────────────────────────── */
export function openMenu(){
  if ($('#tileMenu')) return;
  const el = document.createElement('div');
  el.className = 'menu';
  el.id = 'tileMenu';
  el.innerHTML =
    `<div class="menu-frame">
       <div class="menu-bar"><h3>Everything else</h3>
         <button class="win-x" data-close="1" aria-label="Close">${ico('x')}</button></div>
       <div class="menu-grid">${TILES.map(t => t[0] === 'sec'
         ? `<div class="menu-sec">${t[1]}</div>`
         : `<button class="tile" data-v="${t[0]}">
              <span class="tile-ico" style="--t1:${t[4][0]};--t2:${t[4][1]}">${ico(t[3])}</span>
              <span><b>${t[1]}</b><span>${t[2]}</span></span>
            </button>`).join('')}</div>
     </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('[data-close]')) { el.remove(); return; }
    const b = e.target.closest('[data-v]');
    if (b) { el.remove(); window.go(b.dataset.v); }
  });
}
export function closeMenus(){ $$('.menu').forEach(m => m.remove()); }

/* ── the window ───────────────────────────────────────────────────────────
   go() calls this. Home closes the window and shows the village; anything
   else opens it with that view's title in the bar. */
export function showView(v, title){
  const win = $('#win');
  const stage = $('#stage');
  if (!win) return;
  if (v === HOME){
    win.hidden = true;
    if (stage) stage.hidden = false;
    renderVillage();
  } else {
    if (stage) stage.hidden = false;   // the world stays behind the frame
    win.hidden = false;
    const t = $('#winTitle');
    if (t) t.textContent = title || v;
    const body = $('#winBody');
    if (body) body.scrollTop = 0;
  }
  /* Boolean() is load-bearing. DOMTokenList.toggle treats an `undefined`
     second argument as "not supplied" and FLIPS the class instead of
     clearing it — so `false || undefined` was toggling the highlight on
     every navigation, and the dock ended up lighting three buttons at once. */
  $$('#dock .dbtn').forEach(b => b.classList.toggle('on', Boolean(
    b.dataset.v === v || (b.dataset.menu && !DOCK.some(d => d.v === v)))));
}

/* ── boot ─────────────────────────────────────────────────────────────── */
export function initShell(){
  tickDay();
  buildDock();
  initVillage();

  $('#winX').onclick = () => window.go(HOME);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if ($('.menu')) { closeMenus(); return; }
    if (!$('#win').hidden && !$('#mask').classList.contains('on')) window.go(HOME);
  });

  $('#hudRes').addEventListener('click', e => {
    const b = e.target.closest('[data-view]');
    if (b) window.go(b.dataset.view);
  });

  /* Zero-count badges are noise: a dock button reading "0" every day trains
     you to stop reading the badges at all. */
  const hideZeros = () => $$('#dock .cnt').forEach(c => {
    c.dataset.zero = (c.textContent.trim() === '0' || c.textContent.trim() === '') ? '1' : '0';
  });
  new window.MutationObserver(hideZeros)
    .observe($('#dock'), { subtree: true, characterData: true, childList: true });
  hideZeros();
}

/* Called from render() on every state change so the HUD and the village
   never disagree with the view you are looking at. */
export function syncShell(){
  renderHud();
  if (UI.curView === HOME) renderVillage();
}
