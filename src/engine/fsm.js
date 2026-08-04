/* ── STATE MACHINES ────────────────────────────────────────────────────
   States, not numbers. Each has entry conditions and legal transitions.  */
import { S, today, save } from '../state/store.js';
import { emit } from '../state/events.js';
import { factNow } from '../state/facts.js';
import { avgMet, sleepDebt, trainLoad } from './goal-layer.js';
import { adherence } from './scheduling.js';

export const FSM={
 recovery:{n:'Recovery',states:{
   recovered:{n:'Recovered',c:'var(--ok)',d:'Autonomic markers and sleep both good. This is when to add load.',next:['fatigued']},
   fatigued:{n:'Fatigued',c:'var(--warn)',d:'Accumulating more load than you are clearing. Normal mid-block; not a place to live.',next:['recovering','overreached']},
   overreached:{n:'Overreached',c:'var(--high)',d:'Sustained suppression. Performance and mood follow within days if this holds.',next:['recovering']},
   recovering:{n:'Recovering',c:'var(--electric)',d:'Markers moving back toward baseline. Protect this window.',next:['recovered','fatigued']}},
   evaluate(){const hrv=avgMet('hrv',3),hrvB=avgMet('hrv',28),rhr=avgMet('rhr',3),rhrB=avgMet('rhr',28);
     const debt=sleepDebt(),tl=trainLoad();
     if(!hrv||!hrvB)return{s:debt&&debt.h>6?'fatigued':'recovered',conf:25,why:['Not enough HRV history — falling back on sleep debt alone.']};
     const hrvZ=(hrv.v-hrvB.v)/(hrvB.v*.12||1), rhrZ=rhr&&rhrB?(rhr.v-rhrB.v)/(rhrB.v*.06||1):0;
     const why=[];let score=0;
     if(hrvZ<-1){score-=2;why.push('HRV is '+Math.round(Math.abs(hrvZ)*12)+'% below your 28-day baseline')}
     else if(hrvZ>.5){score+=1;why.push('HRV is above baseline')}
     if(rhrZ>1){score-=1.5;why.push('Resting heart rate elevated versus baseline')}
     if(debt&&debt.h>6){score-=1.5;why.push('Sleep debt of '+debt.h+' h')}
     else if(debt&&debt.h<2){score+=1;why.push('Sleep debt is minimal')}
     if(tl&&tl.flag==='spiking'){score-=1.5;why.push('Acute training load is '+tl.ratio+'× chronic')}
     const s=score<=-3?'overreached':score<=-1?'fatigued':score>=1.5?'recovered':'recovering';
     return{s,conf:Math.min(90,40+(hrvB.n||0)*2),why}}},
 thyroid:{n:'Thyroid status',states:{
   optimal:{n:'Mid-range',c:'var(--ok)',d:'TSH near the middle of the reference range.',next:['drifting']},
   drifting:{n:'Drifting',c:'var(--warn)',d:'Moving away from the middle. Worth a recheck before symptoms arrive.',next:['optimal','under','over']},
   under:{n:'Under-replaced',c:'var(--high)',d:'TSH high. Fatigue, cold intolerance and slow cognition follow.',next:['drifting']},
   over:{n:'Over-replaced',c:'var(--crit)',d:'TSH suppressed. Bone loss and atrial fibrillation risk rise.',next:['drifting']},
   unknown:{n:'Unknown',c:'var(--ink-3)',d:'No thyroid result on file.',next:['optimal','under','over']}},
   evaluate(){const f=factNow('TSH');
     if(!f)return{s:'unknown',conf:0,why:['No TSH result recorded.']};
     const v=f.v,why=['Latest TSH '+v+' mIU/L, '+f.ageDays+' days old'];
     const s=v>4?'under':v<0.4?'over':(v>2.5||v<0.8)?'drifting':'optimal';
     if(f.ageDays>180)why.push('That result is over six months old — confidence is decayed accordingly');
     return{s,conf:Math.round(f.conf*100),why}}},
 adherence:{n:'Protocol',states:{
   locked:{n:'Locked in',c:'var(--ok)',d:'Above 90%. Your data can actually be interpreted.',next:['slipping']},
   solid:{n:'Solid',c:'var(--electric)',d:'70–90%. Good enough for most conclusions.',next:['slipping','locked']},
   slipping:{n:'Slipping',c:'var(--warn)',d:'Below 70%. Effects become impossible to attribute.',next:['solid','lapsed']},
   lapsed:{n:'Lapsed',c:'var(--high)',d:'Below 40%. The protocol is nominal rather than real.',next:['slipping']}},
   evaluate(){const a=adherence(21);
     if(!a)return{s:'slipping',conf:10,why:['No dose history in the last three weeks.']};
     const s=a.pct>=90?'locked':a.pct>=70?'solid':a.pct>=40?'slipping':'lapsed';
     return{s,conf:Math.min(95,40+a.tot),why:[a.pct+'% of '+a.tot+' scheduled doses logged over 21 days']}}},
 cognitive:{n:'Cognitive trajectory',states:{
   rising:{n:'Rising',c:'var(--ok)',d:'Battery scores trending up.',next:['stable']},
   stable:{n:'Stable',c:'var(--electric)',d:'No meaningful movement in either direction.',next:['rising','declining']},
   declining:{n:'Declining',c:'var(--high)',d:'Trending down. Check sleep, load and anything new in the stack.',next:['stable']},
   unknown:{n:'No baseline',c:'var(--ink-3)',d:'Take the cognitive battery twice to establish a trajectory.',next:['stable']}},
   evaluate(){const c=S.cog||[];
     if(c.length<3)return{s:'unknown',conf:0,why:['Fewer than three cognitive sessions recorded.']};
     const first=c.slice(0,Math.max(1,Math.floor(c.length/3))),last=c.slice(-Math.max(1,Math.floor(c.length/3)));
     const a=first.reduce((x,y)=>x+y.score,0)/first.length,b=last.reduce((x,y)=>x+y.score,0)/last.length;
     const d=b-a;
     return{s:d>4?'rising':d<-4?'declining':'stable',conf:Math.min(85,30+c.length*6),
       why:[(d>0?'+':'')+Math.round(d)+' point change across '+c.length+' sessions']}}}
};
export function fsmState(key){
  const m=FSM[key]; if(!m)return null;
  const r=m.evaluate(); const st=m.states[r.s]||m.states.unknown;
  const prev=(S.fsm||{})[key];
  const changed=prev&&prev.s!==r.s;
  S.fsm=S.fsm||{};
  if(!prev||prev.s!==r.s){S.fsm[key]={s:r.s,since:today()};
    if(prev)emit('StateTransition',{machine:key,from:prev.s,to:r.s});save()}
  return{key,name:m.n,state:r.s,label:st.n,colour:st.c,desc:st.d,next:st.next.map(n=>m.states[n].n),
    conf:r.conf,why:r.why,since:(S.fsm[key]||{}).since,changed}}
export function allStates(){return Object.keys(FSM).map(fsmState)}

/* ==========================================================================
   ═══ DECISION · OPTIMISATION · CONSTRAINTS ═══
   ========================================================================== */

