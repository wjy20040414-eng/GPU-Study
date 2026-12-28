'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const root=path.join(__dirname,'..','Toolbox');
const calc=(id,args)=>({id,type:'function',function:{name:'calculator',arguments:args}});
const valid=calc('correct','{"expression":"5+3"}');
const truncated=calc('broken','{"expression":"1000000000000000');
async function probe(rounds){
 const seen=[], evaluated=[];
 const complete=async(_url,opts)=>{
  const req=JSON.parse(opts.body);seen.push(req);
  const tools=rounds.shift();
  const message=tools?{content:'',tool_calls:tools}:{content:'计算完成，结果为 8'};
  return {ok:true,json:async()=>({choices:[{message,finish_reason:tools?'tool_calls':'stop'}],usage:{completion_tokens:7,prompt_tokens:11}})};
 };
 const local=k=>k==='./tools.cjs'?{lookup:async()=>({context:'',refs:[],cards:[]}),evaluate:s=>{evaluated.push(s);return 8}}:
  k==='./boost-math.cjs'?{recompute:()=>null}:k==='./audit.cjs'?{}:require(path.join(root,k));
 const moduleMock={exports:{}};
 const src=fs.readFileSync(path.join(root,'model.cjs'),'utf8');
 vm.compileFunction(src,['require','module','fetch'])(local,moduleMock,complete);
 const r=await moduleMock.exports.infer('请计算 5+3 是多少？',new AbortController().signal);
 assert.match(r.output,/8/);
 return {seen,evaluated};
}
test('截断的工具参数不得回传给模板，最后一次请求禁止工具',async()=>{
 const {seen,evaluated}=await probe([[truncated]]);
 assert.equal(seen.length,2);assert.ok(seen[0].tools);
 assert.deepEqual(evaluated,[]);assert.equal(seen[1].tools,undefined);
 assert.doesNotMatch(JSON.stringify(seen[1]),/broken|1000000000|"tool_calls"/);
});
test('第一轮成功、第二轮工具参数损坏时，保留有效历史并直接作答',async()=>{
 const {seen,evaluated}=await probe([[valid],[truncated]]);
 assert.equal(seen.length,3);assert.equal(seen[2].tools,undefined);
 assert.deepEqual(evaluated,['5+3']);
 assert.doesNotMatch(JSON.stringify(seen[2]),/broken|1000000000/);
 assert.equal(seen[2].messages.filter(t=>t.tool_call_id==='correct').length,1);
});
test('同轮有效与无效请求混合时，保留有效请求及其对应结果',async()=>{
 const {seen,evaluated}=await probe([[truncated,valid,{id:'file',function:{name:'other',arguments:'{}'}}]]);
 assert.deepEqual(evaluated,['5+3']);
 const messages=seen[1].messages;
 assert.deepEqual(messages.find(x=>x.role==='assistant').tool_calls,[valid]);
 assert.deepEqual(messages.filter(x=>x.role==='tool').map(x=>x.tool_call_id),['correct']);
});
test('非对象、未知函数、无标识符和重复标识符不构造失配的历史',async()=>{
 for(const bad of [null,{},calc('bad','null'),calc('bad','[]'),calc('bad','{}'),calc('',{expression:'9+2'}),{id:'x',function:{name:'other',arguments:'{}'}}]){
  const {seen,evaluated}=await probe([[bad]]);
  assert.deepEqual(evaluated,[]);assert.equal(seen[1].tools,undefined);
  assert.ok(!seen[1].messages.some(m=>m.role==='tool'||m.tool_calls));
 }
 const {evaluated}=await probe([[valid,valid]]);assert.deepEqual(evaluated,['5+3']);
});

