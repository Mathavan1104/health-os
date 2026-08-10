/* ==========================================================================
   BODY EXPLORER — the WebGL view
   Owns the lifecycle of the Three.js engine (mount, bind, unmount) and
   binds it to REAL app state: which compounds are actually in your stack,
   which interaction flags actually fire, and where in the body each lands.

   The organ you see glowing is glowing because of something in your stack.
   Nothing here is decorative telemetry.
   ========================================================================== */
import { UI, esc, $, active, S } from '../../state/store.js';
import { ico } from '../icons.js';
import { SYSTEMS, sysItems, sysFlags } from './bodysystems.js';
import { createBodyEngine, LAYERS, GLANDS, AXES } from '../../three/body-engine.js';
import { RMQ } from '../fx.js';
import { factNow } from '../../state/facts.js';

let engine = null;
let mountedCanvas = null;
UI.bodyLayers = UI.bodyLayers || { skin: true, skeleton: false, organs: true, glands: true, vascular: true, hormones: true, nervous: false };
UI.bodySel = UI.bodySel || null;
UI.bodyGland = UI.bodyGland || null;

/* Axis activity from REAL lab values where they exist. The mapping is
   deliberately simple and directional rather than a pretend-quantitative
   model: high TSH means the pituitary is driving a thyroid that isn't
   responding, so the HPT axis is working harder — the particles speed up.
   Anything without a lab on file stays at 1 (normal) rather than being
   invented. */
function axisDriveFromLabs(){
  const out = { HPT: 1, HPA: 1, HPG: 1 };
  const tsh = factNow('TSH');
  if (tsh && tsh.v != null){
    // reference ~0.4–4.0; above range = axis straining, below = suppressed
    out.HPT = tsh.v > 4 ? Math.min(2, 1 + (tsh.v - 4) * 0.25)
      : tsh.v < 0.4 ? Math.max(0.15, tsh.v / 0.4) : 1;
  }
  const testo = factNow('Total testosterone');
  if (testo && testo.v != null){
    out.HPG = testo.v < 300 ? Math.max(0.2, testo.v / 300) : 1;
  }
  return out;
}

/* Severity ranking mirrors the rest of the app so the 3D view can never
   disagree with what the Interactions screen says. */
const SEV_RANK = { crit: 3, high: 2, mod: 1, low: 0 };

/** Turns the live stack into per-organ render state. This is the whole
 *  point of the view: load = how many of your compounds act on that system,
 *  severity = the worst interaction flag landing there. */
function organStates(){
  return SYSTEMS.map(s => {
    const items = sysItems(s.k);
    const flags = sysFlags(s.k);
    let worst = null;
    for (const f of flags) if (!worst || (SEV_RANK[f.s] ?? -1) > (SEV_RANK[worst] ?? -1)) worst = f.s;
    return {
      key: s.k, color: s.c, name: s.n,
      load: Math.min(1, items.length / 5),
      count: items.length, flagCount: flags.length,
      severity: worst === 'crit' || worst === 'high' ? worst : null,
      items, flags
    };
  });
}

export function renderBodyExplorer(){
  const host = $('#bodyExplorer'); if (!host) return;

  // Build the shell once; re-entering the view should not tear down the GL
  // context and rebuild every mesh.
  if (!mountedCanvas || !host.contains(mountedCanvas)){
    host.innerHTML =
      '<div class="bx">' +
        '<div class="bxStage"><canvas id="bxCanvas"></canvas>' +
          '<div class="bxHud">' +
            '<div class="bxHudRow" id="bxTitle"></div>' +
            '<div class="bxHint">Drag to orbit · scroll to zoom · click an organ to focus</div>' +
          '</div>' +
          '<div class="bxLayers" id="bxLayers"></div>' +
          '<button class="btn sm bxReset" id="bxReset">' + ico('target') + 'Reset view</button>' +
        '</div>' +
        '<div class="bxSide" id="bxSide"></div>' +
      '</div>';
    mountedCanvas = $('#bxCanvas');

    engine = createBodyEngine(mountedCanvas, {
      reducedMotion: RMQ.matches,
      onSelect: key => { UI.bodySel = key; UI.bodyGland = null; syncSelection(); },
      onSelectGland: key => { UI.bodyGland = key; UI.bodySel = null; syncSelection(); }
    });
    for (const l of LAYERS) engine.setLayer(l.k, !!UI.bodyLayers[l.k]);
    engine.start();

    $('#bxReset').onclick = () => { UI.bodySel = null; UI.bodyGland = null; engine.resetView(); syncSelection(); };
    renderLayerToggles();
  }

  engine.setOrganStates(organStates());
  const drive = axisDriveFromLabs();
  for (const k of Object.keys(drive)) engine.setAxisDrive(k, drive[k]);
  syncSelection();
}

function renderLayerToggles(){
  const el = $('#bxLayers'); if (!el) return;
  el.innerHTML = LAYERS.map(l =>
    '<label class="bxLayer' + (UI.bodyLayers[l.k] ? ' on' : '') + '" title="' + esc(l.d) + '">' +
    '<input type="checkbox" data-layer="' + l.k + '"' + (UI.bodyLayers[l.k] ? ' checked' : '') + '>' +
    '<span>' + esc(l.n) + '</span></label>').join('');
  el.querySelectorAll('input[data-layer]').forEach(inp => {
    inp.onchange = e => {
      const k = e.target.dataset.layer;
      UI.bodyLayers[k] = e.target.checked;
      engine.setLayer(k, e.target.checked);
      e.target.closest('.bxLayer').classList.toggle('on', e.target.checked);
    };
  });
}

function syncSelection(){
  const states = organStates();
  const sel = UI.bodySel ? states.find(s => s.key === UI.bodySel) : null;
  const gsel = UI.bodyGland ? GLANDS[UI.bodyGland] : null;
  if (engine){
    engine.highlight(UI.bodySel);
    if (sel) engine.focusOrgan(sel.key);
    else if (gsel) engine.focusGland(UI.bodyGland);
  }

  const title = $('#bxTitle');
  if (title) title.innerHTML = gsel
    ? '<b style="color:#' + gsel.color.toString(16).padStart(6, '0') + '">' + esc(gsel.label) + '</b><span class="bxSub">endocrine gland</span>'
    : sel
    ? '<b style="color:' + esc(sel.color) + '">' + esc(sel.name) + '</b>'
    : '<b>' + active().length + ' active compounds</b><span class="bxSub">across ' +
      states.filter(s => s.count).length + ' body systems</span>';

  const side = $('#bxSide'); if (!side) return;

  if (gsel){ side.innerHTML = bxGlandPanel(UI.bodyGland, gsel); return; }

  if (!sel){
    const ranked = states.slice().sort((a, b) => b.flagCount - a.flagCount || b.count - a.count);
    side.innerHTML =
      '<div class="panel hoverable"><h3>Systems under load</h3>' +
      (active().length
        ? ranked.map(s => bxSystemRow(s)).join('') +
          '<div class="hint" style="margin-top:10px">Brightness is how many of your compounds act on that system; a pulsing organ has a high or critical interaction flag landing on it. Click any organ in the model, or a row here.</div>'
        : '<div class="empty" style="padding:20px"><b>Your stack is empty</b>Add compounds and the model lights up where they act.</div>') +
      '</div>';
  } else {
    side.innerHTML =
      '<div class="panel hoverable">' +
      '<div class="row"><button class="btn sm" onclick="bxSelect(null)">' + ico('left') + 'All systems</button></div>' +
      '<h3 style="margin-top:14px">' + esc(sel.name) + '</h3>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">' +
        '<span class="tag' + (sel.count ? ' acc' : '') + '">' + sel.count + ' compound' + (sel.count === 1 ? '' : 's') + '</span>' +
        (sel.flagCount ? '<span class="tag" style="color:#fdba74;border-color:#4c3a24">' + sel.flagCount + ' flag' + (sel.flagCount === 1 ? '' : 's') + '</span>' : '') +
      '</div>' +
      (sel.items.length
        ? sel.items.map(it => '<div class="drv"><span><b style="color:var(--ink)">' + esc(it.name) + '</b>' +
            (it.dose ? ' <span style="color:var(--ink-3);font-size:11.5px">' + esc(it.dose) + '</span>' : '') +
            '</span><span class="sp"></span>' +
            (it.ref ? '<button class="btn sm" onclick="openMono(\'' + esc(it.ref) + '\')">Open</button>' : '') +
            '</div>').join('')
        : '<div class="hint">Nothing in your stack acts on this system.</div>') +
      (sel.flags.length
        ? '<div class="lbl2" style="margin-top:16px">Interaction flags here</div>' +
          sel.flags.slice(0, 6).map(f => '<div class="drv"><span>' + esc(f.t) + '</span><span class="sp"></span>' +
            '<span class="tag' + (f.s === 'crit' || f.s === 'high' ? '' : ' acc') + '" style="' +
            (f.s === 'crit' ? 'color:#fca5a5;border-color:#5b2b2b' : f.s === 'high' ? 'color:#fdba74;border-color:#4c3a24' : '') +
            '">' + esc(f.s) + '</span></div>').join('') +
          '<div class="row" style="margin-top:10px"><button class="btn sm" onclick="go(\'ix\')">' + ico('alert') + 'Full interaction detail</button></div>'
        : '') +
      '<div class="hint" style="margin-top:12px">' + esc(SYSTEMS.find(x => x.k === sel.key).d) + '</div>' +
      '</div>';
  }
}

/** Gland detail: what it secretes, which axis it sits on, and — where a
 *  real lab exists — how hard that axis is currently being driven. The
 *  drive number shown here is the same one feeding the particle speed in
 *  the 3D scene, so the panel and the animation can't disagree. */
function bxGlandPanel(key, g){
  const drive = axisDriveFromLabs();
  const axis = AXES.find(a => a.chain.includes(key));
  const tsh = factNow('TSH'), testo = factNow('Total testosterone');
  const lab = axis?.k === 'HPT' ? tsh : axis?.k === 'HPG' ? testo : null;
  const d = axis ? drive[axis.k] : 1;
  const stateWord = d > 1.15 ? 'working harder than normal' : d < 0.85 ? 'suppressed' : 'within normal range';
  return '<div class="panel hoverable">' +
    '<div class="row"><button class="btn sm" onclick="bxSelect(null)">' + ico('left') + 'All systems</button></div>' +
    '<h3 style="margin-top:14px">' + esc(g.label) + '</h3>' +
    '<p style="font-size:12.5px;color:var(--ink-2);line-height:1.6">' + esc(g.d) + '</p>' +
    '<div class="lbl2" style="margin-top:14px">Secretes</div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap">' +
      g.secretes.map(h => '<span class="tag acc">' + esc(h) + '</span>').join('') + '</div>' +
    (axis ? '<div class="lbl2" style="margin-top:16px">' + esc(axis.label) + '</div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
      axis.chain.map((c, i) => '<span class="tag' + (c === key ? ' acc' : '') + '">' +
        esc(GLANDS[c].label) + '</span>' + (i < axis.chain.length - 1 ? '<span style="color:var(--ink-3)">→</span>' : '')).join('') +
      '</div>' +
      '<p style="font-size:12px;color:var(--ink-2);line-height:1.6">' + esc(axis.d) + '</p>' +
      '<div class="disc" style="margin-top:10px"><b>Axis activity: ' + stateWord + '.</b> ' +
      (lab && lab.v != null
        ? 'Driven from your real ' + esc(axis.k === 'HPT' ? 'TSH' : 'testosterone') + ' value of ' + esc(String(lab.v)) + '. The hormone particles on this axis in the model move at that rate.'
        : 'No relevant lab on file, so this axis animates at a neutral baseline rather than a guessed value — log ' + esc(axis.k === 'HPT' ? 'a TSH' : axis.k === 'HPG' ? 'a testosterone' : 'a cortisol') + ' result and it will reflect your actual state.') +
      '</div>' : '') +
    '<div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap">' +
      '<button class="btn sm" onclick="bxZoomCell(\'' + esc(key) + '\')">' + ico('search') + 'Zoom to cell scale</button>' +
      '<button class="btn sm" onclick="go(\'labs\')">' + ico('drop') + 'Biomarkers</button>' +
    '</div></div>';
}

/** One row in the "systems under load" list — mirrors what the 3D model is
 *  showing for that organ, so the list and the render can never disagree. */
function bxSystemRow(s){
  const pct = Math.round(s.load * 100);
  return '<div class="drv" style="cursor:pointer;align-items:center" onclick="bxSelect(\'' + esc(s.key) + '\')">' +
    '<span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:' + esc(s.color) +
      ';box-shadow:0 0 8px ' + esc(s.color) + ';opacity:' + (s.count ? 1 : 0.25) + ';flex:none"></span>' +
    '<span style="margin-left:9px;flex:1">' + esc(s.name) + '</span>' +
    '<span class="sp"></span>' +
    (s.severity ? '<span class="tag" style="' +
      (s.severity === 'crit' ? 'color:#fca5a5;border-color:#5b2b2b' : 'color:#fdba74;border-color:#4c3a24') +
      '">' + esc(s.severity) + '</span>' : '') +
    '<span class="tag' + (s.count ? ' acc' : '') + '">' + s.count + '</span>' +
    '<span style="width:52px;height:4px;border-radius:2px;background:var(--sunk);margin-left:8px;overflow:hidden;flex:none">' +
      '<i style="display:block;height:100%;width:' + pct + '%;background:' + esc(s.color) + '"></i></span>' +
    '</div>';
}

/* Called from generated onclick strings and from the engine's raycast. */
export function bxSelect(key){
  UI.bodySel = key || null;
  UI.bodyGland = null;
  if (!key && engine) engine.resetView();
  syncSelection();
}
export function bxSelectGland(key){ UI.bodyGland = key || null; UI.bodySel = null; syncSelection(); }
/** Deepest zoom tier — the camera flies inside the structure and a cell-
 *  scale overlay explains what is actually happening at that level. */
export function bxZoomCell(key){
  if (engine) engine.focusCell(key);
  const hint = $('.bxHint');
  if (hint) hint.textContent = 'Cell scale — scroll out to return to the whole body';
}

/** Stop rendering when the view isn't visible — a hidden WebGL canvas
 *  should never burn GPU or battery. Called from the view dispatcher. */
export function bodyExplorerVisibility(visible){
  if (!engine) return;
  if (visible) engine.start(); else engine.stop();
}
