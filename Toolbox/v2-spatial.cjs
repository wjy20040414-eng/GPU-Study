'use strict';
// Keep scalar quantities, offsets and dimensions distinct all the way to the option check.
const Units=require('./units.cjs');
const grid=require('./v2-spatial-grid.cjs');
const memory=require('./v2-spatial-memory.cjs');
const layout=require('./v2-spatial-layout.cjs');
const statements=require('./v2-spatial-statements.cjs');
const unsupported=Symbol('unsupported');
function requireFact(ok){if(!ok)throw unsupported;}
const nat=(...xs)=>xs.every(x=>Number.isSafeInteger(x)&&x>=0);
const pos=(...xs)=>nat(...xs)&&xs.every(x=>x>0);
function norm(s){
 return s.normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,(m,i,str)=>{
  // A comma in a coordinate or address list is a separator, not a grouping mark.
  return /(?:容量|长度|总共|共有|宽度|高度|行距)(?:为|是)?\d+$/.test(str.slice(0,i))?'':m;
 }).replace(/[\s\x60]/g,'').replace(/[−–]/g,'-').replace(/×/g,'*')
   .replace(/(?<=\d)x(?=\d)/gi,'*').replace(/、/g,',').toLowerCase();
}
function facts(s){
 function extract(...rules){
  const values=new Set();
  for(const r of rules)for(const m of s.matchAll(new RegExp(r.source,'g'))){
   const vals=m.slice(1).filter(v=>v!=null).map(Number);
   requireFact(nat(...vals)&&vals.every(v=>v<=2**40));
   values.add(vals.join(':'));
  }
  requireFact(values.size<=1);
  return values.size?[...values][0].split(':').map(Number):[];
 }
 return {many:extract,one:(...rules)=>extract(...rules)[0]};
}
const suffix={
 scalar:/^$/,threads:/^(?:个?(?:线程|槽位|空槽|槽|threads?|lane)|个)?$/i,
 blocks:/^(?:个?(?:线程块|块|blocks?|program)|个)?$/i,
 warps:/^(?:个?(?:warp[s]?|线程束|束)|个)?$/i,
 elements:/^(?:个?(?:项|元素|像素|位置|输入|elements?|个数)|个|项)?$/i,
 segments:/^(?:个?(?:不同的?)?(?:扇区|段|sectors?)|个)?$/i,pages:/^(?:个?(?:页|虚拟页)|个)?$/,partitions:/^(?:个?分区|个)?$/,
 bank:/^(?:个?(?:bank|字|请求|不同的字|轮|次|周期|拍)|路(?:冲突)?|个)?$/i,
 bits:/^(?:位|bits?)?$/i,ratio:/^%?$/,rows:/^(?:个?(?:行|行号)|个)?$/,
};
function tools(t){
 const options=t.keys.map(k=>String(t.opts[k]).normalize('NFKC').replace(/(?<=\d)[ ,](?=\d{3}(?:\D|$))/g,'').replace(/[。.]$/,'').trim());
 function choose(kind,flags,explanation){
  if(flags.some(f=>typeof f!=='boolean'))return null;
  const hits=t.keys.filter((_,i)=>flags[i]);
  if(!hits.length||hits.length>1&&t.mode!=='multi')return null;
  return {kind,choice:hits.join(''),explanation};
 }
 function emit(kind,n,u,why){
  if(t.mode==='multi'||!Number.isFinite(n)||n<0||u!=='ratio'&&!nat(n))return null;
  const flags=options.map(raw=>{
   if(u==='bytes'){
    const m=Units.scalar(raw);
    if(!m||m.u&&m.family!=='bytes')return;
    return m.n*m.factor===n;
   }
   const m=raw.replace(/\s/g,'').match(/^(\d+(?:\.\d+)?)(?:\/(\d+))?(.*)$/);
   if(!m||!suffix[u]?.test(m[3])||m[2]==='0')return;
   const v=Number(m[1])/Number(m[2]??1)/(m[3]==='%'?100:1);
   if(!Number.isFinite(v))return;
   return v===n||u==='ratio'&&Math.abs(v-n)<1e-10;
  });
  return choose(kind,flags,why);
 }
 function tuple(kind,values,why,format){
  if(t.mode==='multi'||!nat(...values))return null;
  const flags=t.keys.map(k=>{
   const s=norm(t.opts[k]);
   const m=format?s.match(format):s.match(/^\(?(\d+(?:,\d+)*)\)?$/);
   if(!m)return;
   const nums=format?m.slice(1).filter(v=>v!=null).map(Number):m[1].split(',').map(Number);
   return nums.length===values.length&&values.every((v,i)=>v===nums[i]);
  });
  return choose(kind,flags,why);
 }
 return {emit,tuple,choose};
}
function solve(t){
 if(!t?.stem||t.stem.length>2300||t.broken||t.negative||t.keys?.length<2||
    !/^AB(?:C(?:D(?:E(?:F)?)?)?)?$/.test(t.keys?.join('')))return null;
 const s=norm(t.stem),q=norm(t.prompt||t.stem);
 if(!/\d/.test(s)||/\d\.\d|-[0-9]+(?:个元素|字节|b)|负步长|错[误的]|不正确|不成立|不属于|(?:第|从)1开始编号|从1(?:开始|编号)|改为|换成|换为|假如改|(?:^|[^\d])0x\d|kernel<<<|__global__|__device__|__shared__|#include|cudaMemcpy2D/i.test(s))return null;
 const ask=q.split(/[。;?！!]/).filter(v=>v&&!/^(?:(?:下标|编号|索引)从0开始|每(?:个?warp|束|个?线程束)(?:有)?\d+(?:个线程)?)$/.test(v)).at(-1)||q;
 const params={s,q,ask,t,options:t.keys.map(k=>norm(t.opts[k])),norm,...facts(s),...tools(t),requireFact,pos,nat};
 let answer=null;
 for(const part of [statements,grid,memory,layout]){
  let candidate;
  try{candidate=part(params)}catch(e){if(e===unsupported)continue;throw e}
  if(!candidate)continue;
  if(answer&&answer.choice!==candidate.choice)return null;
  answer=candidate;
 }
 return answer;
}
module.exports={solve};
