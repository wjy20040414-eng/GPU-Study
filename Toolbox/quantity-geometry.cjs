'use strict';
const {shape}=require('./calculator.cjs');
function pair(s,...patterns){
 const map=new Map();
 for(const pattern of patterns)for(const m of s.matchAll(pattern)){
  const a=m.slice(1).filter(x=>x!=null).map(Number);
  map.set(a.join(':'),a);
 }
 if(map.size>1)throw Error('inconsistent dimensions');
 return [...map.values()][0]||[];
}
function warpSize(s,one){
 return one(s,/warpsize(?:is|of|=|为)?(\d+)/g,/warp(?:宽度|大小)(?:为|=|是)?(\d+)/g,
  /每个?warp(?:含有|有|包含)?(\d+)个?线程/g,/(\d+)threads?\/warp/g,/warp(\d+)条lane/g)??32;
}
function conv({s,q,one,all,match,keys,opts,canon,chosen}){
 if(!/卷积|convolution/.test(s)||/dilat|膨胀|空洞|多通道|channels?|separable|深度可分离|改为|替换|池化/.test(s))return;
 for(const word of s.matchAll(/(?:步长|stride)(?:为|是|=|of|is)?(?![a-z])(\d+)?/g))if(+word[1]!==1)return;
 const arr=k=>s.match(new RegExp(k+'=[{\\[](-?\\d+(?:,-?\\d+)+)[}\\]]'))?.[1].split(',').map(Number);
 const a=arr('n'),b=arr('m');
 if(a&&b&&b.length<=a.length&&/完全卷积|同尺寸卷积|有效卷积/.test(q)){
  const N=a.length,K=b.length;
  if(/有效.*同尺寸.*完全卷积/.test(q)&&/连续元素相同/.test(q)&&/不翻转/.test(s)){
   return match('卷积重叠区',N-K+1,'有效卷积的所有完全重叠窗口也依次出现在同尺寸和完全卷积中，公共连续段长度为 '+N+'−'+K+'+1 = '+(N-K+1)+'。','width');
  }
  if(/同尺寸卷积/.test(q)&&!/(?:每侧|单侧|左边|右边|一侧|剔除|跳过|非零|不计|忽略)/.test(q)){
   if(/填充.*(?:halo|单元|元素)/.test(q))return match('同尺寸卷积填充',K-1,'步长 1，要保持输出长度，左右合计补 '+K+'−1 = '+(K-1)+' 个位置。','width');
   if(/乘法/.test(q))return match('卷积乘法次数',N*K,'按直接实现计入补零乘法，'+N+' 个窗口各做 '+K+' 次乘法，共 '+N*K+' 次。','ops');
  }
  if(/完全卷积/.test(q)&&/p的?(?:尺寸|大小|长度)|输出长度/.test(q))
   return match('完全卷积输出长度',N+K-1,'掩码从两端各重叠一个元素分别开始和结束，共 '+N+'+'+K+'−1 = '+(N+K-1)+' 个位置。','width');
  return;
 }
 if(!/tile|分块/.test(s)||/共享内存.*字节|bytes|warp.*(?:active|效率)|实际访存|不含halo|exclud.*halo|partialtile|boundarytile/.test(s))return;
 const dim=/3dconvolution|三维卷积/.test(s)?3:/2dconvolution|二维卷积/.test(s)?2:/1dconvolution|一维卷积/.test(s)?1:0;
 if(!dim)return;
 function side(tile){
  const a=tile?'(?:outputtiles?|输出分块|输出块)':'(?:masks?|filters?|卷积核|掩码)';
  const square=dim===2?'square|正方形':dim===3?'cube|立方体':'';
  let side;
  if(dim===1)side=one(s,new RegExp(a+'(?:width|宽度|长度)(?:为|是|is|of|=)?(\\d+)','g'));
  else side=one(s,new RegExp(a+'(?:is|of)?a?(?:'+square+')with(\\d+)(?:elements?)?on(?:each|every)side','g'),
    new RegExp(a+'(?:是|为)(?:每边|边长)(?:有|为)?(\\d+)个?(?:元素)?的?(?:'+square+')','g'));
  const d=dim===3?'(\\d+)[x×*](\\d+)[x×*](\\d+)':'(\\d+)[x×*](\\d+)';
  const explicit=dim===1?[]:pair(s,new RegExp(d+a,'g'),new RegExp(a+'(?:size)?(?:of|为|是|is|=)?'+d,'g'));
  if(side&&explicit.length&&!explicit.every(v=>v===side))return [];
  return side?Array(dim).fill(side):explicit;
 }
 const out=side(true),mask=side(false);
 if(/趋势|trend/.test(q)&&/平均访问|averagenumberoftimes/.test(q)&&/输入分块宽度|inputtilewidth/.test(q)&&mask.length===dim&&all(...mask)&&mask.every(v=>v>1)){
  const n=mask.reduce((a,b)=>a*b,1);
  if(!all(n))return;
  const trend=keys.map(k=>canon(opts[k]).match(/^(increases|decreases|增加|下降)(?:withthewidthof(?:the)?tilesizewithalimitof|,极限为)(\d+)$/));
  if(trend.every(Boolean)){
   const h=keys.filter((_,i)=>/^(increases|增加)$/.test(trend[i][1])&&Number(trend[i][2])===n);
   if(h.length===1)return chosen('卷积分块复用极限','平均访问次数等于核元素数乘以输出与输入分块的体积比。块宽增大时该比值单调趋于 1，故平均次数递增，极限为 '+mask.join('×')+' = '+n+'。',h);
  }
  return;
 }
 if(out.length!==dim||mask.length!==dim||!all(...out,...mask))return;
 const input=out.map((v,i)=>v+mask[i]-1);
 const prod=v=>v.reduce((a,b)=>a*b,1);
 const elems=prod(input),uses=prod(out)*prod(mask);
 if(!all(elems,uses))return;
 const why='按步长 1，输入分块各维为输出边长加对应核宽减 1。输入为 '+input.join('×')+'，共 '+elems+' 个元素。';
 if(/(?:averag|平均|复用|读取次数减少|ratioofglobalmemoryreduction)/.test(q)&&/access|访问|复用|读取次数减少|ratioofglobalmemoryreduction/.test(q)){
  if(/不计.*补零|写入|write|每个输出|peroutput|excluding.*zero/.test(q))return;
  return match('分块输入的平均复用次数',uses/elems,why+'完整块的 '+prod(out)+' 个输出各引用 '+prod(mask)+' 次输入，平均 '+uses+'/'+elems+' = '+Number((uses/elems).toFixed(6))+' 次。','ratio',true);
 }
 if(/divergen|发散/.test(q)&&dim===2&&mask.every(n=>n%2===1)&&!/one.*thread.*output|输出.*线程映射|只.*输出线程|每个输出.*线程/.test(s)){
  const warp=warpSize(s,one);
  if(elems>1024||!all(warp)||warp>1024)return;
  const [x,y]=mask.map(n=>(n-1)/2);
  let mixed=0;
  for(let t=0;t<elems;t+=warp){
   const count=Math.min(warp,elems-t);let inside=0;
   for(let i=t;i<t+count;i++){
    const u=i%input[0],v=Math.floor(i/input[0]);
    if(u>=x&&u<x+out[0]&&v>=y&&v<y+out[1])inside++;
   }
   if(inside>0&&inside<count)mixed++;
  }
  return match('卷积分块分歧束数',mixed,why+'按每个输入位置一个线程、居中输出、x 最快、每束 '+warp+' 线程，逐束检查是否同时含输出与 halo 区线程，共 '+mixed+' 束。','warps');
 }
 if(/howmanyelements.*inputtile|输入分块.*多少个?元素|输入块.*元素数/.test(q))
  return match('卷积分块元素数',elems,why,'width');
 if(/whatistheinputtilewidth|输入分块宽度(?:为多少|是多少)|输入块的?宽度多少/.test(q)&&dim===1)
  return match('卷积输入宽度',input[0],why,'width');
}
function matrix({s,q,all,one,match}){
 if(!/matrix(?:-matrix)?multiplication|矩阵乘|矩阵相乘/.test(s)||/transpose|转置|错位|未对齐|misalign|unalign|stride|跨步/.test(s))return;
 const [x,y]=pair(s,/(\d+)[x×*](\d+)tiles?/g,/(?:tilesize|分块大小|每个分块)(?:为|是|is|=)?(\d+)[x×*](\d+)/g);
 if(!all(x,y)||x!==y||x*y>1024)return;
 if(/reductionofmemorybandwidthusage|带宽使用量.*原来的/.test(q))
  return match('矩阵分块输入流量',1/x,'按完整方块复用，A、B 的输入块各装入一次，块内每个输入元素被 '+x+' 个输出复用。读取量为原来的 1/'+x+'。','ratio');
 if(/(?:dramburst|dram突发)/.test(q)&&/(?:one|single|一个)a(?:-matrix)?(?:tile|分块)/.test(q)&&!/每行需要|分别|elementby|不同.*阶段/.test(q)){
  const bytes=one(s,/(?:dramburstsize|dram突发(?:传输)?大小)(?:为|是|=|of|is)(\d+)(?:bytes?|字节)/g);
  const widths=[[/fp32|single-precision|singleprecision|单精度/,4],[/fp64|double-precision|双精度/,8],[/fp16|半精度/,2]].filter(([r])=>r.test(s));
  if(!all(bytes)||widths.length!==1)return;
  const row=x*widths[0][1];
  if(row%bytes!==0)return;
  return match('矩阵分块突发读取',row*y/bytes,'按行首对齐，每行 '+x+'×'+widths[0][1]+' = '+row+' 字节。共 '+y+'×('+row+'/'+bytes+') = '+row*y/bytes+' 次突发。','bursts');
 }
 if(/loadingatiles|载入a分块/.test(q)&&/maximal|最大/.test(q)&&/divergence|发散/.test(q)&&/boundary|边界/.test(q)){
  const [w,h]=pair(s,/(?:squarematricesof|方阵大小为)(\d+)[x×*](\d+)/g);
  const warp=warpSize(s,one);
  if(!all(w,h,warp)||w!==h||x!==warp||h<x)return;
  return match('矩阵 A 分块装载分歧',w%x?y:0,'按行优先，每行恰为一束。K 维末块余 '+w%x+' 列，行方向完整的线程块中'+(w%x?'每行均有有效和越界线程，共 '+y+' 束分歧。':'没有横向部分有效的束。'),'warps');
 }
}
function reduction({s,q,one,all,match}){
 if(!/reductionkernel|归约核/.test(s)||!/divergence|分歧|发散/.test(q)||!/(?:warp|线程束)/.test(q))return;
 const block=one(s,/blocksize(?:is|of|=)(\d+)/g,/块大小(?:为|是|=)(\d+)/g);
 const iter=one(q,/(\d+)(?:st|nd|rd|th)iteration/g,/第(\d+)次迭代/g);
 const warp=warpSize(s,one);
 if(!all(block,warp,iter)||block>1024||warp>1024||!Number.isInteger(Math.log2(block))||iter>Math.log2(block))return;
 const interleaved=/simplereductionkernel|交错归约核/.test(s),sequential=/improvedreductionkernel|顺序归约核/.test(s);
 if(interleaved===sequential||/unroll|展开|twoelements|每线程两个|stride=|for\(/.test(s))return;
 const step=2**iter;let n=0;
 for(let k=0;k<block;k+=warp){
  let size=Math.min(block-k,warp),live=0;
  for(let t=k;t<k+size;t++)if(interleaved?t%step===0:t<block/step)live++;
  if(live&&live<size)n++;
 }
 return match('树形归约的分歧束数',n,'按'+(interleaved?'交错归约，第 '+iter+' 轮线程号是 '+step+' 的倍数才执行':'顺序归约，第 '+iter+' 轮仅前 '+block/step+' 个线程执行')+'。每 '+warp+' 个线程一束，同时含执行和跳过的有 '+n+' 束。','warps');
}
function grid({s,q,one,all,match,chosen,keys,opts,canon}){
 if(/convol|卷积|pixelperwarp|每线程(?:处理)?(?:两个|多个|[2-9])|多张|变换|旋转|交换|转置|stride|padding|偏移|rocm|opencl|矩阵分块|tile|每个线程.*多个元素/.test(s))return;
 const warp=warpSize(s,one);
 if(!all(warp)||warp>1024)return;
 if(/vectoraddition|向量加法/.test(s)&&/eachthreadcalculatesoneoutputelement|每个?线程(?:计算|处理)一个(?:输出)?元素/.test(s)){
  const n=one(s,/vectorlength(?:is|=|of)(\d+)/g,/向量长度(?:为|=|是)(\d+)/g);
  const bx=one(s,/blocksize(?:is|of|=)(\d+)/g,/块大小(?:为|=)(\d+)/g);
  if(!all(n,bx)||bx>1024||/gridstride|循环|grid(?:dim|size)(?:is|of|=)\d+/.test(s))return;
  const g=shape({w:n,h:1,bx,by:1,warp});if(!g)return;
  const why='每线程一个元素，最小覆盖需要 ⌈'+n+'/'+bx+'⌉ = '+g.blocks+' 个块，启动 '+g.threads+' 个线程。';
  if(/warps?.*divergence|发散.*线程束/.test(q)&&!/uniform|未发散|not.*divergence/.test(q))
   return match('向量边界分歧',g.mixed,why+'末块按 '+warp+' 个线程一束检查，有 '+g.mixed+' 束真假并存。','warps');
  if(/howmanythreadswillbeinthegrid|整个网格.*启动.*线程/.test(q))
   return match('向量网格线程数',g.threads,why,'threads');
  return;
 }
 if(!/picture|image|pixel|图像|图片|像素|matrixmultiplication/.test(s))return;
 const code=/blockidx\.x\*blockdim\.x\+threadidx\.x/.test(s)&&/blockidx\.y\*blockdim\.y\+threadidx\.y/.test(s);
 if(!code&&!/每个?线程处理一个像素|onepixelperthread/.test(s))return;
 if(code&&(!/row<m\).*col<n\)|row<width\).*col<width\)/.test(s)||/blockidx\.z|threadidx\.z/.test(s)))return;
 let width=one(s,/(\d+)pixels?inthe[x]/g,/(?:水平方向|图片宽度|宽度为)(\d+)个?像素/g,/[，,]n=(\d+)/g);
 let height=one(s,/(\d+)pixels?inthe[y]/g,/(?:垂直方向|图片高度|高度为)(\d+)个?像素/g,/[，,。]m=(\d+)/g);
 const [w,h]=pair(s,/ona(\d+)[x×*](\d+)matrix/g);
 if(w===h&&w&&width==null&&height==null){width=w;height=h}
 const [bx,by]=pair(s,/(\d+)[x×*](\d+)(?:arrayofthreads|的?二维线程块|的?线程块)/g,
  /(?:blocksizeof|线程块大小为)(\d+)[x×*](\d+)/g);
 if(!all(width,height,bx,by)||bx*by>1024)return;
 const g=shape({w:width,h:height,bx,by,warp});if(!g)return;
 const why='按最小覆盖，网格 '+g.nx+'×'+g.ny+'，每块 '+bx+'×'+by+' 个线程。';
 const per=Math.ceil(bx*by/warp),location=/blockidx\.[xy]=\d+|lastblock|最后一块|最后一个线程块/.test(q);
 if(location){
  const last=/lastblock|最后一块|最后一个线程块/.test(q);
  const ix=one(q,/blockidx\.x=(\d+)/g)??(last?g.nx-1:-1);
  const iy=one(q,/blockidx\.y=(\d+)/g)??(last?g.ny-1:-1);
  if(ix<0||iy<0||ix>=g.nx||iy>=g.ny)return;
  const x=Math.min(bx,width-ix*bx),y=Math.min(by,height-iy*by),n=x*y,invalid=bx*by-n;
  const details=why+'块 ('+ix+','+iy+') 的有效范围 '+x+'×'+y+' = '+n+' 个线程，越界 '+invalid+' 个。';
  if(/divided|有效和无效/.test(q)){
   const hits=keys.filter(k=>{
    const m=canon(opts[k]).match(/^(\d+)(?:and|和|、)(\d+)$/);
    return m&&+m[1]===n&&+m[2]===invalid;
   });
   if(hits.length===1)return chosen('末块有效与无效线程',details,hits);
  }
  if(/无效线程|越界线程/.test(q))return match('块内无效线程',invalid,details,'threads');
  if(/有效线程/.test(q))return match('块内有效线程',n,details,'threads');
  return;
 }
 const ask=q.split(/howmany|[。?}]/).filter(Boolean).at(-1)||'';
 if(/仅.*方向|x方向|y方向|每行|每列|perrow|perblock|activewarp|活跃warp/.test(ask))return;
 if(/分支发散|divergence|分歧/.test(ask)&&/warp|线程束/.test(ask)){
  const uniform=/未发生|没有发生|没有分歧|不发散|without|nondiverg/.test(ask);
  return match('图像边界分支',uniform?g.warps-g.mixed:g.mixed,why+'每束 '+warp+' 线程。共 '+g.warps+' 束，逐块检查有效区与越界区同时存在的束共 '+g.mixed+' 个，未分歧的有 '+(g.warps-g.mixed)+' 束。','warps');
 }
 if(/warpswillbegenerated|总共生成多少个?warp|总共.*线程束/.test(ask))
  return match('二维网格线程束',g.warps,why+'每块 ⌈'+bx*by+'/'+warp+'⌉ = '+per+' 束，共 '+g.warps+' 束。','warps');
 if(/线程块数量|网格.*块数|howmanyblocks/.test(ask))
  return match('二维网格线程块',g.blocks,why+'块数为 '+g.blocks+'。','blocks');
 if(/simd利用率/.test(q)&&/处理像素的线程数与总线程数之比/.test(q))
  return match('有效线程比例',width*height/g.threads,why+'有效线程占比为 '+width*height+'/'+g.threads+'。','ratio',/四舍五入|近似/.test(q));
}
module.exports=p=>[conv(p),matrix(p),reduction(p),grid(p)];
