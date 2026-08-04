/* ==========================================================================
   ═══ ENGINE VIEWS ═══
   ========================================================================== */
import { S, UI, esc, $, active, today, SLOTS, daysBetween } from '../../state/store.js';
import { TWIN } from '../../engine/goal-layer.js';
import { PROTO } from './editor-labs-journal.js';
import { evLog, projectAt, rewindSummary, eventsOfType, seedEvents } from '../../state/events.js';
import { facts, factNow, factAsOf, factTimeline, SOURCES } from '../../state/facts.js';
import { bayes, confidence, dataSufficiency, seriesConsistency, ridgeSolve, zstats, tCDF, lgamma } from '../../engine/stats.js';
import { causalEffects, decomposeChange, buildDesign, CAUSAL_VARS, OUTCOMES } from '../../engine/causal.js';
import { graphNeighbours, graphPaths, graphReach, whatAffects } from '../../engine/knowledge-graph-reasoning.js';
import { FSM, fsmState, allStates } from '../../engine/fsm.js';
import { actionSpace, scoreAction, decide, optimiseProtocol, SLOT_ORDER, scheduleConstraints, solveSchedule, applySchedule } from '../../engine/decision.js';
import { monteCarlo, monteCarloAsync, driverDist, gauss, mcKernel, mcSummarise } from '../../engine/montecarlo.js';
import { detectAnomalies, HYPOTHESES, hypotheses } from '../../engine/hypothesis.js';
import { startExperiment, experimentPhase, analyseExperiment, concludeExperiment } from '../../engine/experiment.js';
import { SPECIALISTS, council, explain } from '../../engine/council.js';
import { discoveries } from '../../engine/knowledge.js';
import { ico } from '../icons.js';
import { svg, lineSVG, withSkeleton } from '../charts.js';
import { jvToggle, jvSay } from '../fx.js';

export function bars(dims){return dims.map(d=>{
  const col=d.v>=70?'var(--ok)':d.v>=45?'var(--electric)':d.v>=25?'var(--warn)':'var(--high)';
  return '<div class="drv"><span style="min-width:150px">'+esc(d.n)+'</span>'+
    '<div class="track" style="flex:1"><i style="width:'+d.v+'%;background:'+col+'"></i></div>'+
    '<b class="num" style="min-width:36px;text-align:right;color:'+col+'">'+d.v+'</b></div>'}).join('')}
export function confBadge(c){
  if(!c)return '';
  const col=c.score>=70?'var(--ok)':c.score>=45?'var(--electric)':'var(--warn)';
  return '<span class="tag" style="color:'+col+';border-color:'+col+'44">confidence '+c.score+'%</span>'}
export function explainBlock(E){
  if(!E)return '';
  const sec=(t,items,cls)=>items&&items.length?'<div class="lbl2" style="margin-top:14px">'+t+'</div>'+
    '<ul class="xlist'+(cls?' '+cls:'')+'">'+items.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ul>':'';
  return '<div class="xbox">'+
    (E.why?'<div class="lbl2">Why</div><p class="xwhy">'+esc(E.why)+'</p>':'')+
    (E.confidence?'<div class="row" style="margin:12px 0">'+confBadge(E.confidence)+
      (E.confidence.missing.length?'<span class="tag" style="color:var(--warn);border-color:var(--warn)44">missing: '+
        esc(E.confidence.missing.join(', '))+'</span>':'')+'</div>':'')+
    sec('Evidence',E.evidence)+sec('Assumptions',E.assumptions,'warn')+
    sec('Alternatives considered',E.alternatives)+sec('Unknowns',E.unknowns,'warn')+'</div>'}

/* ── ENGINES OVERVIEW ─────────────────────────────────────────────── */
export function renderEngines(){
  const st=allStates();
  $('#engStates').innerHTML=st.map(s=>
    '<div class="fsm"><div class="row" style="gap:9px;margin-bottom:8px">'+
    '<span class="fdot" style="background:'+s.colour+'"></span><b>'+esc(s.name)+'</b>'+
    '<span class="tag" style="color:'+s.colour+';border-color:'+s.colour+'55">'+esc(s.label)+'</span>'+
    '<span class="sp"></span><span class="hint" style="margin:0">since '+esc(s.since||today())+'</span></div>'+
    '<div class="fdesc">'+esc(s.desc)+'</div>'+
    '<div class="hint" style="margin-top:7px">'+s.why.map(esc).join(' · ')+'</div>'+
    '<div class="row" style="margin-top:9px"><span class="hint" style="margin:0">can move to</span>'+
    s.next.map(n=>'<span class="tag">'+esc(n)+'</span>').join('')+
    '<span class="sp"></span>'+confBadge({score:s.conf})+'</div></div>').join('');
  const L=evLog();
  const byType={};L.forEach(e=>byType[e.type]=(byType[e.type]||0)+1);
  $('#engEvents').innerHTML=
    '<div class="grid g3" style="gap:10px;margin-bottom:14px">'+
    [['Events recorded',L.length],['Event types',Object.keys(byType).length],
     ['First event',L.length?L[0].d:'—']].map(([k,v])=>
      '<div class="stat" style="animation:none"><div class="k">'+k+'</div><div class="v">'+v+'</div></div>').join('')+'</div>'+
    '<div class="lbl2">Recent</div>'+
    L.slice(-14).reverse().map(e=>'<div class="evrow"><span class="etype">'+esc(e.type)+'</span>'+
      '<span class="hint" style="margin:0;flex:1">'+esc(JSON.stringify(e.p).slice(0,80))+'</span>'+
      '<span class="num" style="font-size:11px;color:var(--ink-3)">'+esc(e.d)+'</span></div>').join('')+
    '<div class="hint" style="margin-top:12px">Nothing is overwritten. Every state above is a projection of this log, so any past day can be reconstructed exactly.</div>';
  const rw=rewindSummary(21);
  $('#engRewind').innerHTML=rw.length?
    '<div class="rwrail">'+rw.map(r=>'<div class="rwday" onclick="rewindTo(\''+r.d+'\')" title="'+r.d+'">'+
      '<div class="rwbar" style="height:'+Math.min(100,r.n*9)+'%"></div>'+
      '<div class="rwlbl">'+r.d.slice(8)+'</div></div>').join('')+'</div>'+
    '<div id="rwOut" class="hint" style="margin-top:12px">Click any day to reconstruct the stack as it was.</div>'
    :'<div class="empty" style="padding:20px">No events in the last three weeks.</div>';
  const F=['TSH','Ferritin','25(OH)D','hrv','sleepH','vo2'].map(k=>({k,tl:factTimeline(k)})).filter(x=>x.tl.length);
  $('#engFacts').innerHTML=F.length?F.map(x=>
    '<div style="margin-bottom:16px"><div class="row" style="margin-bottom:6px"><b style="font-size:13px">'+esc(x.k)+'</b>'+
    '<span class="sp"></span><span class="hint" style="margin:0">'+x.tl.length+' fact'+(x.tl.length>1?'s':'')+'</span></div>'+
    x.tl.slice(-4).map(f=>'<div class="factrow"><span class="num" style="color:var(--brand)">'+f.v+' '+esc(f.unit||'')+'</span>'+
      '<span class="hint" style="margin:0;flex:1">valid '+esc(f.from)+' → '+esc(f.until)+' · '+f.span+' days</span>'+
      '<span class="tag">'+esc(SOURCES[f.src].n)+'</span>'+
      '<span class="tag acc">'+Math.round(f.conf*100)+'%</span></div>').join('')+'</div>').join('')+
    '<div class="hint">Every value carries when it was true, where it came from and how much to trust it. Confidence decays with age, which is why a two-year-old lab result does not get the same weight as last week\'s.</div>'
    :'<div class="empty" style="padding:20px">Log biomarkers or metrics and the temporal store fills in.</div>';
}
export function rewindTo(d){
  const p=projectAt(d);
  $('#rwOut').innerHTML='<b style="color:var(--ink)">'+esc(d)+'</b> — reconstructed from '+p.events+
    ' events: <b>'+p.list.length+'</b> active compounds'+
    (p.list.length?' ('+p.list.slice(0,6).map(x=>esc(x.name)).join(', ')+(p.list.length>6?'…':'')+')':'')+
    ', '+p.labs.length+' lab results, '+Object.keys(p.metrics).length+' days of metrics.'}

/* ── CAUSAL ───────────────────────────────────────────────────────── */

export function renderCausal(){
  $('#cauPick').innerHTML='<div class="pills">'+Object.keys(OUTCOMES).map(k=>
    '<span class="pill'+(UI.causalOutcome===k?' on':'')+'" onclick="UI.causalOutcome=\''+k+'\';renderCausal()">'+
    esc(OUTCOMES[k].n)+'</span>').join('')+'</div>';
  withSkeleton('cauOut',()=>renderCausalOut());
}
function renderCausalOut(){
  const c=causalEffects(UI.causalOutcome,180);
  if(!c.ok){$('#cauOut').innerHTML='<div class="empty"><div class="big">'+ico('chart')+'</div>'+
    '<b>Not enough overlapping data</b>'+esc(c.reason)+
    '<div class="quote">The engine refuses to report an estimate it cannot support. That is the feature, not a limitation.</div></div>';
    $('#cauExplain').innerHTML='';return}
  const max=Math.max(...c.effects.map(e=>Math.abs(e.beta)))||1;
  $('#cauOut').innerHTML=
    '<div class="row" style="margin-bottom:16px"><span class="tag acc">'+c.n+' complete days</span>'+
    '<span class="tag">'+c.p+' drivers adjusted simultaneously</span>'+
    '<span class="tag'+(c.r2>=40?' acc':'')+'">explains '+c.r2+'% of variance</span></div>'+
    c.effects.map(e=>{
      const w=Math.abs(e.beta)/max*100,pos=e.beta>0;
      return '<div class="cauRow"><span class="cn">'+esc(e.n)+(e.lag?' <span class="hint" style="margin:0">(prior day)</span>':'')+'</span>'+
      '<div class="cbarwrap"><div class="cbar '+(pos?'pos':'neg')+'" style="width:'+w/2+'%"></div></div>'+
      '<span class="ceff num">'+(e.perUnit>0?'+':'')+e.perUnit+'<span class="cu"> / '+esc(e.unit)+'</span></span>'+
      '<span class="tag'+(e.sig?' acc':'')+'">'+(e.sig?'p='+e.p:'n.s.')+'</span>'+
      '<span class="tag">'+esc(e.dLabel)+'</span>'+
      '<span class="tag">'+e.share+'% of total</span></div>'}).join('')+
    '<div class="hint" style="margin-top:14px">Bars show standardised effect size so drivers are comparable; the number beside each is the change in '+
    esc(OUTCOMES[UI.causalOutcome].n.toLowerCase())+' per one natural unit of that driver, holding the others fixed. The tag beside the p-value labels the standardised effect size using Cohen’s rough convention (negligible / small / medium / large).</div>'+
    (c.multipleComparisons&&c.multipleComparisons.note?'<div class="disc" style="margin-top:10px"><b>Multiple comparisons.</b> '+esc(c.multipleComparisons.note)+'</div>':'')+
    (c.collinear.length?'<div class="lbl2" style="margin-top:16px">Drivers the model cannot separate</div>'+
      c.collinear.map(x=>'<div class="drv"><span>'+esc(x.a)+' &amp; '+esc(x.b)+'</span><span class="sp"></span>'+
      '<b class="num" style="color:var(--warn)">r = '+x.r+'</b></div>').join('')+
      '<div class="hint" style="margin-top:8px">These move together in your data, so the credit for their shared effect is split between them. '+
      'Neither ranking is meaningful on its own until you vary one without the other — which is exactly what an experiment does.</div>':'')+
    '<div class="disc" style="margin-top:14px"><b>Adjusted association, not proof of cause.</b> '+esc(c.caveat)+'</div>';
  const dec=decomposeChange(UI.causalOutcome,28,28);
  $('#cauDecomp').innerHTML=dec.ok&&dec.observed!=null?
    '<div class="row" style="margin-bottom:12px"><b class="num" style="font-size:26px;color:'+(dec.observed>=0?'var(--ok)':'var(--high)')+'">'+
    (dec.observed>0?'+':'')+dec.observed+'</b><span style="color:var(--ink-3)">point change in the last 28 days vs the 28 before</span></div>'+
    dec.parts.filter(p=>Math.abs(p.contribution)>=.2).map(p=>
      '<div class="drv"><span>'+esc(p.n)+' '+(p.delta>0?'+':'')+p.delta+' '+esc(p.unit)+'</span><span class="sp"></span>'+
      '<b class="num" style="color:'+(p.contribution>0?'var(--ok)':'var(--high)')+'">'+
      (p.contribution>0?'+':'')+p.contribution+'</b></div>').join('')+
    '<div class="drv" style="border-top:1px solid var(--line-2);margin-top:6px;padding-top:10px">'+
    '<span><b>Unexplained</b></span><span class="sp"></span><b class="num" style="color:var(--ink-3)">'+
    (dec.unexplained>0?'+':'')+dec.unexplained+'</b></div>'+
    '<div class="hint" style="margin-top:10px">This is the decomposition you asked for: how much of the change came from each driver rather than which correlated with it.</div>'
    :'<div class="empty" style="padding:20px">Two 28-day windows of data are needed to decompose a change.</div>';
  $('#cauExplain').innerHTML=explainBlock(explain('causal',c));
}

/* ── DECISION ─────────────────────────────────────────────────────── */
export function renderDecide(){
  const d=decide();
  $('#decGoal').innerHTML='<div class="row"><span class="lbl2" style="margin:0">Goal</span>'+
    '<span class="tag acc">'+esc((S.mission&&S.mission.statement)||'Maximise energy')+'</span>'+
    '<span class="sp"></span><span class="tag">'+d.considered+' actions evaluated</span></div>'+
    (d.constraints.length?'<div class="lbl2" style="margin-top:14px">Constraints binding right now</div>'+
      '<ul class="xlist warn">'+d.constraints.map(c=>'<li>'+esc(c)+'</li>').join('')+'</ul>':'');
  const b=d.best;
  $('#decBest').innerHTML=b?
    '<div class="bestAct"><div class="lbl2">Chosen action</div>'+
    '<div class="ba">'+esc(b.n)+'</div>'+
    '<div class="bwhy">'+esc(b.why)+'</div>'+
    '<div class="how">'+ico('arrow')+'<span>'+esc(b.how)+'</span></div>'+
    '<div class="row" style="margin-top:14px">'+
    '<span class="tag acc">utility '+b.utility+'</span><span class="tag">gain '+b.gain+'</span>'+
    '<span class="tag">risk '+b.risk+'</span><span class="tag">'+b.time+' min/wk</span>'+
    '<span class="tag">shows in ~'+b.lag+' d</span></div></div>'+
    explainBlock(explain('action',b))
    :'<div class="empty">No action scored positively.</div>';
  $('#decRanked').innerHTML='<table><thead><tr><th>Action</th><th>Area</th><th style="text-align:right">Utility</th>'+
    '<th style="text-align:right">Gain</th><th style="text-align:right">Risk</th><th style="text-align:right">Lag</th></tr></thead><tbody>'+
    d.ranked.map(a=>'<tr><td style="font-weight:520">'+esc(a.n)+'</td><td><span class="tag">'+esc(a.area)+'</span></td>'+
    '<td style="text-align:right" class="num"><b>'+a.utility+'</b></td><td style="text-align:right" class="num">'+a.gain+'</td>'+
    '<td style="text-align:right" class="num">'+a.risk+'</td><td style="text-align:right" class="num">'+a.lag+'d</td></tr>').join('')+
    '</tbody></table>'+(d.rejected.length?'<div class="lbl2" style="margin-top:14px">Rejected</div>'+
    d.rejected.map(r=>'<div class="drv"><span>'+esc(r.n)+'</span><span class="sp"></span>'+
      '<span class="hint" style="margin:0">'+esc(r.why)+'</span></div>').join(''):'');
  const o=optimiseProtocol();
  $('#decOpt').innerHTML=
    '<div class="row" style="margin-bottom:12px"><span class="tag">risk budget '+o.used.risk+'/'+o.budget.riskBudget+'</span>'+
    '<span class="tag">time '+o.used.time+'/'+o.budget.timeBudget+' min per week</span>'+
    '<span class="tag">cost '+o.used.cost+'/'+o.budget.costBudget+'</span></div>'+
    (o.chosen.length?o.chosen.map((a,i)=>'<div class="rec"><div class="row" style="gap:10px">'+
      '<span class="rank">'+(i+1)+'</span><div style="flex:1"><b>'+esc(a.n)+'</b>'+
      '<div class="why">'+esc(a.why)+'</div></div><span class="tag acc">+'+a.gain+'</span></div></div>').join('')
      :'<div class="empty" style="padding:20px">No combination fits inside the budgets.</div>')+
    '<div class="lbl2" style="margin-top:16px">Projected if all are held</div>'+
    '<div class="row"><b class="num" style="font-size:30px;color:var(--ok)">'+o.projected.overall+'</b>'+
    '<span style="color:var(--ink-3)">energy, from '+o.projected.base+' now</span></div>'+
    '<div class="hint" style="margin-top:8px">Greedy forward selection with diminishing returns inside each area, constrained by risk, time and cost. It stops when no remaining action improves the objective without breaking a budget.</div>';
  const s=solveSchedule();
  $('#decSched').innerHTML=
    '<div class="row" style="margin-bottom:12px"><span class="tag'+(s.violations.length?'':' acc')+'">'+
    s.satisfied+'/'+s.total+' constraints satisfied</span>'+
    (s.changed.length?'<span class="tag">'+s.changed.length+' item(s) would move</span>':'<span class="tag acc">already optimal</span>')+
    '<span class="sp"></span>'+(s.changed.length?'<button class="btn sm pri" onclick="applySchedule();toast(\'Schedule applied\');render()">Apply</button>':'')+'</div>'+
    '<div class="schedGrid">'+SLOT_ORDER.map(k=>{const n=(SLOTS.find(x=>x.k===k)||{}).n||k;
      return '<div class="schedCol"><div class="sh">'+esc(n)+'<span>'+esc(S.slots[k]||'')+'</span></div>'+
        (s.slots[k].length?s.slots[k].map(x=>'<div class="schedItem">'+esc(x.name)+'</div>').join(''):'<div class="hint" style="margin:0">empty</div>')+
        '</div>'}).join('')+'</div>'+
    (s.notes.length?'<div class="lbl2" style="margin-top:14px">Solver notes</div><ul class="xlist">'+
      s.notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul>':'')+
    (s.violations.length?'<div class="lbl2" style="margin-top:14px">Unsatisfiable</div><ul class="xlist warn">'+
      s.violations.map(v=>'<li>'+esc(v.n)+'</li>').join('')+'</ul>':'')+
    '<div class="lbl2" style="margin-top:14px">Constraints</div><ul class="xlist">'+
      s.constraints.map(c=>'<li>'+esc(c.n)+(c.hard?'':' <span class="hint">(soft)</span>')+'</li>').join('')+'</ul>';
}

/* ── SIMULATION ─────────────────────────────────────────────────── */
let mcJob=null,mcTimer=null;
export function renderMC(){
  const host=$('#mcSliders'); if(!host)return;
  // Sliders are built once. Rebuilding them on every render destroyed the
  // element being dragged, which is why dragging felt dead.
  if(!UI.mcBuilt||!host.querySelector('input[type=range]')){
    host.innerHTML=TWIN.slice(0,6).map(t=>{
      const d=UI.mcDeltas[t.k]||0;
      return '<div class="twrow"><div class="row" style="margin-bottom:5px"><span class="tn">'+esc(t.n)+'</span>'+
        '<span class="sp"></span><b class="num mcv" id="mcv_'+t.k+'" style="color:'+(d>0?'var(--ok)':d<0?'var(--high)':'var(--ink-3)')+'">'+
        (d>0?'+':'')+d+' '+esc(t.u)+'</b></div>'+
        '<input type="range" id="mcr_'+t.k+'" data-k="'+t.k+'" data-u="'+esc(t.u)+'" min="'+t.rng[0]+'" max="'+t.rng[1]+
        '" step="'+t.step+'" value="'+d+'"></div>'}).join('')+
      '<div class="row" style="margin-top:12px;gap:8px">'+
      '<button class="btn sm" id="mcReset">Reset</button>'+
      '<span class="sp"></span>'+
      '<select id="mcRunSel" style="width:130px">'+
        [5000,20000,60000,200000].map(n=>'<option value="'+n+'"'+(n===UI.mcRuns?' selected':'')+'>'+
          n.toLocaleString()+' runs</option>').join('')+'</select></div>'+
      '<div class="mcprog" id="mcProg"><i></i></div>';
    host.querySelectorAll('input[type=range]').forEach(el=>{
      const upd=()=>{const k=el.dataset.k,v=+el.value;UI.mcDeltas[k]=v;
        const lab=$('#mcv_'+k);
        if(lab){lab.textContent=(v>0?'+':'')+v+' '+el.dataset.u;
          lab.style.color=v>0?'var(--ok)':v<0?'var(--high)':'var(--ink-3)'}};
      // label tracks the thumb instantly; the simulation waits until you stop
      el.addEventListener('input',()=>{upd();mcSchedule(220)});
      el.addEventListener('change',()=>{upd();mcSchedule(0)})});
    $('#mcReset').onclick=()=>{UI.mcDeltas={};UI.mcBuilt=false;renderMC()};
    $('#mcRunSel').onchange=e=>{UI.mcRuns=+e.target.value;mcSchedule(0)};
    UI.mcBuilt=true}
  const out=$('#mcOut');
  if(out&&!out.dataset.ready)
    out.innerHTML='<div class="sk b"></div><div class="sk t"></div><div class="sk s"></div>';
  mcSchedule(0);
}
export function mcSchedule(delay){
  clearTimeout(mcTimer);
  mcTimer=setTimeout(()=>mcRun(),delay||0)}
export function mcRun(){
  if(mcJob&&mcJob.cancel)mcJob.cancel();          // supersede any in-flight run
  const prog=$('#mcProg'); if(prog)prog.classList.add('on');
  const out=$('#mcOut');
  if(out&&!out.dataset.ready)
    out.innerHTML='<div class="sk b"></div><div class="sk t"></div><div class="sk s"></div>';
  const t0=Date.now();
  const job=monteCarloAsync(UI.mcDeltas,UI.mcRuns,p=>{
    const bar=prog&&prog.firstElementChild; if(bar)bar.style.width=Math.round(p*100)+'%'});
  mcJob=job;
  job.then(r=>{
    if(!r)return;                                   // cancelled
    if(prog){prog.classList.remove('on');const bar=prog.firstElementChild;if(bar)bar.style.width='0%'}
    mcPaint(r,Date.now()-t0)});
}
export function mcPaint(r,ms){
  const out=$('#mcOut'); if(!out)return;
  out.dataset.ready='1';
  const W=440,H=180,pad=30;
  const mx=Math.max(...r.hist.bins)||1;
  const bw=(W-pad*2)/r.hist.bins.length;
  let svgIn='';
  r.hist.bins.forEach((b,i)=>{const h=(H-46)*b/mx;
    svgIn+='<rect x="'+(pad+i*bw)+'" y="'+(H-30-h)+'" width="'+(bw-1.5)+'" height="'+h+
      '" rx="2" fill="var(--brand)" opacity="'+(0.35+0.6*b/mx)+'" class="bar-anim" style="animation-delay:'+(i*.012)+'s"/>'});
  const xAt=v=>pad+((v-r.hist.lo)/((r.hist.hi-r.hist.lo)||1))*(W-pad*2);
  svgIn+='<line x1="'+xAt(r.base)+'" y1="12" x2="'+xAt(r.base)+'" y2="'+(H-30)+'" stroke="var(--ink-3)" stroke-dasharray="4 4"/>'+
    '<text x="'+xAt(r.base)+'" y="9" text-anchor="middle" class="lbl">now</text>'+
    '<line x1="'+xAt(r.median)+'" y1="12" x2="'+xAt(r.median)+'" y2="'+(H-30)+'" stroke="var(--brand)" stroke-width="2"/>'+
    '<text x="'+xAt(r.median)+'" y="9" text-anchor="middle" class="lbl" style="fill:var(--brand)">median</text>'+
    '<text x="'+pad+'" y="'+(H-12)+'" class="lbl">'+r.hist.lo+'</text>'+
    '<text x="'+(W-pad)+'" y="'+(H-12)+'" text-anchor="end" class="lbl">'+r.hist.hi+'</text>';
  out.innerHTML=svg('0 0 '+W+' '+H,svgIn)+
    '<div class="grid g4" style="gap:10px;margin-top:14px">'+
    [['Median',r.median],['90% interval',r.p05+'–'+r.p95],['Chance of improving',r.pBetter+'%'],
     ['Standard deviation',r.sd]].map(([k,v])=>
      '<div class="stat" style="animation:none"><div class="k">'+k+'</div><div class="v" style="font-size:22px">'+v+'</div></div>').join('')+'</div>'+
    '<div class="row" style="margin-top:12px"><span class="tag acc">'+r.runs.toLocaleString()+' simulations in '+ms+' ms</span>'+
    '<span class="tag">p25 '+r.p25+'</span><span class="tag">p75 '+r.p75+'</span>'+
    (r.pWorse>10?'<span class="tag" style="color:var(--high);border-color:var(--high)55">'+r.pWorse+'% chance it gets worse</span>':'')+
    (r.uncertain.length?'<span class="tag" style="color:var(--warn);border-color:var(--warn)55">no history for '+esc(r.uncertain.join(', '))+'</span>':'')+'</div>'+
    '<div class="disc" style="margin-top:14px"><b>What the spread means.</b> '+esc(r.caveat)+'</div>';
}

/* ── HYPOTHESES & EXPERIMENTS ─────────────────────────────────────── */
export function renderHypo(){
  const H=hypotheses();
  $('#hypList').innerHTML=H.length?H.map((h,i)=>
    '<div class="hyp"><div class="row" style="gap:10px;align-items:flex-start">'+
    '<span class="hprob num">'+h.prob+'%</span><div style="flex:1">'+
    '<b style="font-size:14.5px;letter-spacing:-.02em">'+esc(h.t)+'</b>'+
    '<p class="hexp">'+esc(h.explain)+'</p>'+
    '<div class="grid g2" style="gap:12px;margin-top:12px">'+
    '<div><div class="lbl2">Evidence for</div><ul class="xlist ok">'+h.evidence.map(e=>'<li>'+esc(e)+'</li>').join('')+'</ul></div>'+
    '<div><div class="lbl2">Evidence against</div><ul class="xlist warn">'+h.counter.map(e=>'<li>'+esc(e)+'</li>').join('')+'</ul></div>'+
    '</div>'+
    '<div class="expbox"><div class="lbl2">Experiment that would settle it</div>'+
    '<div class="row" style="gap:8px;margin-top:6px"><b>'+esc(h.experiment.n)+'</b>'+
    '<span class="tag">'+esc(h.experiment.design)+'</span><span class="tag">'+h.experiment.days+' days</span>'+
    '<span class="sp"></span><button class="btn sm pri" onclick="startExperiment('+JSON.stringify(h).replace(/"/g,'&quot;')+');toast(\'Experiment started\');render()">Start</button></div>'+
    '<div class="hint" style="margin-top:6px">Intervention: '+esc(h.experiment.arm)+' · Control: '+esc(h.experiment.ctrl)+
    ' · Outcome: '+esc((OUTCOMES[h.experiment.measure]||{n:h.experiment.measure}).n)+'</div></div>'+
    '<div class="row" style="margin-top:10px">'+confBadge(h.confidence)+'</div>'+
    '</div></div></div>').join('')
    :'<div class="empty"><div class="big">'+ico('sparkles')+'</div><b>No anomalies detected yet</b>'+
     'The hypothesis engine watches for patterns in your own data and proposes explanations. It needs a few weeks of logging before it has anything to say.'+
     '<div class="quote">A hypothesis you never test is just an opinion with better vocabulary.</div></div>';
  const E=S.experiments||[];
  $('#expList').innerHTML=E.length?E.slice().reverse().map(e=>{
    const a=analyseExperiment(e),elapsed=daysBetween(e.start,today());
    return '<div class="exp'+(e.status==='concluded'?' done':'')+'">'+
      '<div class="row" style="gap:9px"><b>'+esc(e.n)+'</b>'+
      '<span class="tag'+(e.status==='running'?' acc':'')+'">'+e.status+'</span>'+
      '<span class="tag">'+esc(e.design)+'</span><span class="sp"></span>'+
      '<span class="hint" style="margin:0">day '+Math.min(elapsed,e.days)+' of '+e.days+'</span></div>'+
      '<div class="track" style="margin:10px 0"><i style="width:'+Math.min(100,elapsed/e.days*100)+'%"></i></div>'+
      '<div class="hint">Testing: '+esc(e.hypothesis)+'</div>'+
      (a.ok?'<div class="row" style="margin-top:10px;gap:8px">'+
        '<span class="tag">A '+Math.round(a.A.mu)+' (n='+a.A.n+')</span>'+
        '<span class="tag">B '+Math.round(a.B.mu)+' (n='+a.B.n+')</span>'+
        '<span class="tag'+(a.sig?' acc':'')+'">diff '+(a.diff>0?'+':'')+a.diff+'</span>'+
        '<span class="tag">95% CI '+a.ci[0]+' to '+a.ci[1]+'</span>'+
        '<span class="tag'+(a.sig?' acc':'')+'">p='+a.p+'</span>'+
        '<span class="tag">d='+a.d+' ('+esc(a.dLabel)+')</span></div>'+
        '<div class="hint" style="margin-top:8px"><b style="color:var(--ink)">'+esc(a.verdict)+'.</b> '+esc(a.power)+'</div>'
        :'<div class="hint" style="margin-top:8px">'+esc(a.need||'')+' (A: '+a.A+' days, B: '+a.B+' days)</div>')+
      (e.status==='running'?'<div class="row" style="margin-top:10px">'+
        '<span class="tag">today is phase '+experimentPhase(e,today())+'</span>'+
        '<span class="sp"></span><button class="btn sm" onclick="concludeExperiment(\''+e.id+'\');render()">Conclude</button></div>':'')+
      '</div>'}).join('')
    :'<div class="empty" style="padding:26px">No experiments yet. Start one from a hypothesis above.</div>';
  const K=S.knowledge||[];
  $('#expKnow').innerHTML=K.length?K.slice().reverse().map(k=>
    '<div class="drv"><span><b style="color:var(--ink)">'+esc(k.claim)+'</b><br><span class="hint" style="margin:0">'+esc(k.detail)+'</span></span>'+
    '<span class="sp"></span><span class="tag'+(k.outcome==='supported'?' acc':'')+'">'+esc(k.outcome)+'</span></div>').join('')
    :'<div class="hint" style="margin:0">Concluded experiments are written here as durable knowledge about you specifically.</div>';
}

/* ── COUNCIL ──────────────────────────────────────────────────────── */
export function renderCouncil(){
  const c=council();
  $('#cnConsensus').innerHTML=c.consensus.map(g=>
    '<div class="cons '+g.sev+'"><div class="row" style="gap:9px;margin-bottom:8px">'+
    '<b>'+esc(g.topic)+'</b><span class="tag'+(g.agreement>=60?' acc':'')+'">'+g.voices.length+
    ' of '+SPECIALISTS.length+' agree</span>'+
    '<span class="sp"></span><span class="tag">weight '+g.weight+'</span></div>'+
    '<div class="row" style="gap:6px;margin-bottom:10px">'+g.voices.map(v=>'<span class="tag">'+esc(v)+'</span>').join('')+'</div>'+
    g.items.slice(0,2).map(i=>'<div class="cfind"><b>'+esc(i.t)+'</b><div class="cd">'+esc(i.d)+'</div>'+
      '<div class="how">'+ico('arrow')+'<span>'+esc(i.act)+'</span></div></div>').join('')+
    '</div>').join('')||'<div class="empty">The council has nothing to report yet.</div>';
  $('#cnPanel').innerHTML=c.reports.map(r=>
    '<div class="spec"><div class="row" style="gap:10px">'+
    '<span class="sic" style="color:'+r.c+'">'+ico(r.ic)+'</span>'+
    '<div style="flex:1"><b>'+esc(r.n)+'</b><div class="hint" style="margin:2px 0 0">'+esc(r.lens)+'</div></div>'+
    '<span class="tag">'+r.findings.length+' finding'+(r.findings.length===1?'':'s')+'</span></div>'+
    (r.findings.length?'<div style="margin-top:12px">'+r.findings.slice(0,3).map(f=>
      '<div class="cfind '+f.s+'"><b>'+esc(f.t)+'</b><div class="cd">'+esc(f.d)+'</div>'+
      '<div class="how">'+ico('arrow')+'<span>'+esc(f.act)+'</span></div></div>').join('')+'</div>'
      :'<div class="hint" style="margin-top:10px">Nothing in my domain looks wrong.</div>')+
    '<div class="blind">Blind spot: '+esc(r.blind)+'</div></div>').join('');
  $('#cnDisagree').innerHTML=(c.disagreements.length?c.disagreements.map(d=>
    '<div class="drv"><span>'+esc(d.t)+'</span></div>').join('')
    :'<div class="hint" style="margin:0">No material disagreement between specialists on the current data.</div>')+
    '<div class="disc" style="margin-top:14px"><b>What these are.</b> '+esc(c.note)+'</div>';
}

/* ── DISCOVERIES ──────────────────────────────────────────────────── */
export function renderDiscover(){
  const D=discoveries();
  $('#dscList').innerHTML=D.length?D.map((d,i)=>
    '<div class="dsc" style="animation-delay:'+(i*.06)+'s"><div class="row" style="gap:10px;align-items:flex-start">'+
    '<span class="dic '+d.k+'">'+ico(d.k==='conflict'?'alert':d.k==='support'?'check':d.k==='hypothesis'?'sparkles':
      d.k==='gap'?'drop':d.k==='state'?'shield':'grid')+'</span>'+
    '<div style="flex:1"><b>'+esc(d.t)+'</b><div class="cd">'+esc(d.d)+'</div>'+
    (d.act?'<button class="btn sm" style="margin-top:9px" onclick="'+esc(d.act.fn).replace(/&#39;/g,"'")+'">'+esc(d.act.label)+'</button>':'')+
    '</div></div></div>').join('')
    :'<div class="empty"><div class="big">'+ico('sparkles')+'</div><b>Nothing new found today</b>'+
     'The engine re-examines your library, stack and data every time you open this. It reports only when it finds something you did not ask about.</div>';
  $('#dscCount').textContent=D.length?D.length+' new connection'+(D.length>1?'s':'')+' discovered':'no new connections today';
}

/* ── JARVIS asks the reasoning engines directly ──────────────────────── */
export async function jvAsk2(k){
  jvToggle(true);
  if(k==='decide'){
    const d=decide();
    await jvSay('Evaluating '+d.considered+' possible actions against your constraints.',null,420);
    if(d.constraints.length)await jvSay('<div class="jt">Binding constraints</div><div class="jb">'+
      d.constraints.slice(0,2).map(esc).join('<br>')+'</div>','card');
    if(d.best)await jvSay('<div class="jt">Decision · utility '+d.best.utility+'</div><div class="jb"><b>'+
      esc(d.best.n)+'</b><br>'+esc(d.best.how)+'</div>','glow');
    await jvSay('Full reasoning, alternatives and the rejected options are in the Decision Engine.','card');
  } else if(k==='cause'){
    const c=causalEffects('energy',180);
    if(!c.ok)await jvSay('<div class="jt">Not yet</div><div class="jb">'+esc(c.reason)+'</div>','card');
    else{await jvSay('Fitting '+c.p+' drivers simultaneously across '+c.n+' days.',null,520);
      for(const e of c.effects.slice(0,3))
        await jvSay('<div class="jt">'+esc(e.n)+(e.sig?' · p='+e.p:' · not significant')+'</div><div class="jb">'+
          (e.perUnit>0?'+':'')+e.perUnit+' energy points per '+esc(e.unit)+', holding the others fixed. '+
          e.share+'% of the total explained effect.</div>',e.sig?'glow':'card',380);
      await jvSay('That is an adjusted association, not proof. The hypothesis engine can design the experiment that would settle it.','card')}
  } else if(k==='hypo'){
    const H=hypotheses();
    if(!H.length)await jvSay('No anomalies stand out yet. I need more logged days before I can suspect anything.','card');
    else{await jvSay('I have '+H.length+' working '+(H.length===1?'hypothesis':'hypotheses')+'.',null,420);
      for(const h of H.slice(0,2))
        await jvSay('<div class="jt">'+h.prob+'% likely</div><div class="jb"><b>'+esc(h.t)+'</b><br>'+
          esc(h.explain.slice(0,180))+'…</div>','glow',460);
      await jvSay('Each one comes with the counter-argument and the experiment that would settle it.','card')}
  } else {
    const D=discoveries();
    if(!D.length)await jvSay('Nothing new surfaced today.','card');
    else{await jvSay('I found '+D.length+' thing'+(D.length>1?'s':'')+' without being asked.',null,420);
      for(const d of D.slice(0,3))
        await jvSay('<div class="jt">'+esc(d.k)+'</div><div class="jb"><b>'+esc(d.t)+'</b><br>'+esc(d.d)+'</div>',
          d.k==='conflict'?'glow':'card',420)}
  }
}
