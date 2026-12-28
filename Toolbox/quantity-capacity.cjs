'use strict';
const {resources}=require('./calculator.cjs');
const token=/amd|rocm|wavefront|autotun|warp.specializ|多cta|非英伟达|未说明后端|多组配置/;
function triton({s,q,all,one,match,task}){
 if(!/triton|tl\.program_id/.test(s)||token.test(s))return;
 if(/next_power_of_2\(n_cols\)/.test(q)&&/返回|return|等于/.test(q)){
  const n=one(q,/n_cols(?:=|为|is)(\d+)/g);
  if(!all(n)||/[+\-*/]\d+|[.]\d+/.test(q))return;
  const k=Math.ceil(Math.log2(n));
  return match('Triton 分块向上取整',2**k,'不小于 '+n+' 的最小二次幂为 2^'+k+' = '+2**k+'。','width');
 }
 if(!/nvidia|英伟达|cuda|threads\/warp|v100/.test(s))return;
 const sm=one(s,/(\d+)个?sms?(?=[,，、。;()])/g,/共有(\d+)个sm/g);
 const block=one(s,/(\d+)blocks?\/sm/g);
 const core=one(s,/(\d+)fp32cudacores?\/sm/g);
 const mxThreads=one(s,/(\d+)threads\/sm/g),mxWarp=one(s,/(\d+)warps\/sm/g);
 const warp=one(s,/(\d+)threads\/warp/g,/warp(?:size|宽度)(?:为|=|is)?(\d+)/g,/每束(\d+)个?线程/g)??32;
 if(warp!==32||mxThreads&&mxWarp&&mxThreads!==warp*mxWarp)return;
 if(/totalnumberofsms|sm总数/.test(q)&&all(sm))
  return match('设备 SM 数',sm,'题给设备规格共 '+sm+' 个 SM。');
 if(/howmanyfp32cudacores|fp32计算核心总数/.test(q)&&all(core,sm)&&!/persm|每个?sm/.test(q))
  return match('设备 FP32 核心总数',core*sm,'每 SM 有 '+core+' 个 FP32 核心，'+sm+' 个 SM 共 '+core*sm+' 个。');
 if(/whatismaxthreadblocks|硬件.*最大线程块数/.test(q)&&all(block)&&!/num_warps/.test(q))
  return match('每 SM 线程块上限',block,'直接读硬件规格中的 blocks/SM，每个 SM 最多允许 '+block+' 块，具体核函数还会受资源限制。','blocks');
 const per=one(q,/每个?sm能驻留(\d+)个?(?:线程)?块/g);
 if(/饱和|fullyutilize/.test(q)&&all(per,sm)&&!/(?:行数|n_rows)/.test(q)){
  if(block&&per>block)return;
  return match('设备驻留容量',sm*per,'在工作量足够时，'+sm+' 个 SM 乘以每 SM '+per+' 块，应部署 '+sm*per+' 块。','blocks');
 }
 const stages=q.match(/num_stages=(\d+)ifsize_smem(>=|>|<=|<)(\d+)else(\d+)/);
 if(stages&&/num_stages(?:取|为|的值)/.test(q)){
  const bytes=one(q,/(\d+)字节/g),kib=one(q,/共享内存(?:为|是)(\d+)ki?b/g);
  if(!all(bytes)||kib!=null&&kib*1024!==bytes)return;
  const [,a,rel,c,b]=stages;
  const ans=({'>=':bytes>=+c,'>':bytes>+c,'<=':bytes<=+c,'<':bytes<+c})[rel]?+a:+b;
  return match('编译参数选择',ans,'代入共享内存容量 '+bytes+' 字节，按比较条件 '+rel+c+' 选择 num_stages = '+ans+'。');
 }
 const nw=one(s,/num_warps(?:=|issetas|为|设为|is)(\d+)/g);
 if(nw!=null&&(!all(nw)||nw>32||!Number.isInteger(Math.log2(nw))))return;
 if(/maximum(?:possible)?numberofblocks|最多能驻留多少个线程块|最多驻留多少个线程块/.test(q)){
  const regs=one(s,/(\d+)个32位寄存器\/sm/g,/(\d+)registers\/sm/g),maxT=one(s,/(\d+)threads\/block/g);
  const caps=one(q,/maxnreg(?:为|=|issetas)(\d+)/g,/maximum(?:numberof)?registers(?:onethreadcanuse)?[,]?issetas(\d+)/g);
  const cost=one(q,/n_regs=(\d+)/g,/每线程实际使用(\d+)个寄存器/g);
  if(!all(nw,block,mxThreads,regs)||maxT&&nw*warp>maxT||cost&&caps&&cost>caps||
     /分配粒度|granularity|size_smem=|共享内存.*块|每块.*共享内存|实际驻留/.test(q))return;
  const perThread=cost??caps;
  if(/maxnreg|n_regs|registers|寄存器/.test(q)&&!all(perThread))return;
  const r=resources({threads:mxThreads,blocks:block,regs,perThread,t:nw*warp,warps:mxWarp,warp});
  if(!r||!r.n)return;
  return match('Triton 理论并驻上限',r.n,'每块 '+nw+'×'+warp+' = '+nw*warp+' 线程。'+
   (perThread?'按每线程 '+perThread+' 个寄存器估算，寄存器允许 ⌊'+regs+'/('+perThread+'×'+nw*warp+')⌋ = '+r.limits['寄存器']+' 块。':'')+
   '综合给定限制取上限 '+r.n+' 块。'+(caps&&!cost?'Maxnreg 是上限，实际用量须查编译结果。':'')+'未给定的共享内存开销与分配粒度未计入。','blocks');
 }
 if(!/num_warps/.test(q)||!/triton|tl.program_id/.test(s))return;
 const def=/defaultvalueofnum_warps|num_warps的?默认值|defaultnum_warps/.test(q);
 if(nw==null&&(!def||/tritonv?(?!3\.3\.1)\d+\./.test(s)))return;
 const cost=nw??4;
 const note=nw==null?'按 Triton 3.3.1 的 NVIDIA 后端默认配置，num_warps 为 '+cost+'。':'按显式配置 '+nw+' 个 warp。';
 if(def&&nw==null&&!/times|计算|多少个?线程|每线程/.test(q))return match('Triton 默认束数',cost,note,'warps');
 const size=one(s,/block_size(?:=|为|is)(\d+)/g);
 if(!all(size)||size%(cost*warp)||!/向量|vectoraddition/.test(s)||!/(?:howmanytimes.*threadcomputes|平均.*线程.*元素)/.test(q)||
   /循环|尾块|最后|末块|活跃|forrow|masked|partial|边界|多个输出|不完整|num_ctas/.test(s))return;
 const n=size/(cost*warp);
 return match('Triton 向量线程工作量',n,note+'按完整输出块均分，每线程处理 '+size+'/('+cost+'×'+warp+') = '+n+' 个元素，尾块另受掩码限制。','width');
}
function basic({s,q,all,one,keys,opts,canon,chosen,match}){
 if(/sharedmemoryvariable|共享内存变量/.test(s)&&/versionsofthevariable|变量.*副本/.test(q)&&/lifetime|整个核函数/.test(q)){
  const n=one(s,/launchedwith(\d+)threadblocks/g,/启动(\d+)个线程块/g);
  if(all(n))return match('块私有共享变量',n,'每块产生一份共享变量，整个执行期间 '+n+' 个线程块累计 '+n+' 份。');
 }
 if(!/multiprocessor|sm|simtcore/.test(s))return;
 if(/largestnumberofthreads|mostnumberofthreads|使.*驻留线程数最多/.test(q)&&!/寄存器|共享内存|register|sharedmemory/.test(s)){
  const max=one(s,/upto(\d+)threads/g,/最多(?:容纳)?(\d+)个线程(?!块)/g),b=one(s,/upto(\d+)threadblocks/g,/最多(?:容纳)?(\d+)个线程块/g);
  if(!all(max,b))return;
  const t=keys.map(k=>+canon(opts[k]).match(/^(?:每块)?(\d+)(?:threads?perblock|个?线程)?$/)?.[1]);
  if(!all(...t)||t.some(x=>x>1024))return;
  const counts=t.map(x=>x*Math.min(b,Math.floor(max/x)));
  const hits=keys.filter((_,i)=>counts[i]===Math.max(...counts));
  if(hits.length!==1)return;
  return chosen('最大驻留线程配置','每项取每块线程数 T × min('+b+', ⌊'+max+'/T⌋)，依次驻留 '+counts.join('、')+' 线程。',hits);
 }
 if(/assignmentspermultiprocessor/.test(q)&&/possible/.test(q)&&!/register|sharedmemory/.test(s)){
  const a=one(s,/maximum(?:numberof)?residentblockspermultiprocessor:(\d+)/g);
  const n=one(s,/maximum(?:numberof)?residentthreadspermultiprocessor:(\d+)/g);
  const limit=one(s,/maximum(?:numberof)?threadsperblock:(\d+)/g);
  if(!all(a,n,limit))return;
  const config=[];
  for(const k of keys){
   const m=canon(opts[k]).match(/^(?:total)?(\d+)(blocks|threads)with(\d+)threadseach(?:onadevicewithcomputecapability\d+\.\d+)?$/);
   if(!m||!all(+m[1],+m[3]))return;
   config.push([m[2]==='threads'?+m[1]/+m[3]:+m[1],+m[3]]);
  }
  const hits=keys.filter((_,j)=>{const [b,t]=config[j];return all(b)&&b<=a&&t<=limit&&b*t<=n});
  return chosen('线程配置可行性','逐项检查块数 ≤ '+a+'，每块线程数 ≤ '+limit+'，合计线程数 ≤ '+n+'。各项为 '+config.map(([b,t])=>b+'×'+t).join('、')+'。',hits);
 }
}
function occupancy({s,q,all,one,keys,opts,canon,chosen,match,task}){
 if(!/共享内存|shared?memory/.test(s)||/granularity|粒度|若改为|动态共享|动态分配|实际驻留|triton|字节对齐|overhead/.test(s))return;
 const n=one(s,/maximumnumberofthreads(?:persimtcore)?is(\d+)/g,/最大线程数为(\d+)/g,/最多驻留\d+个线程块及(\d+)个线程/g);
 const blocks=one(s,/maximumnumberofblockspersimtcoreis(\d+)/g,/最多(?:有|驻留)(\d+)个线程块/g);
 const kib=one(s,/(\d+)ki?b(?:共享内存|shared?memorypersimtcore)/g);
 if(!all(n,blocks,kib)||kib>2**24||/kb/.test(s)&&/1000字节|=1000b/.test(s))return;
 const source=task.stem.normalize('NFKC').replace(/\s+/g,' ');
 if(/\d\s*(?:K|k)i?b\b|\d\s*bits?\b/.test(source)||/共享内存.*(?:改变|另有|增加了)|override|instead|perthreadregisters/.test(s))return;
 const bytes=kib*1024;
 const cost=(role)=>{
  // Preserve whitespace between element count and byte width. An isolated
  // 16-byte element must never be interpreted as one 6-byte value.
  const en=role==='thread'?/each thread needs (?:(\d+) )?(\d+)- *byte (?:data|elements?) in (?:registers and )?shared memory/gi:
   /each (?:thread )?block needs (?:(\d+) )?(\d+)- *byte (?:data|elements?) in (?:registers and )?shared memory/gi;
  const items=[...source.matchAll(en)];
  if(items.length>1)throw Error('ambiguous resource use');
  if(items.length)return +(items[0][1]||1)*+items[0][2];
  const zh=role==='thread'?'每个?线程':'每个?(?:线程)?块';
  const itemsCN=s.match(new RegExp(zh+'(?:需要|使用|另外需要)(?:在共享内存中)?(?:存放)?(两个|一个|\\d+个)(\\d+)字节元素'));
  if(itemsCN)return (itemsCN[1]==='两个'?2:itemsCN[1]==='一个'?1:parseInt(itemsCN[1]))*+itemsCN[2];
  const units=s.match(/共享内存\((\d+)个(\d+)字节单元\)/);
  if(!units||+units[1]*+units[2]!==bytes)return;
  const count=one(s,new RegExp(zh+'(?:使用|另外需要|需要)(\\d+)个(?:共享内存)?基本单元','g'));
  return count*+units[2];
 };
 const unit=cost('thread'),extra=cost('block');
 if(!all(unit,extra))return;
 const per=t=>unit*t+extra;
 const ok=t=>all(t)&&t<=1024&&t<=n&&per(t)<=bytes;
 const prefix='按课程容量口径，每 SM 有 '+bytes+' B，单块 T 个线程需要 '+unit+'×T+'+extra+' B。';
 if(/possibleblocksizes|可能采用的线程块大小|可行的块大小是多少/.test(q)){
  const ts=keys.map(k=>+canon(opts[k]).match(/^(\d+)(?:threads?|个线程)?$/)?.[1]);
  if(!all(...ts))return;
  return chosen('共享内存约束的块大小',prefix+'逐项占用 '+ts.map(per).join('、')+' B，同时检查块内与 SM 线程上限。',keys.filter((_,i)=>ok(ts[i])));
 }
 const list=s.match(/候选(\d+(?:、\d+)+)/)?.[1].split('、').map(Number).filter(ok);
 const t=one(q,/blocksizeis(\d+)/g,/线程块大小为(\d+)/g)??(list?.length===1?list[0]:null);
 if(!ok(t)||t%32)return;
 const r=resources({threads:n,blocks,t,shared:bytes,perBlock:per(t)});
 if(!r||!r.n)return;
 const why=prefix+'取 T='+t+'，单块 '+per(t)+' B，按块数、线程和共享容量取最小值 min('+blocks+', '+Math.floor(n/t)+', '+Math.floor(bytes/per(t))+') = '+r.n+' 块。';
 if(/highestoccupancy|最高占用率|sm的占用率/.test(q)&&!/factor|瓶颈/.test(q))
  return match('理论占用率',r.total/n,why+'块大小整束对齐，占用率 '+r.total+'/'+n+'。','ratio');
 if(/最多能驻留多少个线程块/.test(q))return match('资源限制驻留块数',r.n,why,'blocks');
 if(/单块最多使用多少个共享内存基本存储单元/.test(q)){
  const width=one(s,/共享内存\(\d+个(\d+)字节单元\)/g);
  if(all(width))return match('块内共享单元数',per(t)/width,why+'每单元 '+width+' B，单块需 '+per(t)/width+' 个单元。');
 }
 if(/每个线程可能使用.*寄存器/.test(q)){
  const regs=one(s,/(\d+)个\d+字节寄存器/g);
  const costs=keys.map(k=>+canon(opts[k]).match(/^(\d+)$/)?.[1]);
  if(!all(regs,...costs))return;
  return chosen('每线程寄存器限制',why+'为保持该驻留量，每线程至多 ⌊'+regs+'/'+r.total+'⌋ 个寄存器，忽略分配粒度。',keys.filter((_,i)=>costs[i]*r.total<=regs));
 }
}
module.exports=p=>[triton(p),basic(p),occupancy(p)];
