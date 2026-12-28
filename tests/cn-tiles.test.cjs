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
check('块由若干线程组成的说法','图像 x 方向有 64 个像素，y 方向有 15 个像素。最小网格，每个线程块由 16×8 个线程组成。总共生成多少个 warp？',[28,32],'B');
check('资源上限的前置说明不等于询问瓶颈','每个 SIMT 核有 8 KiB 共享内存，每个 SIMT 核最多有 6 个线程块，最大线程数为 1024。每个线程需要在共享内存中存放两个 4 字节元素，每个线程块需要存放 16 个 4 字节元素。请按资源限制给出上限。线程块大小为 256，最高占用率是多少？',['256 * 3 / 1024','256 * 4 / 1024'],'A');
const conv='使用居中的奇数长度 m 卷积核，输入长度 n，m <= n，步长为 1，两端补零，一维卷积。';
check('符号 halo 总数',conv+'共多少个 halo 单元？',['m','m+1','m-1'],'C');
check('跳过补零乘法的两角',conv+'不计 halo 的乘法次数是多少？若选项不匹配请给出结果。',['m*n','m*n-(m-1)'],/r.*r|m.*1.*m/);
check('二维卷积 halo 按面积求差','二维卷积，卷积核 m×m 居中，m 为奇数且 m<=n，输入 n×n，步长为 1，边界补零，输出与输入同尺寸。共多少个 halo 元素？',['m*m','(m-1)*(2*n+m-1)'],'B');
check('平均共享访问含补零',conv+'计算时输入含填充，平均每个输入元素被访问几次？',['n+m','n*m/(n+m-1)','n*m/n'],'B');
check('非单位步长不套用单位步长',conv.replace('步长为 1','步长为 3')+'共多少个 halo 单元？',['m-1','m+2'],null);
const filter='一维卷积核居中，步长为 1，按给出的顺序使用核系数，边界补零。';
check('滤波器移位方向不能相反',filter+'一维卷积核 [1 0 0] 有什么作用？',['左移','右移','保持不变'],'B');
check('冲激响应的中心位置',filter+'一维卷积核 [0 0 1 0 0] 的作用？',['左移','保持不变','右移'],'B');
check('向量计算逐点补零',filter+'用卷积核 M={1,2,3} 对数组 N={2,3,4} 做一维卷积。输出数组是什么？',[],/\[13,\s*20,\s*11\]/);
check('卷积分块复用','一维卷积，输出分块宽度为 20，卷积核宽度为 5，步长为 1。全局内存读取次数减少了多少倍？',['5*20/24','5*24/20'],'A');
check('立方卷积极限','三维卷积，卷积核是每边有 3 个元素的立方体。随着输入分块宽度增大，平均访问次数趋势是什么？',['下降，极限为 27','增加，极限为 27','增加，极限为 9'],'B');
check('面积表达式','二维卷积，输出分块是每边有 9 个元素的正方形，卷积核是每边有 3 个元素的正方形。每个输入分块有多少个元素？',['9*9=81','(9+2)*(9+2)=121'],'B');
check('平均复用不能按面积直接相除','三维卷积，卷积核每边有 3 个元素，输出分块每边有 6 个元素。平均每个输入元素被访问几次？',['27','(6*3/8)*(6*3/8)*(6*3/8)'],'B');
check('矩阵读流量按方块边长缩减','分块矩阵乘法采用 8×8 的分块，输入矩阵内存带宽用量降至原来的多少？',['原用量的 1/8','原用量的 1/64'],'A');
check('跨行独立对齐加总','单精度分块矩阵乘法，分块大小为 12×12，DRAM 突发传输大小为 32 字节，加载一个分块需要多少次 DRAM 突发传输？各行按要求对齐。',[18,12,24],'C');
check('尾分块的行内发散','分块矩阵乘法，用 16×16 的分块处理 46×46 的方阵。每个 warp 覆盖分块的一行。加载 A 时分支发散的 warp 最多有多少个？',[14,16,2],'B');
check('全局访问广播与合并','行主序存储的简单矩阵乘法 P=U*V，warp 内行固定、输出列随 threadIdx.x 变化。哪个输入矩阵实现合并访问？区分广播。',['V','U和V','U'],'A');
check('协同分块读取','行主序存储的分块矩阵乘法 P=U*V，warp 内输出列随 threadIdx.x 变化，行固定。哪个输入矩阵实现合并访问？',['V','U和V','U'],'B');
check('按地址步长确定多选','warp 内 row 与 i 固定，col 每次增加 1，按当前表达式哪些全局内存地址连续且不同？',['u[row*w+i]','v[i*w+col]','w[row*n+col]','z[row*n+2*col]'],'BC');
const bank='TILE_DIM=16，blockDim=(16,16)，每个 warp 有 16 个 lane，16 个 bank，每个 bank 宽 4 字节。\n__shared__ float tmp[TILE_DIM][TILE_DIM];\n__shared__ float buf[TILE_DIM][TILE_DIM];\ntmp[threadIdx.y][threadIdx.x]=x;\nbuf[threadIdx.x][threadIdx.y]=y;\n';
check('跨行列索引按 bank 枚举',bank+'哪些数组存在共享内存 bank 冲突？',['buf','tmp'],'A');
check('按填充后的实际行距复算冲突',bank+'如何消除 bank 冲突？',['buf[TILE_DIM][TILE_DIM+2]','tmp[TILE_DIM][TILE_DIM+1]','buf[TILE_DIM][TILE_DIM+1]'],'C');
check('广播不能算作冲突',bank.replace('buf[threadIdx.x]','buf[4]')+'哪些数组存在共享内存 bank 冲突？',['tmp','buf'],null);

check('有精确选项时不同时选近似项','一维卷积，输出分块宽度为 11，卷积核宽度为 5，步长为 1。全局内存读取次数减少了多少倍？',['4','55/15'],'B');
check('补充说明不能遮住真正的提问','行主序存储简单矩阵乘法(P=M*N)，哪个输入矩阵能实现合并访问？warp 内输出列随 threadIdx.x 变化，行固定。请区分广播和连续访问。',['M','N','M,N'],'B');
check('补零跳过时不能选忽略三角形扣减的式子',conv+'若不计入 halo 乘法，总共多少次乘法？',['n','m','m*n','m*n-(m-1)'],/r.*r/);
check('输入重复读取按所有含补零元素取平均',conv+'平均每个输入元素被读取多少次？对所有位置包括填充位置取平均。排除核系数。',['m','n*m/(n+m-1)','n'],'B');
check('逻辑分块加载次数可非整除','两个 N×N 的矩阵相乘，T×T 分块，每个输入元素加载多少次？按逻辑次数。若选项不匹配给出表达式。',['N','T'],/ceil\(N\/T\)/);
