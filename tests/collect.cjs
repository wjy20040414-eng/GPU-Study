'use strict';
// No answer key, archive, gateway, retrieval module, chat history or tool client is loaded.
const fs=require('node:fs');
const {load,target,protocol,prompt,pick,endpoints,sources}=require('./protocol.cjs');
const {solve}=require('../Toolbox/router.cjs');
const [set,arm,tag='final']=process.argv.slice(2);
async function main() {
  const file=target(set,arm,tag), partial=file+'.partial';
  if (fs.existsSync(file)) throw Error('该批次已封存，不覆盖。');
  const paper=load(set), [port,model]=endpoints[arm], addr='http://127.0.0.1:'+port+'/v1';
  const info=await fetch(addr+'/models',{redirect:'error',signal:AbortSignal.timeout(6000)});
  if (!info.ok || !(await info.json()).data?.some(d=>d.id===model)) throw Error('本机服务或模型别名不符。');
  const manifest={set,arm,tag,model,source:sources[set][0],version:protocol()};
  const header=JSON.stringify(manifest);
  if(!fs.existsSync(partial)) fs.writeFileSync(partial,header+'\n',{flag:'wx'});
  const previous=fs.readFileSync(partial,'utf8').trimEnd().split('\n');
  if(previous.shift()!==header || previous.some((s,i)=>JSON.parse(s).id!==paper[i]?.id))
    throw Error('未完成批次与当前题面、模型或协议不一致。');
  const lock=partial+'.lock';
  fs.writeFileSync(lock,String(process.pid),{flag:'wx'});
  let stopped=false;
  const stop=()=>{stopped=true};
  process.once('SIGINT',stop);
  try {
    for(let i=previous.length;i<paper.length;i++) {
      if(stopped)throw Error('当前进度已保存，使用相同的命令可继续。');
      const {id,q}=paper[i], start=Date.now();
      let raw='',status='ok';
      try {
        const r=await fetch(addr+'/chat/completions',{method:'POST',redirect:'error',
          headers:{'content-type':'application/json'},signal:AbortSignal.timeout(105000),
          body:JSON.stringify({model,messages:prompt(q),stream:false,temperature:0.1,top_p:0.9,
            seed:42,max_tokens:768,chat_template_kwargs:{enable_thinking:false}})});
        if(!r.ok) throw Error('模型服务返回 '+r.status+'，修复后用同一条命令继续。');
        const ch=(await r.json()).choices?.[0];
        if(!ch?.message) throw Error('模型服务响应格式不符。');
        raw=String(ch.message.content||'').slice(0,16000);
        if(ch.finish_reason==='length') status='truncated';
        if(!raw.trim()) status='empty';
      } catch(e) {
        if(e.name!=='TimeoutError') throw e;
        status='timeout';
      }
      const ms=Date.now()-start;
      const basic=pick(q,raw);
      const rule=solve(q);
      const calc=rule?String(rule.choice||'').split('').sort().join(''):basic;
      fs.appendFileSync(partial,JSON.stringify({id,raw,basic,calc,rule:rule?.kind||'',ms,status})+'\n');
      process.stdout.write((i+1)+'/'+paper.length+' '+status+'\n');
    }
    if(fs.existsSync(file)) throw Error('本批次已存在。');
    fs.renameSync(partial,file);
  } finally { process.removeListener('SIGINT',stop);fs.unlinkSync(lock); }
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
