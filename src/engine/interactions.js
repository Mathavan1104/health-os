/* ==========================================================================
   INTERACTION ENGINE
   ========================================================================== */
import { libOf, active, SEV } from '../state/store.js';
import { RULES, PAIRS, ADVISE } from '../data/rules.js';

export function tagsOf(it){const l=it.ref?libOf(it.ref):null;return [...new Set([...(l?l.tg:[]),...(it.tags||[])])]}
export function computeFlags(list){
  const items=list||active(), out=[], seen=new Set();
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
    const A=items[i],B=items[j],ta=tagsOf(A),tb=tagsOf(B);
    for(const r of RULES){
      const m=(ta.includes(r.a)&&tb.includes(r.b))||(ta.includes(r.b)&&tb.includes(r.a));
      if(!m)continue;
      const k=[A.id,B.id].sort().join('~')+'~'+r.t; if(seen.has(k))continue; seen.add(k);
      out.push({s:r.s,t:r.t,d:r.d,x:r.x,refs:r.refs,pair:[A.name,B.name],ids:[A.id,B.id],via:r.a+' × '+r.b});
    }
    for(const p of PAIRS){
      let m;
      if(p.ytag) m=(A.ref===p.x&&tb.includes(p.ytag))||(B.ref===p.x&&ta.includes(p.ytag));
      else m=(A.ref===p.x&&B.ref===p.y)||(A.ref===p.y&&B.ref===p.x);
      if(!m)continue;
      const k=[A.id,B.id].sort().join('~')+'~'+p.t; if(seen.has(k))continue; seen.add(k);
      out.push({s:p.s,t:p.t,d:p.d,x:p.act,refs:p.refs,pair:[A.name,B.name],ids:[A.id,B.id],via:'specific pair'});
    }
  }
  for(const a of ADVISE){ let ok=false; try{ok=a.if(items)}catch(e){}
    if(ok)out.push({s:a.s,t:a.t,d:a.d,x:a.x,refs:a.refs,pair:null,via:'stack advisory'}); }
  return out.sort((x,y)=>SEV[y.s].r-SEV[x.s].r);
}
export function timingConflicts(){
  const items=active(),out=[];
  const blockers=items.filter(x=>tagsOf(x).includes('divalent')||x.ref==='psyll');
  const sens=items.filter(x=>{const t=tagsOf(x);return t.includes('chelate_sens')||t.includes('thyroid_abs')});
  for(const b of blockers)for(const s of sens){
    if(b.id===s.id)continue;
    const sharedSlot=(b.slots||[]).some(x=>(s.slots||[]).includes(x));
    out.push({a:b.name,b:s.name,same:sharedSlot,
      msg:sharedSlot?'Currently scheduled in the same slot — absorption of '+s.name+' will be reduced.':'Scheduled apart. Keep at least 4 hours between them.'});
  }
  const fat=items.filter(x=>tagsOf(x).includes('fat_sol')&&(x.slots||[]).includes('am'));
  if(fat.length)out.push({a:'Fat-soluble compounds',b:fat.map(x=>x.name).join(', '),same:false,
    msg:'These need dietary fat to absorb properly. Taken with black coffee or fasted, much of the dose is wasted.'});
  return out;
}
export function loadBurden(){
  const items=active(),map={};
  const watch={sedative:'Sedation',stimulant:'Stimulant load',sero_strong:'Strong serotonergic agents',
    sero_mod:'Serotonergic load',anticholinergic:'Anticholinergic burden',opioid:'Opioid load',
    resp_depress:'Respiratory depression',qt:'QT prolongation',bradycardia:'Heart-rate slowing',
    antiplatelet:'Bleeding risk',bleed:'Bleeding risk',hepato:'Liver load',nephro:'Kidney load',
    glucose_down:'Glucose lowering',glucose_up:'Glucose raising',myopathy:'Muscle injury risk',
    hypok:'Potassium loss',hypona:'Sodium loss',bone_loss:'Bone density loss',
    bp_down:'Blood-pressure lowering',bp_up:'Blood-pressure raising',cholinergic:'Cholinergic load',
    androgenic:'Androgenic load',estrogenic:'Estrogenic load',immunostim:'Immune stimulation',
    immunosup:'Immune suppression',divalent:'Mineral competition',cyp3a4_sub:'CYP3A4-cleared drugs',
    weight_gain:'Weight gain',teratogen:'Pregnancy risk'};
  for(const it of items)for(const t of tagsOf(it)) if(watch[t])(map[t]=map[t]||[]).push(it.name);
  return Object.entries(map).filter(([k,v])=>v.length>=2)
    .sort((a,b)=>b[1].length-a[1].length).map(([k,v])=>({k,n:watch[k],items:v}));
}
