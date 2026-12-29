'use strict';
// Pure question parsing → independent evidence → agreement → constrained generation.
// Specialists never consult the archive. A null return means abstain, not stop.
const {build,consensus}=require('./question.cjs');
const handler=require('./intent-dispatch.cjs');
const core=require('./calculator.cjs');
const conditions=require('./conditions.cjs');
const structured=require('./exam-model.cjs');
const {superscript}=require('./paper.cjs');
// Only power-aware programs may use terms that would otherwise be flattened by NFKC.
function powerSolver(t,name){
 if(!superscript.test(t.raw))return true;
 if((t.stem.match(/\^/g)||[]).length!==1||Object.values(t.opts).some(x=>x.includes('^')))return false;
 const stem=t.stem.replace(/\s+/g,'');
 return (name==='numeric'&&/在2\^[+-]?\d+处/.test(stem))||(name==='tiles'&&/计算\d+\^[23]次乘加/.test(stem));
}
const numeric=require('./v2-numeric.cjs');
const solvers=[['spatial',require('./v2-spatial.cjs')],['tiles',require('./v2-tiles.cjs')],
 ['semantics',require('./v2-semantics.cjs')],['numeric',numeric],
 ['layout',require('./layout-engine.cjs')],['signal',require('./signal-engine.cjs')],['flow',require('./flow-engine.cjs')],['quantity',require('./quantity-engine.cjs')],
 ['concept',require('./concept-engine.cjs')]];
function candidates(t){
 const votes=[],declined=[],faults=[];
 if(!t.keys.length||t.broken)return {votes,declined,faults};
 function attempt(name,fn){
  try{
   const result=fn();
   if(result?.choice)votes.push({...result,source:name});else declined.push(name);
  }catch{faults.push(name)}
 }
 for(const [name,solver] of solvers)if(powerSolver(t,name))attempt(name,()=>solver.solve(t));
 if(!superscript.test(t.raw)&&t.common&&!t.negative&&t.mode!=='multi'){
  const b=core.read(t.raw);
  if(b)attempt('scoped',()=>conditions.solve(t.raw,b));
 }
 return {votes,declined,faults};
}
function combine(t,base,collection){
 const {votes,declined,faults}=collection;
 const trace={...base.trace,family:t.family,mode:t.mode,modeSource:t.modeSource,
  scopeText:!!t.common,declined,faults};
 if(base.notice||base.trace.conflict||t.broken||!t.keys.length)
  return {...base,task:t,trace};
 const proposals=[...votes];
 if(base.answer?.choice&&!proposals.some(v=>v.kind===base.answer.kind&&v.choice===base.answer.choice))proposals.push({...base.answer,source:'existing'});
 if(!proposals.length&&base.answer)trace.reason='unmatched';
 const result=consensus(t,proposals);
 const chosen=result.answer;
 trace.proposed=proposals.length;
 trace.checks=Math.max(trace.checks||0,result.checks);
 trace.evidence=result.evidence;
 if(result.conflict){trace.reason='disagreement';trace.conflict=true}
 else if(chosen){
  trace.reason=result.checks>1?'agreement':'proof';
  trace.intent=chosen.kind;trace.selected=chosen.source;
 }else if(proposals.length)trace.reason='invalid-candidate';
 return {answer:chosen,task:t,trace};
}
function preview(q){
 const task=build(q);
 const base=superscript.test(q)?{answer:null}:require('./router.cjs').plan(q);
 if(base.conflict||base.blocked||task.broken)return base;
 const {votes}=candidates(task);
 const both=consensus(task,[...votes,base.answer]);
 if(both.conflict)return {answer:null,conflict:true};
 if(!both.answer)return base;
 return {answer:both.answer,reason:base.reason,enumerated:votes.some(r=>['concept','flow','quantity','spatial','semantics','numeric','tiles'].includes(r.source))};
}
async function decide(q,opts={}){
 const task=build(q);
 if(!task.broken&&!task.keys.length&&(task.longForm||task.blank)){
  const answer=task.blank&&!task.longForm&&powerSolver(task,'numeric')?numeric.fill(task):null;
  if(answer||task.longForm)return {task,answer,trace:{family:'open',mode:task.mode,intent:answer?.kind||null,
    reason:answer?'proof':'multi-goal',conflict:false,checks:answer?1:0,structured:'off',selected:answer?'numeric':null}};
 }
 const local=candidates(task);
 // Preserve the legacy formula library only as a peer, including its ambiguity guards.
 const base=superscript.test(q)?{answer:null,trace:{reason:'notation',checks:0,structured:'off',conflict:false}}:await handler.decide(q,{...opts,ready:opts.ready&&!local.votes.length});
 return require('./calc-mlp.cjs').route(combine(task,base,local),opts);
}
function describe(d){
 const notes=[handler.describe(d)];
 if(d.task?.keys.length)notes.push('题型判断　'+({single:'单选',multi:'多选',unknown:'未明确'})[d.task.mode]+
   (d.task.modeSource==='explicit'?'（题面标注）':'（从问法推断）')+'。');
 if(d.trace.evidence?.length)notes.push('独立求解　'+[...new Set(d.trace.evidence)].join('、')+'。');
 return notes.filter(Boolean).join('\n');
}
async function respond(decision,t,signal,until,photo,infer){
 const review=t.review||!!decision.trace.conflict;
 const original=()=>infer(t.query,signal,review,until,t.fast,photo);
 const task=decision.task;
 if(!task||task.broken||task.keys.length<2||photo?.uncertain||photo?.rawOptions)return original();
 try{
  return await structured.predict(task,{signal,until,fast:t.fast,review,photo});
 }catch(err){
  signal.throwIfAborted();
  if(until-Date.now()<5000)throw err;
  const backup=await original();
  return {...backup,validation:{format:'fallback',valid:false,attempts:1},output:backup.output+'\n\n结构化生成不可用，已回退普通作答，请核对。'};
 }
}
function imageProof(...args){
 return require('./image-proof.cjs').check(preview,...args);
}
module.exports={imageProof,preview,decide,combine,candidates,describe,respond,available:handler.available};
