'use strict';
// Static-input regression examples only. Does not start a server or touch the exam key.
const a=require('node:assert/strict');
const {solve}=require('../Toolbox/router.cjs');
const {split,reverse}=require('../Toolbox/paper.cjs');
const {numeric}=require('../Toolbox/verdict.cjs');
const {combine,targets}=require('../Toolbox/audit.cjs');
const {load,prompt,pick}=require('./protocol.cjs');
const pair=(s,q)=>'【公共条件】\n'+s+'\n【本题】\n'+q;
const image='图片宽 37，高 18，线程块为 8×8，每线程一个像素，最小覆盖。__global__ void f() {}';
a.equal(solve(pair(image,'全网格多少个无效线程？'))?.value,'294');
a.equal(solve(pair(image,'右下末块中无效线程数是多少？\nA. 54\nB. 10\nC. 62'))?.choice,'A');
a.equal(solve(pair(image,'块 blockIdx.x = 0、blockIdx.y = 0 中无效线程数是多少？'))?.value,'0');
a.equal(solve(pair(image,'每线程处理两个像素时共多少无效线程？')),null);
a.equal(solve(pair('__global__ void copy(float *p){ for(int i=0;i<10;i++)p[i]+=1; }','这段代码的带宽是几 GB/s？')),null);
const arrays='N={3,2,4}，M={1,2}，下标从 0 开始，不翻转，完全卷积越界补零。';
a.equal(solve(pair(arrays,'完全卷积，P[1] 的值是多少？\nA. 7\nB. 8'))?.choice,'A');
a.equal(solve(pair(arrays,'完全卷积，P[1] 的值是多少？\nA. 6\nB. 4'))?.choice,'');
a.equal(solve(pair(arrays,'完全卷积，P[1] 和 P[2] 的值是多少？')),null);
const c='pipe.InitBuffer(qi,2,96);pipe.InitBuffer(qo,1,64);';
a.equal(solve(pair(c,'单块缓冲区总字节数是多少？'))?.value,'256');
a.equal(solve(pair('if (flag) '+c,'单块缓冲区总字节数是多少？')),null);
const mask='束宽为 8，初始全活跃，lane 0 在左，lane % 3 == 1，真分支活跃掩码是什么？\nA. 01001001\nB. 10010010';
a.equal(solve(mask)?.choice,'A');
a.equal(solve(mask.replace('在左','在右'))?.choice,'B');
a.equal(solve(mask.replace('在左','按约定')) ,null);
a.equal(numeric(split('What is the active mask?\nA. 0011\nB. 1100')),false);
a.equal(reverse('If halo cells are NOT treated as multiplications, how many remain?'),false);
a.equal(reverse('Which statements are NOT included in the specification?'),true);
const mc=split('【不定项】选出所有正确项。\nA. 甲\nB. 乙\nC. 丙');
a.deepEqual(targets(mc,'ABC'),['A','B','C']);
a.match(combine(mc,'AC',['A','B','C'],'A=0|证据不足，保留原判\nB=1|函数签名匹配\nC=1|声明匹配'),/^ABC\n/);
a.match(combine(mc,'AC',['A','B','C'],'A=0|方向相反\nB=1|签名匹配\nC=1|声明匹配'),/^BC\n/);
a.match(combine(mc,'AC',['A','B'],'A=0|方向相反'),/^AC/);
a.equal(pick('【不定项】选出正确项。\nA. 甲\nB. 乙','判定 A=1 B=0'),'A');
for(const [set,n] of [['heldout',259],['practice',252]]){
  const rows=load(set);
  a.equal(rows.length,n);
  for(const row of rows){
    a.deepEqual(Object.keys(row),['id','q']);
    const msgs=prompt(row.q);
    a.equal(msgs.length,2);
    a.equal(msgs[1].content,row.q);
  }
}
a.equal(Object.keys(require.cache).some(p=>/[\\/]archive\.json$/.test(p)),false);
console.log('Extension cases passed');
