'use strict';
const {ceil,floor,log2}=Math;
function rangeCount(lo,limit,step){return step>0?Math.max(0,ceil((limit-lo)/step)):NaN}
module.exports=function storage({s,target:q,emit,width,grab:g}){
 let m;
 // Scheduling a strided range. All bounds use exclusive upper limits.
 if(m=s.match(/for\(([a-z])=(\d+);\1<(\d+);\1\+=(\d+)\)/i)){
  const [start,n,step]=m.slice(2).map(Number),count=rangeCount(start,n,step);
  if(count>0&&/最后.*下标/.test(q))emit('步进循环末项',start+step*(count-1),'小于 '+n+' 的等差序列有 '+count+' 项，末项为 '+start+' + '+step+' × '+(count-1)+'。');
 }
 if(/领|分给|交给/.test(s)&&/tile|片号|输出块/.test(s)){
  const n=g(/(?:共有|的)?(\d+)个?(?:输出块|tile|片数据)/i);
  const step=g(/(\d+)个(?:常驻program|逻辑块|块分工|块,块)/i);
  const p=g(/编号(\d+)的实例/)||g(/块号?(\d+)(?:总共|最后|处理)/);
  const count=rangeCount(p,n,step);
  if(count>0&&p<step&&/轮流|依次领取|片号/.test(s)){
   const last=/最后.*(?:哪个|编号|下标)/.test(q);
   if(last||/处理几个/.test(q))emit(last?'轮转末片':'轮转片数',last?p+(count-1)*step:count,'从 '+p+' 开始，步长 '+step+'，编号小于 '+n+'，共有 '+count+' 片。');
  }
 }
 if(/连续处理/.test(s)&&/轮读哪个下标/.test(s)&&/相邻线程读相邻/.test(s)){
  const th=g(/每块含?(\d+)(?:个)?线程/),size=g(/连续处理(\d+)个元素/),block=g(/块(\d+)中/),thread=g(/线程(\d+)在第/);
  m=s.match(/第([一二三四五六七八九]|\d+)轮读/);
  if(m){
   const r=+m[1]||'零一二三四五六七八九'.indexOf(m[1]);
   if(r>0&&r*th<=size&&thread<th)emit('块内轮次索引',block*size+(r-1)*th+thread,'块首 '+block*size+' 加轮次偏移 '+(r-1)*th+' 再加线程号 '+thread+'。');
  }
 }
 if(/父网格/.test(s)&&/子网格/.test(s)){
  const parent=g(/父网格有(\d+)块/),threads=g(/每块(\d+)线程/),child=g(/每次启动(\d+)块/);
  m=s.match(/线程号为(\d+(?:(?:、|和)\d+)*)的线程各/);
  if(m&&child>0&&/线程块/.test(q)&&/只统计子网格/.test(s)){
   const ids=new Set(m[1].split(/[、和]/).map(Number));
   if([...ids].every(k=>k<threads))emit('子网格块数',parent*ids.size*child,'每个父块有 '+ids.size+' 个发起线程，共 '+parent*ids.size+' 次启动，每次 '+child+' 块。');
  }
  if(/每个warp恰有1个线程/i.test(s)&&/几次网格启动/.test(q)){
   const lanes=g(/warp大小(?:为)?(\d+)/i)||32;
   emit('子网格启动次数',parent*ceil(threads/lanes),'每父块 '+ceil(threads/lanes)+' 束，每束发起一次，乘 '+parent+' 个父块。');
  }
 }
 if(/tileNum/.test(s)&&/BUFFER_NUM|双缓冲/i.test(s)&&/tileNum.*多少/i.test(q)){
  const size=g(/(?:块长|每块有)(\d+)/),part=g(/(?:每片长|每轮处理)(\d+)/),b=g(/BUFFER_NUM(?:为|=)(\d+)/)||(/双缓冲/.test(s)?2:NaN);
  if(Number.isInteger(size/part/b))emit('缓冲轮数',size/part/b,'块长 '+size+' 除以片长 '+part+'，再按 '+b+' 个缓冲划分。');
 }
 if(/UB/.test(s)&&/等长/.test(s)&&/每片最多/.test(q)&&width){
  const cap=g(/(\d+)KiB/)*1024;
  const slots=[...s.matchAll(/(\d+)个(输入|输出)队列(?:各)?(?:分配|采用)?(双缓冲|单缓冲|\d+片)/g)];
  if(slots.length===2){
   const total=slots.reduce((sum,v)=>sum+Number(v[1])*(v[3]==='双缓冲'?2:v[3]==='单缓冲'?1:parseInt(v[3],10)),0)+(g(/另有(\d+)片/)||0);
   if(total>0)emit('片缓冲容量',floor(cap/(total*width)),'共 '+total+' 个等长缓冲，'+cap+' B 除以片数和元素宽度 '+width+' B。');
  }
 }
 if(/dstMax/i.test(s)&&/剩余/.test(s)){
  const size=g(/(?:共|容量为|总长为|一段|1段)(\d+)B/),off=g(/(?:后移|\w\+)(\d+)(?:B|复制)/);
  if(size>off&&(/后移\d+B/.test(s)||/uint8_t\*|char\*/.test(s)))emit('目标剩余容量',size-off,'从总字节数 '+size+' 扣除目标指针的字节偏移 '+off+'。','B');
 }
 if(/GM_ADDR|SetGlobalBuffer/.test(s)&&width&&/字节/.test(q)){
  const off=g(/再加(\d+)(?!\d|字节|B)/);
  m=s.match(/(\w+)\.SetGlobalBuffer\(\w+\+(\d+),(\d+)\)[^;]*?\1\[(\d+)\]/);
  if(m&&+m[4]<+m[3])emit('视图字节偏移',(+m[2]+ +m[4])*width,'先合并视图偏移 '+m[2]+' 和局部下标 '+m[4]+'，再乘元素宽度 '+width+'。','B');
  else if(Number.isFinite(off))emit('指针移位',off*width,'指针前进 '+off+' 个元素，元素宽度 '+width+' B。','B');
 }
 if(/GM视图/.test(s)&&/片号/.test(s)&&/第一个元素|第1个元素/.test(q)){
  const start=g(/全局下标(\d+)/),step=g(/每片含(\d+)/),ix=g(/片号(\d+)/);
  emit('分片首地址',start+step*ix,'视图基点 '+start+' 加片号 '+ix+' 乘片长 '+step+'。');
 }
 if(/DataCopy/.test(s)&&/最后.*片/.test(s)&&/count/.test(q)&&/有效/.test(s)){
  const n=g(/连续的(\d+)/),lim=g(/每片最多(\d+)/);
  if(n>0&&lim>0)emit('尾片长度',(n-1)%lim+1,'先移除 '+floor((n-1)/lim)+' 个完整的非尾片，整除时保留满片。');
 }
 if(/repeatTime/.test(s)&&/调用/.test(q)){
  const count=g(/完成(\d+)次/),cap=g(/最多允许(\d+)次/);
  if(cap>0)emit('指令重复次数',ceil(count/cap),'按单次上限 '+cap+' 分段，'+count+' 次向上取整。');
 }
 if(/GetBlockIdx/.test(s)&&/起始下标/.test(q)){
  const block=g(/GetBlockIdx\(\)为(\d+)/),count=g(/每个逻辑块处理(\d+)/);
  emit('均匀分片起点',block*count,'零基块编号 '+block+' 乘每块工作量 '+count+'。');
 }
 if(/<<<\w+,nullptr,/.test(s)&&/最大逻辑块编号/.test(q)){
  const arg=s.match(/<<<(\w+),nullptr,/)[1];
  const n=Number(arg)||Number(s.split(arg+'=')[1]?.match(/^\d+/)?.[0]);
  if(n>0)emit('逻辑块编号',n-1,'启动 '+n+' 个块，编号从 0 开始。');
 }
 if(/InitBuffer/.test(s)&&width){
  m=s.match(/InitBuffer\(\w+,\d+,(\d+)\)/);
  if(m&&/单个.*多少|单个.*几个/.test(q))emit('单块容纳元素',floor(+m[1]/width),'第三参数是每一缓冲的字节容量，除以元素宽度 '+width+' B。');
  if(/len.*字节/.test(q))emit('单块字节长度',g(/每块缓冲存(\d+)/)*width,'单块元素数乘元素宽度 '+width+' B，缓冲块数单独指定。','B');
 }
 if(/DataCopy(?:ExtParams|Pad)/.test(s)&&/blockLen/.test(s)&&width&&/字节/.test(s))
  emit('单段传输长度',g(/最后(\d+)个/)*width,'有效元素数乘元素宽度 '+width+' B。','B');
 if(/补齐/.test(s)&&/增加.*槽位/.test(q)&&width){
  const n=g(/有(\d+)个/),bytes=g(/补齐至(\d+)B/);
  if(bytes%width===0)emit('对齐增量',ceil(n*width/bytes)*bytes/width-n,'按 '+bytes+' B 对齐再除以元素宽度，减原长度 '+n+'。');
 }
 if(/缺失/.test(s)&&/合并/.test(s)){
  const requests=[...s.matchAll(/(?:请求|针对行)([A-Z0-9]+(?:、[A-Z0-9]+)+)/gi)].map(v=>v[1].split('、'));
  if(requests.length===1&&/均在返回前/.test(s))emit('合并读缺失',new Set(requests[0]).size,'按行去重，每个独立的未返回行只下发一次。');
  if(requests.length===2&&/无替换.*没有其他返回/.test(s)&&/表项/.test(q)){
   const done=s.match(/行(\d+)返回/);
   if(done&&requests[0].includes(done[1])){
    const busy=new Set(requests.flat());busy.delete(done[1]);
    emit('未完成缺失表项',busy.size,'将仍未返回的请求按行合并，排除已缓存的行 '+done[1]+'，剩余行 '+[...busy].join('、')+'。');
   }
  }
 }
 if(/初始无开|初始无打开/.test(s)&&/行命中/.test(s)){
  const seq=s.match(/(?:依次访问行|行号)(\d+(?:、\d+)+)/);
  if(seq&&/保留刚访问的行|开页|保持打开/.test(s)&&!/关闭|关页/.test(s)){
   const a=seq[1].split('、'),h=a.filter((x,i)=>i&&x===a[i-1]).length;
   const ratio=/行命中率/.test(s);
   emit('开页行命中',ratio?h/a.length:h,'初始无开行，后续相邻请求行号相同时命中。'+a.length+' 次访问中命中 '+h+' 次。',ratio?'ratio':'');
  }
 }
 if(/直接映射/.test(s)&&/组索引/.test(q)){
  const sets=g(/(\d+)KiB/)*1024/g(/行大小(\d+)B/);
  if(sets>0&&Number.isInteger(log2(sets)))emit('直接映射索引位数',log2(sets),'总容量除以行长得到 '+sets+' 组，取以 2 为底的对数。');
 }
 if(/有效位/.test(s)&&/扇区/.test(s)&&/有效位/.test(q)){
  const lines=g(/(\d+)KiB/)*1024/g(/行长(\d+)B/),sectors=g(/(\d+)个扇区/);
  if(Number.isInteger(lines)&&/各用1个有效位/.test(s)&&/_{3,}位(?!置)/.test(q))emit('扇区有效位数量',lines*sectors,lines+' 行，每行 '+sectors+' 位。');
  else if(Number.isInteger(lines)&&/各用1个有效位/.test(s))emit('扇区有效位容量',ceil(lines*sectors/8),lines+' 行，每行 '+sectors+' 位，合计位数除以 8。','B');
 }
};
