'use strict';
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { embeddingPort: v, host } = require('./settings.cjs');
const { configure } = require('./retrieval.cjs');
const { lookup } = require('./tools.cjs');

const root = path.resolve(__dirname, '..');
let worker,
  online = false;
function stop() {
  configure(null);
  online = false;
  if (worker?.exitCode === null) worker.kill();
}
async function start() {
  const mac = process.platform==='darwin' ? require('../macos/runtime.cjs') : null;
  const local = mac?.locations(root);
  const trace = mac && process.argv.includes('--headless') && process.env.GPU_STUDY_DIAGNOSTICS==='1';
  const token = randomBytes(24).toString('hex');
  const args = [
    '-m',
    path.join(local?.model || path.join(root,'Model'), 'bge-small-zh-v1.5-q8_0.gguf'),
    '--offline',
    '--host',
    host,
    '--port',
    String(v),
    '--embedding',
    '--pooling',
    'cls',
    '-np',
    '1',
    '-c',
    '1024',
    '-b',
    '1024',
    '-ub',
    '1024',
    '--device',
    'none',
    '-ngl',
    '0',
    '--no-op-offload',
    '--no-kv-offload',
    '-t',
    '3',
    '-tb',
    '3',
    '--poll',
    '0',
    '--no-slots',
    '--no-webui',
    '--no-ui-mcp-proxy',
    '--cache-ram',
    '0',
    '--log-disable',
  ];
  const flags=mac?mac.threads([...args,'--no-warmup'],undefined,true):args;
  const started=Date.now();
  const w = spawn(local?.server || path.join(root, 'Runtime', 'llama-server.exe'), flags, {
    cwd: root,
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, LLAMA_API_KEY: token, HF_HUB_OFFLINE: '1' },
  });
  worker = w;
  let failed = false;
  function offline() {
    const wasReady = online;
    failed = true;
    online = false;
    configure(null);
    // Free the gateway port so the desktop launcher can restore both workers on retry.
    if (wasReady) process.exit(3);
  }
  w.once('error', offline);
  w.once('exit', offline);
  if(trace){
    console.error('BGE worker',w.pid,'threads',flags[flags.indexOf('-t')+1]);
    w.once('exit',(code,signal)=>console.error('BGE exit',code,signal));
  }
  let last='';
  function status(msg){
    if(trace && msg!==last){console.error('BGE',Date.now()-started,'ms',msg);last=msg}
  }
  for (let i = 0; !failed && (mac ? Date.now()-started<150000 : i<100); i++) {
    await delay(180);
    try {
      const res = await fetch('http://' + host + ':' + v + '/health', {
        headers: { Authorization: 'Bearer ' + token },
        redirect: 'error',
        signal: AbortSignal.timeout(1500),
      });
      status('health '+res.status);
      if (res.ok && !failed) {
        configure({ s: token, v });
        const sample = await lookup('矩阵分块的计算与共享内存', new AbortController().signal);
        status('dense search '+sample.dense);
        if (sample.dense && !failed) {
          online = true;
          return;
        }
      }
    } catch (error) { status(error.cause?.code||error.name); }
  }
  stop();
  throw Error('embedding service unavailable');
}
module.exports = { start, stop, ready: () => online };
