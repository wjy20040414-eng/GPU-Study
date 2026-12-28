'use strict';
// Every network request is intercepted. No model, history or labelled question sets.
const test=require('node:test'),a=require('node:assert/strict');
const {parse}=require('../Toolbox/messages.cjs');
const {split}=require('../Toolbox/paper.cjs');
const {render}=require('../Toolbox/verdict.cjs');
const {lookup,evidence}=require('../Toolbox/tools.cjs');
const {answer}=require('../Toolbox/gateway.cjs');
const {infer}=require('../Toolbox/model.cjs');
const {audit}=require('../Toolbox/audit.cjs');
const sig=()=>new AbortController().signal;
const input=q=>({messages:[{role:'user',content:q}]});
const multi='【多选】关于 CUDA API，哪些说法不正确？\nA. cudaMemcpyAsync 就是内存分配\nB. cudaHostAlloc 分配主机内存\nC. cudaStreamCreate 同步所有设备\nD. __syncthreads 作用于整个网格';
const first='PRIVATE_FIRST_JUSTIFICATION\n判定 A=1 B=0 C=1 D=0';
const second='A=1|复制与分配不同\nB=0|主机端的内存分配\nC=1|用于建立一个流\nD=1|同步范围是块内';
const single='【单选】负责创建流的函数是哪个？\nA. cudaMemcpy\nB. cudaStreamCreate';
function mock(t,...replies){
  const calls=[];
  t.mock.method(global,'fetch',async (url,init)=>{
    a.match(url,/^http:\/\/127\.0\.0\.1:\d+\/v1\/chat\/completions$/);
    calls.push(JSON.parse(init.body));
    const value=replies.shift();
    if(value instanceof Error)throw value;
    a.ok(value,'unexpected request');
    const [content,finish_reason='stop']=Array.isArray(value)?value:[value];
    return {ok:true,json:async()=>({choices:[{finish_reason,message:{content}}],usage:{prompt_tokens:21,completion_tokens:45}})};
  });
  return calls;
}
test('快答和盲测前缀可交换，查题关闭优先于请求参考',()=>{
  for(const pair of ['【快答】【盲测】','【盲测】【快答】','【真题参考】【快答】【盲测】']){
    const t=parse(input(pair+multi));
    a.equal(t.raw,multi);a.equal(t.fast,true);a.equal(t.blind,true);a.equal(t.expanded,false);
    a.match(parse(input(pair+'查题 测试')).notice,/关闭/);
  }
});
test('默认多选独立查全，保留初选，指出遗漏和对应讲义页',async t=>{
  const calls=mock(t,first,second);
  const r=await answer(input('【盲测】'+multi),sig());
  a.equal(calls.length,2);
  a.equal(calls[1].tools,undefined);
  const c=JSON.stringify(calls[1].messages);
  a.doesNotMatch(c,/PRIVATE_FIRST|首轮.*AC|正确选项|历年卷/);
  a.match(c,/错误项|否定/);
  for(const k of 'ABCD')a.match(c,new RegExp(k+' 项资料 讲义'));
  a.match(r.output,/^AC\n/);a.match(r.output,/分歧/);
  a.match(r.output,/补选 D|漏选 D/);a.match(r.output,/ACD/);
  a.match(r.output,/讲义\s*\d+[上下]/);a.equal(r.usage.completion_tokens,90);
  a.equal(Object.keys(require.cache).some(k=>/[\\/]archive\.json$|[\\/]reference\.cjs$/.test(k)),false);
});
test('快答不复核，盲测不访问历年题',async t=>{
  const calls=mock(t,first);
  const r=await answer(input('【快答】【盲测】'+multi),sig());
  a.equal(calls.length,1);a.match(r.output,/^AC\n/);
  a.equal(Object.keys(require.cache).some(k=>/[\\/]archive\.json$/.test(k)),false);
});
test('复核一致时给出确认，不重复列出整段资料',async t=>{
  const calls=mock(t,first,second.replace('D=1','D=0'));
  const r=await infer(multi,sig());
  a.equal(calls.length,2);a.match(r.output,/两轮一致/);a.ok(r.output.length<600);
});
test('复核不明确时只标待核对，不把不确定改成确定',async t=>{
  mock(t,first,second.replace('D=1','D=?'));
  const r=await infer(multi,sig());
  a.match(r.output,/^AC\n/);a.match(r.output,/D 待核对/);a.doesNotMatch(r.output,/两轮一致/);
});
test('错误响应或截断时保留原答，不重复请求',async t=>{
  const calls=mock(t,first,new Error('disconnected'),first,[second,'length'],[first,'length']);
  for(let i=0;i<2;i++){
    const r=await infer(multi,sig());a.match(r.output,/^AC\n/);a.match(r.output,/保留首轮/);
  }
  const r=await infer(multi,sig());a.equal(r.capped,true);a.equal(calls.length,5);
});
test('低预算跳过，可取消',async t=>{
  const calls=mock(t,first);
  const r=await infer(multi,sig(),false,Date.now()+1200);
  a.equal(calls.length,1);a.match(r.output,/保留首轮/);
  const ac=new AbortController();ac.abort();
  await a.rejects(audit(split(multi),'AC',ac.signal,async()=>{}, {},Date.now()+20000),{name:'AbortError'});
});
test('缺少逐项判定时仅重新独立作答一次，禁用工具并明示修复',async t=>{
  const calls=mock(t,'B\nPRIVATE_FIRST_JUSTIFICATION','判定 A=0 B=1');
  const r=await infer(single,sig());
  a.match(r.output,/^B\n/);a.match(r.output,/首轮.*不完整/);a.equal(calls.length,2);
  a.equal(calls[1].tools,undefined);a.doesNotMatch(JSON.stringify(calls[1]),/PRIVATE_FIRST/);
});
test('多选缺少判定只重答一次，不再发起第三轮',async t=>{
  const calls=mock(t,'AC\n原话','判定 A=1 B=0 C=1 D=0');
  const r=await infer(multi,sig());a.equal(calls.length,2);a.match(r.output,/^AC\n/);
});
test('已有分歧或显式不确定时不自动覆写',async t=>{
  const calls=mock(t,'答案：A\n判定 A=0 B=1','判定 A=? B=1');
  for(let i=0;i<2;i++)a.match((await infer(single,sig())).output,/待核对/);
  a.equal(calls.length,2);
});
test('多行判定、伪造额外项、裸字母冲突都不能作为有效结果',()=>{
  for(const text of ['判定 A=1 B=0\n判定 A=0 B=1','判定 A=1 B=0 G=0','A\n判定 A=0 B=1','判定 A=0 B=1.5']){
    a.match(render(split(single),text),/待核对/);
  }
  a.match(render(split(multi),'CA\n判定 A=1 B=0 C=1 D=0'),/^AC\n/);
});
test('课件专用证据定位整词，精确 API 不被干扰项和通用段落淹没',async ()=>{
  for(const [api,i] of [['cudaMemcpyAsync',155],['cudaStreamCreate',588],['num_warps',683]]){
    const q='线程块访存、缓存和全局内存的关系，请重点解释 '+api;
    const hit=await lookup(q,sig(),false);
    a.equal(hit.refs[0]?.id,i);a.ok(hit.refs[0]?.excerpt.toLowerCase().includes(api.toLowerCase()));
    const e=await evidence('CUDA 主机和设备',api+' 的语义',sig());
    a.match(e.text,/讲义\s*\d+[上下]/);a.ok(e.text.toLowerCase().includes(api.toLowerCase()));a.ok(e.text.length<=420);
  }
  a.equal((await evidence('CUDA','cudaNoSuchApiExample12345',sig())).text,'');
});
test('中文术语找到英文课件，用户指定页码优先',async()=>{
  for(const [q,pat] of [['胖二进制',/fat binary|复合二进制/i],['页锁存储区',/pinned|锁页|页锁定/i],['流多处理机',/流式多处理器|streaming multiprocessor/i]]){
    const r=await lookup(q,sig(),false);a.match(r.refs.slice(0,2).map(x=>x.excerpt).join(' '),pat);
  }
  a.equal((await lookup('第 8 页下 cudaMemcpyAsync',sig(),false)).refs[0]?.id,15);
});
test('盲测算术经网关在模型调用前完成',async t=>{
  const calls=mock(t);
  const q='【盲测】【单选】分块 GEMM，K=80，TK=16。最后一轮 K 方向有多少个有效元素？\nA. 0\nB. 16';
  a.match((await answer(input(q),sig())).output,/^B\n/);a.equal(calls.length,0);
});
test('网关修订号与启动器源码和桌面编译产物匹配',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const rev=require('../Toolbox/settings.cjs').revision;
  a.equal(rev,'merged-05');
  for(const [file,encoding] of [['LocalNext.cs','utf8'],['DSHLocal.exe','utf16le']]){
    const bytes=fs.readFileSync(path.join(__dirname,'..','Launcher',file));
    a.ok(bytes.includes(Buffer.from(rev,encoding)),file);
    a.equal(bytes.includes(Buffer.from('merged-04',encoding)),false,file);
  }
});
test('第一轮漏判一项时仅做一次格式补全，显式问号除外',async t=>{
  const calls=mock(t,'判定 A=0','判定 A=0 B=1');
  const r=await infer(single,sig());a.equal(calls.length,2);a.match(r.output,/^B\n/);
});
test('手工复核仍检查全部选项，遇到重复判定维持首选',async t=>{
  const calls=mock(t,first,second,first,second+'\nA=1|重复判断');
  const one=await infer(multi,sig(),true);
  a.match(one.output,/^ACD\n/);a.match(one.output,/首轮 AC/);
  const two=await infer(multi,sig(),true);
  a.match(two.output,/^AC\n/);a.match(two.output,/保留首轮/);
  a.equal(calls.length,4);
});
test('复核只用本地关键词，嵌入服务启用时也不发起额外嵌入调用',async t=>{
  const retriever=require('../Toolbox/retrieval.cjs');
  const calls=mock(t);
  retriever.configure({v:18793,s:'stub'});
  try{
    const e=await evidence('主机端操作','cudaStreamCreate 用于创建流',sig());
    a.match(e.text,/cudaStreamCreate/);a.equal(calls.length,0);
  }finally{retriever.configure(null);}
});
