'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {split}=require('../Toolbox/paper.cjs');
const {solve}=require('../Toolbox/flow-engine.cjs');
function task(raw) {
  const p=split(raw);
  return {...p,raw,common:p.stem.includes('【本题】')?p.stem.split('【本题】')[0].replace('【公共条件】','').trim():''};
}
function check(t,values) {
  const ans=solve(t);
  assert.ok(ans?.explanation?.length>8 && ans.kind, t.prompt);
  assert.deepEqual([...ans.choice].map(c=>t.opts[c]).sort(),values.slice().sort());
}
// Optional local input is question-only. No question IDs or keys are needed.
const source=[path.join(__dirname,'heldout.jsonl'),path.join(__dirname,'../../heldout.jsonl')].find(x=>fs.existsSync(x));
test('CUDA comment labels survive option reordering',{skip:!source},()=>{
  const rows=fs.readFileSync(source,'utf8').trim().split(/\r?\n/).map(line=>task(JSON.parse(line).q));
  const kinds=new Set();
  for(const t of rows){
    const found=solve(t);
    if(!found)continue;
    kinds.add(found.kind);
    const values=t.keys.map(k=>t.opts[k]);
    for(let i=1;i<values.length;i++){
      const opts=Object.fromEntries(t.keys.map((k,j)=>[k,values[(i+j)%values.length]]));
      check({...t,opts},[...found.choice].map(k=>t.opts[k]));
    }
  }
  for(const kind of ['SIMT 活跃掩码','重汇聚点','直接后支配点','嵌套分支重汇聚','SIMT 分支发散','活跃线程编号'])
    assert.ok(kinds.has(kind),kind);
});
// Existing p0-simt and p0-cfg input fixtures.
const header='【公共条件】束宽为 8，初始全活跃，lane 0 在左。\n';
const branch='A: if (lane < 6) { B: if ((lane % 2)==0) { C: op; } else { D: op; } E: op; } else { F: op; } G: op;';
// Use the original labelled programs as parser inputs, with a comparison
// domain of values from the same pre-existing tests.
const domain=['11111111','11111100','10101000','01010100','00000011','00001011'];
function mask(input,query,bits=domain){
  const opts=Object.fromEntries(bits.map((v,i)=>['ABCDEF'[i],v]));
  return {...task(header+input+'\n【本题】'+query),opts,keys:Object.keys(opts)};
}
for(const [pc,bits] of Object.entries({A:'11111111',B:'11111100',C:'10101000',D:'01010100',E:'11111100',F:'00000011',G:'11111111'})){
  test('labelled branches restore parent masks at '+pc,()=>{
    const q='执行 PC = '+pc+' 时活跃掩码是什么？';
    check(mask(branch,q),[bits]);
    const t=mask(branch,q,domain.map(v=>[...v].reverse().join('')));
    check({...t,common:t.common.replace('在左','在右'),stem:t.stem.replace('在左','在右')},[[...bits].reverse().join('')]);
  });
}
const loop='A: for(int i=0;i<lane;++i){ B: if(i==2 && lane<6){continue;} C: if(i==3 && lane==5){break;} D: op; } E: op;';
test('continue and break preserve dynamic visits and final reconvergence',()=>{
  check(mask(loop,'第3次执行PC=D时的活跃掩码？'),['00000011']);
  check(mask(loop,'第4次执行PC=D时的活跃掩码？'),['00001011']);
  check(mask(loop,'PC=E 时的活跃掩码？'),['11111111']);
  assert.equal(solve(mask(loop,'PC=D时活跃掩码？')),null);
});
test('return removes retired lanes from later visits',()=>{
  const c='N=5，A: if (lane >= N) { B: return; } C: if ((lane & 1) != 0 || lane == 4) { D: op; } E: op;';
  const bits=['01011000','11111000','00000111'];
  check(mask(c,'PC=D 的活跃掩码？',bits),['01011000']);
  check(mask(c,'PC=E 的活跃掩码？',bits),['11111000']);
  check(mask(c,'PC=A 的真分支掩码？',bits),['00000111']);
});
test('nested path preserves the outer active mask',()=>check(task(header+branch+'\n【本题】PC = C 时活跃的是哪些 lane？\nA. 0\nB. 1\nC. 2\nD. 4'),['0','2','4']));
test('natural loop excludes entry and exit',()=>check(task('【多选】入口 S，出口 E。控制流图有边 S→H、H→B、B→H、H→E。回边 B→H 的自然循环包含哪些节点？\nA. S\nB. H\nC. B\nD. E'),['H','B']));
test('postdominance points downstream',()=>check(task('【单选】控制流图 CFG 的入口 S，出口 E，边为 S→A、S→B、A→J、B→J、J→E。S 的直接后支配节点是哪个？\nA. A\nB. B\nC. J\nD. E'),['J']));
for (const snippet of ['A: while(1){B: op;}','A: for(int j=0;j<10000000;j++){B: op;}','A: if(lane%0==0){B: op;}','A: if(lane<3){B: arbitrary();}','A: if (lane < X) {B: op;}','A: if (lane<6){B: op;} B: op;','A: if(lane++<3){B: op;}','A: if (lane<6){B: op;} trailing text','A: if (lane!=5){lane=3;B: op;}']) {
  test('reject unsupported code '+snippet,()=>assert.equal(solve(mask(snippet,'PC=B 的活跃掩码是多少？')),null));
}
