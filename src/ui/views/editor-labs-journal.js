/* ==========================================================================
   ADD/EDIT · LABS · JOURNAL · PROTOCOLS · SETTINGS · MODAL
   ========================================================================== */
import { S, UI, KEY, DEFAULT, esc, $, $$, uid, today, addDays, parseD, clone, save, toast,
  active, libOf, replaceStore, SEV, SLOTS } from '../../state/store.js';
import { LIB, CATS, TAGDEF } from '../../data/library.js';
import { emit } from '../../state/events.js';
import { computeFlags } from '../../engine/interactions.js';
import { dosesFor, taken, toggleDose } from '../../engine/scheduling.js';
import { met, METRICS, MGRP, execScore, missionDefault } from '../../engine/goal-layer.js';
import { renderMarkerCharts } from '../../data/lab-ranges.js';
import { renderCal } from './timeline-calendar.js';
import { ico } from '../icons.js';
import { RM, flash } from '../charts.js';
import { sfx, adaptTheme, celebrate } from '../fx.js';
import { renderImportPanel, renderPgxForm } from './import-pgx.js';
import { go, render, ixCard, freqLabel } from './today.js';

export function openEdit(id,refId){
  const ex=id?S.stack.find(x=>x.id===id):null;
  const l=refId?libOf(refId):(ex&&ex.ref?libOf(ex.ref):null);
  const it=ex||{id:uid(),ref:refId||null,name:l?l.n:'',cat:l?l.c:'vitamin',dose:l?'':'',food:l?l.f:'',
    slots:l?[slotGuess(l.t)]:['am'],freq:{t:'daily',on:5,off:2,days:[1,2,3,4,5]},start:today(),note:l?l.u:'',cost:'',tags:[]};
  const f=it.freq||{t:'daily'};
  modal('<div class="row" style="align-items:flex-start"><div style="flex:1"><h3>'+(ex?'Edit ':'Add ')+'compound</h3>'+
   '<div class="msub">'+(l?'From library: '+esc(l.n)+' · typical '+esc(l.d):'Custom entry — add mechanism tags so the interaction engine can screen it')+'</div></div>'+
   '<button class="mclose" aria-label="Close" onclick="closeModal()">'+ico('x')+'</button></div>'+
   (l?'':'<div class="field"><label>Search the library instead</label><input type="text" id="e_search" placeholder="Type a name — e.g. magnesium, sertraline, ashwagandha…" oninput="libPick(this.value)"><div id="e_picks"></div></div>')+
   '<div class="grid g2" style="gap:0 14px">'+
   '<div class="field"><label>Name</label><input type="text" id="e_name" value="'+esc(it.name)+'"></div>'+
   '<div class="field"><label>Category</label><select id="e_cat">'+Object.keys(CATS).map(c=>'<option value="'+c+'"'+(it.cat===c?' selected':'')+'>'+esc(CATS[c].n)+'</option>').join('')+'</select></div>'+
   '<div class="field"><label>Dose</label><input type="text" id="e_dose" value="'+esc(it.dose)+'" placeholder="'+(l?esc(l.d.split(';')[0]):'e.g. 400 mg')+'"></div>'+
   '<div class="field"><label>With food?</label><input type="text" id="e_food" value="'+esc(it.food)+'" placeholder="'+(l?esc(l.f):'with food / fasted / either')+'"></div>'+
   '</div>'+
   '<div class="field"><label>When do you take it?</label><div class="pills" id="e_slots">'+
    SLOTS.map(s=>'<div class="pill'+((it.slots||[]).includes(s.k)?' on':'')+'" data-s="'+s.k+'" onclick="this.classList.toggle(\'on\')">'+s.n+'</div>').join('')+'</div></div>'+
   '<div class="field"><label>Frequency</label><div class="pills" id="e_freq">'+
    [['daily','Every day'],['cycle','Cycle on/off'],['days','Specific weekdays'],['prn','As needed']].map(([k,n])=>
    '<div class="pill'+(f.t===k?' on':'')+'" data-f="'+k+'" onclick="pickFreq(this)">'+n+'</div>').join('')+'</div>'+
    '<div id="e_freqx" style="margin-top:8px">'+freqExtra(f)+'</div></div>'+
   '<div class="grid g2" style="gap:0 14px">'+
   '<div class="field"><label>Started on</label><input type="date" id="e_start" value="'+esc(it.start||today())+'"></div>'+
   '<div class="field"><label>Monthly cost (optional)</label><input type="number" id="e_cost" value="'+esc(it.cost)+'" placeholder="0" step="0.01"></div>'+
   '</div>'+
   '<div class="field"><label>Why you take it / notes</label><textarea id="e_note" placeholder="Goal, source, batch, how it makes you feel…">'+esc(it.note)+'</textarea></div>'+
   (l?'':'<div class="field"><label>Mechanism tags — used for interaction screening</label>'+
     '<div class="pills" id="e_tags" style="max-height:150px;overflow-y:auto">'+Object.keys(TAGDEF).map(t=>
     '<div class="pill'+((it.tags||[]).includes(t)?' on':'')+'" data-t="'+t+'" onclick="this.classList.toggle(\'on\')">'+esc(TAGDEF[t])+'</div>').join('')+'</div>'+
     '<div class="hint">Tag a custom entry (especially a prescription) so it gets screened against everything else. If unsure, tag generously.</div></div>')+
   (l?'<div class="disc" style="margin-bottom:14px"><b>Cautions for '+esc(l.n)+'.</b> '+esc(l.w)+'</div>':'')+
   '<div class="row"><button class="btn pri" onclick="saveItem(\''+it.id+'\','+(it.ref?'\''+it.ref+'\'':'null')+')">'+(ex?'Save changes':'Add to stack')+'</button>'+
   (ex?'<button class="btn dgr" onclick="delItem(\''+it.id+'\')">Delete</button>':'')+
   '<span class="sp"></span><button class="btn" onclick="closeModal()">Cancel</button></div>');
}
export function slotGuess(t){t=(t||'').toLowerCase();
  if(t.includes('bed'))return 'bed'; if(t.includes('pre'))return 'pre';
  if(t.includes('pm')&&!t.includes('am'))return 'pm'; if(t.includes('need'))return 'prn';
  if(t.includes('meal'))return 'mid'; return 'am'}
export function libPick(q){
  const el=$('#e_picks'); if(!q||q.length<2){el.innerHTML='';return}
  const r=LIB.filter(x=>(x.n+' '+x.a).toLowerCase().includes(q.toLowerCase())).slice(0,6);
  el.innerHTML=r.map(x=>'<div class="libitem" style="margin-top:6px;padding:8px 11px" onclick="closeModal();openEdit(null,\''+x.i+'\')">'+
    '<div class="t"><span class="n" style="font-size:13px">'+esc(x.n)+'</span><span class="tag">'+esc(CATS[x.c].n)+'</span></div></div>').join('');
}
export function pickFreq(el){$$('#e_freq .pill').forEach(p=>p.classList.remove('on'));el.classList.add('on');
  $('#e_freqx').innerHTML=freqExtra({t:el.dataset.f,on:5,off:2,days:[1,2,3,4,5]})}
export function freqExtra(f){
  if(f.t==='cycle')return '<div class="row"><span style="font-size:12px;color:var(--ink3)">Take for</span><input type="number" id="e_on" value="'+(f.on||5)+'" style="width:70px" min="1">'+
    '<span style="font-size:12px;color:var(--ink3)">days, then break for</span><input type="number" id="e_off" value="'+(f.off||2)+'" style="width:70px" min="1">'+
    '<span style="font-size:12px;color:var(--ink3)">days</span></div><div class="hint">Cycling counts from the start date. Common for ashwagandha (8–12 weeks on), stimulants, huperzine and zinc.</div>';
  if(f.t==='days'){const n=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    return '<div class="pills" id="e_days">'+n.map((d,i)=>'<div class="pill'+((f.days||[]).includes(i)?' on':'')+'" data-d="'+i+'" onclick="this.classList.toggle(\'on\')">'+d+'</div>').join('')+'</div>'}
  if(f.t==='prn')return '<div class="hint">Will not appear in the daily checklist or count toward adherence, but is still screened for interactions.</div>';
  return ''}
export function saveItem(id,ref){
  const nm=$('#e_name').value.trim(); if(!nm){toast('Give it a name first');return}
  const slots=$$('#e_slots .pill.on').map(p=>p.dataset.s);
  const ft=($('#e_freq .pill.on')||{dataset:{f:'daily'}}).dataset.f;
  const freq={t:ft};
  if(ft==='cycle'){freq.on=+($('#e_on')||{value:5}).value;freq.off=+($('#e_off')||{value:2}).value}
  if(ft==='days')freq.days=$$('#e_days .pill.on').map(p=>+p.dataset.d);
  const tagEls=$$('#e_tags .pill.on');
  const obj={id,ref:ref||null,name:nm,cat:$('#e_cat').value,dose:$('#e_dose').value.trim(),
    food:$('#e_food').value.trim(),slots:slots.length?slots:['am'],freq,start:$('#e_start').value||today(),
    cost:$('#e_cost').value,note:$('#e_note').value.trim(),tags:tagEls.map(p=>p.dataset.t),archived:false};
  const before=S.stack.find(x=>x.id===id);
  const i=S.stack.findIndex(x=>x.id===id);
  if(i>=0)S.stack[i]=Object.assign(S.stack[i],obj); else S.stack.push(obj);
  save();closeModal();render();
  const nf=computeFlags().filter(f=>f.ids&&f.ids.includes(id));
  const crit=nf.filter(f=>f.s==='crit'||f.s==='high');
  toast(crit.length?'Saved — '+crit.length+' priority flag'+(crit.length>1?'s':'')+' raised, check Interactions':'Saved');
  if(crit.length)go('ix');
  const after=S.stack.find(x=>x.id===id);
  if(after)emit(before?'CompoundChanged':'CompoundAdded',before?{id,changes:after}:{...after});
}
export function delItem(id){
  emit('CompoundRemoved',{id});
  S.stack=S.stack.filter(x=>x.id!==id);save();closeModal();render();toast('Removed')}

/* ---------------------------- LABS ---------------------------- */
export const MARKERS=['25(OH)D','Ferritin','Transferrin saturation','B12','Folate','Homocysteine','TSH','Free T4','Free T3',
'HbA1c','Fasting glucose','Fasting insulin','Total cholesterol','LDL','HDL','Triglycerides','ApoB','Lp(a)',
'ALT','AST','GGT','Bilirubin','Creatinine','eGFR','Cystatin C','Uric acid','hs-CRP','Total testosterone',
'Free testosterone','SHBG','Estradiol','LH','FSH','DHEA-S','IGF-1','Haemoglobin','Haematocrit','Ferritin','Magnesium (RBC)',
'Zinc','Copper','Selenium','Potassium','Calcium','PTH','PSA','Omega-3 index','Lipase','INR'];
export function renderLabs(){
  renderMarkerCharts();
  const rows=[...S.labs].sort((a,b)=>b.date.localeCompare(a.date));
  $('#labList').innerHTML=rows.length?'<table><thead><tr><th>Date</th><th>Marker</th><th>Result</th><th>Notes</th><th></th></tr></thead><tbody>'+
    rows.map(r=>{const prev=rows.filter(x=>x.marker===r.marker&&x.date<r.date)[0];
      const dv=prev&&!isNaN(+r.value)&&!isNaN(+prev.value)?(+r.value-+prev.value):null;
      return '<tr><td class="num">'+esc(r.date)+'</td><td style="font-weight:560">'+esc(r.marker)+'</td>'+
      '<td class="num">'+esc(r.value)+' '+esc(r.unit||'')+
      (dv!==null?' <span class="tag" style="color:'+(dv>0?'#5eead4':'#fdba74')+'">'+(dv>0?'+':'')+(+dv.toFixed(2))+'</span>':'')+'</td>'+
      '<td style="color:var(--ink2)">'+esc(r.note||'')+'</td>'+
      '<td style="text-align:right"><button class="btn sm" aria-label="Delete result" onclick="delLab(\''+r.id+'\')">'+ico('trash')+'</button></td></tr>'}).join('')+'</tbody></table>'
    :'<div class="empty"><div class="big">'+ico('drop')+'</div><b>No results logged</b>Bloodwork is the only way to know whether any of this is doing what you think it is.<br><br><button class="btn pri" onclick="openLab()">'+ico('plus')+'Log a result</button></div>';
  const want=new Set();
  for(const it of active()){const l=it.ref?libOf(it.ref):null; if(l&&l.lab)l.lab.forEach(m=>{if(m!=='—')want.add(m)})}
  $('#labSuggest').innerHTML=want.size?'<div class="pills">'+[...want].map(m=>
    '<div class="pill" onclick="openLab(\''+esc(m).replace(/'/g,"")+'\')">'+esc(m)+' +</div>').join('')+'</div>'+
    '<div class="hint">Derived from what is in your stack — the markers those compounds move or the safety markers they warrant. Your clinician decides what is actually worth drawing.</div>'
    :'<div class="empty" style="padding:18px">Add compounds to your stack and relevant markers will be suggested here.</div>';
}
export function openLab(pre){
  modal('<div class="row" style="align-items:flex-start"><div style="flex:1"><h3>Log a result</h3>'+
   '<div class="msub">Use your lab\'s own reference range — they vary between labs and assays</div></div>'+
   '<button class="mclose" aria-label="Close" onclick="closeModal()">'+ico('x')+'</button></div>'+
   '<div class="grid g2" style="gap:0 14px">'+
   '<div class="field"><label>Date</label><input type="date" id="l_date" value="'+today()+'"></div>'+
   '<div class="field"><label>Marker</label><input type="text" id="l_marker" list="mklist" value="'+esc(pre||'')+'" placeholder="e.g. 25(OH)D">'+
   '<datalist id="mklist">'+[...new Set(MARKERS)].map(m=>'<option value="'+esc(m)+'">').join('')+'</datalist></div>'+
   '<div class="field"><label>Value</label><input type="text" id="l_val" placeholder="e.g. 78"></div>'+
   '<div class="field"><label>Units</label><input type="text" id="l_unit" placeholder="nmol/L"></div></div>'+
   '<div class="field"><label>Notes</label><input type="text" id="l_note" placeholder="Lab range, fasting status, what you were taking…"></div>'+
   '<div class="row"><button class="btn pri" onclick="saveLab()">Save result</button><span class="sp"></span><button class="btn" onclick="closeModal()">Cancel</button></div>');
}
export function saveLab(){const m=$('#l_marker').value.trim();if(!m){toast('Which marker?');return}
  S.labs.push({id:uid(),date:$('#l_date').value||today(),marker:m,value:$('#l_val').value.trim(),
    unit:$('#l_unit').value.trim(),note:$('#l_note').value.trim()});save();closeModal();render();toast('Logged');
  emit('LabRecorded',S.labs[S.labs.length-1]);
}
export function delLab(id){S.labs=S.labs.filter(x=>x.id!==id);save();render()}

/* ---------------------------- JOURNAL ---------------------------- */
export const SCALES=[['energy','Energy'],['mood','Mood'],['sleep','Sleep quality'],['focus','Focus'],['digest','Digestion']];
const EXEC_LOCAL=[['focus','Focus'],['initiation','Task initiation'],['workmem','Working memory'],
 ['planning','Planning'],['impulse','Impulse control'],['decision','Decision stamina']];
/** Supersedes an earlier, simpler version — the executive sub-score rating
 *  and daily-metrics panel below is what the app actually used once the
 *  goal layer landed; kept as the single canonical implementation. */
export function renderLog(){
  const d=UI.viewDate,e=S.log[d]||{},m=met(d);
  $('#jDate').textContent=parseD(d).toLocaleDateString(undefined,{day:'numeric',month:'short'});
  const rate=(k,n)=>'<div class="field"><label>'+n+'</label><div class="pills">'+[1,2,3,4,5].map(i=>
    '<div class="pill'+(e[k]===i?' on':'')+'" onclick="setLog(\''+k+'\','+i+')">'+i+'</div>').join('')+
    '<span style="font-size:11px;color:var(--ink-3);align-self:center;margin-left:6px">1 poor → 5 excellent</span></div></div>';
  $('#jForm').innerHTML=
    '<div class="lbl2">How the day felt</div>'+SCALES.map(([k,n])=>rate(k,n)).join('')+
    '<div class="lbl2" style="margin-top:20px">Executive function — the six sub-scores</div>'+
    EXEC_LOCAL.map(([k,n])=>rate(k,n)).join('')+
    '<div class="field" style="margin-top:8px"><label>Notes, effects, side effects</label>'+
    '<textarea id="j_note" onchange="setLogText(this.value)" placeholder="Anything you noticed. Side effects especially — they are the signal you are most likely to forget.">'+esc(e.notes||'')+'</textarea></div>'+
    '<div class="hint">Rate before you look at yesterday. Knowing what you scored yesterday biases today.</div>';
  const grps={};METRICS.forEach(x=>{(grps[x.grp]=grps[x.grp]||[]).push(x)});
  $('#jMetrics').innerHTML=Object.keys(grps).map(g=>
    '<div class="lbl2" style="margin-top:14px">'+esc(MGRP[g])+'</div><div class="mgrid">'+
    grps[g].map(x=>'<div class="field" style="margin:0"><label>'+esc(x.n)+(x.u?' <span style="text-transform:none;letter-spacing:0">('+esc(x.u)+')</span>':'')+'</label>'+
      '<input type="number" step="'+x.step+'" min="'+x.min+'" max="'+x.max+'" value="'+(m[x.k]!=null?m[x.k]:'')+'" '+
      'onchange="setMet(\''+d+'\',\''+x.k+'\',this.value);render()" placeholder="—"></div>').join('')+'</div>').join('')+
    '<div class="hint" style="margin-top:14px">You do not need all of these. Sleep duration, HRV and deep work carry most of the signal; the rest sharpen it.</div>';
  const days=Object.keys(S.log).filter(k=>SCALES.some(([s])=>S.log[k][s])||EXEC_LOCAL.some(([s])=>S.log[k][s])||S.log[k].notes).sort().reverse().slice(0,14);
  $('#jHist').innerHTML=days.length?days.map(k=>{const l=S.log[k],ex=execScore(k);
    return '<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="row"><b style="font-size:12.5px" class="num">'+esc(k)+'</b>'+
    SCALES.filter(([s])=>l[s]).map(([s,n])=>'<span class="tag">'+n+' '+l[s]+'</span>').join('')+
    (ex?'<span class="tag acc">exec '+ex.score+'</span>':'')+'</div>'+
    (l.notes?'<div style="font-size:12px;color:var(--ink-2);margin-top:5px">'+esc(l.notes)+'</div>':'')+'</div>'}).join('')
    :'<div class="empty" style="padding:18px">Nothing logged yet.</div>';
  let t='';
  for(const[k,n]of SCALES.concat([['__exec','Executive function']])){
    const pts=[];for(let i=29;i>=0;i--){const dt=addDays(today(),-i);
      pts.push(k==='__exec'?((execScore(dt)||{}).score||null)/20||null:((S.log[dt]||{})[k]||null))}
    const vals=pts.filter(x=>x);if(!vals.length)continue;
    const avg=(vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(1);
    t+='<div style="margin-bottom:14px"><div class="row" style="margin-bottom:5px"><b style="font-size:12.5px">'+n+'</b>'+
      '<span class="tag acc">avg '+avg+'</span><span class="sp"></span><span class="hint" style="margin:0">'+vals.length+' days</span></div>'+
      '<div style="display:flex;gap:2px;align-items:flex-end;height:44px">'+pts.map(p=>
      '<div style="flex:1;height:'+(p?p*20:4)+'%;background:'+(p?'var(--brand)':'var(--s2)')+';border-radius:2px;opacity:'+(p?.4+p*.12:1)+'"></div>').join('')+'</div></div>'}
  $('#jTrend').innerHTML=t||'<div class="empty" style="padding:18px">Log a few days and trends appear here.</div>';
}
export function setLog(k,v){S.log[UI.viewDate]=S.log[UI.viewDate]||{taken:[]};
  S.log[UI.viewDate][k]=S.log[UI.viewDate][k]===v?null:v;save();render();
  emit('JournalWritten',{date:UI.viewDate,values:{[k]:S.log[UI.viewDate][k]}});
}
export function setLogText(v){S.log[UI.viewDate]=S.log[UI.viewDate]||{taken:[]};S.log[UI.viewDate].notes=v;save()}

/* ---------------------------- PROTOCOLS ---------------------------- */
export const PROTO=[
{n:'Foundation',d:'The boring, well-evidenced base most people are actually short on. Start here before anything exotic.',
 items:['vitd','mgcit','omega3','creat','b12']},
{n:'Sleep',d:'Sleep-onset and depth support. Low-dose melatonin for timing, not sedation.',items:['mggly','glycine','melat','apige','thean']},
{n:'Cognition & focus',d:'Chronic-dosed cognitive support plus the acute stack. Bacopa needs 8–12 weeks.',items:['lthecaff','bacopa','citicol','creat','omega3']},
{n:'Stress & resilience',d:'HPA-axis and calming support. Ashwagandha is the workhorse — respect the liver and thyroid cautions.',items:['ashwa','thean','mggly','rhodi']},
{n:'Training & performance',d:'The short list of ergogenics with real human evidence behind them.',items:['creat','balan','citrul','caff','omega3']},
{n:'Metabolic',d:'Glucose and lipid support. Berberine has drug-level effects — screen it against your medications.',items:['berber','ala','omega3','psyll','mgcit']},
{n:'Longevity',d:'The current popular longevity stack. Note how much of it sits at evidence tier 2.',items:['nmn','tmg','urolith','coq10','spermi','glycine']},
{n:'Joint & connective tissue',d:'For tendon and joint loading. Collagen timed about an hour before loading.',items:['collag','vitc','boswel','curcu','omega3']},
{n:'Immune',d:'Short-course support at symptom onset rather than year-round dosing.',items:['vitd','zinc','vitc','elder','selen']}
];
export function renderProto(){
  $('#protoList').innerHTML=PROTO.map((p,i)=>{
    const items=p.items.map(libOf).filter(Boolean);
    const ev=(items.reduce((a,x)=>a+x.e,0)/items.length).toFixed(1);
    return '<div class="panel" style="margin:0"><h3 style="text-transform:none;font-size:14.5px;color:var(--ink)">'+esc(p.n)+'</h3>'+
    '<div style="font-size:12.5px;color:var(--ink2);margin-bottom:10px;line-height:1.5">'+esc(p.d)+'</div>'+
    '<div style="display:flex;flex-direction:column;gap:4px;margin-bottom:12px">'+items.map(x=>
      '<div class="row" style="font-size:12px"><span style="color:var(--ink2)">'+esc(x.n)+'</span><span class="sp"></span>'+
      '<span class="ev">'+[1,2,3,4,5].map(k=>'<i class="'+(k<=x.e?'on':'')+'"></i>').join('')+'</span></div>').join('')+'</div>'+
    '<div class="row"><span class="tag acc">avg evidence '+ev+'/5</span><span class="sp"></span>'+
    '<button class="btn sm" onclick="loadProto('+i+')">Load into stack</button></div></div>'}).join('');
}
export function loadProto(i){
  const p=PROTO[i];let added=0;
  const before=S.stack.length;
  for(const id of p.items){ if(active().some(x=>x.ref===id))continue; const l=libOf(id); if(!l)continue;
    S.stack.push({id:uid(),ref:id,name:l.n,cat:l.c,dose:l.d.split(/[;(]/)[0].trim(),food:l.f,
      slots:[slotGuess(l.t)],freq:{t:'daily'},start:today(),note:l.u,cost:'',tags:[],archived:false}); added++; }
  save();render();toast(added?'Added '+added+' compound'+(added>1?'s':'')+' — review doses and check Interactions':'All of these are already in your stack');
  if(added)go('stack');
  emit('ProtocolLoaded',{name:p.n,items:S.stack.slice(before)});
}

/* ---------------------------- SETTINGS ---------------------------- */
/** Merges what were three layered versions in the original (base profile
 *  form, date-of-birth/mission fields, sound & adaptive-accent toggles)
 *  into one function, in the same order they used to run. */
export function renderSet(){
  $('#profForm').innerHTML='<div class="field"><label>Name (for the print sheet)</label><input type="text" id="p_name" value="'+esc(S.profile.name||'')+'" onchange="S.profile.name=this.value;save()"></div>'+
   '<div class="field"><label>Currency symbol</label><input type="text" id="p_cur" value="'+esc(S.profile.cur||'$')+'" onchange="S.profile.cur=this.value;save();render()" style="width:80px"></div>'+
   '<div class="field"><label>Conditions, allergies, notes for your clinician</label><textarea id="p_note" onchange="S.profile.note=this.value;save()" placeholder="Diagnoses, allergies, pregnancy status, kidney or liver issues — anything a pharmacist reviewing your stack needs to know.">'+esc(S.profile.note||'')+'</textarea></div>';
  $('#slotForm').innerHTML='<div class="grid g3">'+SLOTS.map(s=>
   '<div class="field"><label>'+s.n+'</label><input type="text" value="'+esc(S.slots[s.k]||'')+'" onchange="S.slots[\''+s.k+'\']=this.value;save();render()" placeholder="07:30"></div>').join('')+'</div>';

  const M=S.mission=S.mission||missionDefault();
  const el=$('#profForm'); if(!el)return;
  el.insertAdjacentHTML('beforeend',
   '<div class="grid g2" style="gap:0 14px"><div class="field"><label>Date of birth</label>'+
   '<input type="date" value="'+esc(S.profile.dob||'')+'" onchange="S.profile.dob=this.value;save();render()"></div>'+
   '<div class="field"><label>Sex (for reference ranges)</label><select onchange="S.profile.sex=this.value;save();render()">'+
   '<option value="m"'+((S.profile.sex||'m')==='m'?' selected':'')+'>Male</option>'+
   '<option value="f"'+(S.profile.sex==='f'?' selected':'')+'>Female</option></select></div></div>'+
   '<div class="hint">Date of birth is only used locally to compute biological age.</div>');
  const mel=$('#missionForm'); if(!mel)return;
  mel.innerHTML='<div class="field"><label>Mission statement</label>'+
    '<input type="text" value="'+esc(M.statement||'')+'" onchange="S.mission.statement=this.value;save();render()"></div>'+
    '<div class="field"><label>Monthly revenue target (optional)</label>'+
    '<input type="number" value="'+esc(M.revTarget||'')+'" placeholder="100000" onchange="S.mission.revTarget=this.value;save();render()"></div>'+
    '<div class="lbl2" style="margin-top:16px">Milestones</div>'+
    M.milestones.map((ms,i)=>'<div class="row" style="margin-bottom:8px">'+
      '<input type="text" value="'+esc(ms.n)+'" onchange="S.mission.milestones['+i+'].n=this.value;save();render()" style="flex:2;min-width:150px">'+
      '<input type="number" step="0.1" value="'+esc(ms.target)+'" onchange="S.mission.milestones['+i+'].target=+this.value;save();render()" style="width:90px">'+
      '<select onchange="S.mission.milestones['+i+'].dir=this.value;save();render()" style="width:100px">'+
      '<option value="below"'+(ms.dir==='below'?' selected':'')+'>at or below</option>'+
      '<option value="above"'+(ms.dir==='above'?' selected':'')+'>at or above</option></select>'+
      '<button class="btn sm dgr" aria-label="Delete milestone" onclick="S.mission.milestones.splice('+i+',1);save();render()">'+ico('trash')+'</button></div>').join('')+
    '<button class="btn sm" onclick="S.mission.milestones.push({k:\'m\'+Date.now(),n:\'New milestone\',met:\'sleepH\',target:8,dir:\'above\'});save();render()">'+ico('plus')+'Add milestone</button>'+
    '<div class="hint">Milestones read from your biomarkers and metrics automatically — a milestone named after a lab marker or metric key will track itself.</div>';

  el.insertAdjacentHTML('beforeend',
   '<div class="lbl2" style="margin-top:18px">Feel</div>'+
   '<div class="row" style="gap:8px">'+
   '<span class="pill'+(S.profile.sound!==0?' on':'')+'" onclick="S.profile.sound=S.profile.sound===0?1:0;save();sfx(\'toggle\');render()">Sound</span>'+
   '<span class="pill'+(S.profile.adaptive!==0?' on':'')+'" onclick="S.profile.adaptive=S.profile.adaptive===0?1:0;save();adaptTheme();render()">Adaptive accent</span>'+
   '<span class="pill" onclick="celebrate(\'Preview\',\'Achievement unlocked\',\'This is what it feels like\')">Test celebration</span>'+
   '</div><div class="hint">Sounds are synthesized in the browser — no files, no network. Adaptive accent shifts the palette with time of day and your energy state.</div>');

  renderImportPanel();
  renderPgxForm();
}
export function exportJSON(){
  const blob=new Blob([JSON.stringify(S,null,2)],{type:'application/json'});
  dl(blob,'health-os-backup-'+today()+'.json');toast('Exported')}
export function exportCSV(){
  const h=['Name','Category','Dose','Slots','Food','Frequency','Started','Monthly cost','Notes'];
  const rows=S.stack.filter(x=>!x.archived).map(x=>[x.name,(CATS[x.cat]||{n:x.cat}).n,x.dose,(x.slots||[]).join(' + '),x.food,freqLabel(x),x.start,x.cost,x.note]);
  const csv=[h,...rows].map(r=>r.map(c=>'"'+String(c==null?'':c).replace(/"/g,'""')+'"').join(',')).join('\n');
  dl(new Blob([csv],{type:'text/csv'}),'my-stack-'+today()+'.csv');toast('Exported')}
export function dl(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
export function doImport(f){const r=new FileReader();
  r.onload=()=>{try{const p=JSON.parse(r.result);
    if(!p.stack)throw 0; replaceStore(Object.assign(clone(DEFAULT),p));save();render();toast('Imported '+S.stack.length+' compounds')}
    catch(e){toast('That file could not be read as a Health OS backup')}};
  r.readAsText(f)}
/** Adds a one-time "seen.printed" flag on top of the base implementation. */
export function printSheet(){
  S.seen=S.seen||{};S.seen.printed=1;save();
  const flags=computeFlags(),d=new Date();
  const w=window.open('','_blank','width=900,height=1000');
  if(!w){toast('Allow pop-ups to open the print sheet');return}
  const rows=active().map(x=>'<tr><td><b>'+esc(x.name)+'</b><br><small>'+esc((CATS[x.cat]||{n:x.cat}).n)+'</small></td><td>'+esc(x.dose||'—')+'</td><td>'+
    (x.slots||[]).map(s=>(SLOTS.find(y=>y.k===s)||{n:s}).n).join(', ')+'</td><td>'+freqLabel(x)+'</td><td>'+esc(x.note||'')+'</td></tr>').join('');
  w.document.write('<!DOCTYPE html><html><head><title>Stack sheet — '+today()+'</title><style>'+
    'body{font:12px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111;max-width:800px;margin:28px auto;padding:0 20px}'+
    'h1{font-size:19px;margin:0 0 2px}h2{font-size:13px;margin:22px 0 7px;text-transform:uppercase;letter-spacing:.06em;color:#555;border-bottom:1px solid #ddd;padding-bottom:4px}'+
    'table{width:100%;border-collapse:collapse;font-size:11.5px}th{text-align:left;background:#f4f4f4;padding:6px;border:1px solid #ddd;font-size:10px;text-transform:uppercase}'+
    'td{padding:6px;border:1px solid #ddd;vertical-align:top}small{color:#777}'+
    '.f{border-left:3px solid #c00;padding:7px 10px;margin-bottom:7px;background:#fff6f6;font-size:11.5px}'+
    '.f.h{border-color:#e07000;background:#fff9f0}.f.m{border-color:#b8860b;background:#fffdf0}.f.l{border-color:#3b82f6;background:#f5f9ff}'+
    '.note{background:#f7f7f7;padding:10px;font-size:11px;border-radius:4px;margin-top:20px;color:#444}</style></head><body>'+
    '<h1>Supplement &amp; medication list'+(S.profile.name?' — '+esc(S.profile.name):'')+'</h1>'+
    '<div style="color:#666;font-size:11px">Generated '+d.toLocaleString()+' · '+active().length+' active compounds</div>'+
    (S.profile.note?'<h2>Notes for the clinician</h2><div style="font-size:11.5px">'+esc(S.profile.note)+'</div>':'')+
    '<h2>Everything I currently take</h2><table><thead><tr><th style="width:24%">Compound</th><th style="width:15%">Dose</th><th style="width:16%">When</th><th style="width:15%">Frequency</th><th>Purpose / notes</th></tr></thead><tbody>'+
    (rows||'<tr><td colspan="5">Nothing recorded</td></tr>')+'</tbody></table>'+
    (flags.length?'<h2>Automated flags to review ('+flags.length+')</h2>'+flags.map(f=>
      '<div class="f '+(f.s==='crit'?'':f.s==='high'?'h':f.s==='mod'?'m':'l')+'"><b>'+SEV[f.s].n+' — '+esc(f.pair?f.pair.join(' + '):f.t)+'</b>'+
      (f.pair?': '+esc(f.t):'')+'<br>'+esc(f.d)+'</div>').join(''):'')+
    '<div class="note"><b>Please note:</b> this list was generated by a personal tracking tool. The flags come from an automated mechanism-based rule set that is not exhaustive, is not individualised to this person\'s labs, organ function or history, and may include false positives. It is provided to support a clinical conversation, not to replace one.</div>'+
    '</body></html>');
  w.document.close();setTimeout(()=>w.print(),350);
}
/* ---------------------------- MODAL ---------------------------- */
/** `cls==='wide'` toggles the wider monograph layout — added on top of the
 *  original single-width modal. Also traps Tab inside the modal and returns
 *  focus to whatever triggered it on close, since the modal is rendered via
 *  raw innerHTML and would otherwise leave keyboard focus stranded. */
let modalLastFocus=null;
const FOCUSABLE='button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
function trapModalTab(e){
  if(e.key!=='Tab')return;
  const m=$('#modal'),els=m.querySelectorAll(FOCUSABLE);
  if(!els.length)return;
  const first=els[0],last=els[els.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
}
export function modal(html,cls){
  modalLastFocus=document.activeElement;
  $('#modal').innerHTML=html;$('#mask').classList.add('on');document.body.style.overflow='hidden';
  const m=$('#modal');
  m.classList.toggle('wide',cls==='wide');
  document.removeEventListener('keydown',trapModalTab);
  document.addEventListener('keydown',trapModalTab);
  const first=m.querySelector(FOCUSABLE);
  (first||m).focus();
}
export function closeModal(){$('#mask').classList.remove('on');document.body.style.overflow='';
  document.removeEventListener('keydown',trapModalTab);
  if(modalLastFocus&&modalLastFocus.focus){modalLastFocus.focus();modalLastFocus=null}}

export function runPair(){
  const a=libOf($('#c_a').value),b=libOf($('#c_b').value);
  if(a.i===b.i){$('#c_out').innerHTML='<div class="empty">Pick two different compounds.</div>';return}
  const mk=x=>({id:'p_'+x.i,name:x.n,cat:x.c,ref:x.i,tags:[],slots:['am'],freq:{t:'daily'}});
  const f=computeFlags([mk(a),mk(b)]).filter(x=>x.pair);
  $('#c_out').innerHTML='<h3 style="font-size:13px;color:var(--ink2);text-transform:uppercase;letter-spacing:.04em">'+esc(a.n)+' + '+esc(b.n)+'</h3>'+
    (f.length?f.map(x=>ixCard(x)).join(''):'<div class="empty">No encoded rule matches this pair.<div style="font-size:11px;margin-top:6px">That is an absence of information, not evidence of safety.</div></div>');
}

/* --- calendar navigation --- */
export function calShift(n){UI.calMonth=new Date(UI.calMonth.getFullYear(),UI.calMonth.getMonth()+n,1);renderCal()}

/* --- dose check-off with ripple + confetti-free celebration --- */
export function hitDose(el,date,key){
  const wasOff=!el.classList.contains('on');
  if(wasOff&&!RM){el.classList.remove('burst');void el.offsetWidth;el.classList.add('burst')}
  toggleDose(date,key);
  const ds=dosesFor(date).filter(x=>(x.it.freq||{}).t!=='prn'),t=taken(date);
  const all=ds.length&&ds.every(x=>t.includes(x.key));
  render(); if(all&&wasOff){flash('#s-doses');toast('Every dose logged for '+(date===today()?'today':date))}
}
