'use strict';
const {split}=require('./paper.cjs');

// Restrict shortcuts to two data predicates with independently realizable signs.
// For X=Y*Z, both X and X*Y can take either sign by choosing Y,Z in {-1,1}.
function parseKernel(code){
 let s=code.replace(/\s+/g,'');
 if(s.startsWith('__global__')){
  const fn=s.match(/^__global__void\w+\((?:float\*[a-zA-Z_]\w*,){2}float\*[a-zA-Z_]\w*\)\{(.+?)(?:__syncthreads\(\);)?\}$/);
  if(!fn)return null;
  s=fn[1];
 }
 const guard=s.match(/^int([a-zA-Z_]\w*)=threadIdx\.x;if\(\1(<|<=)(\d+)\)\{/);
 if(!guard)return null;
 const end=Number(guard[3])+Number(guard[2]==='<=');
 if(!Number.isSafeInteger(end)||end<=0)return null;
 s=s.slice(guard[0].length);
 const product=/^([a-zA-Z_]\w*)@=([a-zA-Z_]\w*)@\*([a-zA-Z_]\w*)@;if\(\1@[<>]0(?:\.0+f?)?\)\{/;
 if(s.includes('@'))return null;
 s=s.replaceAll('['+guard[1]+']','@');
 const first=s.match(product);
 if(!first||new Set(first.slice(1)).size!==3)return null;
 const second=s.slice(first[0].length).match(product);
 if(!second||!first.slice(1).includes(second[1]))return null;
 const operands=second.slice(2);
 if(!operands.includes(first[1])||!operands.some(v=>first.slice(2).includes(v)))return null;
 const branches=s.slice(first[0].length+second[0].length).match(/^([^{}]+)\}([^{}]*)\}\}$/);
 if(!branches)return null;
 const ops=(branches[1]+branches[2]).split(';');
 if(ops.pop()!==''||!ops.every(op=>{
  const m=op.match(/^(\w+)@=\1@[+-]\d+(?:\.\d+f?)?$/);
  return m&&first.slice(1).includes(m[1]);
 }))return null;
 return {end,conditional:2+ops.length};
}

function matchOptions(p,ratio){
 if(!p.keys.length)return '';
 const matches=[];
 for(const k of p.keys){
  const s=p.opts[k].replace(/\x60/g,'').trim();
  const pct=s.match(/^(\d+(?:\.(\d{1,10}))?)\s*%$/);
  if(pct){
   if(Number((ratio*100).toFixed(pct[2]?.length||0))===Number(pct[1]))matches.push(k);
  }else{
   if(!/^[\d\s().+*/×÷·−-]+$/.test(s))return null;
   try{
    if(Math.abs(require('./tools.cjs').evaluate(s)-ratio)<1e-10)matches.push(k);
   }catch{return null;}
  }
 }
 return matches.length===1?matches[0]:null;
}

function solve(q){
 const p=split(q);
 if(p.broken||p.negative||p.mode==='multi'||!/(?:最小|最低)\s*(?:的\s*)?SIMD\s*利用率/i.test(p.prompt))return null;
 const blocks=[...p.stem.matchAll(/\x60{3}(?:cuda|cpp|c\+\+|c)?[ \t]*\n([\s\S]*?)\x60{3}/gi)];
 if(blocks.length!==1)return null;
 const text=p.stem.replace(blocks[0][0],'').toLowerCase().replace(/\s+/g,'');
 if(/dwf|动态warp|动态线程束|最大|最高|均为|全为|非负|非正|正数|负数|概率|固定取值|已知(?:数组|输入)|[a-z]\[.*?\][=<>]/.test(text))return null;
 if(/大于零|小于零|均[是为]|全部|都[为是]|开销不等|[另还也并且但]计|(?<!不)计入|每(?:个)?线程(?:执行|运行)(?![一1]次)/.test(text))return null;
 if(!/只计(?:算)?(?:浮点)?算术(?:指令)?和[两2]次依赖数据的比较/.test(text)||
   !/(?:忽略|不计)(?:下标计算、)?边界检查/.test(text)||
   !/(?:没有任何活跃lane|所有lane均不活跃).{0,12}warp不发射/.test(text)||
   !/(?:一个|1个)(?:含有\d+个线程的)?线程块/.test(text)||!text.includes('lane连续编号'))return null;
 const widths=new Set();
 const rest=text.replace(/warp(?:由|有|大小为|大小是|大小=|包含)(\d+)(?:个(?:线程|lane))?|(\d+)个simdlane/g,(_,a,b)=>{
  widths.add(Number(a||b));return '';
 });
 const counts=new Set(Array.from(rest.matchAll(/(\d+)个线程(?!块)/g),m=>+m[1]));
 if(widths.size!==1||counts.size!==1)return null;
 const [w]=widths,[threads]=counts;
 if(!(w>0&&w<=1024&&threads>0&&Number.isSafeInteger(threads)&&threads<=1024))return null;
 const kernel=parseKernel(blocks[0][1]);
 if(!kernel)return null;
 // Each issued instruction consumes at least one active lane. With one lane
 // passing both predicates per nonempty warp, all extra slots hit that bound.
 // Issuing fewer such slots can only increase the weighted average.
 const n=Math.min(threads,kernel.end),warps=Math.ceil(n/w),extra=kernel.conditional;
 const work=2*n+extra*warps,capacity=w*warps*(2+extra),ratio=work/capacity;
 const choice=matchOptions(p,ratio);
 if(choice===null)return null;
 const value=(ratio*100).toFixed(4)+'%';
 const why='边界内有 '+n+' 个线程，覆盖 '+warps+' 个非空 warp。每个线程先执行一次乘法和一次比较。每束只让一个 lane 通过两次判断，后续 '+extra+' 条指令都发射且各仅一个 lane 活跃。最小利用率为 (2×'+n+'+'+extra+'×'+warps+') / ('+w+'×'+warps+'×'+(2+extra)+') = '+work+' / '+capacity+'。';
 return {kind:'simd-min',value,choice,unit:'',why,reply:(choice?choice+'\n':'')+value+'。'+why};
}
module.exports={solve};
