/* ── 2. BITEMPORAL FACT STORE ──────────────────────────────────────────
   A value is never just a number: it is true from a date, until another
   date, from a source, with a confidence.                                */
import { S, today, addDays, daysBetween } from './store.js';
import { METRICS } from '../engine/goal-layer.js';

export const SOURCES={lab:{n:'Laboratory',c:.95},device:{n:'Wearable',c:.75},
  self:{n:'Self-reported',c:.55},derived:{n:'Derived',c:.65},literature:{n:'Literature',c:.7}};
export function facts(key){
  const out=[];
  S.labs.filter(l=>l.marker===key&&!isNaN(parseFloat(l.value))).sort((a,b)=>a.date.localeCompare(b.date))
    .forEach((l,i,arr)=>out.push({k:key,v:parseFloat(l.value),from:l.date,
      until:arr[i+1]?addDays(arr[i+1].date,-1):null,src:'lab',conf:SOURCES.lab.c,unit:l.unit||''}));
  if(!out.length&&METRICS.some(m=>m.k===key)){
    const ds=Object.keys(S.metrics||{}).filter(d=>S.metrics[d][key]!=null).sort();
    ds.forEach((d,i)=>out.push({k:key,v:S.metrics[d][key],from:d,
      until:ds[i+1]?addDays(ds[i+1],-1):null,src:'device',conf:SOURCES.device.c,
      unit:(METRICS.find(m=>m.k===key)||{}).u||''}))}
  return out}
export function factAsOf(key,dateISO){
  const f=facts(key).filter(x=>x.from<=dateISO&&(!x.until||x.until>=dateISO));
  if(!f.length)return null;
  const cur=f[f.length-1];
  const ageDays=daysBetween(cur.from,dateISO);
  const decay=Math.max(.35,1-ageDays/365*.45);
  return{...cur,conf:Math.round(cur.conf*decay*100)/100,ageDays}}
export function factNow(key){return factAsOf(key,today())}
export function factTimeline(key){return facts(key).map(f=>({...f,
  until:f.until||'current',span:f.until?daysBetween(f.from,f.until):daysBetween(f.from,today())}))}

