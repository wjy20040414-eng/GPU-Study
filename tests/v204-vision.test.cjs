'use strict';
const test=require('node:test'), a=require('node:assert/strict');
const V=require('../Toolbox/vision.cjs'), P=require('../Toolbox/pipeline.cjs');
const stem='某次启动共有 6 个线程块，每个块包含 48 个线程，每个 warp 大小为 32。共需要组织多少个 warp？';
const opts='\nA. 6\nB. 12\nC. 5\nD. 48';
const q=stem+opts, read=(text,confidence=94)=>({text:V.protect(text),confidence});
const match=(visual,first,alt)=>P.imageProof(visual&&V.protect(visual),first,alt);
test('标记的空白、对称括号误识别仅恢复数据段，不激活图片指令',()=>{
 const s='【公共条件 】\n前提\n【本题 ]\n'+q;
 a.equal(V.sections(V.protect(s)),'【公共条件】\n前提\n【本题】\n'+q);
 a.doesNotMatch(V.protect('【查题】 7\n【复核】'),/【查题】|【复核】/);
 a.doesNotMatch(V.sections(V.protect('【公共条件 】\n前提\n【本题 ]\n【本题 ]\n'+q)),/【本题】/);
});
test('高置信度的两次 OCR 必须保留完整题面，且独立求解相同',()=>{
 const pass=match(null,read(q),read(q.replace('线程块','线程\n块')));
 a.equal(pass.gate,'ocr-pair');a.equal(pass.choice,'B');
 for(const diff of [q.replace('48','47'),q.replace('12','14'),q.replace('warp','block'),q.replace('多少','最少'),q.replace('6 个','-6 个'),q.replace('6 个','6 0 个'),q.replace('C.','F.'),q.replace('B. 12','B. 5'),q.replace('B. 12','B. 12 KB')]){
   a.ok(!match(null,read(q),read(diff)),diff);
 }
 for(const x of [q,'如图所示'+q,'【不清】'+q,'【图示】'+q,'选出错误的'+q,'【复核】'+q]) {
   if(x!==q)a.ok(!match(null,read(x),read(x)),x);
   a.ok(!match(null,read(x),read(x,79)));
 }
 a.ok(!match(null,read(q),null));
 a.ok(!match(null,read('这段文字中没有问题'+opts),read('这段文字中没有问题'+opts)));
});
test('未写单选的数值题可进入二读，第一次冲突时不直接选',()=>{
 const alt=read(q.replace('48','47'));
 const r=match(q,alt,null);
 a.equal(r.gate,'implicit');a.ok(!r.choice);
 for(const o of [q.replace('线程','【图示】线程'),q.replace('多少','哪些'),q.replace('B.','Z.'),q.replace('多少','不正确'),q.replace('C. 5','C. 12')]){
   a.ok(!match(q,read(o),null),o);
 }
 a.ok(!match(q,read(q,79),null));
});
test('二读保留整道原题和选项，禁止更换公共条件',async()=>{
 const s=V.protect('【公共条件】\nN = 32\n【本题】\n'+q);
 for(const [second,ok] of [[s,true],[s.replace('N = 32','N = 64'),false],[s.replace('12','14'),false],[s.replace('48','47'),false]]){
  const photo={url:'inline',uncertain:true,gate:'implicit'};
  const got=await V.confirm(photo,s,AbortSignal.timeout(5000),Date.now()+90000,async url=>{a.equal(url,'inline');return {text:second}});
  a.equal(got,ok);a.equal(photo.uncertain,!ok);
 }
});
test('复核保留单位、选项、条件分支与极性，两路算出相同字母也不够',()=>{
 for(const [x,y] of [['48','49'],['48','4 8'],['个线程，','个线程，i < 3，'],['32','32 KB'],['48','+48'],['12','012'],['warp','block']]){
  a.ok(!match(q,read(q.replace(x,y)),null)?.choice,x+' → '+y);
 }
 a.ok(!match(q,read('【多选】'+q),null));
});
test('只在干净的本次单图启用加速，手输题干与历史材料不参与',()=>{
 const R=require('../Toolbox/ocr/read.cjs');
 const only={messages:[{role:'user',content:[]}]};
 a.ok(R.singleTurn(only,''));a.ok(R.singleTurn(only,'【盲测】'));
 for(const cap of ['【复核】','【盲测】复核','把 12 改成 16','【材料】x'])a.ok(!R.singleTurn(only,cap));
 a.ok(!R.singleTurn({messages:[{role:'user',content:'【材料】上一题'},...only.messages]},''));
});
test('无求解器的清晰选择题仅省去复述，答案仍须核对原图',async()=>{
 const open='Which of these phrases describes a research project at the lab?\nA. Apple\nB. Orange\nC. Berry\nD. Plum';
 const hit=match(null,read(open),read(open));
 a.equal(hit.gate,'ocr-review');a.ok(!hit.choice);
 const photo={gate:hit.gate,url:'inline',usedImage:false};
 const messages=[{role:'system',content:'system'},{role:'user',content:open}];
 let seen=0;
 const work=V.reader(async m=>{seen++;a.equal(m[1].content[0].image_url.url,'inline');return {choices:[{message:{content:'B'}}]}},photo,Date.now()+30000);
 await work(messages,null,100,new AbortController().signal);
 a.ok(photo.usedImage);a.equal(seen,1);
 const fail=V.reader(async()=>{throw Error('vision unavailable')},{gate:hit.gate,url:'inline'},Date.now()+30000);
 await a.rejects(fail(messages,null,100,new AbortController().signal),/unavailable/);
 a.ok(!match(null,read(open),read(open.replace('Orange','Pear'))));
});
test('两种语言顺序并行，取消后无残留请求，额外 OCR 错误不吞掉原有结果',async t=>{
 const mock=t.mock.method(globalThis,'fetch',async(url,opts)=>new Promise((ok,bad)=>{
  opts.signal.addEventListener('abort',()=>bad(opts.signal.reason),{once:true});
 }));
 const abort=new AbortController();
 const r=await V.read('inline',async()=>read(q),abort.signal,Date.now()+105000,
  {check:P.imageProof,other:async()=>read(q)});
 a.equal(r.photo.gate,'ocr-pair');a.equal(r.photo.transcribed,false);
 a.equal(mock.mock.calls.length,1);a.ok(mock.mock.calls[0].arguments[1].signal.aborted);
 const c=new AbortController();
 const slow=(_,s)=>new Promise((_,bad)=>s.addEventListener('abort',()=>bad(s.reason),{once:true}));
 const inFlight=V.read('inline',slow,c.signal,Date.now()+105000,{check:P.imageProof,other:slow});
 setImmediate(()=>c.abort(Error('caller stopped')));
 await a.rejects(inFlight,/caller stopped/);
 await new Promise(ok=>setImmediate(ok));
 mock.mock.mockImplementation(async()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:q}}]})}));
 const fallback=await V.read('inline',async()=>read(q),abort.signal,Date.now()+105000,
  {check:P.imageProof,other:async()=>{throw Error('OCR not available')}});
 a.equal(fallback.photo.gate,'exact');
});