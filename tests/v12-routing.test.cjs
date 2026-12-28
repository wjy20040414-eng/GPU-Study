'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{plan}=require('../Toolbox/router.cjs');
test('warp 的物理掩码应直接给出唯一匹配项和解释',()=>{
 const p=plan('【单选】以最低位对应 lane 0。某个 warp 的当前活跃掩码为 0x000000FF，分支条件为 (lane & 3) == 1。只看进入真分支的线程，掩码是多少？\nA. 0x000000AA\nB. 0x00000022\nC. 0x00000011\nD. 0x00000044');
 a.equal(p.answer?.choice,'B');a.match(p.answer.reply,/^B\n.+/);
});
test('总传输量与有效字节数是一组有序值，能够映射到一个选项',()=>{
 const q='【单选】假设全局内存按 32 字节对齐扇区读取，同一扇区只计一次，忽略缓存。float 数组 a 首地址对齐到 32 字节。一个完整 warp 中 lane i 读 a[4*i]，每个 float 占 4 字节。总读取字节数及其中被线程实际使用的字节数分别是多少？\nA. 128 和 128\nB. 256 和 128\nC. 512 和 128\nD. 1024 和 128';
 const p=plan(q);a.equal(p.answer?.choice,'C');a.match(p.answer.reply,/^C\n.*512/);
 a.ok(!plan(q.replace('256 和','512 和')).answer);
 a.ok(!plan(q.replace('分别是多少','分别是多少，同时求有效地址数')).answer);
});
test('warp 实际宽度覆盖旧的固定 32 假定，肯定和否定问题不能反用同一个结果',()=>{
 for(const x of ['warp大小为16','warp=16','warp宽度为16']){
  const q='【单选】CUDA blockDim=(16,8)，'+x+'，块内共有多少个warp？\nA. 4\nB. 8\nC. 16\nD. 2';
  a.equal(plan(q).answer?.choice,'B');
 }
 for(const n of ['未发散','没发生发散','没有发散','不发生发散']){
   const q='【单选】一维线程块含128个线程，warp大小为32，执行if(threadIdx.x<17) f(); else g();，有多少个warp'+n+'？\nA. 1\nB. 2\nC. 3\nD. 4';
   a.notEqual(plan(q).answer?.choice,'A');
 }
});
test('不会越界和没有越界的线程属于有效线程',()=>{
 for(const label of ['不会越界','没越界','没有越界','未越界','不越界']){
   const q='【单选】一张17列、10行的图像使用(8,4)的线程块，每个线程负责一个像素。网格分别向上取整。右下角块有多少个线程'+label+'？\nA. 2\nB. 30\nC. 32\nD. 6';
   a.equal(require('../Toolbox/v12-tiles.cjs').solve(q)?.choice,'A');
   a.notEqual(plan(q).answer?.choice,'B');
 }
});
test('不能按 32 线程套用非标准宽度的访存公式',()=>{
 for(const ask of ['warpSize=16','warp 宽 16','warp 大小 16','每个warp由16个线程组成']){
  const q='【单选】'+ask+'。一个完整 warp 中 lane i 读 float 数组 a[4*i+1]，首地址对齐到 128 字节。全局内存按 32 字节对齐扇区读取。涉及几个不同的扇区？\nA. 16\nB. 8\nC. 4\nD. 32';
  a.notEqual(require('../Toolbox/v12-tiles.cjs').solve(q)?.choice,'A');
  a.notEqual(plan(q).answer?.choice,'A');
 }
});
test('矩阵乘总乘加次数由求解器给出可核对的计算式',()=>{
 const q='【单选】计算 8×6 矩阵与 6×5 矩阵的乘积。各输出从0开始，每个内层迭代使用一次FMA。完整输出共需多少次FMA？\nA. 48\nB. 240\nC. 480\nD. 40';
 a.match(plan(q).answer?.reply||'',/^B\n.*240/);
});
test('数值引用选项不唯一或重复时放弃自动判定',()=>{
 const stem='【单选】一个 SM 有65536个32位寄存器、64 KiB可用共享内存，最多驻留2048个线程和16个块。每块256个线程，每线程用32个寄存器，每块用14 KiB共享内存。忽略资源分配粒度和其他限制，最多能同时驻留多少个块，首先受哪种资源限制？';
 const opts='\nA. 8 个块，寄存器\nB. 4 个块，共享内存\nC. 8 个块，线程数\nD. 16 个块，块数上限';
 a.match(plan(stem+opts).answer?.reply||'',/^B\n.*4/);
 a.ok(!plan(stem+opts.replace('16 个块，块数上限','4 个块，共享内存')).answer);
 a.ok(!plan(stem.replace('14 KiB','8 KiB')+opts).answer);
 a.ok(!plan(stem.replace('64 KiB','64 KB')+opts).answer);
});
