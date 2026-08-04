/* ==========================================================================
   COMMAND PALETTE
   ========================================================================== */
import { $, S, esc, active } from '../state/store.js';
import { LIB } from '../data/library.js';
import { ico } from './icons.js';
import { toggleTheme } from './theme.js';
import { go } from './views/today.js';
import { openMono } from './views/monograph.js';
import { openEdit, printSheet, exportJSON } from './views/editor-labs-journal.js';

export const VIEWS=[['today','Today','today'],['cal','Calendar','calendar'],['stack','My Stack','stack'],
 ['ix','Interactions','alert'],['sys','Body Systems','body'],['lib','Compound Library','book'],
 ['labs','Biomarkers','drop'],['log','Journal','pen'],['viz','Insights','chart'],
 ['proto','Protocols','checks'],['set','Data & Settings','settings']];
let cmdSel=0,cmdRows=[],cmdLastFocus=null;

export function cmdOpen(){
  cmdLastFocus=document.activeElement;
  $('#cmdk').classList.add('on'); document.body.style.overflow='hidden';
  const i=$('#cmdInput'); i.value=''; cmdSel=0; cmdFilter(''); setTimeout(()=>i.focus(),40);
}
export function cmdClose(){$('#cmdk').classList.remove('on');document.body.style.overflow='';
  if(cmdLastFocus&&cmdLastFocus.focus){cmdLastFocus.focus();cmdLastFocus=null}}
export function cmdFilter(q){
  q=(q||'').trim().toLowerCase(); const rows=[];
  const hit=s=>!q||s.toLowerCase().includes(q);
  VIEWS.filter(v=>hit(v[1])).slice(0,q?5:11).forEach(v=>
    rows.push({g:'Navigate',ic:v[2],nm:v[1],ds:'Go to '+v[1].toLowerCase(),run:()=>go(v[0])}));
  if(q){
    LIB.filter(x=>hit(x.n)||hit(x.a)||hit(x.u)).slice(0,7).forEach(x=>
      rows.push({g:'Library',ic:x.c==='rx'?'flask':'target',nm:x.n,ds:x.u,run:()=>{go('lib');openMono(x.i)}}));
    active().filter(x=>hit(x.name)).slice(0,5).forEach(x=>
      rows.push({g:'Your stack',ic:'edit',nm:x.name,ds:'Edit '+(x.dose||'entry'),run:()=>openEdit(x.id)}));
  }
  const acts=[
   {ic:'plus',nm:'Add a compound',ds:'New stack entry',run:()=>openEdit()},
   {ic:'printer',nm:'Print stack sheet',ds:'For your pharmacist',run:printSheet},
   {ic:'down',nm:'Export backup',ds:'JSON to disk',run:exportJSON},
   {ic:'shield',nm:'Check two compounds',ds:'Screen any pair',run:()=>{$('#btnCheckPair').click()}},
   {ic:S.profile.theme==='light'?'moon':'sun',nm:'Switch theme',ds:S.profile.theme==='light'?'Go dark':'Go light',run:toggleTheme}
  ].filter(a=>hit(a.nm)||hit(a.ds));
  acts.forEach(a=>rows.push({g:'Actions',...a}));
  cmdRows=rows;
  if(cmdSel>=rows.length)cmdSel=Math.max(0,rows.length-1);
  let html='',lastG='';
  rows.forEach((r,i)=>{
    if(r.g!==lastG){html+='<div class="cmdgrp">'+esc(r.g)+'</div>';lastG=r.g}
    html+='<div class="cmditem'+(i===cmdSel?' sel':'')+'" data-i="'+i+'" role="option" id="cmd-opt-'+i+'" aria-selected="'+(i===cmdSel)+'">'+
      '<span class="ic">'+ico(r.ic)+'</span><span class="nm">'+esc(r.nm)+'</span>'+
      '<span class="ds">'+esc(r.ds||'')+'</span></div>'});
  $('#cmdList').innerHTML=html||'<div class="empty" style="padding:34px"><b>Nothing matches</b>Try a compound name, a view, or an action.</div>';
  $('#cmdList').querySelectorAll('.cmditem').forEach(el=>{
    el.onmouseenter=()=>{cmdSel=+el.dataset.i;
      $('#cmdList').querySelectorAll('.cmditem').forEach(x=>{const sel=x===el;x.classList.toggle('sel',sel);x.setAttribute('aria-selected',sel)})};
    el.onclick=()=>cmdRun(+el.dataset.i)});
  $('#cmdInput').setAttribute('aria-activedescendant',rows.length?'cmd-opt-'+cmdSel:'');
}
export function cmdRun(i){const r=cmdRows[i]; if(!r)return; cmdClose(); setTimeout(()=>r.run(),60)}
export function cmdMove(d){
  if(!cmdRows.length)return; cmdSel=(cmdSel+d+cmdRows.length)%cmdRows.length;
  const els=$('#cmdList').querySelectorAll('.cmditem');
  els.forEach((x,i)=>{x.classList.toggle('sel',i===cmdSel);x.setAttribute('aria-selected',i===cmdSel)});
  $('#cmdInput').setAttribute('aria-activedescendant','cmd-opt-'+cmdSel);
  const cur=els[cmdSel]; if(cur&&cur.scrollIntoView)cur.scrollIntoView({block:'nearest'});
}

/** Wires the command palette to the DOM and keyboard shortcuts. Called once
 *  from main.js at boot — kept here rather than in main.js because it needs
 *  direct access to the module-local cmdSel/cmdRows state. */
export function initCmdk(){
  $('#searchBtn').onclick=cmdOpen;
  $('#cmdInput').addEventListener('input',e=>{cmdSel=0;cmdFilter(e.target.value)});
  $('#cmdk').addEventListener('click',e=>{if(e.target.id==='cmdk')cmdClose()});
  document.addEventListener('keydown',e=>{
    const open=$('#cmdk').classList.contains('on');
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open?cmdClose():cmdOpen();return}
    if(!open){
      if(e.key==='/'&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)){e.preventDefault();cmdOpen()}
      return}
    if(e.key==='Escape'){e.preventDefault();cmdClose()}
    else if(e.key==='ArrowDown'){e.preventDefault();cmdMove(1)}
    else if(e.key==='ArrowUp'){e.preventDefault();cmdMove(-1)}
    else if(e.key==='Enter'){e.preventDefault();cmdRun(cmdSel)}
  });
}
