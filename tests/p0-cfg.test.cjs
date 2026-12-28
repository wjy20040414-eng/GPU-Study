'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {solve}=require('../Toolbox/router.cjs');
const mc=(q,o,m=false)=>'【'+(m?'多':'单')+'选】'+q+'\n'+o.map((v,i)=>'ABCDEF'[i]+'. '+v).join('\n');

const diamond='控制流图 CFG 的入口 S，出口 E，边为 S→A、S→B、A→J、B→J、J→E。';
const loop='入口 S，出口 E。控制流图有边 S→H、H→B、B→H、H→E。';
const options=['A','B','J','E'];
test('汇合与支配方向',()=>{
 a.equal(solve(mc(diamond+'S 的直接后支配节点是哪个？',options))?.choice,'C');
 a.equal(solve(mc(diamond+'节点 J 的直接支配者是？',['A','B','S','J']))?.choice,'C');
 a.equal(solve(diamond+'J 的直接前驱有几个？')?.value,'2');
 a.equal(solve(diamond+'控制流边共有几条？')?.value,'5');
 a.equal(solve(diamond+'哪些节点严格支配 J？')?.value,'S');
 a.equal(solve('入口 S 分支至 A、B，A 和 B 均只指向 C，C 只指向出口 E。S 的直接后支配节点是哪个？')?.value,'C');
});
test('回边判定、自然循环和多项逐句验证',()=>{
 a.equal(solve(mc(loop+'哪条是回边？',['S→H','H→B','B→H','H→E']))?.choice,'C');
 a.equal(solve(mc(loop+'回边 B→H 的自然循环包含哪些节点？',['S','H','B','E'],true))?.choice,'BC');
 a.equal(solve(mc(loop+'以下哪些描述正确？',['H 支配 B','B 是 H 的直接支配节点','E 后支配 H','H 不支配 H'],true))?.choice,'AC');
 a.equal(solve(mc(loop+'以下哪些描述是错误的？',['H 支配 B','B 是 H 的直接支配节点','E 后支配 H','H 不支配 H'],true))?.choice,'BD');
 a.equal(solve(mc('控制流图为 S→A、A→B、A→C、B→D、C→D、D→E。入口 S，出口 E。关于 D 的支配关系哪些正确？',['S 支配 D','A 是 D 的直接支配节点','B 支配 D','D 支配自身'],true))?.choice,'ABD');
});
test('公共材料与多出口，提前返回使 J 不再后支配',()=>{
 const s='【公共条件】CFG，入口为 S，边 S->L, S->R, L->J, R->J, L->Ret, J->E。【本题】';
 a.equal(solve(s+'J 的 idom 是谁？')?.value,'S');
 a.equal(solve(s+'S 的 ipdom 是谁？')?.value,'虚拟出口');
 a.equal(solve(mc(s+'S 的直接后支配节点是谁？',['J','E','虚拟出口']))?.choice,'C');
 a.equal(solve('CFG 入口S，S->A->T，A->A。哪条边是回边？')?.value,'A→A');
});
test('持有控制块的入口不必是字母 A，不计重复边',()=>{
 const g='CFG 边集 0→1,1→2,2→3,1→3,1→3,3→4。';
 a.equal(solve(g+'节点 3 的直接支配节点是谁？')?.value,'1');
 a.equal(solve(g+'节点 1 的后继节点有几个？')?.value,'2');
 a.equal(solve(g+'从 0 到 4 的控制流图有多少条边？')?.value,'5');
});
test('不完整、冲突、不连通或无出口时不臆断',()=>{
 for(const s of ['CFG 如图。S 的 IPDOM 是谁？','CFG 有边 S→A、T→B、A→E、B→E。S 的直接后支配节点？','CFG S→A、A→S，入口S，S的直接后支配节点？',diamond+'增加边 S→E 后 S 的直接后支配节点？',diamond+'Z 的直接后支配节点？',diamond+'S 和 A 的直接后支配节点分别是什么？',diamond+'S 的直接支配节点是谁？',diamond+'E 的直接后支配节点是谁？',diamond+'S 的直接后支配节点是？\nA. A\nB. J\nC. J'])a.equal(solve(s)?.choice||'', '',s);
});
test('图算法由删点可达性独立核验 90 组有环/无环图',()=>{
 const {analyze}=require('../Toolbox/cfg.cjs');
 for(let h=0;h<90;h++){
  const nodes=Array.from({length:4+h%7},(_,i)=>String(i)),last=nodes.at(-1);
  const edges=nodes.slice(1).map((v,i)=>[nodes[i],v]);
  for(let i=0;i<nodes.length-1;i++)for(let j=1;j<nodes.length;j++)if((i*19+j*11+h*7+i*j)%9<2)edges.push([nodes[i],nodes[j]]);
  const r=analyze(edges,'0',last);
  function reach(v,skip,dir){
   const set=new Set(v===skip?[]:[v]);
   for(const u of set)for(const e of edges)if(e[dir]===u&&e[1-dir]!==skip)set.add(e[1-dir]);
   return set;
  }
  for(const u of nodes)for(const v of nodes){
   a.equal(r.dom.get(u).has(v),!reach('0',v,0).has(u));
   a.equal(r.post.get(u).has(v),!reach(last,v,1).has(u));
  }
  for(const [s,t] of edges)a.equal(r.back.includes(s+'→'+t),r.dom.get(s).has(t));
 }
});
