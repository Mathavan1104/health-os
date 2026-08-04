/* ── MONTE CARLO ───────────────────────────────────────────────────────
   Sample each driver from its own observed distribution, push it through
   the twin, and report the distribution of outcomes rather than a point.  */
import { today, addDays } from '../state/store.js';
import { met, energyModel, twinBase, TWIN } from './goal-layer.js';
import { zstats } from './stats.js';

export function gauss(){let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();
  return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
export function driverDist(k,days){
  const v=[];for(let i=0;i<(days||60);i++){const x=met(addDays(today(),-i))[k];if(x!=null)v.push(x)}
  if(v.length<3)return null;
  const s=zstats(v);return{mu:s.mu,sd:s.sd||Math.abs(s.mu*.08)||1,n:v.length}}
/* The whole cost of a simulation used to be re-deriving your baseline inside
   every single run. energyModel() and twinBase() are constant across runs, so
   they are computed once here and each run is then pure arithmetic. */
export function mcKernel(deltas){
  const e=energyModel(today()),base=twinBase();
  const dists={};TWIN.forEach(t=>{const d=driverDist(t.k);if(d)dists[t.k]=d});
  const b=[e.mental,e.physical,e.motivation,e.exec,e.recovery];
  const D=(deltas||{});
  // only drivers that can actually move this run
  const live=TWIN.filter(t=>(D[t.k]||0)!==0||dists[t.k]);
  const uncertain=TWIN.filter(t=>!dists[t.k]&&(D[t.k]||0)!==0).map(t=>t.n);
  const KEYS=['mental','physical','motivation','exec','recovery'];
  return{baseOverall:e.overall,uncertain,dists,
    run(){
      let m=b[0],p=b[1],mo=b[2],x=b[3],r=b[4];
      for(let i=0;i<live.length;i++){
        const t=live[i],d=D[t.k]||0,dist=dists[t.k];
        const j=d?d+d*0.18*gauss():(dist?dist.sd*0.0875*gauss():0);
        if(!j)continue;
        const eff=t.eff(j,base[t.k]);
        if(eff.mental)m+=eff.mental;
        if(eff.physical)p+=eff.physical;
        if(eff.motivation)mo+=eff.motivation;
        if(eff.exec)x+=eff.exec;
        if(eff.recovery)r+=eff.recovery}
      m=m<0?0:m>100?100:m; p=p<0?0:p>100?100:p; mo=mo<0?0:mo>100?100:mo;
      x=x<0?0:x>100?100:x; r=r<0?0:r>100?100:r;
      return Math.round(m*.3+p*.22+mo*.18+x*.2+r*.1)}}}
export function mcSummarise(out,K,runs){
  const arr=Array.from(out).sort((a,b)=>a-b);
  const uncertain=K.uncertain;
  const q=p=>arr[Math.min(arr.length-1,Math.floor(p*arr.length))];
  const mean=arr.reduce((a,b)=>a+b,0)/arr.length;
  const sd=Math.sqrt(arr.reduce((a,b)=>a+(b-mean)*(b-mean),0)/arr.length);
  const baseE=K.baseOverall;
  return{runs,mean:Math.round(mean*10)/10,sd:Math.round(sd*10)/10,
    p05:q(.05),p25:q(.25),median:q(.5),p75:q(.75),p95:q(.95),
    min:arr[0],max:arr[arr.length-1],base:baseE,
    pBetter:Math.round(arr.filter(v=>v>baseE).length/arr.length*100),
    pWorse:Math.round(arr.filter(v=>v<baseE-2).length/arr.length*100),
    hist:(()=>{const bins=new Array(24).fill(0);const lo=arr[0],hi=arr[arr.length-1]||1;
      const w=(hi-lo)||1;arr.forEach(v=>bins[Math.min(23,Math.floor((v-lo)/w*24))]++);
      return{bins,lo,hi}})(),
    uncertain,
    caveat:'Variance comes from how much each driver naturally moves in your own data plus how reliably a change is actually held. It does not include model error — the twin\'s coefficients are estimates, so true intervals are wider than these.'}}
export function monteCarlo(deltas,runs){
  runs=Math.min(200000,runs||20000);
  const K=mcKernel(deltas),out=new Float64Array(runs);
  for(let r=0;r<runs;r++)out[r]=K.run();
  return mcSummarise(out,K,runs)}
/* Chunked so the main thread is never blocked. Returns a handle that can be
   cancelled when the user moves another slider. */
export function monteCarloAsync(deltas,runs,onProgress){
  runs=Math.min(200000,runs||20000);
  const K=mcKernel(deltas),out=new Float64Array(runs);
  let i=0,cancelled=false;
  const CHUNK=2500;
  const p=new Promise(resolve=>{
    const step=()=>{
      if(cancelled)return resolve(null);
      const t0=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
      // adaptive chunk: keep every frame under ~8ms
      while(i<runs){
        const end=Math.min(runs,i+CHUNK);
        for(;i<end;i++)out[i]=K.run();
        const now=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
        if(now-t0>8)break}
      if(onProgress)onProgress(i/runs);
      if(i<runs){(window.requestAnimationFrame||function(f){setTimeout(f,0)})(step)}
      else resolve(mcSummarise(out,K,runs))};
    step()});
  p.cancel=()=>{cancelled=true};
  return p}

