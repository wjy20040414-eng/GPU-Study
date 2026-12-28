'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const V=require('../Toolbox/vision.cjs');
const q='【单选】某次启动共有 6 个线程块，每个块包含 48 个线程，每个 warp 大小为 32。共需要组织多少个 warp？\nA. 6\nB. 12\nC. 9\nD. 48';
const shot=(o,confidence=92,v=q)=>V.compare(v,o,confidence);
test('标点与换行、题型内空格、无关汉字不应阻止计算',()=>{
 a.equal(shot(q.replace('某次','革次').replace('【单选】','【 单选 】').replace('，','、').replace('多少','多\n少')).gate,'minor');
 a.equal(shot(q.replace('，','；').replace('C.','C、')).gate,'layout');
 a.equal(shot(q).gate,'exact');
});
test('操作数、分支方向、单位、作用范围、选项值、极性变化都要回看原图',()=>{
 for(const [x,y]of [['48','4 8'],['48','49'],['48','-48'],['共需','不需'],['每个','最后一个'],['单选','多选'],['warp','block'],['12','21'],['B.','C.'],['C. 9','C. 6'],['多少','最少']]){
  const r=shot(q.replace(x,y));a.ok(!r.safe,x+' => '+y);
 }
 for(const x of ['i <= 2','i > 2','i < 3','i < -2','i < 2 KiB','i < 2.5']){
   a.equal(shot(q+' '+x,90,q+' i < 2').safe,false);
 }
 for(const [x,y] of [['32 KiB','32 KB'],['32位','32字节'],['尾块','首块'],['有效','无效'],['行主序','列主序'],['左移','右移'],['相邻','不相邻'],['0xFF','0xFE'],['执行2次','执行两次']]){
   a.equal(shot(q.replace('某次',x),95,q.replace('某次',y)).safe,false);
 }
});
test('低置信、图形、选项缺失、未知内容与转写失败不走计算器',()=>{
 for(const r of [shot(q,79),shot(q,NaN),shot(''),shot('',0,''),shot(q,90,q+'【图示】'),shot(q,90,'如图所示'+q),shot(q,90,q.replace('\nB. 12','')),shot(q,90,q+'【不清】')])a.equal(r.gate,'blocked');
});
test('独立读图确认时才可采用冲突中的计算结果，复读请求不带旧题干或推理',async()=>{
 const o=q.replace('48','49'), pair=shot(o);
 a.equal(pair.safe,false);
 for(const [txt,yes]of [[q,true],[o,false],[q.replace('12','13'),false],[null,false]]){
    const p={...pair,uncertain:true,transcribed:true,disputed:true,url:'data:image/png;base64,AAAA'};
    const ok=await V.confirm(p,q,new AbortController().signal,Date.now()+80000,async()=>txt?{text:txt}:null);
    a.equal(ok,yes);a.equal(p.uncertain,!yes);
    if(yes){a.match(V.note(p),/核对|复读/);a.doesNotMatch(V.note(p),/已交由模型对照/)}
    a.doesNotMatch(JSON.stringify(V.stats(p)),/线程|base64/);
 }
});
test('复读超时和取消不绕过校验',async()=>{
 const p={...shot(q.replace('48','49')),uncertain:true};
 a.equal(await V.confirm(p,q,new AbortController().signal,Date.now()+500,async()=>({text:q})),false);
 a.equal(await V.confirm(p,q,new AbortController().signal,Date.now()+65000,async()=>{throw Error('unavailable')}),false);
 const c=new AbortController();c.abort();await a.rejects(V.confirm(p,q,c.signal,Date.now()+65000,async()=>({text:q})),/abort/i);
});
