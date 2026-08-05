/* ==========================================================================
   LIBRARY: the monograph as an intelligence surface
   Supersedes the original single-view openMono (deleted from today.js) —
   this tabbed version is what the app actually used once the biomedical
   intelligence engine landed; the plain version never ran after that.
   ========================================================================== */
import { UI, esc, $, libOf, active } from '../../state/store.js';
import { CATS, TAGDEF } from '../../data/library.js';
import { EVBASIS, TIMELINE } from '../../state/store.js';
import { completeness, contradictions, questionsFor, researchGaps, crossRefs, libNotes, setLibNote } from '../../engine/knowledge.js';
import { graphReach } from '../../engine/knowledge-graph-reasoning.js';
import { KNODES } from '../../engine/goal-layer.js';
import { bayes } from '../../engine/stats.js';
import { personalRefs } from '../../engine/knowledge.js';
import { ico } from '../icons.js';
import { modal, closeModal, openEdit } from './editor-labs-journal.js';
import { pgxRelevant } from '../../engine/pgx.js';
import { previewIx, ixCard } from './today.js';
import { bars } from './engines.js';
import { kbGet, EVIDENCE_LABEL } from '../../data/knowledge-base.js';

export function openMono(id){
  UI.monoId=id;UI.monoTab='overview';renderMono()}

export function renderMono(){
  const id=UI.monoId,x=libOf(id); if(!x)return;
  const c=completeness(id),g=researchGaps(id),xr=crossRefs(id),
    conf=contradictions(id),Q=questionsFor(id),P=personalRefs(id),N=libNotes(id);
  const inStack=active().find(y=>y.ref===id);
  const tabs=[['overview','Overview'],['mech','Mechanism'],['evidence','Evidence'],['path','Pathways'],
    ['ix','Interactions'],['conflict','Contradictions'+(conf.length?' ('+conf.length+')':'')],
    ['q','Questions'],['gaps','Gaps'],['me','My data']];
  let body='';
  if(UI.monoTab==='overview'){
    body='<dl class="kv">'+
      '<dt>Primary use</dt><dd>'+esc(x.u)+'</dd>'+
      '<dt>Typical range</dt><dd>'+esc(x.d)+'</dd>'+
      '<dt>Timing</dt><dd>'+esc(x.t)+' · '+esc(x.f)+'</dd>'+
      ((x.tl||TIMELINE[x.i])?'<dt>Time to effect</dt><dd>'+esc(x.tl||TIMELINE[x.i])+'</dd>':'')+
      '<dt>Evidence basis</dt><dd>'+esc(EVBASIS[x.e])+'</dd>'+
      '</dl>'+
      '<div class="lbl2" style="margin-top:18px">Knowledge completeness — '+c.verdict.toLowerCase()+' ('+c.overall+'%)</div>'+
      bars(c.dims)+
      (c.gaps.length?'<div class="hint" style="margin-top:10px">Weakest dimensions: '+esc(c.gaps.join(', '))+'.</div>':'')+
      '<div class="disc" style="margin-top:16px"><b>Cautions.</b> '+esc(x.w)+'</div>'+
      pgxNoteHtml(x)+
      kbLinkHtml(x);
  } else if(UI.monoTab==='mech'){
    body='<p class="xwhy">'+esc(x.m)+'</p>';
    const nodes=xr.pathways;
    if(nodes.length){
      body+='<div class="lbl2" style="margin-top:18px">Mechanism chain</div>';
      const start=nodes[0].k;
      const chain=[start,...graphReach(start,3).slice(0,5).map(r=>r.id)];
      body+='<div class="chain">'+chain.map((n,i)=>
        (i?'<span class="chainArrow">'+ico('arrow')+'</span>':'')+
        '<span class="chainNode" style="animation-delay:'+(i*.1)+'s" onclick="UI.kgSel=\''+n+'\';closeModal();go(\'know\')">'+
        esc(KNODES[n]?KNODES[n].n:n)+'</span>').join('')+'</div>';
      body+='<div class="lbl2" style="margin-top:18px">Molecular targets</div><div class="row" style="gap:6px">'+
        nodes.map(n=>'<span class="pill" onclick="UI.kgSel=\''+n.k+'\';closeModal();go(\'know\')">'+esc(n.n)+'</span>').join('')+'</div>';
      body+='<div class="lbl2" style="margin-top:18px">Downstream within 3 steps</div><div class="row" style="gap:6px">'+
        xr.downstream.map(r=>'<span class="tag">'+esc(r.node.n)+' <b>'+r.d+'</b></span>').join('')+'</div>'}
    body+='<div class="lbl2" style="margin-top:18px">Recorded mechanisms</div><div class="row" style="gap:6px">'+
      (x.tg.length?x.tg.map(t=>'<span class="tag">'+esc(TAGDEF[t])+'</span>').join(''):'<span class="hint">none recorded</span>')+'</div>';
  } else if(UI.monoTab==='evidence'){
    const b=bayes(x.e,0,0);
    body='<div class="row" style="margin-bottom:14px"><span class="ev">'+[1,2,3,4,5].map(i=>'<i class="'+(i<=x.e?'on':'')+'"></i>').join('')+'</span>'+
      '<b>'+esc(EVBASIS[x.e])+'</b></div>'+
      '<div class="lbl2">Bayesian prior on this claim</div>'+
      '<div class="drv"><span>Posterior mean</span><span class="sp"></span><b class="num">'+b.mean+'%</b></div>'+
      '<div class="drv"><span>95% credible interval</span><span class="sp"></span><b class="num">'+b.lo+'–'+b.hi+'%</b></div>'+
      '<div class="drv"><span>Beta parameters</span><span class="sp"></span><b class="num">α='+b.a+' β='+b.b+'</b></div>'+
      '<div class="hint" style="margin-top:8px">The prior comes from the published evidence tier. Running an n-of-1 experiment on yourself updates it with real observations.</div>'+
      (x.un?'<div class="lbl2" style="margin-top:18px">Unknowns</div><p class="xwhy">'+esc(x.un)+'</p>':'')+
      (x.lab&&x.lab.length&&x.lab[0]!=='—'?'<div class="lbl2" style="margin-top:18px">Track it with</div><div class="row" style="gap:6px">'+
        x.lab.map(l=>'<span class="tag acc">'+esc(l)+'</span>').join('')+'</div>':'');
  } else if(UI.monoTab==='path'){
    body=(xr.pathways.length?'<div class="lbl2">Acts on</div><div class="row" style="gap:6px;margin-bottom:16px">'+
      xr.pathways.map(n=>'<span class="pill" onclick="UI.kgSel=\''+n.k+'\';closeModal();go(\'know\')">'+esc(n.n)+'</span>').join('')+'</div>'
      :'<div class="hint">No pathway mapping recorded for this compound.</div>')+
      (xr.sharesPathway.length?'<div class="lbl2">Shares a pathway with</div>'+
        xr.sharesPathway.map(o=>'<div class="drv"><span>'+esc(o.n)+'</span><span class="sp"></span>'+
        '<button class="btn sm" onclick="openMono(\''+o.i+'\')">open</button></div>').join(''):'')+
      (xr.sharesMech.length?'<div class="lbl2" style="margin-top:16px">Shares two or more mechanisms with</div>'+
        xr.sharesMech.map(o=>'<div class="drv"><span>'+esc(o.n)+'</span><span class="sp"></span>'+
        '<button class="btn sm" onclick="openMono(\''+o.i+'\')">open</button></div>').join(''):'')+
      (xr.opposes.length?'<div class="lbl2" style="margin-top:16px">Opposing mechanisms</div>'+
        xr.opposes.map(o=>'<div class="drv"><span>'+esc(o.n)+'</span><span class="sp"></span>'+
        '<span class="tag" style="color:var(--high);border-color:var(--high)55">opposes</span></div>').join(''):'');
  } else if(UI.monoTab==='ix'){
    body=xr.interacts.length?xr.interacts.map(o=>
      '<div class="lbl2">'+esc(o.o.name)+'</div>'+o.flags.map(f=>ixCard(f)).join('')).join('')
      :'<div class="empty" style="padding:22px"><b>No flags against your current stack</b>That is an absence of an encoded rule, not a clearance.</div>';
  } else if(UI.monoTab==='conflict'){
    body=conf.length?conf.map(cf=>'<div class="conflict">'+
      '<div class="row" style="margin-bottom:9px"><b>Conflict detected</b><span class="tag">'+esc(cf.kind)+'</span></div>'+
      '<div class="ca">'+esc(cf.a)+'</div><div class="cb">'+esc(cf.b)+'</div>'+
      '<div class="lbl2" style="margin-top:10px">Possible reasons</div><ul class="xlist">'+
      cf.reasons.map(r=>'<li>'+esc(r)+'</li>').join('')+'</ul>'+
      '<div class="hint" style="margin-top:9px"><b style="color:var(--ink)">Where it lands:</b> '+esc(cf.weight)+'</div></div>').join('')
      :'<div class="empty" style="padding:22px"><b>No contradictions recorded</b>Either the evidence is consistent, or the conflict has not been encoded yet.</div>';
  } else if(UI.monoTab==='q'){
    body=Q.length?Q.map(q=>'<div class="qrow"><b>'+esc(q.q)+'</b><div class="qa">'+esc(q.a)+'</div></div>').join('')
      :'<div class="hint">No questions generated.</div>';
    body+='<div class="hint" style="margin-top:12px">Generated from the pathway graph, the evidence tier and what is missing — not written by hand.</div>';
  } else if(UI.monoTab==='gaps'){
    const sec=(t,items,cls)=>items.length?'<div class="lbl2" style="margin-top:14px">'+t+'</div><ul class="xlist'+(cls?' '+cls:'')+'">'+
      items.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ul>':'';
    body=sec('Known',g.known,'ok')+sec('Unknown',g.unknown,'warn')+sec('Contradictory',g.contradictory,'warn')+
      sec('Weak evidence',g.weak,'warn')+sec('Needs human data',g.needsHuman,'warn')+
      '<div class="hint" style="margin-top:14px">This tells you where the science is thin, which is usually more useful than another summary of what is known.</div>';
  } else if(UI.monoTab==='me'){
    body='<div class="field"><label>My notes</label><textarea onchange="setLibNote(\''+id+'\',\'notes\',this.value)" '+
      'placeholder="What you have read, what you are unsure about, what you want to test.">'+esc(N.notes)+'</textarea></div>'+
      '<div class="field"><label>My experience</label><textarea onchange="setLibNote(\''+id+'\',\'experience\',this.value)" '+
      'placeholder="What you actually noticed, and when. Keep this separate from what the literature says.">'+esc(N.experience)+'</textarea></div>'+
      (P.periods.length?'<div class="lbl2">When you took it</div>'+P.periods.map(p=>
        '<div class="drv"><span>'+esc(p.from)+' → '+esc(p.to)+'</span><span class="sp"></span><span class="tag">'+esc(p.dose||'—')+'</span></div>').join(''):'')+
      (P.labs.length?'<div class="lbl2" style="margin-top:16px">Linked biomarkers</div>'+P.labs.map(l=>
        '<div class="drv"><span>'+esc(l.k)+'</span><span class="sp"></span><b class="num">'+l.f.v+'</b>'+
        '<span class="tag">'+l.tl.length+' results</span></div>').join(''):'')+
      (P.journal.length?'<div class="lbl2" style="margin-top:16px">Journal mentions</div>'+P.journal.map(j=>
        '<div class="hint" style="margin:0 0 6px"><b class="num">'+esc(j.d)+'</b> — '+esc(j.note)+'</div>').join(''):'')+
      (P.events.length?'<div class="lbl2" style="margin-top:16px">Event history</div>'+P.events.map(e=>
        '<div class="evrow"><span class="etype">'+esc(e.type)+'</span><span class="sp"></span><span class="num" style="font-size:11px">'+esc(e.d)+'</span></div>').join(''):'')+
      '<div class="hint" style="margin-top:14px">Scientific knowledge and your own observations are kept apart on purpose. One is a population average; the other is you.</div>';
  }
  modal('<div class="row" style="align-items:flex-start"><div style="flex:1">'+
    '<h3>'+esc(x.n)+'</h3><div class="msub">'+(x.a?esc(x.a)+' · ':'')+esc(CATS[x.c].n)+
    ' · evidence '+x.e+'/5 · '+c.overall+'% characterised</div></div>'+
    '<button class="mclose" aria-label="Close" onclick="closeModal()">'+ico('x')+'</button></div>'+
    '<div class="mtabs">'+tabs.map(([k,n])=>'<span class="mtab'+(UI.monoTab===k?' on':'')+
      '" onclick="UI.monoTab=\''+k+'\';renderMono()">'+esc(n)+'</span>').join('')+'</div>'+
    '<div id="monoBody">'+body+'</div>'+
    '<div class="row" style="margin-top:18px">'+
    (inStack?'<button class="btn" onclick="closeModal();openEdit(\''+inStack.id+'\')">'+ico('edit')+'Edit in stack</button>'
            :'<button class="btn pri" onclick="closeModal();openEdit(null,\''+id+'\')">'+ico('plus')+'Add to stack</button>')+
    '<button class="btn" onclick="previewIx(\''+id+'\')">'+ico('shield')+'Screen against stack</button>'+
    '<span class="sp"></span><button class="btn" onclick="closeModal()">Close</button></div>','wide');
}

/** Only shows up if you've filled in the pharmacogenomic profile in
 *  Settings AND this specific compound is tagged as metabolised by an
 *  enzyme you recorded a non-normal status for. Points back at the
 *  cautions above rather than asserting anything new. */
function pgxNoteHtml(x){
  const rel = pgxRelevant(x.tg || []);
  if (!rel.length) return '';
  return '<div class="disc" style="margin-top:12px;background:color-mix(in srgb,var(--violet) 8%,transparent);border-color:color-mix(in srgb,var(--violet) 24%,transparent)">' +
    '<b style="color:var(--violet)">Your genetics.</b> ' +
    rel.map(m => 'You\'ve recorded yourself as a ' + esc(m.statusLabel).toLowerCase() + ' for ' + esc(m.enzyme) +
      ', which ' + esc(m.tagLabel).toLowerCase() + '. See the caution above for what that means — this just tells you it is worth reading closely.').join(' ') +
    '</div>';
}

/** Cross-link into the deep knowledge base when a cited record exists for
 *  this compound. Absent when the sibling knowledge file isn't loaded or
 *  this compound hasn't been researched yet — the monograph never implies
 *  depth that isn't there. */
function kbLinkHtml(x){
  const rec = kbGet(x.i);
  if (!rec) return '';
  const refs = (rec.references || []).length;
  return '<div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap">' +
    '<button class="btn sm" onclick="closeModal();go(\'kb\');kbOpen(\'' + esc(x.i) + '\')">' + ico('grid') + 'Full knowledge record</button>' +
    (rec.evidence && rec.evidence.level ? '<span class="tag">' + esc(EVIDENCE_LABEL[rec.evidence.level] || rec.evidence.level) + '</span>' : '') +
    (refs ? '<span class="tag">' + refs + ' cited reference' + (refs === 1 ? '' : 's') + '</span>' : '') +
    '</div>';
}
