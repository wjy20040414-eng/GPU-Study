'use strict';
const Core=require('./calculator.cjs');
const {num,positive,calc,select,exact,result,scalar}=require('./cn-quantities.cjs');
const warpOf=s=>num(s,/(?:warp|线程束)(?:大小|宽度| size)(?:为|是|=|:)\s*(\d+)/)??32;
const maxBlock=s=>num(s,/每(?:个)?线程块最多(?:能|可)?(?:支持|容纳|包含|有)?(\d+)个?线程/);
function grid(x){
 const {s,question:q}=x;
 if(!/图像|像素|矩阵/.test(s)||/卷积|转置|每(?:个)?线程(?:处理|计算)(?:多个|两|[2-9])|步长|y方向变化最快|分块矩阵乘/.test(s))return null;
 const w=num(s,/x(?:即水平|\(水平方向\))?方向(?:\(水平方向\))?(?:有|为|上有)?(\d+)个?像素/)??num(s,/宽度(?:为)?(\d+)/)??num(s,/col\s*<\s*(\d+)/);
 const h=num(s,/y(?:即垂直|\(垂直方向\))?方向(?:\((?:竖直|垂直)方向\))?(?:有|为|上有)?(\d+)个?像素/)??num(s,/高度(?:为)?(\d+)/)??num(s,/row\s*<\s*(\d+)/);
 if(!positive(w,h))return null;
 if(/正方形线程块/.test(s)&&/最大值|最大线程数/.test(s)&&/网格.*维度/.test(q)){
   const b=Math.floor(Math.sqrt(maxBlock(s)));
   if(positive(b))return exact(x,'网格与线程块','grid=('+Math.ceil(w/b)+','+Math.ceil(h/b)+')，block=('+b+','+b+')','正方形边长取线程上限平方根的下整，各向覆盖向上取整。');
 }
 if(!/最小|最少/.test(s))return null;
 const d=s.match(/(\d+)\s*x\s*(\d+)(?:的)?线程块/)||s.match(/线程块(?:大小)?(?:为|是|=|由)(\d+)\s*x\s*(\d+)/);
 if(!d||+d[1]*+d[2]>1024)return null;
 const bx=+d[1],by=+d[2],warp=warpOf(s);
 const g=Core.shape({w,h,bx,by,warp});if(!g)return null;
 const why='网格 '+g.nx+'×'+g.ny+'，每块 '+Math.ceil(bx*by/warp)+' 束。';
 if(/最后(?:一个|一)块|最后一个线程块/.test(q)){
   const valid=((w-1)%bx+1)*((h-1)%by+1),idle=bx*by-valid;
   const msg=why+'末块有效 '+valid+'，无效 '+idle+'。';
   if(/划分|分别/.test(q))return select(x,'末块线程',v=>{
     const pair=v.match(/^(\d+)\s*(?:和|、|,|与)\s*(\d+)$/);
     return pair&&+pair[1]===valid&&+pair[2]===idle;
   },msg);
   if(/无效|越界|有效/.test(q))return calc(x,'末块线程',/无效|越界/.test(q)?idle:valid,msg);
   return null;
 }
 if(!/warp|线程束/.test(q))return null;
 if(/发散|分歧/.test(q)&&!/每块最多|每个线程块内|不发散/.test(q))return calc(x,'二维发散',g.mixed,why+'按 x 最快排列，只有同一束中有效与越界线程共存才发散。');
 if(/总共|一共|总(?:数|量)|会生成/.test(q))return calc(x,'二维网格',g.warps,why+'总束数为块数乘每块束数。');
 return null;
}
function config(x){
 const {s,pairs}=x;
 const mb=maxBlock(s);
 if(/矩阵/.test(s)&&/可行|合法/.test(s)&&mb&&pairs.length&&pairs.every(([,v])=>v.includes('dim3'))){
   const size=s.match(/(\d+)\s*x\s*(\d+)(?:的)?矩阵/);
   if(!size||size[1]!==size[2])return null;
   const dims=(v,name)=>v.match(new RegExp('(?:dim)?'+name+'\\s*\\(\\s*(\\d+)(?:\\.0+)?\\s*,\\s*(\\d+)(?:\\.0+)?\\s*,\\s*1(?:\\.0+)?\\s*\\)'));
   return select(x,'启动维度',v=>{
     const g=dims(v,'grid'),b=dims(v,'block');
     return g&&b&&b[1]*b[2]<=mb&&g[1]*b[1]===+size[1]&&g[2]*b[2]===+size[2];
   },'逐轴检查 gridDim × blockDim 是否覆盖矩阵，并检查每块线程数乘积不超过 '+mb+'。各块不必同时驻留。');
 }
 const cap=num(s,/最多(?:可|能)?(?:驻留|容纳|支持|有)?(\d+)个?线程(?!块)/)??num(s,/最大线程数(?:为|是|=)(\d+)/);
 const blocks=num(s,/最多(?:可|能)?(?:驻留|容纳|支持|有)?(\d+)个?线程块/)??num(s,/线程[、,](\d+)个线程块/);
 if(!positive(cap,blocks)||!pairs.length||!/多处理器|sm|simt核/.test(s)||/共享内存|寄存器/.test(s))return null;
 const per=v=>num(v,/每(?:个)?(?:线程)?块(?:有|含|为)?(\d+)个?线程/);
 if(!pairs.every(([,v])=>positive(per(v))))return null;
 if(/分配方案|配置.*可行/.test(s)&&mb){
   return select(x,'驻留可行性',v=>{
     const t=per(v),total=num(v,/总共(\d+)个?线程/);
     const n=num(v,/(\d+)个?线程块/)??total/t;
     return positive(n)&&n<=blocks&&t<=mb&&t*n<=cap&&(!total||total===n*t);
   },'逐项检查块数 ≤ '+blocks+'、每块线程 ≤ '+mb+'、总线程 ≤ '+cap+'。');
 }
 if(!/线程数最多|最多.*活跃线程/.test(s))return null;
 const scores=pairs.map(([k,v])=>{
   const t=per(v);
   return [k,t>(mb??1024)?0:t*Math.min(blocks,Math.floor(cap/t))];
 });
 const best=Math.max(...scores.map(a=>a[1])),keys=scores.filter(a=>a[1]===best);
 return best&&keys.length===1?result('驻留线程',keys[0][0],best,'各配置按整块驻留，'+scores.map(([k,n])=>k+' '+n).join('，')+'。'):null;
}
function resources(x){
 const {s,question:q,pairs}=x;
 if(!/占用率|驻留|线程块大小.*可行/.test(s)||!/共享内存/.test(s)||/目标|性能|实际测得|分配粒度为/.test(q))return null;
 const category=v=>/寄存器/.test(v)?'寄存器':/共享内存/.test(v)?'共享内存':/线程块数|块数/.test(v)?'块数':/线程数/.test(v)?'线程':'';
 if(/一般.*(?:哪些资源|什么资源).*限制.*占用率/.test(q))
   return select(x,'占用率约束',v=>!!category(v)||/最大.*(?:warp|线程束)数/.test(v),'块槽、线程和 warp 上限、寄存器与共享内存均可限制驻留。');
 const kb=num(s,/(\d+)\s*kib共享内存/),threads=num(s,/最大线程数(?:为|是|=)(\d+)/),blocks=num(s,/最多(?:有|驻留|可驻留)?(\d+)个线程块/);
 const width=num(s,/(\d+)字节寄存器/),regs=num(s,/(\d+)个\d+字节寄存器/);
 const elem=s.match(/每(?:个)?线程(?:需要|需|要)?在共享内存中存放(两|一|\d+)个(\d+)字节/);
 const times=a=>a==='两'?2:a==='一'?1:+a;
 const per=elem?times(elem[1])*+elem[2]:num(s,/每(?:个)?线程[^。;]{1,40}?(\d+)字节共享内存/);
 const fixed=s.match(/每(?:个)?线程块[^。,;]{0,25}?(?:存放|需要)(\d+)个(\d+)字节/);
 if(!positive(kb,threads,blocks,per)||!fixed)return null;
 const base=+fixed[1]*+fixed[2],warp=warpOf(s);
 const regBytes=num(s,/每(?:个)?线程(?:使用|需要)(\d+)字节寄存器/);
 const perThread=num(s,/每(?:个)?线程(?:使用|需要)(\d+)个寄存器/)??(regBytes&&width?Math.ceil(regBytes/width):undefined);
 if((regBytes&&!perThread)||(perThread&&!regs))return null;
 const cap=maxBlock(s)??num(s,/每(?:个)?线程块最多包含(\d+)个线程/);
 const at=t=>Core.resources({threads,blocks,regs,perThread,t,warp,shared:kb*1024,perBlock:t*per+base});
 if(/线程块大小.*可行|可行.*线程块大小/.test(q)){
   if(!pairs.every(([,v])=>positive(scalar(v))))return null;
   return select(x,'可行线程块',v=>scalar(v)<=(cap??1024)&&at(scalar(v))?.n>=1,'每块占用 '+per+'×线程数+'+base+' 字节共享内存。检查单个块能否放入及每块线程上限。');
 }
 const t=num(s,/线程块大小(?:为|是|=)(\d+)/)??num(s,/每(?:个)?(?:线程)?块(?:使用|含|有)(\d+)个线程/);
 if(!positive(t)||t>(cap??1024))return null;
 const z=at(t);if(!z?.n)return null;
 const why='每块共享内存 '+t+'×'+per+'+'+base+'='+(t*per+base)+' B。按已知限制，'+Object.entries(z.limits).map(([k,v])=>k+'允许 '+v+' 块').join('，')+'。';
 if(/限制[^。]{0,15}占用率|占用率.*因素/.test(q)){
   if(!pairs.every(([,v])=>category(v)))return null;
   return select(x,'驻留瓶颈',v=>z.limits[category(v)]===z.n,why);
 }
 if(/多少字节.*共享内存|共享内存.*多少字节/.test(q))return calc(x,'共享内存总量',z.used,why+'共驻留 '+z.n+' 块。','B');
 if(/占用率(?:为|是|能达到)?多少|最高占用率是多少/.test(q))return calc(x,'理论占用率',z.occupied,why+'按活跃 warp 比例计算。','%');
 return null;
}
function buffer(x){
 const {s,question:q}=x;
 if(/共享内存变量/.test(s)&&/副本|实例/.test(q)&&/整个|生命周期/.test(s)&&!/同时|并发/.test(q)){
   const n=num(s,/(\d+)个线程块/);
   if(positive(n))return calc(x,'共享副本',n,'每个线程块在其生命周期持有一份独立副本。');
 }
 if(!/local_memory|块内局部/.test(s)||!/每(?:个)?线程(?:分配|一个|.{0,15}分配).*?(?:元素|数组项)/.test(s))return null;
 const read=k=>num(s,new RegExp('\\b'+k+'\\s*=\\s*(\\d+)\\b'));
 const [bx,by,r,c]=['bx','by','rows','cols'].map(read);
 const bytes=num(s,/int占(\d+)字节/);
 if(!positive(bytes,bx,by)||bx*by>1024)return null;
 const size=bx*by*bytes,why='每块 '+bx+'×'+by+'×'+bytes+'='+size+' 字节。';
 if(/输入(?:整数)?数组.*(?:大小|多少字节)/.test(q)&&positive(r,c))return calc(x,'输入数组',r*c*bytes,'按输入尺寸计算，'+r+'×'+c+'×'+bytes+'。','B');
 if(/缓冲区/.test(q)&&/字节/.test(q))return calc(x,'块内缓冲',size,why,'B');
 const count=num(s,/总共(?:加载|启动)(\d+)个线程块/);
 if(count&&/累计/.test(q)&&/kib/.test(q))return calc(x,'累计分配',size*count/1024,why+'累计乘 '+count+' 块，再除以 1024。','KiB');
 const mib=num(s,/(\d+)\s*mib/);
 if(mib&&/最多.*线程块/.test(q)&&/只考虑存储容量|仅按存储容量|忽略其他占用率/.test(q))
    return calc(x,'容量上限',Math.floor(mib*1048576/size),why+'仅按给定的 '+mib+' MiB 容量取整。');
 return null;
}
function bandwidth(x){
 const {s,question:q}=x;
 const burst=num(s,/突发传输大小(?:为|=|是)(\d+)字节/);
 if(burst&&/物理.*突发/.test(q)&&/分别|每次dram访问/.test(q)&&!/分块/.test(s)){
    const payload=/float|单精度/.test(s)?'每束连续读取单个 float 的有效载荷为 '+4*warpOf(s)+' 字节。':'';
    return calc(x,'物理突发',burst,'一次物理突发大小由 DRAM 决定。'+payload,'B');
 }
 const peak=num(s,/峰值带宽(?:为|=|是)(\d+(?:\.\d+)?)\s*gb\/s/);
 if(peak&&!/非理想|未充分|不能充分|没有充分|不充分|无法充分/.test(s)&&/最大吞吐量|理论上限/.test(q)&&/理想/.test(q)&&/充分利用|充分使用/.test(q))return calc(x,'吞吐上限',peak,'假设无额外流量且突发利用率为 100%，吞吐上限等于物理峰值。','GB/s');
 const clock=num(s,/内存时钟频率(?:为|=)(\d+(?:\.\d+)?)\s*mhz/),bits=num(s,/接口位宽(?:为|=)(\d+)位/);
 if(clock&&bits&&/hbm|双倍数据率|ddr/.test(s)&&/理论峰值.*带宽/.test(q)&&!/有效频率/.test(s))return calc(x,'双倍数据率',clock*bits*2/8000,clock+' MHz × 2 × '+bits+' bit ÷ 8 ÷ 1000，按十进制换算。','GB/s',true);
 return null;
}
module.exports={solve:x=>grid(x)||config(x)||resources(x)||buffer(x)||bandwidth(x)};
