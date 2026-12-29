'use strict';
// Run against a freshly unpacked app, using only a synthetic warp calculation.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
const app=path.resolve(process.argv[2]||'GPU Study.app');
const windows=process.platform==='win32';
const exe=windows?path.join(app,'Standalone','node.exe'):path.join(app,'Contents','MacOS','GPU Study');
const url='http://127.0.0.1:18794';
const pic='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'check.png')).toString('base64');
function idle(port){
  return new Promise(resolve=>{
    const srv=net.createServer();
    srv.once('error',()=>resolve(false));
    srv.listen(port,'127.0.0.1',()=>srv.close(()=>resolve(true)));
  });
}
async function api(route,body,urlBase=url){
  const res=await fetch(urlBase+route,{method:body?'POST':'GET',headers:{'Origin':url,'X-GPU-Study':'1','Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(route==='/v1/chat/completions'?420000:(body?145000:3800))});
  assert.equal(res.status,200,route);
  return res.json();
}
async function probe(){
  for(const p of [18791,18792,18793,18794])assert(await idle(p),'port in use '+p);
  const env={...process.env,HF_HUB_OFFLINE:'1',GPU_STUDY_BLIND:'1'};
  assert(fs.existsSync(exe),'packaged launcher missing');
  const child=spawn(exe,windows?['Standalone/server.cjs']:['--headless'],{env,stdio:['pipe','inherit','inherit'],cwd:windows?app:path.dirname(app)});
  child.stdin.end(windows?'start\n':'');
  let mine=false,pulse;
  try{
    const until=Date.now()+26*60*1000;
    let status,prior='';
    while(Date.now()<until){
      await wait(850);
      assert(child.exitCode===null&&!child.signalCode,'application exited before ready');
      try{status=await api('/status?tab=mac-release-check')}catch{continue}
      assert.equal(status.id,'GPU-Study-standalone-v201');mine=true;
      if(prior!==status.detail){console.log(status.detail);prior=status.detail}
      if(status.status!=='loading')break;
    }
    assert.equal(status?.status,'ready');
    assert(status.vision,'the projector must be loaded');
    console.log('Device:',status.device,'vision:',status.vision);
    const help=await fetch(url+'/search');assert(help.ok);assert((await help.text()).length>10000);
    const text='某次启动共有 6 个线程块，每个块包含 48 个线程，每个 warp 大小为 32。共需要组织多少个 warp？\nA. 6\nB. 12\nC. 5\nD. 48';
    for(const data of [{text},{image:pic}]){
      const result=await api('/ask?tab=mac-release-check',{blind:true,...data});
      assert.match(result.output,/^B(?:\s|$)/);
      console.log(data.image?'PNG':'Text','B',result.seconds);
    }
    // Keep the simulated tab alive while the model is processing the image.
    pulse=setInterval(()=>api('/status?tab=mac-release-check').catch(()=>{}),12000);
    const completion=await api('/v1/chat/completions',{model:'qwen3.5-4b-local',messages:[{role:'user',content:[
      {type:'image_url',image_url:{url:pic}},{type:'text',text:'Read the first number. Reply with one digit.'}]}],temperature:0,max_tokens:8},'http://127.0.0.1:18791');
    assert(completion.usage?.prompt_tokens>30&&completion.usage.completion_tokens>0,'native vision inference');
    console.log('Native visual generation OK',completion.usage.prompt_tokens);
  }finally{
    clearInterval(pulse);
    if(mine)await api('/quit',{}).catch(()=>{});
    for(let i=0;i<60&&child.exitCode===null&&!child.signalCode;i++)await wait(200);
    if(child.exitCode===null&&!child.signalCode)child.kill();
    for(const p of [18791,18793,18794])assert(await idle(p),'port was not released '+p);
    assert.equal(child.exitCode,0);
  }
  console.log('Graceful shutdown and free ports OK');
}
probe().catch(e=>{console.error(e);process.exitCode=1});
