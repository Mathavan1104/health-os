/* ── 3. BAYESIAN CONFIDENCE ────────────────────────────────────────────
   Prior from published evidence tier, updated by how much consistent
   personal data supports it. Beta-binomial with an explicit prior weight. */
import { S, today, addDays } from '../state/store.js';
import { met, lastMet } from './goal-layer.js';

export function evidencePrior(tier){return{a:1+tier*1.6,b:1+(5-tier)*1.6}}
export function bayes(tier,successes,trials,priorW){
  const p=evidencePrior(tier||1),w=priorW==null?1:priorW;
  const a=p.a*w+(successes||0),b=p.b*w+((trials||0)-(successes||0));
  const mean=a/(a+b), varr=(a*b)/((a+b)*(a+b)*(a+b+1)), sd=Math.sqrt(varr);
  return{mean:Math.round(mean*100),lo:Math.max(0,Math.round((mean-1.96*sd)*100)),
    hi:Math.min(100,Math.round((mean+1.96*sd)*100)),
    n:trials||0,width:Math.round(2*1.96*sd*100),a:Math.round(a*10)/10,b:Math.round(b*10)/10}}
/* Overall confidence in a statement = evidence × data sufficiency × consistency */
export function confidence(parts){
  const{evidence=50,data=50,consistency=50,recency=80}=parts||{};
  const score=Math.round(Math.pow(evidence/100,.42)*Math.pow(data/100,.32)*
    Math.pow(consistency/100,.2)*Math.pow(recency/100,.06)*100);
  const missing=[];
  if(data<45)missing.push('more logged days');
  if(consistency<45)missing.push('less variable data');
  if(evidence<45)missing.push('stronger published evidence');
  if(recency<55)missing.push('a more recent measurement');
  return{score,evidence,data,consistency,recency,missing}}
export function dataSufficiency(keys,days){
  days=days||30; let have=0,tot=0;
  for(let i=0;i<days;i++){const d=addDays(today(),-i),m=met(d),l=S.log[d]||{};
    keys.forEach(k=>{tot++; if(m[k]!=null||l[k]!=null)have++})}
  return tot?Math.round(have/tot*100):0}
export function seriesConsistency(key,days){
  const v=[];for(let i=0;i<(days||30);i++){const m=met(addDays(today(),-i));if(m[key]!=null)v.push(m[key])}
  if(v.length<3)return 25;
  const mu=v.reduce((a,b)=>a+b,0)/v.length;
  const sd=Math.sqrt(v.reduce((a,b)=>a+(b-mu)*(b-mu),0)/v.length);
  const cv=mu?sd/Math.abs(mu):1;
  return Math.max(10,Math.min(100,Math.round((1-Math.min(1,cv*2.2))*100)))}
/** Cohen's (1988) rough convention for interpreting a standardised effect
 *  size — |d| < 0.2 negligible, < 0.5 small, < 0.8 medium, else large. This
 *  is a widely used labelling convention, not a claim that every value fed
 *  into it is a textbook Cohen's d; it is applied here to any standardised
 *  coefficient (regression beta on z-scored variables, or a true two-group
 *  d) as a common yardstick for "is this actually a big effect or not". */
export function effectLabel(d){
  const a=Math.abs(d==null?0:d);
  if(a<0.2)return'negligible';
  if(a<0.5)return'small';
  if(a<0.8)return'medium';
  return'large'}
export function missingFor(target){
  const need={energy:['sleepH','hrv','rhr','stress'],exec:['sleepH','deepWork','stress','caffLast'],
    recovery:['sleepH','hrv','rhr','trainMin'],bioage:['rhr','hrv','vo2','bodyfat']}[target]||['sleepH'];
  return need.filter(k=>!lastMet(k,14))}

/* ── 4. LINEAR ALGEBRA (small, dependency-free) ────────────────────── */
export function ridgeSolve(X,y,lam){
  const n=X.length,p=X[0].length;
  const A=Array.from({length:p},()=>new Float64Array(p)),b=new Float64Array(p);
  for(let i=0;i<n;i++)for(let j=0;j<p;j++){b[j]+=X[i][j]*y[i];
    for(let k=0;k<p;k++)A[j][k]+=X[i][j]*X[i][k]}
  for(let j=0;j<p;j++)A[j][j]+=(lam==null?1e-3:lam);
  // gaussian elimination with partial pivoting
  const M=A.map((row,i)=>[...row,b[i]]);
  for(let c=0;c<p;c++){
    let piv=c;for(let r=c+1;r<p;r++)if(Math.abs(M[r][c])>Math.abs(M[piv][c]))piv=r;
    if(Math.abs(M[piv][c])<1e-12)return null;
    [M[c],M[piv]]=[M[piv],M[c]];
    for(let r=0;r<p;r++){if(r===c)continue;const f=M[r][c]/M[c][c];
      for(let k=c;k<=p;k++)M[r][k]-=f*M[c][k]}}
  return M.map((row,i)=>row[p]/M[i][i])}
export function zstats(v){const n=v.length;if(!n)return{mu:0,sd:1,n:0};
  const mu=v.reduce((a,b)=>a+b,0)/n;
  const sd=Math.sqrt(v.reduce((a,b)=>a+(b-mu)*(b-mu),0)/Math.max(1,n-1))||1;
  return{mu,sd,n}}
export function tCDF(t,df){ // Student-t two-sided p, adequate approximation
  const x=df/(df+t*t);
  const ib=(a,b,x)=>{ // regularised incomplete beta via continued fraction
    if(x<=0)return 0; if(x>=1)return 1;
    const lbeta=lgamma(a)+lgamma(b)-lgamma(a+b);
    const front=Math.exp(Math.log(x)*a+Math.log(1-x)*b-lbeta)/a;
    let f=1,c=1,dd=0;
    for(let i=0;i<=200;i++){const m=Math.floor(i/2);let num;
      if(i===0)num=1; else if(i%2===0)num=(m*(b-m)*x)/((a+2*m-1)*(a+2*m));
      else num=-((a+m)*(a+b+m)*x)/((a+2*m)*(a+2*m+1));
      dd=1+num*dd; if(Math.abs(dd)<1e-30)dd=1e-30; dd=1/dd;
      c=1+num/c; if(Math.abs(c)<1e-30)c=1e-30;
      const cd=c*dd; f*=cd; if(Math.abs(1-cd)<1e-10)break}
    return front*(f-1)};
  return ib(df/2,.5,x)}
export function lgamma(z){const g=[76.18009172947146,-86.50532032941677,24.01409824083091,
  -1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];
  let x=z,y=z,tmp=x+5.5;tmp-=(x+.5)*Math.log(tmp);let ser=1.000000000190015;
  for(let j=0;j<6;j++)ser+=g[j]/++y;
  return -tmp+Math.log(2.5066282746310005*ser/x)}
