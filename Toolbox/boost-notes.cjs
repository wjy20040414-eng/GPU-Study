'use strict';
// Source links document the local text. No calls to these URLs at runtime.
// Keep the classification independent of the option order and exam archive.
const cuda='https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html';
const triton='https://triton-lang.org/main/';
const item=(id,title,body,url=cuda)=>({id:'concept-'+id,topic:'概念核对',title,body,url});
const trModel=item('tr-model','编程抽象','Triton 描述一块数据上的运算，抽象为分块程序、标量线程。传统 CUDA 模型是标量程序、分块线程。硬件有 warp 并不决定语言抽象。',triton+'programming-guide/chapter-1/introduction.html');
const trConfig=item('tr-config','Triton NVIDIA 配置','Triton 3.3.1 的 NVIDIA 后端在没有覆盖时默认 num_warps 为 4。显式指定或 autotune 选定的配置优先。每个普通单 CTA 的程序实例由 num_warps × 32 个硬件线程协作执行。平均有效工作量要用有效输出数除以实际线程数。','https://github.com/triton-lang/triton/blob/v3.3.1/third_party/nvidia/backend/compiler.py#L110-L111');
const tune=item('tune','目标、约束与调优建议','保持计算正确时，用实测耗时评估优化。占用率是衡量驻留能力的指标，增加它未必提速。块大小为 warp 宽度整数倍、从 128 至 256 个线程尝试是调优起点，受延迟限制时可尝试多个小块并驻。经验建议和硬件上限分开判断。');
const host=item('mapped','主机内存类型与访问','pinned 和 page-locked 都指页锁定主机内存，常用于提高拷贝带宽。若设备支持映射，可对映射的页锁定内存使用零拷贝，GPU 直接访问主机位置。仅说地址统一不足以断定直接访问，反复读取还需考虑搬入显存后的复用。');
const branch=item('diverge','分支判定范围','在同一个 warp 上检查本次判断前活跃的 lane。若它们执行不同路径才有束内分歧。只发现 if 或不同 warp 选择不同路径不足以作此判断。已退出和被屏蔽的 lane 不参与比较。');
const memory=item('stride','跨步与合并','判断合并访问需固定本次指令和循环步，比较同一 warp 内相邻活跃线程的地址。单个线程跨迭代时的地址跨度不足以判定合并。共享内存可支持块内复用、减少冗余全局访问并提高有效吞吐，不能改变设备的物理峰值。');
const fp=item('accuracy','精度与舍入','能否提高精度取决于运算、舍入方式和算法。FMA 的乘积与加数合并后只舍入一次。有精度保证的数学库实现有助于控制误差。应核对架构支持和实现方式，仅提升计算能力版本不保证误差变小。','https://docs.nvidia.com/cuda/floating-point/index.html');
const formats=item('float','浮点格式的版本条件','常规 CUDA 教学中应考虑 IEEE 半精度、单精度、双精度。不得用课件举例排除半精度。版本例外：CUDA 13.5 对四倍精度提供有条件支持，需要计算能力 10.0 或更高且主机编译器支持。按题目给定版本作答，未指定时说明条件。','https://docs.nvidia.com/cuda/archive/13.5.0/cuda-programming-guide/05-appendices/mathematical-functions.html');
const catalog=[trModel,trConfig,tune,host,branch,memory,fp,formats];
const display=[
 [/\bmtt\s*s70\b/i,item('s70','摩尔线程 MTT S70','MTT S70 是支持 3D 图形渲染的游戏显卡。','https://mthreads.com/product/S70')],
 [/\bmtt\s*s80\b/i,item('s80','摩尔线程 MTT S80','MTT S80 同时面向三维游戏图形渲染和通用计算。','https://mthreads.com/product/S80')],
 [/\brtx\s*4090\b/i,item('rtx4090','NVIDIA GeForce RTX 4090','GeForce RTX 4090 是面向图形渲染与游戏的显卡。','https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4090/')],
 [/\brx\s*7000\b/i,item('rx7000','AMD Radeon RX 7000','Radeon RX 7000 系列支持游戏图形渲染。','https://www.amd.com/en/products/graphics/desktops/radeon/7000-series.html')]
];
catalog.push(...display.map(v=>v[1]));
function option(prompt,value){
 if(!/图形渲染|图形处理能力|3d渲染|rendering/i.test(prompt))return null;
 return display.find(([re])=>re.test(' '+value.replace(/([\u3400-\u9fff])/g,' ')+' '))?.[1]||null;
}
let passage;
function modelPage(){
 if(passage===undefined){
   const {D}=require('./retrieval.cjs');
   const idx=D.findIndex(x=>x[1].some(v=>/triton/i.test(v[0])&&/blocked program/i.test(v[0])&&/scalar threads/i.test(v[0])));
   passage=idx<0?'':'讲义'+(1+(idx>>1))+(idx%2?'下':'上')+'。';
 }
 return {...trModel,body:passage+trModel.body};
}
function find(p){
 const stem=p.prompt.replace(/\x60{3}[\s\S]*?\x60{3}/g,' ').toLowerCase();
 const focus=stem.trim().split(/\n/).at(-1).slice(-190).replace(/\s/g,'');
 if(/编程(?:抽象|模式|模型)|programmingmodel|标量程序|分块程序/.test(focus)&&/triton|\btl\./i.test(p.stem))return modelPage();
 if(/num_warps|每个?(?:硬件)?线程.*(?:元素|工作量)|每个?(?:程序)?实例.*线程数/.test(focus)&&/triton|num_warps|\btl\./i.test(p.stem))return trConfig;
 if(/图形渲染|图形处理能力|3d渲染|rendering/i.test(focus)){
   const found=[...new Set(Object.values(p.opts).map(v=>option(focus,v)).filter(Boolean))];
   if(found.length)return {id:'concept-devices',topic:'厂商资料',title:'图形能力',body:found.sort((a,b)=>a.id.localeCompare(b.id)).map(t=>t.body).join('')+'未列出的型号需另行核对。'};
 }
 if(/ieee-?754|浮点数?(?:类型|格式|表示)/.test(focus)&&/格式|类型|表示|支持/.test(focus))return formats;
 if(/(?:提高|提升|改善).*精度|精度.*(?:改善|提升|提高)/.test(focus))return fp;
 if(/(?:直接访问|原位访问|直接读写|映射).{0,15}主机|主机.{0,16}(?:映射|直接读取|直接访问|直接读写)|页锁定|page-?locked|pinned|零拷贝|主机.{0,20}最高带宽/.test(focus))return host;
 if(/(?:跨步|合并|共享内存).*(?:有效吞吐|峰值带宽|原始访问|物理带宽)/.test(focus))return memory;
 if(/(?:优化|调优).*(?:目标|线程块大小|候选|指标|排名|实验|比较|建议)|最佳性能.*因素|occupancy.*(?:合适|更快|用时|耗时)|占用率.*(?:提速|更快)/.test(focus))return tune;
 if(/(?:分支|路径|活跃).*(?:分歧|发散|判断|路径|结果)/.test(focus)&&!/多少|几束|掩码|比例/.test(focus))return branch;
 return null;
}
module.exports={catalog,find,option};
