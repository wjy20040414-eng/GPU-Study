'use strict';
const ceil=Math.ceil,floor=Math.floor;
const numberList=s=>s.split(/[,、]/).map(Number);
module.exports=function residency({s,target:q,grab:g,emit}){
 const warp=g(/(?:warp(?:大小|宽度)?|每束|线程束宽)(?:为|有|=|含)?(\d+)(?:个)?(?:槽|线程|lane|[,。])/i)||g(/(\d+)(?:个)?(?:线程|lane)(?:的)?warp/i)||32;
 const th=g(/每(?:个)?(?:线程块|块|block)(?:恰有|有|含|为|容纳|包含)?(\d+)(?:个)?线程/i)||g(/(\d+)线程(?:的)?块/);
 const slots=g(/最多(?:可)?(?:同时)?(?:容纳|驻留|有)(\d+)个?(?:warp|线程束)/i);
 const blocks=g(/(?:同时(?:容纳|驻留|放下)|同驻|恰有|驻留)(?:至少|最多)?(\d+)(?:个)?(?:相同的)?(?:线程)?块/);
 if(/SM/i.test(s)&&/寄存器/.test(s)&&!/(?:bank|端口|复用)/i.test(s)){
  const cap=g(/(\d+)个?(?:32位)?寄存器(?:[,.，]|$|可用|空)/),per=g(/每线程(?:使用|用|占用|需|申请)(\d+)个?寄存器/);
  const concurrent=blocks||g(/容纳(\d+)个\d+线程块/);
  const alignment=g(/(?:取整到|按|以)(\d+)(?:个寄存器)?的?(?:倍数|粒度|为单位)/)||1;
  if(cap>0&&th>0&&alignment>0&&!/每(?:个)?(?:warp|线程束).*?(?:对齐|取整)/i.test(s)){
   if(concurrent>0&&/每线程|单线程/.test(q)&&/最多|上限|最大/.test(q)){
    const lim=floor(cap/concurrent/alignment)*alignment;
    emit('寄存器分配上限',floor(lim/th),'资源池 '+cap+'，按 '+concurrent+' 块、每 '+alignment+' 个寄存器分配，每块上限 '+lim+'，再除以 '+th+' 个线程向下取整。');
   }else if(per>0&&/几块|多少块|块数/.test(q)&&!/每块.{0,7}(?:共享|shared)|限额|最多(?:同时)?驻留|至多|上限|额外约束/i.test(s)){
    const total=ceil(per*th/alignment)*alignment;
    emit('寄存器约束',floor(cap/total),'每块按粒度分配 '+total+' 个寄存器，驻留块数取 floor('+cap+'/'+total+')。');
   }
  }
 }
 const occ=g(/占用率(?:为|等于|=)(\d+(?:\.\d+)?)%/);
 if(slots>0&&blocks>0&&occ>0&&/线程数/.test(q)&&/最少|最多/.test(q)){
  const w=slots*occ/100/blocks;
  if(Number.isInteger(w)&&w>0&&w*warp<=1024)emit('按占用率反推线程数',/最少/.test(q)?(w-1)*warp+1:w*warp,'每块分到 '+slots+' × '+occ+'% / '+blocks+' = '+w+' 束，线程数区间为 '+((w-1)*warp+1)+' 到 '+w*warp+'。');
 }
 const nsm=g(/(?:有|共|包含)(\d+)个SM/i),resident=g(/每(?:个)?SM(?:同时|可|能|最多|允许|并发|驻留|运行|执行|容纳)*(\d+)个(?:等时长)?块/i);
 if(nsm>0&&resident>0){
  const n=g(/(?:包含|调度,|调度，|网格有|网格含)(\d+)个块/);
  if(/最后.*(?:一轮|1轮|一波).*几块/.test(q)&&n>0)
   emit('末轮负载',(n-1)%(nsm*resident)+1,'每轮容量 '+nsm*resident+' 块，将 '+n+' 块分批，整除时最后一轮仍满载。');
  if(/增加.*SM/i.test(q)){
   const a=s.match(/块耗时(?:都)?为(\d+(?:\.\d+)?)(μs|us|ms|ns)/),b=s.match(/在(\d+(?:\.\d+)?)(μs|us|ms|ns)内/);
   if(a&&b&&a[2]===b[2]&&n>0){
    const waves=floor(Number(b[1])/Number(a[1]));
    if(waves>0)emit('限时所需处理器',Math.max(0,ceil(n/(waves*resident))-nsm),'限时内可运行 '+waves+' 轮，每 SM 完成 '+waves*resident+' 块。需求向上取整再减去原有 '+nsm+' 个。');
   }
  }
 }
 if(nsm&&/CUDAcore|CUDA核心/i.test(s)&&/总|全|完整/.test(q)){
  const count=g(/每(?:个)?SM(?:标称)?(?:含|有)(\d+)个CUDA(?:core|核心)/i);
  if(count)emit('核心总数',nsm*count,nsm+' 个 SM，每个有 '+count+' 个核心。');
 }
 if(th>0&&warp>0&&/warp|线程束/i.test(s)){
  const nw=ceil(th/warp),waste=nw*warp-th,grid=g(/(?:网格共?有|驻留|网格包含)(\d+)个(?:这样的)?(?:线程块|块|block)/i);
  if(waste&&/网格.*?多少块|启动.*?几块/.test(q)&&/空lane|空槽/i.test(s)){
   const vacant=g(/(\d+)个空(?:槽|lane)/i);
   if(vacant>0&&vacant%waste===0)emit('尾束反推块数',vacant/waste,'每块空 '+nw+' × '+warp+' − '+th+' = '+waste+' 槽，总空槽 '+vacant+'。');
  }
  if(grid&&/空槽|空lane/i.test(q))emit('尾束空槽',grid*waste,'每块按整束分配 '+nw*warp+' 个槽，减去 '+th+' 后乘 '+grid+' 块。');
  if(grid&&/共组成|共分配/.test(q)&&/warp|线程束/i.test(q))emit('总线程束',grid*nw,'各块单独向上取整，每块 '+nw+' 束，共 '+grid+' 块。');
 }
 if(/有效槽|活跃lane槽位|SIMD利用率/i.test(s)){
  const common=/(?:不计|不含|排除|忽略)(?:入)?公共/.test(s)?0:g(/执行(\d+)条公共指令/)||0,lanes=g(/(\d+)个(?:lane|线程)执行\d+条/i);
  const lens=[...s.matchAll(/执行(\d+)条(?!公共)/g)].map(m=>+m[1]);
  const other=g(/另(\d+)个(?:lane)?执行/)||(/其余/.test(s)?warp-lanes:NaN);
  if(lanes>0&&lanes+other===warp&&lens.length===2&&other>0){
   const useful=common*warp+lanes*lens[0]+other*lens[1],all=warp*(common+lens[0]+lens[1]);
   emit('分歧有效槽比例',useful/all,(common?'公共指令计满束。':'')+'两路有效槽分别为 '+lanes+'×'+lens[0]+' 和 '+other+'×'+lens[1]+'，合计 '+useful+' / '+all+'。','ratio');
  }
 }
 if(/同1?个?PC|同一PC/.test(s)&&/重组/.test(s)&&/至少/.test(q)){
  const xs=s.match(/(\d+(?:、\d+)+)个活跃线程/);
  if(xs)emit('按 PC 重组',ceil(numberList(xs[1]).reduce((a,b)=>a+b,0)/warp),'将同一 PC 的活跃线程数相加，按 '+warp+' 个一束向上取整。');
 }
 if(/单发射/.test(s)&&/无空槽|每拍发|每周期发/.test(q)){
  const gap=g(/(?:t\+|发射后第)(\d+)/);
  if(gap)emit('轮转覆盖延迟',gap,'同一束再次发射需隔 '+gap+' 拍，单发射且每束只有一条在途依赖。');
 }
 if(/寄存器/.test(s)&&/bank/i.test(s)){
  const mod=g(/(?:对|模|mod)(\d+)/i),ports=g(/每(?:个)?bank(?:有|每周期读取)?(\d+)(?:个)?读端口/i)||(/单读口|每周期读取1个字/.test(s)?1:0);
  const regs=[...s.matchAll(/\bR(\d+)\b/gi)].map(x=>+x[1]);
  if(mod&&ports&&regs.length&&/收齐|读齐|几个周期|几拍/.test(q)&&!/\+.*mod|冲突广播/i.test(s)){
   const counts=new Map();
   for(const r of regs)counts.set(r%mod,(counts.get(r%mod)||0)+1);
   const peak=Math.max(...counts.values());
   emit('寄存器端口轮次',ceil(peak/ports),'按寄存器编号模 '+mod+' 分组，最忙的 bank 有 '+peak+' 个请求，每周期服务 '+ports+' 个。');
  }
  if(/不同bank/i.test(q)&&mod>0){
   const xs=s.match(/编号(\d+(?:、\d+)+)/),factor=g(/\+(\d+)w\)mod/i),count=g(/连续(\d+)个warp/i);
   if(xs)emit('互异寄存器银行',new Set(numberList(xs[1]).map(v=>v%mod)).size,'逐个编号模 '+mod+'，再对银行编号去重。');
   else if(factor>0&&count>0&&count<=65536)emit('互异寄存器银行',new Set(Array.from({length:count},(_,i)=>factor*i%mod)).size,'公共寄存器偏置只改变起点，枚举各束偏移后模 '+mod+' 去重。');
  }
 }
 if(/栈表项/.test(s)&&/容量|字节/.test(q)){
  const bits=[...s.matchAll(/(\d+)位/g)].map(m=>+m[1]),items=g(/预留(\d+)个/),warps=g(/(\d+)个warp槽/i);
  if(bits.length&&items&&warps)emit('栈空间',ceil(bits.reduce((a,b)=>a+b,0)*items*warps/8),'各字段位宽相加，乘 '+items+' 项和 '+warps+' 束，再由位换算成字节。','B');
 }
 if(/记分板/.test(s)&&/字节/.test(q)){
  const w=g(/(\d+)个warp/i),r=g(/(\d+)个逻辑寄存器/),bits=g(/每个寄存器(\d+)个待写位/);
  if(w&&r&&bits)emit('记分板容量',ceil(w*r*bits/8),'每个寄存器 '+bits+' 位，乘逻辑寄存器数与线程束数再换算为字节。','B');
 }
 if(/lane\s*</.test(s)&&/写回线程数/.test(q)){
  const limit=g(/lane<(\d+)/),m=s.match(/lane%(\d+)==(\d+)/);
  if(m&&limit>0&&limit<=warp&&+m[1]>0&&+m[2]<+m[1])
   emit('有效 lane 计数',Math.max(0,ceil((limit-Number(m[2]))/Number(m[1]))),'只在前 '+limit+' 个 lane 中统计余数为 '+m[2]+' 的编号。');
 }
};
