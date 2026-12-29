'use strict';
const path = require('node:path');
const os = require('node:os');
const {execFile} = require('node:child_process');
const run = require('node:util').promisify(execFile);

function locations(root, arch=process.arch, home=os.homedir(), env=process.env) {
  if (!['arm64','x64'].includes(arch)) throw Error('当前 Mac 的处理器不受支持。');
  const model = env.GPU_STUDY_MODEL_DIR || path.join(home,'Library','Application Support','GPU-Study','Model');
  if (!path.isAbsolute(model)) throw Error('请给模型目录指定绝对路径。');
  return {server:path.join(root,'Runtime',arch,'llama-server'), model};
}

function plan(arch, listing, cpuOnly) {
  const id = /^\s*((?:Metal|MTL)\d*)\s*:/im.exec(listing)?.[1];
  return arch==='arm64' && id && !cpuOnly ? [id,'CPU'] : ['CPU'];
}

async function devices(server) {
  if (process.arch!=='arm64' || process.env.GPU_STUDY_CPU==='1') return ['CPU'];
  try {
    const r=await run(server,['--list-devices'],{timeout:12000});
    return plan(process.arch,r.stdout+'\n'+r.stderr,false);
  } catch { return ['CPU']; }
}

// Keep a core for the web server on smaller machines. BGE processes one query at a time.
function threads(input, cores=os.availableParallelism(), embedding=false) {
  const cap=embedding?(cores<=4?1:3):Math.max(1,cores-1);
  return input.map((v,i)=>['-t','-tb'].includes(input[i-1])?String(Math.min(cap,Number(v))):v);
}

function flags(input, dir, device, diagnostics=false, cores=os.availableParallelism()) {
  const args = threads(input,cores).filter(v=>!diagnostics || v!=='--log-disable').map(v=>v.startsWith('Model/') ? path.join(dir,v.slice(6)) : v);
  if (device==='CPU') {
    return args.concat('--no-warmup','--device','none','-ngl','0','--no-op-offload','--no-kv-offload','--no-repack');
  }
  return args.map(v=>v==='--no-mmproj-offload'?'--mmproj-offload':v)
    .concat('--device',device,'-ngl','99');
}

module.exports={locations,plan,devices,flags,threads};
