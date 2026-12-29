'use strict';
// Local single-question UI shared by the Windows launcher and the macOS app.
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {setTimeout: wait} = require('node:timers/promises');
const {withDeadline} = require('../Toolbox/deadline.cjs');
const settings = require('../Toolbox/settings.cjs');
const root = path.resolve(__dirname, '..');
const mac=process.platform==='darwin'?require('../macos/runtime.cjs'):null;
const local=mac?.locations(root);
const trace=mac && process.argv.includes('--headless') && process.env.GPU_STUDY_DIAGNOSTICS==='1';
const macLaunch=mac && process.argv.includes('--mac-launch');
const preparing=new AbortController();
function showPage(){
  if(!macLaunch||process.argv.includes('--headless'))return;
  const browser=spawn('/usr/bin/open',[origin+'/'],{stdio:'ignore'});
  browser.on('error',()=>{});
  browser.unref();
}
const host = '127.0.0.1', port = 18794, origin = 'http://' + host + ':' + port;
const id = 'GPU-Study-standalone-v201';
const state = {id, status:'loading', detail:'正在检查本机文件', vision:false, device:''};
const files = new Map([
  ['/', ['index.html','text/html']], ['/style.css',['style.css','text/css']],
  ['/ui.js',['ui.js','text/javascript']], ['/search',['../GPU-Search.html','text/html']]
]);
const pages = new Map();
let emptySince=Date.now(), opened=false, model, embedding, answer, busy=false, quitting=false;
const errorText = '本机服务出现异常，请退出助手后重新启动。';
const base = [
  '-m','Model/Qwen3.5-4B-Q4_K_M.gguf','--offline','--host',host,'--port','18791',
  '--alias',settings.model,'--no-webui','--no-ui-mcp-proxy','--no-slots','--no-context-shift',
  '--jinja','--reasoning','off','-np','1','-c','32768','-b','512','-ub','128','-fa','on',
  '-ctk','q8_0','-ctv','q4_0','-t','5','-tb','5','--poll','0','--cache-ram','0','-ctxcp','0',
  '--cache-prompt','--fit','off','--temp','0.1','--top-p','0.9','--seed','42','--log-disable'
];
async function get(url,ms=1800) {
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(ms)});
  if(!r.ok){await r.body.cancel();throw Error(new URL(url).pathname+' HTTP '+r.status)}
  return r.json();
}
function occupied(p) {
  return new Promise(resolve=>{
    const probe=net.createServer();
    probe.once('error',()=>resolve(true));
    probe.listen(p,host,()=>probe.close(()=>resolve(false)));
  });
}
function stop(){
  if(quitting)return;
  quitting=true;state.status='closed';preparing.abort();
  try{embedding?.stop()}catch{}
  try{model?.kill()}catch{}
  server.close();
  setTimeout(()=>process.exit(0),200);
}
async function load(device,vision,adapter){
  const gpu=device!=='CPU';
  let flags=[...base];
  if(adapter!=='base')flags.push('--lora','Model/'+adapter);
  if(vision)flags.push('--mmproj','Model/mmproj-F16.gguf','--no-mmproj-offload','--image-max-tokens','1536');
  if(mac)flags=mac.flags(flags,local.model,device,trace);
  else flags.push(...(gpu?['--device','Vulkan0','-ngl','28']:['--device','none','-ngl','0','--no-op-offload','--no-kv-offload','--no-repack']));
  const label=mac&&gpu?'Metal':device;
  state.detail='正在加载 '+label+' 模型'+(vision?'和视觉组件':'和文字识别');
  const child=spawn(local?.server||path.join(root,'Runtime','llama-server.exe'),flags,{cwd:root,windowsHide:true,stdio:trace?['ignore','inherit','inherit']:'ignore'});
  if(trace)console.error('Loading',label,'vision',vision,'PID',child.pid,'threads',flags[flags.indexOf('-t')+1]);
  model=child;
  let exited=false;
  child.on('error',e=>{exited=true;if(trace)console.error('Worker spawn:',e.code)});
  child.once('exit',(code,signal)=>{
    if(trace)console.error('Worker exit',code,signal);
    exited=true;
    if(child===model&&!quitting&&state.status==='ready')Object.assign(state,{status:'error',detail:errorText});
  });
  let lastError='';
  const startTime=Date.now(),until=startTime+(mac?(gpu?150000:420000):(gpu?105000:135000));
  const sample=trace?setTimeout(()=>{
    if(!exited&&child.pid){
      const proc=spawn('/usr/bin/sample',[String(child.pid),'1','10','-file',path.join(process.env.RUNNER_TEMP||'/tmp','gpu-study.sample')],{stdio:'ignore'});
      proc.on('error',()=>{});
    }
  },30000):null;
  while(!quitting&&!exited&&Date.now()<until) {
    await wait(280);
    if(exited||quitting)break;
    try{
      if((await get(settings.upstream+'/health')).status!=='ok')continue;
      const props=await get(settings.upstream+'/props');
      const ads=await get(settings.upstream+'/lora-adapters');
      if(trace)console.error('Worker ready in',Date.now()-startTime,'ms, context',props.default_generation_settings?.n_ctx,'adapters',ads.length);
      if(props.default_generation_settings.n_ctx!==settings.context)break;
      if(adapter==='base'?ads.length!==0:ads.length!==1||path.basename(ads[0].path)!==adapter||Number(ads[0].scale)!==1)break;
      if(exited)break;
      state.vision=vision&&props.modalities?.vision!==false;
      state.device=label;
      clearTimeout(sample);
      return true;
    }catch(e){
      if(trace&&e.message!==lastError){lastError=e.message;console.error('Worker poll',lastError,e.cause?.code||'')}
    }
  }
  clearTimeout(sample);
  if(!exited){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),wait(2000)])}
  return false;
}
async function start(){
  for(const p of [18791,18792,18793]){
    if(await occupied(p))throw Error('端口 '+p+' 已占用。请完全退出原来的 GPU 助手或 DSH NEXT，等约 40 秒，再重新启动独立版。');
  }
  const modelDir=local?.model||path.join(root,'Model');
  if(mac){
    if(!fs.existsSync(local.server))throw Error('缺少本机推理组件，请重新解压 Mac 版。');
    try{
      await require('../macos/models.cjs').install({
        dir:modelDir,signal:preparing.signal,report:detail=>{state.detail=detail}
      });
    }catch(e){
      if(preparing.signal.aborted)return;
      if(/[\u4e00-\u9fff]/.test(e.message))throw e;
      throw Error('模型目录不可用，请检查磁盘空间与写入权限，再重新打开助手。');
    }
  }
  const a=path.join(root,'Model','active-lora.txt');
  const adapter=fs.existsSync(a)?fs.readFileSync(a,'utf8').trim():'base';
  if(!['base','course-epoch2-f16.gguf','course-r2-e1-f16.gguf','course-r2-e2-f16.gguf'].includes(adapter)||
    (adapter!=='base'&&!fs.existsSync(path.join(modelDir,adapter))))throw Error('课程权重缺失，请重新完整解压。');
  const hasProjector=fs.existsSync(path.join(modelDir,'mmproj-F16.gguf'));
  let ok=false;
  const devices=mac?await mac.devices(local.server):['GPU','CPU'];
  const modes=hasProjector?[true,false]:[false];
  // If Metal cannot load vision, try CPU vision before falling back to OCR alone.
  const attempts=mac?modes.flatMap(v=>devices.map(d=>[d,v])):devices.flatMap(d=>modes.map(v=>[d,v]));
  for(const [device,vision] of attempts){
    if(quitting)return;
    if(await load(device,vision,adapter)){ok=true;break}
  }
  if(!ok)throw Error('模型加载失败。请检查模型文件、显卡驱动和可用内存。');
  if(quitting)return;
  if(mac&&state.device==='CPU')process.argv.push('--mac-cpu');
  process.argv.push(state.vision?'--native-vision':'--vision-fallback');
  state.detail='正在载入课程索引和计算工具';
  embedding=require('../Toolbox/embeddings.cjs');
  answer=require('../Toolbox/gateway.cjs').answer;
  try{await embedding.start()}catch{throw Error('课程索引启动失败，请检查 18793 端口及 BGE 模型文件。')}
  if(model.exitCode!==null||model.signalCode)throw Error(errorText);
  Object.assign(state,{status:'ready',detail:state.vision?'原生视觉 + OCR':'仅文字识别'});
}
function send(res,status,body){
  if(res.destroyed||res.headersSent)return;
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(body));
}
async function ask(req,res){
  if(state.status!=='ready')return send(res,503,{error:'服务还未就绪。'});
  if(busy)return send(res,409,{error:'已有一道题正在处理，请稍后再试。'});
  if(!/^application\/json\b/i.test(req.headers['content-type']||''))return send(res,415,{error:'请求格式有误。'});
  const client=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)client.abort()});
  busy=true;
  try{
    let bytes=0;
    const chunks=[];
    for await(const c of req){
      if((bytes+=c.length)>15*1024*1024)return send(res,413,{error:'图片过大，请裁剪题目区域。'});
      chunks.push(c);
    }
    let data;
    try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{return send(res,400,{error:'请重新提交题目。'})}
    const text=typeof data?.text==='string'?data.text.trim():'';
    const image=typeof data?.image==='string'?data.image:'';
    if(text.length>7500||(!text&&!image))return send(res,400,{error:'请给出一张题图或不超过 7500 字的题目。'});
    if(image)try{require('../Toolbox/ocr/read.cjs').decode(image)}catch{return send(res,400,{error:'请使用清晰的 PNG 或 JPG，最大 10 MB、1300 万像素。'})}
    const caption=(data.blind?'【盲测】':'')+(data.review?'【复核】':'')+text;
    const content=image?[{type:'text',text:caption},{type:'image_url',image_url:{url:image}}]:caption;
    const ts=Date.now();
    const result=await withDeadline(s=>answer({messages:[{role:'user',content}]},s),client.signal,settings.deadlineMs);
    send(res,200,{output:result.output,seconds:(Date.now()-ts)/1000});
  }catch(e){
    if(!client.signal.aborted)send(res,500,{error:e.name==='TimeoutError'?'已达到本题的时间上限。可换用文字或缩小截图范围再试。':'本题未处理完成。请检查题目，稍后重试。'});
  }finally{busy=false}
}
function touch(tab){
  if(!/^[a-z0-9-]{8,64}$/.test(tab||''))return;
  pages.set(tab,Date.now());opened=true;emptySince=0;
}
async function handle(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'"+(req.url==='/search'?" 'unsafe-inline'":"")+"; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if(req.headers.host!==host+':'+port||(req.headers.origin&&req.headers.origin!==origin))return send(res,403,{});
  const u=new URL(req.url,origin);
  const tab=u.searchParams.get('tab');
  if(req.method==='GET'){
    if(u.pathname==='/status'){touch(tab);return send(res,200,state)}
    const file=files.get(u.pathname);
    if(!file)return send(res,404,{});
    const body=await fs.promises.readFile(path.join(__dirname,file[0]));
    res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8'});return res.end(body);
  }
  if(req.method!=='POST'||req.headers.origin!==origin)return send(res,403,{});
  if(u.pathname==='/leave'){pages.delete(tab);return send(res,200,{})}
  if(req.headers['x-gpu-study']!=='1')return send(res,403,{});
  if(u.pathname==='/quit'){send(res,200,{ok:true});setTimeout(stop,180);return}
  if(u.pathname==='/ask'){touch(tab);return ask(req,res)}
  return send(res,404,{});
}
const server=http.createServer((req,res)=>handle(req,res).catch(()=>send(res,500,{error:errorText})));
server.once('error',async()=>{
  try{if((await get(origin+'/status')).id===id){
    process.stdout.write('exists\n');showPage();
    if(macLaunch)return;
  }}catch{}
  process.exitCode=1;
});
process.on('exit',()=>{try{embedding?.stop();model?.kill()}catch{}});
process.once('SIGINT',stop);process.once('SIGTERM',stop);
function listen(){
  server.listen(port,host,()=>{
    process.stdout.write('ready\n');showPage();
    start().catch(e=>Object.assign(state,{status:'error',detail:/[\u4e00-\u9fff]/.test(e.message)?e.message:errorText}));
    setInterval(()=>{
      const now=Date.now();
      for(const [tab,ts] of pages)if(now-ts>180000)pages.delete(tab);
      if(pages.size||busy)emptySince=0;
      else if(!emptySince)emptySince=now;
      else if(now-emptySince>(opened?40000:135000))stop();
    },2000).unref();
  });
}
if(macLaunch){
  process.stdin.once('end',stop);process.stdin.resume();
  process.once('SIGHUP',stop);
  listen();
}else process.stdin.once('data',listen);
