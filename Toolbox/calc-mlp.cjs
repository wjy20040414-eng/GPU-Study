'use strict';
// BGE sees only the stem. Features aggregate over all choices without position or answer keys.
function features(q) {
 const [stem,...opts]=String(q).normalize('NFKC').replace(/^\s*【(?:单选|多选|不定项(?:选择)?|选择|问答|计算|简答|大)题?】/,'')
   .split(/\n[ \t]*[A-H][.、):][ \t]*/m);
 const s=stem.replace(/\s+/g,' ').trim(), n=opts.length;
 const frac=r=>n?opts.reduce((a,v)=>a+Number(r.test(v.trim())),0)/n:0;
 const has=r=>Number(r.test(s));
 const text=s.length<=218?s:s.slice(0,103)+' … '+s.slice(-112);
 const extra=[
  frac(/\d/),frac(/^(?:第|[\[({])?\s*[+−-]?\d/),frac(/[a-zA-Z_][\w:.<>]*\(/),
  frac(/[\u4e00-\u9fff].*[\u4e00-\u9fff].*[\u4e00-\u9fff]|(?:[a-zA-Z]{3,}\s+){2,}/),
  Math.min(1,(s.match(/\d+/g)||[]).length/4),
  has(/多少|几[个条次束轮行块张段路片字倍]|第几|多长|多久|何时|占用率|利用率|比例|跨度|间隔|偏移|下标|掩码|运算量|次数|字节数|输出元素数|how (?:many|much|long)|number of|total size/i),
  has(/哪[个一种项类]|原因|说法|正确|错误|判断|含义|作用|负责|调用|命令|函数|接口|下列|选择|适合|应当|应该|为什么|which|why|purpose|describe|explain|definition/i),
  has(/[×%÷+*/\[\]]/),has(/最[多少大小短低高]|每[个次行列块组条]|各有|总计|共计|一共|至少|合计|total|minimum|maximum|at least/i),
  Number(n>1),frac(/^(?:0[xX][\da-fA-F]+|[01]{4,})$/), frac(/^[\d\s,×.+%/()\-~:、→]+(?:[kmgt]?i?b|ms|s|个|次|字节)?$/i),
  has(/实现|请写|补齐|编写|修复|补全|代码块|写出.*(?:程序|函数)|implement|write (?:a |the )?(?:cuda|kernel|code)/i),
  has(/求出|计算出|验算|等于|各为|分别为|结果是|calculate|compute the|determine the/i),
  has(/\d\s*(?:[kmgt]?i?b\b|字节|位|个|ms|%|×|[xX]\s*\d|bytes?|threads?|blocks?)/i),
  Math.min(1,(s.match(/\d+/g)||[]).length/12)
 ];
 return {text,extra};
}

const fs=require('node:fs'),path=require('node:path');
function load(file=path.join(__dirname,'calc-mlp.json')){
 try{
  const m=JSON.parse(fs.readFileSync(file,'utf8'));
  if(m.version!==1||m.dims?.join('/')!=='528/128/64/1'||!(m.threshold>0&&m.threshold<1)||m.tensors?.length!==6)return null;
  function unpack(v,size){
   const data=Buffer.from(v,'base64');
   if(data.length!==4*size)throw Error('invalid network');
   const a=new Float32Array(size);
   for(let j=0;j<size;j++){a[j]=data.readFloatLE(j*4);if(!Number.isFinite(a[j]))throw Error('non-finite');}
   return a;
  }
  const sizes=[528*128,128,128*64,64,64,1];
  return {mu:unpack(m.mu,528),inv:unpack(m.inv,528),threshold:m.threshold,layers:m.tensors.map((v,i)=>unpack(v,sizes[i]))};
 }catch{return null}
}
const head=load();
function score(q,vec,model=head){
 if(!model||!(Array.isArray(vec)||ArrayBuffer.isView(vec))||vec?.length!==512||!vec.every(Number.isFinite)||!Math.hypot(...vec))return null;
 const {extra}=features(q);
 let x=Float64Array.from([...vec,...extra],(v,i)=>Math.max(-5,Math.min(5,(v-model.mu[i])*model.inv[i])));
 for(let k=0;k<6;k+=2){
  const w=model.layers[k],a=Float64Array.from(model.layers[k+1]);
  for(let i=0;i<x.length;i++)if(x[i])for(let j=0;j<a.length;j++)a[j]+=x[i]*w[i*a.length+j];
  if(k<4)for(let i=0;i<a.length;i++)a[i]=Math.max(0,a[i]);
  x=a;
 }
 if(!Number.isFinite(x[0]))return null;
 const probability=1/(1+Math.exp(-x[0]));
 return {probability,calc:probability>=model.threshold};
}
async function predict(q,signal){
 signal?.throwIfAborted();
 if(!head)return null;
 const vec=await require('./retrieval.cjs').embedIntent(features(q).text,signal);
 signal?.throwIfAborted();
 return score(q,vec);
}
function eligible(d){
 const t=d.task;
 return !!(t&&t.keys.length>=2&&!t.broken&&!t.negative&&!t.common&&!d.answer&&!d.notice&&
  !d.trace.conflict&&!d.trace.proposed&&!d.trace.faults?.length&&d.trace.reason==='open');
}
function apply(d,prediction){
 if(!prediction||!eligible(d))return d;
 const trace={...d.trace,calcGate:prediction.calc?'compute':'skip',calcProbability:+prediction.probability.toFixed(5)};
 if(!prediction.calc)return {...d,trace};
 const proof=require('./calc-checks.cjs').solve(d.task);
 const answer=require('./question.cjs').normalize(d.task,proof);
 if(!answer)return {...d,trace:{...trace,calcGate:'abstain'}};
 return {...d,answer:{...answer,source:'calc-mlp'},trace:{...trace,selected:'calc-mlp',intent:answer.kind,reason:'proof',
     proposed:1,checks:1,evidence:[answer.kind]}};
}
async function route(d,opts){
 if(!opts.ready||opts.fast||!eligible(d)||process.env.GPU_STUDY_CALC_MLP==='0'||
    (opts.until&&opts.until-Date.now()<15000))return d;
 try{return apply(d,await predict(d.task.raw,opts.signal))}
 catch{opts.signal?.throwIfAborted();return d}
}
module.exports={score,predict,load,features,apply,route};