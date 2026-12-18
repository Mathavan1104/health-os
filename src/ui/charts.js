/* ==========================================================================
   Every animation is CSS-driven and yields to prefers-reduced-motion.
   ========================================================================== */
import { $, esc, active, SEV } from '../state/store.js';
import { CATS, TAGDEF } from '../data/library.js';
import { computeFlags, tagsOf } from '../engine/interactions.js';

export const RM=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion:reduce)').matches);
export const RAF=(window.requestAnimationFrame||(f=>setTimeout(()=>f(NOW()),16))).bind(window);
export const NOW=()=>(window.performance&&performance.now?performance.now():Date.now());
export const CATCOL=c=>(CATS[c]||{}).c||'#64748b';

/** Renders a skeleton into a container, then defers the real (possibly
 *  expensive — ridge regression, many lab points) render to the next
 *  animation frame so the skeleton actually gets a chance to paint instead
 *  of being overwritten in the same synchronous tick. Gated on
 *  dataset.ready so re-renders of an already-populated panel (e.g. moving
 *  a slider) don't re-flash the skeleton every time. */
export function withSkeleton(id,compute){
  const el=$('#'+id); if(!el)return;
  if(!el.dataset.ready)el.innerHTML='<div class="sk b"></div><div class="sk t"></div><div class="sk s"></div>';
  RAF(()=>{compute();el.dataset.ready='1'});
}

/* --- animated number --- */
export function countUp(el,to,suffix){
  if(!el)return; const from=parseFloat(el.dataset.v||'0')||0; el.dataset.v=to;
  if(RM||from===to){el.textContent=(Math.round(to*10)/10)+(suffix||'');return}
  const t0=NOW(),dur=620;
  el.classList.add('tick'); setTimeout(()=>el.classList.remove('tick'),360);
  const step=t=>{const p=Math.min(1,((t||NOW())-t0)/dur),e=1-Math.pow(1-p,3);
    el.textContent=Math.round(from+(to-from)*e)+(suffix||'');
    if(p<1)RAF(step)};
  RAF(step);
}
export function flash(sel){const el=$(sel);if(!el||RM)return;el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash')}

/* --- svg helpers --- */
export let _gid=0;
/* The three stops were hardcoded neon, so under the clash theme every ring,
   area and gauge painted #00e5b0 straight onto parchment — the one place in
   the app where the old dark palette was still visibly leaking through.
   Reading them from CSS variables lets each theme own its own chart ramp. */
const RAMP = () => {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, f) => (cs.getPropertyValue(n) || '').trim() || f;
  return document.documentElement.getAttribute('data-theme') === 'clash'
    ? [v('--gold-1', '#ffd76e'), v('--gold-2', '#f5a623'), v('--gold-3', '#c97d0a')]
    : ['#00e5b0', '#4da8ff', '#7c5cff'];
};
export function defs(){const id='g'+(++_gid);const R=RAMP();return{id,d:
 '<defs>'+
 '<linearGradient id="'+id+'a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="'+R[0]+'"/><stop offset="52%" stop-color="'+R[1]+'"/><stop offset="100%" stop-color="'+R[2]+'"/></linearGradient>'+
 '<linearGradient id="'+id+'f" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="'+R[1]+'" stop-opacity=".38"/><stop offset="100%" stop-color="'+R[1]+'" stop-opacity="0"/></linearGradient>'+
 '<filter id="'+id+'gl" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'+
 '</defs>'}}
export function svg(vb,inner,cls){return '<svg class="viz '+(cls||'')+'" viewBox="'+vb+'" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">'+inner+'</svg>'}
export function polar(cx,cy,r,deg){const a=(deg-90)*Math.PI/180;return[cx+r*Math.cos(a),cy+r*Math.sin(a)]}
export function arcPath(cx,cy,r,a0,a1){
  const[x0,y0]=polar(cx,cy,r,a1),[x1,y1]=polar(cx,cy,r,a0);
  return 'M'+x0.toFixed(2)+' '+y0.toFixed(2)+'A'+r+' '+r+' 0 '+(a1-a0<=180?0:1)+' 0 '+x1.toFixed(2)+' '+y1.toFixed(2)}
export function nice(n){return n>=1000?(n/1000).toFixed(1)+'k':(Math.round(n*10)/10)}

/* --- progress ring --- */
export function ringSVG(pct,size,label){
  pct=Math.max(0,Math.min(1,pct));
  const D=defs(),c=size/2,r=c-11,C=2*Math.PI*r,off=C*(1-pct);
  return svg('0 0 '+size+' '+size,D.d+
   '<circle cx="'+c+'" cy="'+c+'" r="'+r+'" fill="none" stroke="var(--s2)" stroke-width="10"/>'+
   '<circle cx="'+c+'" cy="'+c+'" r="'+r+'" fill="none" stroke="url(#'+D.id+'a)" stroke-width="10" stroke-linecap="round"'+
   ' transform="rotate(-90 '+c+' '+c+')" class="arc-anim" filter="url(#'+D.id+'gl)" opacity=".9"'+
   ' style="--circ:'+C.toFixed(1)+';--off:'+off.toFixed(1)+';stroke-dasharray:'+C.toFixed(1)+';stroke-dashoffset:'+off.toFixed(1)+'"/>'+
   '<text x="'+c+'" y="'+(c+4)+'" text-anchor="middle" style="font-size:'+(size*.235).toFixed(0)+'px;font-weight:800;fill:var(--ink);font-family:var(--mono);letter-spacing:-.05em">'+Math.round(pct*100)+'<tspan style="font-size:'+(size*.11).toFixed(0)+'px;fill:var(--ink-3)">%</tspan></text>'+
   '<text x="'+c+'" y="'+(c+21)+'" text-anchor="middle" class="lbl">'+esc(label||'')+'</text>')
}
/* tiny inline sparkline for hero stat cards */
export function sparkSVG(vals,col){
  const v=vals.filter(x=>x!=null); if(v.length<2)return '';
  const W=200,H=38,lo=Math.min(...v),hi=Math.max(...v),sp=(hi-lo)||1;
  const X=i=>W*i/(vals.length-1), Y=x=>H-4-(H-10)*(x-lo)/sp;
  let d='',first=null,last=0;
  vals.forEach((x,i)=>{if(x==null)return; if(first===null){first=i;d='M'+X(i).toFixed(1)+' '+Y(x).toFixed(1)}
    else d+=' L'+X(i).toFixed(1)+' '+Y(x).toFixed(1); last=i});
  if(first===null)return '';
  const D=defs();
  return '<svg class="viz" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'+D.d+
   '<path d="'+d+' L'+X(last).toFixed(1)+' '+H+' L'+X(first).toFixed(1)+' '+H+' Z" fill="url(#'+D.id+'f)"/>'+
   '<path d="'+d+'" fill="none" stroke="'+(col||'var(--brand)')+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>'
}

/* --- donut --- */
export function donutSVG(data,size){
  const tot=data.reduce((a,d)=>a+d.v,0)||1,r=size/2-16,C=2*Math.PI*r;let acc=0,out='';
  out+='<circle cx="'+size/2+'" cy="'+size/2+'" r="'+r+'" fill="none" stroke="var(--s2)" stroke-width="15"/>';
  data.forEach((d,i)=>{const len=C*d.v/tot;
    out+='<circle cx="'+size/2+'" cy="'+size/2+'" r="'+r+'" fill="none" stroke="'+d.c+'" stroke-width="15" stroke-linecap="round"'+
     ' transform="rotate(-90 '+size/2+' '+size/2+')" stroke-dasharray="'+len.toFixed(2)+' '+(C-len).toFixed(2)+'"'+
     ' stroke-dashoffset="'+(-acc).toFixed(2)+'" opacity=".92" class="arc-anim"'+
     ' style="--circ:'+C.toFixed(1)+';--off:'+(-acc).toFixed(2)+';animation-delay:'+(i*.07)+'s">'+
     '<title>'+esc(d.n)+': '+d.v+'</title></circle>';
    acc+=len});
  out+='<text x="'+size/2+'" y="'+(size/2-1)+'" text-anchor="middle" style="font-size:30px;font-weight:600;fill:var(--ink);font-family:var(--mono);letter-spacing:-.05em">'+tot+'</text>'+
       '<text x="'+size/2+'" y="'+(size/2+15)+'" text-anchor="middle" class="lbl">compounds</text>';
  return svg('0 0 '+size+' '+size,out)
}
export function legendHTML(data){return '<div class="legend">'+data.map(d=>'<span><i style="background:'+d.c+'"></i>'+esc(d.n)+' <b style="color:var(--ink);font-family:var(--mono)">'+d.v+'</b></span>').join('')+'</div>'}

/* --- vertical bars --- */
export function barsSVG(data,w,h){
  const pad={l:34,r:8,t:12,b:26},iw=w-pad.l-pad.r,ih=h-pad.t-pad.b;
  const max=Math.max(1,...data.map(d=>d.v)),bw=iw/data.length;
  let out='';
  for(let g=0;g<=3;g++){const y=pad.t+ih*g/3;
    out+='<line class="gridline" x1="'+pad.l+'" y1="'+y+'" x2="'+(w-pad.r)+'" y2="'+y+'"/>'+
         '<text x="'+(pad.l-6)+'" y="'+(y+3)+'" text-anchor="end" class="val">'+Math.round(max*(1-g/3))+'</text>'}
  data.forEach((d,i)=>{const bh=ih*d.v/max,x=pad.l+i*bw+bw*.18,bwid=bw*.64;
    out+='<rect x="'+x.toFixed(1)+'" y="'+(pad.t+ih).toFixed(1)+'" width="'+bwid.toFixed(1)+'" height="'+Math.max(2,ih).toFixed(1)+'" rx="5" fill="var(--s1)"/>'+
      '<rect x="'+x.toFixed(1)+'" y="'+(pad.t+ih-bh).toFixed(1)+'" width="'+bwid.toFixed(1)+'" height="'+Math.max(bh,d.v?3:0).toFixed(1)+
      '" rx="5" fill="'+d.c+'" class="bar-anim" style="animation-delay:'+(i*.06)+'s" opacity=".92"><title>'+esc(d.n)+': '+d.v+'</title></rect>'+
      (d.v?'<text x="'+(x+bwid/2).toFixed(1)+'" y="'+(pad.t+ih-bh-7).toFixed(1)+'" text-anchor="middle" class="val" style="fill:var(--ink)">'+d.v+'</text>':'')+
      '<text x="'+(x+bwid/2).toFixed(1)+'" y="'+(h-9)+'" text-anchor="middle" class="lbl">'+esc(d.s||d.n)+'</text>'});
  return svg('0 0 '+w+' '+h,out)
}

/* --- horizontal bars --- */
export function hbarsSVG(data,w){
  const rowH=26,h=data.length*rowH+10,max=Math.max(1,...data.map(d=>d.v)),lw=138;
  let out='';
  data.forEach((d,i)=>{const y=i*rowH+6,bw=(w-lw-58)*d.v/max;
    out+='<text x="0" y="'+(y+13)+'" class="val" style="fill:var(--ink2)">'+esc(d.n.length>20?d.n.slice(0,19)+'…':d.n)+'</text>'+
      '<rect x="'+lw+'" y="'+(y+3)+'" width="'+(w-lw-58)+'" height="14" rx="7" fill="var(--s1)"/>'+
      '<rect class="hbar-anim" x="'+lw+'" y="'+(y+3)+'" width="'+Math.max(bw,3).toFixed(1)+'" height="14" rx="7" fill="'+d.c+'" opacity=".92"'+
      ' style="transform-origin:'+lw+'px 0;animation-delay:'+(i*.05)+'s"><title>'+esc(d.n)+'</title></rect>'+
      '<text x="'+(lw+bw+7).toFixed(1)+'" y="'+(y+14)+'" class="val">'+esc(d.t||d.v)+'</text>'});
  return svg('0 0 '+w+' '+h,out)
}

/* --- line / area chart --- */
export function lineSVG(pts,w,h,opt){
  opt=opt||{}; const pad={l:38,r:12,t:14,b:24},iw=w-pad.l-pad.r,ih=h-pad.t-pad.b;
  const vals=pts.filter(p=>p.v!=null).map(p=>p.v);
  if(!vals.length)return '<div class="empty" style="padding:16px">Not enough data yet.</div>';
  let lo=opt.lo!=null?Math.min(opt.lo,...vals):Math.min(...vals),hi=opt.hi!=null?Math.max(opt.hi,...vals):Math.max(...vals);
  if(lo===hi){lo=lo-1;hi=hi+1} const sp=(hi-lo)*.12; lo-=sp; hi+=sp;
  const X=i=>pad.l+(pts.length<2?iw/2:iw*i/(pts.length-1)), Y=v=>pad.t+ih-ih*(v-lo)/(hi-lo);
  let out='';
  if(opt.band){const y1=Y(opt.band[1]),y2=Y(opt.band[0]);
    out+='<rect x="'+pad.l+'" y="'+Math.min(y1,y2).toFixed(1)+'" width="'+iw+'" height="'+Math.abs(y2-y1).toFixed(1)+
      '" fill="var(--ok)" opacity=".09"/>'+
      '<line class="gridline" x1="'+pad.l+'" y1="'+y1.toFixed(1)+'" x2="'+(w-pad.r)+'" y2="'+y1.toFixed(1)+'" stroke="var(--ok)" opacity=".35" stroke-dasharray="3 3"/>'+
      '<line class="gridline" x1="'+pad.l+'" y1="'+y2.toFixed(1)+'" x2="'+(w-pad.r)+'" y2="'+y2.toFixed(1)+'" stroke="var(--ok)" opacity=".35" stroke-dasharray="3 3"/>'}
  for(let g=0;g<=3;g++){const y=pad.t+ih*g/3,v=hi-(hi-lo)*g/3;
    out+='<line class="gridline" x1="'+pad.l+'" y1="'+y.toFixed(1)+'" x2="'+(w-pad.r)+'" y2="'+y.toFixed(1)+'"/>'+
      '<text x="'+(pad.l-6)+'" y="'+(y+3).toFixed(1)+'" text-anchor="end" class="val">'+nice(v)+'</text>'}
  const real=pts.map((p,i)=>({...p,i})).filter(p=>p.v!=null);
  const d=real.map((p,k)=>(k?'L':'M')+X(p.i).toFixed(1)+' '+Y(p.v).toFixed(1)).join(' ');
  const col=opt.col||'var(--acc)';
  const D=defs(); out=D.d+out;
  if(real.length>1){
    out+='<path d="'+d+' L'+X(real[real.length-1].i).toFixed(1)+' '+(pad.t+ih)+' L'+X(real[0].i).toFixed(1)+' '+(pad.t+ih)+' Z" fill="url(#'+D.id+'f)"/>';
    out+='<path d="'+d+'" fill="none" stroke="url(#'+D.id+'a)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" filter="url(#'+D.id+'gl)" class="line-anim" style="--len:'+(iw*2.4)+';stroke-dasharray:'+(iw*2.4)+'"/>'}
  real.forEach((p,k)=>{const lastOne=k===real.length-1;
    out+='<circle cx="'+X(p.i).toFixed(1)+'" cy="'+Y(p.v).toFixed(1)+'" r="'+(lastOne?4.6:3)+'" fill="'+(lastOne?'var(--brand)':'var(--panel)')+'" stroke="'+(lastOne?'var(--panel)':col)+'" stroke-width="2"'+(lastOne?' filter="url(#'+D.id+'gl)"':'')+'><title>'+esc(p.l||'')+': '+p.v+'</title></circle>'});
  pts.forEach((p,i)=>{if(p.x&&(pts.length<=8||i%Math.ceil(pts.length/6)===0))
    out+='<text x="'+X(i).toFixed(1)+'" y="'+(h-7)+'" text-anchor="middle" class="lbl">'+esc(p.x)+'</text>'});
  return svg('0 0 '+w+' '+h,out)
}

/* --- mechanism overlap network --- */
export const MECHTAGS=['serotonergic','maoi','anticoag','antiplatelet','bleed','glucose_down','glucose_up','bp_down','bp_up',
 'sedative','gaba','stimulant','dopa','sympatho','cholinergic','ache_inh','hepato','nephro','qt','divalent',
 'chelate_sens','thyroid_med','thyroid_slow','thyroid_abs','immunosup','immunostim','androgenic','estrogenic',
 'gh_axis','igf1','k_up','pde5','cyp3a4_inh','cyp3a4_ind','cyp3a4_sub','pgp_inh','pgp_sub','seizure'];
export function netSVG(){
  const items=active().slice(0,28);
  if(items.length<2)return '<div class="empty" style="padding:26px">Add at least two compounds to see how their mechanisms overlap.</div>';
  const W=780,H=Math.max(440,items.length*14+300),cx=W/2,cy=H/2,R=Math.min(cx,cy)-130;
  const flags=computeFlags(),fmap={};
  flags.forEach(f=>{if(!f.ids)return;const k=[...f.ids].sort().join('~');
    if(!fmap[k]||SEV[f.s].r>SEV[fmap[k]].r)fmap[k]=f.s});
  const P=items.map((it,i)=>{const a=(i/items.length)*2*Math.PI-Math.PI/2;
    return{it,x:cx+R*Math.cos(a),y:cy+R*Math.sin(a),a,tags:tagsOf(it).filter(t=>MECHTAGS.includes(t))}});
  let links='',nodes='';
  for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++){
    const sh=P[i].tags.filter(t=>P[j].tags.includes(t));
    const sev=fmap[[P[i].it.id,P[j].it.id].sort().join('~')];
    if(!sh.length&&!sev)continue;
    const col=sev==='crit'?'var(--crit)':sev==='high'?'var(--high)':sev==='mod'?'var(--warn)':'var(--line-2)';
    const wdt=sev?(sev==='crit'?2.6:sev==='high'?2:1.5):Math.min(1.6,.5+sh.length*.35);
    const mx=(P[i].x+P[j].x)/2,my=(P[i].y+P[j].y)/2,qx=cx+(mx-cx)*.42,qy=cy+(my-cy)*.42;
    links+='<path class="net-link" data-a="'+P[i].it.id+'" data-b="'+P[j].it.id+'" d="M'+P[i].x.toFixed(1)+' '+P[i].y.toFixed(1)+
      ' Q'+qx.toFixed(1)+' '+qy.toFixed(1)+' '+P[j].x.toFixed(1)+' '+P[j].y.toFixed(1)+'" stroke="'+col+'" stroke-width="'+wdt+
      '" opacity="'+(sev?.75:.4)+'"><title>'+esc(P[i].it.name)+' ↔ '+esc(P[j].it.name)+(sh.length?' — shares: '+sh.map(t=>TAGDEF[t]).join(', '):'')+
      (sev?' — '+SEV[sev].n+' flag':'')+'</title></path>'}
  P.forEach(p=>{const r=5+Math.min(7,p.tags.length*.9),deg=p.a*180/Math.PI;
    const flip=Math.cos(p.a)<0, lx=p.x+(r+7)*Math.cos(p.a), ly=p.y+(r+7)*Math.sin(p.a);
    nodes+='<g class="net-node" data-id="'+p.it.id+'"><circle cx="'+p.x.toFixed(1)+'" cy="'+p.y.toFixed(1)+'" r="'+r.toFixed(1)+
      '" fill="'+CATCOL(p.it.cat)+'" opacity=".9" stroke="var(--bg)" stroke-width="1.5"/>'+
      '<text x="'+lx.toFixed(1)+'" y="'+ly.toFixed(1)+'" text-anchor="'+(flip?'end':'start')+'" dominant-baseline="middle"'+
      ' transform="rotate('+(flip?deg+180:deg).toFixed(1)+' '+lx.toFixed(1)+' '+ly.toFixed(1)+')">'+esc(p.it.name.length>18?p.it.name.slice(0,17)+'…':p.it.name)+'</text>'+
      '<title>'+esc(p.it.name)+' — '+(p.tags.length?p.tags.map(t=>TAGDEF[t]).join(', '):'no mechanism tags recorded')+'</title></g>'});
  return svg('0 0 '+W+' '+H,'<g id="netLinks">'+links+'</g><g id="netNodes">'+nodes+'</g>')+
   '<div class="legend"><span><i style="background:var(--crit)"></i>critical flag</span><span><i style="background:var(--high)"></i>high</span>'+
   '<span><i style="background:var(--warn)"></i>moderate</span><span><i style="background:#2f4a5e"></i>shared mechanism, no flag</span>'+
   '<span style="color:var(--ink3)">node size = number of recorded mechanisms</span></div>';
}
