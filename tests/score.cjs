'use strict';
// Separate, offline scoring process. No inference client. The model only sees collect.cjs prompts.
const fs=require('node:fs');
const {root,sum,load,target,protocol,endpoints,sources}=require('./protocol.cjs');
function key(set) {
  const exam=set==='heldout';
  const bytes=fs.readFileSync(root(exam?'../Toolbox/archive.json':'practice-key.json'));
  if(sum(bytes)!==(exam?'d55255bad73ffe045faeb149cb2805ac5b35a62545376d19e103a060d5858817':'79678fb17346b8d00d808ae859ec5ce6d7fb5a3403dc3e11e4d044d35096ec4c')) throw Error('评分依据被改动。');
  const full=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
  if(!exam) return new Map(Object.entries(full).map(([id,s])=>[id,/^[A-F]+$/.test(s)?s:'manual']));
  return new Map(full.rows.map(d=>{
    const s=d.answer.match(/^\*\*答案\s+([A-F]+)\*\*/)?.[1];
    return [d.id,/^题干及选项见/.test(d.body)?'duplicate':!s||d.answer.includes('需辨析')?'manual':s];
  }));
}
function readRun(set,arm,tag,rows) {
  const parts=fs.readFileSync(target(set,arm,tag),'utf8').trimEnd().split('\n');
  const header=JSON.parse(parts.shift());
  if(header.version!==protocol()||header.source!==sources[set][0]||header.set!==set||
     header.model!==endpoints[arm][1]||header.arm!==arm||header.tag!==tag||
     parts.length!==rows.length) throw Error('必须先完成同一协议下的全部答题。');
  return parts.map((s,i)=>{
    const d=JSON.parse(s);
    if(d.id!==rows[i].id||typeof d.basic!=='string'||typeof d.calc!=='string') throw Error('预测顺序或内容不完整。');
    return d;
  });
}
function main() {
  const [set,tag='final',requested='both']=process.argv.slice(2);
  if(set==='heldout'&&requested!=='both')throw Error('真题必须等两组预测都封存后再计分。');
  const rows=load(set), arms=requested==='both'?['base','tuned']:[requested];
  const runs=arms.map(arm=>readRun(set,arm,tag,rows));
  const keys=key(set);
  const refs=rows.map(({id})=>keys.get(id));
  if(refs.some(k=>!k))throw Error('缺失评分标准。');
  const kept=refs.map((k,i)=>/^[A-F]+$/.test(k)?i:-1).filter(i=>i>=0);
  const correct=(d,i,mode)=>d[mode]===refs[i].split('').sort().join('');
  const report={set,total:refs.length,duplicate:refs.filter(s=>s==='duplicate').length,
    manual:refs.filter(s=>s==='manual').length,graded:kept.length,results:[]};
  for (const mode of ['basic','calc']) for (const [j,run] of runs.entries()) {
    const hits=kept.filter(i=>correct(run[i],i,mode));
    const times=run.map(d=>d.ms).sort((a,b)=>a-b);
    const tally=ids=>({n:ids.length,correct:ids.filter(i=>correct(run[i],i,mode)).length});
    const item={arm:arms[j],mode,correct:hits.length,percent:+(hits.length*100/kept.length).toFixed(2),
      oneKey:tally(kept.filter(i=>refs[i].length===1)),manyKeys:tally(kept.filter(i=>refs[i].length>1)),
      unanswered:kept.filter(i=>!run[i][mode]).length,timeout:run.filter(t=>t.status==='timeout').length,
      truncated:run.filter(t=>t.status==='truncated').length,medianModelMs:times[Math.floor(times.length/2)],
      p90ModelMs:times[Math.ceil(times.length*.9)-1]};
    if(mode==='calc')item.ruleCount=kept.filter(i=>run[i].rule).length;
    if(j===1){
      item.fixed=hits.filter(i=>!correct(runs[0][i],i,mode)).length;
      item.lost=kept.filter(i=>correct(runs[0][i],i,mode)&&!correct(run[i],i,mode)).length;
    }
    report.results.push(item);
  }
  console.log(JSON.stringify(report,null,2));
}
try{main()}catch(e){console.error(e.message);process.exitCode=1}
