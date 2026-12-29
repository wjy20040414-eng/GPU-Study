'use strict';
// All graph calculations use the literal edge list in the stem, never an option.
const EXIT='虚拟出口';
const reach=(adj,source)=>{
  const found=new Set([source]);
  for(const u of found)for(const v of adj.get(u))found.add(v);
  return found;
};
function dominators(nodes,pred,start){
  const sets=new Map(nodes.map(v=>[v,new Set(v===start?[v]:nodes)]));
  for(let stable=false;!stable;){
    stable=true;
    for(const v of nodes){
      if(v===start)continue;
      const prev=sets.get(v);
      for(const u of prev)if(v!==u&&[...pred.get(v)].some(parent=>!sets.get(parent).has(u))){
        prev.delete(u);stable=false;
      }
    }
  }
  return sets;
}
function immediate(sets,v){
  const strict=[...sets.get(v)].filter(u=>u!==v);
  // Strict dominators form a chain. The nearest has the greatest depth.
  return strict.find(u=>strict.every(w=>sets.get(u).has(w)));
}
function analyze(pairs,entry,exit){
  if(!pairs.length||pairs.length>320)return null;
  const nodes=[...new Set(pairs.flat())];
  if(nodes.length>80||nodes.includes(EXIT))return null;
  const pred=new Map(nodes.map(v=>[v,new Set()])),succ=new Map(nodes.map(v=>[v,new Set()]));
  const connect=(u,v)=>{pred.get(v).add(u);succ.get(u).add(v);};
  for(const [u,v] of pairs)connect(u,v);
  const roots=nodes.filter(v=>!pred.get(v).size),sinks=nodes.filter(v=>!succ.get(v).size);
  const edges=nodes.flatMap(u=>[...succ.get(u)].map(v=>u+'→'+v));
  entry=entry??(roots.length===1?roots[0]:undefined);
  if(!succ.has(entry)||reach(succ,entry).size!==nodes.length)return null;
  if(exit&&(!sinks.includes(exit)||sinks.length!==1))return null;
  const dom=dominators(nodes,pred,entry);
  const back=nodes.flatMap(u=>[...succ.get(u)].filter(v=>dom.get(u).has(v)).map(v=>u+'→'+v));
  const targets=new Map([...succ].map(([v,links])=>[v,new Set(links)]));
  const reverse=new Map([...pred].map(([v,links])=>[v,new Set(links)]));
  const all=nodes.slice();
  if(sinks.length>1){
    exit=EXIT;all.push(exit);targets.set(exit,new Set());reverse.set(exit,new Set(sinks));
    sinks.forEach(v=>targets.get(v).add(exit));
  }else exit=sinks[0];
  const post=exit&&reach(reverse,exit).size===all.length?dominators(all,targets,exit):null;
  return {dom,post,entry,exit,nodes,edges,pred,succ,back};
}
const label='(?:[A-Za-z_][A-Za-z0-9_]{0,19}|[0-9]{1,6})';
const fold=s=>s.replace(/--?>|=>|⟶|⟹|➡|⇒/g,'→').replace(/[\x60\s]/g,'');
function parse(stem){
  if(/增加边|添加边|删去|去掉边|删除|改为|假如|替换|重新连|变为|反转|逆向|未列出|省略|补充一条|如图所示.*[.]{3}/.test(stem))return null;
  const raw=fold(stem.replace(/\bcfg\b/gi,'').replace(/【本题】/g,'。')).replace(/(?:节点|基本块|结点)(?=[A-Za-z\d])/g,'');
  const get=prefix=>{
    const ms=[...raw.matchAll(new RegExp(prefix+'(?:为|是|:|=)?('+label+')','g'))];
    const names=new Set(ms.map(m=>m[1]));
    return names.size>1?false:[...names][0];
  };
  const entry=get('入口'),exit=get('出口');
  if(entry===false||exit===false)return null;
  const pairs=[];
  // A→B→C, A→{B,C}, A、B 均指向 C, A 分支至 B、C.
  let s=raw.replace(/回边(?:为|是)?[a-z0-9_]+→[a-z0-9_]+的自然循环/ig,'自然循环');
  s=s.replace(new RegExp('('+label+')(?:和|与|、)('+label+')(?:分别|均|都)(?:只)?(?:指向|跳转到|流向)(?:出口)?('+label+')','g'),'$1→$3,$2→$3');
  s=s.replace(new RegExp('('+label+')(?:分支至|分叉到|分别指向|分支到)('+label+')[、,和与]('+label+')','g'),'$1→$2,$1→$3');
  s=s.replace(/(?:只)?(?:指向|流向|跳转到)(?:出口)?/g,'→');
  s=s.replace(new RegExp('('+label+')→[\\{\\[]('+label+'(?:[,、]'+label+')+)[\\}\\]]','g'),(_,u,d)=>d.split(/[,、]/).map(v=>u+'→'+v).join(','));
  for(const m of s.matchAll(new RegExp('(?<![a-zA-Z_0-9])('+label+'(?:→'+label+')+)(?![a-zA-Z_0-9])','g'))){
    const chain=m[1].split('→');
    for(let j=1;j<chain.length;j++)pairs.push([chain[j-1],chain[j]]);
  }
  if(!pairs.length||pairs.length!==(s.match(/→/g)||[]).length)return null;
  return analyze(pairs,entry,exit);
}
function relation(g,str){
  const edge=fold(str).match(/^(\w+)→(\w+)(不?)(?:是|为|属于)(?:一条)?(?:控制流)?(回边|边)[。.]?$/);
  if(edge){
    const [,a,b,no,type]=edge;
    if(!g.dom.has(a)||!g.dom.has(b))return null;
    const yes=(type==='回边'?g.back:g.edges).includes(a+'→'+b);
    return no?!yes:yes;
  }
  const text=fold(str).replace(/节点|结点|基本块|[。.]$/g,'').replace(/([a-zA-Z_0-9]+)支配自身/g,'$1支配$1');
  const m=text.match(/^(\w+)(不?)(?:是|为)(\w+)的(直接|立即|严格)?(后)?支配(?:者|点)?$/)||
    text.match(/^(\w+)(不?)(?:(直接|立即|严格)?(后)?支配)(\w+)$/);
  if(!m)return null;
  const [,a,no]=m;
  const [b,mode,post]=/的/.test(text)?[m[3],m[4],m[5]]:[m[5],m[3],m[4]];
  const map=post?g.post:g.dom;
  if(!map?.has(b)||!map.has(a))return null;
  const yes=mode&&mode!=='严格'?immediate(map,b)===a:map.get(b).has(a)&&!(mode==='严格'&&a===b);
  return no?!yes:yes;
}
function pack(p,g,items,why,kind){
  const value=items.join('、')||'空集';
  const list=s=>fold(s).replace(/^仅(?:有)?(?=\w+→)|^只有(?=\w+→)|节点|结点|基本块|^PC=|[{}()[\]。]/g,'').replace(/^(?:EXIT\*|虚拟EXIT|统一出口)$/i,EXIT).split(/[、,和与]/).sort().join(',');
  let choice='';
  if(p.keys.length){
    const hits=p.keys.filter(k=>list(p.opts[k])===list(value));
    if(hits.length===1)choice=hits[0];
    else if(!hits.length&&p.mode==='multi'&&items.length){
      const keys=p.keys.filter(k=>items.includes(list(p.opts[k])));
      if(keys.length!==items.length||new Set(keys.map(k=>list(p.opts[k]))).size!==items.length)return null;
      choice=keys.join('');
    }else return null;
  }
  const trace={entry:g.entry,exit:g.exit,edges:g.edges,back:g.back};
  return {kind,choice,value,why,trace,unit:'',reply:(choice?choice+'\n':'')+value+'。'+why};
}
function solve(p){
  if(p.broken||!/(?:控制流图|控制流边|支配|后继|前驱|回边|自然循环|汇合点|收敛点|CFG|ipdom|idom)/i.test(p.stem+' '+Object.values(p.opts||{}).join(' ')))return;
  if(!/(?:→|--?>|=>|⟶|⟹|➡|⇒|指向|分支至|分支到)/.test(p.stem))return;
  const q=fold(p.prompt).split(/[。;?!]/).filter(Boolean).at(-1)||'';
  // A candidate edge in a question is not an additional edge in the graph.
  const candidate=q.match(/(\w+→\w+)(?:是否(?:为|是)?|是不是)(?:一条)?回边/);
  const g=parse(candidate?fold(p.stem).replace(candidate[0],'候选回边'):p.stem);
  if(!g)return null;
  if(candidate){
    if(!candidate[1].split('→').every(v=>g.dom.has(v))||p.negative)return null;
    const ok=g.back.includes(candidate[1]);
    return pack(p,g,[ok?'是':'否'],g.edges.includes(candidate[1])?'回边要求终点支配起点。':'该候选边不在题设边集中。','CFG 回边判断');
  }
  const send=(set,why,kind)=>{
    const items=[...set];
    const count=/几(?:个|条)|多少|总数|数量|个数/.test(q);
    return pack(p,g,count?[String(items.length)]:items,why+(count?' '+items.join('、')+'。':''),kind);
  };
  if(/分别|哪一项不能|不属于|不支配/.test(q))return null;
  if(p.keys.length&&p.keys.some(k=>/支配|(?:是|为|属于)(?:一条)?回边/.test(p.opts[k]))){
    const claims=p.keys.map(k=>relation(g,p.opts[k]));
    if(claims.includes(null))return null;
    const invert=p.negative||/错误|不正确|不成立/.test(q);
    const choice=p.keys.filter((k,i)=>claims[i]!==invert).join('');
    if(!choice||p.mode==='single'&&choice.length!==1)return null;
    const why='以 '+g.entry+' 为入口。支配看所有入口路径，后支配看所有通向出口的路径。'+(p.keys.some(k=>/回边/.test(p.opts[k]))?'回边要求终点支配起点。':'')+
      p.keys.map((k,i)=>k+(claims[i]?' 成立':' 不成立')).join('，')+'。';
    return {choice,kind:'控制流逐项核对',value:choice,reply:choice+'\n'+why,why,unit:''};
  }
  if(p.negative||/排除|之外还有|除了.*还有/.test(q))return null;
  if(/自然循环/.test(q)){
    const edge=q.match(/(\w+)→(\w+)/);
    if(!edge||!g.back.includes(edge[0]))return null;
    const inside=new Set([edge[2],edge[1]]);
    for(const v of inside)if(v!==edge[2])for(const u of g.pred.get(v))inside.add(u);
    return send(inside,'从回边尾沿前驱反向展开，抵达循环头 '+edge[2]+' 时停止。','自然循环');
  }
  if(/回边/.test(q))return send(g.back,'对每条边 u→v 检查 v 是否支配 u，成立才计为回边。','CFG 回边');
  if(/前驱|后继/.test(q)&&!/间接|所有路径/.test(q)){
    const m=q.match(/(\w+)(?:的|有(?:多少|几)个?)?(?:直接)?(前驱|后继)/);
    if(!m||!g.dom.has(m[1]))return null;
    return send((m[2]==='前驱'?g.pred:g.succ).get(m[1]),'按有向边的入边或出边统计相邻基本块，重复边只算一次。','CFG 相邻节点');
  }
  if(/(?:多少条|几条|控制流|有向)边|边数/.test(q))return send(g.edges,'按起点和终点去重。','CFG 边集');
  const post=/后支配|ipdom|汇合点|收敛点/i.test(q);
  const direct=/直接|立即|[iI][pP]?[dD][oO][mM]|汇合点|收敛点/.test(q);
  const map=post?g.post:g.dom;
  if(!map||!/(?:支配|i[p]?dom|汇合点|收敛点)/i.test(q))return null;
  const s=q.replace(/节点|结点|基本块|PC=/g,'')
    .replace(/(?:哪些|哪几个|谁)被(\w+)((?:严格|直接|立即)?后?支配)$/,'$1$2哪些')
    .replace(/被(\w+)((?:严格|直接|立即)?后?支配)的(?:有哪些|是谁|是哪些)$/,'$1$2哪些')
    .replace(/(\w+)被(?:哪些|哪个|谁)((?:严格|直接|立即)?后?支配)$/,'$1的$2');
  if(s.includes('被'))return null;
  const check=s.match(/(\w+)是否((?:严格|直接|立即)?后?支配)(\w+)$/);
  if(check){
    const truth=relation(g,check[1]+check[2]+check[3]);
    if(truth===null)return null;
    return pack(p,g,[truth?'是':'否'],(post?'后支配':'支配')+'集合为 {' + [...map.get(check[3])].join(', ')+'}。','支配关系判断');
  }
  if(/是否|是不是/.test(s))return null;
  const forward=s.match(/(\w+)(?:严格|直接|立即)?后?支配(?:了|的)?(?:哪些|几个|多少|有几|有多少|数目|个数|数量)/);
  if(forward){
    const v=forward[1],strict=/严格|不含自身|除.*自身/.test(q);
    if(!g.dom.has(v))return null;
    const items=g.nodes.filter(u=>direct?immediate(map,u)===v:map.get(u).has(v)&&(!strict||u!==v));
    const kind=(direct?'直接':strict?'严格':'')+(post?'后':'')+'支配';
    return send(items,'逐一检查 '+v+' 是否'+kind+'各节点。',kind+'范围');
  }
  if(/\w(?:严格|直接|立即)?后?支配\w/.test(s))return null;
  const m=s.match(/(\w+)的?(?:直接|立即|严格)?(?:后?支配|ipdom|idom|重?汇合点|收敛点)/i)||
    s.match(/(?:支配|IPDOM\(|IDOM\()(\w+)/i);
  const node=m?.[1];
  if(!node||!g.dom.has(node))return null;
  const strict=/严格|除.*自身|不含自身/.test(q);
  const kind=(direct?'直接':'')+(post?'后':'')+'支配';
  const all=[...map.get(node)],near=immediate(map,node);
  if(direct&&!near)return null;
  const why=(post?'从 '+node+' 通往 '+g.exit+' 的所有路径':'从 '+g.entry+' 通往 '+node+' 的所有路径')+
    '都经过 {'+all.join(', ')+'}。'+(direct?'去掉自身，取最靠近 '+node+' 的节点。':'');
  return send(direct?[near]:all.filter(v=>!strict||v!==node),why,kind);
}
module.exports={solve,analyze};
