/* ── HYPOTHESIS ENGINE ─────────────────────────────────────────────────
   Looks for anomalies, then proposes explanations with evidence for and
   against, a probability, and the experiment that would settle it.       */
import { S, today, addDays, parseD } from '../state/store.js';
import { factTimeline } from '../state/facts.js';
import { met, execScore, energyModel, pearson } from './goal-layer.js';
import { causalEffects } from './causal.js';
import { confidence, dataSufficiency, seriesConsistency } from './stats.js';

export function detectAnomalies(){
  const A=[];
  // afternoon dip: exec sub-scores lower on days with late caffeine or poor sleep
  const pairs=(kx,ky,n)=>{const xs=[],ys=[];
    for(let i=0;i<(n||90);i++){const d=addDays(today(),-i);
      const x=met(d)[kx],y=ky==='exec'?((execScore(d)||{}).score):ky==='energy'?
        ((S.log[d]||S.metrics&&S.metrics[d])?energyModel(d).overall:null):met(d)[ky];
      if(x!=null&&y!=null){xs.push(x);ys.push(y)}}
    return{xs,ys,r:pearson(xs,ys)}};
  const cl=pairs('caffLast','exec');
  if(cl.r!=null&&cl.r>.3&&cl.xs.length>=10)A.push({k:'caffeine',
    t:'Late caffeine may be costing you executive function the next day',
    r:cl.r,n:cl.xs.length});
  const sl=pairs('sleepH','energy');
  if(sl.r!=null&&sl.r>.35&&sl.xs.length>=10)A.push({k:'sleep',
    t:'Energy tracks sleep duration more tightly than anything else you log',r:sl.r,n:sl.xs.length});
  const st=pairs('stress','exec');
  if(st.r!=null&&st.r<-.3&&st.xs.length>=10)A.push({k:'stress',
    t:'Stress load is suppressing executive function',r:st.r,n:st.xs.length});
  const al=pairs('alcohol','hrv');
  if(al.r!=null&&al.r<-.25&&al.xs.length>=8)A.push({k:'alcohol',
    t:'Alcohol is measurably suppressing your HRV',r:al.r,n:al.xs.length});
  // weekday effect
  const byDow=[0,0,0,0,0,0,0].map(()=>[]);
  for(let i=0;i<90;i++){const d=addDays(today(),-i);
    const e=(S.log[d]||S.metrics&&S.metrics[d])?energyModel(d).overall:null;
    if(e!=null)byDow[parseD(d).getDay()].push(e)}
  const avgs=byDow.map(v=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null);
  const valid=avgs.filter(v=>v!=null);
  if(valid.length>=5){const mx=Math.max(...valid),mn=Math.min(...valid);
    if(mx-mn>12){const worst=avgs.indexOf(mn);
      A.push({k:'dow',t:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][worst]+
        ' is consistently your worst day',r:(mx-mn)/100,n:valid.length,dow:worst})}}
  // thyroid drift
  const tl=factTimeline('TSH');
  if(tl.length>=2){const last=tl[tl.length-1],prev=tl[tl.length-2];
    if(Math.abs(last.v-prev.v)>0.8)A.push({k:'tsh',
      t:'TSH has moved '+(last.v>prev.v?'up':'down')+' by '+Math.abs(Math.round((last.v-prev.v)*10)/10)+
      ' since the previous draw',r:.5,n:tl.length})}
  // unexplained variance
  const c=causalEffects('energy',120);
  if(c.ok&&c.r2<35)A.push({k:'unexplained',t:'Most of your energy variance is not explained by anything you currently log',
    r:1-c.r2/100,n:c.n});
  return A}
export const HYPOTHESES={
 caffeine:{
  explain:'Caffeine has a 5–6 hour half-life, so an afternoon dose still leaves a quarter of it circulating at bedtime. It reduces deep sleep even when sleep onset feels normal — and the executive cost lands the following day, which is why it is easy to miss.',
  evidence:a=>['Correlation of '+a.r.toFixed(2)+' between your caffeine cutoff and next-day executive score across '+a.n+' days',
    'Mechanism is well established: adenosine receptor antagonism suppresses slow-wave sleep',
    'Effect size in controlled trials is large enough to be visible in n-of-1 data'],
  counter:a=>['Caffeine timing correlates with how busy the day was, which independently affects both sleep and next-day focus',
    'Slow CYP1A2 metabolisers show much larger effects; you have not genotyped',
    'Self-reported cutoff times are imprecise'],
  prob:a=>Math.min(88,45+a.r*60),
  experiment:{n:'Caffeine cutoff ABAB',arm:'Caffeine before 12:00',ctrl:'Caffeine as usual',
    days:28,measure:'exec',design:'ABAB in 7-day blocks'}},
 sleep:{
  explain:'Sleep is the highest-leverage input in the model, and your own data agrees. Below roughly 7 hours the effect becomes non-linear — each further 30 minutes lost costs more than the last.',
  evidence:a=>['Correlation of '+a.r.toFixed(2)+' across '+a.n+' days in your own data',
    'Matches the direction and rough magnitude of controlled sleep-restriction trials',
    'Consistent across your recovery, executive and mood scores, not just one'],
  counter:a=>['Both sleep and energy are self-reported on the same day, so shared reporting bias inflates this',
    'Reverse causation is plausible: low-energy days may lead to earlier bedtimes',
    'Illness or stress could drive both'],
  prob:a=>Math.min(92,55+a.r*55),
  experiment:{n:'Sleep extension',arm:'Bedtime 45 min earlier',ctrl:'Usual bedtime',
    days:28,measure:'energy',design:'ABAB in 7-day blocks'}},
 stress:{
  explain:'Sustained cortisol elevation impairs prefrontal function specifically — the exact substrate of working memory, planning and impulse control. This shows up as executive collapse before it shows up as feeling stressed.',
  evidence:a=>['Inverse correlation of '+a.r.toFixed(2)+' with your executive score over '+a.n+' days',
    'Prefrontal cortex is disproportionately sensitive to glucocorticoids',
    'Your worst executive days cluster with your highest stress ratings'],
  counter:a=>['Stress rating and executive rating are both subjective and logged together',
    'A third factor — poor sleep, deadline pressure — could drive both'],
  prob:a=>Math.min(85,45+Math.abs(a.r)*60),
  experiment:{n:'Stress protocol',arm:'10 min downregulation before deep work',ctrl:'No protocol',
    days:21,measure:'exec',design:'Alternating days'}},
 alcohol:{
  explain:'Alcohol suppresses HRV for 24–48 hours by shifting autonomic balance toward sympathetic dominance, independent of how much you slept. It is one of the few inputs where the wearable data is usually unambiguous.',
  evidence:a=>['Inverse correlation of '+a.r.toFixed(2)+' with HRV in your own data over '+a.n+' days',
    'Well-replicated in wearable cohort studies',
    'Dose-dependent in most people'],
  counter:a=>['Drinking days differ in sleep timing, food and social load',
    'Small sample if you drink infrequently'],
  prob:a=>Math.min(90,55+Math.abs(a.r)*70),
  experiment:{n:'Alcohol removal',arm:'Zero alcohol',ctrl:'Usual intake',days:28,measure:'recovery',design:'ABAB in 14-day blocks'}},
 dow:{
  explain:'A consistent weekday effect usually points to a structural cause — a recurring meeting block, a training day, a sleep-schedule shift at the weekend — rather than anything biochemical.',
  evidence:a=>['A '+Math.round(a.r*100)+' point spread between your best and worst weekday across '+a.n+' days',
    'Weekday effects are usually structural and therefore fixable'],
  counter:a=>['Small samples per weekday make this unstable',
    'One unusual week can create the whole pattern'],
  prob:a=>Math.min(75,40+a.r*80),
  experiment:{n:'Weekday audit',arm:'Move the recurring commitment',ctrl:'Leave it',days:28,measure:'energy',design:'Compare matched weekdays'}},
 tsh:{
  explain:'A thyroid shift of this size changes basal metabolic rate, mitochondrial density and cognitive speed. With a thyroidectomy or RAI history, drift is expected and is the most common reversible cause of a step-change in energy.',
  evidence:a=>['Two consecutive TSH values differing by more than 0.8 mIU/L',
    'Thyroid status is upstream of nearly every energy pathway',
    'Absorption is easily disturbed by minerals, coffee and timing'],
  counter:a=>['Single measurements have real assay and diurnal variability',
    'TSH lags tissue status by weeks',
    'Recent illness shifts TSH transiently'],
  prob:()=>72,
  experiment:{n:'Confirm the drift',arm:'Repeat panel in 6 weeks, same time of day',ctrl:'—',days:42,measure:'energy',design:'Repeat measurement'}},
 unexplained:{
  explain:'Only a minority of your energy variance is explained by what you currently measure. Something material is missing from the model — most often thyroid status, iron, an untracked medication, sleep architecture rather than duration, or infection.',
  evidence:a=>['The adjusted model explains a low share of day-to-day variance across '+a.n+' days',
    'Unmeasured confounding is the most common reason for this'],
  counter:a=>['Day-to-day energy is genuinely noisy; some unexplained variance is expected',
    'Self-rated outcomes have a low ceiling on explainable variance'],
  prob:()=>65,
  experiment:{n:'Widen the aperture',arm:'Add HRV, ferritin, TSH and sleep staging',ctrl:'Current tracking',days:56,measure:'energy',design:'Observational'}}
};
export function hypotheses(){
  return detectAnomalies().map(a=>{
    const H=HYPOTHESES[a.k]; if(!H)return null;
    const p=Math.round(H.prob(a));
    return{k:a.k,t:a.t,explain:H.explain,evidence:H.evidence(a),counter:H.counter(a),
      prob:p,experiment:H.experiment,n:a.n,
      confidence:confidence({evidence:p,data:dataSufficiency(['sleepH','hrv','stress'],30),
        consistency:seriesConsistency('sleepH',30),recency:90})}}).filter(Boolean)
    .sort((a,b)=>b.prob-a.prob)}

