'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {solve,recompute}=require('../Toolbox/boost-math.cjs');
const letters='ABCDEF';
const mc=(q,v)=>q+v.map((x,i)=>'\n'+letters[i]+'. '+x).join('');
const base='一个 Triton 程序实例只完成一段 768 元素的向量运算。NVIDIA 设备每束 32 个线程，显式 num_warps=8。平均每个硬件线程处理多少个元素？';
const opts=[8,3,6,24];
const select=(s,key,arr=opts)=>a.equal(solve(mc(s,arr))?.choice,key,s);
test('Triton 整块元素按全部线程分摊，枚举 32 组并轮换选项',()=>{
 let count=0;
 for(const w of [1,2,4,8])for(const k of [1,2,3,4,5,7,9,11]){
  const n=w*32*k,loads=new Array(w*32).fill(0);
  for(let i=0;i<n;i++)loads[i%loads.length]++;
  const mean=loads.reduce((p,x)=>p+x,0)/loads.length;
  const q='Triton 向量加法，每个程序实例只产生一个输出块。BLOCK_SIZE = '+n+'，num_warps = '+w+'，每束 32 个线程，不自动调优。对于完整块，每个硬件线程平均计算多少个有效输出元素？';
  const arr=[mean,mean+1,mean+7,mean+20];
  for(let j=0;j<4;j++){
   select(q,letters[arr.indexOf(mean)],arr);arr.push(arr.shift());
  }
  count++;
 }
 a.equal(count,32);
});
test('模式识别区分线程数、每线程工作量和默认束数',()=>{
 select(base,'B');
 select(base.replace('显式 num_warps=8','num_warps 默认，但显式指定为 8'),'B');
 select('Triton NVIDIA 后端，每个程序实例在 num_warps=8 且 num_ctas = 1 时有多少线程？','C',[32,128,256]);
 select('Triton 3.3.1 NVIDIA 后端未设置 num_warps，也没有自动调优。普通单 CTA 每个程序实例应按多少个硬件线程估算？','B',[32,128,256]);
 select('Triton 在 NVIDIA 后端，num_warps 的默认值是多少？不进行自动调优，也不覆盖默认配置。','C',[1,2,4,8]);
 select('Triton 在 CUDA 后端将 num_warps 设为 2。单个程序实例一共有多少个线程？','A',[64,128,256]);
 select('Triton，NVIDIA 设备，单个程序实例处理完整一维输出块。BLOCK_SIZE=384，num_warps 取默认值。平均每个硬件线程处理多少个输出元素？','B');
});
test('向量代码声明和 mask 不覆盖明确的完整块条件',()=>{
 const q='Triton 向量加法，假设在 NVIDIA GPU 上运行。\n'+
  'def add(x, y, out, n, BLOCK_SIZE: tl.constexpr):\n offsets = tl.arange(0, BLOCK_SIZE)\n mask = offsets < n\n tl.store(out+offsets, x+y, mask=mask)\n'+
  '若 BLOCK_SIZE = 512 且 num_warps 取默认值，按一个完整块中每个硬件线程平均计算的有效输出元素数来计，每个线程会计算多少次 output = x + y？';
 select(q,'C',[1,2,4,8]);
 a.equal(solve(mc(q.replace('完整块','尾块'),[1,2,4,8])),null);
});
test('拒绝后端歧义、参数冲突、选项补参、单位错误与工作量歧义',()=>{
 for(const s of [
  base.replace('NVIDIA','AMD'),
  base.replace('8。','8**2。'),base.replace('8。','8*W。'),base.replace('8。','8e1。'),
  base.replace('8。','8。另指定 num_warps=W。'),
  base.replace('平均每个硬件线程处理多少个元素','每个硬件线程平均处理元素的地址是多少'),
  base.replace('平均每个硬件线程处理多少个元素','每个硬件线程平均处理元素需要多少周期'),base.replace('32 个','64 个'),base.replace('8。','8.5。'),
  base.replace('8。','8 或 16。'),base.replace('8。','8。num_warps=4。'),
  base.replace('8。','8。开启自动调优。'),base.replace('8。','8。num_ctas=2。'),
  base.replace('8。','8。处理尾块。'),base.replace('8。','8。每个程序产生两个输出块。'),
  base.replace('8。','8。采用二维矩阵乘法。'),base.replace('8。','8。每个线程只处理部分元素。'),
  base.replace('num_warps=8','num_warps 未知'),base.replace('768','N'),
  base.replace('768','770'),base.replace('平均每个硬件线程','每个活跃线程'),
  base.replace('平均每个硬件线程','平均每个 warp'),base.replace('元素？','字节？'),
  base.replace('平均','以下错误的是，平均'),'【多选】'+base,
  'Triton NVIDIA 后端用 autotune 选配置，num_warps 的最佳值是多少？',
  'Triton AMD 后端，num_warps 的默认值是多少？',
  'Triton v9.9.1 NVIDIA 后端，num_warps 的默认值是多少？',
  'Triton，NVIDIA 设备，num_warps=8。每个 SM 会驻留多少个线程？',
  'Triton，NVIDIA 设备，num_warps=8。一个实例能启动多少个线程块？'
 ])a.equal(solve(mc(s,[1,2,3,4,8,16])),null,s);
 for(const opts of [[3,'3.0'],['3 B','8 B'],['3 个线程','8 个线程'],['3%','8%'],['3','8x2']])
   a.equal(solve(mc(base,opts)),null);
});
test('显式算式必须和原文角色一致才复算，按选项内容重新定位',()=>{
 a.equal(recompute(mc(base,opts),'**待核对**　计算值与选项无匹配。\n\n数值=12\n768/(8×32)=12。')?.choice,'B');
 for(const tail of ['','=12。']){
   const raw='数值=12\n768/(8×32)'+tail;
   a.equal(recompute(mc(base,opts),raw)?.choice,'B');
   a.equal(recompute(mc(base,opts.slice().reverse()),raw)?.choice,'C');
   a.equal(recompute(mc(base,[3,3]),raw),null);
   a.equal(recompute(mc(base,opts),raw.replace('8×32','4×32')),null);
   a.equal(recompute(mc(base.replace('8。','4。'),opts),raw),null);
 }
 for(const raw of [
  '数值=3\n768/(8×32)=3','数值=12\n768/32=12','数值=12\n768/(4×64)=12',
  '数值=12\n768/(8×32)=8','数值=12\n768/(8×32)+2','数值=12\n768/(8×32)\n数值=8',
  '数值=12\n768/(8×32);require("fs")','数值=12 B\n768/(8×32)'
 ])a.equal(recompute(mc(base,opts),raw),null);
});
test('原题直接给定纯算式允许按原式复核，命中角色不明确则保持原判',()=>{
 const raw='数值=11\n128/(2*8)=11';
 a.equal(recompute(mc('计算 128 ÷ (2×8) 的结果是多少？',[4,8,11]),raw)?.choice,'B');
 a.equal(recompute(mc('128、2、8 分别是三层参数，求容量。',[4,8,11]),raw),null);
 a.equal(recompute(mc('计算 128 ÷ (4×4) 的结果是多少？',[4,8,11]),raw),null);
});
