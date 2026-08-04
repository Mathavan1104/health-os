/* ==========================================================================
   STATE STORE
   The persisted app state (S) plus small transient UI-navigation state,
   grouped into one exported object (UI) so it can be safely shared as a
   live reference across modules — including from inline onclick="" HTML,
   which always runs in global scope and needs `window.UI` regardless of
   how the rest of the app is modularised.
   ========================================================================== */
import { LIB } from '../data/library.js';

export const KEY = 'healthos.v1';
export const SLOTS = [{k:'am',n:'Morning'},{k:'mid',n:'Midday'},{k:'pre',n:'Pre-workout'},{k:'pm',n:'Evening'},{k:'bed',n:'Before bed'},{k:'prn',n:'As needed'}];
export const DEFAULT = {v:1,stack:[],log:{},labs:[],profile:{name:'',note:''},
  slots:{am:'07:30',mid:'12:30',pre:'16:30',pm:'18:30',bed:'22:30',prn:''},seen:{}};

export function clone(o){return JSON.parse(JSON.stringify(o))}
export function today(){const d=new Date();return iso(d)}
export function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
export function parseD(s){const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)}
export function addDays(s,n){const d=parseD(s);d.setDate(d.getDate()+n);return iso(d)}
export function daysBetween(a,b){return Math.round((parseD(b)-parseD(a))/864e5)}
export function uid(){return Math.random().toString(36).slice(2,10)}
export function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
export function $(s){return document.querySelector(s)}
export function $$(s){return[...document.querySelectorAll(s)]}
export function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(t._x);t._x=setTimeout(()=>t.classList.remove('on'),2600)}

function load(){try{const r=localStorage.getItem(KEY);if(!r)return clone(DEFAULT);
  const p=JSON.parse(r);return Object.assign(clone(DEFAULT),p);}catch(e){return clone(DEFAULT)}}

export let S = load();

/** Replaces the entire store (import / wipe). A plain `S = x` reassignment
 *  only rebinds the local variable in whichever module runs it, so every
 *  external caller must go through here instead of assigning directly. */
export function replaceStore(next){ S = next; }

export function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){toast('Could not save — storage may be full or blocked')}}
export function libOf(id){return LIB.find(x=>x.i===id)}
export function active(){return S.stack.filter(x=>!x.archived)}
export function has(st,libId){return st.some(x=>x.ref===libId)}
export function cnt(st,cat){return st.filter(x=>x.cat===cat).length}

/** Transient UI-navigation state (not persisted). Kept as one object,
 *  rather than seven loose module-level variables, because it needs to be
 *  writable both from module code and from generated onclick="" HTML that
 *  always executes in global scope — `window.UI.viewDate = ...` works from
 *  anywhere; reassigning an imported `let` binding from outside its owning
 *  module does not. */
export const UI = {
  viewDate: today(),
  curView: 'today',
  libFilter: 'all',
  libQ: '',
  stackFilter: 'all',
  ixFilter: 'all',
  showArchived: false,
  // every one of these below followed the same pattern in the original code:
  // a module-level `let` reassigned from generated onclick="" HTML strings
  sysSel: null,
  calMonth: (()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),1)})(),
  ntSel: null,
  sysmapSel: null,
  kgSel: 'ppard',
  simSel: null,
  simWeeks: 12,
  simOverlay: [],
  cogRun: null,
  causalOutcome: 'energy',
  monoTab: 'overview',
  monoId: null,
  mcDeltas: { sleepH: 0.75, vo2: 4 },
  mcRuns: 20000,
  mcBuilt: false
};

export const EVBASIS = {5:'Multiple human RCTs, meta-analyses, or established clinical use',
 4:'Consistent human randomised trial evidence',
 3:'Human trials exist but are limited, small, or mixed',
 2:'Small or observational human data; mechanism largely preclinical',
 1:'Animal, cell, anecdotal or theoretical only — no reliable human evidence'};
export const TIMELINE = {vitd:'Serum 25(OH)D plateaus in 8–12 weeks; retest then, not sooner',
 b12:'Serum levels rise in days; neurological recovery takes months and may be incomplete',
 iron:'Reticulocytes rise in 1 week, haemoglobin in 4–8 weeks, ferritin stores in 3–6 months',
 creat:'Saturation in ~3 weeks at 5 g/day, or ~1 week with a loading protocol',
 balan:'Requires 4+ weeks of loading; no acute effect whatsoever',
 omega3:'Membrane incorporation and omega-3 index shift over 8–12 weeks',
 bacopa:'Nothing for 4 weeks; measurable memory effects at 8–12 weeks',
 ashwa:'Sleep and stress effects often within 1–2 weeks; cortisol changes by 8 weeks',
 rhodi:'Often same-day or within days',
 berber:'Glucose effects within 2–4 weeks; HbA1c reflects it at 3 months',
 mggly:'Sleep effects within days; tissue repletion over weeks',
 melat:'Same night for phase shifting — timing matters more than dose',
 lions:'Human trials assessed at 8–16 weeks',
 curcu:'Joint symptom trials typically read out at 8–12 weeks',
 collag:'Skin and tendon trials read out at 8–24 weeks',
 nmn:'NAD+ markers rise within 2 weeks; clinical meaning still unresolved',
 nr:'NAD+ markers rise within 2 weeks',
 urolith:'Muscle endurance trials read out at 4 months',
 tongkat:'Hormonal and stress markers over 4–12 weeks',
 saw:'BPH symptom trials read out at 6 months',
 ginkgo:'Cognitive trials typically 12–24 weeks',
 trt:'Libido and mood within weeks; body composition over 3–6 months; haematocrit needs checking at 3 months',
 levo:'Steady state in 6 weeks — do not retest TSH sooner or you will chase noise',
 caff:'Acute, 30–60 min; tolerance to the alertness effect within days',
 zinc:'Repletion over weeks; copper depletion is a risk over months',
 sema:'Appetite within days; weight over 6–18 months; dose titrated over weeks'};
export const SEV = {crit:{n:'Critical',r:4},high:{n:'High',r:3},mod:{n:'Moderate',r:2},low:{n:'Note',r:1}};
