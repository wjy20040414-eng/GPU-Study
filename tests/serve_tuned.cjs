'use strict';
// Manual, foreground evaluation only. Never started by the normal launcher.
const {spawn} = require('node:child_process');
const {existsSync} = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const root=path.resolve(__dirname,'..');
const file=path.join(root,'Model','course-4b-tuned.gguf');
const exe=path.join(root,'Runtime','llama-server.exe');
function busy(port) {
  return new Promise(resolve=>{
    const socket=net.createConnection({host:'127.0.0.1',port,timeout:1500});
    const finish=v=>{socket.destroy();resolve(v);};
    socket.once('connect',()=>finish(true));
    socket.once('timeout',()=>finish(true));
    socket.once('error',e=>finish(e.code!=='ECONNREFUSED'));
  });
}
async function main(){
  if(!existsSync(file)||!existsSync(exe))throw Error('缺少现有推理服务或 Model/course-4b-tuned.gguf。');
  for(const port of [18791,18792,18793,18794]) if(await busy(port))throw Error('请先退出本地助手和其他推理服务。');
  const flags=('-m Model/course-4b-tuned.gguf --offline --host 127.0.0.1 --port 18794 --alias course-4b-tuned '+
    '--no-webui --no-ui-mcp-proxy --no-slots --no-context-shift --jinja --reasoning off '+
    '-np 1 -c 32768 -b 512 -ub 128 -fa on -ctk q8_0 -ctv q4_0 -t 5 -tb 5 --poll 0 '+
    '--cache-ram 0 -ctxcp 0 --cache-prompt --fit off --temp 0.1 --top-p 0.9 --seed 42 --log-disable '+
    '--device Vulkan0 -ngl all').split(' ');
  const service=spawn(exe,flags,{cwd:root,stdio:'inherit',shell:false,windowsHide:true});
  service.once('error',e=>{console.error(e.message);process.exitCode=1;});
  process.once('SIGINT',()=>service.kill());
  service.once('exit',code=>{process.exitCode=code||0;});
  console.log('候选模型使用回环端口 18794，加载可能需要一段时间。按 Ctrl+C 结束。');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
