'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {plan}=require('../Toolbox/router.cjs');
const {infer}=require('../Toolbox/model.cjs');
const x='【单选】Triton 一维向量加法，完整输出块 BLOCK_SIZE=1280，NVIDIA 每束 32 个线程，num_warps=8。平均每个硬件线程处理多少个元素？\nA. 15\nB. 3\nC. 5\nD. 25';
test('题型调度优先代入显式束数，不覆盖冲突或多解',()=>{
 const r=plan(x);a.equal(r.reason,'grounded');a.equal(r.answer.choice,'C');
 a.ok(!plan(x.replace('num_warps=8','num_warps=8，num_warps=4')).answer);
 a.ok(!plan(x.replace('25','5')).answer);
});
test('调优目标与经验指标有别，否定句不套用正向规则',()=>{
 const q='优化 CUDA 核函数的首要目标是什么？\nA. 增加线程数\nB. 提高占用率\nC. 缩短执行时间';
 a.equal(plan(q).answer?.choice,'C');a.ok(!plan(q.replace('目标是什么','目标不是什么')).answer);
});
test('模型答复复核仅纠正完整且符合原式的数值',async(t)=>{
 const q='计算 648/(3×12) 的结果是多少？\nA. 9\nB. 18\nC. 36';
 const controller=new AbortController();
 const stub=async(finish_reason,expr)=>{
    const temp=global.fetch;
    try{
     global.fetch=async(url)=>{if(!String(url).includes('chat/completions'))throw Error('offline');
       return Response.json({choices:[{message:{content:'数值=9\n'+expr},finish_reason}],usage:{completion_tokens:15}})};
     return await infer(q,controller.signal,false,Date.now()+20000,true);
    }finally{global.fetch=temp}
 };
 const y=await stub('stop','648/(3*12)');a.equal(y.rechecked,true);a.match(y.output,/^B\n/);
 a.equal((await stub('length','648/(3*12)')).rechecked,false);
 a.equal((await stub('stop','648/(6*12)')).rechecked,false);
});
