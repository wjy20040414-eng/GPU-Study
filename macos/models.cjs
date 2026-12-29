'use strict';
// The existing v2.0.1 multipart archive stores the four GGUF entries uncompressed.
// Read only their pinned byte ranges. No ZIP entries are executed or extracted by name.
const fs=require('node:fs'), fsp=fs.promises;
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {execFile}=require('node:child_process');
const run=require('node:util').promisify(execFile);
const {pipeline}=require('node:stream/promises');
const release='https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.1/';

async function verified(file,spec) {
  let stat;
  try { stat=await fsp.stat(file); } catch(e) { if(e.code==='ENOENT')return false;throw e; }
  if(!stat.isFile() || stat.size!==spec.size)return false;
  const hash=createHash('sha256');
  for await(const data of fs.createReadStream(file,{highWaterMark:1024*1024}))hash.update(data);
  return hash.digest('hex')===spec.sha;
}

async function download(part,dest,signal) {
  try {
    await run('/usr/bin/curl',['-q','--fail','--location','--silent','--show-error',
      '--proto','=https','--proto-redir','=https','--connect-timeout','20','--max-time','480',
      '--retry','3','--retry-delay','2','-o',dest,release+part.name],{signal});
  } catch(e) {
    signal?.throwIfAborted();
    throw Error('模型分卷 '+part.name.slice(-3)+' 下载失败。请检查 GitHub 连接和磁盘空间，退出再打开可续传。');
  }
}

async function install(options) {
  const {dir,layout=require('./weights.json'),report=()=>{},signal}=options;
  const fetchPart=options.download||download;
  await fsp.mkdir(dir,{recursive:true});
  const todo=[];
  for(const m of layout.models) {
    const file=path.join(dir,m.name);
    report('正在校验本地模型 '+m.name);
    if(!await verified(file,m)) {
      if(fs.existsSync(file))throw Error('已有文件 '+m.name+' 与 v2.0.4 不匹配。请先备份并移出模型目录，再重启。');
      todo.push(m);
    }
  }
  if(!todo.length)return;
  const cache=path.join(dir,'.gpu-study-v201-parts');
  await fsp.mkdir(cache,{recursive:true,mode:0o700});
  let at=0;
  const parts=layout.parts.map(p=>{
    const out={...p,start:at,end:at+p.size,file:path.join(cache,p.name)};
    at=out.end;return out;
  }).filter(p=>todo.some(m=>m.offset<p.end&&m.offset+m.size>p.start));
  const needed=[];
  for(const p of parts) {
    signal?.throwIfAborted();
    if(!await verified(p.file,p))needed.push(p);
  }
  const free=await fsp.statfs(dir);
  const bytes=[...needed,...todo].reduce((s,m)=>s+m.size,0);
  if(free.bavail*free.bsize<bytes+128*1024*1024)throw Error('模型准备所需空间不足，请腾出 8 GB 后重试。');
  let done=parts.length-needed.length;
  const progress=()=>report('首次准备模型 · 已校验 '+done+' / '+parts.length+' 个分卷 · 支持断点续传');
  progress();
  // Bound simultaneous transfers and finish sibling writes before reporting a failure.
  for(let i=0;i<needed.length;i+=3) {
    signal?.throwIfAborted();
    const result=await Promise.allSettled(needed.slice(i,i+3).map(async p=>{
      const tmp=p.file+'.'+randomUUID()+'.part';
      try {
        await fetchPart(p,tmp,signal);
        if(!await verified(tmp,p))throw Error('模型分卷校验未通过，重新打开助手可重试。');
        await fsp.rename(tmp,p.file);
        done++;progress();
      } finally {await fsp.rm(tmp,{force:true});}
    }));
    const failure=result.find(r=>r.status==='rejected');
    if(failure)throw failure.reason;
  }
  for(const m of todo) {
    signal?.throwIfAborted();
    report('正在组装并校验 '+m.name);
    const dest=path.join(dir,m.name),tmp=path.join(cache,m.name+'.'+randomUUID()+'.part');
    async function* payload(){
      for(const p of parts) {
        const start=Math.max(0,m.offset-p.start);
        const end=Math.min(p.size,m.offset+m.size-p.start)-1;
        if(end>=start)yield* fs.createReadStream(p.file,{start,end,highWaterMark:1024*1024});
      }
    }
    try {
      await pipeline(payload(),fs.createWriteStream(tmp,{flags:'wx'}),{signal});
      if(!await verified(tmp,m))throw Error('模型校验未通过，请检查分卷和版本。');
      await fsp.link(tmp,dest);
    } finally {await fsp.rm(tmp,{force:true});}
  }
  for(const p of layout.parts)await fsp.rm(path.join(cache,p.name),{force:true});
  await fsp.rmdir(cache).catch(()=>{});
}

module.exports={install};
