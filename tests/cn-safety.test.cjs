'use strict';
// Original variants. Check arithmetic, wording, option order, ambiguity and no-match behavior through the public router.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {solve}=require('../Toolbox/router.cjs');
function query(s,a=[]){return s+a.map((v,i)=>'\n'+'ABCDEF'[i]+'. '+v).join('')}
function check(name,s,options,want){
 test(name,()=>{
   const x=solve(query(s,options));
   if(want===null)return assert.equal(x,null);
   assert.ok(x,'no solution');
   if(want instanceof RegExp)assert.match(x.reply,want);
   else {assert.equal(x.choice,want);assert.equal(x.reply.split('\n')[0],want)}
 });
}

const unit='全局内存每行对齐，FP32 分块矩阵乘法，分块大小为 16×16，DRAM 突发传输大小为 64 字节。';
check('不将未对齐数据套进对齐模型',unit.replace('每行对齐','各行未对齐')+'加载一个分块需多少次突发？',[16,32],null);
check('同值选项不靠顺序裁决',unit+'加载一个分块需多少次突发？',[16,'8*2'],null);
check('卷积核非居中不要应用对称补零','一维卷积使用非居中的长度 m 为奇数的卷积核，步长为 1，边界补零，总共多少个 halo 单元？',['m-1','m'],null);
check('不同内存单位不混比','峰值带宽为 250 GB/s，理想流量且充分利用突发，最大吞吐量是多少？',['250 GiB/s','125 GiB/s'],null);
check('明示的题意否定不能变成肯定','warp 大小为 16，每个线程块有 256 个线程。输入数组的大小无法确定，以下错误的推论是哪一项？',['128','256'],null);
check('约束不完整不推定每个线程的元素数','某 GPU 有 512 KiB 局部存储，int 占 4 字节，Bx=16，By=16。单块局部缓冲区分配多少字节？',[512,1024],null);
check('地址非等距需逐项排除','warp 中 i、row 固定，col 每次增加 1，哪些表达式令全局地址连续且不同？',['a[col*2]','b[col+row*n]','c[col*col]','d[(row-1)*n+col]'],'BD');
check('列下标步长大于一时不能按一推导','warp 中 i、row 固定，col 每次增加 2，哪些表达式令全局地址连续且不同？',['a[col]','b[col+row*n]'],null);
check('分块加载次数整除选项','将两个 N×N 的矩阵相乘，T×T 分块，已知 T 整除 N，每个输入元素加载多少次？',['N/T','N*T','N+T'],'A');
check('同分母异分子不能误取近似','分块矩阵乘法采用 16×16 的分块，输入矩阵内存带宽用量降至原来的多少？',['1 / 16','2 / 16','0.0625'],null);
check('线程布局不能假定 2D 图像是正方形','一幅图像高 200 像素，使用 16×16 线程块的最小覆盖网格，多少个 warp 发散？',[12,13,14],null);
check('线程越界与边界发散问题不混淆','图像 x 方向有 16 个像素，y 方向有 7 个像素，用 16×8 线程块构成最小覆盖网格。最后一个线程块中有多少个有效线程？',[16,112,128],'B');
check('寄存器取整缺失时不臆测硬件分配粒度','SM 最多有 5 个线程块，最大线程数为 512，8 KiB 共享内存，每个线程使用 4 字节共享内存，每个线程块需要 12 个 4 字节元素，线程块大小为 128，硬件分配粒度为 256 字节。最高占用率是多少？',['100%','50%'],null);
check('一维输入输出有效读取次数跳过填充项','一维卷积，卷积核居中，长度 m 为奇数，m <= n，步长为 1，补零，跳过填充项的乘法次数是多少？',['n*m-(m-1)*(m+1)/4','n*m-m'],'A');
check('反转位序下的 else 掩码','初始掩码 1111，分支结果为 [T,T,T,F]，按 lane 0 到 3 给出判断结果，写输出时 lane 0 在最右。else 块的活跃掩码是多少？',['1000','0001'],'A');
check('吞吐上限不能假定非理想情形','峰值带宽为 250 GB/s，非理想流量且未充分利用突发，最大吞吐量是多少？',[250,125],null);
