'use strict';
const test=require('node:test'), a=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
const runtime=()=>require('../macos/runtime.cjs');
const installer=()=>require('../macos/models.cjs');
function scratch(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'GPU Study 模型 '));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
function fixture(t){
 const dir=scratch(t),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
 // The first payload crosses a volume boundary. The second follows unrelated bytes.
 const blobs=[Buffer.from('..abcdef'),Buffer.from('ghij-BGE'),Buffer.from('unused')];
 const parts=blobs.map((b,i)=>({name:'part'+i,sha:sha(b),size:b.length}));
 const models=[{name:'core.gguf',offset:2,size:10,sha:sha('abcdefghij')},{name:'index.gguf',offset:13,size:3,sha:sha('BGE')}];
 const fetched=[];
 const download=async(part,p)=>{fetched.push(part.name);fs.writeFileSync(p,blobs[Number(part.name.slice(4))]);};
 return {dir,layout:{parts,models},fetched,download};
}
test('Mac uses its native server and model path even when names contain spaces',()=>{
 const home=path.resolve('user home'),root=path.join(home,'应用 程序');
 const apple=runtime().locations(root,'arm64',home,{}),intel=runtime().locations(root,'x64',home,{});
 a.equal(apple.server,path.join(root,'Runtime','arm64','llama-server'));
 a.equal(intel.server,path.join(root,'Runtime','x64','llama-server'));
 a.equal(apple.model,path.join(home,'Library','Application Support','GPU-Study','Model'));
 a.equal(runtime().locations(root,'x64',home,{GPU_STUDY_MODEL_DIR:path.join(home,'local')}).model,path.join(home,'local'));
 a.throws(()=>runtime().locations(root,'ia32',home,{}));
});
test('Metal requires a listed Apple device, CPU fallback has no GPU offload',()=>{
 const {plan,flags}=runtime();
 a.deepEqual(plan('arm64','Available devices:\n  MTL0: Apple M2 (16000 MiB)',false),['MTL0','CPU']);
 a.deepEqual(plan('arm64','Metal: Apple M1',true),['CPU']);
 a.deepEqual(plan('arm64','no devices',false),['CPU']);
 a.deepEqual(plan('x64','Metal0: GPU',false),['CPU']);
 const input=['-m','Model/core.gguf','--lora','Model/course.gguf','--mmproj','Model/img.gguf','--no-mmproj-offload'];
 const dir=path.resolve('Mac 中文');
 const f=flags(input,dir,'MTL0'),c=flags(input,dir,'CPU');
 for(const [i,name]of [[1,'core'],[3,'course'],[5,'img']])a.equal(f[i],path.join(dir,name+'.gguf'));
 a.equal(f[f.indexOf('--device')+1],'MTL0');a.ok(f.includes('--mmproj-offload'));
 a.ok(!f.includes('--no-mmproj-offload'));a.equal(c[c.indexOf('-ngl')+1],'0');
 a.ok(c.includes('--no-mmproj-offload'));a.ok(!c.includes('MTL0'));a.ok(!c.includes('Vulkan0'));
});
test('first run restores only requested model bytes and reuses an offline installation',async t=>{
 const x=fixture(t);await installer().install(x);
 a.equal(fs.readFileSync(path.join(x.dir,'core.gguf'),'utf8'),'abcdefghij');
 a.equal(fs.readFileSync(path.join(x.dir,'index.gguf'),'utf8'),'BGE');
 a.deepEqual(x.fetched.sort(),['part0','part1']);
 x.download=async()=>{throw Error('must stay offline')};
 await installer().install(x);
});
test('a failed download cannot publish corrupt model data and reuses checked volumes on retry',async t=>{
 const x=fixture(t),download=x.download;
 x.download=async(part,p)=>{if(part.name==='part1')fs.writeFileSync(p,'wrong');else await download(part,p)};
 await a.rejects(installer().install(x),/校验/);
 a.ok(!fs.existsSync(path.join(x.dir,'core.gguf')));
 x.download=download;await installer().install(x);
 a.equal(x.fetched.filter(v=>v==='part0').length,1);
});
test('an existing incompatible model is preserved, with no remote request',async t=>{
 const x=fixture(t),f=path.join(x.dir,'core.gguf');
 fs.writeFileSync(f,'custom');
 await a.rejects(installer().install(x),/core.gguf/);
 a.equal(fs.readFileSync(f,'utf8'),'custom');a.equal(x.fetched.length,0);
});
test('the final GGUF digest protects against incorrect offsets even with valid parts',async t=>{
 const x=fixture(t);x.layout.models[0].offset=0;
 await a.rejects(installer().install(x),/校验/);
 a.ok(!fs.existsSync(path.join(x.dir,'core.gguf')));
});
test('the Mac package uses the same released weights as the Windows base',()=>{
 const cfg=require('../macos/weights.json'),expected=require('../V201-archive.json').sha256;
 a.equal(cfg.models.length,4);
 for(const m of cfg.models)a.equal(m.sha,expected['Model/'+m.name]);
 a.equal(cfg.parts.length,35);
});

test('Mac workers share limited cores without oversubscribing the host',()=>{
 const {threads,flags}=runtime();
 const values=['-t','5','-tb','5','--poll','0'];
 const small=flags(values,'/data','CPU',false,3);
 for(const key of ['-t','-tb'])a.ok(Number(small[small.indexOf(key)+1])<=2);
 const bge=threads(values,3,true);
 a.deepEqual(bge,['-t','1','-tb','1','--poll','0']);
 a.deepEqual(threads(values,12,false),values);
 a.equal(threads(values,1,false)[1],'1');
 a.equal(values[1],'5');
});
test('Mac CPU does not run a full warmup before serving and diagnostics are opt-in',()=>{
 const cli=['-m','Model/test.gguf','--log-disable'];
 const {flags}=runtime();
 const normal=flags(cli,path.resolve('data'),'CPU',false);
 a.ok(normal.includes('--no-warmup'));
 a.ok(normal.includes('--log-disable'));
 a.ok(!flags(cli,path.resolve('data'),'CPU',true).includes('--log-disable'));
 a.deepEqual(cli,['-m','Model/test.gguf','--log-disable']);
});

test('CPU screenshot path finishes two independent OCR passes before starting vision',async t=>{
 const v=require('../Toolbox/vision.cjs'),p=require('../Toolbox/pipeline.cjs');
 const q='某次启动共有 6 个线程块，每个块包含 48 个线程，每个 warp 大小为 32。共需要组织多少个 warp？\nA. 6\nB. 12\nC. 5\nD. 48';
 const events=[];
 t.mock.method(globalThis,'fetch',async()=>{
  events.push('vision');
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:q}}]})};
 });
 const scan=async()=>{events.push('first');await new Promise(done=>setImmediate(done));events.push('done');return {text:q,confidence:95}};
 const check=async second=>v.read('inline',scan,new AbortController().signal,Date.now()+105000,{serial:true,check:p.imageProof,
     other:async()=>{events.push('second');return {text:second,confidence:95}}});
 const agreed=await check(q);
 a.deepEqual(events,['first','done','second']);
 a.equal(agreed.photo.checked.choice,'B');
 events.length=0;
 const mismatch=await check(q.replace('48','47'));
 a.deepEqual(events,['first','done','second','vision']);
 a.equal(mismatch.photo.transcribed,true);
});
test('CPU screenshot cancellation does not start another OCR pass or a visual request',async t=>{
 const v=require('../Toolbox/vision.cjs'),c=new AbortController();
 const fetch=t.mock.method(globalThis,'fetch',async()=>({ok:false})), other=t.mock.fn();
 await a.rejects(v.read('inline',async()=>{c.abort(Error('quit'));return {text:'test',confidence:96}},c.signal,
  Date.now()+105000,{serial:true,other,check:()=>null}),/quit/);
 a.equal(fetch.mock.calls.length,0);a.equal(other.mock.calls.length,0);
});
