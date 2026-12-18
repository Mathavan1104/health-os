/* ==========================================================================
   RENDER — shell
   This is the app's central dispatcher: go()/render() decide which view is
   visible and fan out to every view module. Necessarily imports from all of
   them — and several of them call go()/render() back, which is a genuine
   circular import. That's safe here because every reference is inside a
   function body invoked later, never at module-evaluation time.
   ========================================================================== */
import { S, UI, esc, $, $$, active, libOf, save, toast, today, addDays, parseD, SEV, SLOTS } from '../../state/store.js';
import { LIB, CATS, TAGDEF } from '../../data/library.js';
import { dosesFor, taken, cycleInfo, adherence } from '../../engine/scheduling.js';
import { computeFlags, timingConflicts, loadBurden } from '../../engine/interactions.js';
import { semanticSearch } from '../../engine/knowledge.js';
import { ico } from '../icons.js';
import { sparkSVG, ringSVG, countUp } from '../charts.js';
import { VIEWS } from '../cmdk.js';
import { RMQ, renderRail, calBreathe, holoBody, animateNetwork } from '../fx.js';
import { modal, closeModal } from './editor-labs-journal.js';
import { renderLabs, renderLog, renderProto, renderSet, openEdit } from './editor-labs-journal.js';
import { renderCal, tl24SVG } from './timeline-calendar.js';
import { renderSys } from './bodysystems.js';
import { renderViz } from './insights.js';
import { renderMission, renderEnergy, renderRec, renderBrain, renderSysmap, renderKnow,
  renderSim, renderTwin, renderCog, renderWork, renderAch } from './mission-energy.js';
import { renderEngines, renderCausal, renderDecide, renderMC, renderHypo, renderCouncil, renderDiscover } from './engines.js';
import { renderMethodology } from './methodology.js';
import { renderKnowledgeBase, kbViewHidden } from './knowledge-base.js';
import { kbCount } from '../../data/knowledge-base.js';
import { renderBodyExplorer, bodyExplorerVisibility } from './body-explorer.js';
import { renderSimulations, stopSims } from './simulations.js';
import { tweenCount } from '../tween-numbers.js';
import { showView, syncShell, HOME } from '../shell.js';

/* Routing. The shell decides whether this view is the world (home) or a
   window over it; everything below is unchanged from the sidebar build —
   the sections and their renderers never learned the difference. */
export function go(v){
  UI.curView=v;
  const vv=VIEWS.find(x=>x[0]===v);
  $$('section[data-p]').forEach(s=>s.hidden=s.dataset.p!==v);
  showView(v, vv?vv[1]:v);
  render();
  const s=document.querySelector('section[data-p="'+v+'"]');
  if(s&&!RMQ.matches&&v!==HOME){s.classList.add('cascade');
    [...s.children].forEach((c,i)=>c.style.animationDelay=(i*.055)+'s');
    setTimeout(()=>s.classList.remove('cascade'),1200)}}
export function render(){
  const f=computeFlags();
  /* Badges tween rather than snap. These are the one set of numbers on
     screen in every view, so they are where a recomputation becomes
     visible — a flag count going 2 -> 5 should be something you notice
     without having memorised that it was 2. */
  tweenCount($('#n-stack'),active().length);
  tweenCount($('#n-lib'),LIB.length);
  tweenCount($('#n-today'),dosesFor(UI.viewDate).length);
  /* Counts CARDS, not raw rule hits, so the sidebar badge agrees with the
     "All (n)" pill on the Interactions screen. They disagreed by eleven on a
     twelve-item stack — the badge said 33 while the list showed 22 — which
     makes the reader distrust both numbers rather than either. */
  const nix=$('#n-ix');tweenCount(nix,groupFlags(f).length);
  nix.classList.toggle('alert',f.some(x=>x.s==='crit'||x.s==='high'));
  const nkb=$('#n-kb');if(nkb&&kbCount())tweenCount(nkb,kbCount());
  /* HUD resources and the village recompute from the same state the views
     do, so they can never drift out of agreement with what is on screen. */
  syncShell();
  if(UI.curView==='today')renderToday(f);
  if(UI.curView==='stack')renderStack();
  if(UI.curView==='ix')renderIx(f);
  if(UI.curView==='lib')renderLib();
  if(UI.curView==='cal')renderCal();
  if(UI.curView==='sys')renderSys();
  if(UI.curView==='viz')renderViz();
  if(UI.curView==='labs')renderLabs();
  if(UI.curView==='log')renderLog();
  if(UI.curView==='proto')renderProto();
  if(UI.curView==='set')renderSet();
  try{
    if(UI.curView==='mission')renderMission();
    if(UI.curView==='energy')renderEnergy();
    if(UI.curView==='rec')renderRec();
    if(UI.curView==='brain')renderBrain();
    if(UI.curView==='smap')renderSysmap();
    if(UI.curView==='know')renderKnow();
    if(UI.curView==='sim'){renderSim();renderTwin()}
    if(UI.curView==='cog')renderCog();
    if(UI.curView==='work')renderWork();
    if(UI.curView==='ach')renderAch();
  }catch(e){console.error(e)}
  try{
    if(UI.curView==='engines')renderEngines();
    if(UI.curView==='causal')renderCausal();
    if(UI.curView==='decide')renderDecide();
    if(UI.curView==='mc')renderMC();
    if(UI.curView==='hypo')renderHypo();
    if(UI.curView==='council')renderCouncil();
    if(UI.curView==='discover')renderDiscover();
    if(UI.curView==='methodology')renderMethodology();
    if(UI.curView==='kb')renderKnowledgeBase();
    else kbViewHidden();
    if(UI.curView==='body3d')renderBodyExplorer();
    if(UI.curView==='sims')renderSimulations(); else stopSims();
    // a hidden WebGL canvas must never keep rendering — pause on leave
    bodyExplorerVisibility(UI.curView==='body3d');
  }catch(e){console.error('engine view',e)}
  try{
    if(UI.curView==='mission'||UI.curView==='today')renderRail();
    if(UI.curView==='cal')calBreathe();
    if(UI.curView==='sys')holoBody();
    if(UI.curView==='viz')animateNetwork();
  }catch(e){}
}

/* ---------------------------- TODAY ---------------------------- */
export function renderToday(flags){
  const d=UI.viewDate, isT=d===today();
  const dd=parseD(d);
  $('#todayTitle').textContent=isT?'Today':dd.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'});
  $('#todaySub').textContent=dd.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const ds=dosesFor(d),t=taken(d),done=ds.filter(x=>t.includes(x.key)).length;
  $('#s-doses').textContent=done+'/'+ds.length;
  $('#s-doses-d').textContent=ds.length?(done===ds.length?'all logged':(ds.length-done)+' remaining'):'nothing scheduled';
  const ad=adherence(30);
  if(ad)countUp($('#s-adh'),ad.pct,'%'); else $('#s-adh').textContent='—';
  $('#s-adh-d').textContent=ad?ad.tk+' of '+ad.tot+' doses logged':'no history yet';
  const crit=flags.filter(x=>x.s==='crit').length,high=flags.filter(x=>x.s==='high').length;
  countUp($('#s-ix'),flags.length);
  $('#s-ix-card').className='stat'+(crit?' crit':high?' warn':'');
  $('#s-ix-d').textContent=crit?crit+' critical, '+high+' high':high?high+' high priority':flags.length?'review when you can':'nothing flagged';
  const cost=active().reduce((a,x)=>a+(+x.cost||0),0);
  $('#s-cost').textContent=cost?(S.profile.cur||'$')+cost.toFixed(0):'—';
  const hist=[];for(let i=13;i>=0;i--){const dt=addDays(today(),-i),dd=dosesFor(dt).filter(x=>(x.it.freq||{}).t!=='prn');
    const tk=taken(dt);hist.push({n:dd.length,p:dd.length?Math.round(dd.filter(x=>tk.includes(x.key)).length/dd.length*100):null})}
  $('#sp-doses').innerHTML=sparkSVG(hist.map(x=>x.n));
  $('#sp-adh').innerHTML=sparkSVG(hist.map(x=>x.p),'var(--ok)');

  // ring + 24h timeline
  const pct=ds.length?done/ds.length:0, streak=(function(){let n=0;
    for(let i=0;i<400;i++){const dt=addDays(today(),-i),dd=dosesFor(dt).filter(x=>(x.it.freq||{}).t!=='prn');
      if(!dd.length){if(i===0)continue; break}
      const tk=taken(dt); if(dd.every(x=>tk.includes(x.key)))n++; else break}
    return n})();
  $('#ring').innerHTML='<div style="width:132px">'+ringSVG(pct,132,'logged today')+'</div>';
  $('#ringPct').textContent=done+' of '+ds.length;
  $('#ringSub').textContent=ds.length?(done===ds.length?'Everything logged for this day.':(ds.length-done)+' dose'+(ds.length-done===1?'':'s')+' still to log.'):'Nothing scheduled for this day.';
  $('#ringLeg').innerHTML='<span><i style="background:var(--ok)"></i>full-day streak <b style="color:var(--ink);font-family:var(--mono)">'+streak+'</b></span>'+
    '<span><i style="background:var(--acc)"></i>30-day adherence <b style="color:var(--ink);font-family:var(--mono)">'+(ad?ad.pct+'%':'—')+'</b></span>'+
    '<span><i style="background:var(--violet)"></i>active compounds <b style="color:var(--ink);font-family:var(--mono)">'+active().length+'</b></span>';
  $('#tl24').innerHTML=tl24SVG(d);

  // schedule
  let h='';
  if(!ds.length)h='<div class="empty"><div class="big">'+ico('calendar')+'</div><b>Nothing scheduled for this day</b>Build your stack and doses appear here, grouped by time of day.<br><br><button class="btn pri" onclick="openEdit()">'+ico('plus')+'Add your first compound</button></div>';
  for(const sl of SLOTS){
    const rows=ds.filter(x=>x.slot===sl.k); if(!rows.length)continue;
    h+='<div class="slot"><div class="slothead"><span class="nm">'+sl.n+'</span><span class="tm">'+esc(S.slots[sl.k]||'')+'</span>'+
       '<span class="ln"></span><span class="tm">'+rows.filter(x=>t.includes(x.key)).length+' / '+rows.length+'</span></div>';
    let idx=0;
    for(const r of rows){ idx++;
      const on=t.includes(r.key),l=r.it.ref?libOf(r.it.ref):null;
      const ci=cycleInfo(r.it,d);
      h+='<div class="dose'+(on?' done':'')+'" style="animation-delay:'+(Math.min(idx,12)*.022)+'s"><div class="chk'+(on?' on':'')+'" onclick="hitDose(this,\''+d+'\',\''+r.key+'\')">'+ico('check')+'</div>'+
        '<span class="dn">'+esc(r.it.name)+'</span>'+
        (r.it.dose?'<span class="dd">'+esc(r.it.dose)+'</span>':'')+
        '<span class="dmeta">'+(r.it.food?esc(r.it.food):(l&&l.f?esc(l.f):''))+(ci?' · day '+ci.day+'/'+ci.of:'')+'</span></div>';
    }
    h+='</div>';
  }
  $('#schedule').innerHTML=h;

  // alerts
  /* Grouped by pair, exactly as the Interactions screen does it. Ungrouped,
     four mechanisms on one pair printed the same two compound names four
     times and the panel read as a rendering fault rather than as four
     separate findings. */
  const groups=groupFlags(flags).filter(g=>g.f.s==='crit'||g.f.s==='high');
  const top=groups.slice(0,4);
  $('#todayAlerts').innerHTML=top.length?top.map(g=>ixCard(g.f,true,g.extra)).join('')+
    (groups.length>top.length?'<div style="text-align:center"><button class="btn sm" onclick="go(\'ix\')">See all '+groupFlags(flags).length+' flags →</button></div>':'')
    :'<div class="empty" style="padding:18px">No high-priority flags in your current stack.<div style="font-size:11px;margin-top:6px">That is not the same as "safe" — see the Interactions tab.</div></div>';

  // cycles
  const cy=active().map(x=>({x,c:cycleInfo(x,d)})).filter(o=>o.c);
  $('#cycles').innerHTML=cy.length?cy.map(o=>
    '<div class="row" style="margin-bottom:9px"><div style="flex:1"><div style="font-size:13px;font-weight:560">'+esc(o.x.name)+'</div>'+
    '<div class="bar" style="margin-top:5px"><i style="width:'+Math.round(o.c.day/o.c.of*100)+'%;background:'+(o.c.on?'var(--acc)':'var(--ink-3)')+'"></i></div></div>'+
    '<div style="text-align:right;font-size:11px;color:var(--ink3);min-width:96px">'+(o.c.on?'ON day '+o.c.day+'/'+o.c.of:'OFF day '+o.c.day+'/'+o.c.of)+
    '<br>'+(o.c.on?'break in '+o.c.next+'d':'resume in '+o.c.next+'d')+'</div></div>').join('')
    :'<div class="empty" style="padding:16px">No cycled compounds. Set a cycle when editing any item — useful for ashwagandha, stimulants, zinc and anything with tolerance or accumulation.</div>';

  // heat
  let hm='';
  for(let i=59;i>=0;i--){const dt=addDays(today(),-i),dsx=dosesFor(dt).filter(x=>(x.it.freq||{}).t!=='prn');
    const tk=taken(dt),p=dsx.length?dsx.filter(x=>tk.includes(x.key)).length/dsx.length:-1;
    const col=p<0?'var(--s1)':p===0?'var(--s2)':'color-mix(in srgb,var(--brand) '+Math.round(20+p*80)+'%,var(--s2))';
    hm+='<i title="'+dt+' — '+(p<0?'nothing scheduled':Math.round(p*100)+'%')+'" style="background:'+col+'"></i>';}
  $('#heat').innerHTML=hm;
}
/* Several rules can fire on ONE pair of compounds and say substantially the
   same thing. Levothyroxine + calcium is the worst case in this library: the
   generic divalent-vs-chelate_sens rule, the divalent-vs-thyroid_abs rule and
   the specific calcium->levo pair all match, producing three cards that all
   mean "separate these by four hours". With a twelve-item stack that turned
   28 flags into six near-identical levothyroxine cards, and the repetition
   buries the flags that are genuinely different.
   Grouping is done at RENDER time rather than in computeFlags on purpose:
   the engine's flat output is consumed by the body-systems view, the
   monograph and the today alerts, and each counts or filters it differently.
   Changing the shape there would change all of them at once. */
export function groupFlags(flags){
  const byPair=new Map(), out=[];
  for(const f of flags){
    const key=f.ids?[...f.ids].sort().join('~'):null;
    if(!key){ out.push({f,extra:[]}); continue; }          // stack advisories stay individual
    const g=byPair.get(key);
    if(g) g.extra.push(f);
    else { const ng={f,extra:[]}; byPair.set(key,ng); out.push(ng); }
  }
  /* The most severe mechanism leads the card — otherwise whichever rule
     happened to be evaluated first would set the headline severity. */
  for(const g of out){
    if(!g.extra.length) continue;
    const all=[g.f,...g.extra].sort((a,b)=>SEV[b.s].r-SEV[a.s].r);
    g.f=all[0]; g.extra=all.slice(1);
  }
  return out;
}
export function ixCard(f,compact,extra){
  return '<div class="ix '+f.s+'"><div class="top"><span class="sev '+f.s+'">'+ico(f.s==='low'?'info':'alert')+SEV[f.s].n+'</span>'+
    '<span class="pair">'+(f.pair?esc(f.pair[0])+' + '+esc(f.pair[1]):esc(f.t))+'</span>'+
    (f.pair?'<span class="tag">'+esc(f.t)+'</span>':'')+
    (extra&&extra.length?'<span class="tag more">+'+extra.length+' more mechanism'+(extra.length>1?'s':'')+'</span>':'')+'</div>'+
    '<div class="body">'+esc(f.d)+'</div>'+
    (extra&&extra.length&&!compact
      ? '<div class="alsoix"><b>Also flagged for this pair</b>'+
        extra.map(o=>'<span class="aix"><i class="sev '+o.s+'">'+SEV[o.s].n+'</i>'+esc(o.t)+'</span>').join('')+'</div>'
      : '')+
    (compact?'':'<div class="act"><b>What to do</b>'+esc(f.x)+'</div>'+
      (f.refs&&f.refs.length?'<div class="src" style="margin-top:8px;font-size:11px;color:var(--ink3)"><b style="color:var(--ink2)">Sources</b> '+
        f.refs.map(r=>'<a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline">'+esc(r.title)+'</a>').join(' · ')+'</div>':''))+
    '</div>';
}

/* ---------------------------- STACK ---------------------------- */
export function renderStack(){
  const cats=[...new Set(S.stack.map(x=>x.cat))];
  $('#stackFilters').innerHTML='<div class="pill'+(UI.stackFilter==='all'?' on':'')+'" onclick="UI.stackFilter=\'all\';render()">All ('+active().length+')</div>'+
    cats.map(c=>'<div class="pill'+(UI.stackFilter===c?' on':'')+'" onclick="UI.stackFilter=\''+c+'\';render()">'+esc((CATS[c]||{n:c}).n)+'</div>').join('');
  $('#btnStackAll').textContent=UI.showArchived?'Hide archived':'Show archived';
  let list=S.stack.filter(x=>UI.showArchived?true:!x.archived);
  if(UI.stackFilter!=='all')list=list.filter(x=>x.cat===UI.stackFilter);
  if(!list.length){$('#stackList').innerHTML='<div class="empty"><div class="big">'+ico('stack')+'</div><b>Your stack is empty</b>Add compounds from the 372-entry library, load a protocol template, or enter your own.<br><br><div class="row" style="justify-content:center;margin-top:16px"><button class="btn pri" onclick="openEdit()">'+ico('plus')+'Add compound</button><button class="btn" onclick="go(\'proto\')">'+ico('checks')+'Browse protocols</button></div></div>';return}
  const order={};SLOTS.forEach((s,i)=>order[s.k]=i);
  list.sort((a,b)=>(order[(a.slots||['am'])[0]]-order[(b.slots||['am'])[0]])||a.name.localeCompare(b.name));
  $('#stackList').innerHTML='<table><thead><tr><th>Compound</th><th>Dose</th><th>When</th><th>Frequency</th><th>Purpose</th><th></th></tr></thead><tbody>'+
    list.map(x=>{const l=x.ref?libOf(x.ref):null;const ci=cycleInfo(x,today());
      return '<tr'+(x.archived?' style="opacity:.45"':'')+'><td><div style="font-weight:600">'+esc(x.name)+(x.archived?' <span class="tag">archived</span>':'')+'</div>'+
      '<div style="font-size:11px;color:var(--ink3)">'+esc((CATS[x.cat]||{n:x.cat}).n)+(l?' · library':' · custom')+'</div></td>'+
      '<td class="num">'+esc(x.dose||'—')+'</td>'+
      '<td>'+(x.slots||[]).map(s=>'<span class="tag">'+esc((SLOTS.find(y=>y.k===s)||{n:s}).n)+'</span>').join(' ')+
      (x.food?'<div style="font-size:11px;color:var(--ink3);margin-top:3px">'+esc(x.food)+'</div>':'')+'</td>'+
      '<td>'+freqLabel(x)+(ci?'<div style="font-size:11px;color:'+(ci.on?'var(--acc)':'var(--ink3)')+'">'+(ci.on?'ON':'OFF')+' day '+ci.day+'/'+ci.of+'</div>':'')+'</td>'+
      '<td style="color:var(--ink2);max-width:230px">'+esc(x.note||(l?l.u:'')||'—')+'</td>'+
      '<td style="white-space:nowrap;text-align:right"><button class="btn sm" onclick="openEdit(\''+x.id+'\')">Edit</button> '+
      '<button class="btn sm" onclick="archive(\''+x.id+'\')">'+(x.archived?'Restore':'Archive')+'</button></td></tr>'}).join('')+'</tbody></table>';
}
export function freqLabel(x){const f=x.freq||{t:'daily'};
  if(f.t==='daily')return 'Daily';
  if(f.t==='cycle')return (f.on||5)+' on / '+(f.off||2)+' off';
  if(f.t==='prn')return 'As needed';
  if(f.t==='days'){const n=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];return (f.days||[]).map(d=>n[d]).join(', ')||'—'}
  return '—'}
export function archive(id){const x=S.stack.find(y=>y.id===id);if(!x)return;x.archived=!x.archived;save();render();toast(x.archived?'Archived — history kept':'Restored to active stack')}

/* ---------------------------- INTERACTIONS ---------------------------- */
export function renderIx(flags){
  const groups=groupFlags(flags);
  /* Counts follow the CARDS the reader will see, not the raw rule hits.
     "All (28)" above a list of 18 cards is its own small lie. */
  const counts={crit:0,high:0,mod:0,low:0};groups.forEach(g=>counts[g.f.s]++);
  $('#ixFilters').innerHTML='<div class="pill'+(UI.ixFilter==='all'?' on':'')+'" onclick="UI.ixFilter=\'all\';render()">All ('+groups.length+')</div>'+
    Object.keys(SEV).map(k=>'<div class="pill'+(UI.ixFilter===k?' on':'')+'" onclick="UI.ixFilter=\''+k+'\';render()">'+SEV[k].n+' ('+counts[k]+')</div>').join('');
  const f2=UI.ixFilter==='all'?groups:groups.filter(g=>g.f.s===UI.ixFilter);
  $('#ixList').innerHTML=f2.length?f2.map(g=>ixCard(g.f,false,g.extra)).join('')
    :'<div class="empty">'+(active().length<2?'Add at least two compounds to screen for interactions.':'No flags at this level.<div style="font-size:11px;margin-top:6px">Remember: no flag ≠ cleared. This engine only knows the mechanisms it has been taught.</div>')+'</div>';
  const tc=timingConflicts();
  $('#ixTiming').innerHTML=tc.length?tc.map(c=>
    '<div class="ix '+(c.same?'mod':'low')+'"><div class="top"><span class="sev '+(c.same?'mod':'low')+'">'+(c.same?'Fix timing':'OK')+'</span>'+
    '<span class="pair">'+esc(c.a)+' → '+esc(c.b)+'</span></div><div class="body">'+esc(c.msg)+'</div></div>').join('')
    :'<div class="empty" style="padding:18px">No mineral or fibre absorption conflicts detected in your current schedule.</div>';
  const lb=loadBurden();
  $('#ixLoad').innerHTML=lb.length?'<table><thead><tr><th>Mechanism</th><th>Compounds contributing</th><th style="text-align:right">Count</th></tr></thead><tbody>'+
    lb.map(l=>'<tr><td style="font-weight:560">'+esc(l.n)+'</td><td style="color:var(--ink2)">'+esc(l.items.join(', '))+'</td>'+
    '<td style="text-align:right"><span class="tag'+(l.items.length>=4?'':' acc')+'">'+l.items.length+'</span></td></tr>').join('')+'</tbody></table>'+
    '<div class="hint" style="margin-top:10px">Individually mild effects add up. Four compounds each lowering blood pressure a little is not a small effect.</div>'
    :'<div class="empty" style="padding:18px">No mechanism has two or more contributors yet.</div>';
}

/* ---------------------------- LIBRARY ---------------------------- */
export function renderLib(){
  const cats=Object.keys(CATS);
  $('#libFilters').innerHTML='<div class="pill'+(UI.libFilter==='all'?' on':'')+'" onclick="UI.libFilter=\'all\';render()">All ('+LIB.length+')</div>'+
    cats.map(c=>{const n=LIB.filter(x=>x.c===c).length;return n?'<div class="pill'+(UI.libFilter===c?' on':'')+'" onclick="UI.libFilter=\''+c+'\';render()">'+esc(CATS[c].n)+' ('+n+')</div>':''}).join('');
  const q=UI.libQ.toLowerCase();
  let list=LIB.filter(x=>UI.libFilter==='all'||x.c===UI.libFilter);
  if(q)list=list.filter(x=>(x.n+' '+x.a+' '+x.u+' '+x.m+' '+x.tg.join(' ')).toLowerCase().includes(q));
  $('#libSub').textContent=list.length+' of '+LIB.length+' entries · mechanism, typical ranges, evidence strength, cautions';
  $('#libList').innerHTML=list.length?list.map(x=>{
    const inStack=active().some(y=>y.ref===x.i);
    return '<div class="libitem" onclick="openMono(\''+x.i+'\')"><div class="t"><span class="n">'+esc(x.n)+'</span>'+
      (x.a?'<span class="aka">'+esc(x.a)+'</span>':'')+
      '<span class="tag'+(x.c==='rx'?' rx':x.c==='peptide'?' res':'')+'">'+esc(CATS[x.c].n)+'</span>'+
      (inStack?'<span class="tag acc">in your stack</span>':'')+
      '<span class="sp"></span><span class="ev" title="evidence tier '+x.e+'/5">'+[1,2,3,4,5].map(i=>'<i class="'+(i<=x.e?'on':'')+'"></i>').join('')+'</span></div>'+
      '<div class="m">'+esc(x.u)+'</div>'+
      '<div class="f"><span>Typical: <b>'+esc(x.d)+'</b></span><span>Timing: <b>'+esc(x.t)+'</b></span><span>Food: <b>'+esc(x.f)+'</b></span></div></div>'}).join('')
    :'<div class="empty">Nothing matches that search.</div>';
  const sq=(UI.libQ||'').trim();
  const host=$('#libList'); if(!host||sq.length<3)return;
  const r=semanticSearch(sq);
  if(!r||!r.concept)return;
  const box='<div class="semres"><div class="row" style="gap:9px;margin-bottom:10px">'+
    ico('sparkles','style="width:15px;height:15px;stroke:var(--brand)"')+
    '<b>'+esc(r.concept.n)+'</b><span class="tag acc">semantic match</span>'+
    '<span class="sp"></span><span class="hint" style="margin:0">'+r.compounds.length+' related compounds</span></div>'+
    (r.nodes.length?'<div class="lbl2">Pathways</div><div class="row" style="gap:6px;margin-bottom:10px">'+
      r.nodes.map(n=>'<span class="pill" onclick="UI.kgSel=\''+n.k+'\';go(\'know\')">'+esc(n.n)+'</span>').join('')+'</div>':'')+
    (r.labs.length?'<div class="lbl2">Your biomarkers</div><div class="row" style="gap:6px;margin-bottom:10px">'+
      r.labs.map(l=>'<span class="tag acc">'+esc(l.k)+' '+l.f.v+'</span>').join('')+'</div>':'')+
    (r.metrics.length?'<div class="lbl2">Your metrics</div><div class="row" style="gap:6px;margin-bottom:10px">'+
      r.metrics.map(m=>'<span class="tag">'+esc(m.n)+' '+Math.round(m.v.v*10)/10+'</span>').join('')+'</div>':'')+
    (r.journal.length?'<div class="lbl2">Your journal</div>'+r.journal.map(j=>
      '<div class="hint" style="margin:0 0 5px"><b class="num">'+esc(j.d)+'</b> — '+esc(j.note.slice(0,120))+'</div>').join(''):'')+
    (r.related&&r.related.length?'<div class="lbl2" style="margin-top:10px">Related concepts</div><div class="row" style="gap:6px">'+
      r.related.map(x=>'<span class="pill" onclick="UI.libQ=\''+x.k+'\';$(\'#libSearch\').value=\''+x.k+'\';renderLib()">'+esc(x.n)+'</span>').join('')+'</div>':'')+
    '<div class="hint" style="margin-top:10px">These are related by concept, not by the word appearing in the text.</div></div>';
  host.insertAdjacentHTML('afterbegin',box);
  const ids=new Set(r.compounds.map(x=>x.i));
  const items=[...host.querySelectorAll('.libitem')];
  items.forEach(el=>{const nm=el.querySelector('.n');
    const hit=LIB.find(x=>nm&&x.n===nm.textContent);
    if(hit&&ids.has(hit.i))el.style.borderColor='color-mix(in srgb,var(--brand) 26%,transparent)'});
}
export function previewIx(id){
  const x=libOf(id);
  const fake={id:'__preview',name:x.n,cat:x.c,ref:x.i,tags:[],slots:['am'],freq:{t:'daily'}};
  const flags=computeFlags([...active(),fake]).filter(f=>!f.ids||f.ids.includes('__preview'));
  modal('<div class="row" style="align-items:flex-start"><div style="flex:1"><h3>Adding '+esc(x.n)+'</h3>'+
    '<div class="msub">Screened against your '+active().length+' active compounds</div></div>'+
    '<button class="mclose" aria-label="Close" onclick="closeModal()">'+ico('x')+'</button></div>'+
    (flags.length?flags.map(f=>ixCard(f)).join(''):'<div class="empty">No mechanism conflicts found with your current stack.<div style="font-size:11px;margin-top:6px">This is not clearance — it only means none of the encoded rules matched.</div></div>')+
    '<div class="row" style="margin-top:14px"><button class="btn pri" onclick="closeModal();openEdit(null,\''+x.i+'\')">Add anyway</button>'+
    '<button class="btn" onclick="openMono(\''+x.i+'\')">Back</button></div>');
}
