'use strict';
// node tests/intent-train.cjs PATH_TO_NEW_OUTPUT [offline-embedding-cache.json]
// Uses a CPU-only BGE worker. No Qwen weights, questions or course material are read.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),cp=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
const {rank,unit,dot,valid}=require('../Toolbox/intent-head.cjs');
const corpus="grid_warps|整个网格启动的线程束总数量|一共启动几个 warp|整个 grid 会派发多少个线程束|统计全部 block 的总束数|warp 总数含越界线程是多少|算发散比例时分母有几束|一次 kernel 启动的 warp 数量|跨所有块的 warp 合计几组|所有线程块中一共生成几束|请报整次 launch 分配的线程束\nblock_warps|单个线程块内部的 warp 数|每个 block 内分几束|每块会分配多少 warp|一块包含几个线程束|求块内线程束个数|一个 CTA 能拆成多少束|仅看一个块的 warp 总数|每线程块总共生成多少束|若以块为单位 warp 数是多少|单独一块里的线程可编为几组 warp\nmixed|边界上同时走不同路径的发散线程束数|有多少 warp 发生分支发散|满足边界判断有真有假的线程束有几组|统计 warp 内只有部分线程有效的数量|几束同时有线程越界和未越界|执行边界分支时发生分歧的束数|计算边界发散的 warp 总数|有几个 warp 只有部分 lane 命中|判断条件让几束出现路径分叉|几束内部既有人执行又有人跳过\nuniform|没有发生控制流发散的线程束数量|几个 warp 内部判断一致|不分歧的束数是多少|多少个 warp 完全不发散|所有 lane 都同路的 warp 数|把发生分歧的排除还余几束|线程束内没有混合条件的有几个|统一走同一侧的线程束有几组|执行路径完全一致的 warp 一共几个|不会分裂成两拨的线程束有多少\nmixed_ratio|分支发散 warp 占总线程束的比例|分歧线程束的百分比|出现发散的束占几成|warp divergence 比率|边界产生的混合束占比|发散 warp 比例是多少|有分歧的线程束与全部束的比值|发散束百分之几|部分活跃的 warp 占总数多少|所有 warp 中路径分叉的比例为多少\ntail_valid|最后一个线程块中的有效线程数量|末块内几个线程合法|右下角块中参与计算的线程数|末尾 block 有多少线程没越界|最右下的线程块有效线程个数|最后一块有几个输出落在范围内|最后那个 CTA 内实际工作的 lane 有多少|最后一个 block 中有多少线程在边界内|位于网格尾部的一块有效线程总数|角落那个块内真正能处理像素的有几个\ntail_invalid|最后一个线程块中的越界或空闲线程数|末块越界线程有多少|右下角 block 有几个线程无效|最末块中多少线程不工作|最后一块的空闲线程数|尾部线程块少填了多少个线程|网格右下方的块浪费几条线程|末块内不满足边界的线程个数|尾块多少线程下标非法|最后的 block 有几人没有对应像素\ngrid_threads|网格启动的线程总数包含越界部分|总共创建哪些数量的线程|一共发射多少线程|包括空闲位置共有多少线程|所有线程块总线程数|整个 grid 的线程数量|算上不参与计算的总共启动多少线程|实际 launch 对应多少线程|求全部发起的线程而非只数有效的|跨所有块的线程总量含补齐部分\ngrid_invalid|整个网格中有多少无效线程|全部越界线程数是多少|总共出现几个越界的线程|所有块一共有多少线程被闲置|网格内无效线程的总数|有多少个启动线程拿不到工作|统计整幅图空跑的线程数|全体不做输出的线程数量|把各块的越界线程合起来有几个|整个 kernel 启动后浪费了多少个线程位置\ngrid_blocks|完整覆盖数据所需网格的线程块总数|最少几个线程块|需要发射多少个 block|共有几个线程块|覆盖输出所需的块总数|构成网格的 CTA 个数|共启动多少块|网格中所有 block 的数量|总共需要分配多少个线程块|这次 launch 至少得排几个 block\nblock_threads|每个线程块内的线程数量|一块有多少个线程|每块分到几个线程|单个 block 启动的线程总量|block 内部多少线程|线程块的线程数量是多少|单块总共有几条线程|求每个 CTA 的线程个数|每个线程块组织了多少线程|单一块能容纳的实际线程数\nsm_blocks|每个 SM 上可同时驻留的最大线程块数|一个 SM 同时能放多少块|驻留线程块数最多为多少|每个多处理器上并发的块数|单核最多允许几块同时存在|每个 SIMT 核最多运行几个线程块|SM 的驻留 block 上限是多少|问每 SM 的同时驻留块数|可以并存于一台多处理器的 block 数量|单个 SM 一次能塞下几个 CTA\noccupancy|理论占用率或活跃束比例|最大 occupancy 是多少|估算理论占用率|最高占用率可以达到多少|活跃线程束占硬件上限百分之几|一个 SM 资源允许的驻留率|计算 occupancy 比例|理论活跃 warp 占比|能够实现多高的硬件占用率|活跃线程与最大线程数的比值\nbottleneck|具体哪个硬件资源限制了块的驻留|哪一项资源是瓶颈|哪些限制导致占用率无法提高|是什么约束了驻留上限|如何判断受哪一类资源约束|线程块数量取决于哪个上限|首先耗尽的资源是什么|找出限制并发块的因素|导致实际 occupancy 最低的硬件项|是什么卡住了可驻留块的数量\nshared_block|一个线程块使用的共享内存字节数|每块需要多少字节 shared memory|单个块占用的共享内存大小|线程块内部缓冲区的总字节数|计算一块共享空间用量|求一个 CTA 分配了几字节共享区|每个 block 的共享存储需求|块内数组占多少 B|单块中暂存区的占用字节数|一整个线程块要申请多少共享内存\nshared_total|多个块累计或在 SM 上合计的共享内存字节数|全部线程块累计使用多少共享存储|最大驻留时每 SM 已用共享内存|每个核使用了多少共享空间|所有块共申请多少 KiB|求所有并发块使用的共享内存|累计分配的字节总量是多少|每个多处理器上块内缓存合计容量|并发块所需共享存储总和|全部 block 合起来实际占了多少字节共享区\narray_bytes|输入数组所需的存储字节数|输入矩阵占多少字节|数组大小用字节表示|原始数据所需的存储容量|输入向量要申请几个字节|输入整型数组的字节大小|原数组占用几 B|求设备输入项总字节数|存放整个输入数据需要多少空间|要存完该数组最少分配多少字节\nbank|共享内存 bank 冲突及填充后的冲突度|几路 bank conflict|哪次访问有共享内存冲突|存储体重叠度是多少|找出发生冲突的数组|padding 后是否仍有 bank 冲突|每个 bank 同时请求的不同地址|几路冲突由行距造成|改变间距能否消除存储体冲突|共享数组转置写的 bank 重数\ncoalesced|连续地址和全局内存合并访问|哪一项可合并访存|连续 lane 地址是否相邻|挑出全局访存连续的表达式|判断读写访问是否 coalesced|什么矩阵实现了合并读取|哪些下标有利于全局内存合并|一个 warp 的地址步幅是多少|跨步读取是否破坏合并访问|同一组线程哪次对连续存储单元操作\nburst|每次物理 DRAM 突发传输字节数|一次 DRAM 实际传多少字节|一次突发读的物理数据量|每个物理突发是多少 B|总线每一突发传送几个字节|问 DRAM transaction 的传输量|硬件突发长度多少字节|一次内存 burst 的物理大小|一次突发到底读取了多少字节|一趟物理传输移动多少字节的数据\npayload|单个 warp 请求的有效数据字节数|一个 warp 有效载荷有多少|每个线程束实际用到几字节|每束请求多少有效字节|逻辑数据量按 warp 计是多少|一整束请求的数据体积|各 lane 真正需要的字节总数|一个 warp 可用的 payload|求每个线程束消费的字节数|整束实际读取的有用字节总数\nbandwidth|带宽计算与吞吐率|有效带宽为多少 GB/s|峰值带宽可达多少|求理想吞吐上限|按内存时钟计算最大传输速度|每秒有多少 GiB|最大吞吐量是多少|内存带宽有多大|计算实际读写的速率|每秒能搬运多少 GB 数据\nmask|求分支指令的活跃掩码与 lane 状态|这个 PC 的掩码是几位什么值|哪些线程此时 active|写出 else 的活跃位图|求 if 条件下的掩码|某条指令的执行掩码|哪些 lane 参加这条指令|SIMT 栈顶的 active mask 是多少|列出真分支处的活跃线程|用一串二进制位表示正在执行的 lane\nconv|卷积分块输入 halo 以及乘法复用|一维卷积需要多少乘法|带边界的 tile 输入多少元素|两边的 halo 单元数量|掩码共访问多少次|跳过补零时运算量|求每个卷积输入的平均复用次数|三维卷积所需输入宽度|边缘补多少个虚拟单元|滑动模板累计执行几次乘法\nmatrix|矩阵相乘的加载量与分块复用|矩阵乘分块能减少多少读取|内积需要从显存加载几次|一个输入元素在矩阵乘时重复几次|每个 tile 的加载次数|分块矩阵乘法复用倍数|矩阵乘法总的浮点运算次数|相乘时一块矩阵数据需要几次传输|矩阵乘的乘加量|为得到输出子矩阵每个输入值需取几次\nother|工具用法、概念理解、判断和不支持的问题|错误的是哪一项|应该调用哪种函数|下列说法哪些正确|介绍编程模型|这个优化为何有效|判断各选项的正误|代码写法的区别是什么|请解释这些概念|哪些任务更有利于并发执行".trim().split('\n').map(s=>s.split('|'));
const sum=a=>a.reduce((t,n)=>t+n,0);
const mat=(m,n,fn=()=>0)=>Array.from({length:m},()=>Array.from({length:n},fn));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function metrics(h,rows,adapt=true){
 const stat={n:rows.length,top1:0,top3:0,loss:0};
 for(const {x,y} of rows){
   const r=rank(h,x,adapt),i=r.findIndex(v=>v.id===h.labels[y]);
   stat.top1+=+(i===0);stat.top3+=+(i<3);stat.loss-=Math.log(Math.max(1e-12,r[i].prob));
 }
 stat.loss=+(stat.loss/stat.n).toFixed(6);
 return stat;
}
function fit(base,data,dev,{seed=69121,epochs=35,lr=.007}={}){
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 const {rank:r,dim:d,scale,alpha,labels,W}=base;
 const k=labels.length,factor=alpha/r;
 const A=mat(r,d,()=>((rand()-.5)*2/Math.sqrt(d))),B=mat(k,r),h={...base,A,B};
 let best=structuredClone(h),bestDev=metrics(h,dev),steps=0,bestEpoch=0;
 const state=[A,B].map(w=>[mat(w.length,w[0].length),mat(w.length,w[0].length)]);
 const history=[];
 for(let epoch=1;epoch<=epochs;epoch++){
   const rows=data.slice();
   for(let i=rows.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[rows[i],rows[j]]=[rows[j],rows[i]]}
   for(let p=0;p<rows.length;p+=24){
     const batch=rows.slice(p,p+24),ga=mat(r,d),gb=mat(k,r);
     for(const {x,y} of batch){
       const hidden=A.map(row=>dot(row,x));
       const logits=W.map((row,i)=>(dot(row,x)+factor*dot(B[i],hidden))*scale);
       const mx=Math.max(...logits),ev=logits.map(t=>Math.exp(t-mx)),z=sum(ev);
       const g=ev.map((v,i)=>(v/z-Number(i===y))*scale*factor/batch.length);
       for(let j=0;j<r;j++){
         let dz=0;
         for(let i=0;i<k;i++){dz+=g[i]*B[i][j];gb[i][j]+=g[i]*hidden[j]}
         for(let m=0;m<d;m++)ga[j][m]+=dz*x[m];
       }
     }
     steps++;
     const eta=lr*Math.sqrt(1-.999**steps)/(1-.9**steps);
     for(const [l,grad] of [ga,gb].entries()){
        const w=l===0?A:B,[m,v]=state[l];
        for(let i=0;i<w.length;i++)for(let j=0;j<w[i].length;j++){
          const g=grad[i][j];
          m[i][j]=.9*m[i][j]+.1*g;
          v[i][j]=.999*v[i][j]+.001*g*g;
          w[i][j]=w[i][j]*(1-lr*.01)-eta*m[i][j]/(Math.sqrt(v[i][j])+1e-8);
        }
     }
   }
   const val=metrics(h,dev);
   history.push({epoch,...val});
   if(val.top3>bestDev.top3||(val.top3===bestDev.top3&&val.loss<bestDev.loss)){
      best=structuredClone(h);bestDev=val;bestEpoch=epoch;
   }
 }
 return {best,steps,bestEpoch,bestDev,history};
}
async function encodeBatch(texts){
 const port=18794,key=crypto.randomBytes(24).toString('hex');
 const model='Model/bge-small-zh-v1.5-q8_0.gguf';
 assert.equal(hash(fs.readFileSync(model)),'5a88d266870fbd27c6f329df60de80e2d4cf3bbd5e6f080bd5c1b2e5abb12039');
 const worker=cp.spawn(path.resolve('Runtime/llama-server.exe'),
   ('-m '+model+' --offline --host 127.0.0.1 --port '+port+' --embedding --pooling cls -np 1 -c 1024 -b 1024 -ub 1024 --device none -ngl 0 --no-op-offload --no-kv-offload -t 3 -tb 3 --poll 0 --no-slots --no-webui --no-ui-mcp-proxy --cache-ram 0 --log-disable').split(' '),
   {stdio:'ignore',windowsHide:true,env:{...process.env,LLAMA_API_KEY:key,HF_HUB_OFFLINE:'1'}});
 const stop=()=>{if(worker.exitCode===null&&!worker.killed)worker.kill()};
 process.once('exit',stop);
 const req=async (url,input)=>{
   const res=await fetch('http://127.0.0.1:'+port+'/'+url,{headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(5000),
     ...(input?{method:'POST',body:JSON.stringify({input:[input],model:'bge-small-zh-v1.5',encoding_format:'float'})}:{})});
   if(!res.ok)throw Error('embedding HTTP '+res.status);
   return res.json();
 };
 try{
   for(let j=0;j<90;j++){
     if(worker.exitCode!==null)throw Error('BGE unavailable');
     try{if((await req('health')).status==='ok')break}catch{}
     await wait(150);
   }
   const out=[];
   for(const q of texts){
     const v=(await req('v1/embeddings',q)).data[0].embedding;
     assert.equal(v.length,512);out.push(unit(v));
   }
   return out;
 }finally{stop();process.removeListener('exit',stop)}
}
async function main(){
 const out=process.argv[2],cache=process.argv[3];
 assert(out&&!fs.existsSync(out)&&!fs.existsSync(out+'.report'));
 const labels=corpus.map(r=>r[0]),items=[];
 corpus.forEach(([id,...sentences],y)=>{
   assert.equal(sentences.length,10);
   sentences.forEach((q,j)=>{
     const split=j===0?'prototype':j<7?'train':j===7?'dev':'test';
     items.push({y,q,split});
     if(split==='train')items.push({y,q:['假定参数不变，','按题中条件计算，','给定核函数，'][j%3]+q,split});
   });
 });
 const queries=items.map(a=>a.q),digest=hash(JSON.stringify(queries));
 assert.equal(new Set(queries).size,items.length);
 let embeddings;
 if(cache&&fs.existsSync(cache)){
   const data=JSON.parse(fs.readFileSync(cache));assert.equal(digest,data.digest);
   embeddings=data.embeddings;
 }else{
   embeddings=await encodeBatch(queries);
   if(cache)fs.writeFileSync(cache,JSON.stringify({digest,embeddings}),{flag:'wx'});
 }
 items.forEach((a,i)=>a.x=embeddings[i]);
 const split=k=>items.filter(row=>row.split===k);
 const train=split('train'),dev=split('dev');
 // Nearest-centroid base weights. No validation or evaluation inputs participate.
 const W=split('prototype').map(({x,y})=>{
   const support=train.filter(t=>t.y===y);
   return unit(x.map((n,i)=>n+sum(support.map(t=>t.x[i]))));
 });
 const base={version:1,encoder:'bge-small-zh-v1.5-q8_0',dim:512,labels,rank:8,alpha:8,scale:28,W};
 const settings={epochs:16,seed:96261,lr:.003};
 const {best,steps,bestEpoch,bestDev,history}=fit(base,train,dev,settings);
 assert(valid(best));
 const test=split('test');
 const report={settings,steps,bestEpoch,digest,classes:labels.length,examples:train.length,dev:bestDev,baselineDev:metrics(best,dev,false),before:metrics(best,test,false),after:metrics(best,test),train:metrics(best,train),predictions:test.map(({q,y,x})=>({q,target:labels[y],base:rank(best,x,false)[0].id,predicted:rank(best,x)[0].id}))};
 const data=JSON.stringify(best,(k,v)=>typeof v==='number'?+v.toFixed(9):v);
 assert.equal(metrics(JSON.parse(data),test).top1,report.after.top1);
 fs.writeFileSync(out,data,{flag:'wx'});
 console.log(JSON.stringify({...report,predictions:undefined,sha256:hash(data)}));
 fs.writeFileSync(out+'.report',JSON.stringify({...report,history},null,1),{flag:'wx'});
}
module.exports={fit,metrics};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1});
