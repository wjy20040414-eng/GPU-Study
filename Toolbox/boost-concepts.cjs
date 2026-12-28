'use strict';
const {split}=require('./paper.cjs');
const norm=s=>s.toLowerCase().replace(/[\s\x60*]/g,'').replace(/[。.;]+$/,'');
const yes=reason=>[true,reason], no=reason=>[false,reason];

// CUDA Best Practices Guide, sections on occupancy and thread/block heuristics.
function launch(s,hard){
  if(hard && /^(?:每个?(?:线程)?块(?:的)?线程数|block大小)(?:不得|不能)超过(?:设备|硬件)(?:允许的)?每个?(?:线程)?块最大线程数$/.test(s))
    return yes('每块线程数受设备以及该核函数可支持的上限约束。');
  const size=s.match(/^每个?(?:线程)?块(?:的)?(?:线程数)?(?:应|建议|可以)?(.*)$/)?.[1];
  if(size && /^(?:是|为|取)(?:warp|线程束)(?:大小|宽度)?的?(?:整数)?倍$/.test(size))
    return hard?no('允许不满的最后一个 warp。'):yes('按 warp 宽度对齐可减少末尾空闲的通道。');
  if(size && /^(?:取|在|为)?128(?:至|到|[-~–])256(?:个线程)?(?:之间)?$/.test(size))
    return hard?no('候选范围并非合法块大小的边界。'):yes('128–256 个线程是常见的测试起点，需实测比较。');
  if(size && /^至少(?:包含|有)?64个?线程$/.test(size))
    return hard?no('小于 64 个线程的块也可合法启动。'):yes('允许多个块同时驻留时，64 个线程可作调优起点的下界。');
  if(hard)return null;
  if(/^(?:在)?(?:一个|同一(?:个)?|每个)?(?:simt核|sm|流多处理器)上?(?:同时|并发)?(?:运行|驻留)多个(?:较)?小的?(?:线程)?块(?:,?而非一个大(?:线程)?块)?$/.test(s))
    return yes('资源足够时，多块驻留可在某个块等待同步时提供其他可执行的 warp。');
  if(/^(?:避免|减少|尽量减少)(?:不必要的)?主机(?:与|和)设备(?:之间)?的?(?:数据)?(?:通信|传输|拷贝)$/.test(s))
    return yes('减少不必要的主机与设备间传输有利于端到端性能。');
  if(/^只按(?:理论)?占用率(?:排名|给版本排名)(?:,无须计时)?$/.test(s))
    return no('占用率未反映执行时间，需要计时比较。');
}
function goal(s){
  if(/^(?:减少|降低|缩短|最小化)(?:核函数的?)?(?:运行|执行)时间$/.test(s))
    return yes('在固定任务和正确结果前提下，用完成任务所需时间衡量优化收益。');
  if(/^(?:提高|增加|最大化)(?:(?:simt核|sm|gpu)的?)?(?:理论)?占用率(?:\(occupancy\))?$/.test(s))
    return no('更多驻留 warp 可能有助于隐藏延迟，无法保证执行时间更短。');
  if(/^(?:提高|增加|最大化)(?:核函数的?)?(?:内存)?带宽$/.test(s))
    return no('带宽利用改善只有在缓解瓶颈时才有助于缩短执行时间。');
  if(/^(?:增加|最大化)(?:gpu中)?(?:运行的)?线程数(?:量)?$/.test(s))
    return no('线程数量衡量并行规模，不能直接代表性能。');
}
function direct(s){
  if(/^(?:零(?:拷贝|复制)(?:内存)?|映射的?(?:锁页|页面锁定|固定)主机内存|zero-?copy(?:memory)?|mapped(?:pinned|page-?locked)?(?:host)?memory)$/.test(s))
    return yes('支持映射时，零拷贝把锁页主机内存映射到设备地址空间，供线程直接读写。');
  if(/^(?:统一内存|托管内存|unifiedmemory|managedmemory)$/.test(s))
    return no('统一内存管理跨设备访问，可能迁移页面，不保证数据保留在主机。');
  if(/^(?:全局内存|globalmemory)$/.test(s))return no('全局内存一词未指定主机内存映射。');
  if(/^(?:共享内存|sharedmemory)$/.test(s))return no('共享内存用于块内协作，不能表示主机缓冲区。');
}
function bandwidth(s){
  const m=s.replace(/(?:数据)?传输$/,'');
  if(/^(?:(?:页面锁定|页锁定|锁页|固定)(?:主机)?内存(?:\((?:pinned|page-?locked)memory\))?|(?:pinned|page-?locked)(?:host)?memory)$/.test(m))
    return yes('锁页内存即 pinned / page-locked memory，可避免可分页缓冲区的额外暂存。');
  if(/^(?:可分页(?:主机)?内存|pageable(?:host)?memory)$/.test(m))
    return no('可分页内存传输可能需要经由锁页暂存区。');
  if(/^(?:主机|设备)内存$/.test(m))return no('仅指出存储位置，未指定高带宽传输所需的主机锁页属性。');
}
// PTX ISA permits handwritten kernels. CUDA Binary Utilities disassemble SASS.
function language(s,machine,plain){
  if(s==='sass')return machine?yes('SASS 是目标架构的原生指令。'):no('SASS 是原生机器码，标准工具链未提供作为源语言的公开汇编入口。');
  if(s==='ptx')return machine?no('PTX 是虚拟指令集，需要再生成机器码。'):yes('PTX 虽是中间表示，也可手写并交给汇编器生成设备代码。');
  if(/^(?:cuda(?:c(?:\+\+)?)?|triton)$/.test(s))
    return machine?no('这是上层编程方式，还需编译为机器指令。'):yes('可用对应编译器将编写的核函数转换为 GPU 设备代码。');
  if(/^(?:普通|标准|无扩展)?(?:c\/c\+\+|c\+\+|c)$/.test(s) && (plain||/^(普通|标准|无扩展)/.test(s)))
    return no('这里限定为无扩展的普通语言本身，不含设备核函数入口。');
}
function solve(q){
  if(typeof q!=='string'||q.length>10000)return null;
  const p=split(q), t=norm(p.prompt), ctx=norm(p.stem);
  if(p.broken||p.negative||p.keys.length<2)return null;
  const scope=ctx.replace(/不带扩展|不定项|无需[^,。?]{0,20}必须/g,'');
  if(/不|并非|错误|有误|无法|未能|例外|除|反选|只选|仅选|最差|最低|能耗|功耗|节能|hmm|ats支持|已经使用/.test(scope))return null;
  const soft=/经验建议|调优建议|调优的?起点|经验法则/.test(t);
  const hard=/硬性(?:要求|限制|约束)|硬件(?:限制|上限)|合法性/.test(t);
  if(soft&&/必须|强制|务必/.test(scope))return null;
  const machine=/(?:原生|实际执行的)(?:机器)?(?:指令|代码|机器码)/.test(t);
  const tools=/(?:官方|正式文档|标准).{0,10}工具链/.test(t)&&/编写|编程/.test(t);
  if(tools&&/产物|生成|编译后|中间表示|输出|反汇编|机器码/.test(t))return null;
  const routes=[
    [soft!==hard&&/核函数|线程块|cuda/.test(t),hard?'线程块限制':'性能调优建议',s=>launch(s,hard)],
    [/核函数|simt核|cuda/.test(t)&&/优化/.test(t)&&/(?:最重要|首要|最终|主要)的?目标/.test(t),'优化目标',goal],
    [/(?:gpu|设备)(?:线程|端)?.{0,12}直接(?:访问|读写)主机内存/.test(t)&&/最佳|首选|最合适|最适合/.test(t),'主机内存映射',direct],
    [/主机(?:与|和|到|至|[-—])设备/.test(t)&&/传输|拷贝/.test(t)&&/最高带宽|最大带宽/.test(t),'锁页传输',bandwidth],
    [machine!==tools&&/gpu|nvidia|cuda/.test(t),'设备工具链',s=>language(s,machine,/普通c|不带扩展|无扩展/.test(t))]
  ].filter(([hit])=>hit);
  if(routes.length!==1)return null;
  const [,kind,judge]=routes[0], lines=[];
  let choice='';
  for(const k of p.keys){
    const result=judge(norm(p.opts[k]));
    if(!result)return null;
    const [ok,reason]=result;
    if(ok)choice+=k;
    lines.push('• '+k+' '+(ok?'选':'不选')+'，'+reason);
  }
  if(!choice||(choice.length>1&&p.mode!=='multi'))return null;
  const why=lines.join('\n');
  return {kind,value:'',unit:'',choice,why,reply:choice+'\n'+why};
}
module.exports={solve};
