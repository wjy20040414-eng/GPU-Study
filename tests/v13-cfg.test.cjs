'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {solve}=require('../Toolbox/v13-cfg.cjs');
const mc = (s, opts, multi=false) => (multi?'【多选】':'【单选】')+s+'\n'+opts.map((v,i)=>'ABCDEF'[i]+'. '+v).join('\n');
const pairs = '控制流图的入口为r，出口为t。边集为 {(r,p),(p,x),(p,y),(x,z),(y,z),(z,t)}。';
const rows = 'CFG，入口为r，出口t。后继表如下：r:{p};p:{x,y};x:z;y:z;z:t;t:∅。';
const natural = '入口为r的控制流图中，r通向p，p可到达x或y，x与y都转到z，z连向出口t。';
const loop = '已知CFG入口为0，有向边为(0,1)、(1,2)、(2,3)、(3,1)、(1,4)。';
const opts = ['r','p','x','y','z','t'];
const sets = ['{r,p,z}','{p,y,z}','{r,p}','{z,p,t}'];
const cases = [
  [pairs+'基本块z的直接支配者是哪一个？', opts, 'B'],
  [pairs+'求 IPDOM(p)。', opts, 'E'],
  [pairs+'求 Dom(z)。', sets, 'A'],
  [pairs+'求 PDom(p) 的集合。', sets, 'D'],
  [pairs+'哪些节点严格支配z？', opts, 'AB',true],
  [pairs+'哪些节点被p严格支配？', opts,'CDEF',true],
  [pairs+'被z直接后支配的节点有哪些？', opts,'BCD',true],
  [pairs+'x的严格后支配集合为？', ['{z,t}','{x,z,t}','{p,z}'],'A'],
  [pairs+'支配z的节点共有几个？', ['2','3','4'],'B'],
  [pairs+'z是否直接后支配p？',['是','否'],'A'],
  [pairs+'p是z的直接后支配者吗？',['是','否'],'B'],
  [pairs+'z的直接前驱集合是？',['{x,y}','{p,x}','{z,t}'],'A'],
  [rows+'p的后继节点有哪些？',opts,'CD',true],
  [rows+'图中共有多少条有向边？',['4','5','6'],'C'],
  [rows+'p的立即后支配点为？',opts,'E'],
  [natural+'z的直接支配点为？',opts,'B'],
  ['CFG入口是S。S分支到L和R，L、R均流入J，J通往E。谁是S的直接后支配者？',['L','R','J','E'],'C'],
  ['已知控制流图的后继关系为 Succ(0)={1,2}，Succ(1)={3}，Succ(2)={3}，Succ(3)={}。求idom(3)。',['0','1','2'],'A'],
  [loop+'下列哪条边是回边？',['(1,2)','(2,3)','(3,1)'],'C'],
  [loop+'边(2,3)是否为回边？',['是','否'],'B'],
  [loop+'回边(3,1)构成的自然循环包含哪些节点？',['0','1','2','3','4'],'BCD',true],
  [loop+'由3→1形成的自然循环包含几个基本块？',['1','2','3'],'C'],
  ['【公共条件】'+pairs+'【本题】求结点z的IDOM。', opts,'B'],
  ['CFG，边集={(S,H),(H,H),(H,E)}。求图中回边的条数。',['0','1','2'],'B'],
  ['CFG，边(0,1),(0,2),(1,3),(2,3),(2,4)。求ipdom(0)。',['1','3','统一出口'],'C'],
];
for(const [s,o,k,m] of cases) test(s,()=>{
  const answer = solve(mc(s,o,m));
  assert.equal(answer?.choice,k,s);
  assert.ok(answer.kind && answer.explanation.length>8);
});
test('不覆盖旧解析已可作答的题',()=>{
  assert.equal(solve(mc('CFG入口r，边为r→p，p→t。t的直接支配者是谁？',opts)),null);
});
test('拒绝补条件、错误方向、未定义、歧义及多问',()=>{
  const bad = [
    pairs+'哪些节点不支配z？',pairs+'下列哪一项不是z的直接支配者？',
    pairs+'若增加边(r,z)，z的直接支配点为？',pairs+'z和p的直接支配点分别是？',
    pairs+'r的直接支配点为？',pairs+'t的直接后支配点为？',
    pairs+'求z的支配边界。',pairs+'求未出现的节点w的支配集合。',
    pairs+'自然循环(x,z)包含多少节点？',loop+'若按深度优先搜索，回边有哪些？',
    'CFG边集为(r,x),(r,z),(p,y)。求idom(x)。',
    'CFG入口r，入口p，边集为(r,p),(p,x)。求idom(x)。',
    'CFG入口为r，边集为(r,p),(p,r)。求ipdom(r)。',
    'CFG入口为r，边集为(r,p),(p,x),(r,?)。求idom(x)。',
    'CFG入口为r，后继表r:p;p:x;p:z。求idom(x)。',
    'CFG后继表r:p;p:x;x:∅;z:∅。求idom(x)。',
    'CFG入口为r，边集为(r,p),(p,x)，另有未列出的边。求idom(x)。',
    'CFG入口为r，边集为(r,p),(p,x)。求idom(x)，并求p的后继。',
    'CFG入口为r，边集为(r,p),(p,x)。求idom(x)？求idom(p)？',
    'CFG如图所示。求idom(x)？',
  ];
  for(const q of bad) assert.equal(solve(mc(q,opts)),null,q);
  assert.equal(solve(mc(pairs+'求idom(z)。',['p','p','z'])),null);
  assert.equal(solve(mc(pairs+'求Dom(z)。',['{r,p,z}','{p,z,r}'])),null);
});
test('复用输入适配全角、后继行、非标准问法和拒绝补全',()=>{
  const pass=[
    ['控制流图，入口为S，S的后继为A、B，A的后继为J，B的后继为J，J的后继为T。请问S的立即后支配者是哪一个？',['S','J','T'],'B'],
    ['控制流图后继表：S:A,B;A:J;B:J;J:T;T:无。求IDOM(J)。',['S','J','T'],'A'],
    ['CFG后继表：S:{A,B};A:{J};B:{J};J:{}。请问哪个节点直接支配J？',['S','J','B'],'A'],
    ['CFG后继表：S:{A,B};A:{J};B:{J};J:{}。请问J被哪些节点直接支配？',['S','J','B'],'A'],
    ['控制流图，边集为（S，A），（A，B），（B，T），则B的直接支配者是？',['S','A','B'],'B'],
    [pairs+'p所支配的节点有多少个？',['4','5','6'],'B'],
    [pairs+'z的支配者有几个？',['2','3','5'],'B'],
    [pairs+'p的后支配节点有哪些？',opts,'BEF',true],
    [pairs+'S是否支配z？',['是','否'],undefined],
  ];
  for(const [s,o,k,m] of pass)assert.equal(solve(mc(s,o,m))?.choice,k,s);
  for(const s of [pairs+'p支配？',pairs+'z的支配节点是p吗？',pairs+'p和z的共同支配点是什么？',pairs+'反转所有边后，z的直接支配者为？'])
    assert.equal(solve(s),null,s);
});

const numbered = (s,o) => mc(s,o).replace('【单选】','【单选题】');
const nested='控制流图有唯一入口 S 和唯一出口 T，全部有向边为 S→H、H→P、H→T、P→Q、Q→P、P→U、U→V、V→H。';
test('各回边独立计算，按提问顺序返回嵌套循环大小',()=>{
  const opts=['3,4','5,2','2,5','2,4'];
  for(const [ask,k] of [
    ['按回边确定自然循环，分别求出 Q→P 和 V→H 对应的自然循环。两个循环的结点数依次是多少？','C'],
    ['回边 V→H、Q→P 对应的自然循环分别包含多少个节点？','B'],
    ['由 (Q,P) 与 (V,H) 形成的自然循环中，基本块数量依次为？','C'],
  ])assert.equal(solve(numbered(nested+ask,opts))?.choice,k,ask);
  assert.equal(solve(numbered('CFG边集为(S,A),(A,A),(A,T),(A,U),(U,A)。回边A→A和U→A的自然循环大小分别为？',['(1,2)','(2,1)']))?.choice,'A');
  for(const q of ['回边H→P和Q→P对应的自然循环各有几个节点？','回边Q→P和V→H对应的自然循环节点数之和是多少？','回边Q→P和V→H的自然循环共有多少个不同节点？','若删去Q→P，回边Q→P和V→H的自然循环大小分别为？'])
    assert.equal(solve(numbered(nested+q,opts)),null,q);
});
test('按顺序匹配成对的支配点，不把两个值视作集合',()=>{
  assert.equal(solve(numbered(pairs+'x和t的直接支配点分别是谁？',['z,p','p,z','p,p']))?.choice,'B');
  assert.equal(solve(numbered(pairs+'x和y的直接后支配点依次是什么？',['z,t','z,z','p,p']))?.choice,'B');
  assert.equal(solve(numbered(pairs+'x和t的直接支配点分别是谁？',['p,z','(p,z)'])),null);
});
const serial='主机向GPU传输30 MB，带宽15 GB/s。核函数执行1.25 ms后回传4 MB，回传带宽为5 GB/s。全程串行，忽略固定开销，按1 GB=1000 MB计算。端到端耗时是多少？';
test('分段换算字节和时间，包含计算时间且不混用两个方向的带宽',()=>{
  const examples=[
    [serial,['3.25 ms','4050 μs','4.5 ms'],'B'],
    ['H2D拷贝16 MiB，速率8 GiB/s，kernel耗时500 μs，D2H拷贝8 MiB，速率4 GiB/s。无重叠，总用时多少毫秒？',['4.40625','4.5','4.90625'],'A'],
    ['上传10 MB，计算用时0.5 ms，下载5 MB。双向带宽均为10 GB/s，全程串行。总耗时是多少？',['1.5毫秒','3毫秒','2毫秒'],'C'],
    [serial.replace('30 MB','45 MB').replace('15 GB/s','10 GB/s'),['6.55 ms','6.1 ms','5.55 ms'],'A'],
  ];
  for(const [s,o,k] of examples)assert.equal(solve(numbered(s,o))?.choice,k,s);
  for(const bad of [serial.replace('全程串行','可部分重叠'),serial.replace('全程串行',''),serial.replace('回传带宽为5 GB/s',''),serial.replace('GB/s','Gb/s'),serial.replace('端到端耗时','两次传输的耗时'),serial.replace('执行1.25 ms','执行1.25 ms并同步0.25 ms'),serial.replace('忽略固定开销','需考虑启动开销')])
    assert.equal(solve(numbered(bad,['4.05 ms','5 ms'])),null,bad);
  assert.equal(solve(numbered(serial,['4.05 ms','4050 μs'])),null);
});
const reg='一个SM具有32768个32位寄存器，最多驻留32个线程束和8个线程块。每束32个线程，每块128个线程，每个线程使用33个寄存器。寄存器按线程束分配，每束向上取整到256的整数倍。其余资源充足，线程束占用率是多少？';
const dynamic='某流多处理器可同时驻留至多48个线程束、12个线程块，拥有72 KiB可用共享内存。每块96线程，线程束大小为32。各线程块使用3 KiB静态共享内存，其余资源充足，不计分配取整。理论占用率要至少达到62.5%，每块能申请的动态共享内存最大为多少？';
test('按束或整块分配寄存器，比较驻留上限',()=>{
  const p=['62.5%','75%','87.5%','100%'];
  for(const [s,k] of [
    [reg,'B'],
    [reg.replace('按线程束','按线程块').replace('每束向上','每块向上'),'C'],
    [reg.replace('33个寄存器','25个寄存器'),'D'],
    [reg.replace('8个线程块','5个线程块'),'A'],
    [reg.replace('每束32个线程','每束16个线程').replace('32个线程束','64个线程束'),'A'],
  ])assert.equal(solve(numbered(s,p))?.choice,k,s);
});
test('反推占用率下限，先求需要的完整驻留块数，再扣静态内存或考虑寄存器粒度',()=>{
  const check=[
    [dynamic,['4 KiB','4.2 KiB','4300 B'],'C'],
    [dynamic.replace('62.5%','75%'),['3 KiB','4 KiB','6 KiB'],'A'],
    [dynamic.replace('不计分配取整','每块共享内存向上取整到2 KiB的整数倍'),['2 KiB','3 KiB','4 KiB'],'B'],
    [reg.replace('每个线程使用33个寄存器。','').replace('线程束占用率是多少','要使线程束占用率不低于75%，每线程最多可使用多少个寄存器'),['42','41','40'],'C'],
  ];
  for(const [s,o,k] of check)assert.equal(solve(numbered(s,o))?.choice,k,s);
});
test('拒绝资源条件冲突、取整不明、错误目标和容量不足',()=>{
  for(const s of [reg.replace('每束32个线程，',''),reg.replace('256','某个数'),reg.replace('向上','向下'),reg.replace('按线程束','按线程块'),reg.replace('每束32个线程','每束32个线程，每束16个线程'),reg.replace('占用率','利用率'),reg.replace('其余资源充足','另有共享内存限制'),dynamic.replace('12个线程块','8个线程块'),dynamic.replace('至少达到','恰好为'),dynamic.replace('3 KiB静态','未知的静态'),dynamic.replace('62.5%','125%')])
    assert.equal(solve(numbered(s,['75%','4300 B','4 KiB'])),null,s);
});
test('短问法、不同容量与非整除的目标束数',()=>{
  const short='SM寄存器数=49152，最多64束、16块，每块128线程，每束32线程，每线程用45个寄存器，按束分配，粒度256。理论占用率？';
  const inverse='SM最大驻留40个warp和12个block，warp大小32，每block128线程，共80 KiB共享内存，每块静态共享内存2 KiB，其他资源充足。若占用率至少65%，每块动态共享内存上限是多少字节？';
  const table=[
    [short,['37.5%','50%','62.5%'],'B'],
    [inverse,['9654','8192','9830'],'A'],
    [reg.replace('寄存器按线程束分配，每束向上取整到256的整数倍','以线程束为单位分配寄存器，分配粒度为256个寄存器'),['50%','62.5%','75%'],'C'],
    [reg.replace('每个线程使用33个寄存器。','').replace('线程束占用率是多少','为使线程束占用率至少达到76%，每线程寄存器使用上限是多少'),['34','32','40'],'B'],
  ];
  for(const [s,o,k] of table)assert.equal(solve(numbered(s,o))?.choice,k,s);
});
test('限定目标和条件，不能以每线程值替代每块或用端到端替代单方向',()=>{
  for(const s of [
    reg.replace('每个线程使用33个寄存器。','').replace('线程束占用率是多少','要达到75%的占用率，每块最多可使用多少寄存器'),
    reg.replace('线程束占用率是多少','SM的线程束占用率不是多少'),
    reg.replace('每束向上取整到256的整数倍','每束按粒度向上取整'),
    dynamic.replace('每块能申请','全SM能申请'),
    serial.replace('端到端耗时','总传输耗时'),
    serial.replace('全程串行','传输与计算串行，另含一次拷贝'),
    serial.replace('端到端耗时','只计传输的端到端耗时'),
    serial.replace('全程串行','传输与计算不完全串行'),
    serial.replace('30 MB','−30 MB'),
  ]) assert.equal(solve(s),null,s);
});
test('改变资源上限与粒度后，用枚举所有可行驻留块数独立核验',()=>{
  for(const width of [8,16,32])for(const gran of [64,128,256])for(const warp of [false,true])for(let i=0;i<8;i++){
    const hw=48,group=2+i%3,regCount=27+i*3,capacity=24576,threads=group*width;
    const cost=warp?Math.ceil(regCount*width/gran)*gran*group:Math.ceil(regCount*threads/gran)*gran;
    const blocks=Array.from({length:13},(_,j)=>j).filter(j=>j*group<=hw&&j*cost<=capacity).at(-1);
    const expected=blocks*group/hw*100;
    const stem='SM共有'+capacity+'个寄存器，最多驻留'+hw+'个线程束、12个线程块。每束'+width+'线程，每块'+threads+'线程，每线程用'+regCount+'个寄存器。按线程'+(warp?'束':'块')+'分配寄存器，分配粒度为'+gran+'。其他资源充足，求理论占用率。';
    assert.equal(solve(numbered(stem,['0%',expected+'%']))?.choice,'B',stem);
  }
});
test('带宽先列或把计算时间放在最后，仍须能唯一配对传输方向和速率',()=>{
  const o=['2.7 ms','3.7 ms','4.2 ms'];
  for(const s of [
    'H2D传输12 MB，带宽8 GB/s，D2H传输5 MB，带宽10 GB/s。内核耗时1.7 ms。按顺序执行，总时间为？',
    '先以8 GB/s上传12 MB，核函数运行1.7 ms，再以10 GB/s回传5 MB。三者不重叠，总用时多少？',
  ])assert.equal(solve(numbered(s,o))?.choice,'B',s);
  for(const s of [
    'H2D传输12 MB、D2H传输5 MB。带宽8 GB/s和10 GB/s。内核耗时1.7 ms。按顺序执行，总时间为？',
    'H2D传输12 MB，带宽8 GB/s。内核耗时1.7 ms。D2H传输5 MB，带宽10 GB/s。串行，总时间为？还需求速率。',
  ])assert.equal(solve(numbered(s,o)),null,s);
});
test('按每束粒度的等价表述以及分配资源不一致时拒答',()=>{
  const variants=['每束按256个寄存器的粒度向上取整','每束以256个寄存器为单位向上取整','每束分配量向上舍入至256的倍数'];
  for(const v of variants){
    const s=reg.replace('每束向上取整到256的整数倍',v);
    assert.equal(solve(numbered(s,['75%','87.5%']))?.choice,'A',v);
  }
  assert.equal(solve(reg.replace('每束向上取整到256的整数倍','每束按256的整数倍向上取整，另按每块1024个寄存器为单位重新分配')),null);
  assert.equal(solve(reg.replace('每束向上取整到256的整数倍','每束向上取整到256的整数倍，另外预留2048个寄存器')),null);
});
