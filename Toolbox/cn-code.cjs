'use strict';
const {num,positive,calc,select,exact,result,scalar}=require('./cn-quantities.cjs');
const {same}=require('./cn-polynomial.cjs');
const {simulate}=require('./simt-stack.cjs');

function indexing(x){
 const {s,question:q,pairs}=x;
 if(/矩阵加法/.test(s)&&/行主序/.test(s)&&!(/转置|列主序|带填充|pitch/.test(s))){
   const lim=s.match(/if\s*\(\s*(\w+)\s*<\s*(\w+)\s*&&\s*(\w+)\s*<\s*(\w+)\s*\)/);
   if(!lim||!/rows|height/.test(lim[2])||!/cols|width/.test(lim[4]))return null;
   const idx=lim[1]+'*'+lim[4]+'+'+lim[3];
   const refs=v=>[...v.matchAll(/\w+\[([^\]]+)\]/g)].map(m=>m[1]);
   if(!pairs.length||!pairs.every(([,v])=>refs(v).length===3&&/\]\s*=\s*\w+\[[^\]]+\]\s*\+/.test(v)))return null;
   const why='行主序每行跨过列数个元素，输出及两个输入均使用 '+idx+'。';
   return select(x,'行主序下标',v=>refs(v).every(t=>same(t,idx)),why)||exact(x,'行主序下标','没有合适选项，三个下标均为 '+idx,why);
 }
 if(!/向量加法/.test(s)||!pairs.length)return null;
 if(/处理第二个元素/.test(q)&&/两段/.test(s)&&/相邻/.test(s)){
   const correct=idx=>pairs.filter(([,v])=>{
     const guard=v.match(/if\s*\(\s*([^<]+)<\s*n\s*\)/);
     const refs=[...v.matchAll(/\w+\[([^\]]+)\]/g)];
     return guard&&same(guard[1],idx)&&refs.length===3&&refs.every(t=>same(t[1],idx))&&/\]\s*=\s*\w+\[[^\]]+\]\s*\+/.test(v);
   });
   const seg=correct('i+blockdim.x'),adj=correct('i+1');
   if(seg.length!==1||adj.length!==1)return null;
   return result('分段与相邻',''+seg[0][0],'','分段布局需检查 i+blockDim.x<n。相邻布局用 '+adj[0][0]+'，处理前检查 i+1<n。');
 }
 if(!/下标|映射|索引|布局|初始化/.test(q))return null;
 const n=/每(?:个)?线程(?:计算|处理)(?:两|2)个/.test(s)?2:/每(?:个)?线程(?:计算|处理)(?:一|1)个/.test(s)?1:0;
 if(!n||/grid.stride|多维|二维/.test(s))return null;
 const match=expr=>pairs.filter(([,v])=>same(v.replace(/^(?:int\s+)?\w+\s*=\s*/,'').replace(/;$/,''),expr));
 const segment=match(n+'*blockidx.x*blockdim.x+threadidx.x');
 const adjacent=match(n+'*(blockidx.x*blockdim.x+threadidx.x)');
 if(/合并访存/.test(s)&&/相邻/.test(s)&&n===2&&segment.length===1&&adjacent.length===1&&/分别|两种/.test(s))
   return result('访存布局',segment[0][0],'','标量合并要求同一次操作相邻 lane 的地址步距为 1。每线程处理相邻两项则选 '+adjacent[0][0]+'，步距为 2，两种要求冲突。');
 const split=/两段|分段|下一段/.test(s);
 if(n>1&&!split&&!/相邻/.test(s))return null;
 const ok=split?segment:adjacent;
 return ok.length===1?result('线程下标',ok[0][0],'','块首下标为 blockIdx.x×blockDim.x×'+n+'，再加 threadIdx.x×'+(split?1:n)+'。'):null;
}

function transfer(x){
 const {s,question:q,pairs}=x;
 if(/页锁定|固定内存|pinned/.test(s)&&/分配/.test(q)&&!/映射|可移植|写合并/.test(s)){
   const bytes=num(s,/(\d+)字节/);
   const variable=s.match(/为([a-z_]\w*)分配/);
   if(!bytes||!variable)return null;
   return select(x,'主机内存分配',v=>{
     const m=v.replace(/\s+/g,'').match(/^(cudahostalloc|cudamallochost)\((?:\(void\*\*\))?&(\w+),(\d+)(?:,(cudahostallocdefault|0))?\);?$/);
     return m&&m[2]===variable[1]&&+m[3]===bytes&&Boolean(m[4])===(m[1]==='cudahostalloc');
   },'页锁定主机分配函数的输出参数需要传入指针地址，再给出字节数。cudaHostAlloc 还需要标志参数。');
 }
 if(/有效带宽/.test(s)&&/矩阵乘/.test(s)&&/fp32|fp64/.test(s)&&/c\s*\+=\s*a\s*\*\s*b/.test(s)&&/gib\/s/.test(s)&&/gb\/s/.test(s)){
    const a=s.match(/(\d+)\s*x\s*(\d+)矩阵/),ms=num(s,/(\d+(?:\.\d+)?)\s*ms/);
    if(!a||a[1]!==a[2]||!ms||!/每个矩阵各读一次|读每个矩阵一次/.test(s))return null;
    const bytes=4*a[1]*a[2]*(/fp32/.test(s)?4:8);
    const gb=bytes/ms/1e6,gib=bytes/ms*1000/(2**30);
    if(!positive(bytes)||!Number.isFinite(gib))return null;
    const why='三次读、一次写，共 '+bytes+' 字节，除以 '+ms+' ms，约 '+gb.toFixed(2)+' GB/s 或 '+gib.toFixed(2)+' GiB/s。';
    const hits=pairs.filter(([,v])=>Math.round(/gib/.test(v)?gib:gb)===scalar(v));
    return result('有效带宽',hits.length===1?hits[0][0]:'',gb.toFixed(2)+' GB/s，'+gib.toFixed(2)+' GiB/s',why);
 }
 return null;
}

function bitAnswer(x,bits,why){
 const found=x.pairs.filter(([,v])=>v.replace(/^0b/,'')===bits);
 if(!found.length)return exact(x,'活跃掩码',bits,why);
 return found.length===1?result('活跃掩码',found[0][0],bits,why):null;
}
function masks(x){
 const {s,question:q}=x;
 if(!/活跃掩码|活动掩码/.test(q))return null;
 const active=s.match(/初始(?:warp)?掩码(?:为|是|=|:)?([01]{2,128})/);
 const pred=s.match(/结果(?:为|是|=|:)?\[([tf,\s]+)\]/);
 const right=/lane\s*0(?:放|列)?在最?右/.test(s);
 const left=/lane\s*0(?:放|列)?在(?:最)?(?:左|前)|从左到右.*lane\s*0开始/.test(s);
 if(!active||!pred||left===right)return null;
 const cond=pred[1].replace(/[,\s]/g,'');
 const question=s.split(/[。?]/).findLast(v=>/活跃掩码|活动掩码/.test(v))||'';
 const branch=question.match(/(?:\(|^|[, ])(if|else)块/);
 if(!branch||cond.length!==active[1].length)return null;
 if(right&&!/按lane\s*0到\d+给出|按lane编号递增/.test(s))return null;
 const order=right?[...cond].reverse().join(''):cond;
 const want=branch[1]==='if'?'t':'f';
 const bits=[...active[1]].map((v,i)=>order[i]===want?v:'0').join('');
 return bitAnswer(x,bits,'按给定位序将父掩码与'+(want==='t'?'谓词':'谓词的补集')+'相交。');
}

// Translate only structured, fully labelled CUDA teaching snippets into the
// existing bounded SIMT interpreter. An unsupported statement cancels the pass.
function labelled(x,p){
 const {s,question:q}=x;
 if(!/\/\/\s*pc\s*=/i.test(p.stem)||!/第一个warp|首个warp/.test(s)||/return\b|break\b|continue\b|初始掩码|父掩码|第[二三四]个warp/.test(s))return null;
 const w=num(s,/warp大小(?:为|是|=)(\d+)/);
 if(!positive(w)||w>128)return null;
 const match=p.stem.match(/__global__\s+void\s+\w+\s*\(\s*\)\s*\{([\s\S]+?)^\s*\}\s*$(?![\s\S]*?^\s*}\s*$)/m);
 if(!match)return null;
 const consts=Object.create(null);
 for(const m of p.stem.matchAll(/constexpr\s+int\s+([a-zA-Z_]\w*)\s*=\s*(\d+)\s*;/g))consts[m[1]]=+m[2];
 const code=[],joins=new Set(),labels=new Set();
 let id='',after=false,depth=0;
 for(const line of match[1].split('\n')){
   const [stmt,comment='']=line.trim().split('//'),t=stmt.trim(),label=comment.match(/^\s*pc\s*=\s*([a-zA-Z]\w*)/i)?.[1];
   if(!t&&!label)continue;
   if(label){if(labels.has(label))return null;labels.add(label)}
   const pre=label?label+': ':'';
   if(/^}\s*else\s*{$/.test(t)){
     if(depth<=0)return null;
     code.push('} else {',pre+'op;');after=false;continue;
   }
   if(t==='}'){
     if(--depth<0||label)return null;
     code.push('}');after=true;continue;
   }
   if(after&&label)joins.add(label.toLowerCase());
   after=false;
   const idx=t.match(/^int\s+(\w+)\s*=\s*threadIdx\.x\s*;$/);
   if(idx&&!id){id=idx[1];code.push(pre+'op;');continue}
   if(!t||/^__syncthreads\s*\(\s*\);$/.test(t)){code.push(pre+'op;');continue}
   if(/^if\s*\(.*\)\s*\{$/.test(t)&&id){
     code.push(pre+t.replace(new RegExp('\\b'+id+'\\b','g'),'tid'));depth++;continue;
   }
   return null;
 }
 if(depth||!id)return null;
 let run;
 try{run=simulate(code.join('\n'),Array.from({length:w},(_,i)=>i),consts)}catch{return null}
 if(/重汇聚点|重汇合点/.test(q))return select(x,'结构化重汇聚',v=>joins.has(v),'不含提前退出时，沿每个 if/else 的两条路径找到共同后继。');
 if(/多少条指令.*发散|导致.*发散.*指令数/.test(q))return calc(x,'分支发散',run.splitPCs,'逐层对当前活跃 lane 求值。只有两条路径都非空才计一次。');
 if(!/活跃掩码/.test(q))return null;
 const pc=[...q.matchAll(/(?:指令|pc\s*=\s*)([a-z]\w*)/g)].at(-1)?.[1];
 const left=/lane\s*0(?:放|列)?在最?左/.test(s),right=/lane\s*0(?:放|列)?在最?右/.test(s);
 if(!pc||left===right||![...labels].some(l=>l.toLowerCase()===pc))return null;
 const event=run.events.find(e=>e.pc?.toLowerCase()===pc);
 const live=new Set(event?.active??[]);
 const bits=Array.from({length:w},(_,i)=>live.has(left?i:w-1-i)?'1':'0').join('');
 return bitAnswer(x,bits,'模拟首个 warp，PC='+pc.toUpperCase()+' 的活跃 lane 为 '+([...live].join('、')||'空集')+'。');
}
function count(x){
 const {s,question:q}=x;
 const threads=num(s,/启动一个(?:含有|有|包含)(\d+)个线程的线程块/);
 const w=num(s,/warp由(\d+)个线程组成/)??num(s,/warp大小为(\d+)/);
 if(!positive(threads)||threads>1024)return null;
 if(/启动多少个warp/.test(q)&&positive(w))
    return calc(x,'启动线程束',Math.ceil(threads/w),'启动束数是每块线程数除以束宽向上取整，后续分支不改变启动数。');
 const cond=q.match(/进入条件([a-z]\w*)\s*<\s*(\d+)/);
 if(cond&&new RegExp('\\b'+cond[1]+'\\s*=\\s*threadidx\\.x').test(s))
   return calc(x,'有效线程',Math.min(threads,+cond[2]),'线程编号从零开始，并受块大小和判断上界双重限制。');
 return null;
}
module.exports={solve:(x,p)=>indexing(x)||transfer(x)||masks(x)||labelled(x,p)||count(x)};
