'use strict';
// Optional replay. Derive a mock catalog entirely from the pinned answer-free prompts.
// Every placeholder uses A regardless of the original key. Run as a separate process.
const assert=require('node:assert/strict');
const {index,mapped}=require('../Toolbox/reference.cjs');
const {split}=require('../Toolbox/paper.cjs');
const {load}=require('./protocol.cjs');
const duplicate=new Set(["m23-20-10","m23-20-12","f23-11","f24-2-3","f24-2-4","f24-2-5","f24-3-1","f24-3-3","f24-4-1","f24-5-1","f24-5-2","f24-6-2","f24-6-3","f24-6-4","f24-8-1","f24-8-2","f24-8-3","f24-9-1","f24-9-2"]);
const heldout=load('heldout').filter(d=>!duplicate.has(d.id));
const db={rows:[],common:{}};
for (const {id,q} of heldout) {
  const pair=q.split('【本题】');
  const common=pair.length===2?id:'';
  if(common)db.common[id]=pair[0].replace(/^【公共条件】/,'').trim();
  db.rows.push({id,topic:'',title:'',body:pair.at(-1).trim(),common,answer:'**答案 A**'});
}
assert.equal(db.rows.length,240);
const rank=index(db);
const metrics={unique:heldout.length,top1:0,top3:0,hasMockLetter:0,reordered:0,correctlyMapped:0,suppressed:0,changedNumber:0,changedUnit:0};
for (const {id,q} of heldout) {
  const list=rank(q,true);
  if(list[0]?.r.d.id===id)metrics.top1++;
  const h=list.find(v=>v.r.d.id===id);
  if(!h)continue;
  metrics.top3++;
  if(!mapped(h))continue;
  metrics.hasMockLetter++;
  const p=split(q),rev=p.keys.toReversed();
  const opts=(ord,fn=x=>x)=>p.stem+'\n'+p.keys.map((k,i)=>k+'. '+fn(p.opts[ord[i]],i)).join('\n');
  const changed=opts(rev);
  const selected=s=>rank(s,true).find(t=>t.r.d.id===id);
  const revHit=selected(changed);
  const match=revHit?mapped(revHit):'';
  metrics.reordered++;
  if(match){
    assert.ok(match.includes('A → 本题 '+rev[0]),id+' wrong mapping');
    metrics.correctlyMapped++;
  }else metrics.suppressed++;
  if(/\d/.test(p.stem)) {
    const alt=selected(q.replace(/\d/,d=>String((Number(d)+1)%10)));
    assert.ok(!alt||!mapped(alt),id+' changed numeric condition');
    metrics.changedNumber++;
  }
  const unit=selected(opts(p.keys,(x,i)=>i?x:x+' KiB'));
  assert.ok(!unit||!mapped(unit),id+' changed option text');
  metrics.changedUnit++;
}
assert.equal(Object.keys(require.cache).some(f=>f.endsWith('archive.json')),false);
console.log(JSON.stringify(metrics));
