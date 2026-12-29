'use strict';
const peerKind='CUDA 对等访问',copyKind='CUDA 复制参数',memKind='CUDA 内存管理',streamKind='CUDA 流与依赖';
const bytes={float:4,double:8,short:2,int:4,half:2,char:1,uint8_t:1,int32_t:4};
const dir=(from,to)=>'cudaMemcpy'+from+'To'+to;
const addr=(a,idx)=>idx?a+'+'+idx:a;
function transfer({q,options,rule,call}){
  let m;
  // cudaMemcpy(dst,src,n,kind), n measured in bytes. Resolve the
  // address spaces from the stem, never from conventional variable names.
  const host=q.match(/(\w+)(?:为|是)(?:普通)?主机/),dev=q.match(/(\w+)(?:为|是)(?:普通)?设备/),size=q.match(/(\w+)(?:为|是)字节数/);
  const h=host||q.match(/主机(?:端)?(?:已经生成|上)?(?:输入|输出)?(?:数组|指针|缓冲区)(\w+)/);
  const d=dev||q.match(/设备(?:端)?(?:输入|输出)?(?:数组|缓冲区|指针)(\w+)/);
  const direction=[...q.matchAll(/(主机|设备)(?:到|至|→)(主机|设备)/g)];
  if(h&&d&&h[1]!==d[1]&&direction.length===1&&!/下标|偏移|元素|异步|部分|字节数为/.test(q)){
    const [_,src,dst]=direction[0],names={主机:h[1],设备:d[1]};
    const args=options.map(x=>x.match(/^cudaMemcpy\((\w+),(\w+),(\w+),cudaMemcpy(?:Device|Host)To(?:Device|Host)\)$/));
    if(src===dst||args.some(x=>!x)||new Set(args.map(x=>x[3])).size!==1||size&&size[1]!==args[0][3])return;
    return call(copyKind,'cudaMemcpy 先传目标 '+names[dst]+'，再传源 '+names[src]+'，方向由源指向目标。','cudaMemcpy',[names[dst],names[src],args[0][3],src==='主机'?'cudaMemcpyHostToDevice':'cudaMemcpyDeviceToHost']);
  }
  if(host&&dev&&size&&/复制|拷贝|cudaMemcpy/.test(q)&&host[1]!==dev[1]){
    const owner=new Map([[host[1],'Host'],[dev[1],'Device']]);
    return rule(copyKind,'cudaMemcpy 依次传目标、源、字节数、方向。方向由源所在空间指向目标所在空间。',s=>{
      const f=s.match(/^cudaMemcpy\((\w+),(\w+),(\w+),(cudaMemcpy\w+)\)$/);
      if(!f||!owner.has(f[1])||!owner.has(f[2])||f[1]===f[2]||f[4]==='cudaMemcpyDefault')return null;
      return f[3]===size[1]&&f[4]===dir(owner.get(f[2]),owner.get(f[1]));
    });
  }
  const both=q.match(/设备指针(\w+)(?:和|、|与)(\w+)/);
  if(both&&(m=q.match(/(\w+)的?前(\d+)字节(?:复制|拷贝)?(?:到|至)(\w+)/))&&m[1]!==m[3]&&[m[1],m[3]].every(v=>both.slice(1).includes(v)))
    return call(copyKind,'两个地址都属于设备，cudaMemcpy 先传目标再传源，长度按字节。','cudaMemcpy',[m[3],m[1],m[2],'cudaMemcpyDeviceToDevice']);
  if((m=q.match(/设备端(\w+)数组(\w+).*?区间\[(\d+),(\d+)\).*?主机数组(\w+)的起点/))&&/cudaMemcpy.*前三/.test(q)&&Object.hasOwn(bytes,m[1])&&+m[4]>+m[3]){
    const len=(+m[4]-m[3])*bytes[m[1]],target=[m[5],addr(m[2],+m[3]),len].join(',');
    return rule(copyKind,'区间右端不含，源指针按元素偏移，复制长度为 '+len+' 字节，目标在前。',s=>/^\w+(?:\+\d+)?,\w+(?:\+\d+)?,\d+$/.test(s)?s===target:null);
  }
  let data;
  if((m=q.match(/主机指针(\w+).*?设备指针(\w+).*?主机下标(\d+)(?:到|至)(\d+).*?设备下标(\d+)/))&&!/不含|不包括|开区间/.test(q))
    data=[m[1],+m[3],m[2],+m[5],+m[4]-m[3]+1];
  else if((m=q.match(/(\w+)的前(\d+)项.*?写入从?(\w+)\[(\d+)\]/))&&/主机|设备/.test(q))
    data=[m[1],0,m[3],+m[4],+m[2]];
  else if((m=q.match(/(\w+)(?:和|与)(\w+)分别是主机(?:和|与)设备.*?(\w+)\[(\d+)\]起(\d+)项.*?(\w+)\[(\d+)\]/))&&m[1]===m[3]&&m[2]===m[6])
    data=[m[3],+m[4],m[6],+m[7],+m[5],'HostToDevice'];
  const types=[...new Set(q.match(/float|double|short|half|char|int32_t|uint8_t|int/g))];
  if(data&&data[4]>0&&types.length===1){
    const [src,x,dst,y,n,direction]=data,last=y+n-1,len=n*bytes[types[0]];
    if(/short/.test(q)&&!/short占2B/.test(q))return null;
    return rule(copyKind,'源从 '+addr(src,x)+' 开始，目标从 '+addr(dst,y)+' 到下标 '+last+'，共 '+len+' 字节。',s=>{
      const o=s.replace(/&(\w+)\[(\d+)\]/g,'$1+$2');
      const ptr=o.match(/(源|目标|目的)(?:起始)?(?:指针|地址).*?(\w+)\+(\d+)$/);
      if(ptr)return ptr[1]==='源'?ptr[2]===src&&+ptr[3]===x:ptr[2]===dst&&+ptr[3]===y;
      const count=o.match(/(?:长度|字节数)(?:应)?(?:为|是|=)(\d+)(?:B|字节)?$/);
      if(count)return +count[1]===len;
      const end=o.match(/最后.*?(\w+)\[(\d+)\]$/);
      if(end)return end[1]===dst&&+end[2]===last;
      const range=o.match(/覆盖.*下标(\d+)(?:到|至)(\d+).*含两端/);
      if(range)return +range[1]===y&&+range[2]===last;
      const kind=o.match(/方向为cudaMemcpy(\w+)$/);
      if(kind&&direction)return kind[1]===direction;
      return null;
    });
  }
  return null;
}
function peer({q,rule,facts}){
  let m;
  const alloc=q.match(/(?:设备|GPU)(\d+).*?cudaMalloc(?!\w).*?切.*?(?:设备|GPU)(\d+)/);
  if(alloc&&/原分配|归属/.test(q))return rule(memKind,'cudaMalloc 的分配仍属于分配时的设备 '+alloc[1]+'，切换当前设备不改变其归属。',s=>{
    const z=s.match(/(?:属于|归)(?:设备|GPU)(\d+)/);
    return z?z[1]===alloc[1]:/自动.*(?:释放|迁|副本)/.test(s)?false:null;
  });
  if(!/对等|peer|P2P|多GPU|单向|单方向/i.test(q))return null;
  const ids=s=>[...s.matchAll(/(?:GPU|设备|peer|当前)(\d+)/gi)].map(x=>x[1]);
  const read=q.match(/(?:设备|GPU)(\d+)(?:上)?的?(?:内)?核(?:函数)?(?:需|要|将|想|可|直接|读取|访问)/);
  const devices=[...new Set(ids(q))];
  if(read&&devices.length===2&&/直接(?:读|访问|写)|解引用/.test(q)&&/启用|开启|设置|配置|EnablePeer/.test(q)){
    const who=read[1],owner=devices.find(d=>d!==who);
    return rule(peerKind,'由设备 '+who+' 的内核发起访问，应以它为当前设备，将分配所在的设备 '+owner+' 作为 peer。',s=>{
      const z=s.match(/(?:当前|选|选择)(?:设备|GPU)?(?:为|=)?(\d+),?(?:启用|打开)?(?:访问|peer)(?:设备|GPU)?(?:为|=)?(\d+)$/i);
      if(z)return z[1]===who&&z[2]===owner;
      const api=s.match(/^cudaSetDevice\((\d+)\);cudaDeviceEnablePeerAccess\((\d+),0\)$/);
      if(api)return api[1]===who&&api[2]===owner;
      return /^只(?:增加|切换)/.test(s)?false:null;
    });
  }
  if((m=q.match(/只在(?:GPU|设备)(\d+).*?(?:对|目标)(?:GPU|设备)(\d+).*?(?:启用|访问|peer)/i))&&/启用|开启/.test(q)){
    const [_,from,to]=m;
    return rule(peerKind,'开启的访问是 '+from+' → '+to+'。反向要另行配置，开启本身不复制、迁移数据或同步内核。',s=>{
      if(/不会自动迁移/.test(s))return true;
      if(/自动.*(?:串行|复制|共享|迁移)/.test(s))return false;
      const [a,b]=ids(s);
      if(/反向|相反方向/.test(s)&&/另行|应在|配置/.test(s)&&a&&!/无需|不用/.test(s))return a===to&&(!b||b===from);
      if(a&&b&&/可.*访问/.test(s)&&!/不可|不可以/.test(s))return a===from&&b===to;
      return null;
    });
  }
  if(/多GPU/.test(q))return facts(peerKind,'当前设备由主机线程选择，对等能力按设备对和方向判断。统一地址不保证可访问，主机中转可能增加搬运。',/cudaSetDevice.*(?:改变|设置).*当前设备|对等访问.*(?:检查|设备对)|单向.*不代表.*反方|主机转发.*多.*搬运|统一虚拟地址不保证/,/无条件.*解引用|所有流.*必定.*同一设备/);
  return null;
}
function events({q,rule}){
  // Build a partial order from stream-local order and explicit event edges.
  if(!/流/.test(q)||!/记录/.test(q)||!/等待/.test(q))return null;
  const sequences=[...q.matchAll(/(\w+)(?:依次提交|依次执行|依次|提交)?((?:\w+|(?:记录|等待)(?:事件)?\w+)(?:、(?:\w+|(?:记录|等待)(?:事件)?\w+))+)/g)];
  if(sequences.length>=2&&/次序|顺序/.test(q)){
    const edge=new Map(),rec=new Map(),wait=[],tasks=new Set();
    for(const [,s,seq] of sequences){
      const items=seq.split('、');
      let prev=null;
      for(const [j,item] of items.entries()){
        const event=item.match(/^(记录|等待)(?:事件)?(\w+)$/);
        const node=event?s+'#'+j:item;
        if(edge.has(node))return null;
        edge.set(node,new Set());
        if(prev)edge.get(prev).add(node);
        if(event){
          if(event[1]==='记录'){if(rec.has(event[2]))return null;rec.set(event[2],node);}
          else wait.push([event[2],node]);
        }else tasks.add(node);
        prev=node;
      }
    }
    for(const [ev,node] of wait){if(!rec.has(ev))return null;edge.get(rec.get(ev)).add(node);}
    for(const k of edge.keys())for(const v of edge.values())if(v.has(k))for(const x of edge.get(k))v.add(x);
    if([...edge].some(([k,v])=>v.has(k)))return null;
    return rule(streamKind,'流内提交顺序与事件记录到等待的依赖构成偏序，只有沿依赖可达的次序才是必然的。',s=>{
      const m=s.match(/^(\w+)完成后(\w+)才能开始$/);
      return m&&tasks.has(m[1])&&tasks.has(m[2])?edge.get(m[1]).has(m[2]):null;
    });
  }
  const seq=q.match(/同一流依次提交(\w+)、记录事件(\w+)、(\w+).*主机等待(\w+)成功/);
  if(seq&&seq[2]===seq[4]&&seq[1]!==seq[3])return rule(streamKind,'主机等到事件时，此前任务必已结束，此后的任务完成与否没有保证。',s=>{
    const r=s.match(/^(\w+)(也?可能|必然|一定)?(尚未|已经|已)完成$/);
    if(r&&[seq[1],seq[3]].includes(r[1]))return r[1]===seq[1]?r[3]!=='尚未':/可能/.test(r[2]);
    return /等待.*必然阻止.*启动/.test(s)?false:null;
  });
  return null;
}
module.exports=ctx=>{
  const {q,prompt,options,rule,name,call,facts}=ctx;
  if(/(?:1个|一个|同一)(?:线程)?块内/.test(q)&&/(?:全部|所有)线程/.test(q)&&/(?:必定|一定|总是)相同/.test(q)&&!/可能|不一定|不同块/.test(q))
    return rule('线程层次','块坐标及网格和块的尺寸由同一块的线程共享。线程坐标、线性编号和 lane 值可以不同。',s=>{
      if(/^(?:blockIdx|blockDim|gridDim)\.[xyz]$/.test(s))return true;
      if(/^threadIdx\.[xyz]$|^(?:块内)?(?:线程的?)?(?:线性)?编号$|^lane(?:号|编号)(?:$|.*唯一且相同$)/i.test(s))return false;
      return null;
    });
  if(/共享(?:内存|数组)|sharedmemory/i.test(q)&&/块内|同一块/.test(q)&&/合理|正确|可行|恰当/.test(q))
    return facts('共享内存与同步','块内协作可以复用已装入的数据。跨线程消费前按需同步，块内屏障不能协调任意两个线程块。',
      /^(?:将|让)?(?:同一|一个)?(?:小)?块内的?数据(?:复用|用于多次计算)$|^(?:加载|装入|读入)后(?:按需|在需要时)(?:执行|使用)(?:全块|块内)屏障$/,
      /^(?:以|用)(?:块内同步|块内屏障|__syncthreads\(\))(?:代替|替代).*(?:跨块|两块间|全局).*屏障$|^允许.*提前退出后仍依赖.*(?:装入|载入|加载).*数据$/);
  let m;
  if(/\benables?\s+peer\s+(?:memory\s+)?access\b/i.test(prompt)&&/\b(?:API|function|call)\b/i.test(prompt)&&!/query|check|disable|whether/i.test(prompt))
    return name(peerKind,'cudaDeviceEnablePeerAccess 在当前设备启用对指定设备的访问。','cudaDeviceEnablePeerAccess');
  if(/(?:specific|selected).*device/i.test(q)&&/beforecudaMalloc/i.test(q))return name(peerKind,'先用 cudaSetDevice 选择将要分配内存的当前设备。','cudaSetDevice');
  if(/CUDAAPI/i.test(q)&&/asynchronousdatatransfer/i.test(q)&&!/stream|peer|2D|3D/i.test(q))return name(copyKind,'cudaMemcpyAsync 是 CUDA 的异步线性复制接口。','cudaMemcpyAsync');
  if(/CUDAAPI/i.test(q)&&/allprevious.*(?:kernel|work).*device.*completed/i.test(q))return name(streamKind,'cudaDeviceSynchronize 等待当前设备此前提交的工作。','cudaDeviceSynchronize');
  if(/UnifiedMemory/i.test(q)&&/memoryregionlocal|prefetch/i.test(q))return name(memKind,'cudaMemPrefetchAsync 可向目标处理器预取托管内存。','cudaMemPrefetchAsync');
  if(/release.*(?:lockedpage|pagelocked|pinned).*memory/i.test(q)&&!/register/i.test(q))return name(memKind,'CUDA 分配的锁页主机内存用 cudaFreeHost 释放。','cudaFreeHost');
  if(/cudaMalloc/i.test(q)&&/firstargument/i.test(q)&&(m=prompt.match(/pointer\s+variable\s+(\w+)/i)))return name(memKind,'cudaMalloc 的首参是用于接收地址的指针变量的地址。',['(void**)&'+m[1],'&'+m[1]]);
  if(/cudaMalloc/i.test(q)&&/secondargument/i.test(q)&&(m=prompt.match(/array\s+of\s+(\w+)\s+(integer|float|double|int)\s+elements/i))){
    const type=m[2]==='integer'?'int':m[2];
    return name(memKind,'cudaMalloc 的容量按字节计，元素数乘以元素宽度。',[m[1]+'*sizeof('+type+')','sizeof('+type+')*'+m[1]]);
  }
  if(/CUDAAPI/i.test(q)&&/returnedvalue|returntype/i.test(q)&&(m=prompt.match(/declare\s+(?:a\s+)?variable\s+(\w+)/i)))return name('CUDA 错误处理','CUDA Runtime 的错误状态类型为 cudaError_t。','cudaError_t'+m[1]);
  if((m=prompt.match(/copy\s+(\d+)\s+bytes\b[^.]*?from\s+(host|device)\s+array\s+(\w+)[^.]*?to\s+(host|device)\s+array\s+(\w+)/i))&&/CUDA/i.test(q)){
    const space=v=>v.toLowerCase()==='host'?'Host':'Device';
    return call(copyKind,'cudaMemcpy 先传目标、再传源和字节数，方向从源指向目标。','cudaMemcpy',[m[5],m[3],m[1],dir(space(m[2]),space(m[4]))]);
  }
  if(/复制|拷回|cudaMemcpy|主机下标|写入从|指针/.test(q)){
    const r=transfer(ctx);if(r)return r;
  }
  const p=peer(ctx)||events(ctx);if(p)return p;
  if((m=q.match(/(\w+)\*(\w+).*?(\d+)个(\w+).*申请.*设备内存/))&&m[1]===m[4]&&Object.hasOwn(bytes,m[1])){
    const [,type,ptr,n]=m;
    return rule(memKind,'cudaMalloc 接收设备指针变量的地址，容量应为元素个数乘以 sizeof('+type+')。',s=>{
      const a=s.match(/^cudaMalloc\((?:\(void\*\*\))?&(\w+),(.+)\)$/);
      if(!a)return /^cuda(?:HostAlloc|MallocHost|Malloc)\(/.test(s)?false:null;
      return a[1]===ptr&&[n+'*sizeof('+type+')','sizeof('+type+')*'+n,n+'*sizeof(*'+ptr+')',String(+n*bytes[type])].includes(a[2]);
    });
  }
  if(/cudaError_t/.test(q)&&/说明|描述/.test(q)&&/字符串/.test(q))return name('CUDA 错误处理','cudaGetErrorString 将传入的错误码转换成说明字符串。','cudaGetErrorString');
  if(/CUDA/.test(q)&&/异步执行错误/.test(q))return facts('CUDA 错误处理','启动检查与异步执行检查应分开，定位时可同步相应流并检查返回值。',/检查启动.*同步.*检查|区分.*提交.*执行/,/成功.*足以证明|句柄.*足以证明/);
  if((m=q.match(/指定(?:非默认)?流(\w+)/))&&/主机.*等.*(?:任务|工作).*(?:完成|结束)/.test(q)&&!/查询|非阻塞/.test(q))return name(streamKind,'cudaStreamSynchronize 等待所给流先前提交的工作完成。','cudaStreamSynchronize('+m[1]+')');
  if(/流\w+.*记录事件.*流\w+.*等/.test(q)&&/主机.*(?:继续|非阻塞)/.test(q))return name(streamKind,'cudaStreamWaitEvent 在消费流插入事件等待，主机仍可继续提交。','cudaStreamWaitEvent');
  if((m=q.match(/流(\w+).*写入,流(\w+).*?读取[^,。]*[,。][^\w]*(\w+).*覆盖/))&&m[1]===m[3]&&/异步|依赖/.test(q)){
    const [,writer,reader]=m;
    return rule(streamKind,'复用缓冲前，读流须在读完后记录事件，写流在覆盖前等待它。',s=>{
      const r=s.match(/(\w+)(?:在|的)?读(?:取)?(?:之)?(前|后)记录.*?事件,(\w+).*等待/);
      return r?r[1]===reader&&r[2]==='后'&&r[3]===writer:/固定间隔|旧事件/.test(s)?false:null;
    });
  }
  if((m=q.match(/(\w+)的消费.*?(\w+)的生产/))&&/流/.test(q)){
    return rule(streamKind,'跨流消费需要生产完成后的事件依赖，或主机确认生产结束再提交消费。',s=>{
      const e=s.match(/生产后在(\w+)记录事件,(\w+)等.*后再消费/),h=s.match(/主机等(\w+)完成后再向(\w+)提交/);
      if(e||h)return (e||h)[1]===m[2]&&(e||h)[2]===m[1];
      return /仅依赖.*提交|__syncthreads/.test(s)?false:null;
    });
  }
  if(/重叠/.test(q)&&/cudaMemcpyAsync|H2D/.test(q)&&/检查|考虑|帮助|因素/.test(q))
    return facts(streamKind,'复制与计算重叠应检查硬件能力、锁页主机缓冲、缓冲复用和跨流依赖，避免立即同步。',/是否.*(?:依赖|复用|并发|同步|页锁定|异步传输)|无依赖.*不同.*流|主机缓冲.*使用页锁定/,/同一流.*重叠|立即等待.*空闲/);
  if(/H2D/.test(q)&&/锁页|页锁定/.test(q)&&/输入/.test(q))return facts(streamKind,'主机不能在 H2D 仍读取缓冲时改写它。锁页本身不保证物理并行。',/拷贝完成后复用|重写.*确认.*不再读取/,/保证.*同时执行|改成.*名字.*提前覆盖/);
  if(/H→K→D/.test(q)&&/流水/.test(q))return facts(streamKind,'独立分片可用多套缓冲和事件管理复用，分阶段提交可能减少队首阻塞。',/分批.*提交.*阻塞|多套.*缓冲|事件.*复用/,/每次.*全设备同步/);
  if(/cudaMallocHost|cudaHostAlloc/.test(q)&&/缓冲/.test(q))return facts(memKind,'锁页分配在相关传输结束后用 cudaFreeHost 释放。',/完成后.*cudaFreeHost/,/锁定全部|尚使用.*释放|用cudaFree释放/);
  if(/托管|cudaMallocManaged/.test(q)){
    if(/主动.*迁移|发起预取/.test(q))return name(memKind,'cudaMemPrefetchAsync 可在流中发起托管区域的预取。','cudaMemPrefetchAsync');
    if(/第一次.*慢于|首次.*慢/.test(q))return facts(memKind,'首次访问托管页可能产生缺页与页面迁移开销。',/首次.*可能.*(?:缺页|迁移)/,/改变.*元素类型|只能.*第二次|必然跳过/,true);
    if(/同一组物理|共享物理/.test(q))return facts(memKind,'共享物理内存仍要确认映射和一致性能力，保证访问先后，并按复用模式比较分配策略。',/查询.*能力.*支持|复用.*比较.*分配|保证写入完成.*可见性/,/任意.*主机指针.*直接传/);
    return facts(memKind,'托管内存可使用同一指针，物理驻留与迁移受访问模式影响，仍需保证完成和读写顺序。',/同一指针|预取.*迁移|仍需.*完成|访问模式.*迁移代价/,/保证所有访问.*命中|永远同时|无需考虑.*同步/);
  }
  if(/设备专用分配/.test(q)&&/只供.*GPU/.test(q))return facts(memKind,'优先考虑仅由 GPU 反复使用的中间数据，避免 CPU 频繁访问设备专用区。',/^GPU.*中间/,/CPU.*(?:读|更新|写)/);
  if(/CUDA/.test(q)&&/动态并行/.test(q))return facts('CUDA 动态并行','动态并行允许设备端内核发起新的网格。',/设备.*(?:发射|启动).*子网格/,/普通内联|主机.*(?:选择|发射)/,true);
  if(/CUDA/.test(q)&&/主机和设备.*(?:两份|均可)/.test(q)&&/修饰符|限定符/.test(q))return name('CUDA 限定符','__host__ 与 __device__ 合用生成两端版本。',['__host____device__','__device____host__']);
  if(/CUDA/.test(q)&&/主机直接启动.*核函数/.test(q))return facts('CUDA 限定符','普通 CUDA 核入口以 __global__ 声明，返回类型为 void。',/核函数.*(?:返回类型为void|用__global__声明)/,/__device__.*主机.*直接调用|__host__.*三尖括号/);
  if((m=q.match(/<<<([^<>]+)>>>/))){
    const args=m[1].split(','),tail=q.slice(q.indexOf('>>>')+3).replace(/^.*?\)[;,.。]?/,'');
    if(args.length>=3&&tail.includes(args[2])&&args.filter(x=>x===args[2]).length===1){
      if(/AscendC/.test(q))return facts('核发射参数','Ascend C 直接调用的第三个配置参数表示执行流。',/使用的流|执行流|^stream$/i,/元素数|循环次数|设备编号/);
      if(/^\d+$/.test(args[2])&&!/NPU|昇腾/.test(q))return facts('核发射参数','CUDA 核发射第三项指定每个线程块的动态共享内存字节数。',/每.*块.*动态共享.*字节/,/流编号|寄存器|网格线程/);
    }
  }
  if(/共享内存|__shared__/.test(q)&&!/bank|KiB/.test(q)){
    if(/普通CUDA/.test(q))return facts(memKind,'普通共享内存按块独立且只在该块存活期间有效，块内跨线程依赖要同步，容量会制约驻留。',/用量.*限制.*驻留|动态共享.*启动.*字节|块内.*协同|跨线程.*保证顺序|不同块.*自己的实例/,/不同block.*互相可见|下一次核.*保留|生命周期.*后续核/);
    if(/卷积|邻域/.test(q))return facts(memKind,'邻域可在块内复用，仍要考虑晕区重复加载、同步和共享容量对驻留的影响。',/相邻.*重复装载|相邻.*复用|占用.*驻留|重复装载.*晕区|同步成本/,/自动消除.*边界|一定越多|容量.*无限/);
    if(/转置/.test(q))return facts(memKind,'转置用共享存储变换读写方向，生产消费之间须同步，读写两侧分别考虑合并。',/连续lane.*(?:输入行|输出行)|同步生产者/,/读合并.*自然合并/);
  }
  return null;
};
