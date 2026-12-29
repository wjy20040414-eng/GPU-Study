'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {build}=require('../Toolbox/question.cjs');
const math=()=>require('../Toolbox/calc-checks.cjs');
const gate=()=>require('../Toolbox/calc-mlp.cjs');
// Synthetic parameter fixtures. No lookup table.
const idle='【单选】启动 9 个块，每块 80 个线程，每个 warp 有 32 个槽。总计多少个空槽？\nA. 80\nB. 144\nC. 9\nD. 32';
const bank='【单选】共享 float 数组 s[4*lane]，32 个 bank，bank 宽 4 字节，满 warp 读取。冲突度是多少？\nA. 8 路\nB. 4 路\nC. 16 路\nD. 2 路';
const multi='【多选】32 个 bank，32 位字，满 warp 访问共享数组 s[k*lane]。什么步长无冲突？\nA. 6\nB. 5\nC. 10\nD. 7';
test('route applies only to unresolved, consistent tasks after positive gate',()=>{
 const t=build(idle), d={task:t,trace:{reason:'open',conflict:false,checks:0}};
 const yes={calc:true,probability:.99}, no={calc:false,probability:.01};
 a.equal(gate().apply(d,no).answer,undefined);
 const ok=gate().apply(d,yes);a.equal(ok.answer.choice,'B');a.equal(ok.trace.selected,'calc-mlp');
 a.equal(gate().apply(ok,no),ok);
 const conflict={...d,trace:{...d.trace,conflict:true}};
 a.equal(gate().apply(conflict,yes),conflict);
 a.equal(gate().apply({...d,notice:'核对'},yes).answer,undefined);
 a.equal(gate().apply(d,null),d);
});
test('unit matches are unique and independent of option position',()=>{
 a.equal(math().solve(build(bank)).choice,'B');
 a.equal(math().solve(build(bank.replace('B. 4','B. 2').replace('D. 2','D. 4'))).choice,'D');
 a.equal(math().solve(build(bank.replace('A. 8','A. 4'))),null);
 a.equal(math().solve(build(bank.replace('32 个 bank','bank'))),null);
 a.equal(math().solve(build(multi)).choice,'BD');
});
test('memory counts distinct words per bank and all sectors crossed',()=>{
 const {degree,sectors}=math();
 for(const n of [8,16,32,64])for(let stride=0;stride<=2*n;stride++){
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  a.equal(degree(n,n,stride),stride?gcd(n,stride):1);
 }
 a.equal(sectors([0,1,2,3],4,16,1),2);
 a.equal(sectors([0,0,0],4,32,0),1);
});
test('finite masks respect parent activity and word boundaries',()=>{
 const {branch}=math();
 for(let p=0;p<256;p++)for(let k=0;k<256;k++){
  a.equal(branch([p,k],[true],8),p&k);
  a.equal(branch([p,k],[false],8),p&(~k)&255);
 }
 a.equal(branch([0xffffffff,0x89abcdef],[true],32),0x89abcdef);
 a.equal(branch([0xff,0x5a,0x12],[false,true],8),0);
 a.equal(branch([256,12],[false],8),null);
});
test('shape arithmetic handles arbitrary rank, stride and dilation',()=>{
 const {offset,convOut,dot}=math();
 a.equal(offset([2,3,5],[1,2,4]),29);
 a.equal(offset([2,3,5],[0,3,2]),null);
 a.equal(convOut(16,3,2,2,1),7);
 a.equal(convOut(16,3,0,1,1),null);
 a.equal(dot([1,-1,3],[9,6,5]),18);
 a.equal(dot([1],[1,2]),null);
});

test('tile load and matrix operations use distinct targets on parameter fixtures',()=>{
 const tile='【单选】计算 10×4 个输出，本轮公共维取 5。输入子块装入一次。装入多少个标量？\nA. 70\nB. 50\nC. 20\nD. 200';
 const ops='【单选】矩阵乘法，输出有3行5列，内积长度为64，每个输出执行64次 FMA，每次算2 FLOP，总 FLOP？\nA. 960\nB. 1920\nC. 1024\nD. 15';
 a.equal(math().solve(build(tile))?.choice,'A');
 a.equal(math().solve(build(ops))?.choice,'B');
 a.equal(math().solve(build(ops.replace('64次','32次'))),null);
});
test('grouping only merges within one path and counts each occupied slice',()=>{
 const active='【单选】16 线程逻辑束按 4 线程连续分片。每拍只执行非空一片，跳过全空片。活跃 lane 为 1、2、4、5、15。几拍？\nA. 1\nB. 3\nC. 2\nD. 4';
 const pack='【单选】宽度 16，两个束在同一路径分别有 6、9 个活跃线程。只看这一路，允许重组。最少发射几次？\nA. 1\nB. 2\nC. 3\nD. 4';
 a.equal(math().solve(build(active))?.choice,'B');
 a.equal(math().solve(build(pack))?.choice,'A');
 a.equal(math().solve(build(pack.replace('允许','不允许'))),null);
});
test('counts mixed warps for different block dimensions and compares exact iteration counts',()=>{
 const {mixed,iterations}=math();
 a.equal(mixed([16,4,1],32,(x,y)=>y%2),2);
 a.equal(mixed([32,4,1],32,(x,y)=>y%2),0);
 a.equal(mixed([32,32,32],32,x=>x<4),null);
 for(const step of [7,32,87,417])for(const end of [1,5,600,2352])for(const times of [0,1,2,3,5,74]){
  const expected=Array.from({length:step},(_,i)=>Math.max(0,Math.ceil((end-i)/step))).filter(x=>x===times).length;
  a.equal(iterations(step,end,times),expected);
 }
});
test('do not silently use default warp size or ignore conflicting constraints',()=>{
 const odd=idle.replace('32 个槽','0 个槽');
 a.equal(math().solve(build(odd)),null);
 a.equal(math().solve(build(idle.replace('每块 80 个线程','每块 80 个线程，每块 48 个线程'))),null);
 a.equal(math().solve(build(bank.replace('s[4*lane]','s[4*lane] 与 s[2*lane]'))),null);
});
test('a valid head loads offline, unavailable BGE and deadline fall back',async()=>{
 const m=gate();
 a.ok(m.load());
 const t=build(idle), d={task:t,trace:{reason:'open',conflict:false,checks:0}};
 a.equal(await m.route(d,{ready:false}),d);
 a.equal(await m.route(d,{ready:true,until:Date.now()+50}),d);
 a.equal(await m.route(d,{ready:true}),d);
 a.equal(await m.route(d,{ready:true,fast:true}),d);
 const abort=new AbortController();abort.abort();
 await a.rejects(m.route(d,{ready:true,signal:abort.signal}),{name:'AbortError'});
});