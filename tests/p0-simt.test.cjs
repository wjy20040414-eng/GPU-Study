'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {solve}=require('../Toolbox/router.cjs');
const mc=(q,o,m=false)=>'【'+(m?'多':'单')+'选】'+q+'\n'+o.map((v,i)=>'ABCDEF'[i]+'. '+v).join('\n');

const hdr='束宽为 8，初始全活跃，lane 0 在左。';
const branch='A: if (lane < 6) { B: if ((lane % 2)==0) { C: op; } else { D: op; } E: op; } else { F: op; } G: op;';
const ask=(s,q)=>'【公共条件】'+hdr+'\n'+s+'\n【本题】'+q;
test('PC 点的父路径、假支和重汇合',()=>{
 for(const [pc,bits] of Object.entries({A:'11111111',B:'11111100',C:'10101000',D:'01010100',E:'11111100',F:'00000011',G:'11111111'})){
  const r=solve(ask(branch,'执行 PC = '+pc+' 时活跃掩码是什么？'));
  a.equal(r?.value,bits,pc);a.match(r.why,/lane/i);
  a.equal(solve(ask(branch,'PC='+pc+' 时的活跃掩码？').replace('在左','在右'))?.value,[...bits].reverse().join(''));
 }
 a.equal(solve(ask(branch,'有几个不同的分支 PC 会发生发散？'))?.value,'2');
 a.equal(solve(ask(branch,'PC = D 时活跃线程有几个？'))?.value,'3');
 a.equal(solve(ask(branch,'PC = C 时活跃的是哪些 lane？\nA. 0\nB. 1\nC. 2\nD. 4'))?.choice,'ACD');
 a.equal(solve(ask(branch,'先真分支后假分支，只计待执行路径和汇合标记，初始栈为空，最大栈深是多少？'))?.value,'4');
});
test('栈模拟排除提前返回，表达式使用给定参数和位运算',()=>{
 const code='N=5，A: if (lane >= N) { B: return; } C: if ((lane & 1) != 0 || lane == 4) { D: op; } E: op;';
 a.equal(solve(ask(code,'PC=D 的活跃掩码？'))?.value,'01011000');
 a.equal(solve(ask(code,'PC=E 的活跃掩码？'))?.value,'11111000');
 a.equal(solve(ask(code,'PC=A 的真分支掩码？'))?.value,'00000111');
});
test('有界循环、多次执行的 PC、break 与 continue',()=>{
 const code='A: for(int i=0;i<lane;++i){ B: if(i==2 && lane<6){continue;} C: if(i==3 && lane==5){break;} D: op; } E: op;';
 a.equal(solve(ask(code,'第3次执行PC=D时的活跃掩码？'))?.value,'00000011');
 a.equal(solve(ask(code,'第4次执行PC=D时的活跃掩码？'))?.value,'00001011');
 a.equal(solve(ask(code,'第5次执行PC=D时的活跃掩码？'))?.value,'00000011');
 a.equal(solve(ask(code,'PC=E 时的活跃掩码？'))?.value,'11111111');
 a.equal(solve(ask(code,'PC=D时活跃掩码？')),null);
});
test('给定发射次数时的槽位、动态重组与循环',()=>{
 a.equal(solve('束宽8，某 warp 依次发射三条指令，活跃线程数为 8、6、4。SIMD 利用率是多少？')?.value,'75');
 a.equal(solve('束宽为8。路径 P 和 Q 分别有 11、5 个活跃线程。允许跨原 warp 任意重组，同一个新 warp 只能含同一路径的线程，最少形成几束？')?.value,'3');
 a.equal(solve('束宽 16，DWF 按路径重组，各路径分别有 0、1、17、31 个活跃线程。重组后最少需要多少个 warp？')?.value,'5');
 a.equal(solve('8 个 lane 从 0 编号，分别执行 lane 次循环。所有线程从同一入口进入，循环体第 4 次执行时有几个 lane 活跃？')?.value,'4');
 a.equal(solve('束宽 16，初始全活跃，lane 0 在左。若 lane<12 且 lane%3==1，真分支的掩码是多少？')?.value,'0100100100100000');
 a.equal(solve(ask('A: if(lane<2){B: op;}else{C: op;} D: op;','每个标号计一条发射指令，SIMD利用率是多少？'))?.value,'75');
});
test('缺方向、未绑定变量、未知代码和不可控循环应放弃计算',()=>{
 for(const code of ['A: if (lane < X) {B: op;}','A: if(lane<3){B: arbitrary();}','A: if(lane%0==0){B: op;}','A: while(1){B: op;}','A: for(int j=0;j<10000000;j++){B: op;}','A: if (lane<6){B: op;} B: op;','A: if(lane++<3){B: op;}','A: if (lane<6){B: op;} trailing text','A: if (lane!=5){lane=3;B: op;}'])a.equal(solve(ask(code,'PC=B 的活跃掩码是多少？')),null,code);
 a.equal(solve(ask(branch,'PC=D 的活跃掩码？').replace('lane 0 在左','位序未知')),null);
 a.equal(solve(ask(branch,'PC=D 的活跃掩码？').replace('束宽为 8','束宽为 0')),null);
 a.equal(solve('束宽8，DWF 每束限两条路径，各路径分别有 4、6 个活跃线程。最少需要多少个 warp？'),null);
});
test('72 组不同宽度和阈值，逐线程对照嵌套分支掩码',()=>{
 for(let j=0;j<72;j++){
  const w=[4,8,16,32][j%4],t=2+j%(w-1),m=2+j%5;
  const q=ask('A: if (lane < '+t+'){ B: if(lane%'+m+'==1){C: op;} else {D: op;} } E: op;','PC=D 时活跃掩码是什么？').replace('束宽为 8','束宽为 '+w);
  const expected=Array.from({length:w},(_,i)=>Number(i<t&&i%m!==1)).join('');
  a.equal(solve(q)?.value,expected,q);
 }
});
