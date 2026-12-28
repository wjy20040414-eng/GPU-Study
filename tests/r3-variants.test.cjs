'use strict';
const test=require('node:test'), a=require('node:assert/strict');
const {solve}=require('../Toolbox/router.cjs');
const {parse}=require('../Toolbox/messages.cjs');
const keys='ABCDEF';
function pick(q,opts,multi=true){
  return solve((multi?'【多选】':'【单选】')+q+'\n'+opts.map((v,i)=>keys[i]+'. '+v).join('\n'));
}
function check(q,want){
  const other=[want+1,want+3,want,want+2];
  const r=pick(q,other,false);
  a.equal(r?.choice,'C',q+' '+JSON.stringify(r));
}
test('侧算 80 个二维线程束，每个线程独立算行号',()=>{
  for(let j=0;j<80;j++) {
    const x=5+j%25,y=3+(j*7)%10,w=2**(3+j%4),i=(j*5)%Math.ceil(x*y/w),set=new Set();
    for(let t=0;t<x*y;t++)if(Math.floor(t/w)===i)set.add(Math.floor(t/x));
    check('线程块为 '+x+' × '+y+'，x 方向最快，warp 大小为 '+w+'。编号为 '+i+' 的 warp 覆盖多少行？',set.size);
  }
});
test('侧算 80 个不同参数的扇区，枚举每个区间',()=>{
  for(let j=0;j<80;j++) {
    const size=2**(3+j%4),n=1+(j*7)%32,s=1+(j*5)%13,b=j%17;
    let used=0;
    for(let lo=0;lo<=4*(s*(n-1)+b)+3;lo+=size){
      for(let i=0;i<n;i++)if(4*(s*i+b)+3>=lo&&4*(s*i+b)<lo+size){used++;break;}
    }
    check('首址按 128 B 对齐，'+n+' 个 lane 分别读取 float 数组中下标为 '+s+'*lane+'+b+' 的元素。扇区大小为 '+size+' B，访问几个不同扇区？',used);
  }
});
test('侧算 60 组卷积，从每个输出枚举输入下标及乘法',()=>{
  for(let j=0;j<60;j++){
    const n=1+j%23,k=1+2*(j%7),stride=1+(j*5)%7,d=1+j%4;
    let count=0,seen=[];
    for(let o=0;o<n;o++)for(let t=0;t<k;t++){
      if(Math.abs(o+t-(k-1)/2-(n-1)/2)<n/2)count++;
      seen.push(o*stride+t*d);
    }
    check('一维输入长度为'+n+'，核宽为'+k+'，步长为1，同尺寸卷积，跳过越界乘法，实际执行多少次乘法？',count);
    check('一维卷积需要连续'+n+'个内部输出，步长为'+stride+'，卷积核长度为'+k+'，膨胀率为'+d+'。最小连续输入区间有多少个元素？',Math.max(...seen)-Math.min(...seen)+1);
  }
});
test('侧算 80 组多阶段流水，按每批每阶段模拟',()=>{
  for(let j=0;j<80;j++){
    const m=1+j%17,ts=[1+(j*3)%8,1+j%9,1+(j*7)%15],ends=[0,0,0];
    for(let i=0;i<m;i++)ts.forEach((t,k)=>ends[k]=Math.max(ends[k],ends[k-1]||0)+t);
    const q='三个独立阶段每批分别耗时 '+ts.join('、')+' μs，采用理想流水线，不同批次可重叠。处理 '+m+' 批共需多少时间？';
    check(q,ends.at(-1));
  }
});
test('侧算 60 组轮转，按编号分配',()=>{
  for(let j=0;j<60;j++){
    const n=1+j*7,p=1+(j*3)%14,i=(j*5)%p;
    const counts=new Array(p).fill(0);
    for(let k=0;k<n;k++)counts[k%p]++;
    check('共有 '+n+' 个输出块，'+p+' 个常驻 program 按编号轮转，编号为 '+i+' 的 program 处理多少个输出块？',counts[i]);
  }
});
test('多选按每个候选阈值检查，含末束不满',()=>{
  const q='按16线程一个 warp 划分，一维块有51个线程，条件 threadIdx.x < T。哪些 T 会让块内至少一个 warp 出现分支发散？';
  a.equal(pick(q,[0,16,17,49,51,68])?.choice,'CD');
  a.equal(pick(q.replace('< T','<= T'),[0,15,31,48,50,51])?.choice,'AD');
  a.equal(pick(q.replace('< T','% 3 < T'),[0,16,17,49,51,68]),null);
});
test('多选尾束无效 lane 和真实 lane 不颠倒',()=>{
  const q='一维线程块有72个线程，每个 warp 最多32线程，lane 从0编号。最后一个 warp 中哪些 lane 对应真实线程？';
  a.equal(pick(q,[0,3,7,8,31])?.choice,'ABC');
  a.equal(pick(q.replace('真实','无效'),[0,3,7,8,31])?.choice,'DE');
  a.equal(pick(q.replace('72','96'),[0,3,7,8,31])?.choice,'ABCDE');
  a.equal(pick(q,[0,3,7,8,32]),null);
});
test('多选步长逐线程分配 bank，短束不依赖满束互质结论',()=>{
  const q='连续的8个 lane 读共享内存第 S*lane+7 个32位字，16个单端口 bank，每个 bank 宽4字节。哪些正整数步长 S 不会产生 bank 冲突？';
  a.equal(pick(q,[1,2,4,5,8])?.choice,'ABD');
  a.equal(pick(q.replace('不会','会'),[1,2,4,5,8])?.choice,'CE');
  a.equal(pick(q.replace('32位','64位'),[1,2,4,5,8]),null);
});
test('SM 线程、块与共享内存限制，同时验证上界和可行集合',()=>{
  const q='每块192线程、用17 KiB共享内存，SM上限为1536线程、96 KiB共享内存、16块。只考虑这些限制且忽略分配粒度，以下哪些驻留块数是可行的？';
  a.equal(pick(q,[1,4,5,6,8])?.choice,'ABC');
  a.equal(pick(q.replace('忽略分配粒度','按8 KiB分配'),[1,4,5,6,8]),null);
  check('不计粒度与其他限制。SM有96 KiB共享内存，最多驻留1536线程和16个块。每块192线程，占用17 KiB共享内存，一个SM最多驻留多少块？',5);
  check('每个 SM 有65536个32位寄存器，最多驻留2048个线程、16个块。每块有256个线程，每线程用48个寄存器。忽略分配粒度及其他限制，一个SM可同时驻留几个块？',5);
});
test('不对齐、偏移和字步长可用两种次序表达',()=>{
  check('一个 warp 的32个线程读连续32位字。首地址相对32字节对齐边界偏移12字节。每段32字节，共触及几个不同段？',5);
  check('共享内存32个 bank，每个 bank 宽4字节，首字落在 bank 0。lane i 访问第 7+5*i 个32位字，lane 19 访问的 bank 编号是多少？',6);
  check('32个活跃线程同时读取互异的32位共享内存字，字下标为 9+8*lane，32个单端口 bank，宽4字节。冲突度是多少（无冲突计1）？',8);
});
test('多个非方形内区、二元归约与 FMA 计数',()=>{
  check('二维卷积的块计算19×7个相邻输出，卷积核半径为2，步长与膨胀系数均为1。内区包含 halo 的最小输入矩形共有多少个元素？',253);
  check('并行归约需要计算93个标量的总和，只做二元加法且不做冗余操作。总计执行多少次加法？',92);
  check('一次矩阵乘法中，输出有12行7列，内积长度为9。每个输出执行9次 FMA，每次算2 FLOP，总 FLOP 数是多少？',1512);
  check('本设备每个 warp 含32个线程。每个 block 启动129个线程，每块会分配几个 warp？',5);
});
test('冲突的参数、位宽、索引方向和复杂条件一律回退',()=>{
  for(const q of [
    '分块 GEMM，K=64，TK=8，K=65。最后一轮 K 方向有多少个有效元素？',
    '分块 GEMM，K=64，TK=8+1。最后一轮 K 方向有多少个有效元素？',
    '线程块为8×6，x方向最快，warp 大小为 16。warp编号为1，warp编号为0，覆盖几行？',
    '一个列主序 half 矩阵有19行、9列，列首间距lda为24个元素。元素(7,6)从1编号，字节偏移是多少？',
    '束宽为8，父掩码为11111111，lane 0在左，lane%2==0，lane<4，真分支的活跃掩码是什么？',
    '共享内存有 16 个单端口 bank，bank 宽4字节。32 个 lane 读取互异的32位字，下标为6*lane+5。平均冲突度是多少？',
    '同一 bank 初始关闭，依次访问行号 4、4、5、4、4。每次保留刚访问的行，去掉首次访问后行命中率是多少？',
  ]) a.equal(pick(q,q.includes('掩码')?['10101010','10100000']:[1,2,3,4],false),null,q);
});
test('独立题、内嵌本题和复核继承盲测约束',()=>{
  const u=content=>({role:'user',content});
  for(const prefix of ['【独立】【盲测】','【材料】上下文【本题】【盲测】','【复核】【快答】【盲测】']){
    const t=parse({messages:[u(prefix+'问题')]});
    a.equal(t.blind,true,prefix);a.equal(t.raw.includes('【盲测】'),false,prefix);
    const z=parse({messages:[u(prefix+'问题'),{role:'assistant',content:'...'},u('复核')]});
    a.equal(z.blind,true,prefix);
  }
});
