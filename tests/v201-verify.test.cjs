'use strict';
// Pure parsing and validation only. No prediction, retrieval, network or server.
const test=require('node:test'),a=require('node:assert/strict');
const {build}=require('../Toolbox/question.cjs');
const {decode}=require('../Toolbox/exam-model.cjs');
const {check,trivial}=require('../Toolbox/v2-verify.cjs');
function ask(prompt,values){
 const text='【单选】'+prompt+'\n'+values.map((s,i)=>'ABCDEF'[i]+'. '+s).join('\n');
 const t=build(text);
 a.equal(t.family,'number',text);
 return (expression,unit='',choice='A',reason='已按条件计算')=>decode(t,{expression,unit,choice,reason});
}
test('线程、线程块与线程束不可按相同的裸数匹配',()=>{
 const blocks=ask('每组 4 个线程块，总计多少个线程？',['8 个线程','16 个线程','32 个线程']);
 for(const u of ['个线程块','块','blocks','warp','束','元素','ms','字节'])
  a.equal(blocks('4*2',u,'C').choice,'',u);
 for(const u of ['线程','个线程','threads','个',''])
  a.equal(blocks('4*8',u,'C').choice,'C',u);
 const bare=ask('每个线程块有若干线程，实际启动多少个线程块？',[4,8,32]);
 a.equal(bare('4*2','线程').choice,'');
 a.equal(bare('4*2','blocks').choice,'B');
 a.equal(ask('占用了多少个 warp？',[8,16,32])('4*2','块').choice,'');
 a.equal(ask('总共多少个线程？',['4 个线程','8 个线程块'])('2*2','线程').choice,'');
});
test('裸数字选项只有在目标明确时才换算，保持 KiB 与 KB 的区别',()=>{
 const plain=ask('总大小为多少字节？',[3,3000,3072]);
 const hit=plain('1+2','KiB','A');
 a.equal(hit.choice,'C');a.equal(hit.rechecked,true);a.match(hit.output,/3072/);
 a.equal(plain('1+2','KB').choice,'B');
 a.equal(plain('1+2','ms').choice,'');
 a.equal(plain('1+2','000 B').choice,'');
 a.equal(ask('内存占用是多少（单位为 KiB）？',[4096,4,512])('2048*2','B').choice,'B');
 a.equal(ask('要多少毫秒？',[5,5000])('2+3','s').choice,'B');
 a.equal(ask('传输速率是多少 GB/s？',[2,2000])('1000*2','MB/s').choice,'A');
 a.equal(ask('总共需要多少位？',[2,16])('1+1','B').choice,'');
 a.equal(ask('缓存有 8 KiB，本次读写次数是多少？',[2,2048])('1+1','').choice,'A');
 a.equal(ask('总计是多少？',[2,2048])('1+1','KiB').choice,'A');
});
test('有量纲的选项仍按各自单位比对，重复换算结果及缺失单位不产生确定结论',()=>{
 a.equal(ask('总大小为多少字节？',['1 KiB','2 KiB','4 KiB'])('1024*2','B').choice,'B');
 a.equal(ask('总大小为多少字节？',['2 KiB','2048 B'])('1024*2','B').choice,'');
 a.equal(ask('总大小为多少字节？',['2 B','2048 B'])('1024*2','').choice,'');
 a.equal(ask('总大小为多少字节？',[2,'2048 B'])('1+1','KiB').choice,'B');
 a.equal(ask('共多少字节？',[1024,2048])('1024*2').choice,'B');
 a.equal(ask('理论占用率是多少？',['25%','50%'])('100/2','%').choice,'B');
});
test('复合恒等式和直接抄数同样需要解释与一致的选项',()=>{
 const run=ask('总数是多少？',[24,12,6]);
 for(const expr of ['24+0+0','0+(24-0)','1*24*1','((24)/1)/1','24^1^1','24*1.00+0','(24×1)÷1','abs(24)','pow(24,1)','24+5-5','2.4e1']){
  a.ok(trivial(expr),expr);
  a.equal(run(expr,'','A').rechecked,false,expr);
  a.equal(run(expr,'','B').choice,'',expr);
  a.equal(run(expr,'','?').choice,'',expr);
  a.equal(run(expr,'','A','尚不能确定').choice,'',expr);
 }
});
test('保留真实算式与首轮优先策略，包括最大值和余数',()=>{
 const run=ask('总数是多少？',[24,12,6]);
 for(const ex of ['4*6','(4*6)+0','max(24,12)','24%32','min(25,24)','ceil(47/2)','pow(2,3)*3']){
  const hit=run(ex,'','B');
  a.equal(hit.choice,'A',ex);a.equal(hit.rechecked,true,ex);
 }
});
test('涉及序号、相对位置、字母互引或图片时禁止换序',()=>{
 for(const phrase of ['前面两项都成立','第一、第二项成立','前述两种都满足','其余选项均不符合','A/B 任一种','A、C 都满足','Both of them','All previous choices','None of these','the first two options']){
  const t=build('【单选】哪一个条件成立？\nA. 甲\nB. 乙\nC. '+phrase);
  const v=check(t);
  a.equal(v.rotate,false,phrase);a.deepEqual(v.task.opts,t.opts);a.equal(v.restore('C'),'C');
 }
 const plain=build('【多选】以下哪些成立？\nA. 甲\nB. 乙\nC. 丙');
 const v=check(plain);
 a.equal(v.rotate,true);a.equal(v.restore('AC'),'AB');
 a.equal(v.restore('D'),'');a.equal(v.restore('AA'),'');
 a.equal(check(plain,true).rotate,false);
 a.equal(check({...plain,stem:'判断前两个选项是否成立。'}).rotate,false);
});
test('题末单位声明优先于背景条件，歧义目标放弃自动换算',()=>{
 a.equal(ask('带宽为 10 GB/s，本次传输总字节数是多少？',[8,8192])('2*4','KiB').choice,'B');
 a.equal(ask('耗时是多少，单位为毫秒？',[4,4000])('2+2','s').choice,'B');
 a.equal(ask('缓冲区需要多少空间（以 KiB 为单位）？',[4,4096])('1024*4','B').choice,'A');
 a.equal(ask('总计是多少字节（单位为 KiB）？',[4,4096])('1024*4','B').choice,'');
 a.equal(ask('How many bytes are read?',[3,3072])('1+2','KiB').choice,'B');
 a.equal(ask('传输需要多少个字节？',[3,3072])('1+2','KiB').choice,'B');
});
test('其他选项引用与相对顺序不能改变，普通计算题可轮换',()=>{
 for(const phrase of ['二者皆可','前两个都正确','后两项都不满足','第一种方法和第二种方法都合适','两者均满足','(A) / (B) 都可','All of the previous statements']){
  const t=build('【单选】选出最合适的方法。\nA. 方法甲\nB. 方法乙\nC. '+phrase);
  a.equal(check(t).rotate,false,phrase);
 }
 const t=build('【单选】每线程读取 2 个字节，共多少字节？\nA. 2\nB. 4\nC. 8');
 a.equal(check(t).rotate,true);
});
