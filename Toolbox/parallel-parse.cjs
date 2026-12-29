'use strict';
// Numerical proofs only. Never interpret source text as executable code.
const Units=require('./units.cjs');
const programs=[...require('./parallel-simt.cjs'),...require('./parallel-memory.cjs'),...require('./parallel-shape.cjs'),...require('./parallel-counts.cjs'),...require('./parallel-basic.cjs')];
const pos=(...xs)=>xs.every(x=>Number.isSafeInteger(x)&&x>0&&x<=1e8);
const nat=(...xs)=>xs.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1e8);
function numbers(x){
 return x.replace(/[零一二三四五六七八九两十]+(?=个|次|路|维|块|束|组|项|条|行|列|轮|套|层|拍|段|级|份|字节|张)/g,w=>{
  const n=c=>c==='两'?2:'零一二三四五六七八九'.indexOf(c);
  if(/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(w)){
   const [t,u]=w.split('十');return (t?n(t):1)*10+(u?n(u):0);
  }
  return w.length===1?n(w):w;
 });
}
function tuple(text){
 const m=text.replace(/[−–]/g,'-').replace(/\s/g,'').match(/^(?:\(([-\d,、]+)\)|\[([-\d,、]+)\]|([-\d]+(?:[×x,、][-\d]+)+))$/);
 if(!m)return null;
 const xs=(m[1]||m[2]||m[3]).split(/[,、×x]/);
 return xs.every(x=>/^-?\d+$/.test(x)&&Number.isSafeInteger(+x))?xs.map(Number):null;
}
function solve(t,fn){
 if(!t||!t.keys?.length||t.broken||t.negative||t.common||!t.stem||t.stem.length>900)return null;
 const s=numbers(t.stem.normalize('NFKC').replace(/\s+|【(?:多选|单选)题?】/g,'').replace(/[−–]/g,'-').replace(/[〜～]/g,'~'));
 if(/(?:修改|假设改|调整|更换|变|改)为|错误的是|无法判断|分两种|不支持|以上都|至少有一|分别讨论|假如换成/.test(s))return null;
 const clauses=s.split(/[。!?]/).filter(Boolean);
 // Postposed conventions (zero-based numbering, allocation granularity) are still
 // available in s, but are not themselves the target quantity.
 const q=clauses.findLast(x=>/多少|几[个轮次束项拍条块]|哪[项个]|哪1束|为几|占用率|利用率|偏移|上限是|目标是|分别是|依次是|是什么|求|给出/.test(x))||clauses.at(-1)||s;
 const tail=s.split(/[。!?]/).filter(Boolean).slice(-2).join('。');
 let invalid;
 function n(re,text=s){
  const ms=[...text.matchAll(new RegExp(re.source,re.flags.replace('g','')+'g'))].map(m=>+m[1]);
  if(new Set(ms).size>1||!nat(...ms))invalid=true;
  return ms[0];
 }
 function vector(values,kind,explanation){
  if(t.mode==='multi'||!values.length||!values.every(Number.isSafeInteger))return;
  return select(v=>{
   const a=tuple(v);return !a||a.length!==values.length?null:a.every((x,j)=>x===values[j]);
  },kind,explanation+' 结果为 ('+values.join(', ')+')。');
 }
 function select(predicate,kind,why){
  const flags=t.keys.map(k=>predicate(t.opts[k].trim()));
  if(!flags.every(x=>typeof x==='boolean'))return;
  const keys=t.keys.filter((k,i)=>flags[i]);
  if(!keys.length||t.mode!=='multi'&&keys.length!==1)return;
  return {kind,choice:keys.join(''),explanation:typeof why==='function'?why():why};
 }
 function emit(v,kind,why,unit=''){
  if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER||t.mode==='multi')return;
  const ratio=unit==='ratio';
  if(ratio&&(v<0||v>1))return;
  const percent=ratio&&t.keys.every(k=>/%$/.test(t.opts[k].trim()));
  const value=percent?100*v:v, suffix=percent?'%':ratio?'':unit;
  const result=Units.match(t.opts,String(value)+suffix,Units.approximate.test(q)||ratio);
  if(!result?.key)return;
  return {kind,choice:result.key,explanation:why+' '+(result.rounded?'约为':'结果为')+' '+Number(value.toFixed(8))+suffix+'。'};
 }
 const accepted=[];
 for(const f of programs){
  invalid=false;
  const out=f({s,q,tail,n,fn,pos,nat,emit,vector,select,tuple,t});
  if(invalid||!out)continue;
  accepted.push(out);
 }
 if(!accepted.length||new Set(accepted.map(a=>a.choice)).size!==1)return null;
 return accepted[0];
}
module.exports={solve,tuple};
