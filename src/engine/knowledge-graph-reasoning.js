/* ── GRAPH REASONING ───────────────────────────────────────────────────
   Real traversal of the pathway graph, not just a picture of it.        */
import { active, libOf } from '../state/store.js';
import { KEDGES, KNODES, KCOMPOUND } from './goal-layer.js';

export function graphNeighbours(id){
  const out=[];
  KEDGES.forEach(e=>{if(e[0]===id)out.push({id:e[1],rel:e[2],dir:'down'});
    if(e[1]===id)out.push({id:e[0],rel:e[2],dir:'up'})});
  return out}
export function graphPaths(from,to,maxDepth){
  maxDepth=maxDepth||4;
  const paths=[],seen=new Set();
  (function walk(node,path,depth){
    if(depth>maxDepth)return;
    if(node===to&&path.length>1){const key=path.map(p=>p.id).join('>');
      if(!seen.has(key)){seen.add(key);paths.push([...path])}return}
    for(const nb of graphNeighbours(node)){
      if(path.some(p=>p.id===nb.id))continue;
      walk(nb.id,[...path,{id:nb.id,rel:nb.rel,dir:nb.dir}],depth+1)}
  })(from,[{id:from,rel:'',dir:''}],0);
  return paths.sort((a,b)=>a.length-b.length).slice(0,12)}
export function graphReach(from,depth){
  depth=depth||4;
  const seen=new Map([[from,0]]),q=[[from,0]];
  while(q.length){const[node,d]=q.shift(); if(d>=depth)continue;
    for(const nb of graphNeighbours(node)){
      if(seen.has(nb.id))continue; seen.set(nb.id,d+1);q.push([nb.id,d+1])}}
  seen.delete(from);
  return[...seen.entries()].map(([id,d])=>({id,d,node:KNODES[id],
    compounds:Object.keys(KCOMPOUND).filter(c=>KCOMPOUND[c].includes(id)),
    inStack:Object.keys(KCOMPOUND).filter(c=>KCOMPOUND[c].includes(id)&&active().some(x=>x.ref===c))}))
    .sort((a,b)=>a.d-b.d)}
export function whatAffects(targetNode,depth){
  const reach=graphReach(targetNode,depth||4);
  const compounds={};
  reach.forEach(r=>r.compounds.forEach(c=>{
    if(!compounds[c]||compounds[c].d>r.d)compounds[c]={c,d:r.d,via:r.id,node:r.node.n}}));
  return Object.values(compounds).map(x=>({...x,lib:libOf(x.c),
    inStack:active().some(y=>y.ref===x.c)})).filter(x=>x.lib).sort((a,b)=>a.d-b.d)}

