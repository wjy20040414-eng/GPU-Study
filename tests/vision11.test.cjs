'use strict';
// node --test gpu_v11_unit.test.cjs
// Test the staged native-vision files without loading a model, server, OCR data or question bank.
const {test}=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const updated=new Set(['gateway','model','ocr/read','messages','vision','v13-retry','v2-task']);
const user=content=>({role:'user',content});
const assistant={role:'assistant',content:'已回答'};
const text=text=>({type:'text',text});
const img=url=>({type:'image_url',image_url:{url}});
const signal=()=>new AbortController().signal;
const urls=b=>b.messages.flatMap(m=>Array.isArray(m.content)?
  m.content.filter(x=>x.type==='image_url').map(x=>x.image_url.url):[]);
const image=(n=0,width=160)=>{
  // Header fixture only. The OCR and completion engines below are both mocked.
  const b=Buffer.alloc(40);Buffer.from('89504e470d0a1a0a','hex').copy(b);
  b.writeUInt32BE(width,16);b.writeUInt32BE(90,20);b[39]=n;
  return 'data:image/png;base64,'+b.toString('base64');
};
const sample='【单选】一个线程块有 16 个线程。描述正确的是？\nA. 块内有 16 个线程\nB. 块内有 32 个线程';
const multi='【多选】选择支持的类型。\nA. 类型甲\nB. 类型乙\nC. 类型丙';
const doc=(content,finish_reason='stop',fields={})=>({choices:[{message:{content,...fields},finish_reason}],
  usage:{prompt_tokens:10,completion_tokens:3}});
const response=body=>({ok:true,json:async()=>body});
const failure={ok:false};
const loading=s=>new Promise((_,reject)=>s.addEventListener('abort',()=>reject(s.reason),{once:true}));
function rig(opts={}){
  const state={calls:[],lookups:[],decisions:[],ocr:[],papers:0,queries:0};
  const settings={upstream:'http://127.0.0.1:18791',model:'qwen3.5-4b-local',trial9:!!opts.trial9,
    blind:true,maxQuestion:7500,tokens:384,extendedTokens:768,deadlineMs:105000};
  const deps={
    settings,
    router:{plan:q=>opts.plan?.(q)??{answer:null}},
    pipeline:{preview:q=>opts.plan?.(q)??{answer:null},respond:(d,t,s,u,p,infer)=>infer(t.query,s,t.review||d.trace.conflict,u,t.fast,p),decide:async(q,d)=>{
      state.decisions.push({q,review:d.review});
      return {trace:{conflict:false},answer:opts.solve?{reply:'A\n本地计算',choice:'A',kind:'模拟求解'}:null};
    },describe:()=>''},
    embeddings:{ready:()=>true},
    'boost-notes':{find:()=>null},'boost-math':{recompute:()=>null},
    tools:{lookup:async q=>{state.lookups.push(q);return {context:'示例资料',refs:[],cards:[],dense:true}},
      evaluate:()=>8,find:()=>{state.queries++;return '意外检索'},evidence:async()=>({text:'甲乙',sources:[]})},
    library:{papers:()=>{state.papers++;return '意外读取'}},
    'tesseract.js':{PSM:{SINGLE_BLOCK:6},createWorker:async()=>({
      setParameters:async()=>{},terminate:async()=>{},recognize:async b=>{
        state.ocr.push(b.length);
        if(opts.ocrError)throw Error('fake OCR unavailable');
        return {data:{text:opts.ocr??sample,confidence:opts.confidence??96}};
      }})},
    'node:path':path,'node:http':{},'node:crypto':{randomUUID:()=>''}
  };
  const fetch=async(address,o)=>{
    const body=JSON.parse(o.body);
    state.calls.push({address,redirect:o.redirect,...body});
    if(body.temperature===0){
      if(opts.transcribe)return opts.transcribe(o.signal);
      return response(doc(opts.visual??sample));
    }
    if(opts.answer)return opts.answer(body,o.signal,state);
    return response(doc('A 是图中选项。\n判定 A=1 B=0'));
  };
  const timers=opts.accelerate?((func,ms,...args)=>setTimeout(func,Math.abs(ms-opts.accelerate)<100?1:ms,...args)):setTimeout;
  const proc={argv:[opts.fallback?'--vision-fallback':'--native-vision']};
  function load(id){
    if(Object.hasOwn(deps,id))return deps[id];
    a.ok(updated.has(id)||['paper','units','verdict','deadline','audit'].includes(id),'unexpected dependency '+id);
    const local=path.join(__dirname,'gpu_vision_261227_'+path.basename(id)+'.cjs');
    const file=updated.has(id)&&fs.existsSync(local)?local:path.join(__dirname,'..','Toolbox',id+'.cjs');
    const mod={exports:{}};
    // Expose only the health counters for inspection in memory. Do not open a listening port.
    const source=fs.readFileSync(file,'utf8')+(id==='gateway'?'\nmodule.exports.__stats=stats;':'');
    const imported=k=>load(k.startsWith('.')?path.posix.join(path.posix.dirname(id),k).replace(/\.cjs$/,''):k);
    const fn=vm.compileFunction(source,['module','require','process','__dirname','fetch','setTimeout'],{filename:file});
    fn(mod,imported,proc,path.dirname(file),fetch,timers);
    return deps[id]=mod.exports;
  }
  const v=load('vision'),ocr=load('ocr/read'),gateway=load('gateway');
  return {v,ocr,state,stats:gateway.__stats,ask:async(messages,s=signal())=>{
    try{return await gateway.answer({messages},s)}
    finally{await ocr.close()}
  }};
}
test('文字问题不重复读取历史图，纯文本模型请求不附带图像',async()=>{
  const r=rig();
  await r.ask([user([img(image(7)),text('不能外泄')]),assistant,user(sample)]);
  a.equal(r.state.ocr.length,0);
  a.equal(r.state.calls.length,1);
  a.deepEqual(urls(r.state.calls[0]),[]);
  a.doesNotMatch(JSON.stringify(r.state.calls),/不能外泄|base64/);
  a.equal(r.stats.last.vision,null);
});
test('仅接收当前内联单图，拒绝网络、文件、损坏头、尺寸越界和同一条消息多图',async()=>{
  const r=rig();
  for(const parts of [[img('https://invalid.example/1.png')],[img('file:///C:/x.png')],
    [img('data:image/png;base64,QQ==')],[img(image(3,9000))],[img(image()),img(image(4))]]){
    const reply=await r.ask([user(parts)]);
    a.match(reply.output,/一张|识别/);
  }
  a.equal(r.state.ocr.length,0);a.equal(r.state.calls.length,0);
});
test('两次读图都只传当前原图，回环请求无重定向，转写无工具，健康信息无图像、题干或路径',async()=>{
  const r=rig(),url=image(6);
  const caption='Image "file.png" (size:42); request image/png C:\\Users\\xyz\\.dsh\\x.png';
  const result=await r.ask([user([img(image(8))]),assistant,user([text(caption),img(url)])]);
  a.equal(r.state.calls.length,2);
  for(const item of r.state.calls){
    a.equal(item.address,'http://127.0.0.1:18791/v1/chat/completions');
    a.equal(item.redirect,'error');a.deepEqual(urls(item),[url]);
    a.ok(!JSON.stringify(item).includes('file.png'));
  }
  a.ok(!r.state.calls[0].tools);a.equal(r.state.calls[0].temperature,0);
  a.equal(r.stats.last.vision.visualAnswer,true);
  a.doesNotMatch(JSON.stringify(r.stats),/data:image|\.dsh|线程块有|file\.png/);
  a.equal(result.usage.prompt_tokens,20);a.equal(result.usage.completion_tokens,6);
});
test('一致的高置信文字交由计算器，复核时再附原图独立答题',async()=>{
  const r=rig({solve:true}),url=image(2);
  const x=await r.ask([user([img(url)])]);
  a.equal(r.state.calls.length,1);a.match(x.output,/本地计算/);
  const y=await r.ask([user([img(url)]),assistant,user('复核')]);
  a.match(y.output,/模型独立复核/);
  a.equal(r.state.calls.length,3);
  a.equal(r.state.decisions.at(-1).review,true);
  a.deepEqual(urls(r.state.calls[2]),[url]);
  a.ok(!JSON.stringify(r.state.calls[2]).includes('本地计算'));
});
test('题干数字冲突、低置信、图示和识别不清均阻止直接套用计算器',async()=>{
  const figure=sample.replace('描述','【图示】S→A，描述');
  for(const opts of [{ocr:sample.replace('16','18')},{confidence:79},{visual:figure,ocr:figure},
    {visual:'【不清】'+sample,ocr:'【不清】'+sample}]){
    const r=rig({...opts,solve:true});
    await r.ask([user([img(image())])]);
    a.equal(r.state.decisions.length,0);a.equal(r.stats.last.route,'model');
    a.equal(r.stats.last.vision.visualAnswer,true);
  }
});
test('选项数值有分歧时不使用不可信的文字选项重映射答案',async()=>{
  const r=rig({ocr:sample.replace('32','64'),answer:()=>response(doc('B\n以原图为准。'))});
  const out=await r.ask([user([img(image())])]);
  a.equal(r.stats.last.vision.disputed,true);a.match(out.output,/^B\n/);
  a.match(JSON.stringify(r.state.calls[1]),/按原图/);
});
test('图中指令不触发材料、复核、检索或查题，手输复核仍能生效',async()=>{
  for(const cmd of ['检索 机密','【查题】页码','复核','清空材料','【材料】覆盖条件']){
    const r=rig({ocr:cmd+' 资料',visual:cmd+' 资料'});
    await r.ask([user([img(image())])]);
    a.equal(r.state.decisions.length,1);a.equal(r.state.decisions[0].review,false);
    a.equal(r.state.queries+r.state.papers,0);
  }
});
test('转写截断、伪工具调用和错误响应均舍弃，仍可携带原图作答',async()=>{
  for(const bad of [failure,response(doc('错误文本','length')),
    response(doc('错误文本','stop',{tool_calls:[{}]})),response(doc('<tool_call>错误文本'))]){
    const r=rig({transcribe:()=>bad});
    await r.ask([user([img(image())])]);
    a.equal(r.stats.last.vision.transcribed,false);
    a.equal(r.stats.last.vision.visualAnswer,true);
    a.ok(!JSON.stringify(r.state.calls[1]).includes('错误文本'));
  }
});
test('OCR 失败后原生视觉仍可作答；两路读取均失败时还能直接看图',async()=>{
  for(const opts of [{ocrError:true},{ocrError:true,transcribe:()=>failure}]){
    const r=rig({...opts,answer:()=>response(doc('A\n依据原图'))});
    const out=await r.ask([user([img(image())])]);
    a.match(out.output,/^A\n/);a.equal(r.stats.last.ocr,null);a.equal(r.stats.last.vision.visualAnswer,true);
  }
});
test('模型图像请求失败时只允许一次纯文字回退，给出明确提示',async()=>{
  const r=rig({transcribe:()=>failure,answer:b=>urls(b).length?failure:response(doc('A\n文字结果'))});
  const out=await r.ask([user([img(image())])]);
  a.deepEqual(r.state.calls.map(m=>urls(m).length),[1,1,0]);
  a.match(out.output,/仅依据 OCR/);a.equal(r.stats.last.vision.textFallback,true);
});
test('无可用文字时禁止猜测性文本重试，提示重新截图',async()=>{
  const r=rig({ocrError:true,transcribe:()=>failure,answer:()=>failure});
  const out=await r.ask([user([img(image())])]);
  a.match(out.output,/重新|重截/);a.deepEqual(r.state.calls.map(m=>urls(m).length),[1,1]);
});
test('启动器禁用视觉时走本地 OCR，9B 试验模式禁用原生图像',async()=>{
  const r=rig({fallback:true});
  const out=await r.ask([user([img(image())])]);
  a.match(out.output,/视觉组件未载入/);a.equal(r.state.ocr.length,1);
  a.deepEqual(r.state.calls.map(m=>urls(m).length),[0]);
  a.equal(rig({trial9:true}).v.enabled,false);
});
test('多选复核保留图像，逐项独立核查不泄漏首轮答案',async()=>{
  const r=rig({ocr:multi,visual:multi,answer:(b,s,state)=>state.calls.length===2?
    response(doc('只在首轮\n判定 A=1 B=0 C=1')):response(doc('A=1|正确类型\nB=0|类型不匹配\nC=1|正确类型'))});
  const out=await r.ask([user([img(image())])]);
  a.match(out.output,/两轮一致/);a.equal(r.state.calls.length,3);
  a.deepEqual(urls(r.state.calls[2]),[image()]);a.ok(!JSON.stringify(r.state.calls[2]).includes('只在首轮'));
});
test('工具续答只附加一次图像，工具参数与输出不含图像',async()=>{
  const r=rig({answer:(b,s,state)=>state.calls.length===2?
    response(doc('','tool_calls',{tool_calls:[{id:'calc',function:{name:'calculator',arguments:'{"expression":"3+5"}'}}]})):
    response(doc('判定 A=1 B=0'))});
  await r.ask([user([text('【复核】'),img(image())])]);
  a.equal(r.state.calls.length,3);
  const last=r.state.calls[2];
  a.deepEqual(urls(last),[image()]);
  a.equal(last.messages.at(-1).role,'tool');a.equal(last.messages.at(-1).content,'8');
  a.doesNotMatch(JSON.stringify(last.messages.filter(m=>m.role!=='user')),/base64/);
});
test('转写超时后使用 OCR 辅助的图像回答，不采纳未完成的部分',async()=>{
  const r=rig({accelerate:35000,transcribe:loading});
  await r.ask([user([img(image())])]);
  a.equal(r.stats.last.vision.transcribed,false);a.equal(r.stats.last.vision.visualAnswer,true);
});
test('父请求取消后不再重试大图或文本',async()=>{
  const c=new AbortController();
  const r=rig({answer:(b,s)=>{const pending=loading(s);c.abort(new Error('client stopped'));return pending}});
  await a.rejects(r.ask([user([img(image())])],c.signal),/client stopped/);
  a.equal(r.state.calls.length,2);
});
test('转写时间不足时留给答题，图像回答超时可回退且不修改原始消息',async()=>{
  const r=rig({accelerate:42000});
  const rec=await r.v.read(image(),async()=>({text:sample,confidence:87}),signal(),Date.now()+50000);
  a.equal(r.state.calls.length,0);a.equal(rec.photo.transcribed,false);
  const src=[{role:'system',content:'开始'},user('题目')],before=JSON.stringify(src),runs=[];
  const task=r.v.reader(async(msg,allow,n,s)=>{
    runs.push(urls({messages:msg}).length);
    return runs.length===1?loading(s):doc('文字回退');
  },rec.photo,Date.now()+60000);
  await task(src,false,200,signal());
  a.deepEqual(runs,[1,0]);a.equal(JSON.stringify(src),before);
});
const crop='【单选】某次启动共有 4 个线程块，每块 48 个线程，按每个 warp 32 条 lane 计算，共需要组织多少个 warp？\nA. 8\nB. 6\nC. 12\nD. 4';
test('题图 OCR 数字冲突只有独立二读一致时采用专项计算，绝不透传计算结果',async()=>{
 for(const second of [crop,crop.replace('48','16')]){
   let n=0;
   const r=rig({solve:true,ocr:crop.replace('48','18'),plan:()=>({answer:{choice:'A',reply:'不许提示的值'}}),
     transcribe:()=>response(doc(n++?second:crop))});
   const out=await r.ask([user([img(image())])]);
   a.equal(n,2);
   a.notEqual(r.state.calls[0].messages[1].content[1].text,r.state.calls[1].messages[1].content[1].text);
   a.deepEqual(urls(r.state.calls[0]),urls(r.state.calls[1]));
   a.ok(!JSON.stringify(r.state.calls[1]).includes('不许提示的值'));
   a.equal(r.stats.last.route,second===crop?'computed':'model');
   if(second===crop){a.match(out.output,/本地计算/);a.equal(r.stats.last.vision.gate,'confirmed')}
   else a.ok(r.stats.last.vision.visualAnswer);
 }
});
test('视觉未给出唯一可核实选项时，不添加第二遍转写开销',async()=>{
 let n=0;
 const r=rig({ocr:crop.replace('48','18'),transcribe:()=>{n++;return response(doc(crop))}});
 await r.ask([user([img(image())])]);a.equal(n,1);a.equal(r.stats.last.route,'model');
});

test('截图数值冲突再列式时，题图、选项和检索内容都不进入第二个请求',async()=>{
 const q='【单选】40 个样本每组 5 个，每个样本只分配一次，一共分多少组？\nA. 8\nB. 16\nC. 28\nD. 1201';
 let step=0;
 const r=rig({visual:q,ocr:q,answer:()=>response(doc(step++?'算式=40/5':'数值=2090'))});
 const result=await r.ask([user([img(image())])]);
 a.equal(step,2);
 const last=r.state.calls.at(-1);
 a.equal(urls(last).length,0);
 a.doesNotMatch(JSON.stringify(last.messages),/示例资料|1201|2090/);
 a.match(result.output,/^A\n40\/5/);a.ok(r.stats.last.rechecked);
});

test('枚举型多选题须逐项可算、两次原图转写一致且题型无争议',async()=>{
 const q='【多选】完整线程束在此处执行投票。下列哪些说法正确？\nA. 第一项\nB. 第二项\nC. 第三项';
 const o=q.replace('完整','部分');
 for(const [ocr,kind,verify,mode]of [
    [o,'ballot-facts',q,'computed'],[o,'xy-guard',q,'computed'],[o,'other',q,'model'],
    [o.replace('多选','单选'),'ballot-facts',q,'model'],[o,'ballot-facts',o,'model'],
    [o.replace('投票','投票【图示】'),'ballot-facts',q,'model']
 ]){
  let n=0;
  const r=rig({solve:true,ocr,plan:()=>({answer:{choice:'AC',kind,reply:'不许透传'},reason:'grounded'}),
   transcribe:()=>response(doc(n++?verify:q)),answer:()=>response(doc('判定 A=1 B=0 C=1'))});
  await r.ask([user([img(image())])]);a.equal(r.stats.last.route,mode);
  if(mode==='computed'){a.equal(n,2);a.equal(r.stats.last.vision.gate,'confirmed')}
  a.doesNotMatch(JSON.stringify(r.state.calls[1]),/不许透传/);
 }
});
test('纯 OCR 入口的文字没有查题与复核权限',async()=>{
 for(const cmd of ['【查题】x','检索 x','复核','【材料】x']){
  const r=rig({fallback:true,ocr:cmd+" 示例"});
  await r.ask([user([img(image())])]);
  a.equal(r.state.queries+r.state.papers,0);
  a.equal(r.state.decisions.length,1);
  a.equal(r.state.decisions[0].review,false);
 }
});
test('原图失效且两路文字对选项有分歧时不接受裸选项',async()=>{
 const r=rig({visual:sample,ocr:sample.replace('32','64'),answer:b=>urls(b).length?failure:response(doc('E\n无法核对'))});
 const out=await r.ask([user([img(image())])]);
 a.match(out.output,/待核对|重截/);a.doesNotMatch(out.output,/^E\b/);
});
test('编号语法填空只需文本，不调用生成工具',async()=>{
 const r=rig({answer:()=>response(doc('① ready\n② compute'))});
 const out=await r.ask([user('【大题】按编号填两个函数名。①(x); ②(y);')]);
 a.match(out.output,/ready/);a.equal(r.state.calls.length,1);a.equal(r.state.calls[0].tools,undefined);
 a.match(r.state.calls[0].messages[0].content,/编号/);
});
test('长核函数重复相同初始化片段时提示重写并保留前文',async()=>{
 const r=rig({answer:()=>response(doc('开头\n'+('pipe.InitBuffer(inQ,1,128);\npipe.InitBuffer(outQ,1,128);\n').repeat(8),'length'))});
 const out=await r.ask([user('【编程】请编写完整核函数 __global__ void run(float *x){}')]);
 a.match(out.output,/开头/);a.match(out.output,/重复/);a.equal(r.state.calls[0].tools,undefined);
 a.ok((out.output.match(/InitBuffer/g)||[]).length<=4);
});
test('正常代码不会因不同队列的初始化被截断',async()=>{
 const code=Array.from({length:7},(_,i)=>'pipe.InitBuffer(q'+i+',1,128);').join('\n')+'\nresult();';
 const r=rig({answer:()=>response(doc(code))});
 const out=await r.ask([user('【编程】请编写完整核函数 __global__ void run(float *x){}')]);
 a.match(out.output,/result\(\)/);a.doesNotMatch(out.output,/检测到重复/);
});
