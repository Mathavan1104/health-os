/* ==========================================================================
   BODY SYSTEM MAP
   A simplification for orientation. A compound lands on a system because one
   of its recorded mechanisms touches that system — nothing more.
   ========================================================================== */
import { UI, esc, $, active, SEV } from '../../state/store.js';
import { TAGDEF } from '../../data/library.js';
import { RULES } from '../../data/rules.js';
import { tagsOf, computeFlags } from '../../engine/interactions.js';
import { svg } from '../charts.js';
import { holoBody } from '../fx.js';
import { ixCard } from './today.js';

export const SYSTEMS=[
{k:'cns',n:'Brain & nervous system',c:'#a78bfa',bx:190,by:30,ax:147,ay:34,
 tags:['stimulant','sedative','gaba','dopa','sero_strong','sero_mod','cholinergic','ache_inh','maoi','seizure','sympatho','anticholinergic','opioid','nmda_block','dopa_block','d2_agonist','resp_depress'],
 d:'Alertness, mood, sleep, memory and seizure threshold. This is where sedative stacking, stimulant stacking and serotonin load all land — the three most common sources of "I feel strange and I do not know which one did it".',
 organ:'<ellipse cx="130" cy="34" rx="17" ry="14"/><path d="M117 30c4-5 9-5 13 0M130 30c4-5 9-5 13 0M119 39c5-4 10-4 12 0M131 39c4-4 9-4 12 0" fill="none" stroke="#0a0e13" stroke-width="1.3" opacity=".55"/>'},
{k:'thyroid',n:'Thyroid',c:'#fbbf24',bx:190,by:68,ax:143,ay:73,
 tags:['thyroid_med','thyroid_slow','thyroid_abs'],
 d:'Hormone synthesis, conversion and absorption. Minerals block levothyroxine absorption; iodine, ashwagandha, lemon balm and lithium all move thyroid function itself. Effects take 6–8 weeks to show on a blood test.',
 organ:'<path d="M123 65c-5 0-8 4-8 9s3 9 8 9c4 0 6-4 6-8v-4c0-4-2-6-6-6z"/><path d="M137 65c5 0 8 4 8 9s-3 9-8 9c-4 0-6-4-6-8v-4c0-4 2-6 6-6z"/><rect x="127" y="70" width="6" height="5" rx="1.5"/>'},
{k:'heart',n:'Heart & blood vessels',c:'#f43f5e',bx:46,by:106,ax:106,ay:110,
 tags:['bp_up','bp_down','qt','anticoag','anticoag_strong','antiplatelet','antiplatelet_rx','bleed','pde5','bradycardia','ccb','raas','hypok','alpha_block'],
 d:'Blood pressure, rhythm and clotting. Bleeding risk and QT prolongation are the two mechanisms here where stacking small effects produces a genuinely serious outcome rather than a mild one.',
 organ:'<path d="M118 100c-4-6-14-4-14 4 0 8 9 13 14 19 5-6 14-11 14-19 0-8-10-10-14-4z"/>'},
{k:'liver',n:'Liver & drug metabolism',c:'#fb923c',bx:40,by:148,ax:97,ay:144,
 tags:['hepato','cyp3a4_inh','cyp3a4_ind','cyp3a4_sub','cyp2d6_inh','cyp2d6_sub','cyp1a2_inh','cyp1a2_sub','cyp1a2_ind','cyp2c9_inh','cyp2c9_sub','cyp2c9_ind','cyp2c19_inh','cyp2c19_sub','cyp2c19_ind','cyp2c8_sub','ugt_inh','ugt_sub','pgp_inh','pgp_sub','oatp_inh','oatp_sub','bcrp_inh'],
 d:'Where almost every compound here is cleared, and where they interfere with each other. Supplement-associated liver injury is usually a stack rather than one agent — and CYP inhibition or induction silently changes the dose of everything else you take.',
 organ:'<path d="M95 136c15-7 33-6 44 1 3 2 2 9-3 11-11 5-28 6-39 2-4-2-5-12-2-14z"/>'},
{k:'kidney',n:'Kidneys & electrolytes',c:'#60a5fa',bx:220,by:178,ax:168,ay:168,
 tags:['nephro','diuretic','k_up','hypok','hypona','lithium_risk'],
 d:'Filtration, potassium and drug clearance. Hyperkalaemia gives almost no warning before it becomes an arrhythmia, and dehydration multiplies every other renal risk in your stack.',
 organ:'<path d="M104 156c-8 0-13 7-13 14s5 12 11 12c4 0 6-3 6-6 0-5-2-6-2-10s3-5 3-7c0-2-2-3-5-3z"/><path d="M156 156c8 0 13 7 13 14s-5 12-11 12c-4 0-6-3-6-6 0-5 2-6 2-10s-3-5-3-7c0-2 2-3 5-3z"/>'},
{k:'metab',n:'Pancreas & metabolism',c:'#34d399',bx:220,by:208,ax:152,ay:182,
 tags:['glucose_down','glucose_up','statin','gh_axis','igf1','hyperglyc_rx','insulin_rx','myopathy','weight_gain'],
 d:'Glucose, insulin sensitivity and lipids. Several supplements have drug-level glycaemic effects — stacked with diabetes medication that is a hypoglycaemia risk, and stacked with things that raise glucose it is simply noise.',
 organ:'<path d="M118 178c14-3 26-1 34 4 3 2 2 6-2 6-10 1-24 0-32-3-3-1-3-6 0-7z"/>'},
{k:'gut',n:'Gut & absorption',c:'#2dd4bf',bx:40,by:214,ax:110,ay:213,
 tags:['divalent','chelate_sens','stomach','ppi','nsaid','iron_comp','fat_sol','constipation'],
 d:'Where timing decides whether a dose counts. Minerals and fibre bind medicines in the gut; fat-soluble vitamins need dietary fat; acid suppression changes what you can absorb at all. Most problems here are fixed by spacing, not by stopping.',
 organ:'<rect x="110" y="192" width="40" height="42" rx="15"/><path d="M117 202c8 5 18 5 26 0M117 214c8 5 18 5 26 0M117 226c8 4 18 4 26 0" fill="none" stroke="#0a0e13" stroke-width="1.5" opacity=".5"/>'},
{k:'immune',n:'Immune system',c:'#38bdf8',bx:220,by:146,ax:170,ay:146,
 tags:['immunosup','immunostim','live_vaccine'],
 d:'Immunostimulant botanicals and immunosuppressive drugs pull in opposite directions. With autoimmune disease or after a transplant this is not a subtle interaction — it is the whole treatment being undone.',
 organ:'<ellipse cx="163" cy="146" rx="7" ry="11"/><circle cx="112" cy="96" r="3.4"/><circle cx="148" cy="96" r="3.4"/><circle cx="118" cy="243" r="3"/><circle cx="142" cy="243" r="3"/>'},
{k:'endo',n:'Hormones & gonads',c:'#f472b6',bx:40,by:256,ax:115,ay:252,
 tags:['androgenic','estrogenic','antithyroid','bone_loss'],
 d:'Testosterone, estrogen and the feedback loops behind them. Anything that shifts this axis suppresses your own production while it acts, and the consequences run on months rather than days.',
 organ:'<circle cx="121" cy="252" r="6"/><circle cx="139" cy="252" r="6"/>'},
{k:'skin',n:'Skin & photosensitivity',c:'#cbd5e1',bx:220,by:110,ax:198,ay:120,
 tags:['photosens'],
 d:'Photosensitising compounds turn ordinary sun exposure into a burn. Retinoids and some antibiotics and botanicals stack here.',
 organ:'<path d="M96 76 C86 78 80 86 79 96 L72 150 C70 166 74 176 78 184 L84 240 C85 250 92 256 102 256 L158 256 C168 256 175 250 176 240 L182 184 C186 176 190 166 188 150 L181 96 C180 86 174 78 164 76 Z" fill="none" stroke-width="1.6" stroke-dasharray="5 5" opacity=".5"/>'+
 '<path d="M176 84 C188 90 192 100 194 112 L204 186 C206 196 204 203 198 204 C192 205 189 198 188 190 L178 122 Z" fill="none" stroke-width="1.6" stroke-dasharray="5 5" opacity=".5"/>'}
];
export function sysItems(k){const s=SYSTEMS.find(x=>x.k===k);if(!s)return[];
  return active().filter(it=>tagsOf(it).some(t=>s.tags.includes(t)))}
export function sysFlags(k){const s=SYSTEMS.find(x=>x.k===k);if(!s)return[];
  const ids=new Set(sysItems(k).map(x=>x.id));
  return computeFlags().filter(f=>f.ids&&f.ids.some(i=>ids.has(i))&&
    (RULES.some(r=>r.t===f.t&&(s.tags.includes(r.a)||s.tags.includes(r.b)))||f.via==='specific pair'))}
export function bodySVG(){
  let out='<g class="silh">'+
   '<ellipse class="silh" cx="130" cy="40" rx="25" ry="30"/>'+
   '<rect class="silh" x="119" y="62" width="22" height="16" rx="6"/>'+
   '<path class="silh" d="M96 76 C86 78 80 86 79 96 L72 150 C70 166 74 176 78 184 L84 240 C85 250 92 256 102 256 L158 256 C168 256 175 250 176 240 L182 184 C186 176 190 166 188 150 L181 96 C180 86 174 78 164 76 Z"/>'+
   '<path class="silh" d="M84 84 C72 90 68 100 66 112 L56 186 C54 196 56 203 62 204 C68 205 71 198 72 190 L82 122 Z"/>'+
   '<path class="silh" d="M176 84 C188 90 192 100 194 112 L204 186 C206 196 204 203 198 204 C192 205 189 198 188 190 L178 122 Z"/>'+
   '<path class="silh" d="M103 254 L125 254 L121 340 L117 412 C117 418 111 420 107 419 C103 418 101 414 101 408 L99 340 Z"/>'+
   '<path class="silh" d="M157 254 L135 254 L139 340 L143 412 C143 418 149 420 153 419 C157 418 159 414 159 408 L161 340 Z"/></g>';
  const flags=computeFlags();
  SYSTEMS.forEach(s=>{
    const n=sysItems(s.k).length, fl=sysFlags(s.k);
    const worst=fl.reduce((a,f)=>SEV[f.s].r>a?SEV[f.s].r:a,0);
    out+='<g class="sys'+(n?'':' empty')+(UI.sysSel===s.k?' on':'')+'" data-k="'+s.k+'" style="color:'+s.c+'">'+
      '<circle class="halo" cx="'+s.bx+'" cy="'+s.by+'" r="12" fill="none" stroke="'+s.c+'" stroke-width="1.5"/>'+
      '<g class="organ" fill="'+s.c+'" stroke="'+s.c+'">'+s.organ+'</g>'+
      (n?'<line x1="'+s.bx+'" y1="'+s.by+'" x2="'+s.ax+'" y2="'+s.ay+'" stroke="'+s.c+'" stroke-width="1" stroke-dasharray="2 3" opacity="'+(UI.sysSel===s.k?.75:.32)+'"/>'+
        '<circle cx="'+s.bx+'" cy="'+s.by+'" r="9" fill="'+s.c+'" opacity="'+(UI.sysSel===s.k?1:.9)+'"/>'+
        '<text class="badge" x="'+s.bx+'" y="'+(s.by+3)+'" text-anchor="middle">'+n+'</text>'+
        (worst>=3?'<circle cx="'+(s.bx+8)+'" cy="'+(s.by-8)+'" r="3.5" fill="var(--crit)" stroke="var(--bg)" stroke-width="1"/>':''):'')+
      '<title>'+esc(s.n)+' — '+n+' compound'+(n===1?'':'s')+(fl.length?', '+fl.length+' flag'+(fl.length===1?'':'s'):'')+'</title></g>'});
  return svg('0 0 260 430',out,'body-fig alive')
}
export function renderSys(){
  $('#bodyFig').innerHTML=bodySVG();
  $('#bodyFig').querySelectorAll('.sys').forEach(g=>g.onclick=()=>{UI.sysSel=UI.sysSel===g.dataset.k?null:g.dataset.k;renderSys()});
  $('#sysList').innerHTML=SYSTEMS.map(s=>{const n=sysItems(s.k).length,f=sysFlags(s.k).length;
    return '<div class="sysrow'+(UI.sysSel===s.k?' on':'')+'" onclick="UI.sysSel=(UI.sysSel===\''+s.k+'\'?null:\''+s.k+'\');renderSys()">'+
      '<span class="dot" style="background:'+s.c+';opacity:'+(n?1:.25)+'"></span><span class="n">'+esc(s.n)+'</span>'+
      (f?'<span class="tag" style="color:#fda4af;border-color:#4c2430">'+f+' flag'+(f===1?'':'s')+'</span>':'')+
      '<span class="c">'+n+'</span></div>'}).join('');
  const el=$('#sysDetail');
  if(!UI.sysSel){el.innerHTML='<div class="empty" style="padding:22px">Select a system to see which compounds act on it.<div style="font-size:11px;margin-top:6px">A number badge on the figure means at least one compound in your stack touches that system. A red dot means there is a high or critical flag there.</div></div>';return}
  const s=SYSTEMS.find(x=>x.k===UI.sysSel),items=sysItems(UI.sysSel),fl=sysFlags(UI.sysSel);
  el.innerHTML='<div class="panel" style="margin:0;border-color:'+s.c+'44">'+
   '<h3 style="text-transform:none;font-size:15px;color:var(--ink)"><span class="dot" style="background:'+s.c+';width:10px;height:10px;border-radius:3px;display:inline-block"></span> '+esc(s.n)+'</h3>'+
   '<div style="font-size:12.5px;color:var(--ink2);line-height:1.6;margin-bottom:12px">'+esc(s.d)+'</div>'+
   (items.length?'<table><thead><tr><th>Compound</th><th>Acting via</th></tr></thead><tbody>'+
     items.map(it=>'<tr><td style="font-weight:560">'+esc(it.name)+'</td><td>'+
       tagsOf(it).filter(t=>s.tags.includes(t)).map(t=>'<span class="tag">'+esc(TAGDEF[t])+'</span>').join(' ')+'</td></tr>').join('')+'</tbody></table>'
    :'<div class="empty" style="padding:16px">Nothing in your stack acts on this system.</div>')+
   (fl.length?'<h3 style="margin-top:16px">Flags involving this system</h3>'+fl.map(f=>ixCard(f)).join(''):'')+
   '</div>';
  holoBody();
}
