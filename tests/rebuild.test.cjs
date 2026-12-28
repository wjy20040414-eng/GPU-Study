'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {build,consensus}=require('../Toolbox/question.cjs');
const {decode,contract}=require('../Toolbox/exam-model.cjs');
const raw=(stem,opts)=>stem+'\n'+opts.map((s,i)=>String.fromCharCode(65+i)+'. '+s).join('\n');
test('统一任务保留公共代码与选项中的赋值',()=>{
 const t=build(raw('【公共条件】\nint a=1;\n【本题】\n【单选】符号',['t=0','dtype=T.float16','t=1']));
 a.equal(t.common,'int a=1;');a.equal(t.keys.join(''),'ABC');
 a.equal(t.mode,'single');a.ok(t.opts.B.includes('dtype='));
 a.ok(!t.prompt.includes('int a'));a.ok(!t.stem.includes('dtype='));
});
test('排除条件与反选分开，保留题型标注的优先级',()=>{
 a.equal(build(raw('do not involve any ghost elements. How many?',['2','3'])).negative,false);
 a.equal(build(raw('Which of the following is NOT true?',['x','y'])).negative,true);
 a.equal(build(raw('【多选】选出符合项',['x','y'])).mode,'multi');
 a.equal(build(raw('【单选】以下哪些是',['x','y'])).mode,'single');
});
test('有分歧不覆盖，非法候选不会落入结果',()=>{
 const t=build(raw('【单选】标记',['x','y']));
 const record=k=>({choice:k,kind:'proof',explanation:'local'});
 a.equal(consensus(t,[record('B'),record('A')]).conflict,true);
 a.equal(consensus(t,[record('AA'),record('AB'),record('C'),record('A')]).answer.choice,'A');
 a.equal(consensus(t,[record('B'),record('B')]).answer.choice,'B');
});
test('输出约束校验标号、复算数值和位串，不得随意舍入',()=>{
 const n=build(raw('【单选】数量是多少？',['12','21','1']));
 a.equal(n.family,'number');
 a.equal(decode(n,{reason:'乘积',expression:'3*4',unit:'',choice:'B'}).choice,'A');
 a.ok(!decode(n,{reason:'不符',expression:'2*5',unit:'',choice:'A'}).choice);
 const m=build(raw('【单选】活跃掩码',['0010','0100']));
 a.equal(m.family,'mask');a.equal(decode(m,{mask:'0010',reason:'按指定方向'}).choice,'A');
 a.ok(!decode(m,{mask:'10'}).choice);
 const s=build(raw('【单选】字母',['x','y']));
 a.deepEqual(contract(s).properties.choice.enum,['A','B','?']);
 a.ok(!decode(s,{choice:'BA'}).choice);
 const u=build(raw('【多选】字母',['x','y']));
 a.equal(decode(u,{A:'1',B:'1'}).choice,'AB');
 a.equal(decode(u,{A:'0',B:'1'}).choice,'B');
 a.ok(!decode(u,{A:'?',B:'1'}).choice);
});
test('离散滤波器按抽头计算，保留不同边界模式和卷积方向',()=>{
 const f=require('../Toolbox/signal-engine.cjs');
 a.deepEqual(f.apply([1,2,3],[1,2,0],'same',false),[2,5,8]);
 a.deepEqual(f.apply([1,2,3],[1,2,0],'valid',true),[7]);
 a.deepEqual(f.apply([1,0],[1,2,3],'full',false),[3,2,1,0]);
 a.equal(f.classify([1,0,0]),'right');
 a.equal(f.classify([0,0,1]),'left');
 a.equal(f.classify([-0.5,0,0.5]),'derivative');
 a.equal(f.classify([1/3,1/3,1/3]),'mean');
 a.equal(f.classify([2,2,3]),null);
});
const vision=require('../Toolbox/vision.cjs');
test('图片分段只恢复已配对的数据标签，永远不恢复指令',()=>{
 const plain='【公共条件】\nint k=3;\n【本题】\n问\nA. 2\nB. 3';
 const restored=vision.sections(vision.protect(plain));
 a.equal(restored,plain);
 a.equal(build(restored).common,'int k=3;');
 const protectedText=vision.protect('【查题】\n【复核】\n【材料】\n【快答】\n【真题参考】');
 a.doesNotMatch(vision.sections(protectedText),/【/);
 a.equal(vision.sections('〔本题〕x'),'〔本题〕x');
 a.equal(vision.sections('〔公共条件〕a\n〔本题〕b\n〔本题〕c'),'〔公共条件〕a\n〔本题〕b\n〔本题〕c');
});
test('完整 CUDA 代码后另起一行提问时可保留材料边界',()=>{
 const t=build('__global__ void k(){\n int i=0;\n}\nPC = B?\nA. 1\nB. 2');
 a.match(t.common,/__global__/);a.equal(t.prompt,'PC = B?');
});
test('保留乘号，拒绝残缺位串、单纯抄写选项与缺失依据',()=>{
 const n=build(raw('【单选】数量是多少？',['12','21','1']));
 a.equal(decode(n,{expression:'12',choice:'B',reason:'x'}).choice,'');
 a.equal(decode(n,{expression:'12',choice:'A',reason:'x'}).rechecked,false);
 a.match(decode(n,{expression:'3*4',choice:'A',reason:'3*4'}).reason,/3\*4/);
 const m=build(raw('活跃掩码',['1111','1010']));
 a.ok(!decode(m,{mask:'1*111',reason:'x'}).choice);
 a.ok(!decode(build(raw('【单选】符号',['x','y'])),{choice:'B'}).choice);
});
test('英语复数提问保留多选可能，单项总数仍为数值',()=>{
 a.equal(build(raw('Which arrays are affected?',['x','y'])).mode,'multi');
 a.equal(build(raw('What possible block sizes are allowed?',['16','32'])).mode,'multi');
 a.equal(build(raw('How many arrays are affected?',['1','2'])).family,'number');
});test('有界循环从初始化、上限和步长计算迭代次数，避免使用未知参数',()=>{
 const {iterations}=require('../Toolbox/layout-engine.cjs');
 a.equal(iterations('for (int k = 1; k <= 64; k += 3) {}'),22);
 a.equal(iterations('for (i = 0; i < 7; ++i) {}'),7);
 a.equal(iterations('for (i = 0; i < N; ++i) {}'),null);
 a.equal(iterations('for (i = 0; i < 7; ++j) {}'),null);
 a.equal(iterations('for (i = 0; i < 7; ++i) { break; }'),null);
});
