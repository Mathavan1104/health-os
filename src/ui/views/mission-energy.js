/* ==========================================================================
   VIEW: MISSION CONTROL, ENERGY, RECOMMENDATIONS, BRAIN NETWORK, SYSTEMS MAP,
   KNOWLEDGE GRAPH, SIMULATOR, COGNITIVE BATTERY, WORK, ACHIEVEMENTS
   ========================================================================== */
import { S, UI, esc, $, active, today, addDays, save, toast, libOf } from '../../state/store.js';
import { LIB, CATS, TAGDEF } from '../../data/library.js';
import { EVBASIS, TIMELINE, SEV } from '../../state/store.js';
import {
  METRICS, MGRP, met, setMet, lastMet, avgMet, normMet, EXEC, execScore, execTrend,
  sleepDebt, trainLoad, energyModel, energyTrend, PILLARS, bioAge, snapshotBioAge, forecast,
  TWIN, twinBase, twinProject, NTS, NT_FROM_TAG, NT_OVERRIDE, ntProfile, SYSMAP,
  KNODES, KEDGES, KCOMPOUND, kgFor, PK, pkOf, pkCurve, EFFECTS, simulate, COGTESTS,
  cogNorm, cogSave, cogLatest, cogTrend, limiters, STREAKDEFS, streak, ACHIEVEMENTS,
  achState, pearson, workCorrs, RESEARCH, pubmed, missionDefault, msProgress, missionPct
} from '../../engine/goal-layer.js';
import { computeFlags } from '../../engine/interactions.js';
import { ico } from '../icons.js';
import { ringSVG, sparkSVG, lineSVG, barsSVG, hbarsSVG, donutSVG, svg } from '../charts.js';
import { energyCore, rollNumber, celebrate, renderRail, sfx } from '../fx.js';
import { discoveries } from '../../engine/knowledge.js';
import { go, render } from './today.js';
import { modal, closeModal } from './editor-labs-journal.js';
import { hrOf } from './timeline-calendar.js';

export function renderMission(){
  const e0=energyModel(),b0=bioAge(),f0=forecast(),ex0=execScore(),cg=cogLatest();
  const prev=(function(){for(let i=1;i<=7;i++){const d=addDays(today(),-i);
    if(S.log[d]||(S.metrics&&S.metrics[d]))return energyModel(d).overall}return null})();
  const delta=(prev!=null&&e0.hasData)?e0.overall-prev:null;
  const h=new Date().getHours(),nm=(S.profile.name||'').split(' ')[0];
  $('#ccGreet').textContent=(h<5?'Still up':h<12?'Good morning':h<18?'Good afternoon':'Good evening')+(nm?', '+nm:'');
  const st0=streak(STREAKDEFS[0]),stD=streak(STREAKDEFS[1]);
  const days=Math.max(st0.cur,stD.cur);
  $('#ccIdentity').innerHTML=days>=100?'You are a <b>high-performance human</b>. '+days+' days of proof.'
    :days>=30?'You are becoming a <b>higher-performance human</b>.'
    :days>=7?'You are building the <b>identity</b>, one day at a time.'
    :'You are becoming a <b>higher-performance human</b>.';
  energyCore($('#ccCore'),Math.min(300,($('#ccCore').clientWidth||280)),e0.hasData?e0.overall:0,
    {label:'energy',delta:delta});
  $('#ccConf').textContent=e0.hasData?e0.confidence+'% confidence · tomorrow '+f0.v+'%':'log today to bring this alive';
  const setStat=(id,v,s)=>{const el=$(id);if(!el)return;
    if(typeof v==='number')rollNumber(el,v);else el.textContent=v;
    if(s!=null&&$(id+'S'))$(id+'S').textContent=s};
  setStat('#ccExec',ex0?ex0.score:'—',ex0?ex0.n+' of 6 rated':'rate it in the journal');
  setStat('#ccRec',e0.hasData?e0.recovery:'—',e0.debt?e0.debt.h+'h sleep debt':'sleep, HRV, load');
  setStat('#ccCog',cg?cg.score:'—',cg?'last '+cg.date:'no baseline yet');
  setStat('#ccBio',b0?b0.bio:'—',b0?(b0.delta<=0?Math.abs(b0.delta)+' yrs younger':b0.delta+' yrs older'):'add date of birth');
  const dwAvg=avgMet('deepWork',7);
  const dwEl=$('#ccDW'); if(dwEl)dwEl.textContent=dwAvg?(Math.round(dwAvg.v*10)/10):'—';
  $('#ccStreak').textContent=days;
  $('#ccStreakS').textContent=days===1?'day':'days'+(st0.best>days?' · best '+st0.best:'');
  const L0=limiters()[0];
  const dwToday=met(today()).deepWork||0;
  $('#ccTask').innerHTML=
    '<div style="font-size:14px;font-weight:560;letter-spacing:-.02em;line-height:1.4">'+
    (dwToday<3?'Complete 3 deep work sessions':esc(L0?L0.t:'Keep the streak alive'))+'</div>'+
    '<div class="track" style="margin-top:10px"><i style="width:'+Math.min(100,dwToday/3*100)+'%"></i></div>'+
    '<div class="modS">'+(dwToday?Math.round(dwToday*10)/10+' h logged today':'nothing logged yet')+'</div>';
  const aPre=achState();
  const nxt=aPre.locked[0];
  $('#ccNextAch').innerHTML=nxt?'<div style="font-size:14px;font-weight:560;letter-spacing:-.02em">'+esc(nxt.n)+'</div>'+
    '<div class="modS">'+esc(nxt.d)+'</div>'
    :'<div style="font-size:14px;font-weight:560">All unlocked</div><div class="modS">every one of them</div>';

  const M=S.mission=S.mission||missionDefault();
  const e=energyModel(),b=bioAge(),f=forecast(),ex=execScore(),mp=missionPct();
  snapshotBioAge();
  $('#msStatement').textContent=M.statement||'Set your mission in Settings';
  const pill=PILLARS.map(p=>({...p,v:p.calc()}));
  $('#msPillars').innerHTML=pill.map(p=>{
    const v=p.v;
    return '<div class="pillar'+(v==null?' nodata':'')+'">'+
      '<div class="ph">'+ico(p.ic)+'<span>'+esc(p.n)+'</span><span class="sp"></span>'+
      '<b class="num">'+(v==null?'—':v)+(v==null?'':'<i>%</i>')+'</b></div>'+
      '<div class="pbar"><i style="width:'+(v||0)+'%"></i></div>'+
      '<div class="pd">'+esc(p.d)+'</div></div>'}).join('');
  $('#msMission').innerHTML=
    '<div class="ringwrap" style="gap:22px">'+
    '<div style="width:118px">'+ringSVG((mp||0)/100,118,'mission')+'</div>'+
    '<div style="flex:1;min-width:180px"><div class="big num" style="font-size:26px">'+(mp==null?'—':mp+'%')+'</div>'+
    '<div class="sm">'+(mp==null?'Set targets and log the metrics behind them to see progress.':'toward the milestones you set')+'</div></div></div>';
  $('#msMilestones').innerHTML=M.milestones.length?M.milestones.map(ms=>{
    const p=msProgress(ms);
    return '<div class="ms'+(p.done?' done':'')+'"><div class="row" style="gap:8px">'+
      (p.done?ico('check'):ico('target'))+'<b>'+esc(ms.n)+'</b><span class="sp"></span>'+
      '<span class="num" style="color:'+(p.done?'var(--ok)':'var(--ink-2)')+'">'+(p.cur==null?'no data':p.cur+(p.done?' ✓':''))+'</span></div>'+
      '<div class="bar" style="margin-top:7px"><i style="width:'+(p.pct||0)+'%;background:'+(p.done?'var(--ok)':'var(--grad)')+'"></i></div></div>'
    }).join(''):'<div class="empty">No milestones set.</div>';
  const nt=[
   {k:'Energy today',v:e.hasData?e.overall+'%':'—',d:e.hasData?e.confidence+'% confidence':'log sleep and mood',cls:e.hasData&&e.overall>=75?'good':e.hasData&&e.overall<50?'crit':''},
   {k:'Executive function',v:ex?ex.score:'—',d:ex?ex.n+' of 6 rated':'rate it in the journal',cls:ex&&ex.score>=85?'good':''},
   {k:'Biological age',v:b?b.bio:'—',d:b?(b.delta<=0?Math.abs(b.delta)+' years younger':b.delta+' years older')+' than '+b.chron:'add date of birth in Settings',cls:b&&b.delta<0?'good':b&&b.delta>2?'warn':''},
   {k:'Deep work · 14d avg',v:(avgMet('deepWork',14)?Math.round(avgMet('deepWork',14).v*10)/10+' h':'—'),d:'per day',cls:''},
   {k:'Sleep debt',v:e.debt?e.debt.h+' h':'—',d:'last 7 days',cls:e.debt&&e.debt.h>5?'crit':e.debt&&e.debt.h>2?'warn':'good'},
   {k:'Tomorrow',v:f.v+'%',d:f.confidence+'% confidence',cls:f.v>=e.overall?'good':'warn'}
  ];
  $('#msNorth').innerHTML=nt.map(x=>'<div class="stat '+x.cls+'" style="animation:none"><div class="k">'+esc(x.k)+'</div>'+
    '<div class="v">'+esc(String(x.v))+'</div><div class="d">'+esc(x.d)+'</div></div>').join('');
  const lim=limiters().slice(0,3);
  $('#msNext').innerHTML=lim.map((l,i)=>'<div class="rec"><div class="row" style="gap:9px;align-items:flex-start">'+
    '<span class="rank">'+(i+1)+'</span><div style="flex:1"><b>'+esc(l.t)+'</b>'+
    '<div class="why">'+esc(l.why)+'</div>'+
    '<div class="how">'+ico('arrow')+'<span>'+esc(l.how)+'</span></div></div>'+
    '<span class="tag acc">'+l.roi+'</span></div></div>').join('')+
    '<div class="row" style="margin-top:12px"><button class="btn sm" onclick="go(\'rec\')">'+ico('sparkles')+'Full analysis</button></div>';
  const st=STREAKDEFS.map(d=>({d,s:streak(d)})).filter(x=>x.s.cur>0||x.s.best>0);
  $('#msStreaks').innerHTML=st.length?st.map(x=>'<div class="strk"><span class="ic">'+ico(x.d.ic)+'</span>'+
    '<span class="n">'+esc(x.d.n)+'</span><span class="sp"></span>'+
    '<b class="num">'+x.s.cur+'</b><span class="u">days</span>'+
    (x.s.best>x.s.cur?'<span class="best">best '+x.s.best+'</span>':'')+'</div>').join('')
    :'<div class="empty" style="padding:18px">Streaks start the first day you log something.</div>';
  const a=achState();
  $('#msAch').innerHTML='<div class="row" style="margin-bottom:10px"><b class="num" style="font-size:20px">'+a.unlocked.length+'</b>'+
    '<span style="color:var(--ink-3);font-size:12.5px">of '+ACHIEVEMENTS.length+' unlocked</span>'+
    '<span class="sp"></span><button class="btn sm" onclick="go(\'ach\')">View all</button></div>'+
    '<div class="row">'+a.unlocked.slice(-6).map(x=>'<span class="badge" title="'+esc(x.n)+' — '+esc(x.d)+'">'+ico(x.ic)+'</span>').join('')+
    (a.unlocked.length?'':'<span class="hint" style="margin:0">Nothing unlocked yet.</span>')+'</div>';

  renderRail();
  if(aPre.justNow.length){const x=aPre.justNow[aPre.justNow.length-1];
    setTimeout(()=>celebrate('Achievement unlocked',x.n,x.d),700)}

  const D=discoveries();
  const dHost=$('#ccDiscover');
  if(dHost)dHost.innerHTML=D.length?
    '<div class="modV" style="font-size:24px">'+D.length+'</div><div class="modS">'+
    esc(D[0].t.slice(0,58))+(D[0].t.length>58?'…':'')+'</div>'
    :'<div class="modV" style="font-size:24px">0</div><div class="modS">nothing new today</div>';
}

/* ==========================================================================
   VIEW: ENERGY
   ========================================================================== */
export function renderEnergy(){
  const e=energyModel(),f=forecast(),ex=execScore();
  const bars=[['overall','Energy',e.overall],['mental','Mental energy',e.mental],['physical','Physical energy',e.physical],
    ['motivation','Motivation',e.motivation],['exec','Executive function',e.exec],['recovery','Recovery',e.recovery]];
  $('#enBars').innerHTML=bars.map(([k,n,v],i)=>{
    const col=v>=80?'var(--ok)':v>=60?'var(--brand)':v>=40?'var(--warn)':'var(--high)';
    return '<div class="ebar'+(k==='overall'?' hero':'')+'"><div class="row" style="margin-bottom:6px">'+
      '<span class="en">'+esc(n)+'</span><span class="sp"></span><b class="num ev" style="color:'+col+'">'+v+'</b></div>'+
      '<div class="track"><i style="width:'+v+'%;background:'+col+';animation-delay:'+(i*.06)+'s"></i></div></div>'}).join('')+
    '<div class="hint" style="margin-top:14px">Confidence '+e.confidence+'% — based on how much of today you have actually logged. '+
    (e.confidence<50?'Log sleep, mood and your executive sub-scores to make this meaningful.':'')+'</div>';
  const why=Object.keys(e.why);
  $('#enWhy').innerHTML=why.length?why.map(k=>{
    const rows=e.why[k].filter(r=>Math.abs(r.delta)>=1).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
    if(!rows.length)return '';
    return '<div style="margin-bottom:16px"><div class="lbl2">'+esc(k)+'</div>'+
      rows.map(r=>'<div class="drv"><span>'+esc(r.label)+'</span><span class="sp"></span>'+
      '<b class="num" style="color:'+(r.delta>0?'var(--ok)':'var(--high)')+'">'+(r.delta>0?'+':'')+r.delta+'</b></div>').join('')+'</div>'
    }).join(''):'<div class="empty">Log today to see what is driving the number.</div>';
  $('#enFc').innerHTML='<div class="ringwrap"><div style="width:120px">'+ringSVG(f.v/100,120,'tomorrow')+'</div>'+
    '<div style="flex:1;min-width:190px"><div class="sm" style="margin:0 0 10px">Projected from today\'s inputs · '+f.confidence+'% confidence</div>'+
    (f.reasons.length?f.reasons.map(r=>'<div class="drv"><span>'+esc(r.label)+'</span><span class="sp"></span>'+
      '<b class="num" style="color:'+(r.good?'var(--ok)':'var(--high)')+'">'+(r.delta>0?'+':'')+r.delta+'</b></div>').join('')
      :'<div class="hint" style="margin:0">Not enough logged today to adjust the baseline.</div>')+'</div></div>';
  $('#enTrend').innerHTML=lineSVG(energyTrend(30),440,190,{lo:0,hi:100})+
    '<div class="hint">Composite energy over 30 days. Gaps are days with nothing logged.</div>';
  $('#enExec').innerHTML=ex?
    '<div class="row" style="margin-bottom:14px"><b class="num" style="font-size:32px;letter-spacing:-.05em">'+ex.score+'</b>'+
    '<span style="color:var(--ink-3);font-size:13px">/ 100 today</span></div>'+
    ex.parts.map(p=>'<div class="drv"><span>'+esc(p.n)+'</span><span class="sp"></span>'+
      (p.v?'<span class="dots">'+[1,2,3,4,5].map(i=>'<i class="'+(i<=p.v?'on':'')+'"></i>').join('')+'</span>':'<span class="hint" style="margin:0">not rated</span>')+
      '</div>').join('')+
    '<div style="margin-top:16px">'+lineSVG(execTrend(30),440,150,{lo:0,hi:100})+'</div>'
    :'<div class="empty"><div class="big">'+ico('today')+'</div><b>No executive function rating today</b>Rate the six sub-scores in the journal — this is the metric you said matters most.<br><br><button class="btn pri" onclick="go(\'log\')">'+ico('pen')+'Rate now</button></div>';
  const b=bioAge();
  $('#enBio').innerHTML=b?
    '<div class="grid g3" style="gap:12px;margin-bottom:16px">'+
    '<div class="stat" style="animation:none"><div class="k">Chronological</div><div class="v">'+b.chron+'</div></div>'+
    '<div class="stat '+(b.delta<0?'good':b.delta>2?'crit':'')+'" style="animation:none"><div class="k">Biological</div><div class="v">'+b.bio+'</div></div>'+
    '<div class="stat '+(b.delta<0?'good':'')+'" style="animation:none"><div class="k">Difference</div><div class="v">'+(b.delta>0?'+':'')+b.delta+'</div><div class="d">years</div></div>'+
    '</div>'+
    '<div class="lbl2">What is moving it</div>'+
    b.parts.map(p=>'<div class="drv"><span>'+esc(p.label)+' <span class="hint" style="margin:0;display:inline">'+esc(p.detail)+'</span></span><span class="sp"></span>'+
      '<b class="num" style="color:'+(p.years<0?'var(--ok)':'var(--high)')+'">'+(p.years>0?'+':'')+p.years+' y</b></div>').join('')+
    '<div class="disc" style="margin-top:16px"><b>This is a heuristic, not a clock.</b> It is a weighted combination of resting heart rate, HRV, VO₂max, body fat, sleep and a few biomarkers — not an epigenetic or validated biological age test. Use it to watch direction over months, not to believe the absolute number. It is built from '+b.inputs+' input'+(b.inputs===1?'':'s')+'.</div>'
    :'<div class="empty"><div class="big">'+ico('sparkles')+'</div><b>Biological age needs a date of birth</b>Add it in Settings, then log resting heart rate, HRV, VO₂max, body fat and sleep.<br><br><button class="btn pri" onclick="go(\'set\')">'+ico('settings')+'Open settings</button></div>';
}

/* ==========================================================================
   VIEW: RECOMMENDATIONS
   ========================================================================== */
export function renderRec(){
  const L=limiters();
  $('#recGoal').innerHTML='<div class="row"><span class="lbl2" style="margin:0">Current goal</span>'+
    '<span class="sp"></span><span class="tag acc">'+esc((S.mission&&S.mission.statement)||'Increase energy')+'</span></div>';
  $('#recList').innerHTML=L.map((l,i)=>'<div class="rec big"><div class="row" style="gap:11px;align-items:flex-start">'+
    '<span class="rank">'+(i+1)+'</span><div style="flex:1">'+
    '<div class="row" style="gap:8px"><b style="font-size:14.5px;letter-spacing:-.02em">'+esc(l.t)+'</b>'+
    '<span class="tag">'+esc(l.area)+'</span><span class="sp"></span>'+
    '<span class="tag acc">ROI '+l.roi+'</span></div>'+
    '<div class="why">'+esc(l.why)+'</div>'+
    '<div class="how">'+ico('arrow')+'<span>'+esc(l.how)+'</span></div></div></div></div>').join('');
  const done=L.filter(x=>x.roi>=85).length;
  $('#recSummary').textContent=done?done+' high-return item'+(done>1?'s':'')+' identified. Work top-down — the first two usually make the rest easier.'
    :'Nothing urgent stands out. Keep logging so the analysis has more to work with.';
}

/* ==========================================================================
   VIEW: BRAIN NETWORK
   ========================================================================== */
export function renderBrain(){
  const p=ntProfile();
  $('#ntBars').innerHTML=NTS.map(t=>{
    const o=p[t.k],up=o.dir>=0;
    return '<div class="ntrow'+(UI.ntSel===t.k?' on':'')+'" onclick="UI.ntSel=(UI.ntSel===\''+t.k+'\'?null:\''+t.k+'\');renderBrain()">'+
      '<div class="row" style="margin-bottom:6px"><span class="nn" style="color:'+t.c+'">'+esc(t.n)+'</span>'+
      '<span class="sp"></span><span class="tag">'+(o.items.length?(up?'▲ ':'▼ ')+o.items.length+' compound'+(o.items.length===1?'':'s'):'no input')+'</span></div>'+
      '<div class="track"><i style="width:'+o.pct+'%;background:'+t.c+';opacity:'+(up?1:.55)+'"></i></div></div>'}).join('');
  const t=UI.ntSel?NTS.find(x=>x.k===UI.ntSel):null;
  $('#ntDetail').innerHTML=t?
    '<div class="panel" style="margin:0;border-color:'+t.c+'44"><h3 style="text-transform:none;font-size:16px;color:var(--ink)">'+
    '<span style="width:10px;height:10px;border-radius:3px;background:'+t.c+';display:inline-block"></span> '+esc(t.n)+'</h3>'+
    '<p style="font-size:13px;color:var(--ink-2);line-height:1.65;margin:0 0 16px">'+esc(t.d)+'</p>'+
    (p[t.k].items.length?'<table><thead><tr><th>Compound</th><th style="text-align:right">Direction</th></tr></thead><tbody>'+
      p[t.k].items.map(i=>'<tr><td style="font-weight:520">'+esc(i.n)+'</td>'+
      '<td style="text-align:right"><span class="tag" style="color:'+(i.d>0?'var(--ok)':'var(--high)')+'">'+
      (i.d>0?'increases':'decreases')+' '+(Math.abs(i.d)>=2.5?'strongly':Math.abs(i.d)>=1.5?'moderately':'mildly')+'</span></td></tr>').join('')+'</tbody></table>'
      :'<div class="empty" style="padding:18px">Nothing in your stack acts on this system.</div>')+
    '<div class="hint" style="margin-top:14px">Direction and strength come from recorded mechanisms, not from measured neurotransmitter levels — which cannot be measured non-invasively in a living human brain. Treat this as a map of intent, not of state.</div></div>'
    :'<div class="empty" style="padding:26px"><div class="big">'+ico('body')+'</div><b>Select a system</b>Click any neurotransmitter to see every compound in your stack acting on it and in which direction.</div>';
  const nz=NTS.filter(x=>p[x.k].items.length).length;
  $('#ntSummary').textContent=nz?'Your stack touches '+nz+' of '+NTS.length+' systems.':'Add compounds to see which systems they act on.';
}

/* ==========================================================================
   VIEW: SYSTEMS MAP (dependency tech tree)
   ========================================================================== */
export function renderSysmap(){
  const tiers={}; SYSMAP.forEach(n=>{(tiers[n.tier]=tiers[n.tier]||[]).push(n)});
  const keys=Object.keys(tiers).sort((a,b)=>a-b);
  const val={}; SYSMAP.forEach(n=>{try{val[n.k]=n.metric()}catch(e){val[n.k]=null}});
  $('#smTree').innerHTML=keys.map(tier=>
    '<div class="tier"><div class="tlbl">Tier '+tier+'</div><div class="tnodes">'+
    tiers[tier].map(n=>{const v=val[n.k];
      const col=v==null?'var(--ink-3)':v>=75?'var(--ok)':v>=50?'var(--brand)':v>=30?'var(--warn)':'var(--high)';
      return '<div class="snode'+(UI.sysmapSel===n.k?' on':'')+(v==null?' nodata':'')+'" onclick="UI.sysmapSel=(UI.sysmapSel===\''+n.k+'\'?null:\''+n.k+'\');renderSysmap()">'+
        '<span class="si" style="color:'+col+'">'+ico(n.ic)+'</span>'+
        '<span class="sn">'+esc(n.n)+'</span>'+
        '<span class="sv num" style="color:'+col+'">'+(v==null?'—':v)+'</span>'+
        '<div class="track" style="margin-top:6px"><i style="width:'+(v||0)+'%;background:'+col+'"></i></div>'+
        (n.dep.length?'<div class="dep">needs '+n.dep.map(d=>esc((SYSMAP.find(x=>x.k===d)||{}).n||d)).join(' · ')+'</div>':'<div class="dep">foundation</div>')+
        '</div>'}).join('')+'</div>'+
    (tier<keys.length-1?'<div class="tarrow">'+ico('down')+'</div>':'')+'</div>').join('');
  const s=UI.sysmapSel?SYSMAP.find(x=>x.k===UI.sysmapSel):null;
  $('#smDetail').innerHTML=s?
    '<div class="panel" style="margin:0"><h3 style="text-transform:none;font-size:16px;color:var(--ink)">'+ico(s.ic)+' '+esc(s.n)+'</h3>'+
    '<p style="font-size:13px;color:var(--ink-2);line-height:1.65;margin:0 0 14px">'+esc(s.d)+'</p>'+
    '<div class="lbl2">Highest-leverage action</div><div class="how" style="margin-top:6px">'+ico('arrow')+'<span>'+esc(s.lever)+'</span></div>'+
    (s.dep.length?'<div class="lbl2" style="margin-top:16px">Capped by</div><div class="row" style="margin-top:6px">'+
      s.dep.map(d=>{const n=SYSMAP.find(x=>x.k===d);const v=val[d];
        return '<span class="tag'+(v!=null&&v<50?'':' acc')+'">'+esc(n?n.n:d)+(v!=null?' · '+v:'')+'</span>'}).join('')+'</div>':'')+
    '</div>'
    :'<div class="empty" style="padding:26px"><div class="big">'+ico('grid')+'</div><b>Everything is connected</b>Each tier is capped by the one beneath it. Working on tier 4 while tier 0 is broken is how people spend years optimising the wrong thing.</div>';
  const weakest=SYSMAP.filter(n=>val[n.k]!=null).sort((a,b)=>val[a.k]-val[b.k])[0];
  $('#smWeak').innerHTML=weakest?
    '<div class="row"><span class="lbl2" style="margin:0">Weakest link</span><span class="sp"></span>'+
    '<span class="tag" style="color:var(--high);border-color:var(--high)">'+esc(weakest.n)+' · '+val[weakest.k]+'</span></div>'+
    '<div class="how" style="margin-top:10px">'+ico('arrow')+'<span>'+esc(weakest.lever)+'</span></div>'
    :'<div class="hint" style="margin:0">Log metrics and the weakest link surfaces here automatically.</div>';
}

/* ==========================================================================
   VIEW: KNOWLEDGE GRAPH
   ========================================================================== */
export function renderKnow(){
  const groups={};
  Object.keys(KNODES).forEach(k=>{const t=KNODES[k].t;(groups[t]=groups[t]||[]).push(k)});
  $('#kgNodes').innerHTML=Object.keys(groups).map(t=>
    '<div class="lbl2" style="margin-top:12px">'+esc(t)+'</div><div class="row" style="gap:6px">'+
    groups[t].map(k=>{const inStack=kgFor(k).inStack.length;
      return '<span class="pill'+(UI.kgSel===k?' on':'')+'" onclick="UI.kgSel=\''+k+'\';renderKnow()">'+esc(KNODES[k].n)+
        (inStack?'<b style="margin-left:6px;font-family:var(--mono)">'+inStack+'</b>':'')+'</span>'}).join('')+'</div>').join('');
  const g=kgFor(UI.kgSel);
  $('#kgDetail').innerHTML=
    '<h3 style="text-transform:none;font-size:18px;color:var(--ink);margin-bottom:6px">'+esc(g.node.n)+
    ' <span class="tag">'+esc(g.node.t)+'</span></h3>'+
    '<p style="font-size:13.5px;color:var(--ink-2);line-height:1.68;margin:0 0 18px;max-width:70ch">'+esc(g.node.d)+'</p>'+
    (g.inE.length?'<div class="lbl2">Upstream</div><div class="kglist">'+g.inE.map(e=>
      '<div class="kgedge" onclick="UI.kgSel=\''+e.from+'\';renderKnow()">'+esc(KNODES[e.from].n)+
      '<span class="rel">'+esc(e.rel)+'</span>'+ico('arrow')+'<b>'+esc(g.node.n)+'</b></div>').join('')+'</div>':'')+
    (g.outE.length?'<div class="lbl2" style="margin-top:16px">Downstream</div><div class="kglist">'+g.outE.map(e=>
      '<div class="kgedge" onclick="UI.kgSel=\''+e.to+'\';renderKnow()"><b>'+esc(g.node.n)+'</b>'+
      '<span class="rel">'+esc(e.rel)+'</span>'+ico('arrow')+esc(KNODES[e.to].n)+'</div>').join('')+'</div>':'')+
    (g.comps.length?'<div class="lbl2" style="margin-top:16px">Compounds acting here</div><div class="row" style="gap:6px;margin-top:6px">'+
      g.comps.map(c=>{const l=libOf(c);if(!l)return '';const inS=active().some(x=>x.ref===c);
        return '<span class="pill'+(inS?' on':'')+'" onclick="openMono(\''+c+'\')">'+esc(l.n)+'</span>'}).join('')+'</div>':'')+
    '<div class="row" style="margin-top:18px"><button class="btn sm" onclick="openLink(pubmed(\''+esc(g.node.n).replace(/'/g,'')+'\'))">'+ico('search')+'Search literature</button></div>';
  $('#kgResearch').innerHTML=RESEARCH.map(r=>
    '<div class="rfeed"><div style="flex:1"><b>'+esc(r.t)+'</b><div class="hint" style="margin:2px 0 0">'+esc(r.q)+'</div></div>'+
    '<button class="btn sm" onclick="openLink(pubmed(\''+esc(r.q).replace(/'/g,'')+'\'))">'+ico('search')+'PubMed</button></div>').join('')+
    '<div class="hint" style="margin-top:12px">This file works offline, so there is no live paper feed — these are one-click searches into PubMed instead of a fabricated one. Anything claiming to be a daily research feed inside an offline file would be making it up.</div>';
}
export function openLink(u){try{window.open(u,'_blank','noopener')}catch(e){toast('Could not open link')}}

/* ==========================================================================
   VIEW: SIMULATOR — PK timeline, projected effects, digital twin
   ========================================================================== */
export function renderSim(){
  const stack=active();
  const opts=LIB.filter(x=>EFFECTS[x.i]||stack.some(s=>s.ref===x.i)).slice(0,60);
  if(!UI.simSel)UI.simSel=(stack.find(x=>x.ref)||{}).ref||'creat';
  $('#simPick').innerHTML='<div class="row"><div style="flex:1;min-width:220px"><label>Compound</label>'+
    '<select id="simC" onchange="UI.simSel=this.value;renderSim()">'+
    LIB.map(x=>'<option value="'+x.i+'"'+(x.i===UI.simSel?' selected':'')+'>'+esc(x.n)+'</option>').join('')+'</select></div>'+
    '<div style="width:170px"><label>Duration · '+UI.simWeeks+' weeks</label>'+
    '<input type="range" min="1" max="52" value="'+UI.simWeeks+'" oninput="UI.simWeeks=+this.value;renderSim()" style="width:100%"></div></div>';
  const s=simulate(UI.simSel,UI.simWeeks);
  if(!s){$('#simOut').innerHTML='<div class="empty">Pick a compound.</div>';return}
  $('#simOut').innerHTML=
    '<div class="row" style="margin-bottom:14px"><b style="font-size:16px;letter-spacing:-.02em">'+esc(s.lib.n)+'</b>'+
    '<span class="tag">'+esc(CATS[s.lib.c].n)+'</span>'+
    '<span class="ev" title="evidence tier">'+[1,2,3,4,5].map(i=>'<i class="'+(i<=s.lib.e?'on':'')+'"></i>').join('')+'</span>'+
    '<span class="sp"></span><span class="tag acc">'+esc(s.lib.d.split(';')[0])+'</span></div>'+
    '<div class="lbl2">Projected direction after '+UI.simWeeks+' week'+(UI.simWeeks===1?'':'s')+'</div>'+
    s.rows.map(r=>'<div class="simrow"><span class="sn">'+esc(r.n)+'</span>'+
      '<div class="simbar"><i class="'+r.dir+'" style="width:'+Math.min(100,Math.abs(r.mag))+'%"></i></div>'+
      '<span class="ev" title="evidence tier '+r.ev+'/5">'+[1,2,3,4,5].map(i=>'<i class="'+(i<=r.ev?'on':'')+'"></i>').join('')+'</span></div>').join('')+
    '<div class="hint">Bar length is expected effect size scaled for how long you have been taking it; dots are the strength of human evidence behind that specific effect. A long bar with one dot means "widely claimed, barely studied".</div>'+
    '<div class="disc" style="margin-top:16px"><b>Unknowns.</b> '+esc(s.unknowns)+'</div>'+
    '<div class="disc" style="margin-top:10px"><b>Risk profile.</b> '+esc(s.risk)+'</div>';
  const hrs=24;
  const list=[UI.simSel,...UI.simOverlay.filter(x=>x!==UI.simSel)].slice(0,4);
  const W=740,H=210,L=44,R=W-16,IW=R-L,B=H-30,T=16;
  const X=t=>L+IW*t/hrs, Y=v=>T+(B-T)*(1-v);
  let out='',leg='';
  const cols=['var(--brand)','var(--brand-3)','var(--warn)','var(--high)'];
  for(let h=0;h<=24;h+=2){out+='<line class="gridline" x1="'+X(h)+'" y1="'+T+'" x2="'+X(h)+'" y2="'+B+'"/>'+
    '<text x="'+X(h)+'" y="'+(B+16)+'" text-anchor="middle" class="lbl">'+String(h).padStart(2,'0')+'</text>'}
  out+='<line class="axis" x1="'+L+'" y1="'+B+'" x2="'+R+'" y2="'+B+'"/>';
  list.forEach((id,i)=>{const l=libOf(id); if(!l)return;
    const it=stack.find(x=>x.ref===id); const slot=(it&&it.slots&&it.slots[0])||'am';
    const dh=hrOf(S.slots[slot])||8;
    const c=pkCurve(id,dh,hrs);
    const d=c.pts.map((p,k)=>(k?'L':'M')+X(p.t).toFixed(1)+' '+Y(p.v).toFixed(1)).join(' ');
    out+='<path d="'+d+'" fill="none" stroke="'+cols[i]+'" stroke-width="2.2" stroke-linecap="round" opacity=".95"><title>'+esc(l.n)+'</title></path>';
    const pk=c.pts.reduce((a,b)=>b.v>a.v?b:a,{v:0,t:0});
    out+='<circle cx="'+X(pk.t).toFixed(1)+'" cy="'+Y(pk.v).toFixed(1)+'" r="4" fill="'+cols[i]+'" stroke="var(--panel)" stroke-width="2"/>';
    leg+='<span><i style="background:'+cols[i]+'"></i>'+esc(l.n)+' — peak '+(Math.round(c.tmax*10)/10)+' h, half-life '+
      (c.half>=48?Math.round(c.half/24)+' d':Math.round(c.half*10)/10+' h')+(c.est?' (estimated)':'')+'</span>'});
  $('#simPK').innerHTML=svg('0 0 '+W+' '+H,out)+'<div class="legend">'+leg+'</div>'+
    '<div class="row" style="margin-top:10px"><label style="margin:0">Overlay</label>'+
    '<select onchange="if(this.value){UI.simOverlay=[...new Set([...UI.simOverlay,this.value])].slice(-3);renderSim()}" style="max-width:250px">'+
    '<option value="">add a compound…</option>'+LIB.map(x=>'<option value="'+x.i+'">'+esc(x.n)+'</option>').join('')+'</select>'+
    (UI.simOverlay.length?'<button class="btn sm" onclick="UI.simOverlay=[];renderSim()">Clear</button>':'')+'</div>'+
    '<div class="hint">Relative plasma concentration through the day, from published time-to-peak and half-life where known and estimated by class where not. Dose times come from your own slot settings.</div>';
}
export function renderTwin(){
  S.twinD=S.twinD||{};
  const base=twinBase(),p=twinProject(S.twinD);
  $('#twSliders').innerHTML=TWIN.map(t=>{
    const cur=base[t.k],d=S.twinD[t.k]||0;
    return '<div class="twrow"><div class="row" style="margin-bottom:5px">'+
      '<span class="tn">'+esc(t.n)+'</span><span class="sp"></span>'+
      '<span class="num" style="color:var(--ink-3);font-size:11.5px">'+(cur==null?'no data':cur+' '+t.u)+'</span>'+
      '<b class="num" style="color:'+(d>0?'var(--ok)':d<0?'var(--high)':'var(--ink-3)')+';min-width:64px;text-align:right">'+
      (d>0?'+':'')+d+' '+esc(t.u)+'</b></div>'+
      '<input type="range" min="'+t.rng[0]+'" max="'+t.rng[1]+'" step="'+t.step+'" value="'+d+'" '+
      'oninput="S.twinD[\''+t.k+'\']=+this.value;save();renderTwin()">'+
      '<div class="hint" style="margin-top:2px">'+esc(t.note)+'</div></div>'}).join('')+
    '<div class="row" style="margin-top:12px"><button class="btn sm" onclick="S.twinD={};save();renderTwin()">Reset all</button></div>';
  const bars=[['Energy',p.overall,p.base],['Mental',p.mental,null],['Physical',p.physical,null],
    ['Motivation',p.motivation,null],['Executive',p.exec,null],['Recovery',p.recovery,null]];
  $('#twOut').innerHTML=
    '<div class="row" style="align-items:baseline;gap:12px;margin-bottom:16px">'+
    '<b class="num" style="font-size:44px;letter-spacing:-.05em;color:'+(p.overall>p.base?'var(--ok)':p.overall<p.base?'var(--high)':'var(--ink)')+'">'+p.overall+'</b>'+
    '<span style="color:var(--ink-3);font-size:13px">projected energy · now '+p.base+
    ' <b style="color:'+(p.overall>=p.base?'var(--ok)':'var(--high)')+'">('+(p.overall-p.base>0?'+':'')+(p.overall-p.base)+')</b></span></div>'+
    bars.map(([n,v])=>'<div class="drv"><span>'+esc(n)+'</span><span class="sp"></span>'+
      '<div class="track" style="width:150px;margin-right:10px"><i style="width:'+v+'%"></i></div>'+
      '<b class="num" style="min-width:32px;text-align:right">'+v+'</b></div>').join('')+
    (p.contrib.length?'<div class="lbl2" style="margin-top:18px">What is driving the change</div>'+
      p.contrib.map(c=>'<div class="drv"><span>'+esc(c.n)+' '+(c.d>0?'+':'')+c.d+' '+esc(c.u)+'</span><span class="sp"></span>'+
      '<b class="num" style="color:'+(c.impact>0?'var(--ok)':'var(--high)')+'">'+(c.impact>0?'+':'')+Math.round(c.impact)+'</b></div>').join('')
      :'<div class="hint">Move a slider to project a scenario.</div>')+
    '<div class="disc" style="margin-top:16px"><b>This is a model, not a prediction.</b> The coefficients are reasoned estimates of effect direction and rough magnitude from the literature, applied to your own baseline. It is useful for comparing which lever is bigger, not for forecasting an exact number.</div>';
}

/* ==========================================================================
   VIEW: COGNITIVE BATTERY — five playable tests, about two minutes
   ========================================================================== */
export function renderCog(){
  const last=cogLatest(),hist=S.cog||[];
  $('#cogHead').innerHTML=last?
    '<div class="ringwrap"><div style="width:126px">'+ringSVG(last.score/100,126,'composite')+'</div>'+
    '<div style="flex:1;min-width:200px"><div class="sm" style="margin:0 0 10px">Last taken '+esc(last.date)+
    ' · '+hist.length+' session'+(hist.length===1?'':'s')+' recorded</div>'+
    COGTESTS.map(t=>{const v=last.parts[t.k];
      return '<div class="drv"><span>'+esc(t.n)+'</span><span class="sp"></span>'+
        '<span class="num" style="color:var(--ink-3);font-size:11.5px;margin-right:10px">'+
        (last.raw[t.k]!=null?last.raw[t.k]+' '+t.unit:'—')+'</span>'+
        '<b class="num" style="min-width:30px;text-align:right">'+(v==null?'—':v)+'</b></div>'}).join('')+
    '</div></div>'
    :'<div class="empty"><div class="big">'+ico('target')+'</div><b>No baseline yet</b>Five short tests, about two minutes total. Take it weekly at the same time of day — a Sunday morning ritual works well — so the numbers are comparable.</div>';
  $('#cogTrend').innerHTML=hist.length>=2?lineSVG(cogTrend(),440,180,{lo:0,hi:100})+
    '<div class="hint">Composite score across sessions. Single sessions are noisy; the slope over a couple of months is the signal.</div>'
    :'<div class="empty" style="padding:20px">Take the battery twice and a trend appears here.</div>';
  $('#cogTests').innerHTML=COGTESTS.map(t=>'<div class="ctest"><span class="ci">'+ico('target')+'</span>'+
    '<div style="flex:1"><b>'+esc(t.n)+'</b><div class="hint" style="margin:2px 0 0">'+esc(t.d)+'</div></div></div>').join('');
}
export function cogStart(){
  UI.cogRun={i:0,res:{}};
  cogNext();
}
export function cogNext(){
  if(!UI.cogRun)return;
  if(UI.cogRun.i>=COGTESTS.length){const rec=cogSave(UI.cogRun.res);UI.cogRun=null;closeModal();
    render();toast('Battery complete — composite '+rec.score);achState();return}
  const t=COGTESTS[UI.cogRun.i];
  modal('<div class="row" style="align-items:flex-start"><div style="flex:1"><h3>'+esc(t.n)+'</h3>'+
    '<div class="msub">Test '+(UI.cogRun.i+1)+' of '+COGTESTS.length+' · '+esc(t.d)+'</div></div>'+
    '<button class="mclose" aria-label="Close" onclick="UI.cogRun=null;closeModal()">'+ico('x')+'</button></div>'+
    '<div id="cogStage" class="cogstage"></div>');
  ({rt:cogRT,wm:cogWM,att:cogATT,ps:cogPS,flex:cogFLEX})[t.k]();
}
export function cogDone(k,v){UI.cogRun.res[k]=v;UI.cogRun.i++;setTimeout(cogNext,420)}
export function stage(html){$('#cogStage').innerHTML=html}

export function cogRT(){
  let trial=0,times=[],t0=0,armed=false,timer=null;
  const go=()=>{trial++;
    if(trial>5){const avg=Math.round(times.reduce((a,b)=>a+b,0)/times.length);
      stage('<div class="cbig ok">'+avg+' ms</div><div class="chint">average of 5</div>');return cogDone('rt',avg)}
    stage('<div class="cpanel wait" id="cp">Wait for green…</div><div class="chint">Trial '+trial+' of 5</div>');
    armed=false;
    timer=setTimeout(()=>{armed=true;t0=Date.now();
      const el=$('#cp'); if(el){el.className='cpanel go';el.textContent='TAP'}},900+Math.random()*2200);
    $('#cp').onclick=()=>{ if(!armed){clearTimeout(timer);stage('<div class="cpanel bad">Too early</div><div class="chint">Wait for green. Restarting trial.</div>');
        setTimeout(()=>{trial--;go()},900);return}
      times.push(Date.now()-t0); go()}};
  go();
}
export function cogWM(){
  let len=3,seq=[],phase='show';
  const show=()=>{seq=Array.from({length:len},()=>Math.floor(Math.random()*10));
    stage('<div class="cbig">'+seq.join(' ')+'</div><div class="chint">Memorise — '+len+' digits</div>');
    setTimeout(()=>{stage('<div class="chint" style="margin-bottom:12px">Type the sequence</div>'+
      '<input type="text" id="wmIn" inputmode="numeric" autocomplete="off" style="font-family:var(--mono);font-size:22px;text-align:center;letter-spacing:.3em">'+
      '<div class="row" style="justify-content:center;margin-top:14px"><button class="btn pri" onclick="wmCheck()">Submit</button></div>');
      const el=$('#wmIn'); if(el){el.focus(); el.onkeydown=e=>{if(e.key==='Enter')wmCheck()}}}, 700+len*450)};
  window.wmCheck=()=>{const v=($('#wmIn').value||'').replace(/\D/g,'');
    if(v===seq.join('')){len++; if(len>10){stage('<div class="cbig ok">'+(len-1)+'</div><div class="chint">digit span</div>');return cogDone('wm',len-1)}
      stage('<div class="cbig ok">✓</div><div class="chint">Correct — going to '+len+' digits</div>');setTimeout(show,800)}
    else{const span=Math.max(0,len-1);stage('<div class="cbig">'+span+'</div><div class="chint">digit span</div>');cogDone('wm',span)}};
  show();
}
export function cogATT(){
  const target='X',letters='ABCDEFGHKLMNPRSTVWYZ'.split('');
  let n=0,hit=0,miss=0,fa=0,total=28,timer=null;
  const step=()=>{ if(n>=total){clearTimeout(timer);
      const acc=Math.round(hit/(hit+miss+fa||1)*100);
      stage('<div class="cbig ok">'+acc+'%</div><div class="chint">'+hit+' hits · '+miss+' missed · '+fa+' false taps</div>');
      return cogDone('att',acc)}
    n++; const isT=Math.random()<0.32;
    const ch=isT?target:letters[Math.floor(Math.random()*letters.length)];
    let tapped=false;
    stage('<div class="cpanel letter" id="cp">'+ch+'</div><div class="chint">Tap only on '+target+' — '+n+'/'+total+'</div>');
    $('#cp').onclick=()=>{if(tapped)return;tapped=true;
      if(isT){hit++;$('#cp').className='cpanel letter ok'}else{fa++;$('#cp').className='cpanel letter bad'}};
    timer=setTimeout(()=>{if(isT&&!tapped)miss++;step()},950)};
  step();
}
export function cogPS(){
  const syms=['◆','●','▲','■','★','✚','◗','✦','◐'];
  let correct=0,n=0; const dur=45000,start=Date.now();
  const key=syms.map((s,i)=>'<span class="kmap"><b>'+s+'</b>'+(i+1)+'</span>').join('');
  const step=()=>{ if(Date.now()-start>dur){stage('<div class="cbig ok">'+correct+'</div><div class="chint">correct in 45 seconds</div>');return cogDone('ps',correct)}
    n++; const idx=Math.floor(Math.random()*syms.length);
    stage('<div class="kmapwrap">'+key+'</div><div class="cbig">'+syms[idx]+'</div>'+
      '<div class="cbtns">'+syms.map((s,i)=>'<button class="btn" onclick="psPick('+i+','+idx+')">'+(i+1)+'</button>').join('')+'</div>'+
      '<div class="chint">'+correct+' correct · '+Math.max(0,Math.round((dur-(Date.now()-start))/1000))+'s left</div>');
  };
  window.psPick=(pick,idx)=>{if(pick===idx)correct++;step()};
  step();
}
export function cogFLEX(){
  const colors=[['red','#ff5f7e'],['blue','#4da8ff']],shapes=[['circle','●'],['square','■']];
  let n=0,total=24,corr=0,rule='colour';
  const step=()=>{ if(n>=total){const acc=Math.round(corr/total*100);
      stage('<div class="cbig ok">'+acc+'%</div><div class="chint">'+corr+' of '+total+' correct across rule switches</div>');
      return cogDone('flex',acc)}
    n++; if(n%4===1&&n>1)rule=rule==='colour'?'shape':'colour';
    const ci=Math.floor(Math.random()*2),si=Math.floor(Math.random()*2);
    const answer=rule==='colour'?colors[ci][0]:shapes[si][0];
    stage('<div class="crule">Rule: match by <b>'+rule+'</b></div>'+
      '<div class="cbig" style="color:'+colors[ci][1]+'">'+shapes[si][1]+'</div>'+
      '<div class="cbtns">'+(rule==='colour'?colors.map(c=>'<button class="btn" onclick="flexPick(\''+c[0]+'\',\''+answer+'\')">'+c[0]+'</button>').join('')
        :shapes.map(s=>'<button class="btn" onclick="flexPick(\''+s[0]+'\',\''+answer+'\')">'+s[0]+'</button>').join(''))+'</div>'+
      '<div class="chint">'+n+' of '+total+'</div>')};
  window.flexPick=(p,a)=>{if(p===a)corr++;step()};
  step();
}

/* ==========================================================================
   VIEW: WORK MODE
   ========================================================================== */
export function renderWork(){
  const dw=avgMet('deepWork',30),dw7=avgMet('deepWork',7),mt=avgMet('meetings',30);
  let totalDW=0,totalRev=0;
  Object.keys(S.metrics||{}).forEach(d=>{totalDW+=(S.metrics[d].deepWork||0);totalRev+=(S.metrics[d].revenue||0)});
  const cur=S.profile.cur||'$';
  $('#wkStats').innerHTML=[
   ['Deep work · 7d avg',dw7?Math.round(dw7.v*10)/10+' h':'—','per day'],
   ['Deep work · 30d avg',dw?Math.round(dw.v*10)/10+' h':'—','per day'],
   ['Total deep work',Math.round(totalDW)+' h','all time'],
   ['Meetings · 30d avg',mt?Math.round(mt.v*10)/10+' h':'—','per day'],
   ['Revenue logged',totalRev?cur+Math.round(totalRev).toLocaleString():'—','all time'],
   ['Per deep-work hour',(totalDW&&totalRev)?cur+Math.round(totalRev/totalDW):'—','effective rate']
  ].map(([k,v,d])=>'<div class="stat" style="animation:none"><div class="k">'+esc(k)+'</div><div class="v">'+esc(v)+'</div><div class="d">'+esc(d)+'</div></div>').join('');
  const c=workCorrs(120);
  $('#wkCorr').innerHTML=c.length?
    '<table><thead><tr><th>Outcome</th><th>Driver</th><th style="text-align:right">Correlation</th><th style="text-align:right">Days</th></tr></thead><tbody>'+
    c.map(r=>{const s=Math.abs(r.r)>=.6?'strong':Math.abs(r.r)>=.4?'moderate':'weak';
      return '<tr><td style="font-weight:520">'+esc(r.target)+'</td><td style="color:var(--ink-2)">'+esc(r.driver)+'</td>'+
      '<td style="text-align:right"><span class="tag" style="color:'+(r.r>0?'var(--ok)':'var(--high)')+'">'+
      (r.r>0?'+':'')+r.r+' '+s+'</span></td><td style="text-align:right" class="num">'+r.n+'</td></tr>'}).join('')+'</tbody></table>'+
    '<div class="disc" style="margin-top:14px"><b>Correlation is not causation, and this is your own small sample.</b> Use it to generate a hypothesis you then test deliberately — for example, hold sleep at eight hours for two weeks and see whether deep work actually follows. Anything below about 30 paired days is noise dressed as insight.</div>'
    :'<div class="empty"><div class="big">'+ico('chart')+'</div><b>Not enough paired data yet</b>Log deep work alongside sleep, HRV and energy for a few weeks and the relationships between them will surface here.</div>';
  const trend=[];for(let i=27;i>=0;i--){const d=addDays(today(),-i);trend.push({v:met(d).deepWork!=null?met(d).deepWork:null,x:'',l:d})}
  $('#wkTrend').innerHTML=trend.some(p=>p.v!=null)?lineSVG(trend,440,170,{lo:0}):'<div class="empty" style="padding:20px">Log deep work hours to see the trend.</div>';
}

/* ==========================================================================
   VIEW: ACHIEVEMENTS & STREAKS
   ========================================================================== */
export function renderAch(){
  const a=achState();
  $('#achStreaks').innerHTML=STREAKDEFS.map(d=>{const s=streak(d);
    return '<div class="strk big"><span class="ic">'+ico(d.ic)+'</span>'+
      '<div style="flex:1"><div class="n">'+esc(d.n)+'</div>'+
      '<div class="track" style="margin-top:6px"><i style="width:'+Math.min(100,s.cur/Math.max(30,s.best||30)*100)+'%"></i></div></div>'+
      '<div style="text-align:right"><b class="num" style="font-size:22px">'+s.cur+'</b>'+
      '<div class="hint" style="margin:0">best '+s.best+'</div></div></div>'}).join('');
  const card=(x,on)=>'<div class="ach'+(on?' on':'')+'"><span class="ai">'+ico(x.ic)+'</span>'+
    '<div style="flex:1"><b>'+esc(x.n)+'</b><div class="hint" style="margin:2px 0 0">'+esc(x.d)+'</div></div>'+
    (on?'<span class="tag acc">'+esc(S.ach[x.id])+'</span>':'<span class="tag">locked</span>')+'</div>';
  $('#achList').innerHTML='<div class="row" style="margin-bottom:14px"><b class="num" style="font-size:26px">'+a.unlocked.length+'</b>'+
    '<span style="color:var(--ink-3)">of '+ACHIEVEMENTS.length+' unlocked</span>'+
    '<span class="sp"></span><div class="bar" style="width:180px"><i style="width:'+Math.round(a.unlocked.length/ACHIEVEMENTS.length*100)+'%"></i></div></div>'+
    a.unlocked.map(x=>card(x,true)).join('')+a.locked.map(x=>card(x,false)).join('');
}

