'use strict';
const a=require('node:assert/strict'),{test}=require('node:test');
const {solve,plan}=require('../Toolbox/router.cjs');
const mc=(q,opts)=>q+opts.map((v,j)=>'\n'+'ABCDEF'[j]+'. '+v).join('');
const asks={"整网格":["整个网格总共会生成多少个 warp？","暂不考虑分支发散。总共会生成多少个 warp？","若要统计发生发散的 warp 比例，分母即总共生成的 warp 数是多少？","尽管边界上存在发散，请问所有线程块一共会启动多少个线程束？","对该次 kernel launch 计数，跨全部 block 的 warp 数是多少？"],"单块":["每个线程块总共会生成多少个 warp？","单个 block 内分配了多少个 warp？","一个线程块中一共有多少个线程束？","只看一个 CUDA block，启动的 warp 数是多少？","总的线程块数已知，每块又启动几个线程束？"],"发散":["有多少个 warp 会因边界判断发生分支发散？","发生分支发散的线程束数为多少？","边界判断导致束内两条路径均有线程执行的 warp 数是多少？","同时包含有效线程和无效线程的 warp 有几束？","所有块中，warp 内针对边界有的线程通过、有的线程不通过，这样的 warp 有几个？"],"末块":["最后一个线程块中有多少个有效线程？","右下角 block 里有几个线程对应有效像素？","最末的 block 中，有几个线程没有越界？","网格右下角那个块有多少个线程实际参与了图像计算？","最后一块中有效线程数为多少？"]};
test('四种几何与二十个问法按每个 lane 独立枚举，循环交换选项',()=>{
 let seen=0;
 for(const [w,h,bx,by] of [[41,21,16,8],[71,29,16,16],[92,17,32,8],[53,42,8,16]]){
   let mixed=0,all=0,tail=0;
   for(let j=0;j<h;j+=by)for(let i=0;i<w;i+=bx){
      const valid=[];
      for(let b=0;b<by;b++)for(let u=0;u<bx;u++)valid.push(j+b<h&&i+u<w);
      tail=valid.filter(Boolean).length;
      while(valid.length){
        const lanes=valid.splice(0,32);all++;
        if(lanes.includes(false)&&lanes.includes(true))mixed++;
      }
   }
   const ref={'整网格':all,'单块':Math.ceil(bx*by/32),'发散':mixed,'末块':tail};
   const values=[...new Set(Object.values(ref))];
   while(values.length<4)values.push(Math.max(...values)+7);
   const prefix='图像 x 方向有 '+w+' 个像素，y 方向有 '+h+' 个像素，使用 '+bx+'×'+by+' 线程块组成最小覆盖网格。';
   for(const [group,questions]of Object.entries(asks))for(const q of questions){
     const opts=values.slice(seen%4).concat(values.slice(0,seen%4));seen++;
     const z=solve(mc(prefix+q,opts));
     a.equal(opts['ABCD'.indexOf(z?.choice)],ref[group],q);
   }
 }
 a.equal(seen,80);
});
const dram='DRAM 一次突发传输大小为 256 字节，峰值带宽为 345 GB/s，warp 大小为 16，每线程读取一个 4 字节元素。';
const shape='图像宽 41 高 21，按 16×8 线程块最小覆盖。';
const cap='每个 SM 最多有 8 个线程块，最大线程数为 2048，每个 SM 有 24 KiB 共享内存，共有 65536 个寄存器。每个线程使用 16 个寄存器和 20 字节共享内存，线程块大小为 256。忽略分配粒度。';
for(const [name,q,opts,id,n] of [
 ['带单位步长换算','共享内存有 32 个 bank，每个 bank 宽 4 字节，warp 大小为 32，按步长 16 字节读 float。几路 bank 冲突？',[1,2,4,16],'bank',4],
 ['物理传输',dram+'一次物理突发传输多少字节？',[64,128,256],'burst',256],
 ['每束请求',dram+'每个 warp 请求多少有效字节？',[64,128,256],'payload',64],
 ['理想吞吐',dram+'访存流量理想，每次突发传输都充分利用，最大吞吐量是多少 GB/s？',[123,345,690],'bandwidth',345],
 ['显式驻留块数',cap+'每个 SM 最多驻留多少个线程块？',[4,6,8],'sm_blocks',4],
 ['显式占用率',cap+'每个 SM 的理论占用率是多少？',['50%','75%','100%'],'occupancy','50%'],
 ['数组大小','输入整数数组有 23 行 11 列，int 占 4 字节，线程块 8×4。输入整数数组的大小是多少字节？',[128,1012,253],'array_bytes',1012],
 ['扭转背景',shape+'忽略发散，所有 block 的 warp 总数是多少？',[4,13,36],'grid_warps',36],
 ['否定谓词',shape+'有几个 warp 没有发生分支发散？',[4,13,23,36],'uniform',23],
 ['单位独立',shape+'整个网格共有几束？',['4 束','13 束','36 束'],'grid_warps','36 束'],
]){
 test(name,()=>{const p=plan(mc(q,opts));a.equal(p.intent,id);a.equal(p.answer?.choice,'ABCD'[opts.indexOf(n)]);a.ok(p.answer.proof.length)});
}
for(const [name,q,opts] of [
 ['不完全突发利用率',dram+'只用到一半字节时最大有效吞吐量是多少 GB/s？',[123,345,690]],
 ['块尺寸冲突',shape+'线程块的尺寸为 8×8。全网格共生成多少个 warp？',[4,13,36]],
 ['额外块不能强行计算',shape+'实际又额外启动 2 个块。共生成多少个 warp？',[36,40]],
 ['单线程处理多像素',shape+'每线程计算 3 个像素。执行时要生成多少个 warp？',[12,36,13]]
])test(name,()=>a.equal(solve(mc(q,opts)),null));

test('提问范围的修饰词可以出现在合计前面或条件从句里',()=>{
 for(const [phrase,target,n] of [
   ['单个线程块合计有几束？','block_warps',4],
   ['一个 block 共分成多少个 warp？','block_warps',4],
   ['同一个 warp 内既有有效线程又有无效线程，这种 warp 总数是多少？','mixed',13],
   ['在同一束里真假均存在的 warp 有几个？','mixed',13],
   ['每个线程块为 16×8，全网格总共生成多少个 warp？','grid_warps',36],
   ['全网格由多块组成，单个 block 共启动几束？','block_warps',4],
   ['每块按 16×8 组织，整个网格一共生成多少个 warp？','grid_warps',36],
   ['忽略最后一个块中的无效线程问题，全网格有多少个 warp？','grid_warps',36],
 ]){
   const opts=[4,13,36,45],p=plan(mc(shape+phrase,opts));
   a.equal(p.intent,target,phrase);
   a.equal(opts['ABCD'.indexOf(p.answer?.choice)],n,phrase);
 }
});
