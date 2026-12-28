'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {split}=require('../Toolbox/paper.cjs');
const {formula,retry}=require('../Toolbox/v13-retry.cjs');
const p=split('【单选】共有 213 张图片，每组 14 张，至少需要多少组？\nA. 16\nB. 14\nC. 213\nD. 137');
const output='**待核对**　计算值与选项无匹配，请检查单位和取整方式。\n\n数值=369';
const draft='算式=ceil(213/14)';
test('算式必须由题干数字构成，结果只能命中一项',()=>{
 a.match(formula(p,draft),/^A\n/);
 a.match(formula(p,draft),/ceil\(213\/14\)/);
 for(const bad of ['算式=16','算式=16+0','算式=ceil(219/14)','算式=ceil(213/14)\nB','算式=ceil(213/14);','算式=ceil(213/14)个','算式=process.exit(0)','算式=floor(213/14)','算式=ceil(213/14)+14-14+1','算式=213-0','算式=999e1','算式=ceil(2 13/14)'])a.equal(formula(p,bad),null,bad);
 a.equal(formula({...p,opts:{...p.opts,D:'16'}},draft),null);
 a.equal(formula({...p,mode:'multi'},draft),null);
 a.equal(formula({...p,negative:true},draft),null);
});
test('单位统一，保留百分号和容量单位，拒绝混合单位',()=>{
 const q=split('【单选】38 个数中 19 个有效，利用率为多少？\nA. 10%\nB. 50%\nC. 100%');
 a.match(formula(q,'算式=19/38*100'),/^B\n.*50%/);
 const r=split('【单选】16 份数据，每份 4 B，共多少字节？\nA. 64 B\nB. 16 B\nC. 4 B');
 a.match(formula(r,'算式=16×4'),/^A\n.*64 B/);
 a.equal(formula({...r,opts:{...r.opts,C:'4 KiB'}},'算式=16×4'),null);
});
test('不向重算模型展示首答、检索或选项，保留失败结果与取消语义',async()=>{
 const ac=new AbortController(),usage={prompt_tokens:1,completion_tokens:2};
 let count=0;
 const ask=async (msg,tools)=>{
  count++;
  a.equal(tools,false);a.equal(msg.length,2);a.match(msg[1].content,/213/);
  a.doesNotMatch(JSON.stringify(msg),/137|369/);
  return {choices:[{message:{content:draft},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:4}};
 };
 const opt={paper:p,output,signal:ac.signal,usage,ask,until:Date.now()+35000};
 a.match(await retry(opt),/^A\n/);a.deepEqual(usage,{prompt_tokens:4,completion_tokens:6});
 for(const changes of [{paper:{...p,broken:true}},{until:Date.now()+1000},{photo:{uncertain:true}},{output:'**待核对**\n条件不足'},{output:'A\n16'},{output:'**待核对**\n多个选项数值相同，不能唯一定位。'}]){
  a.equal(await retry({...opt,...changes}),changes.output||output);
 }
 a.equal(count,1);
 a.equal(await retry({...opt,ask:async()=>{throw Error('offline')}}),output);
 ac.abort();await a.rejects(retry(opt),{name:'AbortError'});
});

test('计算题先列式，最后给一次数值，客户端仍先显示字母，冲突需核对',()=>{
 const v=require('../Toolbox/verdict.cjs');
 a.match(v.directive(p,false),/末行.*数值=/);
 a.match(v.render(p,'共有 213 个，每组 14 个，向上取整。\n数值=16'),/^A\n/);
 a.match(v.render(p,'数值=16\n又发现分组不同\n最终数值=14'),/^\*\*待核对/);
 a.match(v.render(p,'计算结果=14\n数值=16'),/^\*\*待核对/);
 a.match(v.render(p,'数值=16\n按每组计算。'),/^A\n/);
 a.match(v.render(p,'无法准确确定。'),/^无法/);
});
