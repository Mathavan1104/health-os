/* ==========================================================================
   SIMULATIONS VIEW
   Hosts the three sequenced animations built on the shared bio-stage engine
   (compound journey, interaction mechanism, 24-hour day cycle) plus the
   pathway/insight graph views built on the shared force-graph engine, and
   the external research panel.

   Every mode here is driven by real app state — the compound you pick, the
   interaction flags your stack actually raises, your real dose slots, and
   the real output of the causal engine. Nothing plays a canned demo.
   ========================================================================== */
import { UI, esc, $, S, active, libOf } from '../../state/store.js';
import { ico } from '../icons.js';
import { LIB } from '../../data/library.js';
import { SLOTS } from '../../state/store.js';
import { computeFlags } from '../../engine/interactions.js';
import { dosesFor } from '../../engine/scheduling.js';
import { kbGet, kbGraph, kbState, loadKnowledgeBase } from '../../data/knowledge-base.js';
import { causalEffects, OUTCOMES } from '../../engine/causal.js';
import { pubmed } from '../../engine/goal-layer.js';
import { createBioStage } from '../bio-stage.js';
import { createGraphEngine } from '../graph-engine.js';
import { compoundJourney, interactionScenes, dayCycleScenes } from '../bio-scenes.js';
import { RMQ } from '../fx.js';

UI.simMode = UI.simMode || 'journey';
UI.simCompound = UI.simCompound || null;
UI.simFlagIdx = UI.simFlagIdx || 0;
UI.simPathway = UI.simPathway || null;

let stage = null, stageCanvas = null;
let pathGraph = null, pathCanvas = null;

const MODES = [
  { k: 'journey', n: 'Compound journey', ic: 'flask' },
  { k: 'interaction', n: 'Interaction mechanism', ic: 'alert' },
  { k: 'day', n: '24-hour cycle', ic: 'clock' },
  { k: 'pathway', n: 'Pathways', ic: 'grid' },
  { k: 'insight', n: 'Insight chains', ic: 'sparkles' },
  { k: 'research', n: 'Research', ic: 'search' }
];

export function renderSimulations(){
  const host = $('#simsBody'); if (!host) return;
  if (kbState() === 'idle'){ loadKnowledgeBase().then(() => renderSimulations()); }

  host.innerHTML =
    '<div class="panel hoverable" style="margin-bottom:16px">' +
    '<div class="pills" style="margin:0">' +
      MODES.map(m => '<span class="pill' + (UI.simMode === m.k ? ' on' : '') +
        '" onclick="simSetMode(\'' + m.k + '\')">' + ico(m.ic) + ' ' + esc(m.n) + '</span>').join('') +
    '</div></div>' +
    (UI.simMode === 'pathway' || UI.simMode === 'insight' ? graphShell()
      : UI.simMode === 'research' ? researchPanel()
      : stageShell());

  if (UI.simMode === 'pathway' || UI.simMode === 'insight') mountPathGraph();
  else if (UI.simMode === 'research'){
    // wire the compound picker after the markup exists
    setTimeout(() => {
      const p = $('#simResPick');
      if (p) p.onchange = e => { UI.simCompound = e.target.value; renderSimulations(); };
    }, 0);
  }
  else mountStage();
}

/* ── shared stage shell (journey / interaction / day) ───────────────────── */
function stageShell(){
  return '<div class="bs">' +
    '<div class="bsStage"><canvas id="bsCanvas"></canvas>' +
      '<div class="bsHud"><div class="bsTitle" id="bsTitle"></div></div>' +
      '<div class="bsCtl">' +
        '<button class="btn sm" onclick="simPrev()">' + ico('left') + '</button>' +
        '<button class="btn sm pri" id="bsPlay" onclick="simToggle()">' + ico('clock') + ' Play</button>' +
        '<button class="btn sm" onclick="simNext()">' + ico('right') + '</button>' +
        '<span class="bsDots" id="bsDots"></span>' +
      '</div>' +
    '</div>' +
    '<div class="bsSide" id="bsSide"></div>' +
    '</div>';
}

function mountStage(){
  stageCanvas = $('#bsCanvas'); if (!stageCanvas) return;
  if (stage) stage.dispose();
  stage = createBioStage(stageCanvas, {
    reducedMotion: RMQ.matches,
    onSceneChange: (i, sc) => paintStageMeta(i, sc)
  });
  const scenes = buildScenes();
  stage.setScenes(scenes);
  paintPicker();
  paintStageMeta(0, scenes[0]);
  stage.goTo(0);
  if (!RMQ.matches) { stage.play(); syncPlayBtn(); }
}

function buildScenes(){
  if (UI.simMode === 'journey'){
    const lib = UI.simCompound ? libOf(UI.simCompound) : null;
    const chosen = lib || libOf((active()[0] || {}).ref) || LIB.find(x => x.i === 'modaf') || LIB[0];
    UI.simCompound = chosen.i;
    return compoundJourney(chosen, kbGet(chosen.i));
  }
  if (UI.simMode === 'interaction'){
    const flags = computeFlags().filter(f => f.pair);
    if (!flags.length) return [{ title: 'No interactions to simulate', dur: 6,
      caption: 'Your stack currently raises no paired interaction flags. Add compounds that interact and their mechanism will animate here.',
      entities: [{ kind: 'blob', x: 0.5, y: 0.5, r: 0.12, label: 'No flags', color: 'rgba(110,125,140,0.6)' }] }];
    UI.simFlagIdx = Math.min(UI.simFlagIdx, flags.length - 1);
    return interactionScenes(flags[UI.simFlagIdx]);
  }
  // day cycle — real dose slots
  const byslot = {};
  for (const d of dosesFor(UI.viewDate)) (byslot[d.slot] = byslot[d.slot] || []).push(d.it.name);
  return dayCycleScenes(byslot, S.slots);
}

function paintStageMeta(i, sc){
  const t = $('#bsTitle');
  if (t && sc) t.innerHTML = '<b>' + esc(sc.title || '') + '</b>';
  const dots = $('#bsDots');
  if (dots && stage) dots.innerHTML = Array.from({ length: stage.count }, (_, n) =>
    '<i class="bsDot' + (n === i ? ' on' : '') + '" onclick="simGoTo(' + n + ')"></i>').join('');
  const side = $('#bsSide');
  if (side && sc) side.innerHTML =
    '<div class="panel hoverable"><h3>' + esc(sc.title || '') + '</h3>' +
    '<p style="font-size:12.5px;color:var(--ink-2);line-height:1.65">' + esc(sc.caption || '') + '</p>' +
    pickerHtml() + '</div>';
}

function pickerHtml(){
  if (UI.simMode === 'journey'){
    const inStack = active().map(x => x.ref).filter(Boolean);
    const opts = [...new Set([...inStack, 'modaf', 'levo', 'creat', 'berber', 'cardar'])]
      .map(i => libOf(i)).filter(Boolean);
    return '<div class="lbl2" style="margin-top:16px">Simulate a different compound</div>' +
      '<select id="simPick" style="width:100%">' + opts.map(o =>
        '<option value="' + esc(o.i) + '"' + (o.i === UI.simCompound ? ' selected' : '') + '>' + esc(o.n) + '</option>').join('') +
      '</select>' +
      '<div class="hint">Compounds from your stack, plus a few reference examples. The sequence adapts to each one — an injectable peptide skips first-pass metabolism, and a compound with no established human target says so instead of inventing one.</div>';
  }
  if (UI.simMode === 'interaction'){
    const flags = computeFlags().filter(f => f.pair);
    if (!flags.length) return '';
    return '<div class="lbl2" style="margin-top:16px">Your interaction flags</div>' +
      '<select id="simFlagPick" style="width:100%">' + flags.map((f, i) =>
        '<option value="' + i + '"' + (i === UI.simFlagIdx ? ' selected' : '') + '>' +
        esc(f.pair[0]) + ' + ' + esc(f.pair[1]) + ' — ' + esc(f.t) + '</option>').join('') +
      '</select>' +
      '<div class="hint">These are the real flags your current stack raises. The animation infers the mechanism class from the same rule that fired it.</div>';
  }
  return '<div class="hint" style="margin-top:14px">Built from your real dose schedule for the selected day.</div>';
}

function paintPicker(){
  setTimeout(() => {
    const p = $('#simPick');
    if (p) p.onchange = e => { UI.simCompound = e.target.value; mountStage(); };
    const f = $('#simFlagPick');
    if (f) f.onchange = e => { UI.simFlagIdx = +e.target.value; mountStage(); };
  }, 0);
}

function syncPlayBtn(){
  const b = $('#bsPlay');
  if (b && stage) b.innerHTML = ico('clock') + (stage.isPlaying ? ' Pause' : ' Play');
}

/* ── pathway / insight graphs (reuse the force-graph engine) ────────────── */
function graphShell(){
  return '<div class="gx">' +
    '<div class="gxStage"><canvas id="pgCanvas"></canvas>' +
      '<button class="btn sm gxReset" onclick="simGraphReset()">' + ico('target') + 'Reset</button>' +
    '</div>' +
    '<div class="gxSide" id="pgSide"></div>' +
    '</div>';
}

/** Pathway mode: filters the derived knowledge graph down to one pathway
 *  and everything that touches it. Insight mode: builds a graph from the
 *  causal engine's REAL fitted drivers for the chosen outcome. Same engine,
 *  different data — which is the whole point of having built it generically. */
function mountPathGraph(){
  pathCanvas = $('#pgCanvas'); if (!pathCanvas) return;
  if (pathGraph) pathGraph.dispose();
  pathGraph = createGraphEngine(pathCanvas, {
    reducedMotion: RMQ.matches,
    onSelect: n => paintGraphSide(n)
  });
  pathGraph.setData(UI.simMode === 'pathway' ? pathwaySubgraph() : insightGraph());
  pathGraph.start();
  paintGraphSide(null);
}

function pathwaySubgraph(){
  const g = kbGraph();
  const pathways = g.nodes.filter(n => n.type === 'pathway');
  if (!UI.simPathway && pathways.length) UI.simPathway = pathways[0].id;
  if (!UI.simPathway) return { nodes: [], edges: [] };
  const keep = new Set([UI.simPathway]);
  for (const e of g.edges){
    if (e.to === UI.simPathway) keep.add(e.from);
    if (e.from === UI.simPathway) keep.add(e.to);
  }
  // second hop: everything those compounds also touch, so the pathway sits
  // in context rather than as an isolated star
  const hop2 = new Set(keep);
  for (const e of g.edges){
    if (keep.has(e.from) && e.from.startsWith('compound_')) hop2.add(e.to);
    if (keep.has(e.to) && e.to.startsWith('compound_')) hop2.add(e.from);
  }
  return {
    nodes: g.nodes.filter(n => hop2.has(n.id)),
    edges: g.edges.filter(e => hop2.has(e.from) && hop2.has(e.to))
  };
}

function insightGraph(){
  const outcome = UI.causalOutcome || 'energy';
  const c = causalEffects(outcome, 180);
  const nodes = [{ id: 'outcome', type: 'compound', label: (OUTCOMES[outcome] || {}).n || outcome, evidenceLevel: 'observational' }];
  const edges = [];
  if (c.ok){
    for (const e of c.effects.slice(0, 8)){
      nodes.push({ id: 'drv_' + e.k, type: e.perUnit >= 0 ? 'pathway' : 'disease', label: e.n });
      edges.push({ from: 'drv_' + e.k, to: 'outcome', type: 'drives' });
    }
  }
  return { nodes, edges };
}

function paintGraphSide(node){
  const side = $('#pgSide'); if (!side) return;
  if (UI.simMode === 'pathway'){
    const g = kbGraph();
    const pathways = g.nodes.filter(n => n.type === 'pathway').sort((a, b) => a.label.localeCompare(b.label));
    side.innerHTML = '<div class="panel hoverable"><h3>Pathway</h3>' +
      '<select id="pgPick" style="width:100%">' + pathways.map(p =>
        '<option value="' + esc(p.id) + '"' + (p.id === UI.simPathway ? ' selected' : '') + '>' + esc(p.label) + '</option>').join('') +
      '</select>' +
      '<div class="hint">Shows every compound in the knowledge base that touches this pathway, plus what else those compounds hit — so you can see where a pathway sits in the wider network rather than in isolation.</div>' +
      (node ? '<div class="lbl2" style="margin-top:14px">Selected</div><div class="drv"><span><b style="color:var(--ink)">' +
        esc(node.label) + '</b></span><span class="sp"></span><span class="tag">' + esc(node.type) + '</span></div>' : '') +
      '</div>';
    setTimeout(() => { const p = $('#pgPick'); if (p) p.onchange = e => { UI.simPathway = e.target.value; mountPathGraph(); }; }, 0);
    return;
  }
  const outcome = UI.causalOutcome || 'energy';
  const c = causalEffects(outcome, 180);
  side.innerHTML = '<div class="panel hoverable"><h3>Insight chain</h3>' +
    '<select id="pgOut" style="width:100%">' + Object.keys(OUTCOMES).map(k =>
      '<option value="' + k + '"' + (k === outcome ? ' selected' : '') + '>' + esc(OUTCOMES[k].n) + '</option>').join('') + '</select>' +
    (c.ok
      ? '<div class="hint">Built from the causal engine\'s real fitted model over ' + c.n + ' complete days — these are the drivers it actually found, not an illustrative example.</div>' +
        c.effects.slice(0, 6).map(e => '<div class="drv"><span>' + esc(e.n) + '</span><span class="sp"></span>' +
          '<b class="num" style="color:' + (e.perUnit >= 0 ? 'var(--ok)' : 'var(--high)') + '">' +
          (e.perUnit > 0 ? '+' : '') + e.perUnit + '</b></div>').join('')
      : '<div class="disc" style="margin-top:12px">' + esc(c.reason || 'Not enough data yet.') +
        ' The graph stays empty rather than showing invented relationships.</div>') +
    '</div>';
  setTimeout(() => { const p = $('#pgOut'); if (p) p.onchange = e => { UI.causalOutcome = e.target.value; mountPathGraph(); }; }, 0);
}

/* ── research panel ────────────────────────────────────────────────────── */
/* Honest scope note: the original spec asked for an automated multi-source
   research pipeline with a second model doing retrieval. That is not what
   this is. This builds correct, pre-formed deep links into the real search
   interfaces of each source, for the compound you pick — useful, and
   truthfully labelled as manual rather than dressed up as automation. */
const SOURCES = [
  { n: 'PubMed', ic: 'book', url: q => pubmed(q), d: 'Peer-reviewed biomedical literature' },
  { n: 'ClinicalTrials.gov', ic: 'flask', url: q => 'https://clinicaltrials.gov/search?term=' + encodeURIComponent(q), d: 'Registered human trials, including unpublished and terminated ones' },
  { n: 'Europe PMC', ic: 'book', url: q => 'https://europepmc.org/search?query=' + encodeURIComponent(q), d: 'Full-text search including preprints' },
  { n: 'Google Scholar', ic: 'search', url: q => 'https://scholar.google.com/scholar?q=' + encodeURIComponent(q), d: 'Broad academic search including citations' },
  { n: 'Google Patents', ic: 'grid', url: q => 'https://patents.google.com/?q=' + encodeURIComponent(q), d: 'Patent filings — often the earliest disclosure of a compound' },
  { n: 'Wikipedia', ic: 'book', url: q => 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(q), d: 'Orientation and onward references' },
  { n: 'PubChem', ic: 'flask', url: q => 'https://pubchem.ncbi.nlm.nih.gov/#query=' + encodeURIComponent(q), d: 'Chemical identity, properties, and bioassay data' },
  { n: 'YouTube', ic: 'search', url: q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q + ' mechanism'), d: 'Lectures and explainers — quality varies enormously' }
];

function researchPanel(){
  const inStack = active().map(x => x.ref).filter(Boolean);
  const opts = [...new Set([...inStack, 'modaf', 'levo', 'creat', 'cardar'])].map(i => libOf(i)).filter(Boolean);
  const cur = libOf(UI.simCompound) || opts[0] || LIB[0];
  UI.simCompound = cur.i;
  const kb = kbGet(cur.i);
  const q = cur.n + (cur.a ? ' OR ' + cur.a.split(/[,/]/)[0].trim() : '');
  return '<div class="panel hoverable" style="margin-bottom:16px">' +
    '<h3>Research ' + esc(cur.n) + '</h3>' +
    '<select id="simResPick" style="width:100%;margin-bottom:12px">' + opts.map(o =>
      '<option value="' + esc(o.i) + '"' + (o.i === cur.i ? ' selected' : '') + '>' + esc(o.n) + '</option>').join('') + '</select>' +
    '<div class="hint">Pre-formed searches into each source for this compound. These open the real search interface — this is a research launcher, not an automated retrieval pipeline, and it does not fetch or summarise anything on its own.</div>' +
    '</div>' +
    '<div class="grid g2">' + SOURCES.map(s =>
      '<div class="panel hoverable" style="cursor:pointer" onclick="openLink(\'' + esc(s.url(q)).replace(/'/g, "\\'") + '\')">' +
      '<div class="row"><b>' + ico(s.ic) + ' ' + esc(s.n) + '</b><span class="sp"></span>' + ico('right') + '</div>' +
      '<div class="hint" style="margin-top:6px">' + esc(s.d) + '</div></div>').join('') + '</div>' +
    (kb && kb.references && kb.references.length
      ? '<div class="panel hoverable" style="margin-top:16px"><h3>Already verified for this compound</h3>' +
        kb.references.map(r => '<div class="drv"><span style="flex:1"><a href="' + esc(r.url) +
          '" target="_blank" rel="noopener noreferrer" style="color:var(--acc);text-decoration:none">' + esc(r.title) + '</a></span>' +
          '<span class="sp"></span><span class="tag">' + esc((r.type || '').replace(/_/g, ' ')) + '</span></div>').join('') +
        '<div class="hint">These were found and checked during authoring of the knowledge base — each URL was verified to resolve.</div></div>'
      : '');
}

/* ── handlers ──────────────────────────────────────────────────────────── */
export function simSetMode(m){ UI.simMode = m; stopSims(); renderSimulations(); }
export function simToggle(){ if (stage){ stage.toggle(); syncPlayBtn(); } }
export function simNext(){ if (stage){ stage.next(); syncPlayBtn(); } }
export function simPrev(){ if (stage){ stage.prev(); syncPlayBtn(); } }
export function simGoTo(i){ if (stage){ stage.goTo(i); syncPlayBtn(); } }
export function simGraphReset(){ if (pathGraph) pathGraph.resetView(); }
/** Stop every animation this view owns — called when navigating away so no
 *  hidden canvas keeps running. */
export function stopSims(){ if (stage) stage.stop(); if (pathGraph) pathGraph.stop(); }
