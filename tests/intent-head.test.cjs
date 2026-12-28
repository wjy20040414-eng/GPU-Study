'use strict';
const {test}=require('node:test'), a=require('node:assert/strict');
test('低秩更新保持基矩阵不变，两个因子都参与意图分类',()=>{
  const head=require('../Toolbox/intent-head.cjs');
  const layer={labels:['p','q'],dim:3,rank:1,alpha:1,scale:2,W:[[1,0,0],[0,1,0]],A:[[1,1,1]],B:[[0],[2]]};
  const snapshot=JSON.stringify(layer);
  a.equal(head.rank(layer,[1,0,0],false)[0].id,'p');
  const scored=head.rank(layer,[1,0,0]);
  a.equal(scored[0].id,'q');
  a.ok(Math.abs(scored[0].prob-1/(1+Math.exp(-2)))<1e-6);
  a.equal(JSON.stringify(layer),snapshot);
  a.throws(()=>head.rank(layer,[1,0,NaN]));
});
test('实际训练会学习分类边界，支持禁用适配器对比',()=>{
 const head=require('../Toolbox/intent-head.cjs'),train=require('./intent-train.cjs');
 const layer={labels:['p','q'],dim:3,rank:1,alpha:1,scale:4,W:[[1,0,0],[0,1,0]]};
 const data=[{x:[1,0,0],y:1},{x:[0,1,0],y:0}];
 const run=train.fit(layer,data,data,{epochs:90,lr:0.06,seed:191});
 a.deepEqual(run.best.W,layer.W);
 a.equal(head.rank(run.best,[1,0,0])[0].id,'q');
 a.ok(run.steps>0&&run.best.B.flat().some(n=>n!==0));
});
