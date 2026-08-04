/* ==========================================================================
   ═══ BIOMEDICAL INTELLIGENCE ENGINE ═══
   The library stops being documents and becomes a reasoning surface.
   ========================================================================== */
import { S, active, libOf, today, addDays, save } from '../state/store.js';
import { LIB } from '../data/library.js';
import { RULES, PAIRS } from '../data/rules.js';
import { emit, evLog, eventsOfType } from '../state/events.js';
import { factNow, factTimeline } from '../state/facts.js';
import { METRICS, lastMet, KNODES, KCOMPOUND } from './goal-layer.js';
import { computeFlags, tagsOf } from './interactions.js';
import { graphReach } from './knowledge-graph-reasoning.js';
import { FSM } from './fsm.js';
import { causalEffects } from './causal.js';
import { hypotheses } from './hypothesis.js';

/* ── SEMANTIC INDEX ────────────────────────────────────────────────────
   Concepts, not keywords. "Energy" resolves to mitochondria, thyroid,
   iron, sleep, VO2max, ATP and everything attached to them.              */
export const CONCEPTS={
 energy:{n:'Energy',terms:['fatigue','tired','atp','vitality','stamina','drive'],
   tags:['thyroid_med','glucose_down','stimulant'],nodes:['mito','fatox','hpt','endurance','nad'],
   metrics:['sleepH','vo2','hrv'],labs:['TSH','Ferritin','25(OH)D','B12','HbA1c']},
 executive:{n:'Executive function',terms:['focus','attention','adhd','working memory','planning','initiation','concentration'],
   tags:['stimulant','dopa','cholinergic','ache_inh','anticholinergic'],nodes:['d1d2','nachr','machr','focus','plasticity'],
   metrics:['deepWork','stress'],labs:['Ferritin','TSH']},
 sleep:{n:'Sleep',terms:['insomnia','circadian','melatonin','deep sleep','rem','wake'],
   tags:['sedative','gaba','stimulant'],nodes:['sleepq','hpa'],metrics:['sleepH','caffLast','sunlight'],labs:[]},
 thyroid:{n:'Thyroid',terms:['tsh','t3','t4','hypothyroid','hashimoto','levothyroxine','rai','thyroidectomy'],
   tags:['thyroid_med','thyroid_abs','thyroid_slow','antithyroid'],nodes:['hpt'],metrics:[],labs:['TSH','Free T4','Free T3']},
 recovery:{n:'Recovery',terms:['hrv','overtraining','deload','parasympathetic','rest'],
   tags:['sedative'],nodes:['sleepq','hpa'],metrics:['hrv','rhr','trainMin','trainRPE'],labs:['hs-CRP']},
 longevity:{n:'Longevity',terms:['healthspan','ageing','aging','senescence','autophagy','lifespan'],
   tags:['gh_axis','igf1'],nodes:['mtor','autophagy','sirt','nad','longevity'],metrics:['vo2','bodyfat'],labs:['hs-CRP','HbA1c','LDL']},
 mitochondria:{n:'Mitochondria',terms:['atp','oxidative phosphorylation','pgc1a','biogenesis','coq10'],
   tags:[],nodes:['mito','pgc1a','ampk','fatox'],metrics:['vo2'],labs:[]},
 inflammation:{n:'Inflammation',terms:['crp','cytokine','nfkb','inflammatory'],
   tags:['nsaid','immunosup','immunostim'],nodes:['nfkb','nrf2'],metrics:[],labs:['hs-CRP']},
 hormones:{n:'Hormones',terms:['testosterone','estrogen','cortisol','oestrogen','androgen'],
   tags:['androgenic','estrogenic'],nodes:['hpg','hpa','igf'],metrics:[],labs:['Total testosterone','Estradiol','DHEA-S']},
 metabolic:{n:'Metabolic health',terms:['insulin','glucose','hba1c','diabetes','fat loss','ketosis'],
   tags:['glucose_down','glucose_up','hyperglyc_rx','insulin_rx','statin'],nodes:['insulin','ampk','pparg','fatox'],
   metrics:['bodyfat','weight'],labs:['HbA1c','Fasting glucose','LDL','Triglycerides']},
 safety:{n:'Safety & interactions',terms:['interaction','contraindication','toxicity','side effect','risk'],
   tags:['hepato','nephro','qt','bleed','anticoag','teratogen'],nodes:[],metrics:[],labs:['ALT','AST','Creatinine']},
 mood:{n:'Mood & stress',terms:['depression','anxiety','cortisol','serotonin','burnout'],
   tags:['sero_strong','sero_mod','maoi','gaba'],nodes:['hpa','bdnf'],metrics:['stress'],labs:[]}
};
export function semanticSearch(q){
  q=(q||'').trim().toLowerCase(); if(!q)return null;
  const hits=Object.keys(CONCEPTS).filter(k=>{const c=CONCEPTS[k];
    return k.includes(q)||c.n.toLowerCase().includes(q)||c.terms.some(t=>t.includes(q)||q.includes(t))});
  const direct=LIB.filter(x=>(x.n+' '+x.a).toLowerCase().includes(q));
  if(!hits.length)return{q,concept:null,direct,compounds:direct,nodes:[],metrics:[],labs:[],journal:[],via:'literal'};
  const c=CONCEPTS[hits[0]];
  const byTag=LIB.filter(x=>x.tg.some(t=>c.tags.includes(t)));
  const byNode=LIB.filter(x=>KCOMPOUND[x.i]&&KCOMPOUND[x.i].some(n=>c.nodes.includes(n)));
  const byText=LIB.filter(x=>{const s=(x.u+' '+x.m).toLowerCase();
    return c.terms.some(t=>s.includes(t))||s.includes(hits[0])});
  const compounds=[...new Set([...direct,...byNode,...byTag,...byText])].slice(0,40);
  const journal=Object.keys(S.log||{}).filter(d=>{const n=(S.log[d].notes||'').toLowerCase();
    return n&&(n.includes(q)||c.terms.some(t=>n.includes(t)))}).slice(-8)
    .map(d=>({d,note:S.log[d].notes}));
  const labs=(c.labs||[]).map(k=>({k,f:factNow(k)})).filter(x=>x.f);
  const metrics=(c.metrics||[]).map(k=>({k,n:(METRICS.find(m=>m.k===k)||{}).n||k,v:lastMet(k)})).filter(x=>x.v);
  return{q,concept:{k:hits[0],...c},direct,compounds,
    nodes:(c.nodes||[]).map(n=>({k:n,...KNODES[n]})).filter(x=>x.n),
    metrics,labs,journal,via:'semantic',
    related:Object.keys(CONCEPTS).filter(k=>k!==hits[0]&&
      (CONCEPTS[k].nodes.some(n=>c.nodes.includes(n))||CONCEPTS[k].tags.some(t=>c.tags.includes(t))))
      .slice(0,5).map(k=>({k,n:CONCEPTS[k].n}))}}

/* ── KNOWLEDGE COMPLETENESS ────────────────────────────────────────────
   How much is actually known about this compound, per dimension.        */
export function completeness(id){
  const l=libOf(id); if(!l)return null;
  const mech=Math.min(100,(l.m||'').length/2.4);
  const evid=l.e*20;
  const human=l.e>=4?92:l.e===3?68:l.e===2?36:8;
  const safety=Math.min(100,(l.w||'').length/4.6);
  const unknown=l.un?Math.min(100,(l.un||'').length/1.6):(l.e<=2?85:35);
  const pathways=(KCOMPOUND[id]||[]).length;
  const interactions=RULES.filter(r=>l.tg.includes(r.a)||l.tg.includes(r.b)).length+
    PAIRS.filter(p=>p.x===id||p.y===id||(p.ytag&&l.tg.includes(p.ytag))).length;
  const personal=(function(){const notes=(S.libNotes||{})[id];
    const inStack=active().some(x=>x.ref===id);
    const hist=eventsOfType('CompoundAdded').some(e=>e.p.ref===id);
    return (notes&&notes.notes?40:0)+(notes&&notes.experience?30:0)+(inStack?20:0)+(hist?10:0)})();
  const dims=[
    {k:'mech',n:'Mechanism',v:Math.round(mech)},
    {k:'evid',n:'Evidence strength',v:evid},
    {k:'human',n:'Human data',v:human},
    {k:'safety',n:'Safety characterised',v:Math.round(safety)},
    {k:'path',n:'Pathways mapped',v:Math.min(100,pathways*30)},
    {k:'ix',n:'Interactions screened',v:Math.min(100,interactions*11)},
    {k:'personal',n:'Your own data',v:personal}
  ];
  const overall=Math.round(dims.reduce((a,b)=>a+b.v,0)/dims.length);
  const gaps=dims.filter(d=>d.v<45).map(d=>d.n);
  return{dims,overall,unknownScore:Math.round(unknown),gaps,
    verdict:overall>=75?'Well characterised':overall>=50?'Partially characterised':
      overall>=30?'Thinly characterised':'Largely unknown'}}

/* ── CONTRADICTION ENGINE ──────────────────────────────────────────────
   Conflicts inside the literature, and conflicts between the literature
   and your own recorded experience.                                      */
export const KNOWN_CONFLICTS=[
 {id:'cardar',a:'Dramatic endurance and fat-oxidation gains in rodents',
  b:'No completed human efficacy trial exists; development was halted',
  reasons:['Species difference in PPARδ expression','Rodent doses far exceed anything used by people',
    'Human trials were stopped on safety grounds before efficacy could be established'],
  weight:'The animal data is real; the human claim is an extrapolation.'},
 {id:'nmn',a:'Reliably raises blood NAD+ in human trials',
  b:'Clinical outcome benefits have been small and inconsistent',
  reasons:['Raising a biomarker is not the same as changing a clinical outcome',
    'Trials were short relative to an ageing endpoint','Healthy young participants have little headroom'],
  weight:'Biomarker movement is well established. Benefit is not.'},
 {id:'resver',a:'Sirtuin activation and lifespan extension in model organisms',
  b:'Human trials largely negative; one trial showed blunted training adaptation',
  reasons:['The original sirtuin assay was later shown to be an artefact of the fluorophore used',
    'Poor oral bioavailability','Antioxidant load may interfere with exercise-induced signalling'],
  weight:'The mechanism story outran the human evidence by a wide margin.'},
 {id:'saw',a:'Widely used for benign prostatic hyperplasia with positive early trials',
  b:'Large well-controlled trials found no benefit over placebo',
  reasons:['Early trials were small and poorly blinded','Extract standardisation varies enormously',
    'Placebo response in urinary symptoms is unusually large'],
  weight:'The larger and better-controlled the trial, the smaller the effect.'},
 {id:'tribu',a:'Marketed as a testosterone booster',
  b:'Human studies consistently show no change in testosterone',
  reasons:['Libido effects are real and get conflated with hormonal effects',
    'Animal data does not translate','Marketing predates the evidence'],
  weight:'Libido and testosterone are not the same endpoint.'},
 {id:'bcaa',a:'BCAAs promoted for muscle protein synthesis',
  b:'Full essential amino acids clearly outperform BCAAs alone',
  reasons:['You cannot build protein from three of twenty amino acids',
    'Early studies used protein-deficient baselines'],weight:'Mechanistically settled.'},
 {id:'ashwa',a:'Consistent cortisol and anxiety reduction in trials',
  b:'Repeated case reports of drug-induced liver injury',
  reasons:['Efficacy and hepatotoxicity are separate questions',
    'Injury appears idiosyncratic rather than dose-dependent','Extract quality varies'],
  weight:'Both are true simultaneously. Efficacy does not cancel the liver signal.'},
 {id:'melat',a:'Sold and used in 3–10 mg doses',
  b:'Physiological dosing is roughly 0.3–1 mg, and timing matters more than dose',
  reasons:['Higher doses are not more effective and cause grogginess',
    'It is a chronobiotic, not a sedative','Commercial dosing was never derived from physiology'],
  weight:'The market and the evidence disagree about dose.'}
];
export function contradictions(id){
  const out=[];
  KNOWN_CONFLICTS.filter(c=>c.id===id).forEach(c=>out.push({...c,kind:'literature'}));
  // literature vs your own experiments
  (S.knowledge||[]).forEach(k=>{
    const l=libOf(id); if(!l)return;
    if(k.claim&&k.claim.toLowerCase().includes((l.n||'').toLowerCase())&&k.outcome==='not supported')
      out.push({kind:'personal',a:'Library expects: '+l.u,b:'Your n-of-1 experiment did not support it',
        reasons:['Single-subject experiments are underpowered for small effects',
          'You may not be in the responding subgroup','Adherence or measurement noise'],
        weight:'Your own data outranks a population average for you specifically — but only if the experiment was well run.'})});
  // evidence tier vs how prominently it sits in your stack
  const l=libOf(id),inStack=active().find(x=>x.ref===id);
  if(l&&inStack&&l.e<=2)out.push({kind:'stack',a:'You are taking this daily',
    b:'Evidence tier '+l.e+'/5 — preclinical, anecdotal or essentially absent human data',
    reasons:['Plausible mechanism is not evidence of effect','You may be an early adopter rather than wrong',
      'The cost may be low enough that the bet is rational'],
    weight:'Worth naming explicitly: this is a bet, not a conclusion.'});
  return out}

/* ── QUESTION ENGINE ───────────────────────────────────────────────── */
export function questionsFor(id){
  const l=libOf(id); if(!l)return[];
  const Q=[],nodes=KCOMPOUND[id]||[];
  const reach=nodes.length?graphReach(nodes[0],3):[];
  if(reach.some(r=>r.id==='focus'||r.id==='plasticity'))
    Q.push({q:'Could '+l.n+' affect executive function?',
      a:'It touches '+reach.filter(r=>['focus','plasticity','memory'].includes(r.id)).map(r=>r.node.n).join(' and ')+
        ' within '+Math.min(...reach.filter(r=>['focus','plasticity','memory'].includes(r.id)).map(r=>r.d))+
        ' steps in the pathway graph. Plausible, unproven.'});
  if(reach.some(r=>r.id==='bdnf'))Q.push({q:'Does it raise BDNF?',
    a:'It connects to BDNF through the pathway graph. Whether that translates to a measurable human effect is a separate question the library cannot answer.'});
  if(l.tg.some(t=>['thyroid_med','thyroid_slow','thyroid_abs','antithyroid'].includes(t)))
    Q.push({q:'Does thyroid status change how this behaves?',a:'Yes — this compound interacts with thyroid function or absorption directly. Given your history that is a first-order concern.'});
  else Q.push({q:'Does thyroid status matter here?',
    a:'No direct thyroid mechanism is recorded. Indirectly, thyroid status changes metabolic rate and therefore clearance of many compounds.'});
  if(l.e<=2)Q.push({q:'How would I know if it is working?',
    a:'Define the outcome and the window before you start. At evidence tier '+l.e+' there is no established effect size to expect, so an n-of-1 experiment is the only honest test.'});
  if(l.tg.includes('cyp3a4_sub')||l.tg.includes('cyp3a4_inh'))
    Q.push({q:'What else does this change the levels of?',a:'It participates in CYP3A4 metabolism, which handles a large share of prescription drugs. Check every prescription against it.'});
  const sim=LIB.filter(x=>x.i!==id&&x.c===l.c&&x.tg.some(t=>l.tg.includes(t))).slice(0,3);
  if(sim.length)Q.push({q:'What is the closest alternative?',
    a:sim.map(s=>s.n+' (tier '+s.e+')').join(', ')+' share mechanisms with it.'});
  if(active().some(x=>x.ref===id))Q.push({q:'Is it doing anything for me specifically?',
    a:'You are taking it. Nothing in your own data has tested it yet — the experiment engine can design that.'});
  return Q}

/* ── RESEARCH GAP DETECTOR ─────────────────────────────────────────── */
export function researchGaps(id){
  const l=libOf(id),c=completeness(id); if(!l)return null;
  const G={known:[],unknown:[],contradictory:[],weak:[],needsHuman:[]};
  G.known.push('Mechanism: '+(l.m||'').split('.')[0]+'.');
  if(l.e>=4)G.known.push('Human randomised evidence exists for the primary use.');
  if(KCOMPOUND[id])G.known.push('Mapped to '+KCOMPOUND[id].length+' molecular target(s) in the pathway graph.');
  if(l.e<=2)G.needsHuman.push('No adequate human trials for the primary claimed effect.');
  if(l.e<=3)G.weak.push('Evidence tier '+l.e+'/5 — effect size and reliability are both uncertain.');
  if(l.un)G.unknown.push(l.un);
  if(!l.lab)G.unknown.push('No biomarker is defined to track whether it is working.');
  if(c.dims.find(d=>d.k==='ix').v<40)G.unknown.push('Interaction profile is thinly screened in this library.');
  if(c.dims.find(d=>d.k==='personal').v<30)G.unknown.push('You have no personal data on it.');
  contradictions(id).forEach(x=>G.contradictory.push(x.a+' versus '+x.b));
  if(l.c==='peptide')G.needsHuman.push('Sold without approval; purity, dose and long-term safety are all unverified.');
  return G}

/* ── PERSONAL KNOWLEDGE LAYER ──────────────────────────────────────── */
export function libNotes(id){S.libNotes=S.libNotes||{};return S.libNotes[id]||{notes:'',experience:'',rating:null}}
export function setLibNote(id,field,v){S.libNotes=S.libNotes||{};
  S.libNotes[id]=S.libNotes[id]||{notes:'',experience:'',rating:null};
  S.libNotes[id][field]=v;save()}
export function personalRefs(id){
  const l=libOf(id); if(!l)return{journal:[],labs:[],events:[],periods:[]};
  const nm=l.n.toLowerCase().split(/[ (]/)[0];
  const journal=Object.keys(S.log||{}).filter(d=>(S.log[d].notes||'').toLowerCase().includes(nm))
    .sort().slice(-6).map(d=>({d,note:S.log[d].notes}));
  const labs=(l.lab||[]).filter(k=>k&&k!=='—').map(k=>({k,f:factNow(k),tl:factTimeline(k)})).filter(x=>x.f);
  const events=evLog().filter(e=>e.p&&(e.p.ref===id)).slice(-8);
  const periods=(()=>{const it=S.stack.find(x=>x.ref===id);
    return it?[{from:it.start,to:it.archived?'archived':'current',dose:it.dose}]:[]})();
  return{journal,labs,events,periods}}

/* ── AUTO CROSS-REFERENCES ─────────────────────────────────────────── */
export function crossRefs(id){
  const l=libOf(id); if(!l)return{};
  const nodes=KCOMPOUND[id]||[];
  const sharesPathway=LIB.filter(x=>x.i!==id&&(KCOMPOUND[x.i]||[]).some(n=>nodes.includes(n)));
  const sharesMech=LIB.filter(x=>x.i!==id&&x.tg.length&&x.tg.filter(t=>l.tg.includes(t)).length>=2);
  const opposes=LIB.filter(x=>{if(x.i===id)return false;
    const pairs=[['sero_strong','maoi'],['cholinergic','anticholinergic'],['glucose_down','glucose_up'],
      ['immunosup','immunostim'],['dopa','dopa_block'],['bp_up','bp_down'],['anticoag','vit_k'],['thyroid_med','antithyroid']];
    return pairs.some(([a,b])=>(l.tg.includes(a)&&x.tg.includes(b))||(l.tg.includes(b)&&x.tg.includes(a)))});
  const interacts=(()=>{const me={id:'__x',ref:id,name:l.n,cat:l.c,tags:[],slots:['am'],freq:{t:'daily'}};
    return active().map(o=>{const f=computeFlags([me,o]).filter(x=>x.pair);
      return f.length?{o,flags:f}:null}).filter(Boolean)})();
  return{pathways:nodes.map(n=>({k:n,...KNODES[n]})),
    sharesPathway:sharesPathway.slice(0,8),sharesMech:sharesMech.slice(0,8),
    opposes:opposes.slice(0,6),interacts,
    downstream:nodes.length?graphReach(nodes[0],3).slice(0,10):[]}}

/* ── ACTIVE KNOWLEDGE ENGINE ───────────────────────────────────────────
   Runs unprompted and reports what it found today.                       */
export function discoveries(){
  const D=[];
  const stack=active();
  // 1. shared pathways inside your own stack
  const byNode={};
  stack.forEach(x=>{if(!x.ref)return;(KCOMPOUND[x.ref]||[]).forEach(n=>(byNode[n]=byNode[n]||[]).push(x.name))});
  Object.keys(byNode).filter(n=>byNode[n].length>=3).forEach(n=>
    D.push({k:'pathway',t:byNode[n].length+' compounds in your stack converge on '+KNODES[n].n,
      d:byNode[n].join(', ')+'. Convergence can mean redundancy — or a stronger push on one lever than you intended.',
      act:{label:'Explore '+KNODES[n].n,fn:"kgSel='"+n+"';go('know')"}}));
  // 2. concept overlaps
  const conceptHits={};
  Object.keys(CONCEPTS).forEach(c=>{const cc=CONCEPTS[c];
    const n=stack.filter(x=>x.ref&&((KCOMPOUND[x.ref]||[]).some(z=>cc.nodes.includes(z))||
      tagsOf(x).some(t=>cc.tags.includes(t)))).length;
    if(n>=2)conceptHits[c]=n});
  const ck=Object.keys(conceptHits).sort((a,b)=>conceptHits[b]-conceptHits[a]);
  if(ck.length>=2)D.push({k:'overlap',t:'Your '+CONCEPTS[ck[0]].n.toLowerCase()+' and '+CONCEPTS[ck[1]].n.toLowerCase()+' work overlap',
    d:conceptHits[ck[0]]+' and '+conceptHits[ck[1]]+' compounds respectively, sharing mechanisms. Effects you attribute to one may be coming from the other.',
    act:{label:'Search '+CONCEPTS[ck[0]].n,fn:"libQ='"+ck[0]+"';go('lib');renderLib()"}});
  // 3. contradictions against what you take
  stack.forEach(x=>{if(!x.ref)return;const c=contradictions(x.ref);
    c.filter(y=>y.kind==='literature').slice(0,1).forEach(y=>
      D.push({k:'conflict',t:'Conflicting evidence on '+x.name,
        d:y.a+' — but '+y.b.charAt(0).toLowerCase()+y.b.slice(1)+'.',
        act:{label:'Open '+x.name,fn:"openMono('"+x.ref+"')"}}))});
  // 4. personal data supporting or contradicting published expectations
  const c=causalEffects('energy',120);
  if(c.ok){const top=c.effects[0];
    if(top&&top.sig)D.push({k:'support',t:'Your own data now supports a published finding',
      d:top.n+' shows an adjusted association of '+top.perUnit+' energy points per '+top.unit+
        ' across '+c.n+' days (p='+top.p+'). That matches the direction reported in the literature.',
      act:{label:'See the causal model',fn:"go('causal')"}})}
  // 5. stale knowledge
  const stale=stack.filter(x=>{const l=x.ref?libOf(x.ref):null;
    return l&&l.lab&&l.lab.length&&l.lab[0]!=='—'&&!factNow(l.lab[0])});
  if(stale.length)D.push({k:'gap',t:stale.length+' compound'+(stale.length>1?'s have':' has')+' an untracked biomarker',
    d:stale.slice(0,3).map(x=>x.name+' → '+libOf(x.ref).lab[0]).join('; ')+
      '. You are taking these without measuring the thing they are supposed to move.',
    act:{label:'Open biomarkers',fn:"go('labs')"}});
  // 6. untested hypotheses
  const H=hypotheses();
  if(H.length&&!(S.experiments||[]).some(e=>e.status==='running'))
    D.push({k:'hypothesis',t:'A testable hypothesis is sitting idle',
      d:H[0].t+' — estimated '+H[0].prob+'% likely. One n-of-1 experiment would settle it.',
      act:{label:'Open hypotheses',fn:"go('hypo')"}});
  // 7. state transitions since yesterday
  const trans=eventsOfType('StateTransition',6).filter(e=>e.d>=addDays(today(),-3));
  trans.forEach(e=>D.push({k:'state',t:(FSM[e.p.machine]||{n:e.p.machine}).n+' changed state',
    d:'Moved from '+e.p.from+' to '+e.p.to+' on '+e.d+'.',act:{label:'Open states',fn:"go('engines')"}}));
  // 8. completeness gaps on things you take
  const thin=stack.map(x=>x.ref?{x,c:completeness(x.ref)}:null).filter(Boolean)
    .filter(y=>y.c&&y.c.overall<40);
  if(thin.length)D.push({k:'thin',t:thin.length+' compound'+(thin.length>1?'s are':' is')+' largely uncharacterised',
    d:thin.slice(0,3).map(y=>y.x.name+' ('+y.c.overall+'% characterised)').join(', ')+
      '. That is a statement about the state of the science, not about you.',
    act:{label:'Open '+thin[0].x.name,fn:"openMono('"+thin[0].x.ref+"')"}});
  const key=today();
  S.discoveries=S.discoveries||{};
  if(!S.discoveries[key]){S.discoveries[key]=D.length;
    if(D.length)emit('InsightDiscovered',{n:D.length,kinds:[...new Set(D.map(x=>x.k))]});save()}
  return D}
