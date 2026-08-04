/* ==========================================================================
   SCHEDULING
   ========================================================================== */
import { S, SLOTS, save, today, addDays, daysBetween, parseD } from '../state/store.js';

export function scheduledOn(it,date){
  if(it.archived)return false;
  if(it.start&&date<it.start)return false;
  if(it.end&&date>it.end)return false;
  const f=it.freq||{t:'daily'};
  if(f.t==='daily')return true;
  if(f.t==='days')return (f.days||[]).includes(parseD(date).getDay());
  if(f.t==='cycle'){const on=+f.on||5,off=+f.off||2,len=on+off;
    if(!it.start)return true; const d=daysBetween(it.start,date); if(d<0)return false;
    return (d%len)<on;}
  if(f.t==='prn')return false;
  return true;
}
export function cycleInfo(it,date){
  const f=it.freq||{};if(f.t!=='cycle'||!it.start)return null;
  const on=+f.on||5,off=+f.off||2,len=on+off,d=daysBetween(it.start,date);
  if(d<0)return null; const p=d%len;
  return p<on?{on:true,day:p+1,of:on,next:on-p}:{on:false,day:p-on+1,of:off,next:len-p};
}
export function dosesFor(date){
  const out=[];
  for(const it of S.stack){ if(!scheduledOn(it,date))continue;
    for(const sl of (it.slots&&it.slots.length?it.slots:['am'])) out.push({it,slot:sl,key:it.id+'|'+sl}); }
  const ord={};SLOTS.forEach((s,i)=>ord[s.k]=i);
  return out.sort((a,b)=>(ord[a.slot]-ord[b.slot])||a.it.name.localeCompare(b.it.name));
}
export function taken(date){return (S.log[date]&&S.log[date].taken)||[]}
export function toggleDose(date,key){
  S.log[date]=S.log[date]||{taken:[]};const t=S.log[date].taken=S.log[date].taken||[];
  const i=t.indexOf(key); if(i>=0)t.splice(i,1);else t.push(key); save();
}
export function adherence(days){
  let tot=0,tk=0; for(let i=0;i<days;i++){const d=addDays(today(),-i);
    const ds=dosesFor(d).filter(x=>(x.it.freq||{}).t!=='prn'); if(!ds.length)continue;
    const t=taken(d); tot+=ds.length; tk+=ds.filter(x=>t.includes(x.key)).length;}
  return tot?{pct:Math.round(tk/tot*100),tot,tk}:null;
}
