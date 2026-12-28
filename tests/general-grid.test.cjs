'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {solve}=require('../Toolbox/general-grid.cjs');
const mc=(s,arr)=>'【单选】'+s+arr.map((v,i)=>'\n'+'ABCDE'[i]+'. '+v).join('');
function check(s,arr,k){const q=mc(s,arr);a.equal(solve(q)?.choice,k,s)}
test('每块单独分配 warp，按三维线性坐标枚举，包括末束',()=>{
 for(const x of [5,12,16,19])for(const y of [3,4,9])for(const z of [1,2]){
 const threads=x*y*z,w=32;
 const set=new Set();for(let i=0;i<threads;i++)set.add(Math.floor(i/w));
 const n=6*set.size;
 check('CUDA 使用 grid=(3,1,2)，block=('+[x,y,z]+')，每个 warp 有 32 个线程。整个网格共创建多少个 warp？',[n+1,n,n+2],'B');
 const t=threads-1;
 check('CUDA 块大小为 ('+[x,y,z]+')，warp 宽度为 32，warp 与 lane 从 0 编号，第 '+Math.floor(t/w)+' 个 warp 中 lane '+t%w+' 对应的 (threadIdx.x,threadIdx.y,threadIdx.z) 是？',['(0,0,0)','('+(x-1)+','+(y-1)+','+(z-1)+')'],'B');
 }
});
test('二维边界、行距与全局束编号不能混用',()=>{
 check('宽 39、高 13，使用 (8,6,1) 的块，每线程对应一个位置。网格取最小覆盖。有多少个已启动线程在输出范围之外？',[507,213,225],'B');
 check('块大小为 (4,2,1)，blockIdx=(2,4,0)，threadIdx=(1,0,0)。行主序数组，行距为 100 字节，元素为 2 字节。距数组首地址的字节偏移是多少？',[419,818,180],'B');
 check('二维网格有 4 列、6 行线程块，每块 45 个线程。按 x 最快展平，warp 宽度 32，块 (2,3) 内线性编号 34 的线程，全网格 warp 编号是多少（从 0 开始）？',[21,28,29],'C');
 check('一维内核启动 2 个线程块，每块 48 个线程。循环从 i=g 开始，每次加全网格线程数，直到 i≥200。全局编号 4 的线程最后一次访问哪个元素？',[196,192,200],'A');
});
test('只检查有效线程，末束不得拿补齐的线程计算发散',()=>{
 check('一维块有 75 个线程，以连续的 32 个线程划分 warp。按整数条件 (t/12)%2==0 做一次真实分支。只按有效线程统计，哪些 warp 发生发散？',['编号 0、1、2','编号 0 和 1','仅编号 2'],'A');
 check('一个 CUDA 线程块为 (8,6,1)，以 x 最快的顺序划分为宽度 16 的 warp。若真实分支条件为 x<5 且 y 为偶数，则有多少个 warp 发生发散，每个发散 warp 有多少个线程进入真分支？',['2 个，每个 5 线程','3 个，每个 5 线程'],'B');
 check('一维块有 64 个线程，warp 宽度 16。重新排列任务，两边各 32 个任务。以下哪种分配可使所有 warp 内的分支方向一致？',['t%8<4','(t+1)/16 的结果为奇数','t/16 的结果为偶数'],'C');
 a.equal(solve('【多选】一维块有 64 个线程，连续 16 个构成一个 warp。真实分支条件为 t<12 或 t≥55，哪些判断正确？\nA. 只有第 0 个 warp 出现发散\nB. 第 1 个 warp 全部走假路径\nC. 第 3 个 warp 有 9 个线程走真路径')?.choice,'BC');
});
test('资源驻留由各上限的最小值决定，比较取值保持方向',()=>{
 check('SM 最多常驻 32 个 warp、1024 个线程、4 个线程块。每个 warp 有 32 个线程，其余资源充足，网格足够大。每块线程数从 128 改为 256，理论占用率如何变化？',['从 1 降到 1/2','两种配置均为 1','从 1/2 提高到 1'],'C');
 check('SM 上限为 1024 个线程、32 个 warp、8 个块、32768 个 32 位寄存器及 64 KiB 共享内存。每块 128 个线程，每线程用 64 个寄存器，每块用 8 KiB 共享内存。warp 宽度 32，忽略分配粒度，网格足够大。理论占用率是多少？',['25%','50%','100%'],'B');
});
test('异常线程、步长、冲突条件及否定问题交回模型',()=>{
 for(const s of ['块大小为 (2,4,1)，warp 宽度 32，从 0 编号的第 0 个 warp 中 lane 15 的 (threadIdx.x,threadIdx.y) 是多少？',
 'CUDA grid=(2,2,1)，block=(4,8,1)，warp 宽度 32，warp 宽度 16。整个网格共创建多少个 warp？',
 'CUDA grid=(2,2,1)，block=(4,8,1)，warp 宽度 32。整个网格活跃 warp 是多少？',
 '一维块有 65 个线程，warp 宽度 32，按整数条件 (t/0)%2==0 做真实分支。哪些 warp 发生发散？'])
 a.ok(!solve(mc(s,[4,8,16,32])));
});
test('组合坐标是一个选项，非独立的多个问题',()=>{
 const {plan}=require('../Toolbox/router.cjs');
 const q=mc('一维内核每块 7 个线程，每线程连续处理 4 个元素，从 0 开始，按编号连续分配，每块覆盖 28 个元素。元素 89 对应的块号、线程号与该线程内部偏移依次是多少？',['(3,1,1)','(2,2,1)','(3,1,0)']);
 a.equal(plan(q).answer?.choice,'A');
 a.ok(!plan(q.replace('28 个','27 个')).answer);
});
