'use strict';
module.exports=function timing({s,target:q,grab:g,emit}){
 const max=Math.max;
 const pipeline=(stages,count)=>stages.reduce((a,b)=>a+b,0)+(count-1)*max(...stages);
 const rate=g(/(?:带宽|带宽均|传输速率)(?:为)?(\d+(?:\.\d+)?)GB\/s/);
 const volumes=[...s.matchAll(/(\d+(?:\.\d+)?)MB(?!\/)/g)].map(x=>+x[1]);
 if(rate>0&&volumes.length&&!/GiB|MiB|双向同时|二进制|并行拷/.test(s)){
  const ms=volumes[0]/rate,n=g(/(?:执行|重复)(\d+)次/),compute=g(/计算(?:时间)?(?:为)?(\d+(?:\.\d+)?)ms/);
  if(/节省|减少/.test(q)&&n>1&&/首次|只.*1次/.test(s)&&/每次/.test(s)&&volumes.length===1)
   emit('复用节省的传输时间',ms*(n-1),'原来传 '+n+' 次，复用后传 1 次。少传 '+volumes[0]*(n-1)+' MB，每 MB 用时 1/'+rate+' ms。','ms');
  else if(volumes.length===1&&/传输时间|至少用|复制时间|传输耗时/.test(q)&&!/批|阶段|重叠/.test(s))
   emit('单向传输时间',ms,volumes[0]+' MB 除以 '+rate+' GB/s，按十进制换算为毫秒。','ms');
  else if(volumes.length===2&&compute>0&&/串行/.test(s)&&/计算占|计算时间占/.test(q)){
   const move=(volumes[0]+volumes[1])/rate;
   emit('计算耗时比例',compute/(move+compute),'双向搬运 '+move+' ms，计算 '+compute+' ms，以串行总时间为分母。','ratio');
  }
 }
 if(/Roofline|算术强度/i.test(s)&&rate>0){
  const peak=g(/峰值(?:为)?(\d+(?:\.\d+)?)TFLOP\/s/i),ops=g(/(\d+(?:\.\d+)?)GFLOP(?!\/)/i);
  const ai=[...s.matchAll(/(\d+(?:\.\d+)?)FLOP\/B/gi)].map(m=>+m[1]);
  if(peak>0&&ops>0&&/流量/.test(q)&&/达到峰值/.test(s))
   emit('峰值流量上界',ops*rate/peak,'峰值计算时间为 '+ops+'/'+peak+' ms，乘以 '+rate+' GB/s 得最大流量。','MB');
  if(peak>0&&ai.length===2&&ai[0]>0&&/几倍|倍数/.test(q)){
   const caps=ai.map(n=>Math.min(peak*1000,n*rate));
   emit('性能上界比',caps[1]/caps[0],'两次均取 min(算力峰值,带宽×强度)，分别为 '+caps.join('、')+' GFLOP/s。');
  }
 }
 if(/批/.test(s)&&/流水|阶段|批间|双缓冲/.test(s)&&!/禁止|不允许|不能|无.*?重叠|全程串行|不得|共享引擎|共用/.test(s)){
  const count=g(/(?:处理|共|连续|总计|^)(\d+)批/);
  const seq=s.match(/(\d+(?:\.\d+)?(?:ms)?(?:[、,]\d+(?:\.\d+)?(?:ms)?)*[、,]\d+(?:\.\d+)?ms)(?=[,;]|$)/);
  if(count>=1&&seq&&/重叠|流水/.test(s)&&/独立|双缓冲/.test(s)){
   const times=seq[1].split(/[、,]/).map(parseFloat);
   const first=pipeline(times,count),newCompute=g(/计算段(?:降至|变为)(\d+(?:\.\d+)?)ms/);
   if(/缩短|节省/.test(q)&&newCompute>0&&times.length===3&&/拷入.*计算.*拷出/.test(s)){
    const next=pipeline([times[0],newCompute,times[2]],count);
    emit('流水时间差',first-next,'每组按首批各段之和加剩余批数乘最长阶段，原方案 '+first+' ms，调整后 '+next+' ms。','ms');
   }else if(!newCompute&&/最短|总时间|总耗时/.test(q))emit('理想流水时间',first,'首批各段相加 '+pipeline(times,1)+' ms，之后 '+(count-1)+' 批每批间隔 '+max(...times)+' ms。','ms');
  }
 }
 if(/共用.*复制引擎/.test(s)&&/稳态|下界/.test(q)){
  const up=g(/上传(\d+(?:\.\d+)?)ms/),dn=g(/下载(\d+(?:\.\d+)?)ms/),work=g(/计算(\d+(?:\.\d+)?)ms/);
  if(up&&dn&&work)emit('共用引擎下界',max(up+dn,work),'上传下载串行需 '+(up+dn)+' ms，与计算 '+work+' ms 取较大者。','ms');
 }
 if(/流A.*记录事件.*流B.*等.*事件/.test(s)&&/结束|完成时刻/.test(q)){
  const times=[...s.matchAll(/(\d+(?:\.\d+)?)ms/g)].map(m=>+m[1]);
  if(times.length===3&&/同时|并行/.test(s)&&/时刻0/.test(s))emit('事件汇合',max(times[0],times[1])+times[2],'前两项并行，事件汇合取较大值 '+max(times[0],times[1])+' ms，再计 '+times[2]+' ms。','ms');
 }
 if(/独立DRAMbank/i.test(s)&&/均匀/.test(s)&&/最短/.test(q)){
  const banks=g(/(\d+)个独立DRAMbank/i),lat=g(/需(\d+)ns/),req=g(/(\d+)个请求/);
  if(banks&&lat&&req)emit('并行银行时延',Math.ceil(req/banks)*lat,'每个银行要服务 '+Math.ceil(req/banks)+' 个串行请求，每次 '+lat+' ns。','ns');
 }
 if(/同时完成/.test(s)&&/GPU|显卡/.test(s)){
  const ratio=s.match(/速度比为(\d+)[:∶](\d+)/),speeds=[...s.matchAll(/GPU(\d+)每秒处理(\d+)/g)];
  const total=g(/共(\d+)(?:张|个)/);
  let pair;
  if(ratio&&/较快卡/.test(q))pair=[Number(ratio[1]),Number(ratio[2])].sort((a,b)=>b-a);
  if(speeds.length===2&&/GPU\d+/.test(q)){
   const index=speeds.findIndex(m=>q.includes('GPU'+m[1]));
   if(index>=0)pair=[+speeds[index][2],+speeds[1-index][2]];
  }
  if(pair&&total>0&&Number.isInteger(total*pair[0]/(pair[0]+pair[1])))emit('按处理速率分配',total*pair[0]/(pair[0]+pair[1]),'按处理速率分配工作，总数乘 '+pair[0]+'/('+pair.join('+')+')。');
 }
 if(/非环形|非周期/.test(s)&&/进程/.test(s)&&/发送/.test(q)){
  const p=g(/(\d+)个(?:MPI)?进程/);
  if(p>1&&/双向各发送1条/.test(s)&&/几条|多少条/.test(q))emit('相邻消息数',2*(p-1),'有 '+(p-1)+' 对相邻进程，每对双向各一条。');
  if(p>1&&/每边.*发送1行/.test(s)&&/字节/.test(q)){
   const w=g(/宽(\d+)/),sz=g(/float为(\d+)B/);
   if(w>0&&sz>0)emit('相邻消息总量',2*(p-1)*w*sz,'非周期链有 '+(p-1)+' 条相邻边，每条双向发送一行 '+w*sz+' 字节。','B');
  }
 }
 if(/OpenMP|critical/.test(s)&&/critical/.test(s)&&!/(?:非原子|竞争|未同步|nowait)/i.test(s)){
  const p=g(/(\d+)个(?:OpenMP)?线程/),step=s.match(/([a-zA-Z])\+=([+-]?\d+)/);
  if(p>0&&step&&/每个线程|各自/.test(s)&&/1次/.test(s)){
   const start=g(new RegExp(step[1]+'(?:=|初值为)(-?\\d+)'));
   const mult=g(new RegExp(step[1]+'\\*=(-?\\d+)'));
   if(Number.isFinite(start)&&(Number.isFinite(mult)?/barrier.*single/.test(s):!/\*=/.test(s))){
    const m=Number.isFinite(mult)?mult:1;
    emit('临界区合计',(start+p*Number(step[2]))*m,'临界区串行累加 '+p+' 次，每次 '+step[2]+'。'+(m!==1?'同步后由 single 乘 '+m+' 一次。':''),'scalar');
   }
  }
 }
 if(/Gbit/.test(s)&&/编码/.test(s)&&/GB\/s/.test(q)){
  const enc=s.match(/(\d+)b\/(\d+)b/),raw=g(/(\d+(?:\.\d+)?)Gbit/);
  if(enc&&raw)emit('链路净带宽',raw*enc[1]/enc[2]/8,'按编码有效位比例 '+enc[1]+'/'+enc[2]+' 折算，再除以 8。','GB/s');
 }
};
