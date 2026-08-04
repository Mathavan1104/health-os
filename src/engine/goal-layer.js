/* ==========================================================================
   GOAL LAYER — metrics, scores and projections.
   Everything answers one question: did this move Energy, Resources or Peace?
   These are transparent heuristics, not validated clinical instruments.
   ========================================================================== */
import { S, save, today, addDays, parseD, active, libOf, esc } from '../state/store.js';
import { computeFlags, tagsOf } from './interactions.js';
import { dosesFor, taken, adherence } from './scheduling.js';
import { RANGES } from '../data/lab-ranges.js';
// SCALES is declared in the journal view module — a small, deliberate
// exception to the usual engine → view direction; safe because it is only
// ever read inside function bodies, never at module-evaluation time.
import { SCALES } from '../ui/views/editor-labs-journal.js';
import { emit } from '../state/events.js';

export const METRICS=[
 {k:'sleepH', n:'Sleep duration', u:'h',  min:0,  max:12, ideal:[7.5,9],  grp:'recovery', step:.25},
 {k:'hrv',    n:'HRV (rMSSD)',    u:'ms', min:10, max:200,ideal:[60,200], grp:'recovery', step:1},
 {k:'rhr',    n:'Resting HR',     u:'bpm',min:35, max:110,ideal:[45,58],  grp:'recovery', step:1, invert:true},
 {k:'vo2',    n:'VO₂max',    u:'ml/kg/min',min:20,max:75,ideal:[50,75],grp:'fitness',step:.5},
 {k:'weight', n:'Weight',         u:'kg', min:35, max:200,ideal:null,     grp:'body',    step:.1},
 {k:'bodyfat',n:'Body fat',       u:'%',  min:4,  max:50, ideal:[10,18],  grp:'body',    step:.1, invert:true},
 {k:'trainMin',n:'Training',      u:'min',min:0,  max:300,ideal:[30,90],  grp:'fitness', step:5},
 {k:'trainRPE',n:'Session effort',u:'/10',min:0,  max:10, ideal:[5,8],    grp:'fitness', step:1},
 {k:'steps',  n:'Steps',          u:'',   min:0,  max:40000,ideal:[8000,20000],grp:'fitness',step:500},
 {k:'deepWork',n:'Deep work',     u:'h',  min:0,  max:14, ideal:[4,8],    grp:'output',  step:.25},
 {k:'meetings',n:'Meetings',      u:'h',  min:0,  max:12, ideal:[0,2],    grp:'output',  step:.25, invert:true},
 {k:'revenue',n:'Revenue',        u:'',   min:0,  max:1e7,ideal:null,     grp:'output',  step:1},
 {k:'caffLast',n:'Caffeine cutoff',u:'h before bed',min:0,max:18,ideal:[8,18],grp:'inputs',step:.5},
 {k:'alcohol',n:'Alcohol',        u:'units',min:0,max:20, ideal:[0,0],    grp:'inputs',  step:1, invert:true},
 {k:'sunlight',n:'Morning light', u:'min',min:0,  max:120,ideal:[10,60],  grp:'inputs',  step:5},
 {k:'stress', n:'Stress load',    u:'/5', min:1,  max:5,  ideal:[1,2],    grp:'inputs',  step:1, invert:true}
];
export const MGRP={recovery:'Recovery',fitness:'Fitness',body:'Body composition',output:'Output',inputs:'Inputs & load'};
export function met(d){return (S.metrics&&S.metrics[d])||{}}
export function setMet(d,k,v){S.metrics=S.metrics||{};S.metrics[d]=S.metrics[d]||{};
  if(v===''||v==null||isNaN(+v))delete S.metrics[d][k]; else S.metrics[d][k]=+v; save();
  emit('MetricRecorded',{date:d,values:{[k]:v===''?null:+v}})}
export function lastMet(k,within){for(let i=0;i<(within||90);i++){const v=met(addDays(today(),-i))[k];
  if(v!=null)return{v,d:addDays(today(),-i),age:i}} return null}
export function avgMet(k,days,end){let s=0,n=0;for(let i=0;i<days;i++){const v=met(addDays(end||today(),-i))[k];
  if(v!=null){s+=v;n++}} return n?{v:s/n,n}:null}
export function normMet(k,v){
  const m=METRICS.find(x=>x.k===k); if(!m||v==null||!m.ideal)return null;
  const[lo,hi]=m.ideal;
  if(m.invert){if(v<=lo)return 1; if(v>=m.max)return 0; return Math.max(0,1-(v-lo)/(m.max-lo))}
  if(v>=lo)return Math.min(1,.75+.25*Math.min(1,(v-lo)/Math.max(1,hi-lo)));
  return Math.max(0,.75*(v-m.min)/Math.max(.001,lo-m.min));
}
export const EXEC=[['focus','Focus'],['initiation','Task initiation'],['workmem','Working memory'],
 ['planning','Planning'],['impulse','Impulse control'],['decision','Decision stamina']];
export function execScore(d){
  const l=S.log[d||today()]||{},vals=EXEC.map(([k])=>l[k]).filter(v=>v);
  if(!vals.length)return null;
  return{score:Math.round(vals.reduce((a,b)=>a+b,0)/vals.length/5*100),n:vals.length,
    parts:EXEC.map(([k,n])=>({k,n,v:l[k]||null}))}}
export function execTrend(days){const o=[];for(let i=days-1;i>=0;i--){const d=addDays(today(),-i),e=execScore(d);
  o.push({v:e?e.score:null,x:i===0?'now':'',l:d})}return o}
export function sleepDebt(){let debt=0,n=0;for(let i=0;i<7;i++){const v=met(addDays(today(),-i)).sleepH;
  if(v!=null){debt+=Math.max(0,8-v);n++}} return n?{h:Math.round(debt*10)/10,n}:null}
export function trainLoad(){
  const a=avgMet('trainMin',7),c=avgMet('trainMin',28),r=avgMet('trainRPE',7)||{v:5};
  if(!a||!c||!c.v)return null; const ratio=a.v/c.v;
  return{acute:Math.round(a.v*r.v),chronic:Math.round(c.v*r.v),ratio:Math.round(ratio*100)/100,
    flag:ratio>1.5?'spiking':ratio<0.8?'detraining':'steady'}}

/** How the four sub-scores (Mental, Physical, Motivation, Executive
 *  function, Recovery) combine into the single Energy number. These are
 *  the literal weights the formula below uses — not a copy kept in sync by
 *  hand — so the Methodology panel can read this constant directly and
 *  never drift from what energyModel() actually computes. Hand-set by the
 *  author, not fit to population data: a transparent heuristic, not a
 *  validated instrument. */
export const ENERGY_WEIGHTS={mental:.3,physical:.22,motivation:.18,exec:.2,recovery:.1};
export function energyModel(d){
  d=d||today();
  const l=S.log[d]||{},m=met(d),why={};
  const push=(b,label,delta)=>{if(Math.abs(delta)<0.5)return;(why[b]=why[b]||[]).push({label,delta:Math.round(delta)})};
  const nSleepH=normMet('sleepH',m.sleepH),nSleepQ=l.sleep?l.sleep/5:null;
  const nHRV=normMet('hrv',m.hrv),nRHR=normMet('rhr',m.rhr);
  const debt=sleepDebt(),tl=trainLoad();
  let rec=50;
  if(nSleepH!=null){rec+=(nSleepH-.5)*40;push('recovery','Sleep duration',(nSleepH-.5)*40)}
  if(nSleepQ!=null){rec+=(nSleepQ-.5)*30;push('recovery','Sleep quality',(nSleepQ-.5)*30)}
  if(nHRV!=null){rec+=(nHRV-.5)*30;push('recovery','HRV',(nHRV-.5)*30)}
  if(nRHR!=null){rec+=(nRHR-.5)*20;push('recovery','Resting heart rate',(nRHR-.5)*20)}
  if(debt&&debt.h>2){rec-=Math.min(18,debt.h*2.5);push('recovery','Sleep debt '+debt.h+'h',-Math.min(18,debt.h*2.5))}
  if(tl&&tl.flag==='spiking'){rec-=10;push('recovery','Training load spiking',-10)}
  if(m.alcohol){rec-=Math.min(20,m.alcohol*5);push('recovery','Alcohol',-Math.min(20,m.alcohol*5))}
  rec=Math.max(0,Math.min(100,rec));
  let phys=45;
  const nVO2=normMet('vo2',(lastMet('vo2')||{}).v),nBF=normMet('bodyfat',(lastMet('bodyfat')||{}).v);
  if(nVO2!=null){phys+=(nVO2-.5)*38;push('physical','Aerobic fitness',(nVO2-.5)*38)}
  if(nBF!=null){phys+=(nBF-.5)*16;push('physical','Body composition',(nBF-.5)*16)}
  phys+=(rec-50)*.35;push('physical','Recovery state',(rec-50)*.35);
  if(l.energy){phys+=(l.energy/5-.5)*30;push('physical','Felt energy',(l.energy/5-.5)*30)}
  const st=normMet('steps',m.steps); if(st!=null){phys+=(st-.5)*10;push('physical','Movement',(st-.5)*10)}
  phys=Math.max(0,Math.min(100,phys));
  const ex=execScore(d); let exec=ex?ex.score:(l.focus?l.focus/5*100:50);
  let ment=45;
  ment+=(exec/100-.5)*44;push('mental','Executive function',(exec/100-.5)*44);
  ment+=(rec-50)*.3;push('mental','Recovery state',(rec-50)*.3);
  if(l.focus){ment+=(l.focus/5-.5)*22;push('mental','Felt focus',(l.focus/5-.5)*22)}
  if(m.caffLast!=null&&m.caffLast<8){const p=-(8-m.caffLast)*2.2;ment+=p;push('mental','Late caffeine',p)}
  if(m.sunlight!=null){const p=(normMet('sunlight',m.sunlight)-.5)*10;ment+=p;push('mental','Morning light',p)}
  if(m.stress){const p=-(m.stress-2)*5;ment+=p;push('mental','Stress load',p)}
  const cg=cogLatest(); if(cg){ment+=(cg.score/100-.5)*16;push('mental','Cognitive battery',(cg.score/100-.5)*16)}
  ment=Math.max(0,Math.min(100,ment));
  let mot=45;
  if(l.mood){mot+=(l.mood/5-.5)*40;push('motivation','Mood',(l.mood/5-.5)*40)}
  mot+=(exec/100-.5)*26;push('motivation','Executive function',(exec/100-.5)*26);
  mot+=(rec-50)*.22;push('motivation','Recovery state',(rec-50)*.22);
  const dw=normMet('deepWork',m.deepWork); if(dw!=null){mot+=(dw-.5)*16;push('motivation','Deep work delivered',(dw-.5)*16)}
  const ad=adherence(7); if(ad){mot+=(ad.pct/100-.6)*14;push('motivation','Protocol adherence',(ad.pct/100-.6)*14)}
  mot=Math.max(0,Math.min(100,mot));
  const overall=Math.round(ment*ENERGY_WEIGHTS.mental+phys*ENERGY_WEIGHTS.physical+
    mot*ENERGY_WEIGHTS.motivation+exec*ENERGY_WEIGHTS.exec+rec*ENERGY_WEIGHTS.recovery);
  const filled=[m.sleepH,m.hrv,m.rhr,l.mood,l.energy,l.focus,ex&&ex.n].filter(x=>x!=null&&x!==0).length;
  return{overall,mental:Math.round(ment),physical:Math.round(phys),motivation:Math.round(mot),
    exec:Math.round(exec),recovery:Math.round(rec),why,confidence:Math.min(100,Math.round(filled/7*100)),
    debt,trainLoad:tl,hasData:filled>0}}
export function energyTrend(days){const o=[];for(let i=days-1;i>=0;i--){const d=addDays(today(),-i);
  const has=(S.log[d]||(S.metrics&&S.metrics[d]));o.push({v:has?energyModel(d).overall:null,x:'',l:d})}return o}
export const PILLARS=[
 {k:'energy',n:'Energy',ic:'zap',d:'Capacity to do the work',
  calc:()=>{const e=energyModel();return e.hasData?e.overall:null}},
 {k:'resources',n:'Resources',ic:'chart',d:'Output that compounds',
  calc:()=>{const dw=avgMet('deepWork',14),rev=avgMet('revenue',30);
    if(!dw&&!rev)return null; let v=0,n=0;
    if(dw){v+=Math.min(100,dw.v/6*100);n++}
    if(rev){const t=S.mission&&S.mission.revTarget?+S.mission.revTarget:null;
      if(t)v+=Math.min(100,(rev.v*30)/t*100),n++}
    return n?Math.round(v/n):null}},
 {k:'peace',n:'Peace',ic:'shield',d:'Sustainability of the whole thing',
  calc:()=>{const l7=[];for(let i=0;i<14;i++){const l=S.log[addDays(today(),-i)]||{};if(l.mood)l7.push(l.mood)}
    const st=avgMet('stress',14),slp=avgMet('sleepH',14),al=avgMet('alcohol',14);
    if(!l7.length&&!st&&!slp)return null; let v=0,n=0;
    if(l7.length){v+=l7.reduce((a,b)=>a+b,0)/l7.length/5*100;n++}
    if(st){v+=(1-(st.v-1)/4)*100;n++}
    if(slp){v+=Math.min(100,slp.v/8*100);n++}
    if(al&&al.v>0)v-=Math.min(15,al.v*5);
    return n?Math.max(0,Math.round(v/n)):null}}
];
export function bioAge(){
  const dob=S.profile.dob; if(!dob)return null;
  const chron=(Date.now()-parseD(dob).getTime())/(365.25*864e5);
  if(chron<=0||chron>120)return null;
  const male=(S.profile.sex||'m')!=='f'; let delta=0; const parts=[];
  const add=(label,y,detail)=>{if(y==null||isNaN(y))return;delta+=y;parts.push({label,years:Math.round(y*10)/10,detail})};
  const rhr=lastMet('rhr'),hrv=lastMet('hrv'),vo2=lastMet('vo2'),bf=lastMet('bodyfat'),slp=avgMet('sleepH',14);
  if(rhr)add('Resting heart rate',(rhr.v-58)*0.11,rhr.v+' bpm');
  if(hrv)add('Heart rate variability',(55-hrv.v)*0.055,hrv.v+' ms');
  if(vo2)add('VO₂max',(46-vo2.v)*0.16,vo2.v+' ml/kg/min');
  if(bf)add('Body fat',(bf.v-(male?16:24))*0.10,bf.v+'%');
  if(slp)add('Sleep',(7.75-slp.v)*0.65,(Math.round(slp.v*10)/10)+' h average');
  const lab=k=>{const r=S.labs.filter(x=>x.marker===k&&!isNaN(parseFloat(x.value))).sort((a,b)=>b.date.localeCompare(a.date))[0];
    return r?parseFloat(r.value):null};
  const crp=lab('hs-CRP'),a1c=lab('HbA1c'),ldl=lab('LDL'),tsh=lab('TSH');
  if(crp!=null)add('Inflammation (hs-CRP)',(crp-0.7)*1.4,crp+' mg/L');
  if(a1c!=null)add('Glycaemic control (HbA1c)',(a1c-5.1)*1.8,a1c+'%');
  if(ldl!=null)add('LDL cholesterol',(ldl-90)*0.012,ldl+' mg/dL');
  if(tsh!=null)add('Thyroid (TSH)',Math.abs(tsh-1.6)*0.35,tsh+' mIU/L');
  delta=Math.max(-15,Math.min(15,delta));
  const prev=(S.bioHist&&S.bioHist.length)?S.bioHist[S.bioHist.length-1]:null;
  const bio=Math.max(1,chron+delta);
  return{chron:Math.round(chron*10)/10,bio:Math.round(bio*10)/10,delta:Math.round(delta*10)/10,
    parts:parts.sort((a,b)=>Math.abs(b.years)-Math.abs(a.years)),inputs:parts.length,
    trend:prev?Math.round((bio-prev.bio)*10)/10:null}}
export function snapshotBioAge(){const b=bioAge(); if(!b)return;
  S.bioHist=S.bioHist||[]; const last=S.bioHist[S.bioHist.length-1];
  if(!last||last.d!==today()){S.bioHist.push({d:today(),bio:b.bio,chron:b.chron});
    if(S.bioHist.length>400)S.bioHist.shift(); save()}}
export function forecast(){
  const e=energyModel(today()),m=met(today());
  let f=e.overall; const reasons=[];
  const r=(label,delta)=>{if(Math.abs(delta)<1.5)return;f+=delta;reasons.push({label,delta:Math.round(delta),good:delta>0})};
  const recent=energyTrend(7).map(p=>p.v).filter(v=>v!=null);
  if(recent.length>=3)r('Recent trend',(recent[recent.length-1]-recent[0])/recent.length*1.6);
  if(e.debt&&e.debt.h>3)r('Sleep debt carrying over ('+e.debt.h+'h)',-Math.min(12,e.debt.h*2));
  if(m.trainRPE>=8)r('Hard session today',-6);
  else if(m.trainMin>=30&&m.trainRPE<=7)r('Aerobic work today',4);
  if(m.caffLast!=null&&m.caffLast<8)r('Caffeine '+m.caffLast+'h before bed',-(8-m.caffLast)*1.8);
  if(m.alcohol)r('Alcohol tonight',-m.alcohol*4);
  if(m.sunlight>=10)r('Morning light exposure',3);
  if(m.stress>=4)r('High stress load',-5);
  if(e.trainLoad&&e.trainLoad.flag==='spiking')r('Training load spiking',-5);
  return{v:Math.max(0,Math.min(100,Math.round(f))),
    confidence:Math.max(25,Math.min(95,Math.round(e.confidence*.75+(recent.length/7)*25))),
    reasons:reasons.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,5),base:e.overall}}
export const TWIN=[
 {k:'sleepH', n:'Sleep',u:'h',step:.25,rng:[-2,3],eff:d=>({recovery:d*11,mental:d*8,exec:d*7,motivation:d*5,physical:d*4}),note:'the highest-leverage input in this model'},
 {k:'vo2',n:'VO₂max',u:'ml/kg/min',step:.5,rng:[-10,20],eff:d=>({physical:d*1.6,mental:d*0.5,recovery:d*0.7,motivation:d*0.3}),note:'the strongest modifiable predictor of all-cause mortality'},
 {k:'bodyfat',n:'Body fat',u:'%',step:.5,rng:[-15,10],eff:d=>({physical:-d*1.5,mental:-d*0.4,motivation:-d*0.4,recovery:-d*0.5}),note:'via insulin sensitivity and inflammation'},
 {k:'weight',n:'Body weight',u:'kg',step:.5,rng:[-20,15],eff:d=>({physical:-d*0.55,mental:-d*0.15,recovery:-d*0.2}),note:'via cardiovascular load and body composition'},
 {k:'hrv',n:'HRV',u:'ms',step:2,rng:[-30,60],eff:d=>({recovery:d*0.35,mental:d*0.12,physical:d*0.1}),note:'a readout of autonomic recovery more than a lever itself'},
 {k:'tsh',n:'TSH',u:'mIU/L',step:.1,rng:[-4,6],lab:'TSH',eff:(d,c)=>{const dist=Math.abs((c==null?2.5:c)+d-1.6)-Math.abs((c==null?2.5:c)-1.6);
   return{mental:-dist*7,physical:-dist*8,motivation:-dist*6,recovery:-dist*4}},note:'energy falls off in both directions from the middle of the range'},
 {k:'ferritin',n:'Ferritin',u:'ng/mL',step:5,rng:[-40,120],lab:'Ferritin',eff:(d,c)=>{const cc=c==null?35:c;
   const g=Math.max(0,Math.min(1,(cc+d-25)/60))-Math.max(0,Math.min(1,(cc-25)/60));
   return{physical:g*14,mental:g*9,motivation:g*7}},note:'benefit only up to repletion — more is not better'},
 {k:'testo',n:'Total testosterone',u:'ng/dL',step:25,rng:[-200,400],lab:'Total testosterone',eff:(d,c)=>{const cc=c==null?450:c;
   const g=Math.max(0,Math.min(1,(cc+d-250)/450))-Math.max(0,Math.min(1,(cc-250)/450));
   return{motivation:g*16,physical:g*12,mental:g*6}},note:'plateaus once inside the normal range'},
 {k:'deepWork',n:'Deep work',u:'h',step:.5,rng:[-4,6],eff:d=>({motivation:d*3.5}),note:'output and motivation reinforce each other'}
];
export function twinBase(){const b={};
  TWIN.forEach(t=>{if(t.lab){const r=S.labs.filter(x=>x.marker===t.lab&&!isNaN(parseFloat(x.value))).sort((a,c)=>c.date.localeCompare(a.date))[0];
      b[t.k]=r?parseFloat(r.value):null}
    else{const l=lastMet(t.k);b[t.k]=l?l.v:null}});
  return b}
export function twinProject(deltas){
  const e=energyModel(today()),base=twinBase(),contrib=[];
  const out={mental:e.mental,physical:e.physical,motivation:e.motivation,exec:e.exec,recovery:e.recovery};
  TWIN.forEach(t=>{const d=+deltas[t.k]||0; if(!d)return;
    const eff=t.eff(d,base[t.k]); let tot=0;
    Object.keys(eff).forEach(k=>{if(out[k]!=null){out[k]+=eff[k];tot+=eff[k]}});
    contrib.push({n:t.n,d,u:t.u,impact:tot})});
  Object.keys(out).forEach(k=>out[k]=Math.max(0,Math.min(100,Math.round(out[k]))));
  return{...out,overall:Math.round(out.mental*.3+out.physical*.22+out.motivation*.18+out.exec*.2+out.recovery*.1),
    base:e.overall,contrib:contrib.sort((a,b)=>Math.abs(b.impact)-Math.abs(a.impact))}}

/* ==========================================================================
   BRAIN NETWORK — neurotransmitter systems your stack actually touches
   ========================================================================== */
export const NTS=[
 {k:'dopamine',n:'Dopamine',c:'#7c5cff',d:'Drive, reward prediction, task initiation and motor control. The system most tied to wanting rather than liking.'},
 {k:'norad',n:'Noradrenaline',c:'#ff5f7e',d:'Alertness, vigilance, signal-to-noise in cortex. Too little and attention drifts; too much and it becomes anxiety.'},
 {k:'serotonin',n:'Serotonin',c:'#3ddc97',d:'Mood, satiety, impulse restraint and sleep architecture. The most crowded system in this library for interaction risk.'},
 {k:'acetylcholine',n:'Acetylcholine',c:'#4da8ff',d:'Attention, encoding of new memories, and cortical plasticity. The main target of the racetam and choline family.'},
 {k:'glutamate',n:'Glutamate',c:'#ffc95c',d:'The primary excitatory transmitter — learning and long-term potentiation, but excitotoxic in excess.'},
 {k:'gaba',n:'GABA',c:'#00e5b0',d:'The primary inhibitory transmitter. Calm, sleep onset and seizure threshold.'},
 {k:'histamine',n:'Histamine',c:'#ff9556',d:'Wakefulness and arousal. Blocking it is why old antihistamines sedate and why they blunt cognition.'},
 {k:'orexin',n:'Orexin',c:'#9d7bff',d:'The wake-stabilising system. Modafinil works partly here; its loss causes narcolepsy.'},
 {k:'adenosine',n:'Adenosine',c:'#63707f',d:'Sleep pressure. It accumulates all day; caffeine blocks its receptors rather than removing the pressure.'},
 {k:'endorphin',n:'Opioid',c:'#f472b6',d:'Analgesia, reward and respiratory drive. The system behind both relief and the overdose risk.'}
];
export const NT_FROM_TAG={
 dopa:{dopamine:2}, dopa_block:{dopamine:-3}, d2_agonist:{dopamine:2},
 sero_strong:{serotonin:3}, sero_mod:{serotonin:1.5},
 maoi:{dopamine:2,serotonin:2,norad:2}, stimulant:{dopamine:2,norad:2},
 sympatho:{norad:2}, cholinergic:{acetylcholine:2}, ache_inh:{acetylcholine:3},
 anticholinergic:{acetylcholine:-3}, gaba:{gaba:2}, sedative:{gaba:1,histamine:-1},
 nmda_block:{glutamate:-2}, opioid:{endorphin:3}, seizure:{glutamate:1,gaba:-1}
};
export const NT_OVERRIDE={
 caff:{adenosine:-3,dopamine:1,norad:1}, lthecaff:{adenosine:-2,gaba:1},
 modaf:{orexin:2,histamine:2,dopamine:1.5,norad:1}, modafArm:{orexin:2,histamine:2,dopamine:1.5},
 nicot:{acetylcholine:3,dopamine:2,norad:1}, thean:{gaba:1.5,glutamate:-1},
 melat:{gaba:.5}, glycine:{gaba:1.5,glutamate:-.5}, memant:{glutamate:-2},
 agpc:{acetylcholine:3}, citicol:{acetylcholine:2.5,dopamine:1}, huper:{acetylcholine:3},
 alcar:{acetylcholine:1.5}, bacopa:{acetylcholine:1.5,serotonin:1},
 tyros:{dopamine:2,norad:2}, '5htp':{serotonin:3}, tryp:{serotonin:2},
 mggly:{glutamate:-1,gaba:1}, mgthr:{glutamate:-1}, pirac:{acetylcholine:1.5,glutamate:1},
 noopept:{acetylcholine:1.5,glutamate:1}, phenylp:{dopamine:2,norad:2},
 aniracet:{glutamate:1.5,acetylcholine:1}, sulbut:{dopamine:1.5,acetylcholine:1},
 phenib:{gaba:3}, kratom:{endorphin:2.5,norad:1}, tianep:{endorphin:3,glutamate:-1},
 antihist:{histamine:-3,acetylcholine:-2}, levocet:{histamine:-2},
 lions:{acetylcholine:.5}, rhodi:{dopamine:1,serotonin:1,norad:1},
 ashwa:{gaba:1.5}, valer:{gaba:2}, kava:{gaba:2.5}, apige:{gaba:1.5}, gabaOral:{gaba:.5}
};
export function ntProfile(list){
  const items=list||active(), out={};
  NTS.forEach(t=>out[t.k]={v:0,items:[]});
  items.forEach(it=>{
    const eff={}; const tg=tagsOf(it);
    tg.forEach(t=>{const m=NT_FROM_TAG[t]; if(m)Object.keys(m).forEach(k=>eff[k]=(eff[k]||0)+m[k])});
    const ov=it.ref&&NT_OVERRIDE[it.ref];
    if(ov)Object.keys(ov).forEach(k=>eff[k]=ov[k]);
    Object.keys(eff).forEach(k=>{if(!out[k]||!eff[k])return;
      out[k].v+=eff[k]; out[k].items.push({n:it.name,d:eff[k],id:it.id,ref:it.ref})});
  });
  const max=Math.max(4,...NTS.map(t=>Math.abs(out[t.k].v)));
  NTS.forEach(t=>{out[t.k].pct=Math.round(Math.abs(out[t.k].v)/max*100);
    out[t.k].dir=out[t.k].v>0?1:out[t.k].v<0?-1:0;
    out[t.k].items.sort((a,b)=>Math.abs(b.d)-Math.abs(a.d))});
  return out}

/* ==========================================================================
   HUMAN SYSTEMS MAP — the dependency chain, root cause to outcome
   ========================================================================== */
export const SYSMAP=[
 {k:'sleep',n:'Sleep',tier:0,ic:'moon',dep:[],d:'Everything downstream is capped by this. Duration, timing and architecture.',
  metric:()=>{const s=avgMet('sleepH',14);return s?Math.min(100,Math.round(s.v/8*100)):null},lever:'Fixed wake time, morning light, caffeine cutoff 8–10 h before bed.'},
 {k:'circadian',n:'Circadian rhythm',tier:0,ic:'sun',dep:[],d:'The clock that decides when sleep, cortisol, temperature and alertness happen.',
  metric:()=>{const s=avgMet('sunlight',14),c=avgMet('caffLast',14);let v=0,n=0;
    if(s){v+=Math.min(100,s.v/20*100);n++} if(c){v+=Math.min(100,c.v/10*100);n++} return n?Math.round(v/n):null},
  lever:'Light in the first hour awake; darkness in the last. Consistency beats duration.'},
 {k:'nutrition',n:'Nutrition & micronutrients',tier:0,ic:'flask',dep:[],d:'Substrate. Iron, B12, D, magnesium and protein are the usual limiters.',
  metric:()=>{const m=['Ferritin','25(OH)D','B12'].map(k=>S.labs.some(x=>x.marker===k));
    return Math.round(m.filter(Boolean).length/3*100)},lever:'Test rather than guess. Ferritin, 25(OH)D, B12, TSH.'},
 {k:'mito',n:'Mitochondrial function',tier:1,ic:'zap',dep:['sleep','nutrition'],d:'ATP supply. Downstream of sleep, substrate and aerobic capacity.',
  metric:()=>{const v=lastMet('vo2');return v?Math.min(100,Math.round(v.v/55*100)):null},
  lever:'Zone 2 aerobic work is the only reliable lever here. Supplements are marginal by comparison.'},
 {k:'hormones',n:'Hormonal axis',tier:1,ic:'target',dep:['sleep','nutrition'],d:'Thyroid, cortisol, testosterone, insulin. Sets the gain on everything else.',
  metric:()=>{const has=['TSH','Total testosterone','Fasting insulin'].filter(k=>S.labs.some(x=>x.marker===k));
    return Math.round(has.length/3*100)},lever:'Thyroid first if you have a history of thyroidectomy or RAI — everything else is downstream of it.'},
 {k:'recovery',n:'Recovery capacity',tier:2,ic:'shield',dep:['sleep','mito'],d:'Autonomic balance. The buffer that lets you push without breaking.',
  metric:()=>{const e=energyModel();return e.hasData?e.recovery:null},lever:'Load management and sleep. HRV is the readout, not the lever.'},
 {k:'energy',n:'Energy',tier:2,ic:'zap',dep:['mito','hormones'],d:'The subjective and physical capacity you actually notice.',
  metric:()=>{const e=energyModel();return e.hasData?e.overall:null},lever:'Fix the tier below rather than stimulating this one.'},
 {k:'exec',n:'Executive function',tier:3,ic:'today',dep:['energy','recovery'],d:'Focus, initiation, working memory, planning, impulse control.',
  metric:()=>{const e=execScore();return e?e.score:null},lever:'Protect the first 3 hours after waking. Reduce decisions before deep work.'},
 {k:'deepwork',n:'Deep work',tier:4,ic:'pen',dep:['exec'],d:'Hours of undistracted cognitive output — the thing executive function buys you.',
  metric:()=>{const d=avgMet('deepWork',14);return d?Math.min(100,Math.round(d.v/6*100)):null},
  lever:'Block it before anything else touches the calendar.'},
 {k:'business',n:'Resources',tier:5,ic:'chart',dep:['deepwork'],d:'Output that compounds — revenue, skills, assets, optionality.',
  metric:()=>{const p=PILLARS.find(x=>x.k==='resources');return p.calc()},lever:'Consistency of deep work over months, not intensity over days.'},
 {k:'peace',n:'Peace',tier:5,ic:'shield',dep:['recovery','business'],d:'Whether the whole system is sustainable or quietly borrowing from the future.',
  metric:()=>{const p=PILLARS.find(x=>x.k==='peace');return p.calc()},lever:'If Energy and Resources rise while this falls, the strategy is not working.'}
];

/* ==========================================================================
   KNOWLEDGE GRAPH — molecular targets, pathways and outcomes
   ========================================================================== */
export const KNODES={
 ppard:{n:'PPARδ',t:'receptor',d:'Nuclear receptor driving fatty acid oxidation and type I fibre gene expression in muscle.'},
 ppara:{n:'PPARα',t:'receptor',d:'Nuclear receptor governing hepatic fatty acid oxidation and triglyceride clearance.'},
 pparg:{n:'PPARγ',t:'receptor',d:'Adipocyte differentiation and insulin sensitisation.'},
 ampk:{n:'AMPK',t:'pathway',d:'The cellular low-energy sensor. Switches on catabolism, glucose uptake and mitochondrial biogenesis.'},
 mtor:{n:'mTOR',t:'pathway',d:'The growth and anabolism sensor. Opposes autophagy; central to the longevity trade-off.'},
 pgc1a:{n:'PGC-1α',t:'pathway',d:'Master regulator of mitochondrial biogenesis, downstream of AMPK and exercise.'},
 sirt:{n:'Sirtuins',t:'pathway',d:'NAD-dependent deacetylases linking energy status to gene expression and repair.'},
 nad:{n:'NAD+',t:'metabolite',d:'Redox cofactor and substrate for sirtuins and PARPs. Falls with age.'},
 autophagy:{n:'Autophagy',t:'process',d:'Cellular recycling of damaged components. Induced by fasting, exercise and mTOR inhibition.'},
 mito:{n:'Mitochondria',t:'organelle',d:'ATP production, calcium buffering and reactive oxygen species signalling.'},
 fatox:{n:'Fat oxidation',t:'process',d:'Using fatty acids as fuel, sparing glycogen at submaximal intensity.'},
 bdnf:{n:'BDNF',t:'growth factor',d:'Neurotrophin supporting synaptic plasticity, hippocampal neurogenesis and mood.'},
 ngf:{n:'NGF',t:'growth factor',d:'Supports cholinergic neuron survival and peripheral nerve repair.'},
 creb:{n:'CREB',t:'transcription',d:'Transcription factor converting sustained signalling into long-term memory.'},
 nmda:{n:'NMDA receptor',t:'receptor',d:'Coincidence detector for long-term potentiation; excitotoxic when overactivated.'},
 ampa:{n:'AMPA receptor',t:'receptor',d:'Fast excitatory transmission; trafficking of these receptors is how synapses strengthen.'},
 nachr:{n:'Nicotinic ACh receptor',t:'receptor',d:'Fast cholinergic transmission; α7 and α4β2 subtypes dominate cognition.'},
 machr:{n:'Muscarinic ACh receptor',t:'receptor',d:'Slow cholinergic modulation of attention, memory and autonomic function.'},
 d1d2:{n:'Dopamine receptors',t:'receptor',d:'D1 supports working memory in prefrontal cortex; D2 supports motivation and motor gating.'},
 adrb:{n:'Adrenergic receptors',t:'receptor',d:'Alpha and beta subtypes mediating arousal, heart rate and vascular tone.'},
 hpa:{n:'HPA axis',t:'axis',d:'Hypothalamic-pituitary-adrenal stress axis producing cortisol.'},
 hpt:{n:'HPT axis',t:'axis',d:'Thyroid axis setting basal metabolic rate and mitochondrial density.'},
 hpg:{n:'HPG axis',t:'axis',d:'Gonadal axis governing testosterone and oestrogen.'},
 igf:{n:'GH / IGF-1',t:'axis',d:'Growth axis — anabolic, and inversely associated with longevity in model organisms.'},
 nrf2:{n:'NRF2',t:'pathway',d:'Master antioxidant response, inducing phase-II detoxification enzymes.'},
 nfkb:{n:'NF-κB',t:'pathway',d:'Central inflammatory transcription factor.'},
 insulin:{n:'Insulin signalling',t:'pathway',d:'Nutrient sensing and glucose disposal; insulin resistance is upstream of much chronic disease.'},
 plasticity:{n:'Neuroplasticity',t:'outcome',d:'The capacity to encode new structure — the substrate of learning.'},
 memory:{n:'Memory formation',t:'outcome',d:'Encoding, consolidation and retrieval.'},
 endurance:{n:'Endurance',t:'outcome',d:'Sustained submaximal output; VO₂max and substrate efficiency.'},
 focus:{n:'Focus & attention',t:'outcome',d:'Sustained, selective and executive attention.'},
 longevity:{n:'Healthspan',t:'outcome',d:'Years of function, not just years alive.'},
 sleepq:{n:'Sleep quality',t:'outcome',d:'Depth, continuity and architecture rather than time in bed.'}
};
export const KEDGES=[
 ['ppard','fatox','drives'],['ppard','mito','increases'],['fatox','endurance','supports'],
 ['ampk','pgc1a','activates'],['pgc1a','mito','builds'],['mito','endurance','supports'],['mito','longevity','supports'],
 ['ampk','mtor','inhibits'],['mtor','autophagy','inhibits'],['autophagy','longevity','supports'],
 ['nad','sirt','fuels'],['sirt','longevity','supports'],['nad','mito','supports'],
 ['bdnf','plasticity','drives'],['plasticity','memory','enables'],['creb','memory','consolidates'],
 ['nmda','plasticity','gates'],['ampa','plasticity','expresses'],['nmda','creb','signals to'],
 ['nachr','focus','supports'],['machr','memory','supports'],['ngf','plasticity','supports'],
 ['d1d2','focus','modulates'],['adrb','focus','modulates'],
 ['hpt','mito','sets rate of'],['hpt','endurance','supports'],['hpa','sleepq','disrupts'],
 ['hpg','plasticity','modulates'],['igf','mtor','activates'],['igf','longevity','trades off'],
 ['nrf2','longevity','supports'],['nfkb','longevity','opposes'],['nrf2','nfkb','suppresses'],
 ['insulin','mtor','activates'],['insulin','longevity','opposes'],['ampk','insulin','improves'],
 ['sleepq','plasticity','consolidates'],['sleepq','focus','enables'],['ppara','fatox','drives'],
 ['pparg','insulin','improves'],['fatox','longevity','supports']
];
export const KCOMPOUND={
 cardar:['ppard','fatox','mito'], metfor:['ampk','mtor','insulin'], berber:['ampk','insulin'],
 rapa:['mtor','autophagy'], nmn:['nad','sirt'], nr:['nad','sirt'], nadinj:['nad'],
 resver:['sirt','ampk'], spermi:['autophagy'], urolith:['mito','autophagy'],
 creat:['mito','memory'], coq10:['mito'], pqq:['pgc1a','mito'], ala:['ampk','mito'],
 lions:['ngf','plasticity'], dihexa:['plasticity','bdnf'], semax:['bdnf','plasticity'],
 noopept:['bdnf','ampa','plasticity'], pirac:['ampa','plasticity'], aniracet:['ampa'],
 bacopa:['machr','memory','plasticity'], agpc:['nachr','machr','focus'], citicol:['nachr','d1d2','focus'],
 huper:['machr','nachr','memory'], nicot:['nachr','focus'], memant:['nmda'],
 caff:['adrb','focus'], modaf:['d1d2','focus'], tyros:['d1d2','adrb'],
 levo:['hpt'], liothy:['hpt'], lugol:['hpt'], ashwa:['hpa','hpt'], rhodi:['hpa'],
 trt:['hpg'], enclo:['hpg'], mk677:['igf','mtor'], ipam:['igf'], cjc:['igf'], tesamor:['igf'],
 sulfo:['nrf2'], curcu:['nfkb'], omega3:['nfkb'], boswel:['nfkb'],
 melat:['sleepq'], glycine:['sleepq'], mggly:['sleepq','nmda'], thean:['sleepq','focus'],
 pioglit:['pparg','insulin'], fenofib:['ppara'], acarbose:['insulin'], canagli:['insulin','ampk'],
 sema:['insulin'], tirze:['insulin'], vitd:['longevity'], tmg:['nad']
};
export function kgFor(id){
  const outE=KEDGES.filter(e=>e[0]===id).map(e=>({to:e[1],rel:e[2]}));
  const inE=KEDGES.filter(e=>e[1]===id).map(e=>({from:e[0],rel:e[2]}));
  const comps=Object.keys(KCOMPOUND).filter(c=>KCOMPOUND[c].includes(id));
  return{node:KNODES[id],outE,inE,comps,inStack:comps.filter(c=>active().some(x=>x.ref===c))}}

/* ==========================================================================
   PHARMACOKINETICS — for the compound timeline and simulator
   ========================================================================== */
export const PK={
 caff:{tmax:.75,half:5},modaf:{tmax:2.5,half:13},modafArm:{tmax:3,half:15},
 nicot:{tmax:.3,half:2},phenylp:{tmax:1,half:4},noopept:{tmax:.3,half:.5},
 pirac:{tmax:1,half:5},aniracet:{tmax:.4,half:.5},oxirac:{tmax:1,half:8},pramir:{tmax:2,half:6},
 huper:{tmax:1,half:12},agpc:{tmax:1,half:4},citicol:{tmax:1,half:56},
 thean:{tmax:.8,half:3},tyros:{tmax:1.5,half:2.5},'5htp':{tmax:1.5,half:2.5},
 melat:{tmax:.75,half:.8},glycine:{tmax:.7,half:1},mggly:{tmax:2,half:8},
 creat:{tmax:1.5,half:3},sertral:{tmax:6,half:26},escital:{tmax:4,half:30},fluox:{tmax:6,half:96},
 venlaf:{tmax:5.5,half:11},bupro:{tmax:3,half:21},trazo:{tmax:1.5,half:7},
 zolpid:{tmax:1.2,half:2.5},benzoAlp:{tmax:1.2,half:11},diazep:{tmax:1.2,half:48},
 metopr:{tmax:2,half:4},propran:{tmax:1.5,half:4},amlod:{tmax:8,half:40},
 atorva:{tmax:2,half:14},rosuva:{tmax:4,half:19},simva:{tmax:1.5,half:2},
 levo:{tmax:2.5,half:168},liothy:{tmax:2.5,half:24},metfor:{tmax:2.5,half:5},
 sildena:{tmax:1,half:4},tadal:{tmax:2,half:17.5},berber:{tmax:4,half:8},
 tramad:{tmax:2,half:6},oxycod:{tmax:1.5,half:4},morphine:{tmax:1,half:3},
 gabapen:{tmax:3,half:6},pregab:{tmax:1.2,half:6},lamotr:{tmax:2,half:29},
 ashwa:{tmax:2,half:6},rhodi:{tmax:1,half:4},sulbut:{tmax:1.5,half:5},
 phenib:{tmax:2.5,half:5},kratom:{tmax:1,half:24},cbd:{tmax:2.5,half:22},
 vitd:{tmax:12,half:360},omega3:{tmax:5,half:48},ala:{tmax:.5,half:.5},
 nmn:{tmax:.5,half:1},nr:{tmax:.5,half:2.5},alcar:{tmax:3.5,half:4.5}
};
export function pkOf(id){
  if(PK[id])return PK[id];
  const l=libOf(id); if(!l)return{tmax:1.5,half:6,est:true};
  const byCat={vitamin:{tmax:3,half:24},mineral:{tmax:2.5,half:16},amino:{tmax:1.5,half:3},
    herb:{tmax:2,half:6},noot:{tmax:1.5,half:5},longev:{tmax:2,half:8},
    peptide:{tmax:1,half:3},hormone:{tmax:1.5,half:4},gut:{tmax:1,half:4},rx:{tmax:2,half:8}};
  return{...(byCat[l.c]||{tmax:2,half:6}),est:true}}
export function pkCurve(id,doseH,hours){
  const{tmax,half}=pkOf(id); const ke=Math.log(2)/half, ka=Math.max(ke*1.35,Math.log(2)/Math.max(.15,tmax/2.2));
  const pts=[]; const peakT=Math.log(ka/ke)/(ka-ke);
  const peakV=(Math.exp(-ke*peakT)-Math.exp(-ka*peakT))||1;
  for(let t=0;t<=hours;t+=.25){
    const dt=t-doseH;
    pts.push({t,v:dt<0?0:Math.max(0,(Math.exp(-ke*dt)-Math.exp(-ka*dt))/peakV)})}
  return{pts,tmax,half,est:pkOf(id).est}}

/* ==========================================================================
   COMPOUND SIMULATOR — projected effects with evidence grading
   ========================================================================== */
export const EFFECTS={
 cardar:[['Endurance',85,1],['Fat oxidation',70,1],['HDL cholesterol',40,2],['LDL cholesterol',-30,2],['Cancer risk (rodent, multi-organ)',95,1]],
 creat:[['Strength & power',70,5],['Lean mass',50,5],['Cognition under stress',30,3],['Serum creatinine (assay artefact)',40,5]],
 modaf:[['Wakefulness',85,5],['Sustained attention',55,4],['Sleep quality that night',-45,4],['Contraceptive efficacy',-60,5]],
 mk677:[['IGF-1',80,3],['Appetite',85,3],['Lean mass',35,2],['Fasting glucose',45,3],['Water retention',60,3]],
 ashwa:[['Perceived stress',-55,4],['Cortisol',-35,4],['Sleep quality',40,3],['Thyroid hormone output',30,3],['Emotional range',-25,2]],
 berber:[['HbA1c',-45,4],['Fasting glucose',-50,4],['LDL cholesterol',-30,4],['GI tolerance',-45,4]],
 nmn:[['Blood NAD+',65,3],['Measurable clinical benefit',15,2]],
 bacopa:[['Memory acquisition',40,4],['Recall speed',30,4],['GI upset',-35,4],['Sedation',-25,3]],
 caff:[['Alertness',70,5],['Endurance performance',35,5],['Sleep depth if late',-65,5],['Tolerance within days',-50,5]],
 omega3:[['Triglycerides',-40,5],['Bleeding time',30,4],['Atrial fibrillation risk at high dose',25,3]],
 tongkat:[['Free testosterone',30,3],['Perceived stress',-30,3],['Libido',35,3]],
 rapa:[['Autophagy',70,2],['Immune function',-45,4],['Mouse lifespan',80,1],['Human lifespan evidence',5,1]],
 trt:[['Lean mass',70,5],['Libido & mood',65,5],['Haematocrit',55,5],['Fertility',-85,5],['Natural production',-90,5]],
 sema:[['Body weight',-65,5],['HbA1c',-55,5],['Lean mass without resistance training',-45,4],['GI side effects',-60,5]]
};
export function simulate(id,weeks){
  const l=libOf(id); if(!l)return null;
  const eff=EFFECTS[id]||[[l.u.split(',')[0].replace(/^\w/,c=>c.toUpperCase()),Math.min(70,l.e*14),l.e]];
  const ramp=Math.min(1,Math.max(.15,weeks/8));
  const pk=pkOf(id);
  return{lib:l,pk,weeks,
    rows:eff.map(([n,mag,ev])=>({n,mag:Math.round(mag*ramp),ev,
      dir:mag>0?'up':'down'})).sort((a,b)=>Math.abs(b.mag)-Math.abs(a.mag)),
    unknowns:l.un||(l.e<=2?'Long-term human safety data are absent for this compound. What you see over 12 weeks says nothing about 12 months.':'Individual response varies more than any average effect size suggests.'),
    risk:l.w}}

/* ==========================================================================
   COGNITIVE BATTERY — five short tests, scored 0-100
   ========================================================================== */
export const COGTESTS=[
 {k:'rt',n:'Reaction time',d:'Tap the moment the panel turns green. Five trials.',unit:'ms',lower:true,good:220,bad:450},
 {k:'wm',n:'Working memory',d:'Remember the digit sequence, then type it back. It gets longer.',unit:'span',lower:false,good:9,bad:4},
 {k:'att',n:'Attention',d:'Tap only the target letter. Ignore everything else.',unit:'%',lower:false,good:96,bad:70},
 {k:'ps',n:'Processing speed',d:'Match the symbol to its number as fast as you can.',unit:'correct',lower:false,good:35,bad:12},
 {k:'flex',n:'Mental flexibility',d:'The rule switches between colour and shape. Keep up.',unit:'%',lower:false,good:92,bad:60}
];
export function cogNorm(t,raw){
  const c=COGTESTS.find(x=>x.k===t); if(!c||raw==null)return null;
  const p=c.lower?(c.bad-raw)/(c.bad-c.good):(raw-c.bad)/(c.good-c.bad);
  return Math.max(0,Math.min(100,Math.round(p*100)))}
export function cogSave(res){
  const parts=COGTESTS.map(t=>cogNorm(t.k,res[t.k])).filter(v=>v!=null);
  const rec={date:today(),raw:res,parts:{},score:parts.length?Math.round(parts.reduce((a,b)=>a+b,0)/parts.length):0};
  COGTESTS.forEach(t=>rec.parts[t.k]=cogNorm(t.k,res[t.k]));
  S.cog=S.cog||[]; S.cog=S.cog.filter(x=>x.date!==today()); S.cog.push(rec); save();
  emit('CognitiveTested',rec);
  return rec}
export function cogLatest(){return (S.cog&&S.cog.length)?S.cog[S.cog.length-1]:null}
export function cogTrend(){return (S.cog||[]).slice(-16).map(r=>({v:r.score,x:r.date.slice(5),l:r.date}))}

/* ==========================================================================
   RECOMMENDATIONS — limiting factors ranked by expected return
   ========================================================================== */
export function limiters(){
  const out=[],e=energyModel(),b=bioAge();
  const add=(t,why,roi,how,area)=>out.push({t,why,roi,how,area});
  const lab=k=>{const r=S.labs.filter(x=>x.marker===k&&!isNaN(parseFloat(x.value))).sort((a,c)=>c.date.localeCompare(a.date))[0];
    return r?parseFloat(r.value):null};
  const slp=avgMet('sleepH',14),debt=sleepDebt(),vo2=lastMet('vo2'),hrv=lastMet('hrv');
  const tsh=lab('TSH'),fer=lab('Ferritin'),vd=lab('25(OH)D'),b12=lab('B12'),crp=lab('hs-CRP');
  if(slp&&slp.v<7)add('Sleep duration below 7 h','Averaging '+(Math.round(slp.v*10)/10)+' h over 14 days. Nothing downstream — executive function, recovery, hormones — recovers past this ceiling.',95,'Fix wake time first, then work bedtime earlier in 15-minute steps. Caffeine cutoff 8–10 h before bed.','Sleep');
  else if(!slp)add('Sleep is not being measured','You cannot manage the highest-leverage input in this model without logging it.',80,'Log sleep duration nightly for two weeks — that alone will tell you more than most supplements.','Sleep');
  if(debt&&debt.h>5)add('Sleep debt of '+debt.h+' h','Accumulated shortfall over the last week is suppressing recovery and executive function right now.',85,'One or two 9-hour nights, not a lie-in at the weekend.','Sleep');
  if(tsh!=null&&(tsh>2.5||tsh<0.4))add('Thyroid is outside the middle of the range','TSH '+tsh+'. With a thyroidectomy or RAI history this is the single biggest determinant of energy, and everything else you try is downstream of it.',97,'Discuss dose adjustment with your endocrinologist. Recheck 6–8 weeks after any change; keep minerals 4 h away from the dose.','Thyroid');
  else if(tsh==null)add('No thyroid result on file','Given your history this is the first thing to establish, not the last.',92,'Get TSH, free T4 and free T3 drawn at a consistent time relative to your dose.','Thyroid');
  if(fer!=null&&fer<50)add('Ferritin is low-normal ('+fer+')','Iron stores below about 50 ng/mL commonly cause fatigue and poor exercise tolerance even with normal haemoglobin.',88,'Discuss repletion with your doctor. Alternate-day dosing absorbs better; keep it 4 h from levothyroxine.','Nutrition');
  else if(fer==null)add('Ferritin has never been measured','Iron deficiency is the most common reversible cause of fatigue and is invisible without a test.',75,'Add ferritin and transferrin saturation to your next blood draw.','Nutrition');
  if(vd!=null&&vd<30)add('Vitamin D is low ('+vd+')','Below 30 ng/mL is associated with fatigue, poor mood and reduced immune function.',60,'Supplement with D3 alongside dietary fat and retest at 8–12 weeks.','Nutrition');
  if(b12!=null&&b12<400)add('B12 is low-normal ('+b12+')','Metformin, PPIs and vegetarian diets all deplete it, and nerve damage precedes obvious anaemia.',55,'Check methylmalonic acid if symptoms are present; supplement methylcobalamin.','Nutrition');
  if(crp!=null&&crp>2)add('Inflammation is elevated (hs-CRP '+crp+')','Chronic inflammation suppresses energy, mood and recovery, and drives biological ageing.',70,'Look for the source — sleep loss, visceral fat, gum disease, overtraining — rather than layering antioxidants on top.','Recovery');
  if(vo2&&vo2.v<45)add('Aerobic capacity is the ceiling','VO₂max '+vo2.v+'. This is the strongest modifiable predictor of both energy and long-term mortality.',90,'Three to four hours a week of zone 2 plus one interval session. It moves in 8–12 weeks.','Fitness');
  else if(!vo2)add('VO₂max unknown','You cannot improve the metric with the largest effect on this model without knowing it.',65,'Estimate from a wearable or a submaximal test.','Fitness');
  if(hrv&&e.recovery<55)add('Recovery is suppressed','HRV and sleep data suggest you are accumulating load faster than you are clearing it.',72,'Take a deload week. Recovery is what converts training into adaptation.','Recovery');
  const ad=adherence(30); if(ad&&ad.pct<70)add('Protocol adherence is '+ad.pct+'%','You cannot evaluate anything you are taking inconsistently — the data is noise.',50,'Cut the stack to what you will actually take daily. Five things at 95% beats fifteen at 50%.','Protocol');
  const f=computeFlags().filter(x=>x.s==='crit'||x.s==='high');
  if(f.length)add(f.length+' priority interaction flag'+(f.length>1?'s':''),'Unresolved interaction risk is a downside with no upside — it costs you nothing to check.',86,'Take the printable stack sheet to a pharmacist. It is free almost everywhere.','Safety');
  const peptides=active().filter(x=>x.cat==='peptide');
  if(peptides.length)add(peptides.length+' unapproved research compound'+(peptides.length>1?'s':'')+' in the stack','These carry unknown long-term risk and no purity guarantee, and they are rarely the actual limiting factor.',68,'Fix sleep, thyroid, iron and aerobic fitness first. Those have known effect sizes and known safety.','Safety');
  if(!out.length)add('No clear limiting factor','Either everything measured is in good shape, or there is not enough data yet to find the bottleneck.',30,'Log sleep, HRV and executive function daily for two weeks, and get a basic blood panel.','General');
  return out.sort((a,b)=>b.roi-a.roi)}

/* ==========================================================================
   STREAKS & ACHIEVEMENTS
   ========================================================================== */
export const STREAKDEFS=[
 {k:'journal',n:'Energy journal',ic:'pen',has:d=>{const l=S.log[d]||{};return SCALES.some(([s])=>l[s])||!!l.notes}},
 {k:'doses',n:'Protocol',ic:'checks',has:d=>{const ds=dosesFor(d).filter(x=>(x.it.freq||{}).t!=='prn');
   if(!ds.length)return false;const t=taken(d);return ds.every(x=>t.includes(x.key))}},
 {k:'sleep',n:'Sleep logged',ic:'moon',has:d=>met(d).sleepH!=null},
 {k:'exercise',n:'Movement',ic:'zap',has:d=>(met(d).trainMin||0)>=20||(met(d).steps||0)>=7000},
 {k:'exec',n:'Executive check-in',ic:'today',has:d=>!!execScore(d)},
 {k:'deepwork',n:'Deep work',ic:'target',has:d=>(met(d).deepWork||0)>=2}
];
export function streak(def){
  let cur=0,best=0,run=0;
  for(let i=0;i<400;i++){const d=addDays(today(),-i);
    if(def.has(d)){run++; if(i===cur)cur=run} else {best=Math.max(best,run);run=0; if(i===0)cur=0; if(cur&&i>cur)break}}
  best=Math.max(best,run,cur);
  let c=0; for(let i=0;i<400;i++){if(def.has(addDays(today(),-i)))c++;else break}
  return{cur:c,best}}
export const ACHIEVEMENTS=[
 {id:'first',n:'First Signal',d:'Log your first journal entry',ic:'pen',test:()=>Object.keys(S.log).some(d=>(S.log[d]||{}).notes||SCALES.some(([s])=>S.log[d][s]))},
 {id:'stack5',n:'Deliberate',d:'Five compounds with a stated purpose',ic:'stack',test:()=>active().filter(x=>x.note).length>=5},
 {id:'adh30',n:'Consistency I',d:'30 days at 80% adherence or better',ic:'checks',test:()=>{const a=adherence(30);return a&&a.pct>=80}},
 {id:'adh100',n:'Consistency II',d:'100 days at 85% adherence',ic:'checks',test:()=>{const a=adherence(100);return a&&a.pct>=85}},
 {id:'adh365',n:'Iron Discipline',d:'365 days at 85% adherence',ic:'shield',test:()=>{const a=adherence(365);return a&&a.pct>=85}},
 {id:'jour30',n:'Self-Aware',d:'30-day journal streak',ic:'pen',test:()=>streak(STREAKDEFS[0]).best>=30},
 {id:'jour180',n:'Long Memory',d:'180 days journalled',ic:'book',test:()=>Object.keys(S.log).filter(d=>SCALES.some(([s])=>S.log[d][s])).length>=180},
 {id:'sleep60',n:'Sleep Priority',d:'60-day sleep logging streak',ic:'moon',test:()=>streak(STREAKDEFS[2]).best>=60},
 {id:'labs1',n:'Measured',d:'First biomarker logged',ic:'drop',test:()=>S.labs.length>=1},
 {id:'labs20',n:'Data Rich',d:'20 biomarker results',ic:'drop',test:()=>S.labs.length>=20},
 {id:'labtrend',n:'Moved a Number',d:'A tracked marker improved between two draws',ic:'chart',test:()=>{
   const by={};S.labs.forEach(r=>{const v=parseFloat(r.value);if(!isNaN(v))(by[r.marker]=by[r.marker]||[]).push({d:r.date,v})});
   return Object.keys(by).some(k=>{const rs=by[k].sort((a,b)=>a.d.localeCompare(b.d));if(rs.length<2)return false;
     const rg=RANGES[k];if(!rg)return false;const dist=v=>Math.max(0,rg[0]-v)+Math.max(0,v-rg[1]);
     return dist(rs[rs.length-1].v)<dist(rs[0].v)})}},
 {id:'cog1',n:'Baseline Set',d:'First cognitive battery completed',ic:'target',test:()=>(S.cog||[]).length>=1},
 {id:'cog10',n:'Tracked Mind',d:'10 cognitive batteries',ic:'target',test:()=>(S.cog||[]).length>=10},
 {id:'cogup',n:'Sharper',d:'Cognitive score improved 10 points from first test',ic:'sparkles',test:()=>{const c=S.cog||[];return c.length>=3&&c[c.length-1].score>=c[0].score+10}},
 {id:'exec90',n:'Executive',d:'Executive function 90+ on any day',ic:'today',test:()=>Object.keys(S.log).some(d=>{const e=execScore(d);return e&&e.score>=90})},
 {id:'vo250',n:'Engine Built',d:'VO₂max of 50 or above',ic:'zap',test:()=>{const v=lastMet('vo2');return v&&v.v>=50}},
 {id:'bioyounger',n:'Turned Back',d:'Biological age below chronological',ic:'sparkles',test:()=>{const b=bioAge();return b&&b.delta<0}},
 {id:'bio2',n:'Two Years Back',d:'Biological age 2+ years below chronological',ic:'shield',test:()=>{const b=bioAge();return b&&b.delta<=-2}},
 {id:'dw100',n:'Deep Worker',d:'100 hours of deep work logged',ic:'target',test:()=>{let s=0;Object.keys(S.metrics||{}).forEach(d=>s+=(S.metrics[d].deepWork||0));return s>=100}},
 {id:'dw1000',n:'Craftsman',d:'1,000 hours of deep work',ic:'sparkles',test:()=>{let s=0;Object.keys(S.metrics||{}).forEach(d=>s+=(S.metrics[d].deepWork||0));return s>=1000}},
 {id:'clean',n:'Cleared',d:'No critical or high interaction flags with 8+ compounds',ic:'shield',test:()=>active().length>=8&&!computeFlags().some(f=>f.s==='crit'||f.s==='high')},
 {id:'pharm',n:'Second Opinion',d:'Exported the stack sheet for a pharmacist',ic:'printer',test:()=>!!(S.seen&&S.seen.printed)}
];
export function achState(){
  S.ach=S.ach||{}; const now=[];
  ACHIEVEMENTS.forEach(a=>{let ok=false; try{ok=a.test()}catch(e){}
    if(ok&&!S.ach[a.id]){S.ach[a.id]=today();now.push(a)}
    });
  if(now.length)save();
  return{unlocked:ACHIEVEMENTS.filter(a=>S.ach[a.id]),locked:ACHIEVEMENTS.filter(a=>!S.ach[a.id]),justNow:now}}

/* ==========================================================================
   WORK MODE — correlations between health inputs and output
   ========================================================================== */
export function pearson(xs,ys){
  const n=xs.length; if(n<4)return null;
  const mx=xs.reduce((a,b)=>a+b,0)/n,my=ys.reduce((a,b)=>a+b,0)/n;
  let num=0,dx=0,dy=0;
  for(let i=0;i<n;i++){const a=xs[i]-mx,b=ys[i]-my;num+=a*b;dx+=a*a;dy+=b*b}
  if(!dx||!dy)return null; return num/Math.sqrt(dx*dy)}
export function workCorrs(days){
  days=days||90; const rows=[];
  const series={};
  const keys=['sleepH','hrv','rhr','trainMin','steps','alcohol','stress','caffLast','sunlight','deepWork','revenue','meetings'];
  keys.forEach(k=>series[k]=[]);
  series.energy=[];series.exec=[];series.mood=[];
  for(let i=0;i<days;i++){const d=addDays(today(),-i),m=met(d),l=S.log[d]||{};
    const e=(S.log[d]||S.metrics&&S.metrics[d])?energyModel(d):null,ex=execScore(d);
    keys.forEach(k=>series[k].push(m[k]!=null?m[k]:null));
    series.energy.push(e&&e.hasData?e.overall:null);
    series.exec.push(ex?ex.score:null); series.mood.push(l.mood?l.mood*20:null)}
  const targets=[['deepWork','Deep work hours'],['revenue','Revenue'],['energy','Energy score'],['exec','Executive function']];
  const drivers=[['sleepH','Sleep duration'],['hrv','HRV'],['rhr','Resting HR'],['trainMin','Training minutes'],
    ['steps','Steps'],['alcohol','Alcohol'],['stress','Stress load'],['caffLast','Caffeine cutoff'],
    ['sunlight','Morning light'],['meetings','Meeting hours'],['energy','Energy score'],['exec','Executive function'],['mood','Mood']];
  targets.forEach(([tk,tn])=>{
    drivers.forEach(([dk,dn])=>{ if(dk===tk)return;
      const xs=[],ys=[];
      for(let i=0;i<days;i++){const a=series[dk][i],b=series[tk][i];
        if(a!=null&&b!=null){xs.push(a);ys.push(b)}}
      const r=pearson(xs,ys);
      if(r!=null&&Math.abs(r)>=0.25&&xs.length>=6)rows.push({target:tn,driver:dn,r:Math.round(r*100)/100,n:xs.length})})});
  return rows.sort((a,b)=>Math.abs(b.r)-Math.abs(a.r)).slice(0,14)}

/* ==========================================================================
   RESEARCH INDEX — offline by design; launches searches rather than faking a feed
   ========================================================================== */
export const RESEARCH=[
 {t:'Thyroid & energy',q:'liothyronine combination therapy hypothyroidism quality of life',tags:['hpt']},
 {t:'Executive function & ADHD',q:'executive function working memory training adults randomized',tags:['exec']},
 {t:'PPARδ & endurance',q:'PPAR delta agonist exercise endurance skeletal muscle',tags:['ppard']},
 {t:'NAD+ precursors',q:'nicotinamide riboside NMN randomized controlled trial humans',tags:['nad']},
 {t:'VO2max & mortality',q:'cardiorespiratory fitness all-cause mortality cohort',tags:['endurance','longevity']},
 {t:'Sleep & cognition',q:'sleep extension cognitive performance randomized',tags:['sleepq']},
 {t:'Creatine & brain',q:'creatine supplementation cognition sleep deprivation',tags:['memory']},
 {t:'Ashwagandha & cortisol',q:'Withania somnifera cortisol stress randomized double-blind',tags:['hpa']},
 {t:'Rapamycin & healthspan',q:'rapamycin intermittent dosing healthspan humans',tags:['mtor','longevity']},
 {t:'Peptide safety',q:'BPC-157 human safety clinical trial',tags:['plasticity']},
 {t:'Iron & fatigue',q:'ferritin iron supplementation fatigue non-anaemic randomized',tags:['endurance']},
 {t:'Zone 2 training',q:'zone 2 training mitochondrial biogenesis lactate threshold',tags:['mito']}
];
export function pubmed(q){return 'https://pubmed.ncbi.nlm.nih.gov/?term='+encodeURIComponent(q)}

/* ==========================================================================
   VIEW: MISSION CONTROL — the goal-centric home
   ========================================================================== */
export function missionDefault(){return{statement:'Build abundant Energy, Resources and Peace',
  revTarget:'',milestones:[
   {k:'m1',n:'TSH under 2.0',lab:'TSH',target:2,dir:'below'},
   {k:'m2',n:'VO₂max above 50',met:'vo2',target:50,dir:'above'},
   {k:'m3',n:'Body fat at 15%',met:'bodyfat',target:15,dir:'below'},
   {k:'m4',n:'Sleep 8 h average',met:'sleepH',target:8,dir:'above'},
   {k:'m5',n:'Deep work 5 h/day',met:'deepWork',target:5,dir:'above'}
  ]}}
export function msProgress(ms){
  let cur=null;
  if(ms.lab){const r=S.labs.filter(x=>x.marker===ms.lab&&!isNaN(parseFloat(x.value))).sort((a,b)=>b.date.localeCompare(a.date))[0];
    cur=r?parseFloat(r.value):null}
  else if(ms.met){const a=avgMet(ms.met,14)||lastMet(ms.met);cur=a?Math.round(a.v*10)/10:null}
  if(cur==null)return{cur:null,pct:null,done:false};
  const t=+ms.target;
  let pct;
  if(ms.dir==='below')pct=cur<=t?100:Math.max(0,Math.round(100-((cur-t)/Math.max(t,1))*100));
  else pct=cur>=t?100:Math.max(0,Math.round(cur/t*100));
  return{cur,pct:Math.min(100,pct),done:ms.dir==='below'?cur<=t:cur>=t}}
export function missionPct(){
  const M=S.mission||missionDefault(); const ps=M.milestones.map(msProgress).filter(p=>p.pct!=null);
  if(!ps.length)return null; return Math.round(ps.reduce((a,b)=>a+b.pct,0)/ps.length)}