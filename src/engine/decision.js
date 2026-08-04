/* ── ACTION SPACE ──────────────────────────────────────────────────────
   Every action carries a modelled effect, a cost, a risk and a time price,
   so the engine can actually choose rather than list.                    */
import { S, active, save } from '../state/store.js';
import { emit } from '../state/events.js';
import { factNow } from '../state/facts.js';
import { bayes } from './stats.js';
import { energyModel, avgMet, lastMet, sleepDebt, twinProject } from './goal-layer.js';
import { computeFlags, tagsOf } from './interactions.js';
import { allStates } from './fsm.js';

export function actionSpace(){
  const A=[],e=energyModel(),tsh=factNow('TSH'),fer=factNow('Ferritin'),vd=factNow('25(OH)D');
  const slp=avgMet('sleepH',14),vo2=lastMet('vo2'),debt=sleepDebt();
  const add=(o)=>A.push({id:o.id,n:o.n,area:o.area,eff:o.eff,cost:o.cost||0,risk:o.risk||0,
    time:o.time||0,lag:o.lag||14,evidence:o.evidence||3,why:o.why,how:o.how,feasible:o.feasible!==false});
  if(slp&&slp.v<7.75)add({id:'sleep45',n:'Sleep 45 minutes earlier',area:'Sleep',
    eff:{energy:7,exec:6,recovery:11,motivation:4},cost:0,risk:0,time:45,lag:7,evidence:5,
    why:'You average '+(Math.round(slp.v*10)/10)+' h. Every downstream system is capped by this.',
    how:'Move bedtime in 15-minute steps over three nights. Keep the wake time fixed.'});
  if(debt&&debt.h>4)add({id:'sleepbank',n:'Two 9-hour nights this week',area:'Sleep',
    eff:{energy:5,recovery:9,exec:4},cost:0,risk:0,time:120,lag:3,evidence:4,
    why:'Sleep debt of '+debt.h+' h is actively suppressing recovery.',
    how:'Two full nights clears most of it. A weekend lie-in shifts your clock instead.'});
  const cl=lastMet('caffLast');
  if(cl&&cl.v<8)add({id:'caffcut',n:'Move caffeine cutoff to 10 h before bed',area:'Sleep',
    eff:{energy:4,recovery:6,exec:3},cost:0,risk:0,time:0,lag:5,evidence:5,
    why:'Caffeine currently stops '+cl.v+' h before bed; its half-life is 5–6 h.',
    how:'Last cup before midday if you sleep at 22:00. Expect two rough afternoons.'});
  if(!vo2||vo2.v<50)add({id:'zone2',n:'Three hours of zone 2 per week',area:'Fitness',
    eff:{energy:8,physical:14,recovery:6,motivation:4},cost:0,risk:2,time:180,lag:56,evidence:5,
    why:'Aerobic capacity is the strongest modifiable predictor of both energy and mortality.',
    how:'Conversational pace, 45 minutes, four times a week. It moves in 8–12 weeks.'});
  if(tsh&&(tsh.v>2.5||tsh.v<0.8))add({id:'thyroid',n:'Review thyroid dose with your endocrinologist',area:'Thyroid',
    eff:{energy:14,exec:11,physical:10,motivation:8},cost:0,risk:4,time:60,lag:42,evidence:5,
    why:'TSH '+tsh.v+' sits away from the middle of the range. With your history this is upstream of everything.',
    how:'Book a review, recheck 6–8 weeks after any change, and keep minerals 4 h from the dose.'});
  if(!tsh)add({id:'tshtest',n:'Get a full thyroid panel',area:'Thyroid',
    eff:{energy:0,exec:0},cost:40,risk:0,time:60,lag:7,evidence:5,
    why:'No TSH on file. The engine cannot reason about the most likely bottleneck without it.',
    how:'TSH, free T4 and free T3, drawn at a consistent time relative to your dose.'});
  if(fer&&fer.v<50)add({id:'iron',n:'Correct low ferritin',area:'Nutrition',
    eff:{energy:9,physical:11,motivation:5},cost:12,risk:3,time:5,lag:56,evidence:4,
    why:'Ferritin '+fer.v+' ng/mL. Below ~50 causes fatigue even with normal haemoglobin.',
    how:'Alternate-day iron with vitamin C, 4 h away from levothyroxine, retest at 12 weeks.'});
  if(vd&&vd.v<30)add({id:'vitd',n:'Correct vitamin D',area:'Nutrition',
    eff:{energy:4,motivation:3},cost:5,risk:1,time:1,lag:70,evidence:4,
    why:'25(OH)D '+vd.v+' ng/mL is below the range associated with normal energy and immune function.',
    how:'D3 with dietary fat daily; retest in 10 weeks.'});
  add({id:'light',n:'10 minutes of outdoor light on waking',area:'Circadian',
    eff:{energy:3,exec:3,recovery:3},cost:0,risk:0,time:10,lag:10,evidence:4,
    why:'Morning light is the strongest zeitgeber for the circadian clock.',
    how:'Outside, no sunglasses, within 60 minutes of waking. Cloudy still works.'});
  const flags=computeFlags().filter(f=>f.s==='crit'||f.s==='high');
  if(flags.length)add({id:'pharm',n:'Pharmacist review of the full stack',area:'Safety',
    eff:{energy:0,risk:-20},cost:0,risk:-15,time:30,lag:1,evidence:5,
    why:flags.length+' priority interaction flag'+(flags.length>1?'s':'')+' unresolved. Pure downside with no upside.',
    how:'Print the stack sheet and take it in. Free almost everywhere.'});
  const peptides=active().filter(x=>x.cat==='peptide');
  if(peptides.length)add({id:'cutpep',n:'Pause unapproved research compounds',area:'Safety',
    eff:{energy:-1,risk:-14},cost:-40,risk:-14,time:0,lag:1,evidence:3,
    why:peptides.length+' compound'+(peptides.length>1?'s':'')+' with no human safety data, while measured basics are still unfixed.',
    how:'Park them until sleep, thyroid, iron and aerobic fitness are handled. Those have known effect sizes.'});
  if(avgMet('deepWork',14)&&avgMet('deepWork',14).v<4)add({id:'dwblock',n:'Protect a 3-hour morning deep work block',area:'Output',
    eff:{motivation:7,exec:3},cost:0,risk:0,time:0,lag:7,evidence:3,
    why:'Executive function peaks early and decays with each decision you make.',
    how:'Block it before anything else touches the calendar. No meetings before noon.'});
  return A}
/* Multi-objective score: maximise energy gain, minimise risk, cost and time.
   Both weight sets below are the literal constants the formula uses — the
   Methodology panel reads them directly rather than keeping a hand-copied
   description in sync. Hand-set by the author, not fit to data: this ranks
   actions by a stated, inspectable preference, not a validated utility
   function. */
export const GAIN_WEIGHTS={energy:1,exec:.7,recovery:.4,physical:.5,motivation:.5};
export const DEFAULT_DECISION_WEIGHTS={energy:1,risk:.8,cost:.35,time:.3};
export function scoreAction(a,w){
  w=w||DEFAULT_DECISION_WEIGHTS;
  const gain=(a.eff.energy||0)*GAIN_WEIGHTS.energy+(a.eff.exec||0)*GAIN_WEIGHTS.exec+
    (a.eff.recovery||0)*GAIN_WEIGHTS.recovery+(a.eff.physical||0)*GAIN_WEIGHTS.physical+
    (a.eff.motivation||0)*GAIN_WEIGHTS.motivation;
  const conf=bayes(a.evidence,0,0).mean/100;
  const lagPenalty=1/(1+a.lag/45);
  const util=gain*conf*(0.55+0.45*lagPenalty)*w.energy
    -Math.max(0,a.risk)*w.risk-(a.cost/12)*w.cost-(a.time/45)*w.time;
  return{...a,gain:Math.round(gain*10)/10,conf:Math.round(conf*100),
    utility:Math.round(util*10)/10}}
export function decide(goal,weights){
  const acts=actionSpace().map(a=>scoreAction(a,weights)).sort((a,b)=>b.utility-a.utility);
  const best=acts[0];
  const constraints=[];
  const st=allStates();
  st.forEach(s=>{if(['overreached','fatigued'].includes(s.state))constraints.push('Recovery is '+s.label.toLowerCase()+' — do not add training load this week');
    if(s.state==='lapsed'||s.state==='slipping')constraints.push('Adherence is '+s.label.toLowerCase()+' — adding compounds now will not be interpretable');
    if(s.state==='under'||s.state==='over')constraints.push('Thyroid is '+s.label.toLowerCase()+' — treat this as upstream of everything else')});
  const e=energyModel();
  Object.values(e.why).flat().filter(r=>r.delta<-4).forEach(r=>constraints.push(r.label+' is costing '+Math.abs(r.delta)+' points today'));
  return{goal:goal||'Maximise energy',considered:acts.length,constraints:[...new Set(constraints)],
    best,ranked:acts.slice(0,8),rejected:acts.slice(8).map(a=>({n:a.n,why:a.utility<=0?'net negative once risk, cost and time are priced in':'dominated by a higher-utility action'}))}}

/* ── OPTIMISATION: search protocol space ───────────────────────────────
   Greedy forward selection with diminishing returns and a hard risk budget. */
export function optimiseProtocol(objective){
  objective=objective||{maximise:'energy',riskBudget:12,timeBudget:240,costBudget:80};
  const pool=actionSpace().map(a=>scoreAction(a));
  const chosen=[];let risk=0,time=0,cost=0,total=0;
  const areaCount={};
  let pass=0;
  while(pass++<12){
    let bestA=null,bestV=0;
    for(const a of pool){
      if(chosen.includes(a))continue;
      if(risk+Math.max(0,a.risk)>objective.riskBudget)continue;
      if(time+a.time>objective.timeBudget)continue;
      if(cost+Math.max(0,a.cost)>objective.costBudget)continue;
      // diminishing returns within the same area
      const dim=Math.pow(.62,areaCount[a.area]||0);
      const v=a.utility*dim;
      if(v>bestV){bestV=v;bestA=a}}
    if(!bestA)break;
    chosen.push(bestA);risk+=Math.max(0,bestA.risk);time+=bestA.time;
    cost+=Math.max(0,bestA.cost);total+=bestV;
    areaCount[bestA.area]=(areaCount[bestA.area]||0)+1}
  return{objective,chosen,total:Math.round(total*10)/10,
    used:{risk,time,cost},
    budget:objective,
    projected:twinProject(chosen.reduce((acc,a)=>{
      if(a.id==='sleep45')acc.sleepH=(acc.sleepH||0)+.75;
      if(a.id==='sleepbank')acc.sleepH=(acc.sleepH||0)+.35;
      if(a.id==='zone2')acc.vo2=(acc.vo2||0)+4;
      if(a.id==='iron')acc.ferritin=(acc.ferritin||0)+35;
      if(a.id==='thyroid'){const t=factNow('TSH');if(t)acc.tsh=(1.6-t.v)}
      if(a.id==='dwblock')acc.deepWork=(acc.deepWork||0)+1.5;
      return acc},{}))}}

/* ── CONSTRAINT SOLVER: build a legal dosing schedule ───────────────── */
export const SLOT_ORDER=['am','mid','pre','pm','bed'];
export function scheduleConstraints(){
  return[
   {id:'fasted',n:'Fasted compounds need an empty stomach',hard:true},
   {id:'withfat',n:'Fat-soluble compounds need dietary fat',hard:true},
   {id:'chelate',n:'Minerals must sit 4 h from chelation-sensitive drugs',hard:true},
   {id:'thyroid',n:'Thyroid hormone alone, fasted, 4 h from any mineral',hard:true},
   {id:'stim',n:'Stimulants at least 8 h before bed',hard:true},
   {id:'sedative',n:'Sedatives only in the evening or at bed',hard:true},
   {id:'load',n:'No more than 6 items in one slot',hard:false},
   {id:'split',n:'Spread the load across the day where possible',hard:false}
  ]}
export function solveSchedule(){
  const items=active().filter(x=>(x.freq||{}).t!=='prn');
  const slots={am:[],mid:[],pre:[],pm:[],bed:[]};
  const viol=[],notes=[];
  const tagOf=x=>tagsOf(x);
  const has=(x,t)=>tagOf(x).includes(t);
  const wantFasted=x=>/fast|empty/i.test(x.food||'')||has(x,'thyroid_abs');
  const wantFat=x=>/fat/i.test(x.food||'')||has(x,'fat_sol');
  const isMineral=x=>has(x,'divalent');
  const isSens=x=>has(x,'chelate_sens')||has(x,'thyroid_abs');
  const isStim=x=>has(x,'stimulant')||has(x,'sympatho');
  const isSed=x=>has(x,'sedative')||has(x,'gaba');
  // 1. hard placements first
  const place=(x,s)=>{slots[s].push(x)};
  items.forEach(x=>{
    if(has(x,'thyroid_med')){place(x,'am');notes.push(x.name+' → morning, fasted and alone');return}
    if(isSed(x)){place(x,'bed');return}
    if(isStim(x)){place(x,'am');return}
    if(wantFasted(x)){place(x,'am');return}
    if(isMineral(x)){place(x,'pm');return}
    if(wantFat(x)){place(x,'mid');return}
    place(x,'mid')});
  // 2. resolve chelation: minerals away from sensitive items
  const sens=items.filter(isSens),min=items.filter(isMineral);
  if(sens.length&&min.length){
    min.forEach(m=>{
      const clash=SLOT_ORDER.find(s=>slots[s].includes(m)&&slots[s].some(o=>o!==m&&isSens(o)));
      if(clash){slots[clash]=slots[clash].filter(o=>o!==m);
        const target=clash==='am'?'pm':'bed';slots[target].push(m);
        notes.push(m.name+' moved to '+target+' to keep 4 h from '+slots[clash].filter(isSens).map(o=>o.name)[0])}})}
  // 3. load balancing
  SLOT_ORDER.forEach(s=>{
    while(slots[s].length>6){
      const moved=slots[s].pop();
      const alt=SLOT_ORDER.filter(o=>o!==s&&slots[o].length<6&&!(isStim(moved)&&(o==='pm'||o==='bed'))&&!(isSed(moved)&&o==='am'))[0];
      if(alt){slots[alt].push(moved);notes.push(moved.name+' moved to '+alt+' to balance load')}
      else{slots[s].push(moved);break}}});
  // 4. verify
  SLOT_ORDER.forEach(s=>{
    const g=slots[s];
    if(g.some(isMineral)&&g.some(isSens))viol.push({c:'chelate',s,n:'Minerals share the '+s+' slot with a chelation-sensitive compound'});
    if(s!=='am'&&g.some(isStim))viol.push({c:'stim',s,n:'A stimulant is scheduled outside the morning'});
    if((s==='am'||s==='mid')&&g.some(isSed))viol.push({c:'sedative',s,n:'A sedative is scheduled during the day'});
    if(g.length>6)viol.push({c:'load',s,n:s+' has '+g.length+' items'});
    const th=g.filter(x=>has(x,'thyroid_med'));
    if(th.length&&g.length>th.length)viol.push({c:'thyroid',s,n:'Thyroid hormone is sharing a slot with '+(g.length-th.length)+' other item(s)'})});
  const changed=items.filter(x=>{const cur=(x.slots||['am'])[0];
    return !SLOT_ORDER.some(s=>slots[s].includes(x)&&s===cur)});
  return{slots,violations:viol,notes:[...new Set(notes)],changed,
    constraints:scheduleConstraints(),
    satisfied:scheduleConstraints().length-new Set(viol.map(v=>v.c)).size,
    total:scheduleConstraints().length}}
export function applySchedule(){
  const s=solveSchedule();let n=0;
  SLOT_ORDER.forEach(slot=>s.slots[slot].forEach(x=>{
    const it=S.stack.find(y=>y.id===x.id);
    if(it&&(it.slots||[])[0]!==slot){it.slots=[slot];n++}}));
  if(n){emit('ScheduleOptimised',{moved:n});save()}
  return n}

/* ==========================================================================
   ═══ SIMULATION · HYPOTHESIS · EXPERIMENT ═══
   ========================================================================== */

