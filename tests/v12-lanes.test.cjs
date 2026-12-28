'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const solve=q=>require('../Toolbox/v12-lanes.cjs').solve(q);
const input=(q,v)=>'【单选】'+q+'\n'+v.map((s,i)=>'ABCDEF'[i]+'. '+s).join('\n');
function expect(q,correct,...others){
  for(let n=0;n<=others.length;n++){
    const r=solve(input(q,others.toSpliced(n,0,correct)));
    assert.equal(r?.choice,'ABCDEF'[n],q);
    assert.ok(r.explanation.length>10);
  }
  assert.equal(solve(input(q,[correct,...others,correct])),null);
  assert.equal(solve(input(q,others)),null);
}
const layer='gridDim=(5,3,2)，blockDim=(8,4,2)，只统计 blockIdx.y=2 这一层，一共启动了多少个线程？';
const loc='在维度为(10,6,3)的线程块里，threadIdx=(3,4,2) 的线程属于块内哪个 warp，位于哪条 lane？warp大小为32。';
const mixed='一维线程块含100个线程，令 t=threadIdx.x。执行 if(t>=8 && t<99) f(); else g(); 时，有多少个 warp 发散？warp 宽度 32。';
const comp='一维线程块含64个线程，warp大小为16。以下判断条件中哪项不会造成块内任何warp发散？设 t=threadIdx.x。';
const mask='最低位对应lane 0。warp当前活跃掩码为0xF0F0，分支条件为(lane & 3) == 2。进入假分支的掩码是多少？';
const ballot='完整的32线程warp共同执行以下语句，lane 18上的变量 n 等于多少？unsigned m=__ballot_sync(0xffffffffu,lane<5 || lane>=29);int n=__popc(m);';
const seq='一个16线程warp中，4个线程走含6条指令的路径，其余12个线程走含2条指令的路径。两条路径依次发射，忽略分支开销，利用率是多少？';
const loop='一个warp的16个线程分别执行循环。前8个线程各执行1轮，后8个各执行3轮。每轮循环体相同，按最长线程所需轮数发射。平均lane利用率为多少？';
const regroup='3个完整warp，每个warp各有5个线程去X，11个线程去Y。允许跨warp任意重组，每组最多16个线程且只能执行一条路径。合计最少需要多少组？';
test('explicit, non-standard warp widths override implicit CUDA defaults',()=>{
  const blocks=w=>'CUDA blockDim=(16,8)，'+w+'，块内共有多少个warp？';
  for(const desc of ['warp=16','warp宽16','每个warp有16个线程','warpSize=16','warp一共16个线程','warp 长度为16','warp宽度设置为16','16个线程组成一个warp','16个线程构成一个warp','每个warp包含16条lane','warp宽度取16'])
    expect(blocks(desc),8,2,4);
  for(const desc of ['warp=64','warp长度64','warp 的大小为 64','每个线程束含64个线程','每个warp由64个线程组成','64个线程组成一个warp'])
    expect(blocks(desc),2,4,8);
  assert.equal(solve(input(blocks('warp=16，warp宽度为32'),[2,4,8])),null);
  expect('CUDA blockDim=(12,4),threadIdx=(2,3)，warp=16，块内warp编号是多少？',2,1,6);
  expect('一维线程块含128个线程，warp=16，执行 if(threadIdx.x%32<16) f(); else g();，多少个warp发生发散？',0,4,8);
  expect('一维线程块含128个线程，warp=64，执行 if(threadIdx.x%32<16) f(); else g();，多少个warp发生发散？',2,4,8);
});
test('do not count divergent warps when the question asks for the complement',()=>{
  for(const phrase of ['未发散','没发生发散','未出现分支发散','内部没有发散','不会出现分支发散','没有发生发散','不是发散的','不发生发散','均无分支发散','均匀执行没有发生发散']){
    const q='一维线程块含128个线程，warp大小为32，执行if(threadIdx.x<17) f(); else g();，有多少个warp'+phrase+'？';
    assert.equal(solve(input(q,[1,2,3,4])),null,q);
  }
  assert.equal(solve(input(comp.replace('不会造成块内任何warp发散','不会造成块内所有warp发散'),['t%2==0','t<3','t<32'])),null);
});
test('alternative question phrasings and explicit mask order',()=>{
  expect('CUDA blockDim=(12,4),threadIdx=(2,3)，所属的块内warp编号是多少？编号从0开始。',1,2,6);
  expect('CUDA blockDim=(12,4),threadIdx=(2,3)，所属的lane编号是多少？编号从0开始。',6,2,1);
  expect('一个一维block共计128个线程，warp大小为32。执行if (threadIdx.x<49) 时，多少个warp发生分支发散？',1,2,3);
  expect('8线程warp，规定lane 0对应最低位，当前活跃掩码为 0b10101010。执行 if (lane%4==1) 时，真分支的掩码为？','0b00100010','0b10001000','0b10101010');
  expect('一个 32 线程 warp，当前活跃掩码为 0x0000F00F，共有几个活跃线程？',8,16,20);
  expect('32线程warp 中，前12个线程走含有4条指令的分支，剩余的线程执行6条指令。两路串行发射，不计分支开销，SIMD利用率是多少？','52.5%','50%','62.5%');
});
test('decline offset aliases, wrong query scope, unit errors and ambiguous widths',()=>{
  assert.equal(solve(input(mixed.replace('threadIdx.x','threadIdx.x+1'),[2,3,4])),null);
  assert.equal(solve(input(mixed.replace('多少个 warp','多少个 warp 不'),[2,3,4])),null);
  assert.equal(solve(input(layer,['640个warp','640组','640个线程'])),null);
  assert.equal(solve(input(mask.replace('0xF0F0','0xF0F0，warp 大小为8'),['0xB0B0','0x4040'])),null);
  assert.equal(solve(input(seq.replace('利用率','加权向量利用率'),['37.5%','50%'])),null);
});
test('inner join restores parent range and rejects alternative reconvergence targets',()=>{
  const parent='在SIMT栈模型中，一个warp当前只有lane 6～22活跃。遇到内层if-else后，6～10走真分支，其余活跃线程走假分支。两条路径均无提前退出。在内层分支的重汇合点，哪组lane活跃？';
  expect(parent,'6～22','6～10','0～31');
  expect(parent.replace('哪组lane活跃','有多少个活跃线程'),17,23,5);
  for(const q of [parent.replace('均无','存在'),parent.replace('内层分支','外层分支'),parent.replace('6～10','1～10')])
    assert.equal(solve(input(q,['6～22','6～10','0～31'])),null);
});
test('work distribution and incomplete groups',()=>{
  expect('CUDA blockDim=(18,5)，块内共有多少个warp？',3,2,4);
  expect('CUDA blockDim=(18,5)，块内最后一个warp中有多少个线程？',26,6,32);
  expect('CUDA blockDim=(16,6)，最后一个warp中有多少个线程？',32,0,16);
  for(const q of ['CUDA blockDim=(18,5)，最后一个warp中有多少个有效线程？','CUDA blockDim=(18,5)，每个SM最多驻留多少个warp？'])
    assert.equal(solve(input(q,[3,26,32])),null);
});
test('reject a second transformation, negated target, unsupported warp sizes and branch offsets',()=>{
  for(const q of [ballot.replace('n 等于','n 的两倍等于'),ballot.replace('int n','m=0; int n'),ballot.replace('popc(m);','popc(m); n = 0;')])assert.equal(solve(input(q,[8,0,1])),null);
  for(const q of [mixed.replace('令 t=threadIdx.x','令 tid=blockDim.x*blockIdx.x+threadIdx.x').replace('(t>=','(tid>=').replace(' t<',' tid<'),mixed.replace('32。','32。另一个线程块有40个线程，也一并统计。')])assert.equal(solve(input(q,[1,2,3])),null);
});
test('block slice and x-major warp coordinates',()=>{
  expect(layer,640,320,1920);
  expect(loc,'warp 5，lane 3','warp 5，lane 2','warp 3，lane 5');
  expect('blockDim=(16,8)，threadIdx=(2,5) 对应的块内线性线程编号是多少？',82,21,38);
});
test('a divergent warp must have active threads in both arms',()=>{
  expect(mixed,2,1,4);
  expect(mixed.replace('99','96'),1,2,3);
  expect(comp,'(t / 16) % 2 == 1','t < 22','t%2==0');
});
test('restrict true and false masks to incoming lanes, including bit 31',()=>{
  expect(mask,'0xB0B0','0x4040','0x4444');
  expect(mask.replace('0xF0F0','0xffffffff').replace('== 2','== 3').replace('假','真'),'0x88888888','0x77777777','0xFF');
  expect(ballot,8,5,29);
});
test('account for total issued slots and independent group ceilings',()=>{
  expect(seq,'37.5%','50%','75%');
  expect(loop,'2/3','1/3','3/4');
  expect(regroup,4,3,5);
});
test('reject unsupported and ambiguous semantics',()=>{
  for(const q of [layer.replace('y=2','y=3'),layer.replace('启动了','有有效的'),mixed.replace('&&','?'),mixed.replace('100','1000000'),mixed.replace('令 t','令 p'),mixed+'warp大小为16',ballot.replace('18','32'),ballot.replace('0xffffffff','0x0000ffff'),ballot.replace('m);','m)+1;'),regroup.replace('允许','禁止')]){
    assert.equal(solve(input(q,[1,2,4,8,640])),null,q);
  }
  assert.equal(solve(input(mask.replace('最低位','最高位'),['0xB0B0','0x4040'])),null);
  for(const q of [seq.replace('12个','11个'),seq.replace('依次','并行'),seq.replace('忽略','计入'),loop.replace('后8','后9')])
    assert.equal(solve(input(q,['37.5%','2/3'])),null,q);
  assert.equal(solve(input(comp,['t<10','(t / 16)%2==0','f(t)'])),null);
});
