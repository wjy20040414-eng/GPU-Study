'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {build}=require('../Toolbox/question.cjs');
const check=require('../Toolbox/calc-checks.cjs');
const cfg=require('../Toolbox/cfg.cjs');
const task=(s,opts,multi=false)=>build((multi?'【多选】':'【单选】')+s+'\n'+opts.map((v,i)=>'ABCD'[i]+'. '+v).join('\n'));
const cases=[
 ['绝对定位','一维启动时 blockDim.x=80，blockIdx.x=4，threadIdx.x=25。全局下标是多少？',[345,320,425,105]],
 ['末块交集','一维输入共 515 项，每块 64 个线程，一线程处理一项。使用最少块，最后一块有几个有效线程？',[3,61,9,8]],
 ['三维尺寸','图像宽 43、高 19。使用 16×8 线程块，一线程处理一像素，向上取整。右下角块有多少有效线程？',[33,95,11,3]],
 ['卷积长度','输入长度为 23，卷积核长 5，两侧各补 2 个零，膨胀率为 2，步长为 2。输出长度为几？',[10,12,8,9]],
 ['步长元素数','一维数组长度为 903，每块 32 线程，每个线程负责连续 5 项。网格至少需要多少个块？',[6,5,29,28]],
 ['列主序','3 行 8 列的矩阵采用列主序，行列从 0 开始。元素 (2,4) 的线性下标是多少？',[14,20,18,12]],
 ['步长窗口','一维卷积半径为 3，步长为 2。远离边界，连续计算 17 个输出，最少读取几个不同输入元素？',[39,23,40,41]],
 ['点积运算','向量 (−4,5,8) 与 (2,−3,7) 的点积是多少？',[33,39,54,79]],
 ['寄存器限制','每个 SM 有 65536 个寄存器，每个线程使用 60 个寄存器，每个块 192 个线程。忽略其他限制和分配粒度，最多可驻留几个块？',[5,6,4,7]],
 ['掩码位数','逻辑 warp 的活跃掩码为 0xAC17，当前有多少个线程活跃？',[8,9,7,6]],
 ['扇区错位','一个满 warp 的 32 个线程读取数组 a[2*lane]，float 每项 4B，首地址在 32 B 扇区起点之后 12 B，共触及多少个扇区？',[9,8,4,10]],
 ['等分空槽','把 780 个线程均分到 12 个线程块，每束 32 个槽。各块独立划束，合计空出几个槽位？',[372,31,20,12]],
 ['区间线程','一维块含 128 个线程，warp 宽 32。真实分支 12<=t && t<74，仅考虑发散的束，真路径有几个线程？',[30,32,62,66]],
 ['部分通道','32 个 lane 中只有 lane 3 至 19 活跃。仅当 lane%3==1 时参与写入。写入线程数是多少？',[6,5,7,11]],
 ['分支汇聚','4 个满 warp，每束 16 个线程，分别有 10、5、7、9 个线程走左路径，其余走右路径。允许重组但不能混合不同 PC。各执行第一条指令共发射几次？',[5,4,8,6]],
 ['出度','控制流图共 12 个节点，一个出度为 0，另有 3 个出度为 2，2 个出度为 3，其余出度为 1。边数为多少？',[18,17,19,20]],
 ['读入总数','矩阵乘，块计算 9 行 10 列输出，归约长度为 16，分成 4 轮，每轮两个输入子块各载入一次。共读入多少个元素？',[304,76,1440,608]],
 ['网格步长','共有 512 个线程，初始 g 为 0 至 511。for(i=g;i<3000;i+=512) work(i) 中恰好执行 5 轮的线程有几个？',[72,440,512,80]],
 ['占用率','SM 支持 64 个 warp、12 块，65536 个寄存器和 96 KiB 共享内存。每块 192 个线程，每线程用 40 个寄存器，每块用 17 KiB 共享内存。忽略分配粒度，warp 宽 32，理论占用率是多少？',['46.875%','48%','50%','75%']],
 ['分组末块','长度为 202 的向量，每线程处理连续 3 项，每块有 64 个线程。末块中部分有效的线程数是多少？',[1,0,3,4]],
 ['两维越界','图像尺寸为 59×31，按 8×8 线程块向上取整，x 和 y 同时越界的线程共多少个？',[5,8,13,27]],
 ['广播和冲突','32个 bank 按 32 位字轮转，满 warp 读共享内存字地址 1+32*(lane%6)。支持同字广播，至少几轮？',[6,1,32,5]],
 ['稀疏访存','一个 warp 中只有 lane 为 0、5、7、17、18 的线程读 a[lane+2]，数组每个元素4B，首地址对齐到32B，共触及几个32B扇区？',[3,5,2,4]],
 ['线程坐标','blockDim=(9,5,2)，threadIdx=(2,3,1)。束宽 16，求块内 (warp号,lane号)。',['(4,10)','(4,11)','(2,10)','(4,9)']],
 ['不完整束','网格有11个线程块，每块含70个线程。每束32个槽，空闲槽位总数是多少？',[286,26,22,352]],
 ['空闲指令槽','warp 宽16，所有通道一起运行5条指令，然后只有 lane 7 执行3条指令。空闲槽有几个？',[45,15,3,35]],
 ['按地址重组','同一路径的3个 warp 各剩 11、15、9 个活跃线程，允许动态重组，每束最多16个线程。执行一条指令至少发射几次？',[3,4,2,35]],
 ['入口掩码','8 位初始掩码为 11110011，外层谓词为 11001111，内层谓词为 10000010。外真内假有几个活跃线程？',[2,3,5,4]],
 ['分支利用率','一束16线程，先共同执行2条指令，4个线程执行6条指令，其余执行2条指令，最后共同执行2条指令。分支串行，利用率约为多少？',['58.33%','45%','38%','67%']],
 ['活跃循环','满 warp 的 lane 从0到31，执行 for (int j=0;j<(lane%7)+1;++j) work(); 第5次发射时活跃通道有几个？',[12,15,17,14]],
 ['异或交换','完整 warp 执行 __shfl_xor_sync(0xffffffff,2*lane+3,5,8)。lane 19 得到几？',[47,49,31,25]],
 ['行边界','blockDim=(10,8,1)，束宽16，真实分支条件 threadIdx.y%2==0，整个块有几个 warp 发生分歧？',[5,8,4,2]],
 ['区间内分歧','一维块有128个线程，warp宽32，真实分支条件为 10≤t 且 t<90，发散的 warp 内走假路径的线程共有几个？',[16,48,80,10]],
 ['冲突轮数','共享内存有16个 bank，连续32位字轮流映射，lane 0至15 读取字编号 (12*lane+5)，最少几轮？',[4,12,5,8]],
 ['跨步反解','共享 float 数组行跨度为 30+p，满 warp 每个 lane 读不同行同一列，32个bank，每个宽4B，恰好形成2路冲突，p 取哪个值？',[4,2,1,3]],
 ['字节跨度','16个线程读取 double 元素，起始地址依次相差24字节，从第一项起点到末项末字节，含中间空隙共多少字节？',[368,360,384,128]],
 ['扇区比例','32个线程连续读取数组，每项为4B。首地址在32B扇区起点之后16B，有效字节占用的比例是多少？',['80%','100%','50%','75%']],
 ['访存间距','每个 float 占 4B，相邻的 lane 读取 a[lane*7+5]，起始地址间距是多少字节？',[28,7,48,12]],
 ['双缓冲','共享内存双缓冲保存 8×5 的 A 和 5×7 的 B，每行末尾额外填充 2 个 float，每个 float 为4B。总计多少字节？',[808,404,600,1200]],
 ['相邻块','一维卷积半径为3，步长1，4个相邻块各产生连续16个输出，均在内部。合并后去重可少读几项？',[18,24,6,12]],
 ['分组边界','向量长度为333，每块32线程，每个线程负责连续3项，逐项判断。最后一块中3项全部有效的线程有几个？',[15,16,13,14]],
 ['边界中心','一维卷积输入长度为84，窗口 t−4 至 t+4，只写完整窗口。启动96个线程，有几个无效线程？',[20,16,12,8]],
 ['矩阵点积','矩阵 A 的第二行是 (5,−1,3)，B 的第一列是 (2,4,−3)。矩阵积第二行第一列是多少？',[-3,3,15,7]],
 ['窗口乘加','一维卷积输入 x=[1,2,3,4,5]，核 w=[1,−1,2]，不翻转，两侧各补1个零，步长2，输出向量为？',['[3,7,−1]','[3,5,7]','[2,3,4]','[7,9,1]']],
 ['逆向驻留','SM 有 49152 个寄存器，64KiB 共享内存，最多 12 块、1536 线程。每块 192 线程、8KiB 共享内存。忽略分配粒度，至少同时驻留5块，每线程最多使用多少个寄存器？',[51,52,64,32]],
];
for(const [name,s,opts] of cases)test('定量模型 · '+name,()=>{
 for(let i=0;i<opts.length;i++){
  const o=opts.slice(i).concat(opts.slice(0,i));
  const x=check.solve(task(s,o));
  a.equal(x?.choice,'ABCD'[o.indexOf(opts[0])],s);
  a.ok(x.explanation);
 }
});
test('point kernels do not claim grouped tails and sparse memory respects the actual lane set',async()=>{
 const P=require('../Toolbox/pipeline.cjs');
 const v=task('向量长度为 134，每块64线程，每个线程处理连续4项，最后一块部分有效的线程数为多少？',[1,6,2,3]);
 const a1=await P.decide(v.raw,{ready:false});
 a.ok(!a1.answer||a1.answer.choice==='A');
 const w=task('32 个线程仅有 lane 为 1、3、14、27 的线程读 a[lane+1]。每个元素 4 B，首地址按 32 B 对齐，触及几个 32 B 扇区？',[3,4,5,6]);
 const a2=await P.decide(w.raw,{ready:false});
 a.equal(a2.answer?.choice,'A');
 const z=task('CANN 中负责计算图优化、编译和执行的组件是哪个？',['LocalTensor','GE','CPU','TQue']);
 a.equal((await P.decide(z.raw,{ready:false})).answer?.choice,'B');
 a.equal(task('以下哪种情况下不能混合线程？',['a','b','c','d']).negative,true);
});
test('mixed dominance and back edge claims',()=>{
 const x=cfg.solve(task('边为 S→A、A→C、A→B、C→D、B→D、D→A、D→X。哪些关系成立？',['D→A 是一条回边','B 支配 D','A 是 D 的直接支配节点','D 后支配 A'],true));
 a.equal(x?.choice,'ACD');
});
test('unknown and contradictory cases have no proof',()=>{
 for(const s of ['每块含 64 个线程，几块？','线程读取数组 a[3*lane]，间距为何？','一维卷积 x=[1,2,3]，核 w=[4,5]，求输出？','warp 宽 0，执行多少次？','变量 blockDim=(3,2,1)，threadIdx=(3,0,0)，warp 宽2，lane号是多少？'])a.equal(check.solve(task(s,[0,1,2,3])),null);
});
const extra=[
 ['附加编号说明','已知 blockDim=(17,3,2)，threadIdx=(7,1,1)，按 x 优先，warp 宽 32。该线程 (warp号,lane号) 是什么？都从零开始。',['(2,11)','(2,10)','(1,11)','(0,1)']],
 ['分支路径数','逻辑束宽 8，先全员执行 1 条指令，2 个线程执行 4 条指令，其余执行 2 条指令。两条路径串行，利用率是多少？',['50%','40%','75%','25%']],
 ['展开和填充','无填充，行主序 double v[4][11][5]。求 v[2][4][3] 的字节偏移。',[1064,133,1144,1080]],
 ['限制总量','SM 的寄存器总量为 32768 个，上限 64 个 warp、16 块，另有 64 KiB 共享内存。每块占用 128 个线程，每个线程用 64 个寄存器，每块用 5 KiB 共享内存。忽略分配粒度，理论占用率？',['25%','50%','20%','12.5%']],
 ['反向预算','SM 上限 65536 个寄存器、96 KiB 共享内存、12 块、2048 线程。每块 192 线程、17 KiB 共享内存。至少要保证驻留 5 个块，每个线程的寄存器上限是多少？不考虑分配粒度。',[68,69,67,71]],
 ['两路发射','2 个满员 warp，每束含 16 个线程。各束有 4、7 个线程走分支甲，其余线程走乙。允许重组，不能把不同 PC 的线程放进同一束。各执行首条指令，共发射几次？',[3,4,2,11]],
];
for(const [name,s,o]of extra)test('异形输入 · '+name,()=>{
 const m=task(s,o);a.equal(m.negative,false);a.equal(check.solve(m)?.choice,'A',s);
});
test('no resource inference beyond the stated budget',()=>{
 for(const s of ['SM 只有 4096 个寄存器，最多 2048 线程。每块 128 线程、8 KiB 共享内存，SM 至少驻留 20 块，每线程寄存器上限多少？忽略粒度。','行主序 float a[2][3][4] 按 256 字节对齐填充。a[1][0][0] 的字节偏移是多少？','三维数组 a[2][3][4] 行主序 double，a[2][0][0] 的字节偏移？'])a.equal(check.solve(task(s,[1,3,8,48])),null);
});


test('small domains and partial warps agree with direct enumeration',()=>{
 const options=x=>[x+1,x+2,x,x+3];
 let count=0;
 for(const b of [1,3,7,12])for(const w of [8,16,32])for(const t of [7,8,9,23,32,33,61,83]){
  const free=Array.from({length:b},()=>Array.from({length:Math.ceil(t/w)*w},(_,i)=>+(i>=t)).reduce((x,y)=>x+y)).reduce((x,y)=>x+y);
  const u=task('网格有 '+b+' 个线程块，每块含 '+t+' 线程。每束 '+w+' 个槽，整个网格空闲槽位总数是多少？',options(free));
  a.equal(check.solve(u)?.choice,'C',u.stem);count++;
 }
 a.equal(count,96);
});
test('padding and nonzero alignment use distinct banks and full byte range',()=>{
 const gcd=(x,y)=>y?gcd(y,x%y):x;
 for(const k of [1,2,3,5,6,7,10,11,13,16,20,24,31,32,33,37,48,64,65]){
  const d=gcd(32,k);
  const u=task('共享内存有32个bank，按32位字轮转。lane 0至31 读取字编号 ('+k+'*lane+13)，最少几轮？',[d+4,d+2,d+1,d]);
  a.equal(check.solve(u)?.choice,'D',u.stem);
 }
 for(const z of [0,4,12,16,28])for(const k of [1,2,3,4,5,7,9]){
  const hits=new Set(Array.from({length:32},(_,i)=>Math.floor((k*i*4+z)/32))).size;
  const v=task('32个线程从数组 a['+k+'*lane] 读取，元素为 4B，首地址在32B扇区起点之后'+z+'B。共触及几个扇区？',[hits+2,hits,hits+3,hits+1]);
  a.equal(check.solve(v)?.choice,'B',v.stem);
 }
});
test('independent graph regressions around competing headers',()=>{
 const flow=task('控制流图 A→B、B→D、B→C、D→C、C→D、C→B、D→E，入口 A。回边集合是什么？',['仅 D→C','D→C、C→B','仅 C→B','仅 C→D']);
 a.equal(cfg.solve(flow)?.choice,'C');
});
test('unit, sign and domain guards',()=>{
 for(const [s,v]of [
 ['每块含 7 个线程，网格有 3 个块，每束 8 个槽，共多少个空槽？',['3 B','8 B','1 B','7 B']],
 ['一维卷积，输入长 13，核长 3，步长 0，无填充。输出长度？',[0,1,11,13]],
 ['同一路径分别有 3、8 个活跃线程，不允许重组，每束 32 个线程，最少发射几次？',[1,2,3,4]],
 ['投票 m=__ballot_sync(0xff,lane%2==0)，参与线程不全，置位数是多少？',[4,8,16,32]],
 ['每块含 7 个线程，网格有 3 个块，每束 8 个槽，共多少个空槽？',[3,3,4,5]],
 ['blockDim=(8,9,2)，threadIdx=(8,2,1)。warp 宽32，其 (warp号,lane号) 是多少？',['(3,0)','(1,2)','(0,0)','(2,16)']]
 ])a.equal(check.solve(task(s,v)),null,s);
});


for(const [s,o] of [
 ['线程 i 从 0 编到 62，每 16 个连续线程一束，分支 i>=35，发生分歧的束数是多少？',[0,1,2,3]],
 ['逻辑束宽 16，所有线程先执行两条指令，再仅由通道 4 执行 3 条指令。总共闲置多少个槽？',[15,45,47,75]],
 ['一维滤波半径为 4，步幅是 2。连续 7 个内部输出需多少不同输入点？',[15,21,19,12]],
 ['6 行 5 列的矩阵乘一个 5 行 2 列的矩阵，累积从零开始，乘加次数是多少？',[12,60,30,120]],
 ['对 [3,2,1,5,6] 用 [2,3] 滑动点积，步长 1，无填充，不翻转。输出按 0 开始，y[2] 是多少？',[7,17,13,22]]
])test('underlying quantities · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'B'));
test('node in-degree as a question',()=>a.equal(cfg.solve(task('CFG 入口 P，边 P→R、P→Q、P→S、Q→S、R→S。S 有几个直接前驱？',[1,2,3,4]))?.choice,'C'));
test('shared data dependencies need block-scoped synchronization',()=>{
 const classify=o=>require('../Toolbox/v2-semantics.cjs').solve(task('块内协作使用共享内存，哪些做法正确？',o,true));
 const o=['允许若干线程提前退出后仍依赖它们加载数据','装入后按需执行块内屏障','以块内同步代替跨块的屏障','块内数据用于多次计算'];
 a.equal(classify(o)?.choice,'BD');
 a.equal(classify(['另外进行一次不明确的操作',...o.slice(1)]),null);
});



for(const [s,o]of [
 ['网格的维度是 (7,2,3)，线程块是 (5,4,2)，共启动多少个线程？',[42,880,1680,3520]],
 ['网格尺寸 (2,5,1)，线程块尺寸 (7,5,1)。每束 32 个线程，跨块不能组束，整个网格共几个 warp？',[10,11,20,35]],
 ['逻辑束宽度为 16，块内线性编号为 81 的线程位于哪一束？由零起。',[1,6,5,81]],
 ['一维启动，线程块长 80，blockIdx.x=3，threadIdx.x=6。对应的全局下标多少？',[86,244,246,249]],
 ['某 SM 最多容纳 48 个 warp，目前有 36 个活跃 warp。占用率为多少？',['25%','50%','75%','100%']],
 ['SM 的共享内存总量为 96 KiB，每块占用 22 KiB。仅考虑这项约束，最多能驻留几个块？',[2,3,4,5]],
 ['1 条指令，逻辑束宽度是 16，只有 lane 3、lane 5 和 lane 7 参与，SIMD 槽位利用率是多少？',['25%','12.5%','18.75%','6.25%']],
 ['用 0xFA 表示 8 个 lane 的活跃掩码，有多少条活跃通道？',[3,5,6,8]],
 ['区间长度 156 字节，首字节在扇区边界，按 32 字节扇区计数。共需要几个扇区？',[3,4,5,6]]
])test('unit accounting · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'C'));
test('avoid incomplete or contradictory launch data',()=>{
 for(const s of ['网格尺寸 (2,3,1)，线程块尺寸 (45,33,1)。共启动多少个线程？','SM 最多容纳 32 个 warp，目前有 36 个活跃 warp，占用率为多少？','逻辑束宽度是 8，只有 lane 2、lane 8 参与，SIMD 槽位利用率是多少？','SM 共享内存总量为 96 KiB，每块静态占用 32 KiB，另有动态开销。仅考虑这项约束，最多驻留几块？'])a.equal(check.solve(task(s,[3,'25%','112.5%',8910])),null,s);
});



const lastThread='在一维网格中发射 5 个线程块，每块有 64 个线程。最后一个线程的全局编号是多少？第一个编号为 0。';
test('legacy thread count cannot stand in for zero-based index',()=>{
 const f=require('../Toolbox/formulas.cjs');
 const p=task(lastThread,[320,255,319,63]);
 const r=f.Engine.solve(f.Engine.split(p.raw));a.notEqual(r?.val,320);
});
for(const [s,o]of [
 [lastThread,[320,255,319,63]],
 ['一个 16 通道束在三条连续指令上各有 6 个活跃通道。共发射的槽位中有效槽位占多少？',['33%','18.75%','37.5%','75%']],
 ['输出 tile 为 7 行 4 列，每个位置进行一次 5×5 内积，输入装入共享内存。步长为 2，内部块需多少个不同的输入元素？',[700,28,187,121]],
 ['数据长 253，发射覆盖它的最少线程块，每块有 64 个线程，一线程处理一项。末块有几个线程无效？',[61,1,3,0]]])test('count or index · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'C'));
test('explicit cudaMemcpy direction takes precedence over distractor order',()=>{
 const call=(a,b,d)=>'cudaMemcpy('+a+','+b+',bytes,cudaMemcpy'+d+')';
 const o=[call('X','Y','HostToDevice'),call('Y','X','DeviceToHost'),call('X','Y','DeviceToHost'),call('Y','X','HostToDevice')];
 const solve=(s,opts=o)=>require('../Toolbox/v2-semantics.cjs').solve(task(s,opts))?.choice;
 a.equal(solve('主机输入数组 X，设备缓冲区 Y，选择设备到主机复制调用。'),'C');
 a.equal(solve('主机输入数组 X，设备缓冲区 Y，选择主机到设备复制调用。'),'D');
 a.equal(solve('主机输入数组 X，设备缓冲区 Y，选择主机到设备复制调用。',[o[0],o[1],o[2],o[3].replace('bytes','len')]),undefined);
});



for(const [s,o] of [
 ['一维块含 128 线程，束宽 32。分支 18≤i 且 i<105，排除完全走真路径或完全走假路径的束。发散束内走真路径的线程数是多少？',[87,23,9,14]],
 ['一个 32 线程 warp 中的活跃通道仅为 lane 2 至 29。要求 lane%5==1，有几个线程参加？',[6,5,7,4]],
 ['32 个 lane，访问共享字编号 5+12*(lane%17)，32 个 bank，同字广播。同一个 bank 每轮服务一个字，共几轮？',[4,3,2,17]]
])test('sets and predicates · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'B'));
test('incomplete predicates and unselected channels',()=>{
 for(const s of ['一维块含128线程，束宽32。分支 18≤i 且 i<105 或 i==3，发散束数是多少？','活跃通道仅为 lane 2 至 29，范围不包括两端，要求 lane%5==1，有几个线程参加？','32 个 lane，访问共享字编号 5+12*(lane%17)，32 个 bank，不支持广播。至少几轮？'])a.equal(check.solve(task(s,[2,3,4,5])),null,s);
});



for(const [s,o]of [
 ['当前掩码为 0xCFA3，谓词位图为 0x31C2，真路径内的活跃通道数是多少？',[2,5,3,4]],
 ['当前仅有编号 8 到 30 活跃，有多少个通道满足 lane%6==2？',[3,6,4,5]],
 ['一维模板半径 3，步长为 1，7 个相邻块各算 10 个连续输出，无边界截断。各块加载和合并后相比，多加载多少输入？',[42,6,36,70]],
 ['一维数据长度 201，发射 256 个线程，下标 t 从 0 起。仅当 t−2>=0 且 t+3<201 时写回。多少线程不写回？',[55,5,60,196]],
 ['发射 96 个线程，下标 i 从 0 开始，只有 i−4≥0 且 i+7<110 的线程会写入。共多少有效写入线程？',[99,11,92,4]],
 ['矩阵积中，左矩阵的一行为 [4,−3,5,−2]，右矩阵的一列为 [1,7,−3,6]，对应输出元素是多少？',[-20,44,-44,-21]],
 ['一维块含 160 个线程，束宽 32，11<t 且 t<140。仅统计发散束。其中走假路径的线程共有几个？',[128,20,32,12]],
 ['行主序 double x[4][7][6] 不含填充。x[3][2][4] 的字节偏移是多少？',[142,1224,1136,1200]]
])test('compound constraints · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'C'));
test('explicit bounds reject non-contiguous conditions',()=>{
 for(const s of ['发射 96 线程，从 0 开始，仅 i-4>=0 且 i+7<110 且 i%2==0 时写回。几个有效写入线程？','发射 96 线程，下标 i 从 1 开始，仅 i-4>=0 且 i+7<110 时写回。几个有效写入线程？','当前掩码为 0xCF，谓词掩码为 0x7，真路径内的活跃线程数是多少？','矩阵积中左矩阵的一行为 [2,3]，右矩阵的一列为 [4,5,6]。输出多少？'])a.equal(check.solve(task(s,[2,3,23,92])),null,s);
});


for(const [s,o]of [
 ['一个 320 线程的一维块，连续 32 线程组成一束。对分支 threadIdx.x>=153，多少个 warp 发生分歧？',[3,0,1,2]],
 ['一个线程块的大小是 65 个线程，warp 含 32 个槽，仅考虑一个块，尾束空闲几个槽位？',[32,1,31,2]],
 ['每束 16 个线程。一条指令中只有编号 2、7、8、10 活跃。未用槽数是多少？',[10,4,12,28]],
 ['一个 64 线程的逻辑 warp 执行 1 条指令，有 24 个通道有效。此次 SIMD 利用率是多少？',['75%','62.5%','37.5%','50%']],
 ['SIMD 指令共发射 32 个槽，有 6 个槽闲置。有效槽位利用率为多少？',['18.75%','75%','81.25%','25%']],
 ['块包含 12 行和 7 列输出，四边各需 2 层 halo，含角的完整输入矩形共多少个元素？',[140,84,176,154]],
 ['一维输入长度为 511，每块 48 个线程，单个线程处理一项。至少需要多少个线程块？',[9,10,11,12]],
 ['有 7 个线程块，每块 32 个线程。有效数据长度为 211，一线程处理一项。越界线程合计几个？',[11,19,13,14]],
 ['同时保留两个相同的 9×10 共享数组，每项 4 B。合计占多少字节？',[90,360,720,1440]]
])test('counting scope · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'C'));
test('distinguish block constants from per-thread coordinates',()=>{
 const m=require('../Toolbox/v2-semantics.cjs');
 const classify=(os)=>m.solve(task('同一线程块内，所有线程的哪个值一定相同？',os))?.choice;
 a.equal(classify(['threadIdx.y','blockIdx.z','lane 编号','线程的线性编号']),'B');
 a.equal(classify(['blockIdx.x','blockIdx.y','lane 编号','threadIdx.x']),undefined);
 a.equal(classify(['threadIdx.x','blockIdx.z','未知字段','块内线程编号']),undefined);
});



const genericSet=[
 ['一维网格有 8 个块，每个块 238 个线程。共创建多少个线程？',[100,1904,1920,1792]],
 ['每个线程块使用 223 个线程。warp 的容量为 32，一块共有多少个 warp？',[6,7,8,32]],
 ['一个 240 线程的块，束宽为 32。可以分出多少个完整 warp？',[8,7,6,9]],
 ['线程块内共 209 个线程，线程束大小为 32。最后一束中有多少个实际线程？',[15,17,7,32]],
 ['在 8 位掩码中，lane 0 对应最低位。只有 lane 1、4 和 6 活跃，正确的二进制表示是哪项？',['01001010','01010010','11010010','01010011']],
 ['一维启动，网格总共发射 96 个线程，只有下标 i<75 的线程写入。多少线程未写入？',[20,21,75,96]],
 ['网格启动 13 个块，每块 32 个线程，仅允许 i<411 的线程写入。超出范围的线程数是多少？',[13,5,6,27]],
 ['内部一维区域，窗口宽为 7，步长为 2。连续计算 13 个输出，至少需多少不同输入元素？',[91,31,25,30]],
 ['共享内存里同时保留两个大小相同的 4×13 共享数组，每个数组按 4 字节元素存储。合计多少字节？',[208,416,104,832]],
 ['矩阵 A 为 13×9，矩阵 B 为 9×4，C=A×B。计算每个值从零累加，整个输出执行多少次乘加？',[52,468,936,108]],
 ['一维输入为 [7,4,2,6]，滤波器为 [2,3]。步长为 2，无填充，不翻转。首个输出是多少？',[29,26,20,41]]
];
for(const [s,o]of genericSet)test('shape of request · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'B'));
test('mask sets need known orientation and valid lane IDs',()=>{
 for(const text of ['8 位掩码，lane 0 对应最高位。只有 lane 1、4 和 6 活跃，二进制表示是什么？','8 位掩码，lane 0 对应最低位。只有 lane 1、4 和 9 活跃，二进制表示是什么？'])a.equal(check.solve(task(text,genericSet[4][1])),null,text);
});



for(const [s,o]of [
 ['对内部区域使用一维模板，窗口宽度 3，膨胀率 2，步长 3。连续计算 4 个输出，窗口合并后总共多少个不同输入位置？',[14,10,12,8]],
 ['矩阵乘计算 4 行 11 列输出，归约长度为 12，分为 4 轮。每轮两个输入子块各装入一次。累计装入多少个输入元素？',[45,528,180,66]],
 ['二维卷积，输入图像高 19 宽 24，核高 3 宽 5，无填充，水平步长 1，竖直步长 2。按 (宽,高) 给出输出宽和高。',['(9,20)','(8,19)','(20,9)','(19,8)']],
 ['控制流图有 15 个节点，1 个出度为 0，4 个出度为 2，剩下的出度为 1。总共有多少条控制流边？',[14,19,18,16]]
])test('question scope · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'C'));
test('inverse stride also accepts degree before count',()=>{
 const d=task('32 个 lane 读取共享字地址 k*lane，32 个 bank 轮转。哪些 k 的冲突度为 8 路？',[4,8,24,16],true);
 a.equal(check.solve(d)?.choice,'BC');
});
for(const [s,o]of [
 ['图像宽 45、高 30，按 8×8 线程块向上取整发射，每线程处理一个像素。最右下角块中 x 和 y 同时越界的线程有几个？',[34,15,6,3]],
 ['输入向量长度为 1825，每块 96 线程，每个线程负责连续 4 个元素。网格至少要启动多少个块？',[20,19,5,4]]
])test('scalar projection must not override the requested quantity · '+s,async()=>{
 const t=task(s,o),p=require('../Toolbox/pipeline.cjs');
 const b=await p.decide(t.raw,{ready:false,fast:true});
 a.ok(!b.answer||b.answer.choice==='C',b.answer?.kind);
 a.equal(check.solve(t)?.choice,'C');
});


for(const [s,o]of [
 ['每束含 16 个线程。块内线程线性编号从 0 开始，编号 71 对应哪个 lane 号？',[4,7,6,8]],
 ['一维卷积半径 6，步长为 1。为连续 30 个输出装入输入 tile，内部位置连同两侧 halo 一共有多少个输入元素？',[36,42,30,41]],
 ['CFG 中各节点的出度依次为 2、3、1、1、0。总共几条边？',[6,7,8,9]],
 ['只计算有效载荷，24 个线程各自读取一个不同的 4 字节元素。有效载荷共多少字节？',[48,96,92,128]],
 ['一个满 warp，lane 从 0 到 31。仅 lane<13 的线程执行写回，一共有多少个线程不写回？',[13,19,18,20]]
])test('additional single-target models · '+s,()=>a.equal(check.solve(task(s,o))?.choice,'B'));
test('no compound clipping or unverified implied alignment',()=>{
 for(const s of ['一维卷积半径 6，步长为 2。为连续 30 个输出装入输入 tile，内部位置连同两侧 halo 一共有多少个输入元素？','一维卷积半径 6，步长为 1。边缘块有 30 个输出，左侧截断。载入的输入 tile 连同 halo 一共有多少个输入元素？','一个满 warp，lane 从 0 到 31。当 lane<13 或 lane==16 时执行写回，共多少个线程不写回？'])a.equal(check.solve(task(s,[19,42,18,30])),null);
});

