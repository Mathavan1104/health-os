/* ==========================================================================
   MAIN — boot sequence, DOM wiring, and window exposure.

   Every function called from a *string* onclick="" / oninput="" / onchange=""
   embedded in generated HTML must live on `window`, because the browser
   evaluates those strings in global scope no matter how the rest of the
   app is modularised. Functions wired directly here via addEventListener
   or `el.onclick = fn` don't need that — they're real JS references.

   This file also replaces roughly a dozen `Object.defineProperty(window,
   'name', {get,set})` pairs from the original with a single `window.UI = UI`
   — see state/store.js for why the transient view-selection state
   (viewDate, curView, kgSel, monoTab, ...) was consolidated into one object.
   ========================================================================== */
import './styles/main.css';

import { S, UI, KEY, DEFAULT, save, toast, addDays, today, $, esc, replaceStore, clone } from './state/store.js';
import { LIB } from './data/library.js';
import { seedEvents, emit, evLog, projectAt, rewindSummary, eventsOfType, eventsBetween } from './state/events.js';
import { facts, factNow, factAsOf, factTimeline, SOURCES } from './state/facts.js';

import { toggleDose, adherence, dosesFor, taken } from './engine/scheduling.js';
import { computeFlags } from './engine/interactions.js';
import {
  met, setMet, energyModel, execScore, bioAge, forecast, twinProject, twinBase, limiters,
  streak, achState, workCorrs, ntProfile, kgFor, simulate, pkCurve, pkOf, cogSave, cogLatest,
  missionDefault, msProgress, missionPct, METRICS, MGRP, EXEC, NTS, SYSMAP, KNODES, KEDGES,
  KCOMPOUND, RESEARCH, TWIN, PILLARS, STREAKDEFS, ACHIEVEMENTS, COGTESTS, EFFECTS, PK,
  avgMet, lastMet, sleepDebt, trainLoad, energyTrend, execTrend, pearson, snapshotBioAge,
  cogNorm, normMet, pubmed
} from './engine/goal-layer.js';
import { evidencePrior, bayes, confidence, dataSufficiency, seriesConsistency, missingFor,
  ridgeSolve, zstats, tCDF, lgamma } from './engine/stats.js';
import { causalEffects, decomposeChange, buildDesign, CAUSAL_VARS, OUTCOMES } from './engine/causal.js';
import { graphNeighbours, graphPaths, graphReach, whatAffects } from './engine/knowledge-graph-reasoning.js';
import { FSM, fsmState, allStates } from './engine/fsm.js';
import { actionSpace, scoreAction, decide, optimiseProtocol, solveSchedule, applySchedule, SLOT_ORDER } from './engine/decision.js';
import { monteCarlo, driverDist } from './engine/montecarlo.js';
import { detectAnomalies, hypotheses } from './engine/hypothesis.js';
import { startExperiment, analyseExperiment, concludeExperiment, experimentPhase } from './engine/experiment.js';
import { SPECIALISTS, council, explain } from './engine/council.js';
import { CONCEPTS, semanticSearch, completeness, contradictions, questionsFor, researchGaps,
  crossRefs, libNotes, setLibNote, personalRefs, discoveries } from './engine/knowledge.js';

import { ico, hydrateIcons } from './ui/icons.js';
import { countUp } from './ui/charts.js';
import { setTheme, toggleTheme } from './ui/theme.js';
import { initClashFx } from './ui/clash-fx.js';
import { initShell, renderHud, openMenu, HOME } from './ui/shell.js';
import { renderVillage, openSlot, fixSchedule } from './ui/village.js';
import { prog, levelState, quests, nowAction, streakState, hold, tickDay } from './engine/progression.js';
import { VIEWS, cmdOpen, cmdClose, cmdFilter, cmdRun, cmdMove, initCmdk } from './ui/cmdk.js';
import {
  RMQ, FX, fxAdd, fxDel, energyCore, corePulse, celebrate, burst, sfx, adaptTheme,
  rollNumber, animateNetwork, holoBody, renderRail, calBreathe, jvToggle, jvSay, jvBrief,
  jvChips, jvBuild, bootSequence, CORES, SFX, JV
} from './ui/fx.js';
import { ICONS } from './ui/icons.js';

/** Hydrates the small <svg data-ico2="name"> icons used in the mission
 *  control command tiles — parallel to hydrateIcons() but for that one
 *  spot that renders bare SVGs instead of an icon-wrapped <span>. */
function hydrateIco2(){document.querySelectorAll('[data-ico2]').forEach(el=>{
  const n=el.dataset.ico2;el.removeAttribute('data-ico2');
  el.innerHTML=(ICONS[n]||ICONS.info)})}

import { go, render, renderToday, ixCard, renderStack, freqLabel, archive, renderIx,
  renderLib, previewIx } from './ui/views/today.js';
import { openMono, renderMono } from './ui/views/monograph.js';
import { sysItems, sysFlags, bodySVG } from './ui/views/bodysystems.js';
import { renderCal, dayStats, tl24SVG } from './ui/views/timeline-calendar.js';
import { renderViz } from './ui/views/insights.js';
import { renderSys } from './ui/views/bodysystems.js';
import {
  openEdit, slotGuess, libPick, pickFreq, freqExtra, saveItem, delItem, renderLabs,
  openLab, saveLab, delLab, renderLog, setLog, setLogText, renderProto, loadProto,
  renderSet, exportJSON, exportCSV, dl, doImport, printSheet, modal, closeModal,
  runPair, hitDose, calShift
} from './ui/views/editor-labs-journal.js';
import { renderMarkerCharts } from './data/lab-ranges.js';
import {
  renderMission, renderEnergy, renderRec, renderBrain, renderSysmap, renderKnow,
  openLink, renderSim, renderTwin, renderCog, cogStart, cogNext, renderWork, renderAch
} from './ui/views/mission-energy.js';
import {
  bars, confBadge, explainBlock, renderEngines, rewindTo, renderCausal, renderDecide,
  mcSchedule, mcRun, mcPaint, renderMC, renderHypo, renderCouncil, renderDiscover, jvAsk2
} from './ui/views/engines.js';
import { renderKnowledgeBase, kbOpen, kbBack, kbSetQuery, kbShowShared,
  kbSetView, kbGraphReset, kbGraphFocusCompound, kbSetGraphMode } from './ui/views/knowledge-base.js';
import { loadKnowledgeBase, kbCount, kbHas } from './data/knowledge-base.js';
import { renderBodyExplorer, bxSelect, bxSelectGland, bxZoomCell } from './ui/views/body-explorer.js';
import { renderSimulations, simSetMode, simToggle, simNext, simPrev, simGoTo,
  simGraphReset } from './ui/views/simulations.js';

/* ── every identifier a generated onclick=/oninput=/onchange="" string can
   reach; the browser resolves these against the global object at click
   time no matter how the module graph is organised. ─────────────────── */
Object.assign(window, {
  UI, S, KEY, DEFAULT, save, toast, replaceStore, clone,
  go, render, openEdit, openMono, renderMono, archive, saveItem, delItem, pickFreq,
  libPick, openLab, saveLab, delLab, setLog, setLogText, loadProto, closeModal,
  previewIx, runPair, hitDose, ico, cmdOpen, cmdClose, cmdFilter, cmdRun, cmdMove,
  setTheme, toggleTheme, hydrateIcons, VIEWS, openMenu, openSlot, renderVillage,
  fixSchedule, prog, levelState, quests, nowAction, streakState, hold, tickDay, dosesFor, taken,
  renderSys, renderCal, renderViz, calShift, countUp, tl24SVG, sysItems, sysFlags,
  dayStats, renderMarkerCharts, renderLib, renderIx, renderStack, freqLabel, ixCard,
  renderMission, renderEnergy, renderRec, renderBrain, renderSysmap, renderKnow,
  renderSim, renderTwin, renderCog, renderWork, renderAch, cogStart, cogNext, openLink,
  pubmed, setMet, met, energyModel, execScore, bioAge, forecast, twinProject, twinBase,
  limiters, streak, achState, workCorrs, ntProfile, kgFor, simulate, pkCurve, pkOf,
  cogSave, cogLatest, missionDefault, msProgress, missionPct, METRICS, MGRP, EXEC, NTS,
  SYSMAP, KNODES, KEDGES, KCOMPOUND, RESEARCH, TWIN, PILLARS, STREAKDEFS, ACHIEVEMENTS,
  COGTESTS, EFFECTS, PK, avgMet, lastMet, sleepDebt, trainLoad, energyTrend, execTrend,
  pearson, snapshotBioAge, cogNorm, normMet,
  energyCore, corePulse, celebrate, burst, sfx, adaptTheme, rollNumber, animateNetwork,
  holoBody, renderRail, calBreathe, jvToggle, jvSay, jvBrief, jvChips, bootSequence,
  fxAdd, fxDel, FX, CORES, SFX, JV, hydrateIco2, RMQ,
  monteCarlo, driverDist, mcRun, mcPaint, mcSchedule,
  emit, evLog, projectAt, rewindTo, rewindSummary, seedEvents, eventsOfType, eventsBetween,
  facts, factNow, factAsOf, factTimeline, SOURCES, bayes, confidence, dataSufficiency,
  seriesConsistency, ridgeSolve, zstats, tCDF, lgamma, causalEffects, decomposeChange,
  buildDesign, CAUSAL_VARS, OUTCOMES, graphNeighbours, graphPaths, graphReach, whatAffects,
  FSM, fsmState, allStates, actionSpace, scoreAction, decide, optimiseProtocol,
  solveSchedule, applySchedule, SLOT_ORDER, detectAnomalies, hypotheses, startExperiment,
  analyseExperiment, concludeExperiment, experimentPhase, SPECIALISTS, council, explain,
  CONCEPTS, semanticSearch, completeness, contradictions, questionsFor, researchGaps,
  crossRefs, libNotes, setLibNote, personalRefs, discoveries, jvAsk2,
  renderEngines, renderCausal, renderDecide, renderMC, renderHypo, renderCouncil,
  renderDiscover, bars, explainBlock,
  renderKnowledgeBase, kbOpen, kbBack, kbSetQuery, kbShowShared, kbHas,
  kbSetView, kbGraphReset, kbGraphFocusCompound,
  renderBodyExplorer, bxSelect, bxSelectGland, bxZoomCell,
  renderSimulations, simSetMode, simToggle, simNext, simPrev, simGoTo, simGraphReset
});

/* ── DOM wiring — everything that used to be scattered `$('#id').onclick=`
   statements at the tail of the monolithic script, now run once at boot. */
function wireChrome(){
  $('#mask').addEventListener('click', e => { if (e.target.id === 'mask') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  $('#btnAdd').onclick = () => openEdit();
  $('#btnAddTop').onclick = () => openEdit();
  $('#btnPrevDay').onclick = () => { UI.viewDate = addDays(UI.viewDate, -1); render(); };
  $('#btnNextDay').onclick = () => { UI.viewDate = addDays(UI.viewDate, 1); render(); };
  $('#btnToday').onclick = () => { UI.viewDate = today(); render(); };
  $('#btnStackAll').onclick = () => { UI.showArchived = !UI.showArchived; render(); };
  $('#libSearch').oninput = e => { UI.libQ = e.target.value; renderLib(); };
  $('#btnAddLab').onclick = () => openLab();
  $('#btnExport').onclick = exportJSON;
  $('#btnCsv').onclick = exportCSV;
  $('#btnPrint').onclick = printSheet;
  $('#btnImport').onclick = () => $('#fileIn').click();
  $('#fileIn').onchange = e => { if (e.target.files[0]) doImport(e.target.files[0]); };
  $('#btnCheckPair').onclick = () => {
    const opts = x => LIB.map(x2 => '<option value="' + x2.i + '">' + esc(x2.n) + '</option>').join('');
    modal('<div class="row" style="align-items:flex-start"><div style="flex:1"><h3>Check any two compounds</h3>' +
      '<div class="msub">Screen a pair from the library, whether or not they are in your stack</div></div>' +
      '<button class="mclose" aria-label="Close" onclick="closeModal()">' + ico('x') + '</button></div>' +
      '<div class="grid g2" style="gap:0 14px">' + ['a', 'b'].map(k => '<div class="field"><label>Compound ' + k.toUpperCase() + '</label>' +
        '<select id="c_' + k + '">' + opts() + '</select></div>').join('') + '</div>' +
      '<div class="row"><button class="btn pri" onclick="runPair()">Check</button><span class="sp"></span><button class="btn" onclick="closeModal()">Close</button></div>' +
      '<div id="c_out" style="margin-top:14px"></div>');
  };
  $('#btnWipe').onclick = () => {
    modal('<h3>Erase everything?</h3><div class="msub">This deletes your stack, logs, labs and journal from this browser permanently.</div>' +
      '<div class="disc">There is no undo and no cloud copy. Export a backup first if there is any chance you will want this data.</div>' +
      '<div class="row" style="margin-top:16px"><button class="btn" onclick="closeModal()">Keep my data</button><span class="sp"></span>' +
      '<button class="btn dgr" onclick="localStorage.removeItem(KEY);replaceStore(clone(DEFAULT));closeModal();render();toast(\'All local data erased\')">Erase everything</button></div>');
  };
  $('#calPrev').onclick = () => calShift(-1);
  $('#calNext').onclick = () => calShift(1);
  $('#calNow').onclick = () => { const d = new Date(); UI.calMonth = new Date(d.getFullYear(), d.getMonth(), 1); renderCal(); };
  $('#btnLogDay').onclick = () => go('log');
  $('#btnCogStart').onclick = () => cogStart();
  initCmdk();
}

function seedViews(){
  VIEWS.length = 0;
  [['mission','Mission Control','target'],['energy','Energy','zap'],['today','Today','today'],
   ['log','Journal','pen'],['cal','Calendar','calendar'],['rec',"What to fix next",'sparkles'],
   ['stack','Compounds','stack'],['ix','Interactions','alert'],['sim','Simulator','flask'],
   ['brain','Brain Network','body'],['sys','Body Systems','body'],['smap','Systems Map','grid'],
   ['know','Knowledge Graph','book'],['cog','Cognitive Battery','target'],['labs','Biomarkers','drop'],
   ['viz','Insights','chart'],['work','Work','chart'],['ach','Achievements','shield'],
   ['lib','Library','book'],['proto','Protocols','checks'],['set','Data & settings','settings'],
   ['methodology','Methodology','book'],['kb','Knowledge base','grid'],
   ['body3d','Body explorer','body'],['sims','Simulations','flask'],
   ['engines','Engines','grid'],['causal','Causal Inference','chart'],['decide','Decision Engine','target'],
   ['mc','Simulation','flask'],['hypo','Hypotheses','sparkles'],['council','Specialist Council','shield'],
   ['discover','Active Knowledge','sparkles']
  ].forEach(v => VIEWS.push(v));
}

function boot(){
  seedViews();
  wireChrome();
  initShell();

  S.mission = S.mission || missionDefault();
  S.metrics = S.metrics || {}; S.cog = S.cog || []; S.ach = S.ach || {}; S.twinD = S.twinD || {};
  achState(); snapshotBioAge();
  seedEvents();

  hydrateIcons();
  hydrateIco2();
  document.documentElement.setAttribute('data-theme', S.profile.theme || 'clash');
  $('#themeBtn').innerHTML = ico((S.profile.theme || 'dark') === 'dark' ? 'moon' : 'sun');
  if (!/Mac|iPhone|iPad/.test(navigator.platform || '')) $('#kHint').textContent = 'Ctrl K';

  adaptTheme();
  /* The clash world layer, payout particles and badge pops. Inert under
     dark and light, and self-removing when the theme changes away. */
  initClashFx();
  jvBuild();
  jvChips();
  bootSequence();
  setInterval(adaptTheme, 15 * 60 * 1000);

  // Deep knowledge base is a sibling file, loaded lazily and optionally —
  // the whole app works without it, so a failure here is never fatal.
  loadKnowledgeBase().then(ok => {
    const el = $('#n-kb'); if (el) el.textContent = ok ? kbCount() : '—';
    if (ok && UI.curView === 'kb') render();
  });

  if (!S.seen.welcome) {
    S.seen.welcome = 1; save();
    setTimeout(() => {
      modal('<div class="row" style="margin-bottom:14px"><div class="logo" style="width:40px;height:40px;border-radius:13px;background:var(--grad);display:grid;place-items:center;box-shadow:0 8px 22px -8px rgba(0,229,176,.7)">' + ico('logo', ' style="width:22px;height:22px;stroke:#04211b;stroke-width:2.1"') + '</div>' +
        '<div><h3 style="margin:0">Health OS</h3><div class="msub" style="margin:0">A local operating system for supplements, research compounds and prescriptions</div></div></div>' +
        '<div style="font-size:13px;color:var(--ink2);line-height:1.6">' +
        '<p style="margin-top:0">Everything you enter stays in this browser. Nothing is uploaded, and there is no account. That also means <b>clearing your browser data deletes it</b> — export a backup from Settings periodically.</p>' +
        '<p>It keeps your daily dose schedule and adherence, screens your whole stack for mechanism-level interactions, maps where those compounds act in the body, charts your biomarkers, and gives you a printable sheet to hand a pharmacist.</p></div>' +
        '<div class="disc" style="margin-top:14px"><b>This is not medical advice and cannot replace a clinician.</b> Dose figures are typical published ranges, not recommendations for you. The interaction engine is a curated rule set — it will produce false alarms and it will miss things. It has no knowledge of your labs, kidney or liver function, pregnancy status, genetics, or history. Never start, stop, or change a prescribed medicine based on anything in this app.</div>' +
        '<div class="row" style="margin-top:20px"><button class="btn pri" onclick="closeModal();go(\'proto\')">' + ico('checks') + 'Start from a protocol</button>' +
        '<button class="btn" onclick="closeModal();openEdit()">' + ico('plus') + 'Add my first compound</button>' +
        '<span class="sp"></span><button class="btn" onclick="closeModal()">Look around</button></div>' +
        '<div class="hint" style="margin-top:14px;text-align:center">Press <span class="kbd">⌘K</span> anywhere to search all 372 monographs, jump between views, or run an action.</div>');
    }, 450);
  }

  go(HOME);
  render();
}

boot();
