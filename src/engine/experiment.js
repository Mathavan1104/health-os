/* ── EXPERIMENT ENGINE — n-of-1 ────────────────────────────────────── */
import { S, uid, today, addDays, daysBetween, save } from '../state/store.js';
import { emit } from '../state/events.js';
import { OUTCOMES } from './causal.js';
import { zstats, tCDF, bayes, effectLabel } from './stats.js';

export function startExperiment(h){
  S.experiments=S.experiments||[];
  const e={id:uid(),k:h.k,n:h.experiment.n,arm:h.experiment.arm,ctrl:h.experiment.ctrl,
    measure:h.experiment.measure,design:h.experiment.design,days:h.experiment.days,
    start:today(),end:addDays(today(),h.experiment.days),status:'running',blockDays:7,
    hypothesis:h.t,prior:h.prob};
  S.experiments.push(e);emit('ExperimentStarted',e);emit('HypothesisFormed',{k:h.k,t:h.t,prob:h.prob});
  save();return e}
export function experimentPhase(e,dateISO){
  const i=daysBetween(e.start,dateISO); if(i<0)return null;
  const block=Math.floor(i/(e.blockDays||7));
  return block%2===0?'A':'B'}
export function analyseExperiment(e){
  const A=[],B=[];
  for(let i=0;i<=Math.min(e.days,daysBetween(e.start,today()));i++){
    const d=addDays(e.start,i),ph=experimentPhase(e,d);
    const v=OUTCOMES[e.measure]?OUTCOMES[e.measure].get(d):null;
    if(v==null)continue;(ph==='A'?A:B).push(v)}
  if(A.length<4||B.length<4)return{ok:false,A:A.length,B:B.length,
    need:'At least 4 measured days in each phase. Keep logging.'};
  const sa=zstats(A),sb=zstats(B);
  const sp=Math.sqrt(((sa.n-1)*sa.sd*sa.sd+(sb.n-1)*sb.sd*sb.sd)/Math.max(1,sa.n+sb.n-2));
  const se=sp*Math.sqrt(1/sa.n+1/sb.n)||1e-6;
  const t=(sb.mu-sa.mu)/se, df=sa.n+sb.n-2;
  const p=Math.min(1,tCDF(Math.abs(t),df));
  const d=(sb.mu-sa.mu)/(sp||1);
  const post=bayes(3,p<.05?1:0,1,1);
  // Minimum detectable effect: the smallest true difference this sample size
  // could reliably (80% power) distinguish from noise at alpha=.05 two-sided,
  // via the standard z-approximation for a two-sample comparison:
  // d_min ≈ (z_.975 + z_.80) × sqrt(1/nA + 1/nB) = 2.80 × sqrt(1/nA + 1/nB).
  // This is deliberately conservative (a normal approximation to the t-test)
  // and independent of whether this particular run found a significant result.
  const mdeD=Math.round(2.80*Math.sqrt(1/sa.n+1/sb.n)*100)/100;
  const mdePoints=Math.round(mdeD*(sp||1)*10)/10;
  return{ok:true,A:sa,B:sb,diff:Math.round((sb.mu-sa.mu)*10)/10,
    ci:[Math.round((sb.mu-sa.mu-1.96*se)*10)/10,Math.round((sb.mu-sa.mu+1.96*se)*10)/10],
    t:Math.round(t*100)/100,p:Math.round(p*1000)/1000,d:Math.round(d*100)/100,
    dLabel:effectLabel(d),
    sig:p<.05,posterior:post,
    verdict:p<.05?(sb.mu>sa.mu?'The intervention phase scored meaningfully higher':'The intervention phase scored meaningfully lower')
      :'No detectable difference at this sample size',
    mde:{d:mdeD,points:mdePoints,label:effectLabel(mdeD)},
    power:'At '+sa.n+' vs '+sb.n+' measured days, this design can reliably detect (80% power, two-sided) a true difference of about '+
      mdePoints+' points or larger (d≈'+mdeD+', a '+effectLabel(mdeD)+' effect by Cohen’s convention). '+
      'A true effect smaller than that can easily look like "no difference" here even though it is real — that is a limit of the sample size, not evidence of no effect.'}}
export function concludeExperiment(id){
  const e=(S.experiments||[]).find(x=>x.id===id); if(!e)return;
  const a=analyseExperiment(e);
  e.status='concluded';e.result=a;e.concluded=today();
  emit('ExperimentConcluded',{id,k:e.k,sig:a.ok&&a.sig,diff:a.ok?a.diff:null});
  S.knowledge=S.knowledge||[];
  S.knowledge.push({d:today(),k:e.k,claim:e.hypothesis,
    outcome:a.ok?(a.sig?'supported':'not supported'):'inconclusive',
    detail:a.ok?a.verdict+' (difference '+a.diff+', p='+a.p+')':'Insufficient data'});
  save();return a}
