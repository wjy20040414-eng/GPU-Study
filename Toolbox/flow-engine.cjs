'use strict';
// Lower a restricted CUDA teaching kernel to labelled, bounded SIMT instructions.
// Unrecognized statements invalidate the trace. Text is never executed as JS.
const {simulate}=require('./simt-stack.cjs');
const CFG=require('./cfg.cjs');
const check=value=>{if(!value)throw new Error('Unresolved control flow');};
const clean=s=>s.normalize('NFKC').replace(/\r/g,'').trim();
const list=xs=>'{'+[...xs].sort((a,b)=>a-b).join(', ')+'}';
function width(header,question){
  function find(text){
    const re=/(?:warp\s*(?:大小|宽度?|size)|线程束(?:大小|宽度)|束宽|每(?:个)?warp)(?:\s*(?:为|有|含|是|:|=|of|is|to|变为|改为|由\s*\d+\s*(?:增至|增加到|变为|改为|减到)|of\s+[^,?]{1,55}?\s+(?:increases?|changes?)\s+to))?\s*(\d+)\b/gi;
    const nums=[...text.matchAll(re)].map(m=>+m[1]);
    if(!nums.length)return null;
    check(new Set(nums).size===1&&nums[0]>0&&nums[0]<=128);
    return nums[0];
  }
  const w=find(question)??find(header);
  check(w);
  return w;
}
function lower(common,prompt){
  const defs=Object.create(null),names=new Set(),prefix=[];
  const label=/^(?:PC\s*(?:=|:)?\s*)?([A-Z][A-Za-z0-9_]{0,11}|\d{1,4})\s*$/;
  const lineCode=common.replace(/^\s*\x60{3}\w*\s*$/gm,'');
  const kernel=lineCode.match(/\b__global__\s+(?:void\s+)?\w+\s*\([^{}]*\)\s*\{/);
  let body,header;
  if(!kernel){
    const start=lineCode.search(/\b\w+\s*:\s*(?:if|for|op|work|nop)\b/);
    check(start>=0);
    body=lineCode.slice(start).trim();
    header=lineCode.slice(0,start);
    check(!/[{};]|\b(?:while|switch|goto|return|break|continue)\b/.test(header));
  }else{
    header=lineCode.slice(0,kernel.index);
    const end=lineCode.lastIndexOf('}');
    check(end>kernel.index+kernel[0].length-1&&!/[{};]/.test(lineCode.slice(end+1)));
    const lines=lineCode.slice(kernel.index+kernel[0].length,end).split('\n');
    const aliases=new Map();
    let started=false;
    for(const line of lines){
      const [before,...rest]=line.split('//');
      const code=before.trim(),comment=rest.join('//').trim();
      const pc=comment.match(label)?.[1];
      check(pc||!/^PC\b/i.test(comment));
      if(pc){check(!names.has(pc));names.add(pc)}
      const mark=pc?pc+': ':'';
      if(!code){if(pc)prefix.push(mark+'op;');continue}
      if(code==='{'||code==='}'){
        prefix.push(code);if(pc)prefix.push(mark+'op;');continue;
      }
      const decl=code.match(/^(?:const\s+)?(?:unsigned\s+)?(?:int|auto)\s+(\w+)\s*=\s*(threadIdx\.x|lane|\d+)\s*;$/);
      if(decl){
        check(!started&&!aliases.has(decl[1])&&!Object.hasOwn(defs,decl[1]));
        if(/^\d+$/.test(decl[2]))defs[decl[1]]=+decl[2];
        else aliases.set(decl[1],decl[2]==='lane'?'lane':'tid');
        if(pc)prefix.push(mark+'op;');
        continue;
      }
      started=true;
      const other=code.match(/^(}\s*)?else\s*(\{)?$/);
      if(other){
        prefix.push((other[1]||'')+'else {');
        if(pc)prefix.push(mark+'op;');
        if(!other[2])prefix.push('@brace');
        continue;
      }
      if(/^(?:if|for)\s*\(/.test(code)){
        const normalized=code.replace(/\b[A-Za-z_]\w*\b/g,n=>aliases.get(n)??n);
        prefix.push(mark+normalized);
        continue;
      }
      if(/^__syncthreads\s*\(\s*\)\s*;$/.test(code)){prefix.push(mark+'op;');continue;}
      check(/^(?:return|continue|break|op|work|nop)\s*;$/.test(code));
      prefix.push(mark+code);
    }
    body=prefix.join(' ').replace(/@brace\s*\{/g,'');
  }
  for(const m of header.matchAll(/(?:^|[\s,;。])(?:const\s+)?(?:int\s+)?([A-Za-z_]\w*)\s*=\s*(\d+)\s*(?=[,;。]|$)/g)){
    check(!Object.hasOwn(defs,m[1]));defs[m[1]]=+m[2];
  }
  for(const key of Object.keys(defs)){
    check(!['lane','tid','constructor','__proto__','prototype'].includes(key)&&key.length<=25);
    const changes=[...prompt.matchAll(new RegExp('\\b'+key+'\\s*(?:=(?!=)|为|改为|变为|取)\\s*([^,。;?\\s]+)','g'))];
    check(changes.length<=1);
    if(changes.length){check(/^\d{1,9}$/.test(changes[0][1]));defs[key]=+changes[0][1]}
  }
  check(!/blockIdx|threadIdx\.[yz]|warp编号|第\s*[2-9]\d*\s*个\s*warp|初始(?:活跃)?掩码|非全活跃|部分活跃|偏移/i.test(header));
  return {body,header,defs};
}
// The true and false edges of an if both continue at the following
// statement. A labelled closing brace is a real join node in this notation.
function controlFlow(body){
  check(!/\b(?:for|while|break|continue|return)\b/.test(body));
  const tokens=body.match(/[{};:]|\w+|[^\s]/g)||[];
  let cursor=0,seq=0;
  const next=()=>tokens[cursor++],eat=t=>tokens[cursor]===t&&(cursor++,true);
  function parse(depth){
    check(depth<=12);
    const nodes=[];
    while(cursor<tokens.length&&tokens[cursor]!=='}'){
      let id='@'+(++seq);
      if(tokens[cursor+1]===':'){id=next();next()}
      const op=next();
      const node={id,depth};nodes.push(node);
      if(op==='if'){
        while(cursor<tokens.length&&tokens[cursor]!=='{')next();
        check(eat('{'));node.yes=parse(depth+1);check(eat('}'));
        node.no=[];
        if(eat('else')){check(eat('{'));node.no=parse(depth+1);check(eat('}'))}
      }else{
        check(['op','nop','work'].includes(op));
        if(eat('('))check(eat(')'));
        check(eat(';'));
      }
    }
    return nodes;
  }
  const tree=parse(0),edges=[],branches=[];
  check(tree.length&&cursor===tokens.length);
  function link(nodes,after){
    for(const n of nodes.slice().reverse()){
      if(n.yes){
        const yes=link(n.yes,after),no=link(n.no,after);
        edges.push([n.id,yes],[n.id,no]);
        branches.push({...n,other:no});
      }else edges.push([n.id,after]);
      after=n.id;
    }
    return after;
  }
  const entry=link(tree,'@exit'),g=CFG.analyze(edges,entry,'@exit');
  check(g?.post&&branches.length);
  function nearest(map,id){
    const all=[...map.get(id)].filter(v=>v!==id);
    return all.find(v=>all.every(w=>map.get(v).has(w)));
  }
  for(const b of branches)b.join=nearest(g.post,b.id);
  return {branches,g,nearest};
}
function answer(t,choice,kind,explanation){
  check(choice&&choice.length<=t.keys.length&&!(t.mode==='single'&&choice.length>1));
  return {choice,kind,explanation};
}
function select(t,expected,kind,why,format=s=>s.trim()){
  const set=new Set(expected.map(String));
  const matches=t.keys.filter(k=>set.has(format(t.opts[k])));
  check(matches.length===set.size&&new Set(matches.map(k=>format(t.opts[k]))).size===set.size);
  return answer(t,matches.join(''),kind,why);
}
function nearestJoin(t,q,body){
  const {branches,g,nearest}=controlFlow(body);
  const points=branches.map(b=>b.join);
  const detail=branches.map(b=>b.id+' → '+b.join).join('，');
  const pcLabel=s=>s.trim().replace(/^(?:PC|instruction|节点|指令)\s*[:=]?\s*/i,'');
  const join=/收敛点|汇合点|重汇聚|reconvergen/i;
  if(join.test(q)&&/(?:描述|说法|表述)/.test(q)){
    const max=Math.max(...branches.map(b=>b.depth));
    const accepted=t.keys.filter(k=>{
      const s=t.opts[k].replace(/\s/g,'');
      const m=s.match(/^(?:PC[=:]?)?(\w+)(是|为|不是)(最内层|最外层|中间层|全局)(?:分支)?的?(?:分支)?(?:汇合点|收敛点|重汇聚点)[。.]?$/);
      check(m&&g.dom.has(m[1]));
      const depth=m[3]==='最内层'?max:m[3]==='中间层'?1:0;
      if(m[3]==='中间层')check(max===2);
      const level=branches.filter(b=>b.depth===depth);
      check(level.length===1);
      return (level[0].join===m[1])===(m[2]!=='不是');
    });
    return answer(t,accepted.join(''),'嵌套分支重汇聚','按分支到出口的最近公共后支配点，'+detail+'。');
  }
  const named=[...q.matchAll(/(?:\bPC\b|\binstruction\b|指令|节点)\s*[=:]?\s*(\w+)\b/gi)].map(m=>m[1]).filter(id=>g.dom.has(id));
  if(join.test(q)&&!named.length){
    check(/which instructions|哪些|所有|各个/i.test(q)&&points.every(v=>v&&!v.startsWith('@')));
    return select(t,points,'重汇聚点','逐个分支求直接后支配点，'+detail+'。',pcLabel);
  }
  check(named.length===1);
  const id=named[0],map=join.test(q)||/post[- ]?dom|后支配|ipdom/i.test(q)?g.post:g.dom;
  const nearestId=nearest(map,id);
  check(nearestId&&!nearestId.startsWith('@'));
  if(join.test(q))check(branches.some(b=>b.id===id));
  return select(t,[nearestId],map===g.post?'直接后支配点':'直接支配点',map===g.post?
    '从 '+id+' 到出口的所有路径最先共同通过 '+nearestId+'。'+detail+'。':
    '从入口到 '+id+' 的所有路径都经过 '+nearestId+'，且它是距离目标最近的严格支配点。',pcLabel);
}
function execute(t){
  const q=clean(t.prompt),s=clean(t.stem);
  if(!/\bif\s*\(|\bfor\s*\(/.test(s)){
    if(!/控制流图|CFG|后支配|前驱|后继|回边|支配树|自然循环|[ip]?dom\(/i.test(s))return null;
    const result=CFG.solve(t)||require('./v13-cfg.cjs').solve(t.raw);
    if(!result?.choice)return null;
    return answer(t,result.choice,result.kind,result.why||result.explanation);
  }
  if(t.negative||!t.common||!/(?:\bPC\b|instruction|指令|掩码|支配|发散|收敛|活跃|重汇聚)/i.test(q))return null;
  const {body,header,defs}=lower(clean(t.common),q);
  const w=width(header,q);
  const lanes=Array.from({length:w},(_,i)=>i);
  const run=simulate(body,lanes,defs);
  if(/收敛点|重汇聚|汇合点|支配|reconvergen|dominator|ipdom|idom/i.test(q))return nearestJoin(t,q,body);
  const splits=run.events.filter(e=>e.yes?.length&&e.no?.length);
  if(/发散|分歧|divergen/i.test(q)&&/多少|几个|几次|次数|how many/i.test(q)&&!/未|没有|多少个\s*warp|how many warps/i.test(q)){
    const dynamic=/次数|几次|多少次|dynamic/i.test(q);
    const n=dynamic?run.divergences:run.splitPCs;
    const trace=splits.slice(0,8).map(e=>(e.pc||e.op)+' 的两路分别有 '+e.yes.length+' 和 '+e.no.length+' 个线程').join('，');
    return select(t,[n],'SIMT 分支发散','只计真假两路均有活跃线程的条件。'+(trace?trace+'。':'')+
      '不同发散点 '+run.splitPCs+' 处，动态发散 '+run.divergences+' 次。');
  }
  const targets=[...q.matchAll(/(?:\bPC\b|\binstruction\b|指令)\s*(?:[=:]|为)?\s*(\w+)/gi)];
  check(targets.length===1);
  const pc=targets[0][1];
  const hits=run.events.filter(e=>e.pc===pc);
  const visit=q.match(/第\s*(\d+)\s*次/);
  check(hits.length===1||visit);
  const event=hits[visit?+visit[1]-1:0];
  check(event);
  const pos=/真(?:分支|路径)|true path|taken path/i.test(q);
  const neg=/假(?:分支|路径)|false path|not.taken path/i.test(q);
  check(!(pos&&neg));
  const active=pos?event.yes:neg?event.no:event.active;
  check(active);
  const details=run.events.slice(0,run.events.indexOf(event)+1).filter(e=>e.yes).slice(-5)
    .map(e=>(e.pc||e.op)+' 真 '+list(e.yes)+'、假 '+list(e.no)).join('。');
  const why='按线程号从 0 开始的 '+w+' 线程束推演。'+(details?details+'。':'')+'执行 '+pc+
    (pos?' 真路径':neg?' 假路径':event.op==='if'?' 条件判断前':' 时')+'活跃线程为 '+list(active)+'。';
  if(/掩码|active\s*mask/i.test(q)){
    const seq=Array.from({length:w},(_,i)=>+active.includes(i)).join('');
    const rev=[...seq].reverse().join('');
    const context=(header+' '+q).replace(/\s/g,'');
    const left=/从左到右按(?:threadIdx\.x|lane)=?0|(?:lane|线程|threadIdx\.x)=?0(?:对应|在|为|是|位于)?(?:最?左|最高位)|leftmost(?:bit)?(?:is)?lane0/i.test(context);
    const right=/从右到左按(?:threadIdx\.x|lane)=?0|(?:lane|线程|threadIdx\.x)=?0(?:对应|在|为|是|位于)?(?:最?右|最低位)|rightmost(?:bit)?(?:is)?lane0/i.test(context);
    check(!(left&&right)&&!/位序未知|顺序不明/.test(context));
    const bits=k=>t.opts[k].trim().replace(/^0b/i,'').replace(/\s/g,'');
    check(t.keys.every(k=>/^[01]+$/.test(bits(k))&&bits(k).length===w));
    // Compute both presentations independently. No inferred direction if
    // two distinct options would be consistent.
    const potential=left?[seq]:right?[rev]:[seq,rev];
    const match=t.keys.filter(k=>potential.includes(bits(k)));
    check(match.length===1);
    const order=seq===rev?'两种位序结果相同':(left||right?'题设':'位序未指明，仅有一种给定选项匹配，按')+
        ' lane 0 在'+(bits(match[0])===seq?'左':'右');
    return answer(t,match[0],'SIMT 活跃掩码',why+order+'，掩码为 '+bits(match[0])+'。');
  }
  if(/活跃|active/i.test(q)){
    if(/多少个|几个|数量|how many/i.test(q))return select(t,[active.length],'活跃线程计数',why);
    if(/threadIdx\.x|lane|线程号/i.test(q))return select(t,active,'活跃线程编号',why);
  }
  return null;
}
function solve(t){
  try{
    if(!t||t.broken||!t.keys?.length||t.stem.length>7500||t.keys.length>12)return null;
    return execute(t);
  }catch{return null}
}
module.exports={solve};
