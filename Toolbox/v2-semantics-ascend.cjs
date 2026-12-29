'use strict';
const pairs={aclInit:'aclFinalize',aclrtCreateStream:'aclrtDestroyStream',aclrtCreateContext:'aclrtDestroyContext',aclrtSetDevice:'aclrtResetDevice',aclrtMalloc:'aclrtFree',aclrtMallocHost:'aclrtFreeHost',aclrtCreateEvent:'aclrtDestroyEvent',aclCreateTensor:'aclDestroyTensor',cudaMalloc:'cudaFree',cudaMallocHost:'cudaFreeHost',cudaHostAlloc:'cudaFreeHost',cudaStreamCreate:'cudaStreamDestroy',cudaEventCreate:'cudaEventDestroy'};
module.exports=({q,options,rule,name,call,facts})=>{
  let m;
  const arch='昇腾计算与存储',vec='Ascend C 矢量运算',pipe='Ascend C 流水与缓冲',host='昇腾主机接口',life='资源生命周期';
  if(/CANN|昇腾|Ascend/i.test(q)&&/计算图|图优化|图编译|图级/.test(q)&&
     /编译|优化|调度|执行/.test(q)&&/组件|引擎|模块|负责/.test(q)&&!/接口名|API|命令行|函数名/.test(q))
    return name('图引擎','GE 负责计算图的编译、优化和执行组织。',['GE','GraphEngine','GraphEngine(GE)','图引擎(GE)','GE(GraphEngine)']);
  const known=q.match(/(?:aclrtMallocHost|aclrtMalloc|aclrtCreateStream|aclrtCreateContext|aclrtCreateEvent|cudaMallocHost|cudaHostAlloc|cudaMalloc|cudaStreamCreate|cudaEventCreate)(?!\w)/);
  if(known&&/释放|销毁|回收/.test(q))return name(life,known[0]+' 取得的资源用 '+pairs[known[0]]+' 配对释放。',pairs[known[0]]);
  if(/配对|对应/.test(q)&&/释放|销毁/.test(q)&&/AscendCL|CANN|CUDA/.test(q))
    return rule(life,'流应销毁，内存按分配类型释放，设备设置和运行时初始化各有配对接口。',s=>{
      const pair=s.match(/^(\w+)(?:与|和|→|,)(\w+)$/);
      return pair&&Object.hasOwn(pairs,pair[1])?pairs[pair[1]]===pair[2]:null;
    });
  if((m=q.match(/流(\w+)(?!\w)/))&&/销毁.{0,4}流/.test(q)){
    const kinds=['aclrtDestroyStream','cudaStreamDestroy'].filter(n=>options.some(o=>o.startsWith(n+'(')));
    if(kinds.length===1)return call(life,'流销毁函数接收流句柄本身。',kinds[0],[m[1]]);
  }
  if(/(?:AIcore|达芬奇)/i.test(q)&&/计算单元|哪个单元/.test(q)){
    if(/分支|循环控制|地址.*计算/.test(q))return name(arch,'标量单元负责控制流、标量和地址计算。','Scalar');
    if(/矩阵乘/.test(q))return name(arch,'矩阵乘由 Cube 单元承担。','Cube');
  }
  if(/MTE/.test(q)&&/通路|搬运|负责|送到/.test(q)&&!/依赖|同步/.test(q)){
    const path=[[/L1.*L0[AB]/,'MTE1','L1 向矩阵输入缓冲 L0A 或 L0B'],[/GM.*(?:L1|UB)/,'MTE2','GM 向片上 L1 或 UB'],[/UB.*GM/,'MTE3','UB 向 GM']].filter(([p])=>p.test(q));
    if(path.length===1)return name(arch,path[0][2]+' 的搬运由 '+path[0][1]+' 负责。',path[0][1]);
  }
  if(/Cube|矩阵乘/i.test(q)&&/累加.*(?:位置|保存|存储)/.test(q))return name(arch,'矩阵乘的累加缓冲为 L0C。','L0C');
  if(/矢量|向量/.test(q)&&/临时|中间结果/.test(q)&&/片上存储/.test(q))return name(arch,'向量计算的片上中间结果通常驻留在统一缓冲区 UB。',['UB','UnifiedBuffer']);
  if(/Vector核/i.test(q)&&/限定符|修饰符/.test(q))return name(arch,'Vector 核限定符为 __vector__。','__vector__');
  if(/逻辑块(?:总数|数量|数目)/.test(q)&&/查询|取得|获取|调用/.test(q)&&!/设置|配置/.test(q))return name(arch,'GetBlockNum 返回本次启动的逻辑块数量，GetBlockIdx 返回当前编号。','GetBlockNum');
  if(/TQue/.test(q)&&/队列.*(?:位置|枚举)/.test(q)&&/结果|输出/.test(q)&&/GM|搬出/.test(q))return name(pipe,'向量计算到搬出阶段的队列使用 VECOUT。','TPosition::VECOUT');
  if(/临时空间|临时缓冲/.test(q)&&/不.*(?:入队|队列)/.test(q)&&/Vector|矢量|向量/.test(q))return name(pipe,'不参与队列交接的矢量临时空间可由 VECCALC 位置的 TBuf 管理。','TBuf<TPosition::VECCALC>');
  if((m=q.match(/TBuf<[^>]+>(\w+)/))&&/获得|取得|取出/.test(q)){
    const dtype=q.match(/half|float|int32_t|int16_t|uint8_t/);
    if(dtype)return name(pipe,'TBuf 通过 Get<T>() 获取指定元素类型的本地张量。',m[1]+'.Get<'+dtype[0]+'>()');
  }
  if((m=q.match(/(?:输入|输出)队列(\w+)/))&&/CopyOut|Compute/.test(q)&&/取(?:得|出)|领取/.test(q)&&/放入|放进|已有|现有|入队/.test(q)){
    const type=q.match(/half|float|int32_t|int16_t|uint8_t/);
    return rule(pipe,'消费已入队的张量应从该队列 DeQue，AllocTensor 会申请新缓冲。',s=>{
      const r=s.match(/^(\w+)\.DeQue<(\w+)>\(\)$/);
      return r?r[1]===m[1]&&(!type||r[2]===type[0]):/^\w+\.\w+/.test(s)?false:null;
    });
  }
  if(/输入/.test(q)&&/TQue/.test(q)&&/生产者|时机|动作/.test(q)){
    const producer=/生产者.*(?:完成|执行|负责)/.test(q);
    return facts(pipe,'生产者先申请张量、搬入、入队，消费者出队，用完后由消费者释放。',producer?/从.*GlobalTensor.*搬入|AllocTensor.*申请|EnQue.*交给/:/生产者先申请|消费者.*(?:使用|处理)后FreeTensor|搬入后.*EnQue/,/入队后立即释放|输出队列.*DeQue|入队前.*释放/);
  }
  if((m=q.match(/(\w+)\.InitBuffer\((\w+),(\d+),(\d+)\)/))&&/等元素|元素数不变/.test(q)&&/保留双缓冲|缓冲.*不变/.test(q)){
    const ratio=/float.*改.*half/.test(q)?0.5:/half.*改.*float/.test(q)?2:null;
    if(ratio&&(!/双缓冲/.test(q)||m[3]==='2'))return call(pipe,'InitBuffer 第三项为每片字节数，元素数固定时按类型字节宽度同比缩放。',m[1]+'.InitBuffer',[m[2],m[3],String(+m[4]*ratio)]);
  }
  if(/PipeBarrier<PIPE_V>/.test(q)&&/约束|同步|依赖/.test(q))return facts(pipe,'PIPE_V 屏障只约束当前核的向量流水。',/同一(?:向量|矢量)流水/,/跨.*MTE|不同.*核|Host|全局汇合/);
  if(/MTE2/.test(q)&&/V.*读完前.*覆盖/.test(q)&&/依赖/.test(q))return name(pipe,'复用同一槽位前，后续 MTE2 写入必须等前次 V 读完。',['V→MTE2','V->MTE2']);
  if((m=q.match(/(\w+)的?前(\w+)个.*?(?:写回|写入)(?:全局张量)?(\w+)(?:的|从)?下标(\w+)/))&&/张量|Tensor/.test(q)&&/搬运|DataCopy/.test(q))
    return call(vec,'DataCopy 依次接收目标张量的起始位置、源张量和元素个数。','DataCopy',[m[3]+'['+m[4]+']',m[1],m[2]]);
  if(/非对齐搬运|带填充搬运|搬入并补齐/.test(q)&&/接口/.test(q))return name(vec,'支持该功能时，可用 DataCopyPad 按有效字节搬运并对本地数据进行填充。','DataCopyPad');
  if(/张量/.test(q)&&/全部置为|填充.*常数|填充.*常量/.test(q)&&/矢量|向量|Ascend/.test(q))return name(vec,'Duplicate 把同一个标量复制到各有效位置。','Duplicate');
  if(/精度转换|转换为FP(?:16|32)/.test(q)&&/UB|矢量|Ascend/.test(q))return name(vec,'Cast 支持显式类型转换及指定舍入方式。','Cast');
  if(/张量|局部向量|局部输入|AscendC/.test(q)){
    const len=q.match(/(?:有效元素数|长度为?|处理)(\w+)/)?.[1];
    const sym=q.replace(/\[\w\]/g,'');
    let expr=sym.match(/(\w+)=(\w+)([-+*×/])(\w+)/);
    if(!expr&&/表示/.test(q)){
      const vars=new Map([...q.matchAll(/(\w+)表示([\u4e00-\u9fff]+)/g)].map(v=>[v[2],v[1]]));
      expr=sym.match(/(\w+)=([\u4e00-\u9fff]+)([-+*×/])([\u4e00-\u9fff]+)/);
      if(expr){expr[2]=vars.get(expr[2]);expr[4]=vars.get(expr[4]);}
    }
    if(expr&&expr[2]&&expr[4]&&len){
      const op={'+':'Add','-':'Sub','*':'Mul','×':'Mul','/':'Div'}[expr[3]];
      return call(vec,op+' 依次传输出、左操作数、右操作数和有效元素数。',op,[expr[1],expr[2],expr[4],len],/Mul|Add/.test(op));
    }
    if((m=q.match(/张量(\w+)(?:和|、|与)(\w+).*?(?:对应位置|每一项|逐元素).*乘积.*?写(?:入|到)(\w+)/))&&len)
      return call(vec,'Mul 对两个向量逐项相乘，目标张量在第一位，最后是处理长度。','Mul',[m[3],m[1],m[2],len],true);
    if(/每一项|逐元素|对应位置/.test(q)&&/乘积|相乘/.test(q)&&/向量/.test(q)&&!/标量/.test(q))return name(vec,'向量乘向量逐项得到向量用 Mul，Muls 的一个操作数为标量。','Mul');
    if((m=q.match(/输入(\w+).*?前(\w+)项.*?减去([\d.]+f?).*?写入(\w+)/))&&/标量加法/.test(q))return call(vec,'逐项减去常量等价于 Adds 加上它的相反数。','Adds',[m[4],m[1],'-'+m[3],m[2]]);
    const den=q.match(/(\w+)(?:已存|=)1\+exp\(-\w+\)/),one=q.match(/(\w+)已[^,。]*填为1/),dst=q.match(/输出(\w+)/);
    if(den&&one&&dst&&/sigmoid/i.test(q)&&new Set(options.map(s=>s.match(/,(\w+)\)$/)?.[1])).size===1)
      return call(vec,'sigmoid 是 1 除以 1+exp(-x)，Div 的前两项依次是输出和分子。','Div',[dst[1],one[1],den[1],null]);
  }
  if(/NPU|昇腾/.test(q)&&/设备状态|查看.*状态/.test(q))return name(host,'npu-smi info 可查询昇腾设备状态。','npu-smiinfo');
  if(/msopgen/.test(q)&&/设备端|核函数/.test(q)&&/目录/.test(q))return name(host,'msopgen 工程的设备端实现位于 op_kernel 目录。',['op_kernel/','op_kernel']);
  if((m=q.match(/(?:变量)?(\w+)的?类型为(?:gert::)?TilingContext\*/))&&/启动块数|配置.*块数/.test(q)){
    const arg=q.match(/(?:块数|把)(\w+)/);
    if(arg)return call(host,'TilingContext 用 SetBlockDim 配置逻辑启动块数。',m[1]+'->SetBlockDim',[arg[1]]);
  }
  if(/TilingData/.test(q)&&/关联|注册/.test(q)&&/宏/.test(q))return name(host,'REGISTER_TILING_DATA_CLASS 将算子与 Tiling 数据类关联。','REGISTER_TILING_DATA_CLASS');
  if(/OpDef/.test(q)&&/注册/.test(q)&&/宏/.test(q))return name(host,'OP_ADD 注册已经定义的算子类型。','OP_ADD');
  if(/Matmul/i.test(q)&&/Iterate/.test(q)&&/取得|取结果/.test(q))return name(vec,'迭代产生的矩阵 C 通过 GetTensorC 取出。','GetTensorC');
  if(/torch_npu/.test(q)&&/到.*NPU/.test(q)&&(m=q.match(/CPU张量(\w+)/)))return name(host,'张量的 npu() 方法将数据转到 NPU。',m[1]+'.npu()');
  if(/aclnn/.test(q)&&/两段|第二阶段|第二段/.test(q)){
    if(/workspaceSize为?=?0/.test(q)&&/地址|指针/.test(q))return name(host,'无需分配工作区时，工作区地址传空指针。',['nullptr','NULL']);
    if(/最后.*(?:参数|实参)/.test(q)&&/提交|第二段|第二阶段/.test(q))return name(host,'第二段依次传工作区、大小、执行器和执行流。','stream');
    if((m=q.match(/(aclnn\w+)/))&&/获取|查询/.test(q)&&/工作空间大小|workspaceSize/.test(q))return name(host,'第一阶段由算子对应的 GetWorkspaceSize 接口返回所需字节数与执行器。',m[1]+'GetWorkspaceSize');
    return facts(host,'第一段查询工作区并生成执行器，第二段提交任务，工作区须持续有效到使用结束。',/第一段.*取得.*workspace.*字节|第二段.*接收.*执行器|等.*使用结束.*复用/,/第一段.*成功.*(?:输出|结果).*可读/);
  }
  if(/CANN|AscendCL/.test(q)&&/异步/.test(q)&&/提交/.test(q))return facts(host,'异步提交不代表完成，取回结果和释放缓冲必须满足设备使用的先后关系。',/等.*流完成后.*拷回|设备完成.*之后释放/,/提交.*返回.*已有结果|先回收.*再等/);
  return null;
};
