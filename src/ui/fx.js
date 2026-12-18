/* ==========================================================================
   ═══ CINEMATIC ENGINE ═══
   One shared animation loop. Pauses when hidden. Yields to reduced-motion.
   ========================================================================== */
import { S, UI, esc, $, $$, active, today, addDays, save } from '../state/store.js';
import { tweenNumber } from './tween-numbers.js';
import { computeFlags } from '../engine/interactions.js';
import { energyModel, forecast, limiters, streak, STREAKDEFS, energyTrend, execTrend } from '../engine/goal-layer.js';
import { SYSTEMS } from './views/bodysystems.js';
import { ico, ICONS } from './icons.js';
import { dosesFor, taken } from '../engine/scheduling.js';
import { met } from '../engine/goal-layer.js';
import { hrOf } from './views/timeline-calendar.js';

export const RMQ=window.matchMedia?window.matchMedia('(prefers-reduced-motion:reduce)'):{matches:false};
export const FX={t:0,tasks:new Map(),running:false,id:0};
export function fxAdd(fn){const id=++FX.id;FX.tasks.set(id,fn);fxStart();return id}
export function fxDel(id){FX.tasks.delete(id)}
export function fxStart(){if(FX.running||RMQ.matches)return;FX.running=true;
  const step=t=>{if(!FX.running)return;FX.t=t/1000;
    FX.tasks.forEach(fn=>{try{fn(FX.t)}catch(e){}});
    FX.raf=requestAnimationFrame(step)};
  FX.raf=requestAnimationFrame(step)}
export function fxStop(){FX.running=false;if(FX.raf)cancelAnimationFrame(FX.raf)}
document.addEventListener('visibilitychange',()=>{document.hidden?fxStop():fxStart()});

/* ── canvas helper (handles device pixel ratio) ───────────────────────── */
export function cv(el,w,h){
  if(!el||!el.getContext)return null;
  let c=null; try{c=el.getContext('2d')}catch(e){return null}
  if(!c||!c.setTransform)return null;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  el.width=w*dpr;el.height=h*dpr;el.style.width=w+'px';el.style.height=h+'px';
  c.setTransform(dpr,0,0,dpr,0,0);return c}
export function hex2rgb(h){const m=/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(h);
  return m?[parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)]:[0,229,160]}
export function cssVar(n,fb){try{const v=getComputedStyle(document.documentElement).getPropertyValue(n).trim();return v||fb}catch(e){return fb}}

/* ==========================================================================
   ENERGY CORE — arc reactor
   ========================================================================== */
export const CORES={};
export function energyCore(mount,size,value,opts){
  opts=opts||{};
  if(!mount)return;
  const key=mount.id||('core'+(++FX.id));mount.id=key;
  if(CORES[key]){fxDel(CORES[key].task)}
  mount.innerHTML='<canvas></canvas><div class="coreOverlay">'+
    '<div><div class="coreVal" style="font-size:'+Math.round(size*.235)+'px">0</div>'+
    '<div class="coreLbl">'+esc(opts.label||'energy')+'</div>'+
    (opts.delta!=null?'<div class="coreDelta" style="color:'+(opts.delta>=0?'var(--ok)':'var(--high)')+'">'+
      (opts.delta>0?'▲ +':opts.delta<0?'▼ ':'')+(opts.delta||0)+'%</div>':'')+'</div></div>';
  mount.classList.add('coreWrap');
  const can=mount.querySelector('canvas'),ctx=cv(can,size,size);
  const valEl=mount.querySelector('.coreVal');
  if(!ctx){ if(valEl)valEl.textContent=Math.round(value||0); if(can)can.style.display='none';
    mount.classList.add('noCanvas'); return null }
  const R=size/2, target=Math.max(0,Math.min(100,value||0));
  const st={v:0,parts:[],arcs:[],flash:0};
  for(let i=0;i<52;i++)st.parts.push({a:Math.random()*Math.PI*2,r:R*(.46+Math.random()*.3),
    s:(.12+Math.random()*.5)*(Math.random()<.5?-1:1),sz:.5+Math.random()*1.6,o:.2+Math.random()*.7});
  const em=hex2rgb(cssVar('--emerald','#00E5A0')),el=hex2rgb(cssVar('--electric','#3B9EFF')),vi=hex2rgb(cssVar('--violet','#8B5CFF'));
  const mix=(a,b,t)=>a.map((x,i)=>Math.round(x+(b[i]-x)*t));
  const col=target>=75?em:target>=45?mix(el,em,(target-45)/30):mix(vi,el,Math.max(0,target)/45);
  const rgb=(c,a)=>'rgba('+c[0]+','+c[1]+','+c[2]+','+a+')';
  let counted=0;
  const draw=t=>{
    st.v+=(target-st.v)*.055;
    const p=st.v/100;
    ctx.clearRect(0,0,size,size);
    ctx.save();ctx.translate(R,R);
    // outer tick ring
    ctx.lineWidth=1;
    for(let i=0;i<72;i++){const a=i/72*Math.PI*2+t*.045;
      const on=i/72<=p;const r1=R*.93,r2=R*(on?.87:.90);
      ctx.strokeStyle=rgb(on?col:[90,103,117],on?.55:.16);
      ctx.beginPath();ctx.moveTo(Math.cos(a)*r1,Math.sin(a)*r1);ctx.lineTo(Math.cos(a)*r2,Math.sin(a)*r2);ctx.stroke()}
    // progress arc
    ctx.lineCap='round';
    ctx.strokeStyle=rgb([255,255,255],.045);ctx.lineWidth=R*.085;
    ctx.beginPath();ctx.arc(0,0,R*.72,0,Math.PI*2);ctx.stroke();
    const g=ctx.createLinearGradient(-R,-R,R,R);
    g.addColorStop(0,rgb(em,.95));g.addColorStop(.55,rgb(el,.95));g.addColorStop(1,rgb(vi,.95));
    ctx.strokeStyle=g;ctx.lineWidth=R*.085;
    ctx.shadowBlur=22+st.flash*40;ctx.shadowColor=rgb(col,.75);
    ctx.beginPath();ctx.arc(0,0,R*.72,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();
    ctx.shadowBlur=0;
    // counter-rotating inner rings
    [[.58,.9,-1],[.46,.55,1.6]].forEach(([rr,al,sp],i)=>{
      ctx.strokeStyle=rgb(col,.14*al);ctx.lineWidth=1.2;
      for(let k=0;k<3;k++){const a0=t*.28*sp+k*Math.PI*2/3;
        ctx.beginPath();ctx.arc(0,0,R*rr,a0,a0+Math.PI*.42);ctx.stroke()}});
    // core glow
    const cg=ctx.createRadialGradient(0,0,0,0,0,R*.55);
    const breathe=.5+Math.sin(t*1.15)*.12+st.flash*.5;
    cg.addColorStop(0,rgb(col,.30*breathe+.1));cg.addColorStop(.55,rgb(col,.09*breathe));cg.addColorStop(1,rgb(col,0));
    ctx.fillStyle=cg;ctx.beginPath();ctx.arc(0,0,R*.55,0,Math.PI*2);ctx.fill();
    // orbiting particles
    st.parts.forEach(q=>{q.a+=q.s*.006;
      const wob=Math.sin(t*.9+q.r)*2.2, r=q.r+wob;
      const x=Math.cos(q.a)*r,y=Math.sin(q.a)*r;
      ctx.fillStyle=rgb(col,q.o*(.35+.35*Math.sin(t*1.6+q.a*3))*(1+st.flash));
      ctx.beginPath();ctx.arc(x,y,q.sz,0,Math.PI*2);ctx.fill()});
    // electric arcs
    if(Math.random()<.012+st.flash*.35)st.arcs.push({a:Math.random()*Math.PI*2,life:1,seed:Math.random()*100});
    st.arcs=st.arcs.filter(A=>{A.life-=.055;if(A.life<=0)return false;
      ctx.strokeStyle=rgb([255,255,255],A.life*.55);ctx.lineWidth=1.1;
      ctx.shadowBlur=10;ctx.shadowColor=rgb(col,A.life);
      ctx.beginPath();
      const r0=R*.5,r1=R*.86;
      for(let k=0;k<=7;k++){const f=k/7;const rr=r0+(r1-r0)*f;
        const jit=(Math.sin(A.seed+k*2.7)*.13)*(1-Math.abs(f-.5)*2+.25);
        const a=A.a+jit;const x=Math.cos(a)*rr,y=Math.sin(a)*rr;
        k?ctx.lineTo(x,y):ctx.moveTo(x,y)}
      ctx.stroke();ctx.shadowBlur=0;return true});
    ctx.restore();
    st.flash*=.9;
    // rolling counter
    counted+=(st.v-counted)*.09;
    if(valEl)valEl.textContent=Math.round(counted);
  };
  if(RMQ.matches){st.v=target;counted=target;draw(0);if(valEl)valEl.textContent=Math.round(target)}
  else CORES[key]={task:fxAdd(draw),pulse:()=>{st.flash=1;mount.classList.add('pulsing');
    setTimeout(()=>mount.classList.remove('pulsing'),950)}};
  return CORES[key];
}
export function corePulse(id){const c=CORES[id];if(c&&c.pulse)c.pulse()}

/* ==========================================================================
   SOUND — synthesized, no files, very soft
   ========================================================================== */
export const SFX={ctx:null,on:true};
export function sfxInit(){if(SFX.ctx||!SFX.on)return;
  try{SFX.ctx=new (window.AudioContext||window.webkitAudioContext)()}catch(e){SFX.on=false}}
export function sfx(kind){
  if(!SFX.on||S.profile.sound===0)return;
  sfxInit(); const A=SFX.ctx; if(!A)return;
  if(A.state==='suspended')A.resume();
  const now=A.currentTime;
  const tone=(f,t0,dur,vol,type)=>{
    const o=A.createOscillator(),g=A.createGain();
    o.type=type||'sine';o.frequency.setValueAtTime(f,now+t0);
    g.gain.setValueAtTime(0,now+t0);
    g.gain.linearRampToValueAtTime(vol,now+t0+.012);
    g.gain.exponentialRampToValueAtTime(.0001,now+t0+dur);
    o.connect(g);g.connect(A.destination);o.start(now+t0);o.stop(now+t0+dur+.02)};
  const M={ tick:[[880,0,.05,.022]], toggle:[[660,0,.07,.03],[990,.04,.09,.022]],
    done:[[784,0,.1,.035],[1175,.07,.16,.028]],
    success:[[523,0,.12,.03],[659,.08,.12,.03],[784,.16,.26,.034]],
    alert:[[420,0,.14,.032,'triangle'],[330,.1,.2,.026,'triangle']],
    achieve:[[523,0,.14,.032],[659,.1,.14,.032],[784,.2,.14,.034],[1046,.3,.42,.038]],
    open:[[520,0,.07,.02]], nav:[[700,0,.045,.016]] };
  (M[kind]||M.tick).forEach(a=>tone(a[0],a[1],a[2],a[3],a[4]));
}

/* ==========================================================================
   COUNTERS · RIPPLES · MICRO-FEEDBACK
   ========================================================================== */
/* Delegates to the shared tween, which fixes three real defects this
   had as a standalone implementation:
     - it never cancelled a prior frame request, so a re-render mid-tween
       left two loops writing the same element and the digits juddered;
     - .toFixed(0) forced integers, so no decimal readout could ever tween;
     - 'from' was read out of dataset.n, which starts empty, so the first
       render always counted up from 0 even when the value was unchanged.
   Signature is unchanged so existing call sites need no edit. */
export function rollNumber(el,to,dur,suffix){
  tweenNumber(el,typeof to==='number'?to:parseFloat(to),{ms:dur,suffix:suffix||''});
}
document.addEventListener('pointerdown',e=>{
  const b=e.target.closest('.btn,.pill,.mod,.jvChip');
  if(!b||RMQ.matches)return;
  const r=b.getBoundingClientRect(),d=Math.max(r.width,r.height)*2.2;
  const s=document.createElement('span');s.className='rp';
  s.style.cssText='width:'+d+'px;height:'+d+'px;left:'+(e.clientX-r.left)+'px;top:'+(e.clientY-r.top)+'px';
  if(getComputedStyle(b).position==='static')b.style.position='relative';
  b.appendChild(s);setTimeout(()=>s.remove(),620);
},{passive:true});
document.addEventListener('click',e=>{
  if(e.target.closest('.chk'))sfx('done');
  else if(e.target.closest('.nav button'))sfx('nav');
  else if(e.target.closest('.btn.pri'))sfx('toggle');
  else if(e.target.closest('.btn,.pill'))sfx('tick');
},{passive:true});

/* ==========================================================================
   CELEBRATION — the whole dashboard reacts
   ========================================================================== */
export function celebrate(title,name,detail){
  sfx('achieve');
  document.body.classList.add('celebrate');
  setTimeout(()=>document.body.classList.remove('celebrate'),2700);
  const b=document.createElement('div');b.className='celebBanner';
  b.innerHTML='<div class="ct">'+esc(title)+'</div><div class="cn">'+esc(name)+'</div>'+
    (detail?'<div class="cd">'+esc(detail)+'</div>':'');
  document.body.appendChild(b);
  requestAnimationFrame(()=>b.classList.add('on'));
  setTimeout(()=>{b.classList.remove('on');setTimeout(()=>b.remove(),800)},3400);
  burst();
  const core=Object.keys(CORES)[0]; if(core)corePulse(core);
}
export function burst(){
  if(RMQ.matches)return;
  let fx=document.getElementById('fx');
  if(!fx){fx=document.createElement('canvas');fx.id='fx';document.body.appendChild(fx)}
  const W=innerWidth,H=innerHeight,ctx=cv(fx,W,H); if(!ctx)return;
  const cols=[cssVar('--emerald','#00E5A0'),cssVar('--electric','#3B9EFF'),cssVar('--violet','#8B5CFF')];
  const ps=[];for(let i=0;i<90;i++){const a=Math.random()*Math.PI*2,sp=2+Math.random()*7;
    ps.push({x:W/2,y:H*.24,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-2,life:1,
      c:cols[i%3],r:1+Math.random()*2.6})}
  const id=fxAdd(()=>{
    ctx.clearRect(0,0,W,H);let alive=0;
    ps.forEach(p=>{if(p.life<=0)return;alive++;
      p.x+=p.vx;p.y+=p.vy;p.vy+=.11;p.vx*=.992;p.life-=.0125;
      ctx.globalAlpha=Math.max(0,p.life);ctx.fillStyle=p.c;
      ctx.shadowBlur=10;ctx.shadowColor=p.c;
      ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill()});
    ctx.globalAlpha=1;ctx.shadowBlur=0;
    if(!alive){fxDel(id);ctx.clearRect(0,0,W,H)}});
}

/* ==========================================================================
   ADAPTIVE THEME — accent shifts with time of day and state
   ========================================================================== */
export function adaptTheme(){
  if(S.profile.adaptive===0)return;
  const h=new Date().getHours();
  const e=(typeof energyModel==='function')?energyModel():null;
  let hue;
  if(e&&e.hasData&&e.overall>=78)hue='emerald';
  else if(h>=21||h<5)hue='violet';
  else if(h<11)hue='electric';
  else hue='emerald';
  /* Theme-aware ramps. This function sets --brand/--grad as INLINE styles on
     <html>, which beats every stylesheet including the theme's own tokens —
     so a hardcoded neon map here silently repainted the whole clash palette
     cyan no matter what the CSS said. The clash ramp keeps the same
     three-step structure (accent, secondary, tertiary) in warm hues. */
  const clash=document.documentElement.getAttribute('data-theme')==='clash';
  const map=clash?{
      emerald:['#f5a623','#ffd76e','#c97d0a'],
      electric:['#ffc94d','#f5a623','#b06ee8'],
      violet:['#c97d0a','#f5a623','#8b4fc4']}
    :{emerald:['#00E5A0','#3B9EFF','#8B5CFF'],
      electric:['#3B9EFF','#00E5A0','#8B5CFF'],
      violet:['#8B5CFF','#3B9EFF','#00E5A0']};
  const [a,b,c]=map[hue];
  const r=document.documentElement.style;
  r.setProperty('--brand',a);r.setProperty('--brand-2',b);r.setProperty('--brand-3',c);
  r.setProperty('--grad','linear-gradient(135deg,'+a+' 0%,'+b+' 55%,'+c+' 100%)');
  /* The canvas layers read these directly via getComputedStyle. */
  if(clash){r.setProperty('--emerald',a);r.setProperty('--electric',b)}
  else{r.removeProperty('--emerald');r.removeProperty('--electric')}
  document.documentElement.dataset.hue=hue;
}

/* ==========================================================================
   BOOT SEQUENCE — camera flies into the core
   ========================================================================== */
export function bootSequence(){
  if(S.seen&&S.seen.bootedOnce&&sessionStorage.getItem('hos.booted')){return}
  try{sessionStorage.setItem('hos.booted','1')}catch(e){}
  S.seen=S.seen||{};S.seen.bootedOnce=1;
  const el=document.createElement('div');el.id='boot';
  el.innerHTML='<div class="bootInner"><div id="bootCore" style="width:220px;height:220px;margin:0 auto"></div>'+
    '<div class="bootName">Health OS</div><div class="bootBar"><i></i></div></div>';
  document.body.appendChild(el);
  const e=(typeof energyModel==='function')?energyModel():{overall:0,hasData:false};
  energyCore(document.getElementById('bootCore'),220,e.hasData?e.overall:72,{label:'initialising'});
  const dur=RMQ.matches?300:2200;
  setTimeout(()=>{el.classList.add('gone');sfx('open');
    document.querySelectorAll('section[data-p]:not([hidden])').forEach(s=>{
      s.classList.add('cascade');
      [...s.children].forEach((c,i)=>c.style.animationDelay=(i*.07)+'s');
      setTimeout(()=>s.classList.remove('cascade'),1400)});
    setTimeout(()=>el.remove(),900)},dur);
}

/* ==========================================================================
   PARTICLE NETWORK — signals flowing between floating molecules
   ========================================================================== */
export let NETFX=null;
export function animateNetwork(){
  if(NETFX){fxDel(NETFX);NETFX=null}
  const host=$('#vizNet'); if(!host)return;
  const svg=host.querySelector('svg'); if(!svg||RMQ.matches)return;
  const nodes=[...svg.querySelectorAll('.net-node')],links=[...svg.querySelectorAll('.net-link')];
  if(!nodes.length)return;
  const home=nodes.map(n=>{const c=n.querySelector('circle');
    return{n,c,x:+c.getAttribute('cx'),y:+c.getAttribute('cy'),ph:Math.random()*Math.PI*2,id:n.dataset.id}});
  let hover=null;
  nodes.forEach((n,i)=>{n.addEventListener('pointerenter',()=>hover=home[i]);
    n.addEventListener('pointerleave',()=>hover=null)});
  // signal dots travelling along each link
  const ns='http://www.w3.org/2000/svg';
  const layer=document.createElementNS(ns,'g');layer.setAttribute('class','sig');
  svg.appendChild(layer);
  const sigs=links.slice(0,64).map(l=>{
    const d=document.createElementNS(ns,'circle');
    d.setAttribute('r',2.1);d.setAttribute('fill',l.getAttribute('stroke')||'var(--brand)');
    d.setAttribute('opacity','.9');layer.appendChild(d);
    return{l,d,t:Math.random(),sp:.0025+Math.random()*.0055,len:l.getTotalLength?l.getTotalLength():0}});
  links.forEach(l=>{l.style.strokeDasharray='5 9';l.style.strokeLinecap='round'});
  NETFX=fxAdd(t=>{
    home.forEach(h=>{
      let dx=Math.sin(t*.42+h.ph)*3.4, dy=Math.cos(t*.35+h.ph*1.4)*3.4;
      if(hover&&hover!==h){
        const ax=hover.x-h.x, ay=hover.y-h.y, dist=Math.hypot(ax,ay);
        if(dist<230&&dist>1){const pull=(1-dist/230)*11;dx+=ax/dist*pull;dy+=ay/dist*pull}}
      h.n.style.transform='translate('+dx.toFixed(2)+'px,'+dy.toFixed(2)+'px)';
      h.n.style.transition='transform .5s var(--spring)'});
    links.forEach(l=>{l.style.strokeDashoffset=(-t*22)+''});
    sigs.forEach(s=>{s.t+=s.sp;if(s.t>1)s.t=0;
      if(!s.len&&s.l.getTotalLength)s.len=s.l.getTotalLength();
      if(!s.len)return;
      const p=s.l.getPointAtLength(s.t*s.len);
      s.d.setAttribute('cx',p.x);s.d.setAttribute('cy',p.y);
      s.d.setAttribute('opacity',(.25+.75*Math.sin(s.t*Math.PI)).toFixed(2))});
  });
}

/* ==========================================================================
   HOLOGRAPHIC BODY — light one system, dim the rest, send a pulse
   ========================================================================== */
export function holoBody(){
  const host=$('#bodyFig'); if(!host)return;
  const svg=host.querySelector('svg'); if(!svg)return;
  const ns='http://www.w3.org/2000/svg';
  if(!svg.querySelector('#holoFill')){
    const defs=document.createElementNS(ns,'defs');
    defs.innerHTML='<linearGradient id="holoFill" x1="0" y1="0" x2="0" y2="1">'+
      '<stop offset="0%" stop-color="rgba(59,158,255,.16)"/>'+
      '<stop offset="52%" stop-color="rgba(59,158,255,.07)"/>'+
      '<stop offset="100%" stop-color="rgba(139,92,255,.12)"/></linearGradient>'+
      '<linearGradient id="scanG" x1="0" y1="0" x2="1" y2="0">'+
      '<stop offset="0%" stop-color="rgba(0,229,160,0)"/>'+
      '<stop offset="50%" stop-color="rgba(0,229,160,.55)"/>'+
      '<stop offset="100%" stop-color="rgba(0,229,160,0)"/></linearGradient>';
    svg.insertBefore(defs,svg.firstChild);
    const scan=document.createElementNS(ns,'rect');
    scan.setAttribute('x','60');scan.setAttribute('y','0');scan.setAttribute('width','140');
    scan.setAttribute('height','2');scan.setAttribute('fill','url(#scanG)');
    scan.setAttribute('class','holoScan');scan.setAttribute('pointer-events','none');
    svg.appendChild(scan);
  }
  const groups=[...svg.querySelectorAll('.sys')];
  groups.forEach(g=>{g.classList.remove('dimmed','lit');
    if(UI.sysSel){g.classList.add(g.dataset.k===UI.sysSel?'lit':'dimmed')}});
  if(UI.sysSel&&!RMQ.matches){
    const g=groups.find(x=>x.dataset.k===UI.sysSel);
    const sysDef=SYSTEMS.find(x=>x.k===UI.sysSel);
    if(g&&sysDef){const p=document.createElementNS(ns,'circle');
      let cx=sysDef.ax,cy=sysDef.ay;
      try{if(g.getBBox){const bb=g.getBBox(); if(bb&&bb.width){cx=bb.x+bb.width/2;cy=bb.y+bb.height/2}}}catch(e){}
      p.setAttribute('cx',cx);p.setAttribute('cy',cy);
      p.setAttribute('r',6);p.setAttribute('fill','none');
      p.setAttribute('stroke',getComputedStyle(g).color||'#00E5A0');
      p.setAttribute('stroke-width','1.6');svg.appendChild(p);
      let r=6,o=1;const id=fxAdd(()=>{r+=2.6;o-=.026;
        p.setAttribute('r',r);p.setAttribute('opacity',Math.max(0,o));
        if(o<=0){fxDel(id);p.remove()}})}}
}

/* ==========================================================================
   TIME RAIL — now is always centred; doses approach and fade behind
   ========================================================================== */
export function renderRail(){
  const host=$('#rail'); if(!host)return;
  const d=today(),ds=dosesFor(d),t=taken(d);
  const now=new Date().getHours()+new Date().getMinutes()/60;
  const items=ds.map(r=>{const h=hrOf(S.slots[r.slot]);
    return{...r,h:h==null?(r.slot==='prn'?now:9):h}}).sort((a,b)=>a.h-b.h);
  if(!items.length){host.innerHTML='<div class="empty" style="padding:26px">'+
    '<b>Nothing scheduled today</b>Your day appears here as a moving rail once you build a stack.</div>';return}
  const W=144;
  host.innerHTML='<div class="railNow"></div><div class="railTrack" id="railTrack">'+
    items.map(r=>{const done=t.includes(r.key);
      const cls=done?'done':Math.abs(r.h-now)<.75?'now':r.h<now?'past':'soon';
      return '<div class="railItem '+cls+'" data-h="'+r.h+'" onclick="hitDose(this,\''+d+'\',\''+r.key+'\')">'+
        '<div class="rt">'+String(Math.floor(r.h)).padStart(2,'0')+':'+String(Math.round((r.h%1)*60)).padStart(2,'0')+'</div>'+
        '<div class="rn">'+esc(r.it.name)+'</div>'+
        (r.it.dose?'<div class="rd">'+esc(r.it.dose)+'</div>':'')+'</div>'}).join('')+'</div>';
  const track=$('#railTrack');
  const place=()=>{
    const w=host.clientWidth||600;
    let idx=items.findIndex(r=>r.h>=now); if(idx<0)idx=items.length-1;
    const frac=(()=>{const a=items[Math.max(0,idx-1)],b=items[idx];
      if(!a||!b||a.h===b.h)return idx; const f=(now-a.h)/(b.h-a.h);
      return Math.max(0,idx-1)+Math.max(0,Math.min(1,f))})();
    track.style.transform='translateX('+(w/2-W*frac-W/2)+'px)'};
  place(); setTimeout(place,60);
  host._railTimer&&clearInterval(host._railTimer);
  host._railTimer=setInterval(place,60000);
}

/* ==========================================================================
   BREATHING CALENDAR — mood, energy and sleep bleed through each day
   ========================================================================== */
export function calBreathe(){
  const g=$('#calGrid'); if(!g)return;
  g.querySelectorAll('.day').forEach(el=>{
    const d=el.dataset.d; if(!d)return;
    const l=S.log[d]||{},m=met(d);
    const mood=l.mood?l.mood/5:null, en=l.energy?l.energy/5:null, sl=m.sleepH!=null?Math.min(1,m.sleepH/8):null;
    if(mood==null&&en==null&&sl==null)return;
    const parts=[];
    if(en!=null)parts.push('radial-gradient(120% 90% at 22% 18%,rgba(0,229,160,'+(en*.4).toFixed(2)+'),transparent 62%)');
    if(mood!=null)parts.push('radial-gradient(110% 90% at 82% 26%,rgba(139,92,255,'+(mood*.32).toFixed(2)+'),transparent 62%)');
    if(sl!=null)parts.push('radial-gradient(120% 100% at 50% 96%,rgba(59,158,255,'+(sl*.3).toFixed(2)+'),transparent 66%)');
    el.style.setProperty('--dayGlow',parts.join(','));
    if(!RMQ.matches){el.style.animation='breathe '+(3.6+Math.random()*2.4)+'s ease-in-out infinite';
      el.style.animationDelay=(Math.random()*2)+'s'}
  });
}

/* ==========================================================================
   JARVIS — a persistent intelligence surface
   ========================================================================== */
export const JV={open:false,busy:false};
export function jvBuild(){
  if($('#jv'))return;
  const el=document.createElement('div');el.id='jv';
  el.innerHTML=
    '<div class="jvPanel" id="jvPanel">'+
      '<div class="jvHead"><span class="dot"></span><b>Assistant</b>'+
      '<span class="st" id="jvSt">online</span></div>'+
      '<div class="jvBody" id="jvBody"></div>'+
      '<div class="jvFoot" id="jvFoot"></div>'+
    '</div>'+
    '<div class="jvOrb" id="jvOrb" title="Assistant"><canvas></canvas></div>';
  document.body.appendChild(el);
  const can=el.querySelector('.jvOrb canvas'),ctx=cv(can,54,54);
  const em=hex2rgb(cssVar('--emerald','#00E5A0'));
  if(!ctx){if(can){can.style.display='none';can.parentNode.innerHTML='<span style="width:14px;height:14px;border-radius:50%;background:var(--grad);display:block;box-shadow:0 0 14px var(--brand)"></span>'}}
  else if(!RMQ.matches)fxAdd(t=>{
    ctx.clearRect(0,0,54,54);ctx.save();ctx.translate(27,27);
    const amp=JV.busy?1.8:1;
    for(let i=0;i<3;i++){const r=8+i*5+Math.sin(t*(1.4+i*.5))*1.9*amp;
      ctx.strokeStyle='rgba('+em[0]+','+em[1]+','+em[2]+','+(.5-i*.13)+')';
      ctx.lineWidth=1.3;ctx.beginPath();
      const a0=t*(.5+i*.35)*(i%2?-1:1);
      ctx.arc(0,0,r,a0,a0+Math.PI*1.35);ctx.stroke()}
    const g=ctx.createRadialGradient(0,0,0,0,0,11);
    g.addColorStop(0,'rgba('+em[0]+','+em[1]+','+em[2]+','+(.85*amp)+')');
    g.addColorStop(1,'rgba('+em[0]+','+em[1]+','+em[2]+',0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.fill();
    ctx.restore()});
  else{ctx.fillStyle=cssVar('--emerald','#00E5A0');ctx.beginPath();ctx.arc(27,27,9,0,Math.PI*2);ctx.fill()}
  $('#jvOrb').onclick=()=>jvToggle();
  jvChips();
}
export function jvToggle(force){
  JV.open=force!=null?force:!JV.open;
  $('#jvPanel').classList.toggle('on',JV.open);
  sfx('open');
  if(JV.open&&!$('#jvBody').children.length)jvBrief();
}
export function jvSay(html,cls,delay){
  return new Promise(res=>{
    const body=$('#jvBody'); if(!body)return res();
    const t=document.createElement('div');t.className='jvMsg';
    t.innerHTML='<span class="jvType"><i></i><i></i><i></i></span>';
    body.appendChild(t);body.scrollTop=body.scrollHeight;
    JV.busy=true;$('#jvOrb').classList.add('think');$('#jvSt').textContent='thinking';
    setTimeout(()=>{
      t.className=cls==='card'?'jvCard':cls==='glow'?'jvCard glow':'jvMsg';
      t.innerHTML=html;body.scrollTop=body.scrollHeight;
      JV.busy=false;$('#jvOrb').classList.remove('think');$('#jvSt').textContent='online';
      res()},RMQ.matches?0:(delay||520+Math.random()*420))})
}
/** Supersedes an earlier version whose chips (why/fix/risk/trend, answered
 *  by a since-removed jvAsk) were replaced once the reasoning engines
 *  landed — jvAsk2 (in ui/views/engines.js, which already imports the
 *  engines it needs) is what every chip has actually called since. */
export function jvChips(){
  const q=[['What should I do?','decide'],['What caused the change?','cause'],
    ['What do you suspect?','hypo'],['What did you find?','discover']];
  $('#jvFoot').innerHTML=q.map(([n,k])=>'<span class="jvChip" onclick="jvAsk2(\''+k+'\')">'+esc(n)+'</span>').join('');
}
export async function jvBrief(){
  const e=energyModel(),f=forecast(),nm=(S.profile.name||'').split(' ')[0];
  const h=new Date().getHours();
  const greet=h<5?'Still up':h<12?'Good morning':h<18?'Good afternoon':'Good evening';
  await jvSay('<b>'+esc(greet)+(nm?', '+esc(nm):'')+'.</b> '+
    (e.hasData?'Energy is running at <b>'+e.overall+'%</b> today.':'Nothing logged yet today — I am working with very little.'),null,420);
  if(e.hasData){
    const drivers=Object.values(e.why).flat().sort((a,b)=>a.delta-b.delta);
    const worst=drivers[0];
    if(worst&&worst.delta<-3)
      await jvSay('<div class="jt">Biggest drag</div><div class="jb">'+esc(worst.label)+
        ' is costing you about '+Math.abs(worst.delta)+' points right now.</div>','card');
    if(f.reasons.length)
      await jvSay('<div class="jt">Tomorrow</div><div class="jb">Projected <b>'+f.v+'%</b> — '+
        esc(f.reasons[0].label.toLowerCase())+' is the main factor.</div>','card');
  }
  const flags=computeFlags().filter(x=>x.s==='crit'||x.s==='high');
  if(flags.length)await jvSay('<div class="jt">Attention</div><div class="jb">'+flags.length+
    ' priority interaction flag'+(flags.length>1?'s':'')+' in your stack. '+esc(flags[0].t)+'.</div>','glow');
}
