/* ==========================================================================
   ═══ SPECIALIST COUNCIL ═══
   Five domain reasoners, each with its own priors and blind spots, each
   arguing only from your data and the encoded library. These are rule-based
   expert systems, not language models — there is no network call here and
   nothing is being generated. That makes them narrow and auditable.
   ========================================================================== */
import { S, active, libOf } from '../state/store.js';
import { factNow } from '../state/facts.js';
import { computeFlags, loadBurden, tagsOf } from './interactions.js';
import { energyModel, execScore, ntProfile, cogLatest, avgMet, lastMet, SYSMAP, METRICS } from './goal-layer.js';
import { fsmState } from './fsm.js';
import { dataSufficiency } from './stats.js';
import { causalEffects } from './causal.js';
import { decide } from './decision.js';
import { hypotheses } from './hypothesis.js';
import { missingFor, confidence, seriesConsistency } from './stats.js';
export const SPECIALISTS=[
 {k:'endo',n:'Endocrinologist',ic:'target',c:'var(--warn)',
  lens:'Hormonal axes set the gain on every downstream system. I look at thyroid first, then adrenal and gonadal.',
  blind:'I over-attribute fatigue to hormones and under-weight sleep and training load.',
  reason(){
   const F=[],tsh=factNow('TSH'),t3=factNow('Free T3'),t4=factNow('Free T4'),
     testo=factNow('Total testosterone'),fer=factNow('Ferritin');
   const st=fsmState('thyroid');
   if(!tsh)F.push({w:.95,s:'high',t:'No thyroid data',
     d:'With a thyroidectomy or radioactive iodine history, thyroid status is the single most likely explanation for an energy ceiling. Reasoning without it is guesswork.',
     act:'TSH, free T4 and free T3, drawn at a consistent time relative to your dose.'});
   else{
     if(tsh.v>2.5)F.push({w:.9,s:'high',t:'Under-replaced thyroid',
       d:'TSH '+tsh.v+' mIU/L. Most people on replacement feel best between roughly 0.8 and 2.0. Above 2.5 the classic picture is fatigue, cold intolerance and slowed processing.',
       act:'Discuss a dose review. Recheck 6–8 weeks after any change.'});
     if(tsh.v<0.4)F.push({w:.9,s:'crit',t:'Over-replaced thyroid',
       d:'TSH '+tsh.v+' is suppressed. This accelerates bone loss and raises atrial fibrillation risk, and the energy it buys is borrowed.',
       act:'Dose reduction is a prescriber decision. Do not adjust it yourself.'});
     if(tsh.ageDays>180)F.push({w:.6,s:'mod',t:'Thyroid data is stale',
       d:'Your latest TSH is '+tsh.ageDays+' days old. Requirements drift with weight, season, absorption and age.',
       act:'Repeat the panel.'});
     if(!t3&&!t4)F.push({w:.5,s:'mod',t:'TSH alone is an incomplete picture',
       d:'TSH is a pituitary readout, not a tissue one. Without free T4 and free T3 you cannot see conversion problems.',
       act:'Add free T4 and free T3 to the next draw.'})}
   if(active().some(x=>x.ref==='ashwa')&&(tsh||st.state!=='unknown'))
     F.push({w:.7,s:'mod',t:'Ashwagandha alongside thyroid replacement',
       d:'Ashwagandha raises thyroid hormone output. On a fixed replacement dose that can push you toward over-replacement over weeks.',
       act:'Recheck thyroid function 6–8 weeks after starting or stopping it.'});
   if(active().some(x=>['calcium','iron','mggly','mgcit','zinc','ironbis'].includes(x.ref))&&active().some(x=>x.ref==='levo'||x.ref==='liothy'))
     F.push({w:.8,s:'high',t:'Minerals are competing with thyroid absorption',
       d:'Calcium, magnesium, iron and zinc all bind thyroid hormone in the gut and can reduce absorption enough to change your TSH.',
       act:'Thyroid hormone fasted on waking; every mineral at least 4 hours later, same gap every day.'});
   if(testo&&testo.v<350)F.push({w:.6,s:'mod',t:'Testosterone at the low end',
     d:'Total testosterone '+testo.v+' ng/dL. Low-normal is associated with reduced drive and recovery, though symptoms matter more than the number.',
     act:'Confirm with a second morning draw plus free testosterone, LH and SHBG before acting.'});
   if(fer&&fer.v<50)F.push({w:.55,s:'mod',t:'Iron limits thyroid conversion',
     d:'Ferritin '+fer.v+'. Iron is a cofactor for thyroid peroxidase — low iron blunts both thyroid function and the response to replacement.',
     act:'Correct iron before concluding the thyroid dose is wrong.'});
   return F}},
 {k:'neuro',n:'Neuroscientist',ic:'body',c:'var(--violet)',
  lens:'I care about circuits: dopaminergic drive, cholinergic attention, sleep-dependent consolidation and prefrontal load.',
  blind:'I under-weight peripheral causes — anaemia, thyroid, infection — that present as cognitive complaints.',
  reason(){
   const F=[],e=energyModel(),ex=execScore(),nt=ntProfile(),cog=cogLatest();
   const slp=avgMet('sleepH',14);
   if(slp&&slp.v<7)F.push({w:.95,s:'high',t:'Sleep is below the consolidation threshold',
     d:'Averaging '+(Math.round(slp.v*10)/10)+' h. Prefrontal function and hippocampal consolidation degrade steeply below 7 hours, and self-assessment of that impairment degrades with it.',
     act:'Protect duration before optimising anything cholinergic or dopaminergic.'});
   if(nt.dopamine.items.length>=3)F.push({w:.6,s:'mod',t:'Heavy dopaminergic load',
     d:nt.dopamine.items.length+' compounds pushing the same system. Tolerance and receptor downregulation follow, and the subjective benefit fades faster than the dose does.',
     act:'Cycle rather than stack. One agent at an effective dose beats three at partial doses.'});
   if(nt.acetylcholine.v<0&&nt.acetylcholine.items.length)F.push({w:.7,s:'high',t:'Net anticholinergic burden',
     d:'Your stack blocks acetylcholine more than it supports it. That directly opposes attention and memory encoding, and the association with long-term cognitive decline is well documented.',
     act:'Ask a pharmacist to score your anticholinergic burden. Substitutions usually exist.'});
   if(ex&&ex.parts){
     const weak=ex.parts.filter(p=>p.v&&p.v<=2);
     if(weak.length)F.push({w:.65,s:'mod',t:'Specific executive sub-domains are weak',
       d:weak.map(p=>p.n).join(', ')+' rated lowest. Executive function is not one thing — initiation and impulse control have different substrates from working memory.',
       act:'Target the weak sub-domain rather than "focus" in general.'})}
   if(!cog)F.push({w:.5,s:'mod',t:'No objective cognitive measure',
     d:'Self-rated focus correlates poorly with measured performance, and the correlation gets worse exactly when you are impaired.',
     act:'Take the cognitive battery weekly at a consistent time.'});
   const cl=lastMet('caffLast');
   if(cl&&cl.v<8)F.push({w:.7,s:'high',t:'Caffeine is eating your deep sleep',
     d:'Cutoff at '+cl.v+' h before bed. Adenosine antagonism suppresses slow-wave sleep even when you fall asleep normally — the cost appears as next-day executive dysfunction.',
     act:'Move the cutoff to 10 hours. Expect two poor afternoons, then a better baseline.'});
   return F}},
 {k:'pharm',n:'Pharmacologist',ic:'flask',c:'var(--crit)',
  lens:'I look at mechanism overlap, enzyme competition, cumulative burden and what has no human data at all.',
  blind:'I flag conservatively and will raise things that are theoretical rather than clinically important.',
  reason(){
   const F=[],flags=computeFlags();
   const crit=flags.filter(f=>f.s==='crit'),high=flags.filter(f=>f.s==='high');
   crit.slice(0,3).forEach(f=>F.push({w:1,s:'crit',t:f.pair?f.pair.join(' + '):f.t,d:f.d,act:f.x}));
   high.slice(0,2).forEach(f=>F.push({w:.8,s:'high',t:f.pair?f.pair.join(' + '):f.t,d:f.d,act:f.x}));
   const burden=loadBurden().filter(b=>b.items.length>=3);
   burden.slice(0,2).forEach(b=>F.push({w:.65,s:'mod',t:'Cumulative '+b.n.toLowerCase(),
     d:b.items.length+' compounds contributing: '+b.items.join(', ')+'. Individually mild effects add up in a way no single label warns you about.',
     act:'Ask whether every one of these still earns its place.'}));
   const pep=active().filter(x=>x.cat==='peptide');
   if(pep.length)F.push({w:.85,s:'high',t:pep.length+' compound(s) with no human safety data',
     d:pep.map(p=>p.name).join(', ')+'. Not approved for human use, no completed trials, no purity guarantee, and no way to know what long-term exposure does.',
     act:'These should be last in, not first. Fix the measured deficits first.'});
   const tiers=active().map(x=>x.ref?libOf(x.ref):null).filter(Boolean);
   const weak=tiers.filter(l=>l.e<=2).length;
   if(weak>=4)F.push({w:.5,s:'mod',t:weak+' compounds at evidence tier 2 or below',
     d:'A stack weighted toward weak evidence is not automatically wrong, but it should be a deliberate choice rather than an accumulation.',
     act:'For each one, name the specific outcome you expect and when you will judge it.'});
   if(!flags.length&&active().length>=6)F.push({w:.4,s:'low',t:'No mechanism conflicts detected',
     d:'That is an absence of encoded information, not a clearance. The rule set does not know your labs, organ function or genetics.',
     act:'Take the stack sheet to a pharmacist once.'});
   return F}},
 {k:'nutri',n:'Nutritionist',ic:'drop',c:'var(--ok)',
  lens:'Substrate first. Iron, B12, D, magnesium and protein are the usual limiters, and they are cheap to measure.',
  blind:'I will attribute fatigue to a nutrient before considering psychological or structural causes.',
  reason(){
   const F=[];
   const chk=(k,lo,label,why,act,w)=>{const f=factNow(k);
     if(!f)F.push({w:w*.8,s:'mod',t:'No '+label+' measurement',d:'This is a common, cheap, correctable cause of exactly the symptoms you are tracking.',act:'Add it to the next blood draw.'});
     else if(f.v<lo)F.push({w:w,s:'high',t:label+' is low ('+f.v+')',d:why,act:act})};
   chk('Ferritin',50,'ferritin','Iron stores below roughly 50 ng/mL cause fatigue and poor exercise tolerance even with a normal haemoglobin. It is the most commonly missed reversible cause.',
     'Alternate-day iron with vitamin C, 4 hours from thyroid hormone, retest at 12 weeks.',.9);
   chk('25(OH)D',30,'vitamin D','Below 30 ng/mL is associated with fatigue, low mood and reduced immune function.',
     'D3 with dietary fat; retest at 10 weeks.',.6);
   chk('B12',400,'B12','Metformin, acid suppression and plant-based diets all deplete it, and nerve damage precedes anaemia.',
     'Check methylmalonic acid if symptomatic; supplement methylcobalamin.',.6);
   const on=(r)=>active().some(x=>x.ref===r);
   if(on('metfor')||on('ppi'))F.push({w:.7,s:'mod',t:'Your medication depletes B12',
     d:'Metformin and proton pump inhibitors both reduce B12 absorption, by different mechanisms. Together the risk compounds.',
     act:'Annual B12 level. This is easy to miss and easy to fix.'});
   if(on('zinc')&&!on('copper'))F.push({w:.6,s:'mod',t:'Chronic zinc without copper',
     d:'Zinc above roughly 40 mg daily induces copper deficiency, which causes anaemia and — if prolonged — a myelopathy that may not fully reverse.',
     act:'Cycle the zinc or add roughly 1 mg copper per 15 mg zinc, taken separately.'});
   const bf=lastMet('bodyfat');
   if(bf&&bf.v>22)F.push({w:.5,s:'mod',t:'Body composition is affecting insulin sensitivity',
     d:'Visceral fat drives low-grade inflammation, which suppresses energy and raises biological age independently of weight.',
     act:'A modest sustained deficit plus resistance training. Do not chase this with stimulants.'});
   return F}},
 {k:'sys',n:'Systems Engineer',ic:'grid',c:'var(--electric)',
  lens:'I ignore biology. I look at the system: what is measured, what is the bottleneck, what is being optimised prematurely.',
  blind:'I will tell you to fix your measurement before fixing your health, which is sometimes the wrong priority.',
  reason(){
   const F=[];
   const suff=dataSufficiency(['sleepH','hrv','deepWork'],30);
   if(suff<50)F.push({w:.85,s:'high',t:'Measurement coverage is '+suff+'%',
     d:'Most engines here degrade to guesswork below about 60% coverage. Every confidence figure you see is being penalised for this.',
     act:'Log sleep duration, HRV and deep work daily for two weeks. That alone unlocks the causal and forecast engines.'});
   const c=causalEffects('energy',120);
   if(c.ok&&c.r2<30)F.push({w:.7,s:'mod',t:'The model explains only '+c.r2+'% of your energy variance',
     d:'Something material is outside what you measure. Adding more supplements will not find it; adding the right measurement will.',
     act:'Add HRV, ferritin and thyroid. Those three close most gaps of this kind.'});
   const weak=SYSMAP.map(n=>{try{return{n,v:n.metric()}}catch(e){return{n,v:null}}})
     .filter(x=>x.v!=null).sort((a,b)=>a.v-b.v)[0];
   if(weak&&weak.v<55)F.push({w:.8,s:'high',t:'Bottleneck: '+weak.n.n,
     d:'Everything above this tier is capped by it. Optimising a higher tier while this sits at '+weak.v+' is the most common way to waste a year.',
     act:weak.n.lever});
   const st=fsmState('adherence');
   if(['slipping','lapsed'].includes(st.state))F.push({w:.75,s:'high',t:'Adherence is '+st.label.toLowerCase(),
     d:'Below 70% you cannot attribute any effect to any change. The experiment is running but the data is uninterpretable.',
     act:'Cut the protocol to what you will actually take. Five things at 95% beats fifteen at 50%.'});
   const n=active().length;
   if(n>14)F.push({w:.6,s:'mod',t:n+' active compounds',
     d:'Beyond roughly a dozen, you cannot isolate the effect of any single one, interaction surface grows quadratically, and cost and adherence both degrade.',
     act:'Rank them by evidence tier and remove the bottom third for eight weeks. Observe what you miss.'});
   const exps=(S.experiments||[]).filter(x=>x.status==='running');
   if(!exps.length&&hypotheses().length)F.push({w:.55,s:'mod',t:'Hypotheses generated but never tested',
     d:'Observational patterns stay ambiguous forever unless you intervene. One n-of-1 experiment settles more than six months of correlation.',
     act:'Start the top-ranked experiment. It costs nothing but consistency.'});
   return F}}
];
export function council(){
  const reports=SPECIALISTS.map(sp=>{
    let f=[];try{f=sp.reason()||[]}catch(e){f=[]}
    return{...sp,findings:f.sort((a,b)=>b.w-a.w)}});
  // consensus: cluster findings by area and count independent agreement
  const all=[];reports.forEach(r=>r.findings.forEach(f=>all.push({...f,by:r.n,byK:r.k})));
  const topic=t=>{const s=t.toLowerCase();
    if(/thyroid|tsh|t3|t4/.test(s))return 'Thyroid';
    if(/sleep|caffeine|circadian/.test(s))return 'Sleep';
    if(/ferritin|iron|b12|vitamin d|copper|zinc/.test(s))return 'Nutrition';
    if(/interaction|burden|safety|human safety|peptide|research compound/.test(s))return 'Safety';
    if(/adherence|coverage|measure|bottleneck|variance|compounds/.test(s))return 'System';
    if(/dopamin|cholinerg|executive|cognitive/.test(s))return 'Neuro';
    return 'Other'};
  const groups={};
  all.forEach(f=>{const g=topic(f.t);(groups[g]=groups[g]||[]).push(f)});
  const consensus=Object.keys(groups).map(g=>{
    const items=groups[g],voices=[...new Set(items.map(i=>i.by))];
    const weight=items.reduce((a,b)=>a+b.w,0)/items.length;
    const sev=items.some(i=>i.s==='crit')?'crit':items.some(i=>i.s==='high')?'high':'mod';
    return{topic:g,voices,agreement:Math.round(voices.length/SPECIALISTS.length*100),
      weight:Math.round(weight*100),sev,items:items.sort((a,b)=>b.w-a.w)}})
    .sort((a,b)=>(b.agreement*.5+b.weight*.5)-(a.agreement*.5+a.weight*.5));
  const disagreements=[];
  if(consensus.length>=2){
    const top=consensus[0],second=consensus[1];
    if(top.voices.length===1)disagreements.push({t:'Only '+top.voices[0]+' raised '+top.topic.toLowerCase()+
      '. Single-specialist findings reflect that specialist\'s blind spot as much as your data.'})}
  const sysOnly=consensus.find(c=>c.topic==='System'&&c.voices.length===1);
  if(sysOnly)disagreements.push({t:'The Systems Engineer wants better measurement first; the clinical specialists want to act on what is already known. Both are defensible — the split usually comes down to how urgent your symptoms are.'});
  return{reports,consensus,disagreements,
    verdict:consensus.length?consensus[0]:null,
    note:'These are rule-based domain reasoners running locally, not language models and not clinicians. Each declares its own blind spot. Where several agree independently, that is weak corroboration — not proof.'}}

/* ══ EXPLAINABILITY ══════════════════════════════════════════════════ */
export function explain(kind,payload){
  const E={why:'',evidence:[],confidence:null,assumptions:[],alternatives:[],unknowns:[]};
  if(kind==='action'){
    const a=payload;
    E.why=a.why;
    E.evidence=['Evidence tier '+a.evidence+'/5 for this class of intervention',
      'Modelled gain of '+a.gain+' weighted points before discounting',
      'Expected to take about '+a.lag+' days to show'];
    E.confidence=confidence({evidence:a.evidence*20,data:dataSufficiency(['sleepH','hrv'],30),
      consistency:seriesConsistency('sleepH',30),recency:85});
    E.assumptions=['Your response resembles the population average for this intervention',
      'The effect is additive with whatever else you change',
      'Adherence is high enough for the effect to appear'];
    E.alternatives=decide().ranked.filter(x=>x.id!==a.id).slice(0,3).map(x=>x.n+' (utility '+x.utility+')');
    E.unknowns=missingFor('energy').map(k=>{const m=METRICS.find(x=>x.k===k);return (m?m.n:k)+' is not being measured'});
    if(!E.unknowns.length)E.unknowns=['Individual variation is larger than any average effect size'];
  } else if(kind==='causal'){
    const c=payload;
    E.why='Estimated by fitting your outcome against '+c.p+' drivers simultaneously, so each coefficient is adjusted for the others.';
    E.evidence=[c.n+' complete days of overlapping data','Model explains '+c.r2+'% of variance',
      'Ridge regularisation applied to keep collinear drivers from inflating each other'];
    E.confidence=confidence({evidence:Math.min(90,c.r2+35),data:Math.min(100,c.n),
      consistency:Math.min(100,c.r2*2),recency:90});
    E.assumptions=c.assumptions;
    E.alternatives=['Run the n-of-1 experiment the hypothesis engine proposes','Collect more days before acting'];
    E.unknowns=['Anything you do not measure is absorbed into these estimates','Direction of causation is assumed, not tested'];
  } else if(kind==='forecast'){
    const f=payload;
    E.why='Tomorrow is projected from today\'s inputs plus your recent trend.';
    E.evidence=f.reasons.map(r=>r.label+' ('+(r.delta>0?'+':'')+r.delta+')');
    E.confidence=confidence({evidence:70,data:f.confidence,consistency:seriesConsistency('sleepH',14),recency:100});
    E.assumptions=['Tomorrow resembles the days that produced this model','Nothing unusual is planned'];
    E.alternatives=['Change one input tonight and compare the outcome to this forecast'];
    E.unknowns=missingFor('energy').map(k=>(METRICS.find(x=>x.k===k)||{n:k}).n+' unmeasured');
  }
  return E}
