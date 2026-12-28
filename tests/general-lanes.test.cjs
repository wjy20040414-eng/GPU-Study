'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {solve} = require('../Toolbox/general-lanes.cjs');
const format=(q,vals)=>'【单选】'+q+'\n'+vals.map((v,i)=>String.fromCharCode(65+i)+'. '+v).join('\n');
function check(q,expected,label=expected,others=[expected+1,expected+2]){
  for(let i=0;i<=others.length;++i){
    const vals=others.toSpliced(i,0,label);
    const result=solve(format(q,vals));
    assert.equal(result?.choice,String.fromCharCode(65+i),q);
    assert.equal(result.value,expected);
    assert.ok(result.why.length>8);
    assert.equal(result.reply,result.choice+'\n'+result.why);
  }
  assert.equal(solve(format(q,others)),null);
  assert.equal(solve(format(q,[label,...others,label])),null);
}
const hex=n=>'0x'+n.toString(16).toUpperCase();
const mask=(w,a,b,branch)=>w+' 线程 SIMT 组当前活跃掩码为 '+hex(a)+'，最低位对应 lane 0。分支谓词为真的掩码是 '+hex(b)+'。'+branch+'分支的活动掩码是多少？';
test('true and false masks, including zero',()=>{
  for(let a=0;a<64;a+=7) for(let b=0;b<64;b+=13){
    for(const [k,n] of [['真',a&b],['假',a&~b]]){
      check(mask(6,a,b,k),n,hex(n),[hex(n^1),hex(n^2)]);
    }
  }
});
const loop=(w,f)=>w+' 个线程的 SIMT 组执行循环，lane j 执行 '+f+' 次循环体，j 从 0 到 '+(w-1)+'。每轮只发射一次相同的循环体指令序列，完成的线程被屏蔽。只统计循环体，平均每次发射有多少活跃线程？';
test('mean active lanes by summing active slots per round',()=>{
  for(let w=2;w<=17;++w)for(let k=0;k<4;++k){
    const counts=Array.from({length:w},(_,i)=>i+k);
    const rounds=Array.from({length:Math.max(...counts)},(_,j)=>counts.filter(v=>v>j).length);
    check(loop(w,'j+'+k),rounds.reduce((a,b)=>a+b,0)/rounds.length);
  }
});
const simd=(w,n,a,b,c)=>w+' 线程 warp 先执行 '+c+' 条公共指令。随后 '+n+' 个线程执行 '+a+' 条指令，另外 '+(w-n)+' 个线程执行 '+b+' 条指令。两条路径串行发射，忽略分支开销，SIMD 利用率是多少？';
test('SIMD utilization from independent instruction slots',()=>{
  for(let w of [4,8,16])for(let n=1;n<w;++n){
    const active=[w,w,w,n,n,n,n,w-n];
    const v=active.reduce((a,b)=>a+b,0)/(w*active.length);
    check(simd(w,n,4,1,3),v,(100*v)+'%',['0%','100%']);
  }
});
const group=(w,parts)=>'动态 warp 形成允许下一条 PC 相同的线程重新编组，组宽为 '+w+'。'+parts.length+' 个原 warp 在分支处分别有 '+parts.join('、')+' 个线程去 X，剩余线程去 Y，X 和 Y 不同。允许紧密编组，最少需要几个执行组？';
test('group by target before rounding',()=>{
  for(let w=3;w<=13;++w)for(let i=1;i<w;i++){
    const counts=[1,i,w-1,w-i,2];
    const paths=counts.flatMap(n=>Array.from({length:w},(_,j)=>j<n?1:0));
    let v=0;
    for(const p of [0,1])for(let n=paths.filter(x=>x===p).length;n>0;n-=w)v++;
    check(group(w,counts),v);
  }
});
const ballot=(d,r,i)=>'满的 32 线程 warp 执行 __ballot_sync(0xffffffffu, lane%'+d+'=='+r+')，lane 从 0 到 31。对返回值执行 __popc，lane '+i+' 得到多少？';
test('a collective count is shared by participating lanes',()=>{
  for(let d=2;d<10;d++)for(let r=0;r<d;r++){
    const truth=Array.from({length:32},(_,j)=>j%d===r);
    check(ballot(d,r,d+1),truth.filter(Boolean).length);
  }
});
const outer=(w,d)=>w+' 线程 SIMT，外层真路径只有编号为 '+d+' 的倍数的 lane 进入，编号从 0 到 '+(w-1)+'。内层再按 lane<'+Math.floor(w/2)+' 分叉。没有线程退出，内层两路汇合但尚未与外层假路径汇合时，有多少活跃线程？';
test('inner reconvergence preserves the parent mask',()=>{
  for(let w of [9,12,19]) for(let d=2;d<6;d++){
    let count=0;
    for(let i=0;i<w;i+=d)count++;
    check(outer(w,d),count);
  }
});
const stack='SIMT 栈初始为空，分叉时依次压入汇合项和暂缓路径项，当前路径不占栈项。到达汇合点时先弹出暂缓项执行该路径，两路完成后弹出汇合项。外层先执行的路径中又分叉一次。';
test('model push and pop from an explicit empty stack',()=>{
  const items=[];
  for(let i=0;i<2;i++)items.push('join','defer');
  items.pop();
  check(stack+'内层第一条路径到汇合点并切换至内层暂缓路径时，栈中还有几项？',items.length);
  items.pop();
  check(stack+'内层两路都完成并弹出内层汇合项后，栈中还有几项？',items.length);
  for(let depth=1;depth<9;depth++){
    const events=[];
    for(let i=0;i<depth;i++)events.push('join','pending');
    events.pop();
    const prompt=stack.substring(0,stack.indexOf('外层'))+'沿首条路径连续分叉 '+depth+' 次。最内层第一条路径切换至最内层暂缓路径时，栈中剩几项？';
    check(prompt,events.length);
  }
});
test('missing data, contradictory values, unsupported semantics, invalid lane and nonunique matches',()=>{
  for(const q of [
    mask(4,21,5,'假'),mask(8,3,2,'假').replace('当前活跃','假路径'),mask(8,3,2,'真').replace('0x2','未知'),
    loop(5,'j+1').replace('到 4','到 5'),loop(5,'j-2'),loop(5,'j+1').replace('每轮只发射一次','每轮发射次数不定'),
    simd(8,3,4,1,3).replace('另外 5','另外 4'),simd(8,3,4,1,3).replace('串行','并行'),
    group(4,[3,5,1]),group(4,[3,2,1]).replace('3 个原','2 个原'),group(4,[3,2,1]).replace('去 Y','去 X'),
    ballot(6,1,34),ballot(0,0,5),ballot(6,1,3).replace('0xffffffffu','0x1u'),
    outer(12,3).replace('没有线程退出','部分线程退出'),outer(12,3).replace('尚未','已经'),
    stack.replace('初始为空','初始状态未知')+'内层第一条路径到汇合点并切换至内层暂缓路径时，栈中还有几项？'
  ])assert.equal(solve(format(q,[1,2,3,4,5,6])),null,q);
  assert.equal(solve(format(simd(8,4,1,1,1),['2/3','4/6','0'])),null);
  for(const [q,label] of [
    [group(5,[1,4]).replace('X 和 Y 不同','X 和 Y 相同'),2],
    [group(5,[1,4]).replace('允许紧密编组','禁止跨原 warp 编组'),2],
    [loop(5,'j+1').replace('从 0 到 4','从 0 至 4，实际从 1 到 5'),3],
    [outer(12,3).replace('编号为','编号不为'),4],
    [mask(8,7,5,'假').replace('0x5','0x5，另有活跃掩码为 0x1'),'0x2'],
    [mask(8,7,5,'假').replace('8 线程','warp 宽度 16，8 线程'),'0x2'],
    [ballot(6,1,3).replace('lane 3','只有 lane 3'),6],
    [simd(8,4,1,1,1).replace('公共指令','公共指令，另有若干条公共指令'),'2/3'],
  ])assert.equal(solve(format(q,[0,label,9])),null,q);
});

