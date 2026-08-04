/* ==========================================================================
   BIOMARKER TRENDS — general adult ranges only. Your lab's range wins.
   ========================================================================== */
import { S, $, esc } from '../state/store.js';
import { lineSVG, withSkeleton } from '../ui/charts.js';

export const RANGES={'25(OH)D':[30,60,'ng/mL'],'Ferritin':[30,300,'ng/mL'],'B12':[300,900,'pg/mL'],
 'Homocysteine':[5,10,'µmol/L'],'TSH':[0.4,4,'mIU/L'],'HbA1c':[4,5.6,'%'],'Fasting glucose':[70,99,'mg/dL'],
 'ALT':[0,40,'U/L'],'AST':[0,40,'U/L'],'GGT':[0,55,'U/L'],'hs-CRP':[0,1,'mg/L'],
 'LDL':[0,100,'mg/dL'],'Triglycerides':[0,150,'mg/dL'],'HDL':[40,100,'mg/dL'],
 'Creatinine':[0.7,1.3,'mg/dL'],'eGFR':[90,140,'mL/min'],'Potassium':[3.5,5.1,'mmol/L'],
 'Haematocrit':[38,50,'%'],'IGF-1':[80,250,'ng/mL'],'Total testosterone':[300,1000,'ng/dL'],'INR':[2,3,'target range on warfarin']};
export function renderMarkerCharts(){
  if(!$('#labCharts'))return;
  withSkeleton('labCharts',()=>renderMarkerChartsNow());
}
function renderMarkerChartsNow(){
  const el=$('#labCharts'); if(!el)return;
  const by={};
  S.labs.forEach(r=>{const v=parseFloat(r.value); if(isNaN(v))return;(by[r.marker]=by[r.marker]||[]).push({d:r.date,v,u:r.unit})});
  const keys=Object.keys(by).filter(k=>by[k].length>=2).sort();
  if(!keys.length){el.innerHTML='<div class="empty" style="padding:20px">Log the same marker twice and a trend chart appears here.<div style="font-size:11px;margin-top:6px">Two points is a line; four is a trend. One is just a number.</div></div>';return}
  el.innerHTML=keys.map(k=>{
    const rows=by[k].sort((a,b)=>a.d.localeCompare(b.d));
    const rg=RANGES[k],last=rows[rows.length-1],prev=rows[rows.length-2];
    const dv=last.v-prev.v, inRange=rg?(last.v>=rg[0]&&last.v<=rg[1]):null;
    const pts=rows.map(r=>({v:r.v,x:r.d.slice(5),l:r.d}));
    return '<div class="mk"><div class="h"><b>'+esc(k)+'</b><span class="last">'+last.v+'</span>'+
      '<span class="un">'+esc(last.u||(rg?rg[2]:''))+'</span>'+
      '<span class="tag" style="color:'+(dv>0?'#5eead4':dv<0?'#fdba74':'var(--ink3)')+'">'+(dv>0?'▲ +':dv<0?'▼ ':'')+(dv?Math.round(dv*100)/100:'no change')+'</span>'+
      (inRange!==null?'<span class="tag'+(inRange?' acc':'')+'" style="'+(inRange?'':'color:#fdba74;border-color:#4c3a24')+'">'+(inRange?'in general range':'outside general range')+'</span>':'')+
      '<span class="sp"></span><span class="un">'+rows.length+' results</span></div>'+
      lineSVG(pts,420,150,rg?{band:[rg[0],rg[1]],lo:rg[0],hi:rg[1]}:{})+
      (rg?'<div class="hint">Shaded band is a general adult reference range ('+rg[0]+'–'+rg[1]+' '+esc(rg[2])+'). Reference ranges differ between labs and assays, and "normal" is not the same as "optimal for you" — your lab\'s range and your clinician\'s reading both outrank this.</div>':'')+
      '</div>'}).join('');
}
