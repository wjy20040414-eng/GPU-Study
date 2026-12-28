'use strict';
const {input}=require('./cn-quantities.cjs');
const workload=require('./cn-workload.cjs');
const tiles=require('./cn-tiles.cjs');
const code=require('./cn-code.cjs');
module.exports.solve=(raw,p)=>{
  if(!/[\u3400-\u9fff]/.test(raw.stem)||raw.negative||p.broken||/【公共条件】|有误|不正确|不成立|不属于|不可能|除外/.test(p.prompt))return null;
  const x=input(raw);
  return workload.solve(x)||tiles.solve(x)||code.solve(x,p);
};
