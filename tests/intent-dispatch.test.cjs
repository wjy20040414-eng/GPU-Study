'use strict';
const a=require('node:assert/strict'),{test}=require('node:test');
const {plan}=require('../Toolbox/router.cjs');
const {decide,validate,request,describe}=require('../Toolbox/intent-dispatch.cjs');
const prefix='图像宽41高21，按每线程一像素，16×8 线程块组成最小网格。';
const opts='\nA. 4\nB. 13\nC. 36\nD. 45';
const q=prefix+'总共生成多少个 warp？'+opts;
const odd=prefix+'本次派发的线程束有几个？'+opts;
const proof={intent:'grid_warps',scope:'grid',negative:false,params:{w:41,h:21,bx:16,by:8}};
const top=[{id:'grid_warps',prob:.7},{id:'mixed',prob:.2},{id:'grid_blocks',prob:.05}];
const simulated={ready:true,rank:async()=>top,extract:async()=>proof};
test('不确定表述须先获得候选和独立结构化参数',async()=>{
 a.equal(plan(odd).answer,null);
 const d=await decide(odd,simulated);
 a.equal(d.answer?.choice,'C');a.equal(d.trace.structured,'used');
 a.ok(describe(d).includes('41'));a.ok(!JSON.stringify(d.trace).includes('图像'));
});
test('提示词不发送四个选项、旧答案或默认数字',()=>{
 const req=request(plan(q),['grid_warps']);
 const text=JSON.stringify(req.messages);
 a.doesNotMatch(text,/A\. 4|B\. 13|D\. 45|13\/36|C\. 36|32/);
 a.equal(req.temperature,0);a.equal(req.chat_template_kwargs.enable_thinking,false);
});
test('宽度和块宽交换、缺少参数、伪造默认值、不同范围和额外键全部拒绝',()=>{
 const p=plan(q);
 a.ok(validate(p,proof,['grid_warps']));
 for(const bad of [{scope:'block'},{negative:true},{intent:'mixed'},{choice:'C'},{params:{w:41}},
  {params:{w:16,h:21,bx:41,by:8}},{params:{...proof.params,warp:32}},{params:{...proof.params,by:45}}])
    a.equal(validate(p,{...proof,...bad},['grid_warps']),false);
});
test('原文证据必须能回指',()=>{
 const p=plan(q);p.facts.h.start++;
 a.equal(validate(p,proof,['grid_warps']),false);
});
test('高相似度、超时、结构错误和模型虚构都不能单独锁定答案',async()=>{
 for(const extract of [async()=>{throw Error('timeout')},async()=>null,async()=>({...proof,params:{...proof.params,w:45}})]){
   const d=await decide(odd,{...simulated,extract});a.equal(d.answer,null);
 }
 a.equal((await decide(odd,{...simulated,rank:async()=>[]})).answer,null);
});
test('明确结果不接受模型篡改，复核时呈现分歧',async()=>{
 const d=await decide(q,{...simulated,review:true,extract:async()=>({...proof,intent:'mixed'})});
 a.equal(d.answer?.choice,'C');a.ok(d.trace.conflict);a.match(describe(d),/分歧|不同/);
});
test('快答、否定判断和无服务时不触发额外推理',async()=>{
 let calls=0;const rank=async()=>{calls++;return top};
 for(const [ask,flags] of [[odd,{fast:true}],['以下错误的是哪项？'+q,{}],[odd,{ready:false}]]){
  a.equal((await decide(ask,{...simulated,rank,...flags})).answer,null);
 }
 a.equal(calls,0);
});
test('多公式同目标的数值冲突送复核',()=>{
 const policy=require('../Toolbox/intent-policy.cjs');
 const d=policy.plan(q,{kind:'二维网格',value:'4',choice:'A'});
 a.equal(d.answer,null);a.ok(d.conflict);
});
test('取消信号阻止新请求',async()=>{
 const c=new AbortController();c.abort();
 await a.rejects(decide(q,{...simulated,signal:c.signal}),{name:'AbortError'});
});
test('同一参数前后矛盾时拦住猜题，直接展示冲突条件',async()=>{
 const {answer}=require('../Toolbox/gateway.cjs');
 const content=prefix+'又给出线程块大小为8×8。总共生成多少个warp？'+opts;
 const r=await answer({messages:[{role:'user',content}],tools:[{}]},new AbortController().signal);
 a.match(r.output,/冲突/);a.match(r.output,/16/);a.match(r.output,/8/);
 a.doesNotMatch(r.output,/^[A-F]/);
});
test('明确更改尺寸保留本题覆盖的参数',async()=>{
 const content='【公共条件】\n'+prefix+'\n【本题】\n线程块改为32×8。全网格一共生成多少个 warp？\nA. 36\nB. 48';
 const d=await decide(content,{ready:false});
 a.equal(d.answer?.choice,'B');a.equal(d.notice,undefined);
});
