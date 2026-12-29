'use strict';
const http = require('node:http');
const { withDeadline } = require('./deadline.cjs');
const { randomUUID } = require('node:crypto');
const { host, port, id, context, version, maxBody, trial9, model, revision, deadlineMs } = require('./settings.cjs');
const { prepare } = require('./ocr/read.cjs');
const Vision=require('./vision.cjs');
const { parse, present } = require('./messages.cjs');
const Intent = require('./pipeline.cjs');
const { infer } = require('./model.cjs');
const embedding = require('./embeddings.cjs');

// No questions, keys, file paths, chat messages or answers are persisted.
const stats = { active: 0, computed: 0, model: 0, clarify: 0, titles: 0, failed: 0, last: null };
async function answer(data, signal) {
  const until=Date.now()+deadlineMs;
  const input = await prepare(data, signal, until, Intent.imageProof);
  const photo=input.photo;
  signal.throwIfAborted();
  if(input.notice) return { output: input.notice };
  const t = parse({ ...input.data, currentPhoto: !!(input.ocr||photo) });
  if (t.title) {
    stats.titles++;
    return { output: t.title };
  }
  if (t.notice) return { output: t.notice };
  if (t.search) return {output:await require('./tools.cjs').find(t.search,signal)};
  if (t.papers!==undefined) return {output:require('./library.cjs').papers(t.papers)};
  if(photo||input.ocr)t.query=Vision.sections(t.query);
  // Only pay for a second image-only read when a local result could be used.
  // A caption, a shared stem or a different question must not inherit this check.
  if(['recheck','enumerated','implicit'].includes(photo?.gate)&&!t.shared&&!t.fast&&t.raw===photo.transcript){
    const candidate=Intent.preview(t.query);
    const eligible=photo.gate==='recheck'||photo.gate==='implicit'||candidate.enumerated||(candidate.reason==='grounded'&&
      ['xy-guard','ballot-facts','regroup-paths'].includes(candidate.answer?.kind));
    if(eligible&&candidate.answer?.choice&&!candidate.conflict&&!candidate.blocked)
      await Vision.confirm(photo,t.raw,signal,until);
  }
  // With ambiguous fields, ask the native model to inspect the original, not a guessed parse.
  const reviewImage=()=>({answer:null,trace:{reason:'visual-review',intent:null,conflict:false,checks:0,structured:'off'}});
  let decision=photo?.uncertain?
    reviewImage():
    await Intent.decide(t.query,{signal,ready:embedding.ready(),review:t.review,fast:t.fast,until});
  // Preview is never the answer. Re-validate against the normal pipeline and final scope.
  const mismatch=photo?.checked&&(t.raw!==photo.transcript||t.shared||decision.trace.conflict||
    decision.answer?.choice!==photo.checked.choice||decision.answer?.kind!==photo.checked.kind);
  if(mismatch||(photo?.gate==='ocr-review'&&(decision.answer||decision.notice))){
    photo.gate='blocked';photo.uncertain=true;photo.rawOptions=true;
    decision=reviewImage();
  }
  const math=decision.answer;
  if(decision.notice){
    stats.clarify++;
    stats.last={route:'clarify',method:'参数核对',intent:decision.trace};
    return {output:decision.notice};
  }
  let r;
  if (math) {
    r={output:math.reply};
    if (t.review && embedding.ready()) {
      // The second pass sees the question, not the first verdict or a candidate answer.
      try {
        const second=await withDeadline(s=>infer(t.query,s,true,Math.min(until,Date.now()+55000),false,photo),signal,55000);
        const other=String(second.output||'').trim();
        const key=other.match(/^([A-F]+)(?:\s|$)/)?.[1];
        const conflict=math.choice && key && key!==math.choice;
        r={...second,output:math.reply+'\n\n**'+(conflict?'两次结论不同，请核对代入条件':'模型独立复核')+
          '**\n\n'+present(other,second.capped),capped:false};
      } catch (err) {
        signal.throwIfAborted();
        r.output+='\n\n模型复核未完成，上方保留本地计算器的结果。';
      }
    }
  } else {
    try {
      r=await Intent.respond(decision,t,signal,until,photo,infer);
    }catch(err){
      signal.throwIfAborted();
      if(!photo?.noText)throw err;
      return {output:'原生视觉和文字识别均未能读清本题，请重截完整题图或发文字。'};
    }
  }
  if(photo?.usage){
    r.usage??={prompt_tokens:0,completion_tokens:0};
    for(const key of ['prompt_tokens','completion_tokens'])r.usage[key]+=Number(photo.usage[key])||0;
  }
  signal.throwIfAborted();
  const route=math?'computed':'model';
  stats[route]++;
  stats.last = {
    route,
    intent:decision.trace,
    method: math?.kind || (trial9 ? '9B' : '4B'),
    ocr: input.ocr ?? null,
    vision: Vision.stats(photo),
    characters: t.raw.length,
    tools: data.tools?.length || 0,
    dense: r.dense ?? null,
    note: r.note??null,
    rechecked: !!r.rechecked,
    validation:r.validation??null,
  };
  // The response never contains executable tool calls. DSH displays only this text.
  const notes=[];
  if(photo||input.ocr){
    const msg=Vision.note(photo);
    if(msg)notes.push(msg);
  }
  if(r.note==='concept-float')notes.push('版本提示　CUDA 13.5 也有条件支持四倍精度，要求计算能力至少为 10.0 且主机编译器支持。请核对题设版本。');
  if(t.review||decision.trace.conflict){
    const note=Intent.describe(decision);
    if(note)notes.push(note);
  }
  if (t.shared) notes.push('已引用材料');
  if (input.ocr && (input.ocr.confidence<80 || t.review)) {
    notes.push('OCR 识别置信度 '+Math.round(input.ocr.confidence)+'%，请检查下标、单位和不等号。');
  }
  if ((input.ocr||photo)&&t.review&&!photo?.noText) notes.push('识别文本\n\n'+t.raw.split('【本题】').at(-1).slice(0,1600).split('\n').map(l=>'    '+l).join('\n'));
  let output=present(r.output,r.capped)+(notes.length?'\n\n'+notes.join('　'):'');
  // Never feed a past exam, a key or an old explanation into generation.
  if (!t.blind&&!photo?.noText) {
    try {
      const ref=require('./reference.cjs').reference(t.raw,t.expanded);
      if (ref) output+='\n\n---\n\n'+ref;
    } catch {
      output+='\n\n未能读取历年题库。上方为独立作答。';
    }
  }
  return {output,usage:r.usage,capped:r.capped};
}
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function reply(res, base, r) {
  const usage = r.usage || { prompt_tokens: 0, completion_tokens: 0 };
  usage.total_tokens = usage.prompt_tokens + usage.completion_tokens;
  const finish = r.capped ? 'length' : 'stop';
  const message = { role: 'assistant', content: r.output };
  if (!res.headersSent)
    return json(res, 200, {
      ...base,
      object: 'chat.completion',
      usage,
      choices: [{ index: 0, finish_reason: finish, message }],
    });
  function emit(delta, finish_reason = null) {
    const chunk = { ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] };
    if (finish_reason) chunk.usage = usage;
    res.write('data: ' + JSON.stringify(chunk) + '\n\n');
  }
  emit({ role: 'assistant' });
  emit({ content: message.content });
  emit({}, finish);
  res.end('data: [DONE]\n\n');
}
async function handle(req, res) {
  if (req.headers.host !== host + ':' + port || req.headers.origin)
    return json(res, 403, { error: 'loopback only' });
  if (req.url === '/health' && req.method === 'GET') {
    const bge = embedding.ready();
    return json(res, bge ? 200 : 503, { status: bge ? 'ok' : 'loading', model: id, bge, version, revision, solverVersion:'v2.0.1', intentVersion:'general10', visionVersion:'native11', nativeVision:Vision.enabled, intentAdapter:Intent.available(), blind:require('./settings.cjs').blind, stats });
  }
  if (req.url === '/v1/models' && req.method === 'GET')
    return json(res, 200, {
      object: 'list',
      data: [{ id, object: 'model', owned_by: 'local', context_length: context }],
    });
  if (req.url !== '/v1/chat/completions' || req.method !== 'POST')
    return json(res, 404, { error: 'local chat only' });
  if (!embedding.ready())
    return json(res, 503, { error: { message: '本机检索器尚未就绪。请重新双击桌面启动项。' } });
  const client = new AbortController();
  res.once('close', () => {
    if (!res.writableEnded) client.abort();
  });
  const base = { id: 'chatcmpl-' + randomUUID(), model: id, created: Math.floor(Date.now() / 1000) };
  let timer;
  stats.active++;
  try {
    const chunks = [];
    let n = 0;
    for await (const b of req) {
      if ((n += b.length) > maxBody)
        return json(res, 413, { error: { message: '单次会话太长，请在新会话中提交本题。' } });
      chunks.push(b);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data?.model !== id || !Array.isArray(data?.messages))
      return json(res, 400, { error: { message: '请选择本机课件工具模型。' } });
    if (data.stream) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      res.write(': local\n\n');
      timer = setInterval(() => res.write(': active\n\n'), 9000);
    }
    const r = await withDeadline(signal => answer(data, signal), client.signal, deadlineMs);
    if (!client.signal.aborted) reply(res, base, r);
  } catch (e) {
    if (client.signal.aborted) return;
    stats.failed++;
    const timedOut = e.name === 'TimeoutError';
    const message = timedOut
      ? '本机答题超时，已停止等待。可以先答下一题，稍后在新会话中重试。'
      : '本机答题未完成。请重新双击桌面启动项，再提交本题。';
    if (res.headersSent) reply(res, base, { output: message });
    else json(res, timedOut ? 504 : e instanceof SyntaxError ? 400 : 500, { error: { message } });
  } finally {
    clearInterval(timer);
    stats.active--;
  }
}
function serve() {
  const server = http.createServer(handle);
  const shutdown = () => {
    server.close();
    process.exit(0);
  };
  process.once('exit', embedding.stop);
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  const owner = Number(process.argv.find((a) => /^--owner=\d+$/.test(a))?.slice(8));
  if (owner > 0)
    setInterval(() => {
      try {
        process.kill(owner, 0);
      } catch {
        shutdown();
      }
    }, 2000).unref();
  server.once('error', () => process.exit(2));
  server.listen(port, host, () => embedding.start().catch(() => process.exit(3)));
}
if (require.main === module) serve();
module.exports = { answer };
