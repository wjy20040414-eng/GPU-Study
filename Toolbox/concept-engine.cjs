'use strict';
const {runtime} = require('./concept-runtime.cjs');
const clean=s=>s.normalize('NFKC').replace(/\x60/g,'').replace(/\s+/g,' ').trim();
const norm=s=>s.toLowerCase().replace(/\s+/g,'').replace(/[.;。]$/,'');
function classify(patterns){
  return s=>{
    const hits=patterns.filter(([re])=>re.test(norm(s)));
    return hits.length===1?hits[0][1]:null;
  };
}
function vocab(domain,reason,yes,no){
  return [domain,reason,classify([[yes,true],[no,false]])];
}
const clKinds={
  computeunit:'sm',processingelement:'lane',ndrange:'grid',workitem:'thread',workgroup:'block',
  localmemory:'shared',privatememory:'private',globalmemory:'global',constantmemory:'constant',
  clcreatebuffer:'alloc',clenqueuereadbuffer:'copy',clenqueuewritebuffer:'copy',
  clenqueuecopybuffer:'copy',clenqueuefillbuffer:'fill',clreleasememobject:'release'
};
const gpuKinds={
  streamingmultiprocessor:'sm',sm:'sm',streamingprocessor:'lane',cudacore:'lane',sp:'lane',
  thread:'thread',threadblock:'block',block:'block',warp:'warp',grid:'grid',
  globalmemory:'global',sharedmemory:'shared',localmemory:'private',constantmemory:'constant',
  cudamalloc:'alloc',cudamemcpy:'copy',cudamemset:'fill',cudafree:'release'
};
function opencl(s){
  const m=s.match(/^(.+?)\s+(?:is|are)\s+(?:like|equivalent to|analogous to|similar to)\s+(.+)$/i)||
    s.match(/^(.+?)\s*(?:相当于|对应于?|等价于|↔|<->)\s*(.+)$/i);
  if(!m)return null;
  const [a,b]=m.slice(1).map(v=>norm(v.replace(/^(?:an?|the)\s+|\s+in\s+(?:OpenCL|CUDA)$/gi,''))
    .replace(/^(?:opencl|cuda)中(?:的)?/,'').replace(/\(\.{0,3}\)$/,'').replace(/-/g,''));
  const idx=a.match(/^get_(local_id|local_size|group_id|num_groups|global_size|global_id)\(([012])\)$/);
  if(idx){
    const names={local_id:'threadidx',local_size:'blockdim',group_id:'blockidx',num_groups:'griddim'};
    const ax='.'+'xyz'[idx[2]];
    const rhs=names[idx[1]];
    if(/^(?:threadidx|blockdim|blockidx|griddim)\.[xyz]$/.test(b))return rhs?rhs+ax===b:false;
    if(idx[1]==='global_size'&&['griddim'+ax+'*blockdim'+ax,'blockdim'+ax+'*griddim'+ax].includes(b))return true;
    return null;
  }
  return Object.hasOwn(clKinds,a)&&Object.hasOwn(gpuKinds,b)?clKinds[a]===gpuKinds[b]:null;
}
function libraries(t){
  const q=t.prompt.toLowerCase();
  if(q.includes('opencl')&&q.includes('cuda'))
    return ['OpenCL 对应关系','按处理层级、坐标轴和操作语义比较。工作组对应线程块，gridDim 表示组数，读写缓冲区属于复制。',opencl];
  if(/cuda[- ]?aware|支持.*cuda/.test(q)&&/mpi/.test(q))
    return vocab('MPI 实现','支持 GPU 缓冲区的 MPI 实现可在相应配置下直接接收设备指针。OpenCL 和 OpenMP 属于不同编程接口。',
      /^(?:mvapich2(?:-gdr)?|openmpi|ibmplatformmpi|hpc-x|craympich)$/, /^(?:opencl|openmp|openacc|cuda|nccl|triton)$/);
  if(/mpi/.test(q)&&/openmp/.test(q)&&/model|paradigm|模型/.test(q))
    return vocab('并行模型','OpenMP 典型用法是共享地址空间的线程并行，MPI 以进程间消息传递为核心。',
      /^openmp.*(?:sharedmemory|共享内存).{0,25}mpi.*(?:distributedmemory|分布式内存|messagepassing|消息传递)$/,
      /^(?:mpi(?:is|uses).*directive-based.*|openmp(?:uses|使用)(?:inter-processcommunication|distributedmemory|进程间通信|分布式内存)|openmpscalesbetterthanmpioncomputerclusters)$/);
  if(/batched|批处理/.test(q)&&/parallel|并行/.test(q))
    return vocab('批处理并行','将同一算法作用在一批独立输入上，便于在批维度并行。',
      /^(?:uses?)?multipleinputs?with(?:the)?samealgorithm$/,
      /^(?:uses?)?(?:a?singleinputwith(?:the)?(?:same|different)algorithms?|multipleinputs?withdifferentalgorithms?)$/);
  if(/openacc/.test(q)&&/parallelize|语言|languages?/.test(q)&&!/cuda/.test(q)){
    return ['OpenACC 语言','标准 OpenACC 指令支持 C、C++ 与 Fortran。',s=>{
      const words=norm(s).replace(/only$/,'').split(/,and|,|and|和|、/);
      if(!words.every(w=>['c','c++','fortran','java','c#','python','rust'].includes(w)))return null;
      return (!/only$/i.test(s)||new Set(words).size===3)&&words.every(w=>['c','c++','fortran'].includes(w));
    }];
  }
  if(q.includes('openacc')&&q.includes('cuda')&&/compar|对应|比较/.test(q)){
    const operations={copyin:'copy',copyout:'copy',copy:'copy',create:'alloc',gang:'block',worker:'thread',vector:'lane'};
    return ['OpenACC 层次','按常见 GPU 编程类比分配、复制和并行层次。gang 对应线程块，worker 表示块内并发工作者。OpenACC 没有独立的 barrier 指令。',s=>{
      const m=s.match(/^(.+?)\s+in OpenACC\s+(?:is|are)\s+(?:like|similar to)\s+(.+?)\s+in CUDA$/i);
      if(!m)return null;
      const [a,b]=m.slice(1).map(v=>norm(v).replace(/\(\.{0,3}\)$/,'').replace(/s$/,''));
      if(/^#?(?:pragmaacc)?barrier$/.test(a))return false;
      return Object.hasOwn(operations,a)&&Object.hasOwn(gpuKinds,b)?operations[a]===gpuKinds[b]:null;
    }];
  }
  if(/cublas\b/.test(q)&&!/cublaslt|row.*col|transpose|转置/.test(q)){
    const level=q.match(/(?:level\s*([123])|([123])(?:st|nd|rd)?\s*level|第?\s*([123])\s*级)/);
    if(level){
      const n=Number(level[1]||level[2]||level[3]);
      return ['BLAS 层级','一级为向量运算，二级为矩阵与向量运算，三级为矩阵与矩阵运算。',s=>{
        const type=norm(s).replace(/(?:operations?|运算)$/,'').replace(/[-×与]/g,'');
        const levels={vectorvector:1,vectorvectorandscalar:1,向量向量:1,matrixvector:2,矩阵向量:2,
          matrixmatrix:3,矩阵矩阵:3,scalarscalar:0,标量标量:0};
        return Object.hasOwn(levels,type)?levels[type]===n:null;
      }];
    }
    if(/storage|layout|存储|布局/.test(q))
      return vocab('cuBLAS 布局','传统 cuBLAS 的稠密矩阵默认按列主序解释，主维长度按列间距给出。',
        /^(?:column-?major(?:order)?|列主序)$/, /^(?:(?:row|diagonal)-?major(?:order)?|compressedrowstorage|行主序|对角主序)$/);
  }
  if(/cusolverdn/i.test(q)&&/64[- ]?bit|64\s*位/.test(q))
    return vocab('cuSOLVER 接口','cuSOLVERDn 的通用接口支持 64 位维度参数。',
      /^(?:the)?cusolverdngeneric(?:api)?$/, /^(?:the)?cusolver(?:dnlegacy|sp|rf)(?:api)?$/);
  if(/thrust/.test(q)&&/stream|流/.test(q))
    return vocab('Thrust 流绑定','通过 CUDA 执行策略的 on(stream) 指定执行流。',
      /^(?:thrust::)?cuda::par(?:_nosync)?\.on\(\w*\)$/, /^(?:thrust::)?(?:cuda)?setstream(?:\(\))?$/);
  if(/cufft/.test(q)&&/1d|一维/.test(q)&&/real|实数/.test(q)&&/complex|复数/.test(q)&&!/in.place|原地|batch/.test(q)){
    const len=q.match(/\b([a-z])\s+real\b/);
    if(!len)return null;
    return ['实数 FFT','长度为 '+len[1].toUpperCase()+' 的实序列有共轭对称性，非冗余复数输出长度为 floor(N/2)+1。',s=>{
      const x=norm(s).replaceAll(len[1],'n');
      if(/^(?:\[n\/2\]|floor\(n\/2\)|⌊n\/2⌋|n\/2)\+1$/.test(x))return true;
      return /^(?:n|2\*?n|n\/2|n-1)$/.test(x)?false:null;
    }];
  }
}
function systems(t){
  const q=t.prompt.toLowerCase(),ctx=t.stem.toLowerCase();
  if(/(?:best performance|best practices|tuning advice|调优建议)/.test(q)&&/kernel|线程块|cuda/.test(ctx)&&!/must|always|必须|强制/.test(q))
    return vocab('核函数调优','可先按 warp 宽度对齐线程块、尝试多块驻留并减少不必要的主机传输。调优建议需通过实测验证。',
      /^(?:(?:the)?(?:numberof)?threadsperblock(?:shouldbe|=|shouldrangebetween)(?:(?:a)?multiples?ofwarpsize|128and256)|(?:in(?:a|one)(?:simtcore|sm),?)?(?:several|multiple)smallerthreadblocks(?:insteadofonelargethreadblock)?run|eachblockshouldcontains?aminimumof64threads|(?:avoidanceof|reduce|avoid)hostanddevicecommunication)$/,
      /^(?:maximizeoccupancywithoutmeasuringruntime|只按占用率排名)$/);
  if(/operand collector|操作数收集/.test(q)&&/component|组成|部件/.test(q))
    return vocab('操作数收集','寄存器分银行存储，仲裁器协调读请求，交叉开关把操作数送到对应收集单元。',
      /^(?:arbit(?:er|rator)|registerfilebanks?|crossbar|collectorunits?|仲裁器|寄存器组|交叉开关|收集单元)$/,
      /^(?:l[12]cache|dram|显存|纹理单元|textureunit)$/);
  if(/cuda/.test(q)&&/性能分析工具|profiling tools?/.test(q)&&!/only|仅|动态|实时/.test(q))
    return vocab('CUDA 性能分析','Nsight 等工具可分析运行时行为，cuobjdump 可用于静态检查设备二进制。编译、汇编、链接程序并非专用分析工具。',
      /^(?:cuobjdump|nvdisasm|nsight(?:compute|systems)|nvprof|ncu|nsys)$/, /^(?:nvcc|ptxas|nvlink|nvprune|gcc)$/);
  if(/(?:highest|maximum|best|最高|最大).{0,20}(?:bandwidth|带宽)/.test(q)&&/host|主机/.test(q)&&/device|设备/.test(q)&&/transfer|copy|传输|拷贝/.test(q)){
    if(/只选|仅选|only one|排除|最低|功耗/.test(ctx))return null;
    return vocab('锁页传输','锁页内存又称 pinned 或 page-locked memory，可避免可分页内存传输中的额外暂存。',
      /^(?:(?:pinned|page-?locked)(?:host)?(?:memory)?(?:transfer)?|(?:固定|页面锁定|页锁定|锁页)(?:主机)?内存(?:\(pinnedmemory\))?(?:传输)?)$/,
      /^(?:(?:pageable|host|device)(?:memory)?(?:transfer)?|(?:主机|设备|可分页)内存(?:传输)?)$/);
  }
  if(/(?:direct(?:ly)? (?:read|access)|直接访问|直接读写).{0,15}(?:host memory|主机(?:端)?内存)/.test(q)&&/gpu|device|设备/.test(q)&&/choice|best|首选|最佳|合适/.test(q)){
    if(/not support|cannot|不支持|无法|hmm|ats\b/.test(ctx))return null;
    return vocab('映射主机内存','设备支持映射时，零拷贝让 GPU 直接读写映射到设备地址空间的锁页主机内存。',
      /^(?:zero-?copy(?:memory)?|mapped(?:pinned|page-?locked)?(?:host)?memory|零(?:拷贝|复制)(?:内存)?)$/,
      /^(?:(?:unified|managed|global|shared)memory|(?:统一|托管|全局|共享)内存)$/);
  }
  if(/(?:occupancy|占用率)/.test(q)&&/highest|maximi|最大|最高|资源因素/.test(q)&&/decided|factor|影响|考虑|限制因素/.test(q)&&!/limitation factor|瓶颈|计算|how many/.test(q))
    return vocab('驻留约束','驻留块数同时受每 SM 的寄存器、共享内存、块数、warp 和线程数上限限制。',
      /^(?:(?:the)?(?:amountof|totalnumberof|maximumnumberof)(?:shared?memory|registers|blocks|threads|warps)per(?:simtcore|sm)|每个?sm的?(?:最大|最多)?(?:共享内存|寄存器|线程块|线程|warp)(?:容量|总数|数|上限|数量))$/,
      /^(?:显存带宽|全局内存容量|时钟频率|memorybandwidth|clockfrequency)$/);
  const dwf=/dwf|dynamic warp formation|动态.*(?:重组|线程束)/.test(q)&&/启动|重组条件|when|trigger/.test(q);
  const uniform=/simd/.test(q)&&/利用率/.test(q)&&/最大|最高/.test(q)&&/条件|情况/.test(q);
  if(dwf!==uniform&&!/guarantee|一定|保证|至少|最小/.test(q)){
    const mixed=/^(?:部分|一些)(?:线程|if)?条件(?:为|是)(?:true|false|真|假)$/;
    const same=/^(?:所有|全部)(?:线程|if)?条件(?:都|均)?(?:为|是)(?:true|false|真|假)$/;
    if(dwf)return vocab('动态 warp 重组','部分线程选择不同路径时可能发生分歧。跨 warp 重组还需要有处在同一执行位置的活跃线程。',mixed,same);
    return vocab('SIMD 路径一致性','所有活动线程一致取真或一致取假，均可避免分歧路径串行造成的通道闲置。',same,mixed);
  }
  if(/ptx/.test(q)&&/elf|cubin/.test(q)&&/compil|编译/.test(q)&&!/disassembl|提取/.test(q))
    return vocab('PTX 编译接口','nvPTXCompiler 支持编译器实例管理、编译、诊断和读取生成的程序。',
      /^nvptxcompiler(?:create|destroy|compile|getcompiledprogram(?:size)?|get(?:error|info)log(?:size)?)(?:\(\))?$/,
      /^(?:cuobjdump|nvdisasm|nvprune|nvlink)$/);
  if(/(?:disassembl|反汇编)/.test(q)&&/cubin|sass|ptx/.test(q))
    return vocab('二进制工具','cuobjdump 可以提取 PTX 并反汇编设备代码，nvdisasm 可反汇编 cubin。nvprune 用于裁剪二进制。',
      /^(?:cuobjdump|nvdisasm)$/, /^(?:nvprune|nvcc|nvlink|ptxas)$/);
  if(/tensor core/.test(q)&&/库|librar/.test(q)&&!/only|仅|必须|always|一定|guarantee/.test(q))
    return ['Tensor Core 软件栈','在兼容硬件、数据类型和矩阵布局下，相关矩阵、卷积、稀疏计算库和推理框架提供 Tensor Core 路径。',s=>{
      const parts=norm(s).split(/或|、|\/|,|\bor\b/);
      if(parts.every(x=>/^(?:cublas(?:lt)?|cudnn|cutlass|cusparse(?:lt)?|tensorrt)$/.test(x)))return true;
      if(parts.every(x=>/^(?:cuobjdump|nvcc|nvlink|nccl|curand)$/.test(x)))return false;
      return null;
    }];
  if(/tile/.test(q)&&/语言|language/.test(q)&&/级|level/.test(q))
    return vocab('分块编程','块级语言直接提供张量块操作和线程映射抽象。普通宿主语言本身不包含这些 GPU 原语。',
      /^(?:cutile|triton|tilelang)$/, /^(?:python|java|c|c\+\+)$/);
  if(/访存效率|memory efficiency/.test(q)&&/优化|optim/.test(q)&&/内存|memory/.test(q))
    return vocab('存储层次','全局访存合并、共享内存冲突、寄存器复用、常量广播和统一内存迁移均可影响访存效率。',
      /^(?:(?:全局|共享|常量|统一)内存(?:\(unifiedmemory\))?|寄存器|(?:global|shared|constant|unified)memory|registers?)$/,
      /^(?:线程块数量|编译时间|主频)$/);
}
function tensor(t){
  const q=t.prompt,src=t.common||t.stem;
  if(/triton/i.test(q)&&/default|默认/i.test(q)&&/num_warps/.test(q)&&!/custom|指定|配置覆盖|autotune/i.test(q))
    return vocab('Triton 默认配置','常规 Triton 核的 num_warps 默认值为 4，显式配置和自动调优可覆盖它。',/^4$/, /^(?!4$)\d+$/);
  if(/ascend\s*c/i.test(q)&&/__aicore__/.test(q)&&/作用|用途/.test(q))
    return vocab('Ascend C 执行位置','__aicore__ 指定设备侧 AI Core 执行空间。',
      /^指定(?:核函数)?在(?:设备端的?)?(?:npu|aicore)上执行$/, /^指定(?:核函数)?在(?:设备端的?)?cpu上执行$/);
  if(/减少|降低/.test(q)&&/共享内存/.test(q)&&/占用|用量/.test(q)){
    const tiles=[...src.matchAll(/T\.alloc_shared\(\((\w+),\s*(\w+)\),\s*(\w+)\)/g)];
    if(!tiles.length||tiles.length!==(src.match(/alloc_shared/g)||[]).length)return null;
    const dims=new Set(tiles.flatMap(m=>m.slice(1,3)));
    return ['共享缓冲区','按共享张量形状各维乘积与每元素字节数计算。缩小分块维度可减少缓冲区，单改线程数不会改变张量大小。',s=>{
      const m=s.match(/^(减小|缩小|增大|增加)\s*(.+)$/);
      if(m&&m[2].split(/\s*(?:或|、|和)\s*/).every(v=>dims.has(v)))return /减小|缩小/.test(m[1]);
      if(/^(?:增加|减少)threads至\d+$/.test(norm(s))&&!dims.has('threads'))return false;
      if(/^(?:将)?dtype改为t.float32$/.test(norm(s))&&/dtype\s*=\s*T\.float16/.test(src)&&tiles.every(v=>v[3]==='dtype'))return false;
      return null;
    }];
  }
  const space=v=>{
    if(!/^[a-zA-Z_]\w*$/.test(v))return null;
    const match=src.match(new RegExp('\\b'+v+'\\s*(?::\\s*T\\.(Tensor|Buffer)\\b|=\\s*T\\.alloc_(shared|fragment)\\b)'));
    return match?(match[1]?'global':match[2]):null;
  };
  const mem=v=>({全局内存:'global',共享内存:'shared',寄存器:'fragment',常量内存:'constant',globalmemory:'global',
    sharedmemory:'shared',registers:'fragment',constantmemory:'constant'})[v];
  const copy=q.match(/T\.copy\(\s*(\w+)(?:\[[^\]]+\])?\s*,\s*(\w+)(?:\[[^\]]+\])?\s*\)/);
  if(copy&&/流向|传输方向|direction/i.test(q)){
    const from=space(copy[1]),to=space(copy[2]);
    if(!from||!to)return null;
    return ['TileLang 搬运','T.copy 的第一项为来源，第二项为目标。按张量和缓冲区的声明判断存储位置。',s=>{
      const pair=norm(s).replace(/^从/,'').split(/到|至|->|→/);
      if(pair.length!==2||!pair.every(mem))return null;
      return mem(pair[0])===from&&mem(pair[1])===to;
    }];
  }
  const v=q.match(/(?:变量\s*|variable\s+)([a-zA-Z_]\w*)/i)?.[1];
  if(v&&space(v)&&/存储|内存|memory/.test(q))
    return ['张量存储','T.Tensor 为外部张量，alloc_shared 为块内共享缓冲，alloc_fragment 是分布到线程上的寄存器片段。',s=>mem(norm(s))?mem(norm(s))===space(v):null];
  if(/@T\.prim_func/.test(q)&&/作用|用途/.test(q))
    return vocab('计算原语','prim_func 把函数标记为供编译器处理的张量计算原语。',
      /^(?:标记|声明|定义).*?(?:计算原语|原语函数).*$/, /^(?:定义.*类型|分配.*(?:共享内存|寄存器)|启动线程块.*)$/);
  if(/tl\.sum\(/.test(q)&&/优势|好处/.test(q))
    return vocab('并行归约','tl.sum 表达并行归约，编译器可利用线程内和跨线程的归约指令。资源用量需看具体实现。',
      /^(?:利用|提高|提升).*并行性$/, /^(?:无性能影响|(?:减少|降低)(?:寄存器|共享内存)(?:使用量|占用))$/);
}
function solve(task){
  if(!task||task.broken||!Array.isArray(task.keys)||!task.opts||typeof task.prompt!=='string')return null;
  const {keys,opts,mode}=task;
  if(keys.length<2||keys.length>6||[...keys].sort().join('')!=='ABCDEF'.slice(0,keys.length)||
    keys.some(k=>!/^[A-F]$/.test(k)||typeof opts[k]!=='string'||!opts[k].trim()||opts[k].length>1500))return null;
  if(new Set(keys.map(k=>clean(opts[k]))).size!==keys.length)return null;
  const t={...task,prompt:clean(task.prompt),common:clean(task.common||''),stem:clean(task.stem||task.prompt)};
  if(t.stem.length>18000||!t.prompt||/双重否定|not incorrect|not invalid|并非不|不正确的是.*除外/i.test(t.prompt))return null;
  const negative=!!task.negative||/\b(?:not|except|incorrect|invalid|false|wrong)\b|不正确|错误的|不是|不属于|不符合|不包括|无效的/i.test(t.prompt);
  for(const infer of [runtime,libraries,systems,tensor]){
    const rule=infer(t);
    if(!rule)continue;
    const [kind,why,judge]=rule;
    const picks=[],facts=[];
    for(const k of keys){
      const s=clean(opts[k]);
      const all=/^(?:all(?:of)?(?:the)?above|以上(?:都|全)是)$/.test(norm(s));
      const none=/^(?:none(?:of)?(?:the)?above|以上(?:都|全)不是)$/.test(norm(s));
      if((all||none)&&(negative||k!==keys.at(-1)||facts.length<2))return null;
      const value=all?facts.every(Boolean):none?facts.every(x=>!x):judge(s);
      if(typeof value!=='boolean')return null;
      if(all&&value)return null;
      facts.push(value);
      if(value!==negative)picks.push(k);
    }
    if(!picks.length||(mode==='single'&&picks.length!==1))return null;
    return {choice:picks.sort().join(''),kind,explanation:why+(negative?'本问取不符合该条件的选项。':'')};
  }
  return null;
}
module.exports={solve};
