'use strict';
const U=require('./units.cjs'),{canonical}=require('./v2-task.cjs');
const programs=[require('./v2-residency.cjs'),require('./v2-timing.cjs'),require('./v2-storage.cjs'),require('./v2-math.cjs')];
const CN={零:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
function collect(t){
 if(t.broken||t.negative||t.mode==='multi'||t.longForm||t.family==='mask')return [];
 const body=canonical(t.raw).split(/(?:\n\s*|[?？]\s*)A[.、:)]/)[0];
 if(!/[\u4e00-\u9fff]/.test(body.replace(/【[^】]*】/g,''))||body.length>2200||/^(?:【公共条件】)?\s*#[\s\S]*__global__/.test(body))return [];
 const s=body.replace(/【(?:单选|填空|本题|公共条件)】/g,'').replace(/\s+/g,'').replace(/×/g,'*').replace(/[。；]/g,',')
 .replace(/(?<![第零一二三四五六七八九十])([一二两三四五六七八九十])(?=个|批|条|块[大小]|次|级|路|份|片|段|位(?:宽|字)|拍|字节|张|维|读口|线程)/g,(_,c)=>CN[c]);
 const target=(t.target||'').replace(/\s+/g,'');
 const matches=[];
 // Each solver computes the result without access to the choices. Compare dimensions only after evaluation.
 function emit(kind,n,why,u=''){
  if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER||!why||!kind)return;
  if(!['ratio','scalar'].includes(u)&&n<0)return;
  matches.push({kind,n,why,u});
 }
 const grab=(re,i=1)=>{const m=s.match(re);return m?Number(m[i]):NaN};
 const width=/\b(?:sizeof\(double\)|double)|float64|FP64/i.test(s)?8:/(?:half|float16|fp16|int16)/i.test(s)?2:/(?:int8|uint8|uchar)/i.test(s)?1:/(?:float|FP32|int32)/i.test(s)?4:NaN;
 for(const fn of programs)fn({s,target,emit,grab,width});
 if(matches.length>1&&matches.some(x=>x.n!==matches[0].n||x.u!==matches[0].u))return [];
 return matches;
}
function render(t,solution,blank=false){
 let {n,u,why,kind}=solution;
 const options=t.keys.map(k=>U.scalar(t.opts[k]));
 const families=new Set(options.filter(Boolean).map(v=>v.family).filter(Boolean));
 if(!blank&&(!options.every(Boolean)||families.size>1))return null;
 const requested=blank?canonical(t.prompt).split(/_{3,}/).at(-1).replace(/^\s*(?:\(?单位[:为]?|,\s*(?:结果)?以)?\s*/,'____'):(t.target||'');
 if(u==='ratio'){
  if(families.has('percent')||(!families.size&&(/百分|%/.test(requested)||(!blank&&options.every(v=>v.n>1)&&/率|占比|利用/.test(requested)&&n<=1)))){n*=100;u='%'}else u='';
 }
 if(u==='scalar')u='';
 const declared=requested.match(/(?:多少|几个?|以|_{3,})\s*(KiB|MiB|GiB|[KMG]?B|字节|微秒|毫秒|纳秒|ms|μs|ns|us|s|秒)(?![a-zA-Z/])/)?.[1];
 if(blank&&u==='B'&&/_{3,}\s*(?:位|bit)/.test(requested))return null;
 if(declared&&!families.size&&u){
  const a=U.scalar('1 '+u),b=U.scalar('1 '+declared);
  if(!a||!b||a.family!==b.family)return null;
  n*=a.factor/b.factor;u=declared;
 }
 const value=Number(n.toPrecision(13)).toString();
 const shown=value+(u?' '+u:'');
 if(blank)return {kind,reply:value+'\n'+why+' 得 '+shown+'。'};
 const hit=U.match(t.opts,shown,U.approximate.test(t.prompt));
 if(!hit?.key)return null;
 return {kind,choice:hit.key,explanation:why+' 得 '+shown+(hit.rounded?'，按题意取近似值':'')+'。'};
}
function solve(t){
 if(t.keys.length<2||!t.keys.every(k=>U.scalar(t.opts[k])))return null;
 const selected=collect(t)[0];
 return selected?render(t,selected):null;
}
function fill(t){
 if(!t.blank||t.keys.length)return null;
 const selected=collect(t)[0];
 return selected?render(t,selected,true):null;
}
module.exports={solve,fill,collect,render};
