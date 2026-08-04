/* ==========================================================================
   INSIGHTS
   ========================================================================== */
import { S, $, active, libOf, today, addDays } from '../../state/store.js';
import { CATS } from '../../data/library.js';
import { dosesFor, taken } from '../../engine/scheduling.js';
import { donutSVG, legendHTML, barsSVG, netSVG, lineSVG, CATCOL, hbarsSVG } from '../charts.js';

export function renderViz(){
  const items=active();
  if(!items.length){
    ['#vizDonut','#vizEv','#vizNet','#vizAdh','#vizCost'].forEach(s=>$(s).innerHTML='<div class="empty" style="padding:22px">Nothing to chart yet — add compounds to your stack.</div>');
    return}
  const byCat=Object.keys(CATS).map(c=>({n:CATS[c].n,v:items.filter(x=>x.cat===c).length,c:CATS[c].c})).filter(d=>d.v);
  $('#vizDonut').innerHTML='<div style="max-width:250px;margin:0 auto">'+donutSVG(byCat,230)+'</div>'+legendHTML(byCat);
  const tiers=[1,2,3,4,5].map(t=>({n:'Tier '+t,s:'●'.repeat(t),v:items.filter(x=>{const l=x.ref?libOf(x.ref):null;return l&&l.e===t}).length,
    c:['#fb7185','#fb923c','#fbbf24','#4ade80','#2dd4bf'][t-1]}));
  const custom=items.filter(x=>!x.ref).length;
  $('#vizEv').innerHTML=barsSVG(tiers,420,190)+
   '<div class="hint" style="margin-top:8px">Tier 1 is animal, cell or anecdotal evidence only. Tier 5 is repeated human randomised trials or established clinical use. '+
   (custom?custom+' custom entr'+(custom===1?'y is':'ies are')+' not counted — they have no library evidence rating. ':'')+
   'A stack weighted toward the left is not automatically wrong, but it should be a deliberate choice.</div>';
  $('#vizNet').innerHTML=netSVG(); wireNet();
  const wk=[];for(let i=11;i>=0;i--){let tot=0,tk=0;
    for(let d=0;d<7;d++){const dt=addDays(today(),-(i*7+d)),ds=dosesFor(dt).filter(x=>(x.it.freq||{}).t!=='prn');
      if(!ds.length)continue;const t=taken(dt);tot+=ds.length;tk+=ds.filter(x=>t.includes(x.key)).length}
    wk.push({v:tot?Math.round(tk/tot*100):null,x:i===0?'now':'-'+i+'w',l:i+' weeks ago'})}
  $('#vizAdh').innerHTML=wk.some(p=>p.v!=null)?lineSVG(wk,420,190,{lo:0,hi:100})+
    '<div class="hint" style="margin-top:8px">Weekly percentage of scheduled doses logged. Gaps are weeks with nothing scheduled.</div>'
    :'<div class="empty" style="padding:22px">Log doses for a week or two and the trend appears here.</div>';
  const costs=items.filter(x=>+x.cost>0).map(x=>({n:x.name,v:+x.cost,t:(S.profile.cur||'$')+(+x.cost).toFixed(2),c:CATCOL(x.cat)}))
    .sort((a,b)=>b.v-a.v).slice(0,12);
  const tot=items.reduce((a,x)=>a+(+x.cost||0),0);
  $('#vizCost').innerHTML=costs.length?hbarsSVG(costs,420)+
    '<div class="row" style="margin-top:10px"><span class="tag acc">total '+(S.profile.cur||'$')+tot.toFixed(2)+'/month</span>'+
    '<span class="tag">'+(S.profile.cur||'$')+(tot*12).toFixed(0)+'/year</span>'+
    '<span class="tag">'+(S.profile.cur||'$')+(tot/30).toFixed(2)+'/day</span></div>'
    :'<div class="empty" style="padding:22px">Add monthly costs when editing a compound and the breakdown appears here.</div>';
}
export function wireNet(){
  const g=$('#vizNet'); if(!g)return;
  const nodes=[...g.querySelectorAll('.net-node')],links=[...g.querySelectorAll('.net-link')];
  nodes.forEach(n=>{
    n.onmouseenter=()=>{const id=n.dataset.id;
      const near=new Set([id]);
      links.forEach(l=>{if(l.dataset.a===id)near.add(l.dataset.b);if(l.dataset.b===id)near.add(l.dataset.a)});
      nodes.forEach(x=>x.classList.toggle('dim',!near.has(x.dataset.id)));
      links.forEach(l=>l.classList.toggle('dim',l.dataset.a!==id&&l.dataset.b!==id))};
    n.onmouseleave=()=>{nodes.forEach(x=>x.classList.remove('dim'));links.forEach(l=>l.classList.remove('dim'))}});
}
