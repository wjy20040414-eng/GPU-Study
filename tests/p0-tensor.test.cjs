'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {solve}=require('../Toolbox/router.cjs');
const mc=(q,o,m=false)=>'【'+(m?'多':'单')+'选】'+q+'\n'+o.map((v,i)=>'ABCDEF'[i]+'. '+v).join('\n');

const {lookup}=require('../Toolbox/tools.cjs');
const q=(v,k,mode,i)=>'一维输入 N=['+v+']，卷积核 M=['+k+']，不翻转卷积核，计算'+mode+'，输出下标从 0 开始，P['+i+'] 等于多少？';
for(const [v,k,c,z] of [[[1,2,5,4],[3,1,2],19,15],[[2,4,1,6,3],[1,2,3],24,13],[[1,1,3,5,9,6],[1,3,2],20,10]])test('不补零 '+v,async()=>{
 for(const mode of ['有效卷积','有效卷积（valid，不补零）','无填充卷积']){
  const s=mc(q(v,k,mode,1),[c,z,49,74]);
  const r=solve(s);a.equal(r?.choice,'A');a.match(r.why,/起点|窗口/);
  const d=await lookup(s,new AbortController().signal,true);
  a.doesNotMatch(d.context,/按步幅 1，居中补零|居中同长卷积，步幅为1/);
 }
 a.equal(solve(q(v,k,'同尺寸卷积，居中补零',1))?.value,String(z));
});
test('卷积翻转、非单位步幅与膨胀',()=>{
 const s=q([2,-3,7,4,9,6,1],[2,3,1],'有效卷积，步长2，膨胀率2',1);
 a.equal(solve(s)?.value,'42');a.equal(solve(s.replace('不翻转卷积核','需要翻转卷积核'))?.value,'36');
 a.equal(solve(q([2,5,9],[1,4],'完全卷积，补零',0))?.value,'8');
 a.equal(solve(q([2,5,9],[1,4],'有效卷积',1))?.value,'41');
 a.equal(solve(q([-3,1,9],[2,-1],'有效卷积',0))?.value,'-7');
});
test('矩阵乘法与点积，按题目索引基数取值',()=>{
 a.equal(solve('矩阵 A 的第 0 行为 [2,3,1]，矩阵 B 的第 1 列为 [4,0,5]。令 C=A×B，C[0,1] 的值是多少？')?.value,'13');
 const s='已知矩阵 A=[[1,2,3],[-2,3,1]]，B=[[1,4],[2,0],[3,5]]，C=A×B，下标从0开始，求 C[1][1] 的值？';
 a.equal(solve(s)?.value,'-3');
 a.equal(solve(s.replace('从0','从1'))?.value,'14');
 a.equal(solve('矩阵A=[1,2;3,4]，B=[2,3;4,5]，C=A*B，求C[0,1]。')?.value,'13');
 a.equal(solve(mc('矩阵 A=[[1,2],[3,4]]，B=[[2,3],[4,5]]，求矩阵乘法 A×B 的结果？',['[[10,13],[22,29]]','[[2,6],[12,20]]']))?.choice,'A');
});
test('二维 valid 与翻核，公共条件复用',()=>{
 const s='【公共条件】二维输入 N=[[1,2,3],[4,5,6],[7,8,9]]，核 M=[[1,0],[-1,2]]，从0编号。【本题】有效卷积，不翻转，求 P[1,0]？';
 a.equal(solve(s)?.value,'13');
 a.equal(solve(s.replace('不翻转','翻转卷积核'))?.value,'11');
});
test('尺寸、模式和方向冲突不选，拒绝超范围',()=>{
 const valid=q([2,1,7,4],[3,1,2],'有效卷积',1);
 for(const s of [valid.replace('有效卷积','有效卷积及同尺寸卷积'),valid.replace('P[1]','P[2]'),valid.replace('不翻转','翻转与不翻转'),valid.replace('有效卷积','有效卷积，步长0'),valid.replace('不翻转卷积核，',''),valid.replace('有效卷积','有效卷积，步长未知'),valid.replace('P[1]','P[0]+P[1]'),q([1,2,3],[1,2],'同尺寸卷积',0),'矩阵A=[[2,3]]，B=[[1,4]]，C=A×B，求C[0,0]？','矩阵A=[[2,3]]，B=[[1],[2]]，求转置后 C=A×B 的C[0,0]？'])a.equal(solve(s),null,s);
});
