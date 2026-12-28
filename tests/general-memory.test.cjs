'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {solve}=require('../Toolbox/general-memory.cjs');
function make(q, xs) {
  return q+'\n'+xs.map((x,i)=>String.fromCharCode(65+i)+'. '+x).join('\n');
}
function check(q,n,xs=[n,n+1,n+2,n+3]){
  for(let j=0;j<xs.length;j++){
    const full=make(q,xs),r=solve(full);
    assert.equal(r?.choice,String.fromCharCode(65+xs.indexOf(n)),full);
    assert.ok(r.why && r.reply===r.choice+'\n'+r.why);
    xs.push(xs.shift());
  }
}
test('word stride and offset',()=>{
  const gcd=(x,y)=>y?gcd(y,x%y):x;
  for (const b of [4,8,12,16]) for (const s of [1,2,3,4,6,8,9]){
    check('共享内存有 '+b+' 个 bank，字 w 对应 bank w%'+b+'。lane k 读取字 '+s+'*k+17，k 从 0 到 '+(b-1)+'。每个 bank 每轮提供一个字，最少需要几轮？',gcd(b,s));
  }
});
test('broadcast and contiguous lane spans',()=>{
  for(const b of [4,16]) for(const z of [0,b,b*2+3]){
    check('共享内存有 '+b+' 个 bank，字 w 对应 bank w%'+b+'。同一字支持广播，每个 bank 每轮可读一个字。lane 0 到 3 分别读取字 0 到 3，lane 4 到 7 均读取字 '+z+'。需要几轮？',z===0?1:2);
  }
});
test('leading dimension for column access',()=>{
  for(const b of [6,8,16])for(const w of [8,9,10,11,14]){
    let p=0; while(new Set(Array.from({length:b},(_,i)=>i*(w+p)%b)).size<b)p++;
    check('共享内存按 32 位字循环分配到 '+b+' 个 bank，float 占一个字。行主序 float buf['+b+']['+w+'+p]，lane j 读 buf[j][1]，j 从 0 到 '+(b-1)+'。没有 bank 冲突的最小非负整数 p 为多少？',p);
  }
});
test('aligned sector size, offsets, crossing and efficiency',()=>{
  for(const b of [16,32,64])for(const s of [1,2,5])for(const offset of [0,1,9]){
    const t='全局读取，按 '+b+' 字节对齐扇区计数。数组首地址按 128 字节对齐，每个元素为 4 字节。lane j 读取 X['+s+'j+'+offset+']，j 从 0 到 15。';
    let count=0;
    for(let base=0;base<=4*(15*s+offset);base+=b)if(Array.from({length:16},(_,i)=>4*(i*s+offset)).some(a=>a>=base&&a<base+b))count++;
    check(t+'共触及多少个扇区？',count);
    check(t+'按所需字节数除以传输字节数计算，有效比例是多少？','64/'+(b*count),['64/'+(b*count),'2/11','1/13']);
  }
  check('按 16 字节扇区计数。数组首地址按 16 字节对齐，元素大小为 6 字节。lane j 读取 X[3j+2]，j 从 0 到 1。共触及多少个扇区？',3);
});
test('sector mappings with separate expression options',()=>{
  const q='【多选】全局访问按 16 字节扇区统计，数组首址按 64 字节对齐，元素为 4 字节。lane j 的编号为 0 到 7。哪些下标表达式触及 2 个扇区？';
  assert.equal(solve(make(q,['2j','7-j','j+1','(j+3)%8']))?.choice,'BD');
  assert.equal(solve(make(q,['j+1','j^2','2j','j'])) ,null);
});
test('halo union and loads saved',()=>{
  for(const [w,h] of [[6,2],[7,11]])for(const [x,y] of [[1,2],[3,1]]){
    const stem='一个线程块计算 '+w+'×'+h+' 个相邻的二维输出，位于内部，步幅为 1。';
    const points=new Set();
    for(let i=0;i<w;i++)for(let j=0;j<h;j++)for(let a=-x;a<=x;a++)for(let b=-y;b<=y;b++)points.add([i+a,j+b].join(','));
    check(stem+'每个输出读取横向半径 '+x+'、纵向半径 '+y+' 的矩形邻域。所需输入各装入共享内存一次，共需装入多少个元素？',points.size);
    check(stem+'每个输出读取一个 '+(2*x+1)+'×'+(2*y+1)+' 窗口。原先每次单独读取，现含 halo 的每个元素只读一次，共少读多少次？',w*h*(2*x+1)*(2*y+1)-points.size);
  }
});
test('linear tile loading',()=>{
  for (const d of [3,5,7])for(const k of [1,2,3]){
    const a=Array(d*d).fill(0);for(let i=0;i<54;i++)a[i%a.length]++;
    check('一个 '+d+'×'+d+' 线程块协作装入 9×6 的输入片。线程编号从 0 开始，依次加载 t、t+'+(d*d)+'、t+'+(2*d*d)+' 等。多少个线程恰好加载 '+k+' 个元素？',a.filter(n=>n===k).length);
  }
});
test('shared budget',()=>{
  for(const cap of [12,24,36])for(const m of [2,3,7]){
    let n=0;while((n+m)**2*16+2048<=cap*1024)n+=m;
    check('每块共享内存上限为 '+cap+' KiB。为输入 X、Y 各开两份 T×T 的 float 缓冲区，另需固定 2 KiB 临时区。每个 float 为 4 字节。T 为 '+m+' 的倍数，最大能取多少？',n);
  }
});
test('ambiguous or unsupported cases',()=>{
  for(const q of [
    '按 16 字节扇区，元素为 4 字节。lane j 读取 X[j+1]，j 从 0 到 7。共触及多少个扇区？',
    '按 16 字节扇区，数组首地址按 4 字节对齐，元素为 4 字节。lane j 读取 X[j+1]，j 从 0 到 7。共触及多少个扇区？',
    '共享内存有 8 个 bank，字 w 对应 bank w%8。lane i 读字 i，i 从 0 到 7。每个 bank 每轮提供一个字，需要几轮和多少字？',
    '共享内存有 8 个 bank，字 w 对应 bank w%8。lane i 读字 i，i 从 0 到 7。每个 bank 每轮提供两个字，需要几轮？',
    '共享内存有 8 个 bank，字 w 对应 bank w%8。lane i 读字 i，i 从 0 到 7。每个 bank 每轮提供一个字，几轮是错误的？',
    '一个块计算 2×3 输出，位于边界，步幅为 1，每个输出读 3×3 窗口，含 halo 各读一次，共需读多少个元素？'
  ])assert.equal(solve(make(q,[1,2,3,20])),null,q);
  assert.equal(solve(make('共享内存有 8 个 bank，字 w 对应 bank w%8。lane i 读字 i，i 从 0 到 7。每个 bank 每轮提供一个字，需要几轮？',[1,1,2,3])),null);
});
test('reject partial participation, conflicting units, negative options and mixed questions',()=>{
  const a='按 16 字节扇区，数组首地址按 16 字节对齐，元素为 4 字节。lane j 读取 X[j]，j 从 0 到 7。';
  for(const s of ['仅偶数 lane 活跃。共触及多少个扇区？','只有奇数编号参与。触及几个扇区？','共触及几个扇区、多少字节？','共触及几个扇区及传输字节数？','共触及多少个扇区，且效率如何？']){
    assert.equal(solve(make(a+s,[2,3,4])),null,s);
  }
  assert.equal(solve(make(a+'触及几个扇区？',['2 字节','3 字节','4 字节'])),null);
  assert.equal(solve(make(a+'触及几个扇区？',['2','2 个扇区','3'])),null);
  assert.equal(solve(make('【多选】'+a.replace('读取 X[j]','访问数组')+'哪些下标映射不会触及 2 个扇区？',['j','j+1','j+2'])),null);
});
test('same word multicast must be explicit',()=>{
  const b='共享内存有 16 个 bank，字 w 对应 bank w%16。每轮每个 bank 只服务一个字。';
  const read='lane 0 至 7 全部读取字 3，lane 8 到 11 都读字 19。最少几轮？';
  check(b+'允许对多个 lane 广播。'+read,2);
  assert.equal(solve(make(b+read,[1,2,3])),null);
  assert.equal(solve(make(b+'不允许广播。'+read,[1,2,3])),null);
});
test('do not solve a partial expression or a different objective',()=>{
  const left='共享内存有 8 个 bank，字 w 对应 bank w%8。lane i 读字 ';
  const right='，i 从 0 到 7。每个 bank 每轮提供一个字，最少几轮？';
  for (const expr of ['i^3','i/2','i&7','i+1 和字 i+2','i+j'])assert.equal(solve(make(left+expr+right,[1,2,4,8])),null,expr);
  const a='按 16 字节扇区，数组首地址按 16 字节对齐，元素为 4 字节。lane j 读取 X[2j]，j 从 0 到 7。';
  for (const ask of ['传输字节数除以有效字节数，比例是多少？','无效字节占传输字节的比例是多少？','缓存全部命中，实际传输几个扇区？']){
    assert.equal(solve(make(a+ask,['1/2','2','4','0'])),null,ask);
  }
});
