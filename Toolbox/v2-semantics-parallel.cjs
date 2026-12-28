'use strict';
const cl='OpenCL 执行模型',acc='OpenACC 数据与执行',mpi='MPI 通信',blas='BLAS 运算与接口',tool='CUDA 编译工具';
const spaces=new Map([['thread',1],['线程',1],['work-item',1],['workitem',1],['工作项',1],['block',2],['threadblock',2],['线程块',2],['work-group',2],['workgroup',2],['工作组',2],['grid',3],['网格',3],['ndrange',3],['warp',4],['sub-group',4],['context',5],['共享内存',6],['__shared__',6],['__local',6],['localmemory',6]]);
module.exports=({q,rule,name,call,facts})=>{
  let m;
  if(/OpenCL/i.test(q)){
    if(/CUDA/i.test(q)&&/comparison|compare|equivalent/i.test(q)){
      const roles=new Map([['computeunit','sm'],['streamingmultiprocessor','sm'],['streamingprocessor','lane'],['clcreatebuffer','allocate'],['cudamalloc','allocate'],['clenqueuereadbuffer','copy'],['clenqueuewritebuffer','copy'],['cudamemcpy','copy'],['cudamemset','fill'],['clreleasememobject','free'],['cudafree','free']]);
      const role=v=>{
        v=v.toLowerCase().replace(/in(?:cuda|opencl)$/,'').replace(/^(?:an?|the)(?=compute|streaming|ndrange|grid|work|thread)/,'').replace(/\(\.*\)$/,'');
        const arg=v.match(/^get_(local_id|local_size|group_id|num_groups|global_size|global_id)\(([012])\)$/);
        if(arg)return ({local_id:'threadidx',local_size:'blockdim',group_id:'blockidx',num_groups:'griddim',global_size:'totalsize',global_id:'globalid'})[arg[1]]+'.'+'xyz'[+arg[2]];
        if(/^(?:threadidx|blockdim|griddim|blockidx)\.[xyz]$/.test(v))return v;
        return roles.get(v)||spaces.get(v);
      };
      return rule(cl,'按协作粒度、索引维度和接口语义逐项比较。工作项对应线程，工作组对应块，组数与全局工作项数不同，复制和填充值不同。',s=>{
        const parts=s.split(/islike|isequivalentto|correspondsto/i).map(role);
        return parts.length===2&&parts.every(Boolean)?parts[0]===parts[1]:null;
      });
    }
    if(/CUDA/i.test(q)&&/迁移|对应|接近|等价|迁往|匹配/.test(q)){
      if(/共享|__shared__/.test(q)&&/地址空间/.test(q))return name(cl,'CUDA 块共享内存对应 OpenCL 工作组内共享的 __local 地址空间。',['__local','local']);
      if(/threadblock|线程块/i.test(q)&&/概念|粒度/.test(q))return name(cl,'CUDA 线程块与 OpenCL 工作组均提供组内协作粒度。',['work-group','workgroup','工作组']);
      return rule(cl,'按执行粒度，线程对应工作项，线程块对应工作组，网格对应 NDRange。',s=>{
        const parts=s.toLowerCase().split(/对应(?:于)?|等价于|相当于|→|↔/).map(p=>spaces.get(p.replace(/^整个/,'')));
        return parts.length===2&&parts.every(Boolean)?parts[0]===parts[1]:null;
      });
    }
    if(/NDRange/.test(q)&&/提交|排入/.test(q)&&/对象/.test(q))return facts(cl,'内核执行命令提交到与目标设备关联的命令队列。',/(?:^|关联的)(?:commandqueue|命令队列)$/i,/program$|event$|buffer$/i,true);
    if(/clCreateBuffer/.test(q)&&/权限|标记/.test(q)){
      if(/只由.*内核写|内核.*只写/.test(q))return name(cl,'CL_MEM_WRITE_ONLY 针对内核访问，主机读回并不要求内核读权限。','CL_MEM_WRITE_ONLY');
      if(/只由.*内核读|内核.*只读/.test(q))return name(cl,'内核只读对应 CL_MEM_READ_ONLY。','CL_MEM_READ_ONLY');
    }
    if(/构建.*程序|编译.*program/i.test(q)&&/API|函数/.test(q))return name(cl,'clBuildProgram 为所选设备构建程序。','clBuildProgram');
    if(/主机端/.test(q))return facts(cl,'主机按索引设置核参数，并等待异步传输完成再复用源区。工作组屏障与上下文各有作用域。',/按.*索引.*clSetKernelArg|等待.*传输.*再复用/,/barrier.*全设备|不相关context.*混用/i);
  }
  if(/clEnqueueReadBuffer/.test(q)&&/CL_FALSE|非阻塞/.test(q)&&/读取|可读/.test(q))return facts(cl,'非阻塞读只负责提交，主机可等该读命令的事件完成再访问目标。',/读事件完成后|读命令完成后/,/设置.*参数|刚返回.*可读|刚创建.*队列/);
  if(/OpenACC/i.test(q)){
    if(/并行.*层[次级]/.test(q))return rule(acc,'OpenACC 并行执行层次是 gang、worker、vector。',s=>/^\w+$/.test(s)?['gang','worker','vector'].includes(s.toLowerCase()):null);
    if(/只读/.test(q)&&/传入|复制到设备/.test(q)){
      const input=q.match(/只读数组(\w+)/),output=q.match(/(?:计算出|生成)的(\w+).*传回/);
      if(input&&output&&!/此前已映射/.test(q))return rule(acc,'只读输入在进入区域时 copyin，完整生成的输出在退出时 copyout。',s=>{
        const parts=[...s.matchAll(/(copyin|copyout|copy|create)\((\w+)\)/g)];
        if(parts.length!==2||parts.map(p=>p[0]).join('')!==s)return null;
        const clauses=new Map(parts.map(p=>[p[2],p[1]]));
        return clauses.get(input[1])==='copyin'&&clauses.get(output[1])==='copyout';
      });
      if(/无需回写|不.*传回/.test(q))return name(acc,'copyin 只在进入数据区时把初值传入设备。','copyin');
    }
    if(/多个.*循环|重复搬|重复传输/.test(q))return facts(acc,'让外层数据区跨越多次计算可保留设备端结果并减少不必要的主机传输，须满足数据依赖。',/外层data.*覆盖|保留设备.*中间结果|不变输入.*外层/,/仅.*CPU线程|更短.*数据区|仅.*vector长度|parallel.*保证.*递推|无条件.*复制全部/);
  }
  if(/OpenMP/.test(q)){
    if(/任一线程.*一次/.test(q)&&/构造|指令/.test(q))return name('OpenMP 工作共享','single 由团队中的一个线程执行，未带 nowait 时末尾有隐式屏障。',['single','#pragmaompsingle']);
    if(/并行循环/.test(q)&&/指令/.test(q)&&!/并行区内/.test(q))return name('OpenMP 工作共享','parallel for 创建线程团队并在团队中分配循环迭代。',['#pragmaompparallelfor','parallelfor']);
  }
  if(/MPI/.test(q)&&/进程/.test(q)){
    if(/查询.*(?:编号|rank)/.test(q))return name(mpi,'MPI_Comm_rank 查询调用进程在通信域内的编号。','MPI_Comm_rank');
    if((m=q.match(/含(\d+)个进程/))&&/合法.*rank/.test(q))return rule(mpi,'域内进程编号从 0 到 '+(+m[1]-1)+'。',s=>/^-?\d+$/.test(s)?+s>=0&&+s<+m[1]:null);
    if(/MPI_Barrier/.test(q))return facts(mpi,'同一通信组的屏障要求全部成员进入，不承担数据交换、归约或设备流同步。',/所有成员.*已进入/,/替代.*交换|同步.*GPU流|自动汇总/);
  }
  if((m=q.match(/source=(\d+).*?tag=(\d+).*?通信域(\w+)/))&&/匹配/.test(q)&&/无通配/.test(q))
    return rule(mpi,'指定源且无通配时，发送进程、标签和通信域必须同时匹配。',s=>{
      const part=s.match(/^进程(\d+),标签(\d+),(?:通信)?域(\w+)$/);
      if(part)return part.slice(1).every((x,i)=>x===m[i+1]);
      return /另一.*通信域/.test(s)?false:null;
    });
  if((/MPI/.test(q)&&/边界|交换/.test(q))||/进程.*邻居.*交换/.test(q))
    return facts(mpi,'邻居交换须匹配消息，发送完成前保护源区，接收完成后再使用结果。屏障不能替代请求完成，实际重叠要测量。',/发送完成前.*(?:不能.*覆盖|不被修改)|阻塞接收.*可能死锁|配对.*MPI_Sendrecv|接收完成前.*不能|隐藏.*需测量|完成前保护.*发送|匹配.*标签.*邻居|读取.*确认.*接收完成/,/MPI_Barrier.*(?:交换|已完成)|阻塞发送.*无限缓冲/);
  if(/cuBLAS/i.test(q)&&/句柄/.test(q)&&/排入|关联|设置/.test(q)){
    const h=q.match(/句柄(\w+)/),stream=q.match(/流(\w+)/);
    if(h&&stream)return call(blas,'cublasSetStream 的第一项是 cuBLAS 句柄，第二项是 CUDA 流。','cublasSetStream',[h[1],stream[1]]);
  }
  if(/BLAS/i.test(q)&&!/复杂度|耗时|性能/.test(q)){
    if(/storageformat|存储格式/.test(q)&&/matrices|矩阵/.test(q)&&!/Lt/i.test(q))return name(blas,'传统 cuBLAS 矩阵默认采用列主序。',['Column-majororder','column-major','列主序']);
    const level=q.match(/(?:level|第)([123])|([123])(?:st|nd|rd)level/i);
    if(level&&/routines|operations|级别/i.test(q)){
      const target=[null,/^vector-vector/i,/^matrix-vector/i,/^matrix-matrix/i][level[1]||level[2]];
      return rule(blas,'BLAS 一级为向量操作，二级为矩阵向量操作，三级为矩阵矩阵操作。',s=>/^(?:matrix|vector|scalar)-/i.test(s)?target.test(s):null);
    }
    let op;
    if(/内积|点积/.test(q)&&/向量/.test(q))op='dot';
    else if(/α\*?A\*?x\+β\*?y/.test(q)&&/稠密矩阵|矩阵向量/.test(q))op='gemv';
    else if(/α\*?x\+y/.test(q)&&/向量/.test(q))op='axpy';
    else if(/矩阵.*矩阵乘|α\*?A\*?B\+β\*?C/.test(q))op='gemm';
    if(op&&!/复数/.test(q)){
      const type=/单精度|float/.test(q)?'s':/双精度|double/.test(q)?'d':'';
      return name(blas,'向量内积、向量线性更新、矩阵向量乘和矩阵乘分别对应 DOT、AXPY、GEMV、GEMM。',type?[(''+type+op).toUpperCase(),'cublas'+type.toUpperCase()+op]:op.toUpperCase());
    }
  }
  if(/傅里叶变换|FFT/i.test(q)&&/哪.*库/.test(q))return name('CUDA 数学库','cuFFT 提供基于计划的快速傅里叶变换。','cuFFT');
  if(/cuFFT/.test(q)&&/计划/.test(q))return facts('CUDA 数学库','变换计划描述维度、批次等配置，与每次输入输出的数值无关。',/变换尺寸|批次数量|变换类型/,/频点.*幅值|输入.*具体数值/);
  if(/cubin/.test(q)&&/反汇编/.test(q)&&/工具/.test(q))return name(tool,'nvdisasm 可直接反汇编 cubin 中的目标机器码。',['nvdisasm','cuobjdump--dump-sass']);
  if(/(?:NVIDIA|PTX|GPU)/.test(q)&&/最终.*指令|机器指令/.test(q)&&/比较|查看|核实/.test(q))
    return facts(tool,'应检查实际目标架构二进制中的 SASS 反汇编。',/SASS反汇编|反汇编.*SASS/,/行号表|预处理|头文件|变量声明/,true);
  if(/PTX/.test(q)&&/驱动/.test(q)&&/兼容/.test(q))return facts(tool,'驱动可将兼容的 PTX 即时编译为目标架构的机器指令。',/目标架构.*机器指令|驱动.*即时编译PTX/,/源文件|工作组描述|主机.*指令|SASS.*C\+\+|SM执行主机|CPU解释/);
  if(/CUDA/.test(q)&&/融合乘加/.test(q)&&/检查|判断/.test(q))return facts(tool,'要核实实际执行的目标版本并反汇编机器码，源码符号或 PTX 行数都不足以判断。',/核实.*目标.*版本|反汇编.*机器码/,/PTX行数.*周期数|只数.*加号/);
  return null;
};
