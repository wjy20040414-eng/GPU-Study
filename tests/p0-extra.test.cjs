'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {solve}=require('../Toolbox/router.cjs');
const mc=(q,o,m=false)=>'【'+(m?'多':'单')+'选】'+q+'\n'+o.map((v,i)=>'ABCDEF'[i]+'. '+v).join('\n');

const {answer}=require('../Toolbox/gateway.cjs');
const graph='CFG 入口 S，S→V，V→{W,X}，W→J，X→J，J→T。';
test('被动语态的后支配方向',()=>{
 a.equal(solve(graph+'哪些节点被 J 直接后支配？')?.value,'V、W、X');
 a.equal(solve(graph+'V 被哪个节点直接后支配？')?.value,'J');
 a.equal(solve(graph+'被 J 严格后支配的节点有哪些？')?.value,'S、V、W、X');
});
test('线程号偏移和掩码中的 1 或 0 分开处理',()=>{
 const input='【材料】束宽为8，初始全活跃，lane 0 在左，线程号从 8 开始。int idx=threadIdx.x; A: if(idx<13){B: op;} C: op;【本题】';
 a.equal(solve(input+'PC=B 时的活跃掩码是什么？')?.value,'11111000');
 a.equal(solve(input+'PC=B 时的非活跃线程有几个？')?.value,'3');
 a.equal(solve(input+'PC=B 的掩码有几位为 1？')?.value,'5');
 a.equal(solve(input+'PC=B 的掩码中有多少个 0？')?.value,'3');
 a.equal(solve(input+'PC=B 和 PC=C 时的活跃掩码分别是什么？'),null);
 a.equal(solve(input.replace('8 开始','8 开始，线程号从 12 开始')+'PC=B 的掩码？'),null);
});
test('帮助给出文字输入范例和下标提示',()=>{
 const r=require('../Toolbox/messages.cjs').parse({messages:[{role:'user',content:'帮助'}]});
 a.match(r.notice,/S→A/);a.match(r.notice,/lane 0/);a.match(r.notice,/下标/);
});
test('支配的主语和宾语互换时按不同方向查询',()=>{
 a.equal(solve(graph+'V 严格支配哪些节点？')?.value,'W、X、J、T');
 a.equal(solve(graph+'J 直接后支配哪些节点？')?.value,'V、W、X');
 a.equal(solve(graph+'哪些节点严格支配 J？')?.value,'S、V');
 a.equal(solve(graph+'V 严格支配的节点有几个？')?.value,'4');
 a.equal(solve(graph+'J 是否支配 W？')?.value,'否');
 a.equal(solve(graph+'W→V 是否是回边？')?.value,'否');
});
test('代码的显式别名、本题阈值和二义性',()=>{
 const mk=(code,q)=>'【材料】束宽为8，初始全活跃，lane 0 在左。N=5，'+code+'【本题】'+q+'执行 PC=B 时的活跃掩码？';
 const base='A: if(lane<N){B: op;} C: op;';
 a.equal(solve(mk(base,'若N=3，'))?.value,'11100000');
 a.equal(solve(mk('int index=threadIdx.x; '+base.replace('lane','index'),'若N=4，'))?.value,'11110000');
 a.equal(solve(mk('int idx=lane; '+base.replace('lane','idx'),''))?.value,'11111000');
 for(const q of ['若N=3或N=5，','若N=3.4，','若N=2+3，','若N=K，'])a.equal(solve(mk(base,q)),null,q);
 a.equal(solve(mk('int idx=lane+1; '+base.replace('lane','idx'),'')),null);
});
test('矩阵乘法不能把 B×A 当成 A×B，也不猜转置',()=>{
 const s='矩阵乘法 A=[[1,2],[2,1]]，B=[[1,1],[0,2]]，';
 for(const op of ['B×A','B*A','A的转置×B','B·A'])a.equal(solve(s+'C='+op+'，C[0,1]等于多少？'),null,op);
});
test('80 组不同形状的矩阵，独立按列求对应位置',()=>{
 const arr=(m,n,f)=>Array.from({length:m},(_,i)=>Array.from({length:n},(_,j)=>f(i,j)));
 for(let h=0;h<80;h++){
  const m=1+h%4,n=1+h%5,k=1+h%7,r=h%m,c=(h+3)%n;
  const A=arr(m,k,(i,j)=>(h+3*i+j)%11-5),B=arr(k,n,(i,j)=>(h+i+4*j)%9-4);
  const q='矩阵乘法 C=A×B，A='+JSON.stringify(A)+'，B='+JSON.stringify(B)+'，C['+r+','+c+']等于多少？';
  const want=B.map(row=>row[c]).reduce((v,b,j)=>v+b*A[r][j],0);
  a.equal(Number(solve(q)?.value),want,q);
 }
});
test('90 组一维卷积，用显式补零数组和独立窗口验证',()=>{
 for(let h=0;h<90;h++){
  const N=Array.from({length:h%7+5},(_,i)=>(i*5+h)%11-3);
  const M=[1,-1,h%7-2],flip=h%2===1;
  const mode=['valid','same','full'][h%3],zeros=Array(h%3).fill(0),pad=zeros.concat(N,zeros),idx=h%(pad.length-2);
  const q='一维卷积 N=['+N+']，M=['+M+']，'+mode+'，'+(flip?'':'不')+'翻转卷积核，P['+idx+']等于多少？';
  const want=pad.slice(idx,idx+3).reduce((v,x,i)=>v+x*M[flip?2-i:i],0);
  a.equal(Number(solve(q)?.value),want,q);
 }
});
test('盲测入口直接返回计算结果，无需调用模型',async t=>{
 let calls=0;
 t.mock.method(global,'fetch',async()=>{calls++;throw Error('Unexpected model request');});
 for(const [q,key] of [
  [mc('一维输入 N=[1,2,5,4]，卷积核 M=[3,1,2]，不翻转卷积核，计算有效卷积，输出下标从0开始，P[1]等于多少？',[15,17,19,21]),'C'],
  [mc(graph+'V 的直接后支配节点是哪个？',['W','J','X','T']),'B'],
  [mc('【材料】束宽为8，初始全活跃，lane 0 在左。A: if(lane%3==0){B: op;} C: op;【本题】PC=B 的活跃掩码？',['10010010','00100100','10101010','11110000']),'A']
 ]){
  const result=await answer({messages:[{role:'user',content:'【盲测】'+q}]},new AbortController().signal);
  a.equal(result.output.split('\n')[0],key);
 }
 a.equal(calls,0);
});
