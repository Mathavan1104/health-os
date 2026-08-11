/* ==========================================================================
   KNOWLEDGE BASE VIEW
   Browser + semantic-ish search over the deep compound records loaded from
   the sibling knowledge file. Deliberately surfaces provenance everywhere:
   every record shows its evidence tier, its confidence, and its real
   citations, because a database that hides how much it actually knows is
   worse than no database.
   ========================================================================== */
import { UI, esc, $, libOf } from '../../state/store.js';
import { ico } from '../icons.js';
import { loadKnowledgeBase, kbState, kbSearch, kbGet, kbCount, kbStats, kbGraphFor, kbGraph,
  kbSharing, EVIDENCE_LABEL, EVIDENCE_RANK, STATUS_LABEL } from '../../data/knowledge-base.js';
import { modal, closeModal } from './editor-labs-journal.js';
import { createGraphEngine } from '../graph-engine.js';
import { RMQ } from '../fx.js';

UI.kbQuery = UI.kbQuery || '';
UI.kbSel = UI.kbSel || null;
UI.kbView = UI.kbView || 'list';
UI.kbGraphMode = UI.kbGraphMode || 'shared';

let graphEngine = null, graphCanvas = null;

const EXAMPLES = [
  'PPARδ agonist', 'BDNF', 'CYP3A4', 'executive function',
  'mitochondrial', 'thyroid', 'serotonin', 'research chemical'
];

/* Evidence tier drives the colour: strong human evidence reads as
   confident, animal/theoretical reads as provisional. Same hierarchy the
   rest of the app uses. */
function evidencePill(level){
  if (!level) return '';
  const r = EVIDENCE_RANK[level] ?? 0;
  const cls = r >= 6 ? ' acc' : '';
  const style = r >= 6 ? '' : r >= 3 ? 'color:#fdba74;border-color:#4c3a24' : 'color:var(--ink-3)';
  return '<span class="tag' + cls + '" style="' + style + '">' + esc(EVIDENCE_LABEL[level] || level) + '</span>';
}

export function renderKnowledgeBase(){
  const host = $('#kbBody'); if (!host) return;
  const st = kbState();

  if (st === 'idle' || st === 'loading'){
    host.innerHTML = '<div class="sk b"></div><div class="sk t"></div><div class="sk s"></div>';
    loadKnowledgeBase().then(() => renderKnowledgeBase());
    return;
  }

  if (st === 'missing'){
    host.innerHTML =
      '<div class="empty"><div class="big">' + ico('book') + '</div>' +
      '<b>Knowledge base file not found</b>' +
      'The deep compound database lives in a separate file, <code>Health OS.knowledge.js</code>, which should sit in the same folder as this HTML file. ' +
      'It is kept separate so the database can grow to thousands of compounds without bloating the file you double-click to open.' +
      '<div class="quote">Everything else in the app works normally without it — your stack, interactions, and all the engines are unaffected.</div>' +
      '<div class="hint" style="margin-top:12px">Regenerate it with <code>npm run kb:build</code>, then keep the two files together.</div></div>';
    return;
  }

  if (UI.kbSel){ stopGraph(); renderKbDetail(UI.kbSel); return; }

  const s = kbStats();

  host.innerHTML =
    '<div class="panel hoverable" style="margin-bottom:16px">' +
    '<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">' +
      '<span class="tag acc">' + s.compounds + ' compounds</span>' +
      '<span class="tag">' + s.nodes + ' graph nodes</span>' +
      '<span class="tag">' + s.edges + ' relationships</span>' +
      Object.entries(s.byType || {}).filter(([k]) => k !== 'compound')
        .sort((a, b) => b[1] - a[1]).slice(0, 6)
        .map(([k, v]) => '<span class="tag">' + v + ' ' + esc(k) + (v === 1 ? '' : 's') + '</span>').join('') +
      '<span class="sp"></span>' +
      '<div class="pills" style="margin:0">' +
        '<span class="pill' + (UI.kbView === 'list' ? ' on' : '') + '" onclick="kbSetView(\'list\')">' + ico('book') + ' List</span>' +
        '<span class="pill' + (UI.kbView === 'graph' ? ' on' : '') + '" onclick="kbSetView(\'graph\')">' + ico('grid') + ' Living graph</span>' +
      '</div>' +
    '</div>' +
    (UI.kbView === 'list' ?
    '<div class="field" style="margin-top:14px"><label>Search the knowledge base</label>' +
      '<input type="text" id="kbSearchIn" placeholder="a target, pathway, receptor, neurotransmitter, disease, or plain English" value="' + esc(UI.kbQuery) + '"></div>' +
    '<div class="pills">' + EXAMPLES.map(e =>
      '<span class="pill' + (UI.kbQuery === e ? ' on' : '') + '" onclick="kbSetQuery(\'' + esc(e).replace(/'/g, "\\'") + '\')">' + esc(e) + '</span>').join('') +
      (UI.kbQuery ? '<span class="pill" onclick="kbSetQuery(\'\')">clear</span>' : '') +
    '</div>' +
    '<div class="hint">Matching runs across every structured field — targets, receptors, pathways, neurotransmitters, hormones, organs, diseases and tags — so a mechanism query finds compounds whose name never mentions it. Filler words are ignored, so “show every PPARδ agonist” and “PPARδ” behave the same.</div>'
    : '<div class="pills" style="margin:12px 0 0">' +
        '<span class="pill' + (UI.kbGraphMode !== 'all' ? ' on' : '') + '" onclick="kbSetGraphMode(\'shared\')">Shared connections</span>' +
        '<span class="pill' + (UI.kbGraphMode === 'all' ? ' on' : '') + '" onclick="kbSetGraphMode(\'all\')">Everything</span>' +
      '</div>' +
      '<div class="hint">Every node and edge is derived automatically from the structured records — nothing is hand-placed. Drag to reposition, scroll to zoom, click a node to focus it. ' +
      (UI.kbGraphMode === 'all'
        ? 'Showing all nodes, including the ~80% that connect to only one compound — complete, but most of them carry no relational information.'
        : 'Showing only nodes shared by two or more compounds, which is where the actual structure is; single-compound attributes are hidden as noise.') +
      '</div>') +
    '</div>' +

    (UI.kbView === 'graph' ? renderGraphStage() : renderListPanel());

  if (UI.kbView === 'list'){
    const input = $('#kbSearchIn');
    if (input){
      input.oninput = e => { UI.kbQuery = e.target.value; renderKnowledgeBase();
        const el = $('#kbSearchIn'); if (el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };
    }
  } else {
    mountGraph();
  }
}

function renderListPanel(){
  const results = kbSearch(UI.kbQuery);
  const sorted = results.slice().sort((a, b) =>
    (EVIDENCE_RANK[b.evidence?.level] ?? 0) - (EVIDENCE_RANK[a.evidence?.level] ?? 0) ||
    a.name.localeCompare(b.name));
  return '<div class="panel hoverable">' +
    '<h3>' + (UI.kbQuery ? sorted.length + ' match' + (sorted.length === 1 ? '' : 'es') : 'All compounds') + '</h3>' +
    (sorted.length ? sorted.map(c => kbRow(c)).join('')
      : '<div class="empty" style="padding:24px"><b>Nothing matches that</b>Try a broader term, or one of the examples above.</div>') +
    '</div>';
}

/* ------------------------------------------------------------ living graph -- */
function renderGraphStage(){
  return '<div class="gx">' +
    '<div class="gxStage"><canvas id="gxCanvas"></canvas>' +
      '<div class="gxLegend">' +
        ['compound', 'target', 'receptor', 'pathway', 'neurotransmitter', 'hormone', 'organ', 'biomarker', 'disease']
          .map(t => '<span class="gxLg gxLg-' + t + '">' + t + '</span>').join('') +
      '</div>' +
      '<button class="btn sm gxReset" onclick="kbGraphReset()">' + ico('target') + 'Reset view</button>' +
    '</div>' +
    '<div class="gxSide" id="gxSide"><div class="hint" style="padding:16px">Click any node to see what it connects to. Compound nodes glow brighter with stronger evidence.</div></div>' +
    '</div>';
}

/** In the derived graph roughly 80% of nodes are degree-1 leaves — an
 *  attribute touched by exactly one compound. They tell you nothing about
 *  relationships between compounds and simply crowd the canvas, so the
 *  default view keeps only nodes that are actually SHARED (degree >= 2),
 *  which is where all the real structure lives. 'all' remains available
 *  for completeness. */
function graphData(){
  const g = kbGraph();
  if (UI.kbGraphMode === 'all') return g;
  const deg = {};
  for (const e of g.edges){ deg[e.from] = (deg[e.from] || 0) + 1; deg[e.to] = (deg[e.to] || 0) + 1; }
  const keep = new Set(g.nodes.filter(n => (deg[n.id] || 0) >= 2).map(n => n.id));
  return {
    nodes: g.nodes.filter(n => keep.has(n.id)),
    edges: g.edges.filter(e => keep.has(e.from) && keep.has(e.to))
  };
}

function mountGraph(){
  graphCanvas = $('#gxCanvas'); if (!graphCanvas) return;
  if (!graphEngine){
    graphEngine = createGraphEngine(graphCanvas, {
      reducedMotion: RMQ.matches,
      onSelect: node => renderGraphSide(node),
      onHover: () => {}
    });
  }
  graphEngine.setData(graphData());
  graphEngine.start();
}
function stopGraph(){ if (graphEngine) graphEngine.stop(); }

function renderGraphSide(node){
  const side = $('#gxSide'); if (!side) return;
  if (!node){ side.innerHTML = '<div class="hint" style="padding:16px">Click any node to see what it connects to. Compound nodes glow brighter with stronger evidence.</div>'; return; }
  if (node.type === 'compound'){
    const c = kbGet(node.id.replace('compound_', ''));
    if (!c){ side.innerHTML = ''; return; }
    side.innerHTML = '<div class="panel hoverable"><h3>' + esc(c.name) + '</h3>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
      (c.status ? '<span class="tag">' + esc(STATUS_LABEL[c.status] || c.status) + '</span>' : '') +
      evidencePill(c.evidence?.level) + '</div>' +
      '<p style="font-size:12px;color:var(--ink-2);line-height:1.6">' + esc((c.mechanism || '').slice(0, 220)) + '</p>' +
      '<button class="btn sm pri" onclick="kbOpen(\'' + esc(c.id) + '\')">Open full record</button></div>';
    return;
  }
  const shared = kbSharing(node.id);
  side.innerHTML = '<div class="panel hoverable"><h3>' + esc(node.label) + '</h3>' +
    '<div class="hint" style="margin-bottom:10px">' + esc(node.type) + '</div>' +
    (shared.length ? shared.map(c => '<div class="drv" style="cursor:pointer" onclick="kbGraphFocusCompound(\'' + esc(c.id) + '\')">' +
      '<span><b style="color:var(--ink)">' + esc(c.name) + '</b></span><span class="sp"></span>' + evidencePill(c.evidence?.level) + '</div>').join('')
      : '<div class="hint">No compounds connect to this node.</div>') +
    '</div>';
}

function kbRow(c){
  const inStack = !!libOf(c.libraryRef || c.id);
  return '<div class="drv" style="cursor:pointer;align-items:flex-start" onclick="kbOpen(\'' + esc(c.id) + '\')">' +
    '<span style="flex:1"><b style="color:var(--ink)">' + esc(c.name) + '</b>' +
    (c.class ? ' <span style="color:var(--ink-3);font-size:11.5px">' + esc(c.class) + '</span>' : '') +
    '<div style="font-size:11.5px;color:var(--ink-2);margin-top:3px;line-height:1.5">' + esc((c.mechanism || '').slice(0, 155)) + ((c.mechanism || '').length > 155 ? '…' : '') + '</div></span>' +
    '<span class="sp"></span>' +
    '<span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:46%">' +
    (c.status ? '<span class="tag">' + esc(STATUS_LABEL[c.status] || c.status) + '</span>' : '') +
    evidencePill(c.evidence?.level) +
    (inStack ? '<span class="tag acc">in library</span>' : '') +
    '</span></div>';
}

/* ---------------------------------------------------------------- detail -- */
const listBlock = (label, arr) => (arr && arr.length)
  ? '<div class="lbl2" style="margin-top:14px">' + label + '</div><div class="row" style="gap:6px;flex-wrap:wrap">' +
    arr.map(x => '<span class="tag">' + esc(x) + '</span>').join('') + '</div>' : '';

const textBlock = (label, text) => text
  ? '<div class="lbl2" style="margin-top:14px">' + label + '</div>' +
    '<p style="font-size:12.5px;color:var(--ink-2);line-height:1.65;margin:0">' + esc(text) + '</p>' : '';

function renderKbDetail(id){
  const c = kbGet(id); const host = $('#kbBody');
  if (!c){ UI.kbSel = null; renderKnowledgeBase(); return; }
  const g = kbGraphFor(id);
  const ident = c.identifiers || {};

  host.innerHTML =
    '<div class="row" style="margin-bottom:14px"><button class="btn sm" onclick="kbBack()">' + ico('left') + 'Back to all compounds</button>' +
    '<span class="sp"></span>' +
    (libOf(c.libraryRef || c.id) ? '<button class="btn sm" onclick="kbBack();openMono(\'' + esc(c.libraryRef || c.id) + '\')">Open personal monograph</button>' : '') +
    '</div>' +

    '<div class="panel hoverable" style="margin-bottom:16px">' +
    '<div class="row" style="align-items:flex-start;gap:10px;flex-wrap:wrap">' +
      '<div style="flex:1;min-width:240px"><h2 style="margin:0;font-size:22px;letter-spacing:-.02em">' + esc(c.name) + '</h2>' +
      (c.aliases && c.aliases.length ? '<div style="font-size:12px;color:var(--ink-3);margin-top:4px">' + c.aliases.map(esc).join(' · ') + '</div>' : '') + '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">' +
      (c.status ? '<span class="tag">' + esc(STATUS_LABEL[c.status] || c.status) + '</span>' : '') +
      evidencePill(c.evidence?.level) +
      (c.confidence ? '<span class="tag">' + esc(c.confidence) + ' confidence</span>' : '') +
      '</div></div>' +
    (c.class ? '<div class="hint" style="margin-top:8px">' + esc(c.class) + (c.researchStatus ? ' — ' + esc(c.researchStatus) : '') + '</div>' : '') +
    textBlock('Mechanism', c.mechanism) +
    '</div>' +

    /* identifiers — the machine-verifiable layer, shown with its source */
    '<div class="panel hoverable" style="margin-bottom:16px"><h3>Chemical identity</h3>' +
    (ident.unavailable
      ? '<div class="disc">' + esc(ident.reason || 'No single chemical identifier applies to this entry.') + '</div>'
      : '<table><tbody>' +
        (ident.pubchemCID ? '<tr><td>PubChem CID</td><td class="num"><a href="https://pubchem.ncbi.nlm.nih.gov/compound/' + ident.pubchemCID + '" target="_blank" rel="noopener noreferrer" style="color:var(--acc)">' + ident.pubchemCID + '</a></td></tr>' : '') +
        (ident.molecularFormula ? '<tr><td>Formula</td><td class="num">' + esc(ident.molecularFormula) + '</td></tr>' : '') +
        (ident.molecularWeight ? '<tr><td>Molecular weight</td><td class="num">' + esc(ident.molecularWeight) + '</td></tr>' : '') +
        (ident.inchiKey ? '<tr><td>InChIKey</td><td class="num" style="font-size:11px">' + esc(ident.inchiKey) + '</td></tr>' : '') +
        '</tbody></table>' +
        '<div class="hint">Fetched directly from the PubChem API' + (ident.fetchedAt ? ' on ' + esc(ident.fetchedAt) : '') + ' — not hand-entered.</div>') +
    '</div>' +

    '<div class="grid g2" style="margin-bottom:16px">' +
    '<div class="panel hoverable"><h3>Biology</h3>' +
      listBlock('Primary targets', c.targets?.primary) +
      listBlock('Secondary targets', c.targets?.secondary) +
      listBlock('Receptors', c.receptors) +
      listBlock('Pathways', c.pathways) +
      listBlock('Neurotransmitters', c.neurotransmitters) +
      listBlock('Hormones', c.hormones) +
      listBlock('Organs', c.organs) +
    '</div>' +
    '<div class="panel hoverable"><h3>Clinical</h3>' +
      listBlock('Expected effects', c.effects?.expected) +
      listBlock('Side effects', c.effects?.sideEffects) +
      listBlock('Contraindications', c.contraindications) +
      listBlock('Diseases', c.diseases) +
      listBlock('Biomarkers to monitor', c.biomarkers) +
    '</div></div>' +

    (c.interactions && c.interactions.length ? '<div class="panel hoverable" style="margin-bottom:16px"><h3>Interactions</h3>' +
      c.interactions.map(i => '<div class="drv"><span>' + esc(i) + '</span></div>').join('') +
      '<div class="hint">Plain-language summary. The machine-checked rules that actually fire against your stack live in the Interactions view — this does not replace them.</div></div>' : '') +

    '<div class="panel hoverable" style="margin-bottom:16px"><h3>Evidence</h3>' +
      textBlock('Human', c.evidence?.human) +
      textBlock('Animal', c.evidence?.animal) +
      (c.pharmacokinetics ? '<div class="lbl2" style="margin-top:14px">Pharmacokinetics</div><table><tbody>' +
        ['halfLife:Half-life', 'bioavailability:Bioavailability', 'metabolism:Metabolism', 'elimination:Elimination']
          .map(p => { const [k, label] = p.split(':'); const v = c.pharmacokinetics[k];
            return v ? '<tr><td>' + label + '</td><td>' + esc(v) + '</td></tr>' : ''; }).join('') +
        '</tbody></table>' : '') +
      (c.dosing?.rangesFromLiterature ? textBlock('Dose ranges reported in literature', c.dosing.rangesFromLiterature) : '') +
      (c.dosing?.notes ? '<div class="hint">' + esc(c.dosing.notes) + '</div>' : '') +
    '</div>' +

    (c.safetyNotes ? '<div class="panel hoverable" style="margin-bottom:16px"><h3>Safety</h3>' +
      '<div class="disc">' + esc(c.safetyNotes) + '</div>' +
      (c.unknowns && c.unknowns.length ? '<div class="lbl2" style="margin-top:14px">Genuinely unknown</div>' +
        c.unknowns.map(u => '<div class="drv"><span>' + esc(u) + '</span></div>').join('') : '') +
      '</div>' : '') +

    kbGraphBlock(c, g) +

    '<div class="panel hoverable"><h3>References</h3>' +
    ((c.references && c.references.length)
      ? c.references.map(r => '<div class="drv" style="align-items:flex-start"><span style="flex:1">' +
          '<a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer" style="color:var(--acc);text-decoration:none">' + esc(r.title) + '</a>' +
          '</span><span class="sp"></span><span class="tag">' + esc((r.type || '').replace(/_/g, ' ')) + '</span></div>').join('')
      : '<div class="empty" style="padding:18px">No verified references on this record.</div>') +
    '<div class="hint">Every URL here was returned by a real search during authoring and checked against the claim it supports. Nothing on this page is a generated-looking citation.</div>' +
    '</div>';
}

/* Graph block: what this compound shares a target/pathway/receptor with.
   This is the payoff of deriving edges automatically — it surfaces
   relationships nobody wrote down. */
function kbGraphBlock(c, g){
  const related = (g.compound || []);
  const rows = Object.entries(g).filter(([type]) => type !== 'compound');
  if (!rows.length && !related.length) return '';
  return '<div class="panel hoverable" style="margin-bottom:16px"><h3>Knowledge graph</h3>' +
    rows.map(([type, nodes]) =>
      '<div class="lbl2" style="margin-top:12px">' + esc(type) + '</div><div class="row" style="gap:6px;flex-wrap:wrap">' +
      nodes.map(n => { const share = kbSharing(n.id).filter(x => x.id !== c.id);
        return '<span class="tag' + (share.length ? ' acc' : '') + '"' +
          (share.length ? ' style="cursor:pointer" onclick="kbShowShared(\'' + esc(n.id) + '\',\'' + esc(n.label).replace(/'/g, "\\'") + '\')"' : '') +
          '>' + esc(n.label) + (share.length ? ' +' + share.length : '') + '</span>'; }).join('') +
      '</div>').join('') +
    (related.length ? '<div class="lbl2" style="margin-top:14px">Related compounds</div>' +
      related.map(n => '<div class="drv" style="cursor:pointer" onclick="kbOpen(\'' + esc(n.id.replace('compound_', '')) + '\')">' +
        '<span><b style="color:var(--ink)">' + esc(n.label) + '</b></span><span class="sp"></span><span class="tag">shares ≥2 targets or pathways</span></div>').join('') : '') +
    '<div class="hint">Every link here is derived automatically from the structured fields above — nothing was linked by hand. A highlighted tag means other compounds in the database hit the same node; click to see them.</div>' +
    '</div>';
}

/* ------------------------------------------------------------- handlers -- */
export function kbOpen(id){ stopGraph(); UI.kbSel = id; renderKnowledgeBase(); window.scrollTo(0, 0); }
export function kbBack(){ UI.kbSel = null; renderKnowledgeBase(); window.scrollTo(0, 0); }
export function kbSetQuery(q){ UI.kbQuery = q; UI.kbSel = null; renderKnowledgeBase(); }
export function kbSetView(v){ UI.kbView = v; renderKnowledgeBase(); }
export function kbSetGraphMode(m){ UI.kbGraphMode = m; renderKnowledgeBase(); }
export function kbGraphReset(){ if (graphEngine){ graphEngine.resetView(); renderGraphSide(null); } }
export function kbGraphFocusCompound(id){
  if (!graphEngine) return;
  graphEngine.focusOn('compound_' + id);
  renderGraphSide({ type: 'compound', id: 'compound_' + id });
}
/** Called by the view dispatcher when navigating away from 'kb' entirely —
 *  a hidden canvas must never keep simulating or rendering. */
export function kbViewHidden(){ stopGraph(); }

export function kbShowShared(nodeId, label){
  const list = kbSharing(nodeId);
  modal('<div class="row" style="align-items:flex-start"><div style="flex:1"><h3>' + esc(label) + '</h3>' +
    '<div class="msub">' + list.length + ' compound' + (list.length === 1 ? '' : 's') + ' in the knowledge base connect to this node</div></div>' +
    '<button class="mclose" aria-label="Close" onclick="closeModal()">' + ico('x') + '</button></div>' +
    list.map(c => '<div class="drv" style="cursor:pointer" onclick="closeModal();kbOpen(\'' + esc(c.id) + '\')">' +
      '<span><b style="color:var(--ink)">' + esc(c.name) + '</b></span><span class="sp"></span>' +
      evidencePill(c.evidence?.level) + '</div>').join('') +
    '<div class="hint" style="margin-top:10px">Shared-node grouping is computed from the structured records, so this stays correct as the database grows.</div>');
}
