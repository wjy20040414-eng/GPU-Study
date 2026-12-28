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

check('补充虚拟边界说明不改变按分块计的流量','一维卷积输出分块宽度为 11，卷积核宽度为 5，步长为 1。假设输入分块不含任何虚拟边界元素，计算全局内存读取次数减少了多少倍？请比较前后读取次数。',['4','55/15'],'B');
const vec=['i=threadIdx.x + 2*blockIdx.x*blockDim.x;','i = 2 * (threadIdx.x + blockDim.x * blockIdx.x);','i=threadIdx.x+blockDim.x*blockIdx.x;'];
check('线程内相邻处理','向量加法中每个线程计算两个相邻元素，起始下标怎么计算？',vec,'B');
check('分段访存','向量加法中每块依次处理两段，每个线程计算两个元素，如何映射到第一个元素的下标？',vec,'A');
check('同时出现两种布局必须解释','向量加法中，每个线程计算两个相邻元素。怎样同时实现合并访存？请分别指出布局。',vec,'A');
check('第二个元素的条件和目标必须同一偏移','向量加法，布局(a)处理两段，布局(b)每线程处理相邻元素，如何处理第二个元素？',['if(i<n) C[i+1]=A[i+1]+B[i+1];','if(i+blockDim.x<n) C[i+blockDim.x]=A[i+blockDim.x]+B[i+blockDim.x];','if(i+1<n) C[i+1]=A[i+1]+B[i+1];'],/^B[\s\S]+C[\s\S]+i\+1/);
check('三处矩阵下标必须一致','矩阵加法，行主序，if (r < rows && c < cols) 处理输出。哪个表达式正确？',['out[r*rows+c]=m[r*cols+c]+n[r*cols+c];','out[c+cols*r]=m[r*cols+c]+n[c+r*cols];'],'B');
check('页锁定需要输出指针的地址','哪个 CUDA 调用为 h_buf 分配 256 字节页锁定内存？',['cudaHostAlloc((void**)h_buf,256,cudaHostAllocDefault);','cudaHostAlloc((void**)&h_buf,512,cudaHostAllocDefault);','cudaMallocHost((void**)&h_buf,256);'],'C');
check('带宽按三次读一次写换算','用 FP32 计算 1024×1024 矩阵乘法，C += A*B，读每个矩阵一次，写 C 一次，耗时 2 ms。求有效带宽 GB/s 和 GiB/s。',['1','8','16'],/8\.39.*GB\/s.*7\.81.*GiB\/s/);
check('分支向量与父掩码求交','初始 warp 掩码为 1011，分支条件结果为 [T,F,F,T]，lane 0 放在最左边。if 块的活跃掩码是多少？',['1011','1001','1000'],'B');
check('假路径排除原不活跃 lane','初始掩码 1011，分支结果为 [T,T,F,F]。lane 0 在最左边。else 块的活跃掩码是多少？',['0011','1100','0100'],'A');
check('没有位序时不猜','初始掩码 1111，分支结果为 [T,T,T,F]，else 块的活跃掩码是多少？',['0001','1000'],null);
const kernel='warp 大小为 8，分析第一个 warp，lane 0 放在最左边。\n'+
 'constexpr int H = 5;\n__global__ void fork() {\nint pos = threadIdx.x; // PC = X\nif (pos < H) { // PC = Y\nif (pos != 3) { // PC = U\n// work\n} else { // PC = V\n// work\n}\n// PC = W\n} else { // PC = P\n// work\n}\n__syncthreads(); // PC = J\n}\n';
check('嵌套 if 与注释中的 PC 对齐',kernel+'指令 V 的活跃掩码是多少？',['00001000','00010000','11101000'],'B');
check('外层 else 取补集',kernel+'直接写出 PC=P 的完整活跃掩码。',[],/^00000111/);
check('区分发散事件与活跃 lane 数',kernel+'有多少条指令导致分支发散？',[3,1,2],'C');
check('嵌套 if 退出后的重汇聚',kernel+'哪些指令是重汇聚点？',['J','P','W','X'],'AC');
check('掩码宽度不从截断选项推断',kernel.replace('!= 3','!= 2')+'请直接写出 PC=V 完整的活跃掩码，选项不完整。',['110...','101...'],/^00100000/);
check('越界路径没有实际发散',kernel.replace('!= 3','!= 7')+'有多少条指令导致分支发散？',[0,1,2],'B');
check('未支持的提前返回要回退',kernel.replace('// work','return;')+'指令 V 的活跃掩码是多少？',['00001000','00010000'],null);
check('全块线程按 warp 向上取整','warp 由 32 个线程组成，启动一个含有 95 个线程的线程块。执行期间会启动多少个 warp？',[4,3,2],'B');
check('块内有效线程的上限不能大于块大小','启动一个含有 128 个线程的线程块，有多少个线程进入条件 i < 135 控制的代码块？i=threadIdx.x。',[128,135],'A');
