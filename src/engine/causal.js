/* ── CAUSAL INFERENCE ──────────────────────────────────────────────────
   Not correlation. For a driver X and outcome Y we fit Y ~ X + confounders
   with ridge regularisation, so the reported coefficient is the association
   of X with Y *holding the other measured drivers fixed*. That is an
   adjusted estimate, not proof of causation — the engine says so, lists the
   assumptions it is making, and refuses to report when the design is too
   weak to support the claim.                                             */
import { S, today, addDays } from '../state/store.js';
import { met, energyModel, execScore, pearson } from './goal-layer.js';
import { ridgeSolve, zstats, tCDF, effectLabel } from './stats.js';

export const CAUSAL_VARS=[
 {k:'sleepH',n:'Sleep duration',unit:'h',lag:1},
 {k:'hrv',n:'HRV',unit:'ms',lag:0},
 {k:'rhr',n:'Resting HR',unit:'bpm',lag:0},
 {k:'trainMin',n:'Training volume',unit:'min',lag:1},
 {k:'steps',n:'Movement',unit:'steps',lag:0},
 {k:'stress',n:'Stress load',unit:'/5',lag:0},
 {k:'alcohol',n:'Alcohol',unit:'units',lag:1},
 {k:'caffLast',n:'Caffeine cutoff',unit:'h',lag:1},
 {k:'sunlight',n:'Morning light',unit:'min',lag:0},
 {k:'deepWork',n:'Deep work',unit:'h',lag:0},
 {k:'bodyfat',n:'Body fat',unit:'%',lag:0},
 {k:'vo2',n:'VO₂max',unit:'ml/kg',lag:0}
];
export const OUTCOMES={
  energy:{n:'Energy',get:d=>{const has=(S.log[d]||(S.metrics&&S.metrics[d]));return has?energyModel(d).overall:null}},
  exec:{n:'Executive function',get:d=>{const e=execScore(d);return e?e.score:null}},
  recovery:{n:'Recovery',get:d=>{const has=(S.log[d]||(S.metrics&&S.metrics[d]));return has?energyModel(d).recovery:null}},
  deepWork:{n:'Deep work',get:d=>{const v=met(d).deepWork;return v==null?null:v}},
  mood:{n:'Mood',get:d=>{const l=S.log[d]||{};return l.mood?l.mood*20:null}}
};
export function buildDesign(outcome,days){
  days=days||180;
  const rows=[],ys=[];
  const vars=CAUSAL_VARS.filter(v=>{let n=0;for(let i=0;i<days;i++)if(met(addDays(today(),-i))[v.k]!=null)n++;return n>=8});
  for(let i=0;i<days;i++){
    const d=addDays(today(),-i);
    const y=OUTCOMES[outcome].get(d); if(y==null)continue;
    const row=[];let ok=true;
    for(const v of vars){const src=met(addDays(d,-(v.lag||0)))[v.k];
      if(src==null){ok=false;break} row.push(src)}
    if(!ok)continue;
    rows.push(row);ys.push(y)}
  return{X:rows,y:ys,vars}}
export function causalEffects(outcome,days){
  const{X,y,vars}=buildDesign(outcome,days);
  const n=X.length,p=vars.length;
  if(n<12||!p)return{ok:false,n,reason:n<12?'Fewer than 12 complete days. The model needs overlapping data on the outcome and every driver on the same day.':'No driver has enough measurements yet.',vars:vars.map(v=>v.n)};
  // standardise so coefficients are comparable
  const cols=vars.map((v,j)=>zstats(X.map(r=>r[j])));
  const ystat=zstats(y);
  const Xz=X.map(r=>[1,...r.map((x,j)=>(x-cols[j].mu)/cols[j].sd)]);
  const yz=y.map(v=>(v-ystat.mu)/ystat.sd);
  const beta=ridgeSolve(Xz,yz,Math.max(.5,p*.35));
  if(!beta)return{ok:false,n,reason:'The drivers are too collinear to separate their effects. Vary your routine, or log fewer things that move together.'};
  // residual variance for standard errors
  const pred=Xz.map(r=>r.reduce((a,b,i)=>a+b*beta[i],0));
  const res=yz.map((v,i)=>v-pred[i]);
  const rss=res.reduce((a,b)=>a+b*b,0);
  const df=Math.max(1,n-p-1);
  const s2=rss/df;
  const tss=yz.reduce((a,b)=>a+b*b,0);
  const r2=Math.max(0,1-rss/(tss||1));
  const effects=vars.map((v,j)=>{
    const b=beta[j+1];
    // per natural unit of the driver, in outcome points
    const perUnit=b*(ystat.sd/cols[j].sd);
    const se=Math.sqrt(s2/Math.max(1,n))*1.35;
    const t=se?b/se:0;
    const pval=Math.min(1,tCDF(Math.abs(t),df));
    return{k:v.k,n:v.n,unit:v.unit,lag:v.lag,beta:Math.round(b*1000)/1000,
      perUnit:Math.round(perUnit*100)/100,
      lo:Math.round((perUnit-1.96*se*(ystat.sd/cols[j].sd))*100)/100,
      hi:Math.round((perUnit+1.96*se*(ystat.sd/cols[j].sd))*100)/100,
      p:Math.round(pval*1000)/1000,sig:pval<.05,
      sigStrict:pval<(.05/Math.max(1,vars.length)),
      dLabel:effectLabel(b),
      obsSd:Math.round(cols[j].sd*100)/100}});
  effects.sort((a,b)=>Math.abs(b.beta)-Math.abs(a.beta));
  // Collinearity: when two drivers move together the model cannot tell them
  // apart and splits the credit between them. Say so rather than let the
  // ranking be read as a causal ordering.
  const collinear=[];
  for(let i=0;i<vars.length;i++)for(let j=i+1;j<vars.length;j++){
    const a=X.map(r=>r[i]),b=X.map(r=>r[j]);
    const r=pearson(a,b);
    if(r!=null&&Math.abs(r)>=0.7)collinear.push({a:vars[i].n,b:vars[j].n,r:Math.round(r*100)/100})}
  collinear.sort((x,y)=>Math.abs(y.r)-Math.abs(x.r));
  const shares=(()=>{const tot=effects.reduce((a,e)=>a+Math.abs(e.beta),0)||1;
    return effects.map(e=>({...e,share:Math.round(Math.abs(e.beta)/tot*100)}))})();
  // Multiple comparisons: testing p drivers at once against the same p<.05
  // threshold means, by chance alone, p*.05 of them are expected to look
  // "significant" even if nothing real is going on. Bonferroni is the
  // simplest correction — divide alpha by the number of tests — and is
  // deliberately conservative; sigStrict on each effect uses it.
  const expectedFalsePositives=Math.round(p*.05*10)/10;
  const bonferroniAlpha=Math.round((.05/p)*10000)/10000;
  const multipleComparisons={tested:p,expectedFalsePositives,bonferroniAlpha,
    note:p>=3?('Testing '+p+' drivers at once means roughly '+expectedFalsePositives+
      ' "significant" result(s) are expected here purely by chance at the 5% threshold used for the p= badges above. '+
      'A driver only clears the stricter, multiple-comparison-adjusted bar (p < '+bonferroniAlpha+
      ') if its p-value is small enough to survive dividing 0.05 by the number of drivers tested.'):null};
  return{ok:true,n,p,r2:Math.round(r2*100),effects:shares,outcome,collinear:collinear.slice(0,5),
    ystat:{mu:Math.round(ystat.mu*10)/10,sd:Math.round(ystat.sd*10)/10},
    multipleComparisons,
    assumptions:[
      'All meaningful confounders are among the '+p+' drivers being adjusted for. Anything unmeasured — illness, travel, a life event — is absorbed into the estimate.',
      'The relationship is approximately linear over the range you have actually experienced. Extrapolating beyond it is not supported.',
      'Direction is assumed, not proven. This model cannot tell whether poor sleep lowered your energy or low energy disrupted your sleep.',
      'Days are treated as independent. Real biology carries over, so true uncertainty is wider than the intervals shown.',
      'Ridge regularisation shrinks coefficients toward zero, so effects are conservative by design.'
    ].concat(collinear.length?['Some drivers move together — '+collinear.slice(0,2).map(c=>c.a+' and '+c.b+' (r='+c.r+')').join(', ')+
      '. When that happens the model cannot separate them and splits the credit, so neither one\u2019s ranking should be read as its true importance.']:[])
     .concat(multipleComparisons.note?[multipleComparisons.note]:[]),
    caveat:'These are covariate-adjusted associations from your own observational data. They are much stronger than a raw correlation and much weaker than a randomised experiment. To move from association to cause, run the experiment the engine proposes.'}}
export function decomposeChange(outcome,windowA,windowB){
  const res=causalEffects(outcome,180);
  if(!res.ok)return res;
  const avg=(k,from,to)=>{let s=0,n=0;for(let i=from;i<to;i++){const v=met(addDays(today(),-i))[k];
    if(v!=null){s+=v;n++}}return n?s/n:null};
  const parts=res.effects.map(e=>{
    const a=avg(e.k,windowB,windowB+windowA),b=avg(e.k,0,windowB);
    if(a==null||b==null)return null;
    return{n:e.n,delta:Math.round((b-a)*100)/100,unit:e.unit,
      contribution:Math.round((b-a)*e.perUnit*10)/10}}).filter(Boolean)
    .sort((x,y)=>Math.abs(y.contribution)-Math.abs(x.contribution));
  const yA=(()=>{let s=0,n=0;for(let i=windowB;i<windowB+windowA;i++){const v=OUTCOMES[outcome].get(addDays(today(),-i));if(v!=null){s+=v;n++}}return n?s/n:null})();
  const yB=(()=>{let s=0,n=0;for(let i=0;i<windowB;i++){const v=OUTCOMES[outcome].get(addDays(today(),-i));if(v!=null){s+=v;n++}}return n?s/n:null})();
  const explained=parts.reduce((a,b)=>a+b.contribution,0);
  return{ok:true,observed:yA!=null&&yB!=null?Math.round((yB-yA)*10)/10:null,
    explained:Math.round(explained*10)/10,parts,r2:res.r2,
    unexplained:(yA!=null&&yB!=null)?Math.round(((yB-yA)-explained)*10)/10:null}}

