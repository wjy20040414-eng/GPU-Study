'use strict';
// A BGE prototype classifier, W remains immutable. Only A and B are learned.
const fs=require('node:fs'),path=require('node:path');
function dot(a,b){let v=0;for(let j=0;j<a.length;j++)v+=a[j]*b[j];return v}
function unit(v){
 const n=Math.hypot(...v);
 if(!Number.isFinite(n)||n<1e-9)throw Error('invalid embedding');
 return Array.from(v,t=>t/n);
}
function valid(h) {
 const matrix=(w,m,n)=>Array.isArray(w)&&w.length===m&&w.every(row=>row.length===n&&row.every(Number.isFinite));
 return h?.version===1&&h.encoder==='bge-small-zh-v1.5-q8_0'&&h.dim===512&&h.rank>0&&h.rank<=32&&
  h.labels.length===new Set(h.labels).size&&h.labels.length<100&&h.scale>0&&h.alpha>0&&
  matrix(h.W,h.labels.length,h.dim)&&matrix(h.A,h.rank,h.dim)&&matrix(h.B,h.labels.length,h.rank);
}
function rank(h,vector,adapt=true){
 if(vector.length!==h.dim)throw Error('wrong dimensions');
 const v=unit(vector),a=adapt?h.A.map(row=>dot(row,v)):null;
 const score=h.W.map((row,i)=>dot(row,v)+(a?h.alpha/h.rank*dot(h.B[i],a):0));
 const peak=Math.max(...score);
 const exps=score.map(x=>Math.exp((x-peak)*h.scale));
 const sum=exps.reduce((t,n)=>t+n,0);
 return h.labels.map((id,i)=>({id,score:score[i],prob:exps[i]/sum})).sort((a,b)=>b.score-a.score);
}
let model;
function load(){
 if(model!==undefined)return model;
 try{
   const h=JSON.parse(fs.readFileSync(path.join(__dirname,'intent-lora.json'),'utf8'));
   model=valid(h)?h:null;
 }catch{model=null}
 return model;
}
function classify(v,adapt=true){const h=load();return h?rank(h,v,adapt):[]}
module.exports={rank,unit,dot,valid,load,classify};
