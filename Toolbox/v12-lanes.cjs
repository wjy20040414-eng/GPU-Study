'use strict';
// Restrict direct answers to closed, numeric questions. The existing bounded SIMT
// interpreter evaluates predicates in CUDA order, never as JavaScript source.
const {split}=require('./paper.cjs');
const {simulate}=require('./simt-stack.cjs');
const compact=t=>t.replace(/[\s\x60]/g,'').replaceAll('−','-').toLowerCase();
const one=(s,re)=>{const a=[...s.matchAll(re)];return a.length===1?a[0]:null};
const bounded=(n,limit)=>Number.isInteger(n)&&n>0&&n<=limit;
function width(s){
  // Separate explicit width declarations from warp IDs (e.g. "warp 1").
  const declarations=[
    /(?:(?:warp|线程束)的?(?:大小|宽度|长度|size|宽)|束宽|每组最多)(?:设置为|指定为|取值为|取|设为|为|是|=|:)?(\d+)/g,
    /(?:warp|线程束)(?:=|:)(\d+)/g,
    /(\d+)(?:个?线程|条?lane)(?:的|(?:构成|组成)一?个?)?(?:warp|simd|线程束)/g,
    /(?:warp|线程束)(?:含有?|共|共有|一共|一共有|有|的|包含|由)(\d+)(?:个?线程|条?lane)/g,
    /每个?(?:warp|线程束)(\d+)(?:个?线程|条?lane)/g
  ];
  const all=declarations.flatMap(re=>[...s.matchAll(re)].map(m=>+m[1]));
  if(!all.length)return /warp|cuda|__ballot_sync/.test(s)&&!/束宽|(?:warp|线程束)的?(?:大小|size|宽|长度|=|:)/.test(s)?32:0;
  return new Set(all).size===1&&bounded(all[0],128)?all[0]:0;
}
function pick(p,kind,why,read,value){
  const options=p.keys.map(k=>read(compact(p.opts[k]).replace(/[。.]$/,'')));
  if(options.some(v=>v==null))return null;
  if(read===decimal){
    const units={'warp-mixed':'warp','block-slice':'线程','mask-count':'线程','warp-regroup':'组','lane-votes':'位','block-warps':'warp','last-warp':'线程','join-count':'线程'};
    if(p.keys.some(k=>{const u=compact(p.opts[k]).match(/线程|warp|组|位|次/)?.[0];return u&&u!==units[k]}))return null;
  }
  const hits=p.keys.filter((_,i)=>options[i]===value);
  if(hits.length!==1)return null;
  const choice=hits[0];
  return {kind,choice,explanation:why,why,reply:choice+'\n'+why};
}
const decimal=t=>/^\d+(?:个?(?:线程|warp|组|位|次)|个)?$/.test(t)?parseInt(t,10):null;
function coordinate(p,s,w){
  if(/有效|边界|越界|发散|活跃|无效|偏移|从1|一开始|全局编号|每个sm/.test(s))return null;
  const block=one(s,/(?:blockdim|线程块维度|维度|线程块尺寸|线程块大小)(?:是|为|=)?\((\d+,\d+(?:,\d+)?)\)/g);
  if(!block)return null;
  const dims=block[1].split(',').map(Number),size=dims.reduce((a,b)=>a*b);
  if(!bounded(size,1024)||(dims[2]||0)>64)return null;
  const grid=one(s,/griddim=\((\d+,\d+(?:,\d+)?)\)/g);
  const fixed=one(s,/blockidx\.([xyz])==?(\d+)(?![\d+\-*/%])/g);
  if(grid&&fixed&&/统计|只看|限定/.test(s)&&/启动.*(?:多少个?线程|线程总数)|总共.*多少个?线程/.test(s)&&
      !/threadidx|warp|线程块数/.test(s)&&s.match(/blockidx/g)?.length===1){
    const count=grid[1].split(',').map(Number),axis='xyz'.indexOf(fixed[1]);
    if(!(count[axis]>+fixed[2])||count.some((n,i)=>!bounded(n,i?65535:2147483647)))return null;
    count[axis]=1;
    const n=count.reduce((a,b)=>a*b);
    if(!Number.isSafeInteger(n*size))return null;
    return pick(p,'block-slice','固定 blockIdx.'+fixed[1]+' 后有 '+count.join('×')+' = '+n+' 块，每块 '+size+' 个线程，共 '+n*size+' 个。',decimal,n*size);
  }
  const loc=one(s,/threadidx(?:是|为|=)\((\d+,\d+(?:,\d+)?)\)/g);
  if(w&&!/threadidx|grid|blockidx|无效|利用率|填充|分支|sm|剩余|整个网格|块数|只统计|驻留|屏蔽|退出|返回/.test(s)){
    const count=Math.ceil(size/w);
    const note='每块 '+dims.join('×')+' = '+size+' 个线程。每个 warp 容纳 '+w+' 个线程，向上取整得 '+count+' 个 warp。';
    if(/(?:每个?(?:线程)?块|块内)(?:共|共有|需要|有)?(?:多少|几)个?warp/.test(s))return pick(p,'block-warps',note,decimal,count);
    if(/最后一?个?warp(?:中|内)?(?:有|含|包含|共有)?(?:多少|几)个?线程/.test(s)){
      const last=size-(count-1)*w;
      return pick(p,'last-warp',note+'最后一组有 '+size+' - '+(count-1)+'×'+w+' = '+last+' 个线程。',decimal,last);
    }
  }
  if(!loc||/全局|grid|blockidx/.test(s))return null;
  const pos=loc[1].split(',').map(Number);
  if(pos.length!==dims.length||pos.some((v,i)=>v>=dims[i]))return null;
  const [x,y,z=0]=pos,[dx,dy]=dims;
  const tid=x+dx*(y+dy*z),index=Math.floor(tid/w),lane=tid%w;
  const why='x 变化最快。块内线性编号为 '+x+' + '+dx+'×('+y+' + '+dy+'×'+z+') = '+tid+'。';
  if(/线性(?:线程)?(?:编号|索引|id)/.test(s)&&!/warp|lane/.test(s))return pick(p,'thread-linear',why,decimal,tid);
  if(!w)return null;
  if(/warp(?:编号|号|id|索引)(?:为|是|等于)?(?:多少|几|\?)/.test(s)&&!/lane/.test(s))
    return pick(p,'thread-warp',why+'除以 '+w+' 取整，块内 warp 编号为 '+index+'。',decimal,index);
  if(/lane(?:编号|号|id|索引)(?:为|是|等于)?(?:多少|几|\?)/.test(s)&&!/warp编号/.test(s))
    return pick(p,'thread-lane',why+'除以 '+w+' 取余，lane 编号为 '+lane+'。',decimal,lane);
  if(!/warp/.test(s)||!/lane/.test(s))return null;
  const read=t=>{const m=t.match(/^warp(?:=|:)?(\d+)[,、]lane(?:=|:)?(\d+)$/);return m?m[1]+','+m[2]:null};
  return pick(p,'thread-warp-lane',why+'除以 '+w+' 商为 warp '+index+'，余数为 lane '+lane+'。',read,index+','+lane);
}
const lanes=n=>Array.from({length:n},(_,i)=>i);
function branch(expr,ids,offset=0){
  if(!expr||expr.length>120||!/^[a-z0-9%&|=<>!()^*/+\-≤≥≠]+$/.test(expr)||/--|\+\+|(?<!\w)0\d/.test(expr))throw Error('unsupported predicate');
  return simulate('if('+expr+'){op;}',ids,{},offset).events[0];
}
function divergence(p,s,w){
  if(!/一维|1维/.test(s)||/退出|return|嵌套|活跃掩码|blockidx|提前|不发散的warp|另一个|多个块|合计|全部块/.test(s))return null;
  s=s.replace(/一维block/g,'一维块').replace(/块共(?:计)?/g,'块有');
  const spec=one(s,/(?:一维(?:线程)?块(?:包含|含有?|有|共有|大小为)(\d+)个?线程|含(\d+)个?线程的?一维(?:线程)?块)/g);
  if(!spec)return null;
  const n=Number(spec[1]||spec[2]);
  if(!bounded(n,1024)||w<2)return null;
  const alias=one(s,/(?:设|令|int)(t|tid|idx|i)=threadidx\.x(?=[,。;?]|$)/g);
  if(/(?:设|令|int)(t|tid|idx|i)=/.test(s)&&!alias)return null;
  const count=t=>{
    let expr=t.replaceAll('threadidx.x','tid');
    if(alias)expr=expr.replace(new RegExp('\\b'+alias[1]+'\\b','g'),'tid');
    if(!/\b(?:tid|lane)\b/.test(expr))return null;
    const ids=[];
    for(let i=0;i<n;i+=w){
      const e=branch(expr,lanes(Math.min(w,n-i)),i);
      if(e.yes.length&&e.no.length)ids.push(i/w);
    }
    return ids;
  };
  if(/(?:不会|没有)[^,。?]{0,12}(?:发散|分歧)/.test(s)&&/条件|判断/.test(s)&&!/if\(|所有warp|全部warp|每个warp|不是|并非/.test(s)){
    return pick(p,'warp-uniform','按 '+w+' 个线程一组逐项判断，只有该项在每组内的条件值都一致，因此不会导致发散。',t=>count(t)?.length,0);
  }
  const pred=one(s,/if\(([^;{}]{1,120}?)\)(?=[a-z{,。时后])/g);
  if(!pred||s.match(/if\(/g)?.length!==1||!/(?:多少|几)个?warp[^。?]{0,30}(?:发散|既有[^。?]*也有)/.test(s)||
    /(?:不|未|没|无|并非|除)[^,。?]{0,16}(?:发散|分歧)|比例|百分|warp不|均未|每个warp[^。?]{0,8}均|发散以外/.test(s))return null;
  const ids=count(pred[1]);
  if(!ids)return null;
  return pick(p,'warp-mixed','按每 '+w+' 个线程分组，仅统计同时有真、假两类线程的 warp。满足的编号为 '+(ids.join('、')||'无')+'，共 '+ids.length+' 个。',decimal,ids.length);
}
function masks(p,s,w){
  if(w>32||/退出|提前|跳过|最高位|从1|lane0在左|部分线程|未满/.test(s))return null;
  const a=one(s,/(?:活跃|活动|初始|执行)掩码(?:为|是|=|:)?(0x[0-9a-f]+|0b[01]+)(?!\w)/g);
  const cond=one(s,/(?:分支条件|条件|谓词)(?:为|是|:)([^,。;?]+)/g)||
    one(s,/if\(([^;{}]{1,120}?)\)(?=[{,。时后])/g);
  if(a&&!cond&&+a[1]<2**w&&/(?:多少|几)个?活跃线程/.test(s)&&
    !/if|分支|谓词|条件|之后|执行后|再次|其中只有|只有部分|经过/.test(s)&&s.match(/掩码/g)?.length===1){
    const count=lanes(w).filter(i=>+a[1]>>>i&1).length;
    return pick(p,'mask-count','活跃掩码 '+a[1]+' 的二进制置位数为 '+count+'，每一位对应一个活跃线程。',decimal,count);
  }
  const target=one(s,/(真|假)(?:分支|路径)[^。?]{0,12}掩码/g);
  if(a&&cond&&target&&/lane/.test(cond[1])&&!/tid/.test(cond[1])&&/最低位对应lane0|lane0对应最低位|lane0在最?右/.test(s)){
    const bits=+a[1];
    if(!bits||bits>=2**w)return null;
    const e=branch(cond[1],lanes(w).filter(i=>bits>>>i&1));
    const ids=target[1]==='真'?e.yes:e.no;
    const value=ids.reduce((v,i)=>v+2**i,0);
    return pick(p,'lane-mask','只检查输入掩码 '+a[1]+' 中的活跃位。'+target[1]+'分支保留 '+ids.length+' 位，位 i 对应 lane i，结果为 0x'+value.toString(16).toUpperCase()+'。',t=>/^(?:0x[\da-f]+|0b[01]+)$/.test(t)?+t:null,value);
  }
  const ballot=one(s,/(\w)=__ballot_sync\((0x[0-9a-f]+)u?,([^;,]+)\);(?:int|unsigned)?([a-z])=__popc\(\1\);/g);
  if(!ballot||!/(?:完整|全体|满的|所有)/.test(s)||+ballot[2]!==2**w-1||
    !/lane/.test(ballot[3])||/tid/.test(ballot[3])||/只有|if\(|异或|移位|[+\-]=|\+\+|--/.test(s)||
    /[a-z][a-z0-9_]*=(?!=)/.test(s.replace(ballot[0],''))||
    !new RegExp(ballot[4]+'(?:的值|等于|结果|为|是)').test(s)||[...s.matchAll(/lane(\d+)/g)].some(m=>+m[1]>=w))return null;
  const yes=branch(ballot[3],lanes(w)).yes;
  return pick(p,'lane-votes','满足谓词的 lane 有 '+(yes.join('、')||'无')+'。投票掩码在所有参与线程中相同，__popc 返回 '+yes.length+'。',decimal,yes.length);
}
function join(p,s,w){
  if(!/内层(?:分支)?的?(?:重汇合|汇合|重汇聚)点/.test(s)||!/均无提前退出|没有线程提前退出/.test(s)||
    /外层|跳过|返回|return|break|continue|失活|重新激活/.test(s))return null;
  const ranges=[...s.matchAll(/(\d+)(?:到|至|~|-)(\d+)/g)];
  if(ranges.length!==2||!/(?:当前|初始)只有lane\d+(?:到|至|~|-)\d+活跃/.test(s)||
    !/其余活跃线程走(?:真|假)分支/.test(s))return null;
  const [[,a,b],[,c,d]]=ranges;
  if(!(+a<=+c&&+c<=+d&&+d<=+b&&+b<w))return null;
  const n=Number(b)-Number(a)+1;
  const why='内层两路均未退出，重汇合恢复分叉前的活跃集合，即 lane '+a+' 到 '+b+'，共 '+n+' 个线程。';
  if(/多少个?活跃线程/.test(s))return pick(p,'join-count',why,decimal,n);
  if(!/哪组lane活跃/.test(s))return null;
  return pick(p,'join-range',why,t=>{const m=t.match(/^(?:lane)?(\d+)(?:到|至|~|-)(\d+)$/);return m?m[1]+','+m[2]:null},a+','+b);
}
function utilization(p,s,w){
  if(!/利用率/.test(s)||/并行|重叠|同时发射|退出|跳过|break|continue|计入|加权|共同指令|公共指令|未知|不定/.test(s))return null;
  const loop=/循环/.test(s);
  let paths=[];
  if(loop){
    if(!/每轮循环体相同|每轮指令数相同/.test(s)||!/最长|最大轮数/.test(s))return null;
    paths=[...s.matchAll(/(\d+)个(?:线程)?(?:各|分别)?执行(\d+)轮/g)];
    if(paths.length!==s.match(/\d+轮/g)?.length)return null;
  }else{
    if(!/串行|依次发射|分别发射/.test(s)||!/忽略分支|不计分支/.test(s))return null;
    const first=one(s,/(\d+)个?线程(?:走|执行|进入|运行)(?:含有?|包含|执行)?\d+条指令/g);
    if(first&&Number(first[1])<w)s=s.replace(/(?:其余|剩余)(?:的)?线程(?=走|执行|进入|运行)/,(w-Number(first[1]))+'个线程');
    paths=[...s.matchAll(/(\d+)个?线程(?:走|执行|进入|运行)(?:含有?|包含|执行)?(\d+)条指令/g)];
    if(paths.length!==s.match(/\d+条/g)?.length)return null;
  }
  if(paths.length<2||paths.length>32||paths.some(m=>!bounded(+m[1],w)||!(+m[2]>=0&&+m[2]<1e8)))return null;
  if(paths.reduce((n,m)=>n+Number(m[1]),0)!==w)return null;
  const active=paths.reduce((v,m)=>v+m[1]*m[2],0);
  const duration=paths.reduce((v,m)=>loop?Math.max(v,+m[2]):v+Number(m[2]),0);
  if(!duration)return null;
  const capacity=w*duration;
  const why=paths.map(m=>m[1]+'×'+m[2]).join(' + ')+' = '+active+' 个有效槽。'+
    (loop?'最长循环执行 '+duration+' 轮':'各路依次发射 '+duration+' 条指令')+
    '，利用率为 '+active+'/('+w+'×'+duration+') ≈ '+Number((active/capacity*100).toFixed(4))+'%。';
  // Compare equivalent ratios with only floating point tolerance.
  return pick(p,'active-slots',why,t=>{
    const m=t.match(/^(\d+(?:\.\d+)?)(?:(%)|\/([1-9]\d*))?$/);
    if(!m)return null;
    const factor=m[2]?100:Number(m[3]||1);
    if(!Number.isFinite(+m[1])||!Number.isFinite(factor))return null;
    return Math.abs(+m[1]/factor-active/capacity)<1e-12;
  },true);
}
function regroup(p,s,w){
  if(!/(?:重组|重新编组|动态warp形成)/.test(s)||!/允许跨|任意重组/.test(s)||
    !/(?:最少|至少).*(?:组|warp|线程束)/.test(s)||!/只能执行一条路径|相同pc|同一条路径/.test(s)||
    /限制|不满|未满|禁止|不允许|不准|跨块|不同块|退出|路径相同/.test(s))return null;
  const count=one(s,/(\d+)个完整(?:warp|线程束)/g);
  const each=one(s,/每个?(?:warp|线程束)(?:各有|有|分别有)(\d+)个?线程(?:去|走|进入|执行)([a-z]\w*)[,、](\d+)个?线程(?:去|走|进入|执行)([a-z]\w*)/g);
  if(!count||!bounded(+count[1],1e6)||!each||Number(each[1])+Number(each[3])!==w||each[2]===each[4])return null;
  const a=+each[1]*count[1],b=+each[3]*count[1],sum=Math.ceil(a/w)+Math.ceil(b/w);
  return pick(p,'warp-regroup','按路径汇总后各有 '+a+' 和 '+b+' 个线程。每组容量 '+w+'，分别向上取整，合计 '+Math.ceil(a/w)+' + '+Math.ceil(b/w)+' = '+sum+' 组。',decimal,sum);
}
function solve(question){
  if(typeof question!=='string'||question.length>3500)return null;
  const p=split(question);
  if(p.keys.length<2||p.mode==='multi'||p.negative||p.broken||/【材料】|【公共|【图示】|【不清】/.test(p.stem))return null;
  const s=compact(p.prompt);
  if(/变为|改为|换成|更正|改成|调整为|未知|另有|不考虑以上|假设不同|分别是多少|不确定|无法判断|如图|图中|图示|补充|反转/.test(s))return null;
  const w=width(s);
  try{
    if(/threadidx=|blockidx\.|threadidx为|blockdim(?:=|为)\(/.test(s))return coordinate(p,s,w);
    if(!w)return null;
    if(/内层/.test(s))return join(p,s,w);
    if(/__ballot_sync|掩码/.test(s))return masks(p,s,w);
    if(/利用率/.test(s))return utilization(p,s,w);
    if(/重组|重新编组|动态warp/.test(s))return regroup(p,s,w);
    if(/发散|分歧|既有/.test(s))return divergence(p,s,w);
  }catch{return null}
  return null;
}
module.exports={solve,width};
