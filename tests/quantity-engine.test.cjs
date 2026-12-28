'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {solve}=require('../Toolbox/quantity-engine.cjs');
function run(prompt,choices,common='',mode='single'){
 const keys=Array.from('ABCDEF').slice(0,choices.length),opts=Object.fromEntries(keys.map((k,i)=>[k,String(choices[i])]));
 const stem=common+'\n'+prompt;
 return solve({prompt,common,raw:stem,stem,mode,keys,opts,negative:false,broken:false});
}
function check(prompt,options,correct,base='',mode='single'){
 const nums=options.slice();
 for(let j=0;j<options.length;j++){
  const want=nums.map((v,i)=>correct.includes(v)?'ABCDEF'[i]:'').join('');
  const got=run(prompt,nums,base,mode);
  a.equal(got?.choice||'',want,base+'\n'+prompt+'\n'+nums.join('; '));
  if(want)a.ok(got.explanation&&got.kind);
  nums.push(nums.shift());
 }
}
test('输入宽度与复用分母，按多个输出宽度循环校验',()=>{
 for(const n of [9,16,20])for(const m of [3,5]){
 const base='一维卷积，输出分块宽度为 '+n+'，卷积核宽度为 '+m+'，步长为 1。';
 check('全局内存读取次数减少了多少倍？',[m,n,n+'*'+m+'/'+(m+n-1)],[n+'*'+m+'/'+(m+n-1)],base);
 check('what is the input tile width?',[n,n+m-1,m+n],[n+m-1],'For a tiled 1D convolution, the output tile width is '+n+' elements and mask width is '+m+'.');
 check('共需几个输入元素？',[n,n+m-1,m+n],[],base.replace('为 1。','为 2。'));
 }
});
test('二维面积、重复等价项、错误等式和不相容单位',()=>{
 const s='二维卷积，输出分块是每边有 9 个元素的正方形，卷积核是每边有 3 个元素的正方形。每个输入分块有多少个元素？';
 check(s,['9*9=81','(9+2)*(9+2)=121'],['(9+2)*(9+2)=121']);
 check(s,['121','11*11'],[]);
 check(s,['121 bytes','17 bytes'],[]);
 check(s,['120=121','11*11=122'],[]);
 check('For a tiled 3D convolution, the mask is a cube with 3 elements on each side and the output tile is a cube with 4 elements on each side. Average number of times each input element will be accessed from shared memory?',[4,8,12],[8]);
});
test('矩阵分块比例、突发读取和边界条件，单位应严格检查',()=>{
 const base='全局内存每行对齐，FP32 分块矩阵乘法，分块大小为 16×16，DRAM 突发传输大小为 64 字节。';
 check('一个线程块加载一个 A 分块需要多少次 DRAM 突发？',[16,32,64],[16],base);
 check('一个线程块加载一个 A 分块需要多少次 DRAM 突发？',[16,32,64],[],base.replace('对齐','未对齐'));
 check('For tiled matrix multiplication, if we use a 16x16 tile, what is the reduction of memory bandwidth usage for input matrices A and B?',['1/16 of the original usage','1/32 of the original usage'],['1/16 of the original usage']);
});
test('边界按块分组，层次与发散/未发散分开',()=>{
 const base='一张图片，水平方向 39 个像素，垂直方向 17 个像素，采用 8×4 的二维线程块，每个 warp 有 16 个线程。每个线程处理一个像素。';
 check('总共生成多少个 warp？',[25,50,100],[50],base);
 let uniform=0;
 for(let by=0;by<5;by++)for(let bx=0;bx<5;bx++)for(let j=0;j<2;j++){
   const paths=new Set(Array.from({length:16},(_,i)=>bx*8+i%8<39&&by*4+2*j+Math.floor(i/8)<17));
   if(paths.size===1)uniform++;
 }
 check('未发生分支发散的 warp 有多少个？',[9,uniform,50],[uniform],base);
 check('blockIdx.x = 4、blockIdx.y = 4 的块中有多少无效线程？',['32-7','32-8',32],['32-7'],base);
 check('blockIdx.x = 5、blockIdx.y = 4 的块中有多少无效线程？',[25,32],[],base);
 check('For a vector addition, the vector length is 103, each thread calculates one output element, and thread block size is 48 threads. How many threads will be in the grid?',[103,144,128],[144]);
});
test('一个 warp 内须同时有真假条件，区分交错与连续归约',()=>{
 const stem=' reduction kernel, if the block size is 256 and warp size is 32, how many warps in a block will have divergence during the 3rd iteration?';
 check('For the simple'+stem,[1,8,0],[8]);
 check('For the improved'+stem,[1,8,0],[0]);
 check('For some other'+stem,[1,8,0],[]);
});
test('资源限制按线程块向下取整，计算共享开销',()=>{
 const p='每个 SIMT 核有 8 KiB 共享内存，每个 SIMT 核最多有 6 个线程块，最大线程数为 1024。每个线程需要在共享内存中存放两个 4 字节元素，每个线程块需要存放 16 个 4 字节元素。';
 check('线程块大小为 256，最高占用率是多少？',['256*3/1024','256*4/1024'],['256*3/1024'],p);
 check('线程块大小为 256，硬件分配粒度为 256 字节。最高占用率是多少？',['75%','100%'],[],p);
 check('If block size is 256, what is the highest occupancy per SIMT core?',['75%','100%'],['75%'],'8KiB shared memory per SIMT core. The maximum number of blocks per SIMT core is 6. The maximum number of threads is 1024. Each thread needs 2 4-byte elements in shared memory, each block needs 16 4-byte elements in shared memory.');
 check('If the SM of a CUDA device can take up to 1024 threads and up to 3 thread blocks, which block configuration would result in the most number of threads in each SM?',['128 threads per block','256 threads per block','512 threads per block'],['512 threads per block']);
});
test('Triton 配置、明确后端、资源上限、不完整向量',()=>{
 const base='Triton NVIDIA 有 40 SM，32 threads/warp，48 warps/SM，1536 threads/SM，16 blocks/SM，32768 个 32 位寄存器/SM。';
 check('Maxnreg = 32，num_warps = 8 时，单个 SM 最多能驻留多少个线程块？',[2,4,8],[4],base);
 check('每个 SM 能驻留 6 块，需部署多少个线程块达到算力饱和？',[80,240,360],[240],base);
 check('n_cols=325 时，triton.next_power_of_2(n_cols) 返回多少？',[256,512,1024],[512]);
 check('Triton 的 NVIDIA 后端中，num_warps 的默认值是多少？',[2,4,8],[4]);
 check('Triton AMD 后端 num_warps 的默认值是多少？',[2,4,8],[]);
 check('Triton 向量加法，BLOCK_SIZE=1280，NVIDIA 每束 32 个线程，num_warps=8，完整输出块，平均每个硬件线程处理多少个元素？',[3,5,10],[5]);
});
test('课程分块复用极限与输入体积区分',()=>{
 const stem='三维卷积，卷积核是每边有 3 个元素的立方体。随着输入分块宽度增大，平均访问次数趋势是什么？';
 check(stem,['下降，极限为 27','增加，极限为 27','增加，极限为 9'],['增加，极限为 27']);
 check('For a tiled 3D convolution, the mask is a cube with 3 elements on each side. What is the trend of the average number of times each input element will be accessed from the shared memory as a function of the input tile width?',['Increases with the width of the tile size with a limit of 27','Decreases with the width of tile size with a limit of 27'],['Increases with the width of the tile size with a limit of 27']);
});
test('单位、寄存器、参数重复及上下文冲突',()=>{
 const p='8KiB shared memory per SIMT core. The maximum number of blocks per SIMT core is 6. The maximum number of threads is 1024. Each thread needs 16-byte data in shared memory, each block needs 16 4-byte elements in shared memory.';
 const ask='If block size is 128, what is the highest occupancy per SIMT core?';
 check(ask,['37.5%','75%'],['37.5%'],p);
 check(ask,['37.5%','75%'],[],p.replace('8KiB','8Kib'));
 check(ask,['37.5%','75%'],[],p.replace('16-byte data','16-byte data in shared memory. Each thread needs 8-byte data'));
 check('If BLOCK_SIZE = 512 and num_warps=8 by NVIDIA, how many times every thread computes output = x+y?',[1,2,4],[],'Triton vector addition, num_warps=4.');
 check('Triton GPU 编程，num_warps 的默认值是多少？',[2,4,8],[]);
 check('Triton 英伟达 GPU vector addition，num_warps=4，BLOCK_SIZE=256，最后一块平均每线程处理多少个元素？',[1,2,4],[]);
});

