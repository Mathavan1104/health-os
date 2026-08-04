/* ── 1. EVENT SOURCING ─────────────────────────────────────────────────
   Records are never mutated in place. Every change is an immutable event,
   so any past state can be reconstructed exactly.                        */
import { S, save, today, addDays } from './store.js';

export const EVT={
  types:['CompoundAdded','CompoundChanged','CompoundArchived','CompoundRemoved',
    'DoseTaken','DoseSkipped','LabRecorded','MetricRecorded','JournalWritten',
    'CognitiveTested','GoalUpdated','MilestoneReached','ProtocolLoaded',
    'ExperimentStarted','ExperimentConcluded','HypothesisFormed','InsightDiscovered',
    'AchievementUnlocked','ScheduleOptimised','StateTransition'],
  seq:0
};
export function evLog(){S.events=S.events||[];return S.events}
export function emit(type,payload,meta){
  const L=evLog();
  const e={i:(L.length?L[L.length-1].i:0)+1,t:Date.now(),d:today(),type,p:payload||{},m:meta||{}};
  L.push(e);
  if(L.length>6000)L.splice(0,L.length-6000);
  S.evDirty=1;
  return e}
export function eventsBetween(from,to){return evLog().filter(e=>(!from||e.d>=from)&&(!to||e.d<=to))}
export function eventsOfType(type,n){const r=evLog().filter(e=>e.type===type);return n?r.slice(-n):r}
/* Reduce the log into a projection of state at a point in time. */
export function projectAt(dateISO){
  const proj={stack:{},labs:[],metrics:{},log:{},cog:[],goals:null,events:0};
  for(const e of evLog()){
    if(dateISO&&e.d>dateISO)break;
    proj.events++;
    const p=e.p;
    switch(e.type){
      case 'CompoundAdded': case 'ProtocolLoaded':
        (p.items||[p]).forEach(it=>{if(it&&it.id)proj.stack[it.id]={...it}});break;
      case 'CompoundChanged': if(proj.stack[p.id])Object.assign(proj.stack[p.id],p.changes||{});break;
      case 'CompoundArchived': if(proj.stack[p.id])proj.stack[p.id].archived=!!p.archived;break;
      case 'CompoundRemoved': delete proj.stack[p.id];break;
      case 'LabRecorded': proj.labs.push(p);break;
      case 'MetricRecorded': proj.metrics[p.date]=Object.assign(proj.metrics[p.date]||{},p.values||{});break;
      case 'JournalWritten': proj.log[p.date]=Object.assign(proj.log[p.date]||{},p.values||{});break;
      case 'CognitiveTested': proj.cog.push(p);break;
      case 'GoalUpdated': proj.goals=p;break;
    }
  }
  proj.list=Object.values(proj.stack).filter(x=>!x.archived);
  return proj}
export function rewindSummary(days){
  const out=[];
  for(let i=0;i<days;i++){const d=addDays(today(),-i);
    const evs=eventsBetween(d,d);
    if(evs.length)out.push({d,n:evs.length,
      kinds:[...new Set(evs.map(e=>e.type))],
      stack:projectAt(d).list.length})}
  return out.reverse()}
/* Backfill a log from existing state the first time this runs, so history
   is not empty for anyone who used the app before the kernel existed. */
export function seedEvents(){
  if(S.evSeeded)return; S.evSeeded=1; S.events=S.events||[];
  const push=(type,p,d)=>S.events.push({i:S.events.length+1,t:Date.parse(d||today())||Date.now(),
    d:d||today(),type,p,m:{backfill:1}});
  S.stack.forEach(x=>push('CompoundAdded',{...x},x.start));
  S.labs.forEach(l=>push('LabRecorded',l,l.date));
  Object.keys(S.metrics||{}).sort().forEach(d=>push('MetricRecorded',{date:d,values:S.metrics[d]},d));
  Object.keys(S.log||{}).sort().forEach(d=>{const v={...S.log[d]};delete v.taken;
    if(Object.keys(v).length)push('JournalWritten',{date:d,values:v},d)});
  (S.cog||[]).forEach(c=>push('CognitiveTested',c,c.date));
  S.events.sort((a,b)=>a.d.localeCompare(b.d));
  S.events.forEach((e,i)=>e.i=i+1);
  save()}

