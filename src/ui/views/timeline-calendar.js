/* ==========================================================================
   24-HOUR TIMELINE · CALENDAR
   ========================================================================== */
import { S, UI, esc, $, active, today, parseD, iso, toast } from '../../state/store.js';
import { SLOTS } from '../../state/store.js';
import { dosesFor, taken, cycleInfo } from '../../engine/scheduling.js';
import { tagsOf } from '../../engine/interactions.js';
import { svg } from '../charts.js';
import { SCALES } from './editor-labs-journal.js';
import { go, freqLabel } from './today.js';

export function hrOf(s){const m=/^(\d{1,2}):(\d{2})/.exec(s||'');return m?(+m[1]+(+m[2])/60):null}
export function tl24SVG(date){
  const ds=dosesFor(date);
  if(!ds.length)return '<div class="empty" style="padding:22px">Nothing scheduled — the timeline fills in as you build your stack.</div>';
  const W=760,H=196,L=44,R=W-20,IW=R-L,Y=96;
  const X=h=>L+IW*Math.max(0,Math.min(24,h))/24;
  let out='';
  const bed=hrOf(S.slots.bed),wake=hrOf(S.slots.am);
  if(bed!=null&&wake!=null){
    out+='<rect x="'+X(bed)+'" y="30" width="'+(X(24)-X(bed)).toFixed(1)+'" height="'+(H-64)+'" rx="6" fill="var(--s1)"/>'+
         '<rect x="'+X(0)+'" y="30" width="'+(X(wake)-X(0)).toFixed(1)+'" height="'+(H-64)+'" rx="6" fill="var(--s1)"/>'+
         '<text x="'+((X(0)+X(wake))/2).toFixed(1)+'" y="44" text-anchor="middle" class="lbl">sleep</text>'}
  out+='<line class="axis" x1="'+L+'" y1="'+Y+'" x2="'+R+'" y2="'+Y+'"/>';
  for(let h=0;h<=24;h+=2){out+='<line class="gridline" x1="'+X(h).toFixed(1)+'" y1="'+(Y-5)+'" x2="'+X(h).toFixed(1)+'" y2="'+(Y+5)+'"/>'+
    '<text x="'+X(h).toFixed(1)+'" y="'+(Y+20)+'" text-anchor="middle" class="lbl">'+String(h).padStart(2,'0')+'</text>'}
  const groups={},t=taken(date);
  ds.forEach(r=>{(groups[r.slot]=groups[r.slot]||[]).push(r)});
  const placed=[];
  const lay=[];
  SLOTS.forEach(sl=>{const rows=groups[sl.k]; if(!rows)return;
    let h=hrOf(S.slots[sl.k]); if(h==null)h=sl.k==='prn'?12:8;
    lay.push({sl,rows,h,x:X(h),up:['am','pre','bed'].includes(sl.k)})});
  [true,false].forEach(side=>{const g=lay.filter(o=>o.up===side).sort((a,b)=>a.x-b.x);
    for(let i=1;i<g.length;i++){const gap=g[i].x-g[i-1].x; if(gap<64)g[i].x=g[i-1].x+64}
    const over=g.length?g[g.length-1].x-(R-32):0;
    if(over>0)g.forEach(o=>o.x-=over)});
  lay.forEach(o=>{
    const sl=o.sl,rows=o.rows,h=o.h,x=o.x,up=o.up,by=up?Y-16:Y+30;
    const done=rows.filter(r=>t.includes(r.key)).length,pct=done/rows.length;
    const bh=Math.min(58,16+rows.length*7),ty=up?by-bh:by;
    placed.push({k:sl.k,x,h,rows,ty,bh,up});
    out+='<g class="tl-slot"><line x1="'+X(h).toFixed(1)+'" y1="'+Y+'" x2="'+x.toFixed(1)+'" y2="'+(up?ty+bh:ty).toFixed(1)+'" stroke="var(--line-2)" stroke-width="1"/>'+
     '<circle cx="'+X(h).toFixed(1)+'" cy="'+Y+'" r="2.5" fill="var(--line-2)"/>'+
     '<rect x="'+(x-30).toFixed(1)+'" y="'+ty.toFixed(1)+'" width="60" height="'+bh.toFixed(1)+'" rx="10" fill="var(--s2)" stroke="'+(pct===1?'var(--ok)':'var(--line-2)')+'" stroke-width="1.2"/>'+
     '<rect x="'+(x-30).toFixed(1)+'" y="'+ty.toFixed(1)+'" width="'+(60*pct).toFixed(1)+'" height="'+bh.toFixed(1)+'" rx="8" fill="var(--acc)" opacity=".16"/>'+
     '<text x="'+x.toFixed(1)+'" y="'+(ty+15).toFixed(1)+'" text-anchor="middle" style="font-size:10px;fill:var(--ink2);font-weight:600">'+esc(sl.n)+'</text>'+
     '<text x="'+x.toFixed(1)+'" y="'+(ty+29).toFixed(1)+'" text-anchor="middle" class="val" style="fill:var(--acc)">'+done+'/'+rows.length+'</text>'+
     '<title>'+esc(sl.n)+' '+esc(S.slots[sl.k]||'')+'\n'+rows.map(r=>'• '+r.it.name+(r.it.dose?' — '+r.it.dose:'')).join('\n')+'</title></g>'});
  // absorption conflict connectors
  const blocked=[];
  const blockers=active().filter(x=>tagsOf(x).includes('divalent')||x.ref==='psyll');
  const sens=active().filter(x=>{const tg=tagsOf(x);return tg.includes('chelate_sens')||tg.includes('thyroid_abs')});
  blockers.forEach(b=>sens.forEach(sx=>{ if(b.id===sx.id)return;
    (b.slots||[]).forEach(bs=>(sx.slots||[]).forEach(ss=>{
      const h1=hrOf(S.slots[bs]),h2=hrOf(S.slots[ss]); if(h1==null||h2==null)return;
      const gap=Math.abs(h1-h2); if(gap>=4)return;
      const pa=placed.find(p=>p.k===bs),pb=placed.find(p=>p.k===ss);
      blocked.push({a:b.name,b:sx.name,gap,slotA:bs,slotB:ss,x1:pa?pa.x:X(h1),x2:pb?pb.x:X(h2)})}))}));
  const same=blocked.filter(c=>c.slotA===c.slotB), apart=blocked.filter(c=>c.slotA!==c.slotB);
  apart.slice(0,6).forEach((c,i)=>{const mx=(c.x1+c.x2)/2,span=Math.abs(c.x2-c.x1),dip=Y-40-i*10-Math.min(30,span*.12);
    out+='<path d="M'+c.x1.toFixed(1)+' '+(Y-3)+' Q'+mx.toFixed(1)+' '+dip.toFixed(1)+' '+c.x2.toFixed(1)+' '+(Y-3)+'" fill="none" stroke="var(--high)" stroke-width="1.6" stroke-dasharray="4 3" opacity=".85">'+
      '<title>'+esc(c.a)+' and '+esc(c.b)+' are only '+(Math.round(c.gap*10)/10)+' h apart — aim for 4 h so absorption is not blocked</title></path>'});
  const bySlot={}; same.forEach(c=>(bySlot[c.slotA]=bySlot[c.slotA]||[]).push(c));
  Object.keys(bySlot).forEach(k=>{const pl=placed.find(p=>p.k===k); if(!pl)return;
    const cs=bySlot[k],wx=pl.x+30,wy=pl.up?pl.ty+pl.bh-3:pl.ty+3;
    out+='<g><circle cx="'+wx.toFixed(1)+'" cy="'+wy.toFixed(1)+'" r="9" fill="var(--high)" stroke="var(--bg)" stroke-width="1.5"/>'+
      '<text x="'+wx.toFixed(1)+'" y="'+(wy+3.5).toFixed(1)+'" text-anchor="middle" style="font-size:11px;font-weight:800;fill:#241000">!</text>'+
      '<title>Taken together in this slot and competing for absorption:\n'+cs.map(c=>'• '+c.a+' blocks '+c.b).join('\n')+'\nMove one of them at least 4 h away.</title></g>'});
  if(blocked.length)out+='<text x="'+L+'" y="18" class="lbl" style="fill:var(--high)">'+blocked.length+' absorption conflict'+(blocked.length===1?'':'s')+
    (same.length?' — '+same.length+' in the same slot (marked !)':'')+'</text>';
  return svg('0 0 '+W+' '+H,out)+
   '<div class="legend"><span><i style="background:var(--acc);opacity:.5"></i>logged portion of each slot</span>'+
   '<span><i style="background:var(--high)"></i>doses spaced under 4 h apart that compete for absorption</span>'+
   '<span><i style="background:var(--s2);border:1px solid var(--line)"></i>sleep window</span></div>';
}

/* ==========================================================================
   CALENDAR
   ========================================================================== */
export function monthDays(base){
  const y=base.getFullYear(),m=base.getMonth(),first=new Date(y,m,1),start=new Date(y,m,1-first.getDay()),out=[];
  for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);out.push({d:iso(d),out:d.getMonth()!==m})}
  return out}
export function dayStats(date){
  const ds=dosesFor(date).filter(x=>(x.it.freq||{}).t!=='prn'),t=taken(date);
  const done=ds.filter(x=>t.includes(x.key)).length;
  const cyc=active().map(x=>({x,c:cycleInfo(x,date)})).filter(o=>o.c);
  const j=S.log[date]||{}; const rated=SCALES.some(([k])=>j[k]);
  return{tot:ds.length,done,pct:ds.length?done/ds.length:null,cyc,rated,note:!!j.notes}}
export function renderCal(){
  const y=UI.calMonth.getFullYear(),m=UI.calMonth.getMonth();
  $('#calTitle').textContent=UI.calMonth.toLocaleDateString(undefined,{month:'long',year:'numeric'});
  const days=monthDays(UI.calMonth);
  let h=['S','M','T','W','T','F','S'].map(d=>'<div class="dow">'+d+'</div>').join('');
  let mTot=0,mDone=0,mRated=0,streak=0,best=0;
  days.forEach((o,i)=>{
    const st=dayStats(o.d),isToday=o.d===today(),fut=o.d>today();
    if(!o.out){mTot+=st.tot;mDone+=st.done;if(st.rated)mRated++;
      if(!fut){if(st.pct===1){streak++;best=Math.max(best,streak)}else if(st.tot)streak=0}}
    const r=9,C=2*Math.PI*r,off=st.pct==null?C:C*(1-st.pct);
    const col=st.pct==null?'var(--s2)':st.pct>=1?'var(--ok)':st.pct>=.5?'var(--brand)':'var(--high)';
    h+='<div class="day'+(o.out?' out':'')+(isToday?' today':'')+(o.d===UI.viewDate?' sel':'')+'" data-d="'+o.d+'" style="animation-delay:'+(i*.006)+'s">'+
      '<div class="n">'+parseD(o.d).getDate()+'</div>'+
      (st.tot&&!fut?'<div class="mini">'+svg('0 0 26 26','<circle cx="13" cy="13" r="'+r+'" fill="none" stroke="#1b2531" stroke-width="3"/>'+
        '<circle cx="13" cy="13" r="'+r+'" fill="none" stroke="'+col+'" stroke-width="3" stroke-linecap="round" transform="rotate(-90 13 13)"'+
        ' stroke-dasharray="'+C.toFixed(1)+'" stroke-dashoffset="'+off.toFixed(1)+'"/>')+'</div>':'')+
      (st.rated||st.note?'<div style="position:absolute;top:5px;right:5px;width:5px;height:5px;border-radius:50%;background:var(--violet);z-index:2"></div>':'')+
      (st.cyc.length?'<div class="bands">'+st.cyc.slice(0,4).map(o2=>'<i style="background:'+(o2.c.on?'var(--acc)':'#33475c')+';opacity:'+(o2.c.on?.85:.4)+'"></i>').join('')+'</div>':'')+
      '<title>'+o.d+' — '+(st.tot?st.done+'/'+st.tot+' doses':'nothing scheduled')+'</title></div>'});
  $('#calGrid').innerHTML=h;
  $('#calGrid').querySelectorAll('.day').forEach(el=>el.onclick=()=>{UI.viewDate=el.dataset.d;go('today');toast('Opened '+el.dataset.d)});
  $('#calStat').textContent=mTot?Math.round(mDone/mTot*100)+'% logged':'no doses';
  $('#calLeg').innerHTML='<span><i style="background:var(--ok)"></i>full day logged</span><span><i style="background:var(--acc)"></i>partial</span>'+
    '<span><i style="background:var(--high)"></i>mostly missed</span><span><i style="background:var(--violet)"></i>journal entry</span>'+
    '<span><i style="background:var(--acc);opacity:.85"></i>cycle ON</span><span><i style="background:#33475c"></i>cycle OFF</span>';
  const cyc=active().filter(x=>(x.freq||{}).t==='cycle');
  const dim=new Date(y,m+1,0).getDate();
  $('#calBands').innerHTML=cyc.length?cyc.map(x=>{
    let strip='';for(let d=1;d<=dim;d++){const c=cycleInfo(x,iso(new Date(y,m,d)));
      strip+='<i style="flex:1;height:16px;border-radius:3px;background:'+(c?(c.on?'var(--brand)':'var(--s3)'):'var(--s1)')+';opacity:'+(c&&c.on?.9:.65)+'"></i>'}
    return '<div style="margin-bottom:11px"><div class="row" style="margin-bottom:4px"><b style="font-size:12.5px">'+esc(x.name)+'</b>'+
      '<span class="tag">'+freqLabel(x)+'</span></div><div style="display:flex;gap:2px">'+strip+'</div></div>'}).join('')
    :'<div class="empty" style="padding:16px">No cycled compounds this month.</div>';
  $('#calSum').innerHTML='<div class="grid g2" style="gap:10px">'+
    [['Doses scheduled',mTot],['Doses logged',mDone],['Days journalled',mRated],['Best full-day streak',best]]
    .map(([k,v])=>'<div class="stat" style="animation:none"><div class="k">'+k+'</div><div class="v">'+v+'</div></div>').join('')+'</div>';
}
