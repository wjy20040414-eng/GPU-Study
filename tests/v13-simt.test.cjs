'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {solve}=require('../Toolbox/v13-simt.cjs');
function question(stem,options){
  return '【单选】'+stem+'\n'+options.map((value,i)=>'ABCDEF'[i]+'. '+value).join('\n');
}
const cases=[
  ['给定 dim3 block(10,6,3)，线程坐标 (4,2,1) 对应的块内线性下标为多少？',84,64,82,120],
  ['CUDA 中使用 20×5 的线程块，threadIdx.x=7，threadIdx.y=2。该线程在所属 warp 中的 lane ID 是多少？',15,7,47,2],
  ['blockDim.x=13, blockDim.y=9；threadIdx.x=10, threadIdx.y=6。若每个 warp 含 16 个线程，该线程的 warp ID 是多少？',5,6,8,4],
  ['一个 block 的尺寸为 (9,5,4)。在块内坐标为 (5,2,2) 的线程对应的 (warp ID,lane ID) 是？','(3,17)','(3,16)','(17,3)','(2,22)'],
  ['在 CUDA 中，线程束长度为 16，线程在块内的线性编号为 70，求其 lane 号。',6,4,8,16],
  ['线程块维度是(8,8)。threadIdx=(5,5)，warp 大小为 32。请给出该线程的 lane 号和 warp 号。','(13,1)','(1,13)','(5,1)','(5,5)'],
  ['每个一维 block 有 96 个线程，判断条件为 threadIdx.x % 2 == 0，块内会出现分支发散的 warp 有几个？',3,0,1,2],
  ['CUDA 一维线程块有 128 个线程。以 threadIdx.x < 48 为条件，发生分歧的线程束数量是多少？',1,0,2,3],
  ['一个 16×8 的二维线程块，若 threadIdx.y % 2 == 0 则执行 P，否则执行 Q。有几个 warp 会发散？',4,0,1,2],
  ['blockDim=(20,4)，每个 warp 32 个线程。执行 if (threadIdx.x < 8) 时，会发生分支发散的 warp 数为多少？',3,0,1,2],
  ['一次启动每个 block 含 64 个线程，一维排列。条件为 threadIdx.x % 2，有多少个 warp 出现分支发散？',2,0,1,3],
  ['设 warp 宽度 8，所有 lane 均活跃。lane 0 对应最低位。若 lane % 2 == 0 则走真分支，真分支的活跃掩码为多少？','0x55','0xaa','0x0f','0xf0'],
  ['一个完整 warp，32 个线程全部活跃。执行 if(lane < 17) 时，假分支有几个活跃线程？',15,17,16,14],
  ['设 warp 宽为8，lane 0在最右侧。初始掩码 10111100，条件为 lane >= 5，假路径掩码是多少？','00011100','00111100','10100000','10000000'],
  ['SIMD 宽度为 16，4 条指令对应的活跃线程数依次为 16、12、8、4。平均 SIMD 利用率是多少？','62.5%','50%','75%','25%'],
  ['一个 warp 每条指令有32个槽位，依次发射 3 条指令，活跃 lane 数为 32,24,4。平均每条指令有几个活跃 lane？',20,24,18,16],
  ['32 线程的 warp 中，分支 A 由 8 个线程执行，包含 9 条指令，分支 B 由 24 个线程执行，包含 3 条指令。分支顺序发射，忽略控制开销。求 SIMD 效率。','37.5%','50%','62.5%','75%'],
  ['warp 大小为32，只计算两条路径的指令。16 个线程走 X 路径，共 3 条指令，另外 16 个线程执行 Y 路径，共 7 条指令。两条路径串行执行，线程槽利用率是多少？','50%','70%','30%','60%']
];
for(const [stem,want,...other] of cases)test(stem,()=>{
  for(let i=0;i<=other.length;i++){
    const solved=solve(question(stem,other.toSpliced(i,0,want)));
    assert.equal(solved?.choice,'ABCD'[i]);
    assert.ok(solved.explanation.length>8);
  }
  assert.equal(solve(question(stem,other)),null);
  assert.equal(solve(question(stem,[...other,want,want])),null);
});
test('拒绝逆向问法、歧义、单位错误和隐含约束',()=>{
  for(const [index,before,after] of [
    [0,'(4,2,1)','(4,6,1)'],[0,'线性下标','全局线性下标'],[1,'20×5','0×5'],[2,'13','13,blockDim.x=15'],
    [3,'坐标','从1开始的坐标'],[5,'(8,8)','(8,8)，按 y 优先'],
    [6,'会出现','未出现'],[6,'threadIdx.x','blockIdx.x'],[7,'48','48 && p[t]'],[7,'48','48，且 threadIdx.x > 0'],
    [8,'若','若只有偶数线程活跃且'],[9,'(20,4)','(20,4)，warp=64'],[10,'一维排列','二维排列'],
    [11,'最低位','未知位置'],[11,'均活跃','中一半活跃'],[12,'假分支','真分支和假分支'],[13,'10111100','1011110'],
    [14,'4 条','3 条'],[14,'依次','加权后'],[15,'32,24,4','32,34,4'],[16,'24 个','25 个'],[16,'忽略','计入'],[17,'串行','并行']
  ]){
    const [stem,...options]=cases[index];
    assert.ok(stem.includes(before));
    const q=question(stem.replace(before,after),options);
    assert.equal(solve(q),null,q);
  }
  for(const [stem,...options] of cases)assert.equal(solve(question(stem,options).replace('单选','多选')),null);
});
// Cross-check independent, hand-derived examples in every option position.
function exercise(stem,want,...others){
  for(let i=0;i<=others.length;i++){
    const q=question(stem,others.toSpliced(i,0,want));
    const r=solve(q);
    assert.equal(r?.choice,'ABCDEF'[i],q);
    assert.ok(r.explanation.length>10);
  }
  assert.equal(solve(question(stem,others)),null,stem);
  assert.equal(solve(question(stem,[...others,want,want])),null,stem);
}
function reject(stems,options){
  for(const s of stems)assert.equal(solve(question(s,options)),null,s);
}
test('省略括号的有序二元组与跨行线程束',()=>{
  const q='线程块尺寸为(7,5,3)，按x方向最快、z方向最慢的顺序线性编号，每16个连续线程组成一个线程束。threadIdx=(3,3,2)所在的块内线程束编号和在束内的通道号依次是多少？所有编号从0开始。';
  exercise(q,'5，14','14，5','2，30','5，8');
  exercise(q.replace('每16','每32'),'2，30','5，14','14，5');
  reject([q.replace('z方向最慢','y方向最慢'),q.replace('x方向最快','x方向最慢')],['5，14','2，30']);
  reject([q.replace('3,3,2','3,3,3'),q.replace('所有编号从0','所有编号从1'),q.replace('x方向最快','y方向最快')],['5，14','2，30']);
  const r='二维线程块尺寸为(11,7)，线性编号为threadIdx.y*11+threadIdx.x。线程束大小为16，编号从0开始。块内第2号线程束，按threadIdx.y从小到大列出每一行的线程数，结果是哪组？';
  exercise(r,'1、11、4','4、11、1','8、8');
  exercise(r.replace('第2号','第4号'),'2、11','5、11','11、2');
  exercise(r.replace('从小到大','从大到小'),'4,11,1','1,11,4','8,8');
  reject([r.replace('编号从0','编号从1'),r.replace('y*11','y*10'),r.replace('第2号','第6号'),r.replace('threadIdx.y从小','threadIdx.x从小')],['1,11,4','8,8']);
});
test('从每块维度求全网格的逻辑束数，块间不合并',()=>{
  const q='某一维网格有4个线程块，每块维度为(9,5,1)。每个线程束最多容纳16个线程。整个网格的逻辑线程束总数（包含未满的束）为多少？';
  exercise(q,12,11,6,8);
  exercise(q.replace('整个网格的逻辑线程束总数（包含未满的束）为多少','全网格一共有多少个逻辑线程束（包含未满的束）'),12,3,8);
  exercise(q.replace('每块维度为(9,5,1)','每块33个线程').replace('16个线程','32个线程'),8,5,6,4);
  reject([q.replace('整个网格','每个线程块'),q.replace('包含未满','不包含未满')],[12,3,8]);
  reject([q.replace('包含未满','不含未满'),q.replace('逻辑线程束','同时驻留线程束')],[12,11,8]);
});
test('分支谓词按每个 warp 的相对线程号逐项枚举，包括不满的最后一束',()=>{
  const q='一维线程块包含100个线程，每16个按threadIdx.x连续编号的线程组成一个线程束。执行if(threadIdx.x%24<16)后，两个分支有不同的代码。实际生成条件分支且所有线程均到达此处，块内有多少个线程束发生发散？';
  exercise(q,4,1,2,5); // mixed warps 1,2,4,5
  exercise(q.replace('%24','%32'),0,2,4);
  reject([q.replace('不同的代码','相同的代码'),q.replace('均到达','未到达'),q.replace('实际生成','没有生成')],[4,1,0]);
});
test('分支后全束公共指令也贡献有效槽和发射次数',()=>{
  const q='一个16线程束中，4个线程只执行真分支的6条指令，另外12个线程只执行假分支的2条指令。两路径串行发射，汇合后全束再执行2条指令。忽略分支控制开销，每条指令占用16个通道槽位，整段代码的SIMD利用率为多少？';
  exercise(q,'50%','37.5%','62.5%');
  exercise(q.replace('执行2条指令','执行8条指令'),'68.75%','50%','75%');
  reject([q.replace('16个通道','8个通道'),q.replace('忽略','计入'),q.replace('12个线程','4个线程'),q.replace('全束','半束'),q.replace('串行','并行')],['50%','37.5%']);
});
test('分支栈初始深度、替换栈顶规则和嵌套次数分别提取',()=>{
  const q='SIMT栈初始只有一个执行项。每发生一次发散弹出当前项，依次压入汇合项、待执行路径项和先执行路径项。在到达汇合点前连续发生3次发散，期间未发生其他入栈或出栈。第3次分支完成压栈时，栈中共有多少项？';
  exercise(q,7,4,6,9);
  const nested=q.replace('在到达汇合点前连续发生3次发散','外层分支发生发散，先执行的路径在到达外层汇合点前又发生一次发散').replace('第3次','第二次');
  exercise(nested,5,3,4,6);
  reject([q.replace('多少项','多少个汇合项'),q.replace('多少项','几项待执行路径项')],[7,3,4]);
  reject([nested.replace('第二次','第三次'),q.replace('弹出当前项','不弹出当前项'),q.replace('未发生','发生'),q.replace('压栈时','汇合后')],[5,7,9]);
});
test('SIMT 重汇合只恢复尚未退出核函数的线程',()=>{
  const q='一个完整的8线程束，lane编号从0到7。让lane%4==1的线程直接退出核函数，其余线程执行分支再汇合，期间没有线程再退出。汇合后公共指令的活跃掩码是多少？最低位对应lane0。';
  exercise(q,'0xDD','0x22','0xFF');
  exercise(q.replace('lane%4==1','lane<3'),'11111000','00000111','0xDD');
  reject([q.replace('退出核函数','退出循环'),q.replace('最低','最高'),q.replace('没有','有'),q.replace('完整','不完整')],['0xDD','0x22']);
});
test('投票结果的置位数量、首位和掩码，必须逐一验证所有候选',()=>{
  const q='一个完整的32线程束，所有线程一起执行语句。最低位对应通道0，__ffs从最低位起按1开始计数。哪些说法正确？\nunsigned v=__ballot_sync(0xffffffffu, lane%4==2);';
  const opts=['v的值为0x44444444','__popc(v)的值为8','v的最高位为1','__ffs(v)的值为3'];
  const multi=(s,t)=>solve(question(s,t).replace('单选','多选'));
  assert.equal(multi(q,opts)?.choice,'ABD');
  assert.equal(multi(q.replace('==2','==3'),opts)?.choice,'BC');
  assert.equal(multi(q,opts.toReversed())?.choice,'ACD');
  assert.equal(multi(q.replace('按1开始计数','按0开始计数'),opts),null);
  assert.equal(multi('仅偶数线程参与。'+q,opts),null);
  assert.equal(multi('从最高位开始编号。'+q,opts),null);
  assert.equal(multi('编号从1开始。'+q,opts),null);
  assert.equal(multi(q,[...opts,opts[0]]),null);
  assert.equal(multi(q.replace('0xffffffffu','0xffffu'),opts),null);
  assert.equal(multi(q,[...opts,'结果与线程号有关']),null);
  assert.equal(multi(q.replace('==2','==3').replace('最低位对应通道0','最高位对应通道0'),opts),null);
});
test('投票单问区分掩码、置位数与第一个置位的位置',()=>{
  const q='完整的32线程束中所有线程都执行 unsigned int bits=__ballot_sync(0xFFFFFFFFu, lane%8==6); 请问 __popc(bits) 等于多少？';
  exercise(q,4,6,7,8);
  exercise(q.replace('__popc','__ffs'),7,4,6,8);
  exercise(q.replace('__popc','__ffs').replace('==6','==9'),0,1,9);
  exercise(q.replace('__popc(bits)','bits'),'0x40404040','0x80808080','0x20202020');
  reject([q.replace('bits)','v)'),q.replace('__popc','1+__popc'),q.replace('等于','+1等于'),q.replace('lane%8','threadIdx.x%8')],[4,6,5,8]);
});
test('投票前缀计数只对保留线程计算零基紧凑位置',()=>{
  const q='一个完整的16线程束保留满足lane%4==0或lane==3的线程。使用投票掩码 m，按通道号递增紧凑写入数组，起始下标为0，写入下标由__popc(m & ((1u<<lane)-1u))给出。通道12写入的下标是多少？';
  exercise(q,4,3,5,7);
  exercise(q.replace('通道12','通道3'),1,0,3);
  reject([q.replace('由__popc','由2+__popc'),q.replace('m，','m，最高位对应通道0，')],[4,6,2]);
  reject([q.replace('递增','递减'),q.replace('通道12','通道11'),q.replace('起始下标为0','起始下标为1'),q.replace('<<lane','<<12')],[4,3,5]);
});
test('同一条循环指令的活跃数由各轮真实执行掩码决定',()=>{
  const q='一个完整的8线程束，lane 从0到7。按循环轮次统一发射，每次循环体仅发射一条计算指令，忽略控制指令。每条循环体指令平均有多少个活跃通道？\nfor (int j=0; j<lane%3+1; ++j) { 计算操作; }';
  exercise(q,5,4,6,7);
  exercise(q.replace('lane%3+1','lane%2+1'),'6','4','8');
  reject([q.replace('每条循环体指令','仅前两轮每条循环体指令'),q.replace('统一发射','分批发射')],[5,6,7]);
  exercise(q.replace('每条循环体指令平均有多少个活跃通道','平均 SIMD 利用率是多少'),'62.5%','50%','75%');
  reject([q.replace('++j','--j'),q.replace('计算操作','break'),q.replace('忽略','计入'),q.replace('8线程束','16线程束')],[5,4,6]);
});
test('shuffle 读取当前子组的源 lane，仿射输入按该源 lane 求值',()=>{
  const q='一个完整的32线程束，所有线程都执行下列代码。通道29得到的z是多少？\nint v=3*lane+2;\nint z=__shfl_sync(0xffffffffu,v,2,8);';
  exercise(q,80,8,89,56);
  exercise(q.replace(',2,8',',3,16'),59,8,80);
  exercise(q.replace('通道29','通道12').replace('3*lane+2','lane*3-5'),25,26,29);
  reject([q.replace(',2,8',',8,8'),q.replace('通道29','通道32'),q.replace('0xffffffffu','0xffu'),q.replace('3*lane+2','3*lane+2+1'),q.replace('v,2,8','v,2,6')],[80,8,89]);
});
test('隐藏依赖延迟至少要求足量独立束，数值须有明确时间含义',()=>{
  const q='调度器每周期最多发射一条线程束指令，依赖链中的一条指令在周期 t 发射，下一条最早在周期 t+7 才可发射。各束互不依赖，切换不耗时且没有其他停顿。稳态下每个周期都发射一条指令，最少需要多少个线程束？';
  exercise(q,7,1,6,8);
  exercise(q.replace('t+7','t+3'),3,2,4);
  reject([q.replace('每个周期都发射','每两个周期发射'),q.replace('依赖链','两条独立的依赖链')],[7,4,3]);
  reject([q.replace('最多发射一条','最多发射两条'),q.replace('切换不耗时','切换耗时一周期'),q.replace('没有其他','还存在其他')],[7,8,6]);
});
test('调度就绪需同时具备操作数与可用单元',()=>{
  const q='调度器有4个驻留线程束，束内顺序发射。W0依赖尚未返回的加载，W1停在未满足的块级屏障，W2的操作数已就绪且执行单元可用，W3的执行单元正忙。当前周期能从哪个线程束发射下一条指令？';
  exercise(q,'W2','W0','W1','W3');
  exercise(q.replaceAll('W1','W4').replaceAll('W2','W1'),'W1','W0','W4','W3');
  reject([q.replace('执行单元正忙','操作数已就绪且执行单元可用'),q.replace('尚未返回','已返回'),q.replace('已就绪','未就绪')],['W2','W0','W1','W3']);
});
test('warp 宽度以题设为准，即使默认宽度对应的选项也存在',()=>{
  // 47 mod 8 is 7, not 15 as in the default 32-wide example.
  const [s,...v]=cases[1];
  assert.equal(solve(question(s.replace('CUDA','CUDA，warp内共有8个线程，'),v))?.choice,'B');
  for(const label of ['warp 16 个线程','每个 warp 分成16条lane','warp 的宽度设为16','warp 大小16','16线程的warp']){
    const q='一个 16×8 的二维线程块，'+label+'。若 threadIdx.y % 2 == 0 则执行 P，否则执行 Q。几个 warp 会发散？';
    assert.equal(solve(question(q,[4,2,0,1]))?.choice,'C',label);
  }
  const x='每个一维 block 有 128 个线程，条件为 threadIdx.x % 32 < 16，会发生发散的 warp 数有多少？';
  for(const [w,k] of [[16,'B'],[32,'A'],[64,'C']]){
    assert.equal(solve(question('warpSize='+w+'，'+x,[4,0,2]))?.choice,k);
  }
});
test('不将未经证实的缺省值和变化后的目标作为直接答案',()=>{
  for(const [i,a,b] of [
    [0,'(4,2,1)','(4,2,1) 和 (1,2,3)'],
    [14,'平均','一半的平均'],[6,'块内','全部块内'],[8,'有几个','求每个 SM 中有几个'],
    [4,'线程束长度为 16','线程束内有 32 个线程，线程束长度为 16']
  ]){
    const [s,...v]=cases[i];
    const q=question(s.replace(a,b),v);
    assert.equal(solve(q),null,q);
  }
  for(const [index,prefix,suffix] of [
    [0,'','坐标从 1 起算。'],[0,'','y 最先递增。'],[2,'','只算奇数线程。'],[4,'','lane 编号不是从 0 开始。'],
    [8,'只在第一个 warp 中考虑。',''],[8,'有两个完全相同的线程块，总计两个块。',''],
    [10,'硬件每组宽度为 8。',''],[10,'','问所有块的总量。'],[11,'','随后交换两条路径。'],
    [12,'不满足原条件时才走真分支。',''],[13,'','lane 7 在最右侧。'],
    [14,'','另加 4 条满活跃的公共指令。'],[15,'','只计算最后两条。'],[16,'','计入另外 2 条控制指令。']
  ]){
    const [stem,...options]=cases[index];
    const q=question(prefix+stem+suffix,options);
    assert.equal(solve(q),null,q);
  }
});
