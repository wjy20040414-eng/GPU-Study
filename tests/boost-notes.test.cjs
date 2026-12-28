'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const N=require('../Toolbox/boost-notes.cjs'),P=require('../Toolbox/paper.cjs');
const {lookup,evidence}=require('../Toolbox/tools.cjs');
const tr='Triton 面向怎样的编程模型？\nA. 标量程序、分块线程\nB. 分块程序、标量线程';
test('末问是抽象模型，提升模型对照页，检索中不带选项代号',async()=>{
 const r=await lookup(tr);
 a.ok(r.context.includes('分块程序')&&r.context.includes('标量线程'));
 a.match(r.context.slice(0,230),/383下/);
 a.ok(!/答案|故选|选项 [AB]/.test(r.context.slice(0,130)));
});
test('Triton 数值题不混入模型对照页',()=>{
 const z=N.find(P.split('Triton 在 NVIDIA 设备 num_warps=8 计算实际每实例线程数。'));
 a.match(z.body,/显式/);a.ok(!z.body.includes('383下'));
});
test('普通 CUDA 问题含 Triton 干扰项不切换',()=>{
 a.equal(N.find(P.split('哪个 API 可以分配设备内存？\nA. cudaMalloc\nB. Triton')),null);
});
test('设备内存与映射访问分开',()=>{
 a.equal(N.find(P.split('应如何用 cudaMemcpy 将主机数组复制到 GPU？')),null);
 a.match(N.find(P.split('让设备直接访问主机上的内存应如何映射？')).body,/零拷贝/);
});
test('性能建议不传给占用率的数值计算',()=>{
 a.equal(N.find(P.split('每块 512 个线程，最高占用率是多少？')),null);
 a.match(N.find(P.split('调优时试哪些候选线程块大小？')).body,/起点/);
});
test('型号证据仅在命中独立型号时提供，不能替其他型号背书',async()=>{
 const signal=new AbortController().signal;
 const v=await evidence('哪个设备可以进行图形渲染？','MTT S70',signal);
 a.match(v.text,/MTT S70/);a.ok(!/S80/.test(v.text));
 a.equal(N.option('图形渲染支持','MTT S700'),null);
 a.equal(N.option('谁的显存最大？','MTT S70'),null);
});
test('版本条件需要显示，未限定版本时不把硬件条件隐去',()=>{
 const note=N.find(P.split('CUDA 中 IEEE 754 支持哪些浮点数格式？'));a.match(note.body,/13\.5/);
 a.match(note.body,/10\.0/);a.match(note.body,/编译器/);
});
test('概念说明需附资料，数字和肯否关系不得由材料臆造',()=>{
 const p=P.split('如果不考虑访存，如何提升浮点数计算精度？');
 a.match(N.find(p).body,/舍入/);
 a.equal(N.find(P.split('GPU 访存性能如何？')),null);
});
test('资料不包含题号与选项字母串',()=>{
 a.doesNotMatch(JSON.stringify(N.catalog),/GPUT\d|正确选项|应选[A-F]|真题|参考答案/);
 for(const item of N.catalog)a.ok(item.url.startsWith('https://')&&item.title);
});
