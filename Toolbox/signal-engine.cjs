'use strict';
// Sliding dot product with the class convention. Explain the convention when it is implicit.
const units=require('./units.cjs');
function apply(input,weights,mode,flip){
 if(!['valid','same','full'].includes(mode)||!weights.length||!input.length||input.length*weights.length>100000||
    mode==='same'&&weights.length%2!==1)return [];
 const pad=mode==='same'?weights.length>>1:mode==='full'?weights.length-1:0;
 const w=flip?weights.slice().reverse():weights;
 return Array.from({length:Math.max(0,input.length+2*pad-w.length+1)},(_,i)=>
  w.reduce((sum,k,j)=>sum+k*(input[i+j-pad]??0),0));
}
function classify(w){
 if(!w.length||w.length%2!==1||!w.every(Number.isFinite))return null;
 const center=w.length>>1;
 if(w.filter(n=>n!==0).length===1&&w.includes(1)){
  const d=w.indexOf(1)-center;return d===0?'identity':d<0?'right':'left';
 }
 if(w.every(x=>x>=0)&&Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-9)return 'mean';
 if(w.every((x,j)=>x===-w[w.length-1-j])&&Math.abs(w.reduce((s,x,j)=>s+x*(j-center),0))>1e-10)return 'derivative';
 return null;
}
function vector(s){
 const v=s.trim().replace(/\s*\/\s*/g,'/').split(/[,\s]+/).map(x=>units.scalar(x));
 if(!v.length||v.length>256||v.some(x=>!x||x.u||Math.abs(x.n)>1e6))return null;
 return v.map(x=>x.n);
}
function solve(t){
 const s=t.stem.replace(/[−–]/g,'-'),q=t.prompt;
 if(t.negative||t.broken||t.mode==='multi'||!/(?:1[- ]?D|一维)\s*(?:卷积|convolution)|(?:卷积|convolution).*(?:1[- ]?D|一维)/i.test(s)||
   /dilat|反射|镜像|wrap|循环|双通道|stride|步长|旋转|膨胀|symmetric padding|nonzero|环绕|改为|改变|replace|transpose|转置|反卷积/i.test(s))return null;
 const flip=/翻转|反转|reverse|flip/i.test(s.replace(/不(?:做|进行)?(?:翻转|反转)|without (?:flipping|reversing)/gi,''));
 const kernels=[...s.matchAll(/(?:mask|kernel|掩模|掩码|卷积核|滤波器)\s*(?:[a-z]\b\s*)?(?:=|为|is|:)?\s*[[{]([-\d/.,\s]+)[\]}]/gi)];
 if(kernels.length!==1)return null;
 const w=vector(kernels[0][1]);if(!w||w.length%2===0)return null;
 function select(keys,explanation){return keys.length===1?{choice:keys[0],kind:'一维离散滤波',explanation}:null}
 const arrays=[...s.matchAll(/(?:array|input|输入|数组)\s*(?:[a-z]\b\s*)?(?:=|为|is|:)?\s*[[{]([-\d/.,\s]+)[\]}]/gi)];
 const order=flip?'按题意翻转掩码':'按课程滑动点积约定，掩码不翻转';
 if(!arrays.length&&/doing|effect|purpose|function|作用|效果|实现|功能/i.test(q)){
  const k=flip?w.slice().reverse():w,kind=classify(k);
  if(!kind)return null;
  const desc={left:[/^(?:shift(?: the (?:image|signal|array))? (?:to the )?left|左移|向左平移)$/i,'输出位置读取右侧输入，信号向左移动'],
   right:[/^(?:shift(?: the (?:image|signal|array))? (?:to the )?right|右移|向右平移)$/i,'输出位置读取左侧输入，信号向右移动'],
   identity:[/^(?:repeat(?: the)? value|identity|保持原值|不变|原样输出)$/i,'仅中心权重为 1，输出保留原值'],
   derivative:[/^(?:(?:taking |take )?(?:a |the )?(?:first )?derivative|一阶导数|求导|中心差分)$/i,'权重反对称且一阶矩非零，构成差分算子'],
   mean:[/^(?:(?:the )?(?:weighted )?(?:mean|average)|加权平均|均值滤波)$/i,'非负权重和为 1，计算邻域加权均值']}[kind];
  return select(t.keys.filter(a=>desc[0].test(t.opts[a].replace(/[。.]+$/,'').trim())),order+'。'+desc[1]+'。');
 }
 if(arrays.length!==1||/one.based|下标从\s*1|从一开始|indexing starts (?:at|from) (?:1|one)/i.test(s))return null;
 const v=vector(arrays[0][1]),at=[...q.matchAll(/\b(?:p|output|y)\s*\[\s*(\d+)\s*\]/gi)];
 if(!v||at.length!==1||/difference|minus|sum of|相差|差值|求和|总和/i.test(q))return null;
 const types=[/valid\b|有效卷积|without padding/i,/same\b|同尺寸/i,/full\b|完全卷积/i].map(r=>r.test(s));
 if(types.filter(Boolean).length>1)return null;
 const mode=types[0]?'valid':types[2]?'full':'same',i=+at[0][1];
 const result=apply(v,w,mode,flip)[i];
 if(!Number.isFinite(result))return null;
 const hit=units.match(t.opts,String(result));
 if(!hit?.key)return null;
 const pad=mode==='same'?w.length>>1:mode==='full'?w.length-1:0;
 const calc=(flip?w.slice().reverse():w).map((n,j)=>'('+ (v[i+j-pad]??0)+')×('+n+')');
 return select([hit.key],order+'。按零基下标和'+({same:'居中补零',valid:'无填充',full:'两侧各补核宽减一的零'})[mode]+
   '，输出下标 '+i+' 的点积为 '+(w.length<=12?calc.join(' + ')+' = ':'')+result+'。');
}
module.exports={solve,classify,apply};
