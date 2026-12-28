'use strict';
// Interpret the requested physical quantity before looking at any options.
// Numbers in the choices cannot fill in absent dimensions or resource limits.
const geometry=require('./quantity-geometry.cjs');
const capacity=require('./quantity-capacity.cjs');

const dims={
 scalar:/^$/,ratio:/^(?:倍|次|times?)?$/,width:/^(?:个?(?:元素|像素)|elements?|pixels?|个)?$/,
 threads:/^(?:个?(?:线程|threads?)|个)?$/,blocks:/^(?:个?(?:块|线程块|blocks?|threadblocks?)|个)?$/,
 warps:/^(?:个?(?:束|线程束|warps?)|个)?$/,ops:/^(?:次|times?|次乘法|个)?$/,
 registers:/^(?:个?(?:寄存器|registers?)|个)?$/,bursts:/^(?:次|个?(?:突发|bursts?)|个)?$/,
};
function canon(q){
 return q.normalize('NFKC').replace(/[\x60\u200b\ufeff]/g,'').replace(/[−–]/g,'-')
  .replace(/(?<=\d),(?=\d{3}(?!\d))/g,'').toLowerCase().replace(/\s/g,'');
}
function one(s,...rules){
 const found=new Set();
 for(const r of rules)for(const m of s.matchAll(r))found.add(+m[1]);
 if(found.size>1)throw Error('conflicting values');
 const x=[...found][0];
 if(x!=null&&!Number.isSafeInteger(x))throw Error('out of range');
 return x;
}
const all=(...v)=>v.every(x=>Number.isSafeInteger(x)&&x>0&&x<=2**38);
const equal=(n,v)=>Math.abs(n-v)<1e-10*Math.max(1,Math.abs(n),Math.abs(v));
function calc(s){
 if(!s||s.length>128||!/^[-+*/().0-9]+$/.test(s)||s.includes('**'))return;
 try{
  const n=require('./tools.cjs').evaluate(s);
  if(Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER)return n;
 }catch{}
}
function number(raw,family){
 if(typeof raw!=='string'||!raw.trim()||raw.length>175||/\d\s+\d/.test(raw)||/\d,\d{3},?\d{1,2}(?!\d)/.test(raw))return;
 let s=canon(raw).replace(/[。.]$/,'').replace(/[×·]/g,'*').replace(/÷/g,'/').replace(/(?<=\d)x(?=\d)/g,'*');
 if(family==='ratio')s=s.replace(/(?:oftheoriginal(?:usage|traffic|amount)?|oforiginalusage|原来的)$/,'');
 const v=s.match(/^([-+*()/0-9.=]+)(.*)$/);if(!v)return;
 const parts=v[1].split('='),u=v[2];
 if(parts.length>2)return;
 const n=calc(parts[0]);if(n==null)return;
 // A false equality is a distractor, even when the claimed RHS is the answer.
 if(parts.length===2){
  const rhs=calc(parts[1]);if(rhs==null)return;
  if(!equal(n,rhs))return {invalid:true};
 }
 const percent=family==='ratio'&&u==='%';
 if(!percent&&!dims[family]?.test(u))return;
 const precision=parts.length===1&&/^\d+(?:\.\d+)?$/.test(parts[0])?(parts[0].split('.')[1]||'').length:null;
 return {val:percent?n/100:n,round:precision==null?0:(percent ? .005 : .5)*10**(-precision)};
}
function solve(task){
 try{
  if(!task||task.broken||task.negative||!Array.isArray(task.keys)||task.keys.length<2||
    task.keys.length>6||task.keys.join('')!=='ABCDEF'.slice(0,task.keys.length))return null;
  const {keys,opts}=task;
  const s=canon(task.stem||task.prompt),q=canon(task.prompt);
  if(!q||s.length>8500||/不正确|错误的是|不能采用|不可能|不符合|exceptfor|incorrect|whichisnot|不满足/.test(q))return null;
  const chosen=(kind,explanation,hits)=>{
   if(!hits.length||hits.length>1&&task.mode==='single')return null;
   return {choice:hits.join(''),kind,explanation};
  };
  const match=(kind,n,why,family='scalar',approx=false)=>{
   if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)return null;
   const nums=keys.map(k=>number(opts[k],family));
   if(nums.some(x=>!x))return null;
   let rounding=false;
   let h=keys.filter((k,i)=>!nums[i].invalid&&equal(nums[i].val,n));
   if(!h.length&&approx){
    rounding=true;
    h=keys.filter((k,i)=>!nums[i].invalid&&nums[i].round>0&&
      Math.abs(nums[i].val-n)<=nums[i].round+1e-10);
   }
   if(h.length!==1)return null;
   return chosen(kind,why+(rounding?'按选项显示的精度取近似。':''),h);
  };
  const api={s,q,one,all,match,chosen,keys,opts,canon,task};
  const answers=[...geometry(api),...capacity(api)].filter(Boolean);
  if(!answers.length||answers.some(r=>r.choice!==answers[0].choice))return null;
  return answers[0];
 }catch{return null}
}
module.exports={solve};
