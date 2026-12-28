'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const P=require('../Toolbox/pipeline.cjs'),V=require('../Toolbox/vision.cjs'),Q=require('../Toolbox/question.cjs');
const t='【单选】一维核每线程处理连续 2 项，每块 4 线程。覆盖 2³ 项至少启动多少块？\nA. 1\nB. 3\nC. 8';
test('数字上标在题面及选项中都不能拼成普通数字',async()=>{
 const x=Q.build(t.replace('A. 1','A. 2⁻¹⁴⁹'));
 a.match(x.prompt,/2\^3/);a.match(x.opts.A,/2\^-149/);
 const got=await P.decide(t,{ready:false});
 a.ok(!got.answer||got.answer.choice==='A');
 a.notEqual(P.preview(t).answer?.choice,'B');
 a.equal((await P.decide(t.replace('2³','23'),{ready:false})).answer?.choice,'B');
});
test('OCR 误差不能把上标和普通数字看作等价',()=>{
 a.equal(V.compare(t,t.replace('2³','23'),98).safe,false);
 a.equal(V.compare(t,t,98).safe,true);
 a.equal(V.compare(t.replace('1','2⁻³'),t.replace('1','2-3'),98).safe,false);
});
test('汉字正文的关键差异触发复读',()=>{
 const x='【单选】每个 warp 的访问从同一个共享内存地址开始，每行 44 个 float，行宽须为偶数。最少需要增加几个元素？\nA. 1\nB. 2\nC. 4';
 for(const [u,v]of [['偶数','奇数'],['顺时针','逆时针'],['允许','禁止'],['发散','收敛']]){
  a.equal(V.compare(x.replace('偶数',u),x.replace('偶数',v),99).safe,false);
 }
});
test('阅读现有代码并计算时仍可使用算术工具',()=>{
 const task=require('../Toolbox/v2-task.cjs');
 const t=Q.build('【大题】__global__ void example(int *x) {x[0]=0;} 请根据调用次数计算存储量并说明理由。');
 a.equal(task.codeMode(t),'');
});
