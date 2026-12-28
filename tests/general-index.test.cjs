'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {solve} = require('../Toolbox/general-index.cjs');

function quiz(stem, candidates) {
  return [stem, ...candidates.map((s, i) => 'ABCDEF'[i] + '. ' + s)].join('\n');
}
function exercise(stem, out, format = a => '(' + a.join(',') + ')') {
  const yes = format(out);
  const others = [1, 2, -1].map(d => format(out.map((v,i) => i ? v : v+d)));
  for (let index = 0; index <= others.length; ++index) {
    const choices = others.slice();
    choices.splice(index, 0, yes);
    const r = solve(quiz(stem, choices));
    assert.equal(r?.choice, 'ABCD'[index], stem);
    assert.equal(r.reply, r.choice + '\n' + r.why);
    assert.ok(r.why.length > 8);
  }
  for (const q of [quiz(stem,[yes, yes]),quiz(stem,others), quiz('【多选】'+stem,[yes,...others]),quiz('选择不正确的结果。'+stem,[yes,...others]),stem]) {
    assert.equal(solve(q),null,q);
  }
}
test('dense matrix product coordinates in both layouts', () => {
  for (const order of ['行主序','列主序']) {
    const offsets = (m,n) => {
      const result = Array.from({length:m},()=>[]);
      let pos = 0;
      for(let r=0; r<m; ++r) for(let c=0; c<n; ++c)
        if(order==='行主序') result[r][c]=pos++;
      for(let c=0; c<n; ++c) for(let r=0; r<m; ++r)
        if(order==='列主序') result[r][c]=pos++;
      return result;
    };
    for (let n=2; n<7; n++) {
      const m=n+3, k=n+4;
      exercise(`${order}矩阵 A 为 ${m}×${k}, B 为 ${k}×${n}，C=A*B。下标从0开始。求 C[${n},1] 在 k=${n+1} 时 A 和 B 的线性索引？`,
        [offsets(m,k)[n][n+1],offsets(k,n)[n+1][1]],x=>x.join(' 和 '));
    }
  }
});
test('scalar FMA and operations', () => {
  for(let n=2;n<8;n++) {
    let count=0;
    for(let i=0;i<n;++i)for(let j=0;j<4;++j)for(let k=0;k<n+1;++k)++count;
    exercise(`矩阵乘法结果有${n}行4列，点积长度${n+1}，每项执行一条标量 FMA，每条 FMA 计2次浮点运算。总共多少条 FMA，多少次浮点运算？`, [count,count+count], ([x,y])=> x+'条，'+y+'次');
  }
});
test('inverse contiguous allocation with carry at each level', () => {
  for(const width of [2,5]) {
    let pos = 0;
    for(let b=0;b<3;b++)for(let t=0;t<4;t++)for(let o=0;o<width;o++)
      exercise(`每个线程块有4个线程，每线程连续处理${width}个元素，从0开始编号，按编号连续分配。元素${pos++}对应的块号、线程号和偏移量是多少？`,[b,t,o]);
  }
});
test('snapshot at the end of the requested reduction round', () => {
  for (const s of [4,2,1]) {
    const xs=Array.from({length:8},(_,i)=>i*i-8);
    const sum = r => xs.filter((_,i)=> i%s===r).reduce((a,b)=>a+b);
    exercise(`对数组 [${xs}] 求和归约，步长 s 依次为4,2,1，每轮 t<s 执行 a[t]+=a[t+s]，轮间同步。步长${s}结束后 a[0] 和 a[1] 是多少？`,[sum(0),s===1?xs.filter((_,i)=>i%2).reduce((a,b)=>a+b):sum(1)]);
  }
});
test('im2col enumerated windows with dilation',()=>{
  for(let h=5;h<13;h++)for(const d of [1,2]) {
    let cols=0;
    for(let y=-2;y+2*d<h+2;y+=3)for(let x=-2;x+3*d<13+2;x+=3)++cols;
    exercise(`输入5个通道，高${h}宽13，卷积核高3宽4，步幅3，四边各补2个零，膨胀率${d}，im2col 每个窗口占一列，矩阵尺寸(行×列)？`,[60,cols],a=>a.join('×'));
  }
});
test('explicit kernel order, negative data',()=>{
  for(let n=3;n<9;n++)for(const flip of [true,false]){
    const x=Array.from({length:n},(_,i)=>i-3);
    const v=x.slice(1).map((b,i)=>flip? -3*x[i]+5*b:5*x[i]-3*b);
    exercise(`一维输入 [${x}]，卷积核 [5,−3]，y[i]=Σ(k=0..1)h[${flip?'1−k':'k'}]x[i+k]，步长1，无填充。求输出向量？`, v, a=>'['+a.join(',')+']');
  }
});
test('insufficient, ambiguous, contradictory or out of bounds',()=>{
  const reject=(stem, expected)=>assert.equal(solve(quiz(stem,[expected,'(1,2)'])),null,stem);
  const mm='行主序矩阵A为3×4,B为4×2,C=AB，下标从0开始，C[2,1]在k=3时A、B的线性索引？';
  for (const s of ['行主序','下标从0开始','k=3','C=AB'])reject(mm.replace(s,''),'(11,7)');
  for (const s of ['转置','列主序','k=2','k=-3','k=5','按字节计']) reject(s+'，'+mm,'(11,7)');
  reject(mm.replace('4×2','6×2'),'(11,7)');
  reject(mm.replace('A、B','B、A'),'(11,7)');
  reject(mm.replace('从0开始','不从0开始'),'(11,7)');
  reject(mm.replace('C=AB','C=ABᵀ'),'(11,7)');
  reject(mm.replace('C=AB','C=AB+C'),'(11,7)');
  reject(mm,'(1 1,7)');
  reject(mm,'11×7');
  reject(mm,'(11字节,7字节)');
  reject(mm+'请选择最接近但不相等的项。','(11,7)');
  const vec='输入[2,1,3]，卷积核[1,-2]，y[i]=Σ(k=0..1)h[k]x[i+k]，步幅1，不补零，输出向量？';
  for (const s of ['步幅1','不补零','h[k]','Σ(k=0..1)']) reject(vec.replace(s,''),'[0,-5]');
  reject(vec.replace('0..1','0..2'),'[0,-5]');
  reject('每块4个线程，每线程连续处理5个元素，从0开始，按编号连续分配，每块覆盖21个元素，元素23对应的块号、线程号和偏移量？','(1,0,3)');
  reject('对数组[1,2,3,4]做求和归约，步长s依次为2,1，每轮t<s执行a[t]+=a[t+s]，不同步。步长1结束后a[0]与a[1]？','(10,6)');
});
