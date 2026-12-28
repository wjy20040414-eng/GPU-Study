'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {solve}=require('../Toolbox/boost-simd.cjs');
function sample(bound=15,width=8,t=24){
 return '每个 warp 有 '+width+' 个 lane。共一个线程块，有 '+t+' 个线程，每线程执行一次，lane 连续编号。数组在寄存器里，正负可任意取值。\n'+
  '\x60\x60\x60cuda\nint j=threadIdx.x; if(j<'+bound+'){ X[j]=Y[j]*Z[j]; if(X[j]<0){ Z[j]=X[j]*Y[j]; if(Z[j]<0){ X[j]=X[j]+1; } X[j]=X[j]-2; } }\n~~~\n'.replaceAll('~~~','\x60\x60\x60')+
  '只计浮点算术和两次依赖数据的比较，不计边界检查。某条指令没有任何活跃 lane 时该 warp 不发射它。程序可能达到的最小 SIMD 利用率是多少？';
}
const ask=(q,opts)=>q+opts.map((o,i)=>'\n'+'ABCD'[i]+'. '+o).join('');
test('SIMD 尾束活动、完全空束和表达式选项',()=>{
 const opts=['(15*2+2)/(8*6*2)','(8*2+7*2+2*4)/(8*2*6)','(15*2+3*2)/(8*2*6)'];
 for(let j=0;j<opts.length;j++){
  const a=opts.slice(j).concat(opts.slice(0,j));
  const z=solve(ask(sample(),a));
  assert.equal(z?.choice,'ABC'[a.indexOf(opts[1])]);
  assert.ok(z.reply.startsWith(z.choice+'\n'));assert.match(z.why,/38\s*\/\s*96/);
 }
});
test('SIMD 公共材料中的完整 kernel，局部问题问最低百分比',()=>{
 const s=sample().replace('int j=','__global__ void nested(float* X,float* Y,float* Z){ int j=')
   .replace('X[j]-2; } }','X[j]-2; } } __syncthreads(); }')
   .replace('程序可能达到的最小','\n【本题】\n程序可能达到的最低');
 assert.equal(solve(ask('【公共条件】\n'+s,['39.58%','40.58%']))?.choice,'A');
});
test('SIMD 树内算术条数和非严格边界由原码决定',()=>{
 const s=sample().replace('j<15','j<=14').replace('X[j]-2;','X[j]-2; X[j]=X[j]+3;');
 assert.equal(solve(ask(s,['38/96','40/112']))?.choice,'B');
});
test('SIMD 枚举每个 warp 的两级活动掩码，含非整束封顶',()=>{
 for(const w of [4,8,16,32])for(const m of [1,w-1,w,w+1,w*2-1,w*3+2]){
  const threads=w*3+1;
  let states=new Map([[0,0]]);
  for(let j=0;j<Math.min(m,threads);j+=w){
   const n=Math.min(w,m-j,threads-j),next=new Map();
   for(let a=0;a<=n;a++)for(let b=0;b<=a;b++){
    for(const [issued,work]of states){
     const slots=issued+2+3*(a>0)+(b>0);
     next.set(slots,Math.min(next.get(slots)??Infinity,work+2*n+3*a+b));
    }
   }
   states=next;
  }
  const pct=100*Math.min(...Array.from(states,([i,n])=>n/(i*w)));
  const r=solve(ask(sample(m,w,threads),['99.9000%',pct.toFixed(4)+'%','0.1000%']));
  assert.equal(r?.choice,'B',w+' '+m);
 }
});
test('SIMD 未指定选项仍可给出比例',()=>{
 assert.match(solve(sample())?.reply||'',/39\.58/);
});
test('SIMD 指令范围、符号约束、路径未知或选项不唯一时拒绝',()=>{
 for(const [a,b] of [
 ['最小','最大'],['最小','采用 DWF 时的最小'],['只计浮点算术','不计浮点算术'],
 ['正负可任意取值','所有输入均为正数'],['不计边界检查','计入边界检查'],
 ['Z[j]=X[j]*Y[j]','Z[j]=X[j]*X[j]'],['X[j]=X[j]+1;','X[j]=X[j]+1; return;'],
 ['j<15','j<N'],['j<15','j<0'],['int j=threadIdx.x','int j=threadIdx.y'],
 ['8 个 lane','8 个 lane，warp 大小为 16'],['线程块','线程块，每个块有 10 个线程'],
 ['不发射它','仍发射它'],['程序可能','【多选】请选择所有符合要求的选项，程序可能']
 ])assert.equal(solve(sample().replace(a,b)),null,b);
 for(const opts of [['38/96','19/48'],['39.58%','39.58%'],['1 B','38/96'],['4/5','1/3'],['38/96','throw()']])
   assert.equal(solve(ask(sample(),opts)),null);
});
test('SIMD 线程块不足一束，交换因子与正负判定',()=>{
 const s=sample(6,16,5).replace('X[j]*Y[j]','Y[j]*X[j]').replace('X[j]<0','X[j]>0');
 assert.equal(solve(ask(s,['14/96','14/30']))?.choice,'A');
});
test('SIMD 多个计数约定或数组符号受限',()=>{
 for(const s of [
  sample().replace('正负可任意取值','输入都大于零'),sample().replace('正负可任意取值','全部输入是零'),
  sample().replace('每线程执行一次','每线程执行两次'),sample().replace('lane 连续编号','lane 连续编号，每条命令在不同路径开销不等'),
  sample().replace('不计边界检查','不计边界检查，但计入同步'),
  sample().replace('每个 warp 有 8 个 lane','每个 warp 有 8 个 lane 和 16 个线程'),
  sample().replace('只计','另外还计控制开销。只计'),sample().replace('Z[j]=','W[j]='),
  sample().replace('程序可能达到的最小','不能达到的最小'),
 ])assert.equal(solve(s),null,s);
});
