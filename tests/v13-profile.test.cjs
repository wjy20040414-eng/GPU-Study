'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
test('启动器和编译结果的 GPU 层数、上下文、视觉投影及回退参数一致',()=>{
 const load=name=>fs.readFileSync(path.join(__dirname,'..','Launcher',name));
 const src=load('LocalNext.cs').toString('utf8'),exe=load('DSHLocal.exe');
 const policy=src.match(/const string gpu = "(--device Vulkan0 -ngl (\d+))"/);
 assert.ok(policy&&+policy[2]>=1&&+policy[2]<=32);
 for(const opt of [policy[1],'-c 32768','--offline --host 127.0.0.1','--device none -ngl 0','--no-mmproj-offload','--native-vision','--vision-fallback']){
  assert.ok(src.includes(opt));assert.ok(exe.includes(Buffer.from(opt,'utf16le')),opt);
 }
 assert.equal(exe.includes(Buffer.from('--device Vulkan0 -ngl all','utf16le')),false);
});
