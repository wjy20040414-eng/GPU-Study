'use strict';
const test=require('node:test');
const a=require('node:assert/strict');
const {solve}=require('../Toolbox/boost-concepts.cjs');
const mc=(stem,opts)=>stem+opts.map((s,i)=>'\n'+'ABCDEF'[i]+'. '+s).join('');
const tools='【多选】以有正式文档的标准 GPU 工具链为准，哪些可以用来编写核函数？请区分普通 C/C++ 与 CUDA C++。';
const goal='优化 CUDA 核函数的首要目标是什么？';
const goals=['提高占用率','缩短执行时间','提高带宽','增加线程数'];
const advice='【多选】以下哪些经验建议可以作为核函数性能调优的起点？';
const launch=['每块线程数是 warp 大小的整数倍','每块至少 64 个线程','每块线程数在 128 至 256 之间'];
const host='在支持映射的 CUDA 平台上，GPU 线程需要直接访问主机内存，首选哪种机制？';
const mem=['统一内存','全局内存','零拷贝','共享内存'];
const link='主机和设备之间传输时，哪些内存类型能获得最高带宽？包括同义词。';
const slots=['Page-locked memory','可分页内存','固定内存（pinned memory）','设备内存'];
for(const [name,stem,opts,want]of [
 ['目标与指标',goal,goals,'B'],
 ['硬件背景与本问分离','【公共条件】SM 最大驻留线程数为 1024。\n【本题】SIMT 核性能优化最重要的目标是什么？',['减少核函数运行时间','最大化 SM 的占用率 (occupancy)','提高核函数的带宽'],'A'],
 ['块规模建议与绝对限制',advice,[...launch,'只按理论占用率给版本排名，无须计时'],'ABC'],
 ['调优时允许多个建议',advice,['减少主机和设备之间的数据传输','同一 SM 上并发运行多个较小的线程块','每个线程块的线程数应为线程束大小的整数倍'],'ABC'],
 ['硬件限制需要明确上限','【多选】哪些属于 CUDA 线程块配置的硬性限制？',[...launch,'每块线程数不得超过设备允许的每块最大线程数'],'D'],
 ['编程入口与产物',tools,['SASS','Triton','PTX','普通 C/C++','CUDA C++'],'BCE'],
 ['原生机器码与入口','【单选】以下哪种是 NVIDIA GPU 实际执行的机器指令？',['PTX','CUDA','SASS','Triton'],'C'],
 ['限定输入语言时排除非官方汇编',tools,['PTX','SASS','CUDA'],'AC'],
 ['映射与统一地址',host,mem,'C'],
 ['零拷贝英文别名',host,['Mapped pinned memory','Unified memory','Global memory'],'A'],
 ['同义词全部保留',link,slots,'AC'],
 ['传输角色与内存属性分离',link,['主机内存传输','页面锁定内存传输','设备内存传输','锁页内存传输'],'BD'],
]){
 test(name+'随选项轮换保持语义',()=>{
  for(let k=0;k<opts.length;k++){
   const rotated=opts.slice(k).concat(opts.slice(0,k));
   const result=solve(mc(stem,rotated));
   a.ok(result,stem);
   a.deepEqual([...result.choice].map(x=>rotated['ABCDEF'.indexOf(x)]).sort(),[...want].map(x=>opts['ABCDEF'.indexOf(x)]).sort());
   a.equal(result.reply.split('\n')[0],result.choice);
   for(const letter of 'ABCDEF'.slice(0,opts.length))a.ok(result.why.includes(letter));
  }
 });
}
for(const [name,stem,opts]of [
 ['否定提问','下列哪一项不是性能优化的目标？',goals],
 ['前后条件冲突','设备不支持映射。'+host,mem],
 ['含混语言名','【多选】哪些是官方 GPU 工具链支持的核函数编程方式？',['CUDA','C++','PTX']],
 ['未明确区分底层工具链','【多选】哪些可以用来编写核函数？',['PTX','CUDA','SASS']],
 ['单选有同义项','【单选】'+link,slots],
 ['排除同义项',link+'同义词只选一个。',slots],
 ['未识别候选',goal,[...goals,'优化能耗']],
 ['未说明硬件和建议性质','哪些属于线程块大小的要求？',launch],
 ['错误地把建议写成强制',advice,['每块线程数必须是 warp 大小的整数倍','每块线程数必须正好为 128']],
 ['否定条件遗漏',advice,['每块至少 64 个线程','每块线程数不应为 warp 大小的整数倍']],
 ['有其他合适的主机机制',host,[...mem,'HMM']],
 ['只提到 GPU 不含直接访问要求','CUDA 哪种内存适合主机？',mem],
 ['其他目标约束','为降低能耗，优化 CUDA 核函数的首要目标是什么？',goals],
 ['建议反向','以下哪些经验建议不推荐作为核函数调优的起点？',launch],
 ['例外反向','以下除了哪一项都是核函数性能调优建议？',launch],
 ['误导性硬件条件','主机内存无法映射。'+host,mem],
 ['工具链产物','【多选】GPU 核函数在标准工具链中编写和编译后可能生成哪些中间表示？',['PTX','CUDA','SASS']],
 ['非强制性的反例','哪些核函数性能调优建议必须在所有 GPU 上遵守？',launch],
 ['不明确的问法','【多选】有经验建议优化核函数的性能。某人已经使用其中哪些手段？',launch],
 ['反转方向','以下哪些不是正式文档支持的 GPU 工具链编程方式？',['CUDA','PTX','SASS']],
 ['含未知复合项',tools,['PTX','CUDA 或 SASS']],
 ['硬件上限数字不能猜测','哪些属于 CUDA 线程块的硬性限制？',['每块最多 1024 个线程','每个 SM 最多容纳 8 个线程块']],
])test(name+'时交由模型复核',()=>a.equal(solve(mc(stem,opts)),null));
