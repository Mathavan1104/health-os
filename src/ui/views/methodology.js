/* ==========================================================================
   METHODOLOGY
   Plain-language documentation of how the composite scores are computed.
   Every weight shown here is imported from the engine that computes the
   score, and every "today" trace is the live output of that same function —
   so this page cannot drift out of sync with what the app actually does.
   ========================================================================== */
import { S, esc, $, today } from '../../state/store.js';
import { energyModel, execScore, EXEC, ENERGY_WEIGHTS, bioAge } from '../../engine/goal-layer.js';
import { GAIN_WEIGHTS, DEFAULT_DECISION_WEIGHTS } from '../../engine/decision.js';

const pct=w=>Math.round(w*100)+'%';
const weightTable=(w,labels)=>'<table><tbody>'+Object.entries(w).map(([k,v])=>
  '<tr><td>'+esc(labels[k]||k)+'</td><td class="num">'+pct(v)+'</td></tr>').join('')+'</tbody></table>';

function whyTable(why){
  const order=['recovery','physical','mental','motivation'],names={recovery:'Recovery',physical:'Physical',mental:'Mental',motivation:'Motivation'};
  const rows=order.filter(k=>why[k]&&why[k].length);
  if(!rows.length)return '<div class="hint">No factors crossed the ±0.5 point threshold today.</div>';
  return rows.map(k=>'<div class="lbl2" style="margin-top:10px">'+names[k]+'</div>'+
    why[k].map(f=>'<div class="drv"><span>'+esc(f.label)+'</span><span class="sp"></span>'+
      '<b class="num" style="color:'+(f.delta>=0?'var(--ok)':'var(--high)')+'">'+(f.delta>0?'+':'')+f.delta+'</b></div>').join('')
  ).join('');
}

export function renderMethodology(){
  const el=$('#methoBody'); if(!el)return;
  const e=energyModel();
  const ex=execScore();
  const b=bioAge();
  const l=S.log[today()]||{};

  el.innerHTML=
  '<div class="disc" style="margin-bottom:16px"><b>These are transparent heuristic composites, not validated clinical instruments.</b> '+
  'None of the scores on this page are peer-reviewed diagnostic algorithms — they are hand-built weighted formulas over things you log, designed to be internally consistent and directionally useful, not medically authoritative. '+
  'The evidence-hierarchy language used elsewhere in this app (RCT &gt; meta-analysis &gt; systematic review &gt; guideline &gt; observational &gt; animal &gt; cell &gt; anecdote) describes how strong the evidence is for a '+
  '<i>compound’s effect or an interaction</i> — it does not apply to these composites, which were never fit to outcomes data and make no clinical claim. Every number below is read directly out of the running code, so this page cannot silently drift out of sync with what the app actually computes.</div>'+

  '<div class="panel hoverable" style="margin-bottom:16px"><h3>Energy score</h3>'+
  '<p style="font-size:12.5px;color:var(--ink-2);line-height:1.6">Energy is a weighted blend of four sub-scores — Mental, Physical, Motivation and Recovery — plus Executive function counted a second time as its own input, because executive function anchors the other three. '+
  'Each sub-score starts at a neutral baseline (45–50) and moves up or down as your logged metrics deviate from an evidence-informed "ideal range" (see <code>normMet()</code> — sleep 7.5–9h, HRV 60ms+, etc.), with diminishing returns past the ideal range rather than unbounded credit.</p>'+
  '<div class="lbl2">Composite weights</div>'+
  weightTable(ENERGY_WEIGHTS,{mental:'Mental',physical:'Physical',motivation:'Motivation',exec:'Executive function',recovery:'Recovery'})+
  '<div class="hint" style="margin-top:8px">Sourced live from <code>ENERGY_WEIGHTS</code> in the engine — if this changes in a future update, this table updates with it.</div>'+
  (e.hasData?
    '<div class="lbl2" style="margin-top:16px">Your actual breakdown today</div>'+
    whyTable(e.why)+
    '<div class="hint" style="margin-top:8px">Only factors moving the sub-score by more than ±0.5 points are listed — this is the exact same computation driving the Energy number shown on Mission Control right now, not a re-derived summary.</div>'
    :'<div class="hint" style="margin-top:14px">Log today’s sleep, HRV or mood to see your own live breakdown here instead of the template.</div>')+
  '</div>'+

  '<div class="panel hoverable" style="margin-bottom:16px"><h3>Executive function</h3>'+
  '<p style="font-size:12.5px;color:var(--ink-2);line-height:1.6">A simple average of '+EXEC.length+' self-rated 1–5 scales, scaled to 0–100. There is no weighting between them — each contributes equally by design, since this app has no basis for claiming, say, working memory matters more than impulse control for you specifically.</p>'+
  '<div class="lbl2">The six scales</div>'+
  '<div class="hint">'+EXEC.map(([k,n])=>esc(n)+(l[k]?' (today: '+l[k]+'/5)':'')).join(' · ')+'</div>'+
  (ex?'<div class="disc" style="margin-top:12px">Today’s score: <b>'+ex.score+'/100</b>, averaged from '+ex.n+' of '+EXEC.length+' logged scale'+(ex.n===1?'':'s')+'.</div>'
    :'<div class="hint" style="margin-top:12px">Rate at least one scale in today’s Journal to compute a score.</div>')+
  '</div>'+

  '<div class="panel hoverable" style="margin-bottom:16px"><h3>Biological age</h3>'+
  '<p style="font-size:12.5px;color:var(--ink-2);line-height:1.6">Chronological age plus or minus a delta built from how far each available marker sits from a hand-picked reference point, each with its own hand-set coefficient (years of age-equivalent shift per unit of deviation) — not derived from a mortality or biomarker-clock study on any population, including yours. '+
  'This is <b>not</b> PhenoAge, GrimAge, or any peer-reviewed epigenetic or biomarker clock — it is a transparent approximation built the same way the rest of this app is: readable arithmetic you can audit, not a black-box model. Treat the direction of change over time as more meaningful than the absolute number.</p>'+
  (b?
    '<div class="lbl2">Your actual inputs right now</div>'+
    (b.parts.length?b.parts.map(p=>'<div class="drv"><span>'+esc(p.label)+' — '+esc(p.detail)+'</span><span class="sp"></span>'+
      '<b class="num" style="color:'+(p.years>=0?'var(--high)':'var(--ok)')+'">'+(p.years>0?'+':'')+p.years+' yr</b></div>').join('')
      :'<div class="hint">No markers on file yet — add resting heart rate, HRV, VO₂max, body fat, sleep, or a lab result to populate this.</div>')+
    '<div class="hint" style="margin-top:8px">Each row is one term the formula actually added or subtracted just now — total delta is capped at ±15 years so one extreme marker cannot dominate the estimate.</div>'
    :'<div class="hint">Set a date of birth in Settings to compute this.</div>')+
  '</div>'+

  '<div class="panel hoverable"><h3>Decision engine utility</h3>'+
  '<p style="font-size:12.5px;color:var(--ink-2);line-height:1.6">Every candidate action gets a <b>gain</b> score — its modelled effect on energy, executive function, recovery, physical and motivation sub-scores, combined with the weights below — then multiplied by a confidence discount from the evidence tier you’d expect that action to have (via the same Bayesian <code>bayes()</code> confidence function used for compound claims elsewhere), and by a lag-decay factor that discounts benefits that take longer to materialise. Risk, cost and time are then subtracted, each at their own weight.</p>'+
  '<div class="lbl2">Gain weights — how much each sub-score counts toward "gain"</div>'+
  weightTable(GAIN_WEIGHTS,{energy:'Energy',exec:'Executive function',recovery:'Recovery',physical:'Physical',motivation:'Motivation'})+
  '<div class="lbl2" style="margin-top:14px">Default trade-off weights — how hard risk, cost and time count against gain</div>'+
  weightTable(DEFAULT_DECISION_WEIGHTS,{energy:'Gain (overall)',risk:'Risk',cost:'Cost',time:'Time'})+
  '<div class="hint" style="margin-top:8px">Sourced live from <code>GAIN_WEIGHTS</code> and <code>DEFAULT_DECISION_WEIGHTS</code> in the engine. These are stated preferences the author chose, not a derived optimum — reasonable people could weight risk or time differently, which is exactly why they are shown here rather than hidden inside a single opaque "priority" number.</div>'+
  '</div>';
}
