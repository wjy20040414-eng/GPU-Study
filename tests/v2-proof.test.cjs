'use strict';
const {build}=require('../Toolbox/question.cjs'),test=require('node:test'),a=require('node:assert/strict');
const pipe=require('../Toolbox/pipeline.cjs'),model=require('../Toolbox/exam-model.cjs');
const input='【单选】每块有 4 行，每行 3 个线程，共多少个线程？\nA. 12\nB. 7';
test('多问全保留，单空可给出独立核算',async()=>{
 const long=await pipe.decide('【大题】向量长 255，每块 32 个线程。请给出总块数并说明边界判断。',{ready:false});
 a.equal(long.answer,null);a.equal(long.trace.reason,'multi-goal');
 const single=await pipe.decide('【填空】gridDim=(2,3,5)，blockDim=(4,2,1)，共启动 ____ 个线程。',{ready:false});
 a.match(single.answer.reply,/^240\n/);
});
test('有选项时禁止用不匹配的裸数作为结论',()=>{
 const t=build(input);
 const d=pipe.combine(t,{answer:{kind:'calculation',reply:'13\n算式'},trace:{}},{votes:[],declined:[],faults:[]});
 a.equal(d.answer,null);a.equal(d.trace.reason,'unmatched');
});
test('套括号和恒等式不属于已核算的列式',()=>{
 for(const expression of ['(12)','12+0','0+12','12 * 1','12/1','(12.0)']){
  const r=model.decode(build(input),{reason:'计算结果',expression,unit:'',choice:'A'});
  a.equal(r.rechecked,false);a.equal(r.choice,'A');
 }
 a.equal(model.decode(build(input),{reason:'按行相乘',expression:'3*4',unit:'',choice:'B'}).choice,'A');
});
test('二次核对独立打乱选项并映回原始标签，相关选项和图片保持原序',()=>{
 const {check}=require('../Toolbox/v2-verify.cjs');
 const t=build(input),v=check(t);
 a.equal(v.task.family,'single');a.equal(v.task.opts.A,'7');a.equal(v.restore('B'),'A');a.equal(v.restore(''),'');
 a.equal(check(t,true).task.opts.A,'12');
 const m=build('【多选】以下哪些成立？\nA. 甲\nB. 乙\nC. 丙\nD. 以上全部');
 a.deepEqual(check(m).task.opts,m.opts);a.equal(check(m).restore('AC'),'AC');
});
test('行首选项比选项内容中出现的同名字母优先',()=>{
 const t=build('【多选】判断各项。\nA. 使用矩阵 A、B 的内存\nB. 复制矩阵\nC. 释放空间');
 a.equal(t.opts.A,'使用矩阵 A、B 的内存');
});
