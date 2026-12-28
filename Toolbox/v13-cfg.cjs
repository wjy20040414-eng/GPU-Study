'use strict';
const {split} = require('./paper.cjs');
const CFG = require('./cfg.cjs');
const ID = '(?:[A-Za-z_][A-Za-z0-9_]{0,19}|[0-9]{1,6})';
const list = ID+'(?:[,、和与或及]'+ID+')*';
const edgePair = new RegExp('\\(('+ID+')[,、]('+ID+')\\)','g');
const fold = s => s.replace(/--?>|=>|⟶|⟹|➡|⇒/g,'→')
  .replace(/[\x60 \t\r]/g,'').replace(/节点|结点|基本块/g,'');
const same = (a,b) => a.length===b.length && a.every(x=>b.includes(x));
const keys = s => s.split(/[,、和与或及]/);
const braced = '(?:\\{'+list+'\\}|\\['+list+'\\])';
const row = new RegExp('^(?:succ\\(('+ID+')\\)|('+ID+')(?:的?后继(?:集|集合)?)?)(?:为|是|=|:)(?:('+braced+'|∅|空集|无|\\{\\}|\\[\\])|('+ID+'(?:[、和与或及]'+ID+')*))(?=$|[,、;])','i');
const chain = new RegExp('^('+ID+'(?:→'+ID+')+)(?=$|[,、;])');
const branch = new RegExp('^('+ID+')→('+braced+')(?=$|[,、;])');
const merge = new RegExp('^('+ID+'(?:[、和与及]'+ID+')+)(?:均|都|皆)(?:只)?→('+ID+')(?=$|[,、;])');
const prose = new RegExp('^('+ID+')→('+ID+'(?:[、和与及或]'+ID+')+)(?=$|[,、;])');
function graph(source) {
  // Consume every clause. A partial edge list can change dominance anywhere.
  let entry, exit, conflict=false;
  const pairs=[], rows=new Map();
  const table = /后继|succ\(/i.test(source);
  let s = source.replace(/【(?:公共条件|本题|单选题?|多选题?|不定项)】/g,';')
    .replace(/(?:全部|所有|完整的?)(?=有向边|边集|控制流边)/g,'')
    .replace(/(?:有)?唯一(?=入口|出口)/g,'')
    .replace(/[和与及](?=出口)/g,',')
    .replace(new RegExp('('+ID+'[:=]'+ID+'(?:,'+ID+')+)(?=;|$)','g'),m=>m.replace(/,/g,'、'))
    .replace(/(?:已知|给定|设有|假设|设|如下所示|如下|其中|该图|的?控制流图(?:中)?|\bCFG\b|CFG(?=[入口边后,;:])|有向图)/gi,'')
    .replace(new RegExp('('+ID+')(?:为|是)(?:唯一)?(入口|出口)','g'),'$2为$1')
    .replace(new RegExp('(入口|出口)(?:点|块)?(?:为|是|=|:)?('+ID+')','g'),(_,name,v)=>{
      if(name==='入口'){ if(entry&&entry!==v)conflict=true;entry=v; }
      else { if(exit&&exit!==v)conflict=true;exit=v; }
      return v; // Also allow 入口S分支到X和Y or J通向出口T.
    })
    .replace(/[。\n]/g,';')
    .replace(/(?:有向边|控制流边|有边|边(?:集合|集|列表|表)?|后继(?:关系|表|列表))(?:为|是|=|:)?/g,';')
    .replace(/(?:^|[;,])(?:的|为|是|有|中|:)+/g,';')
    .replace(/\{([^{}]*→[^{}]*)\}/g,'$1')
    .replace(/从(?=\w+(?:到|至|指向|转到))/g,'')
    .replace(/(?:可|只)?(?:分支至|分支到|分叉到|分别指向|指向|通向|通往|到达|转到|转向|流入|流向|跳转到|连向|连接到|到|至)/g,'→');
  if(conflict)return null;
  while(s) {
    s=s.replace(/^[,;、:]+/,'');
    if(!s)break;
    let m;
    if(table && (m=s.match(row))){
      const u=m[1]||m[2], text=m[3]||m[4];
      const vs=/^(?:∅|空集|无|\{\}|\[\])$/.test(text)?[]:keys(text.replace(/[{}[\]]/g,''));
      if(rows.has(u)&&!same(rows.get(u),vs))return null;
      rows.set(u,vs);
      for(const v of vs)pairs.push([u,v]);
    }else if((m=s.match(chain))){
      const nodes=m[1].split('→');
      for(let j=1;j<nodes.length;j++)pairs.push([nodes[j-1],nodes[j]]);
    }else if((m=s.match(branch))||(m=s.match(prose))){
      for(const v of keys(m[2].replace(/[{}[\]]/g,'')))pairs.push([m[1],v]);
    }else if((m=s.match(merge))){
      for(const u of keys(m[1]))pairs.push([u,m[2]]);
    }else if((m=s.match(/^(\w+)(?=$|[,;])/))&&(m[1]===entry||m[1]===exit)){
      // Entry and exit declarations were retained above.
    }else return null;
    s=s.slice(m[0].length);
  }
  const g=CFG.analyze(pairs,entry,exit);
  if(!g)return null;
  for(const [u,vs] of rows)if(!g.succ.has(u)||!same([...g.succ.get(u)],vs))return null;
  return g;
}
function match(p,items,kind,why,count=false) {
  const value=count?[String(items.length)]:items;
  const explanation=kind+'为'+(count?items.length+'，对应':'')+(items.join('、')||'空集')+'。'+why;
  if(!p.keys.length)return {kind,choice:'',explanation};
  const options=p.keys.map(k=>{
    let t=fold(p.opts[k]).replace(/[。.]$/,'').replace(edgePair,'$1→$2').replace(/^边(?=\w+→)/,'');
    if(count)t=t.replace(/(?:个|条)$/,'');
    if(/^(?:∅|空集|无|\{\})$/.test(t))return [];
    t=t.replace(/^\{(.*)\}$|^\[(.*)\]$/,'$1$2').replace(/^(?:EXIT\*|虚拟EXIT|统一出口)$/i,'虚拟出口');
    return t.split(/[,、和与及]/);
  });
  if(options.some(v=>new Set(v).size!==v.length))return null;
  const exact=p.keys.filter((k,i)=>same(options[i],value));
  if(exact.length===1)return {kind,choice:exact[0],explanation};
  if(exact.length||p.mode!=='multi'||!value.length||options.some(a=>a.length!==1))return null;
  const selected=options.flat().filter(x=>value.includes(x));
  if(!same(value,selected))return null;
  return {kind,choice:p.keys.filter((k,i)=>selected.includes(options[i][0])).join(''),explanation};
}
function naturalLoop(g,edge) {
  if(!g.back.includes(edge))return null;
  const [tail,head]=edge.split('→');
  const members=new Set([head,tail]);
  for(const v of members)if(v!==head)for(const u of g.pred.get(v))members.add(u);
  return members;
}
function ordered(p,items,kind,reason) {
  const hits=p.keys.filter(k=>{
    const text=fold(p.opts[k]).replace(/^\((.*)\)$|^\[(.*)\]$/,'$1$2')
      .replace(/个(?=$|[,、和与及])/g,'').replace(/。$/,'');
    const values=keys(text);
    return values.length===items.length&&items.every((v,i)=>String(v)===values[i]);
  });
  if(p.keys.length&&hits.length!==1)return null;
  return {kind,choice:hits[0]||'',explanation:kind+'依次为 '+items.join('、')+'。'+reason};
}
// Queries about several edges are separate from the edge declarations. Preserve
// order and duplicate results, unlike the set comparisons used for one target.
function grouped(p,s) {
  const edge='\\w+→\\w+';
  const q=s.match(new RegExp('^(.*?)[。;\\n,](?:(?:按|根据|依据)回边(?:确定|求出|构造)自然循环[,。])?'+
    '(?:请|分别|求出?|由|对于|针对|回边|边)*('+edge+'(?:[,、和与及](?:回边|边)?'+edge+'){1,5})'+
    '(?:所?对应|所?形成|所?构成|所?确定)?的?自然循环(?:中)?[,。;]?(?:([两二三四五六2-6])个(?:自然)?循环的?)?'+
    '((?:分别|依次|各自?|所|包含|有|数目|数量|数|大小|的|是|为|多少|几|个|块|:){1,24})$','s'));
  if(q){
    const [,source,targets,n,ask]=q, edges=targets.match(/\w+→\w+/g);
    if(n&&Number(n.replace('两','二').replace(/[二三四五六]/,v=>'一二三四五六'.indexOf(v)+1))!==edges.length)return null;
    if(!/依次|分别|各/.test(s.slice(source.length))||!/数|大小|多少|几个/.test(ask))return null;
    const g=graph(source);
    if(!g)return null;
    const loops=edges.map(e=>naturalLoop(g,e));
    if(loops.some(x=>!x))return null;
    return ordered(p,loops.map(x=>x.size),'自然循环节点数',
      '从每条回边的尾部沿前驱反向扩展，到各自循环头停止。'+
      loops.map((x,i)=>edges[i]+' 对应 {'+[...x].join(', ')+'}').join('，')+'。');
  }
  const d=s.match(/^(.+)[。;\n,](?:请|求出?|问)*(\w+(?:[、和与及]\w+){1,5})的(?:直接|立即)(后?)支配(?:点|者)?(?:分别|依次)(?:为|是)?(?:谁|哪些|什么)?$/s);
  if(!d)return null;
  const g=graph(d[1]),map=d[3]?g?.post:g?.dom;
  if(!map)return null;
  const nodes=keys(d[2]);
  const near=nodes.map(v=>map.has(v)&&[...map.get(v)].find(u=>map.get(u).size===map.get(v).size-1));
  if(near.some(v=>!v))return null;
  return ordered(p,near,'直接'+d[3]+'支配点',nodes.map((v,i)=>v+' 的严格'+d[3]+'支配点中最近的是 '+near[i]).join('，')+'。');
}
function query(p,g,ask){
  const q=ask.replace(/^(?:则|请问|请|求出|求|问|判断|下列|以下|图中|该图中|谁是|哪个是|哪一个是|哪个为|哪一个为|:)+/,'')
    .replace(/(?:是|为|共有|有)?(?:哪一个|哪一项|哪些|哪个|什么|谁|多少个?|几个|几条|哪条)?(?:是|为|:|=)?$/,'');
  const count=/几(?:个|条)|多少|数目|数量|个数|条数|总数/.test(ask);
  const send=(items,kind,why)=>match(p,[...items],kind,why,count);
  const yes=(truth,kind,why)=>match(p,[truth?'是':'否'],kind,why);
  let m;
  if((m=q.match(/^(?:边)?(\w+→\w+)(?:是否为|是否是|是不是|是)(?:一条)?回边吗?$/))){
    if(!m[1].split('→').every(v=>g.dom.has(v)))return null;
    return yes(g.back.includes(m[1]),'回边判断',g.edges.includes(m[1])?'回边的终点必须支配起点。':'此边不在给定边集中。');
  }
  if((m=q.match(/^(?:由|回边|边)*(\w+)→(\w+)(?:构成|形成|对应|确定)?的?自然循环(?:包含|包括|有|集合|的集合)?$/))){
    const nodes=naturalLoop(g,m[1]+'→'+m[2]);
    if(!nodes)return null;
    return send(nodes,'自然循环','从 '+m[1]+' 沿前驱反向查找，到循环头 '+m[2]+' 停止。');
  }
  if(/^(?:哪(?:一|几)?条边?是|哪些边是|共?有(?:多少|几)条)?回边(?:的?(?:条数|个数|数量|总数)|共有|有)?$/.test(q))
    return send(g.back,'回边','逐条检查终点是否支配起点。');
  if(/^(?:共有|有|共)?(?:多少条|几条)?(?:有向|控制流)?边(?:数|的数量)?$/.test(q))
    return send(g.edges,'有向边','由起点和终点确定边，重复的边只计一次。');
  if((m=q.match(/^(\w+)的?(?:直接)?(前驱|后继)(?:集|集合|有|共有|的个数)?$/))){
    const links=(m[2]==='前驱'?g.pred:g.succ).get(m[1]);
    return links?send(links,m[1]+'的'+m[2],'只统计有向边直接相连的相邻点。'):null;
  }
  const form=q.replace(/(?:立即|紧邻|最近)/g,'直接').replace(/所(?=(?:直接|严格)?后?支配)/,'')
    .replace(/(i?)(p?)dom\((\w+)\)/ig,(_,i,h,v)=>v+'的'+(i?'直接':'')+(h?'后':'')+'支配')
    .replace(/(\w+)的(i?)(p?)dom$/i,(_,v,i,h)=>v+'的'+(i?'直接':'')+(h?'后':'')+'支配')
    .replace(/支配(?:者|点|块)?(?:的?(?:集合|集))?/,'支配');
  const post=form.includes('后支配'), direct=form.includes('直接'), strict=form.includes('严格');
  const rel=(direct?'直接':strict?'严格':'')+(post?'后':'')+'支配';
  const map=post?g.post:g.dom;
  if(!map||!form.includes(rel))return null;
  const test=(a,b)=>a===b?!strict&&!direct:map.get(b).has(a)&&(!direct||map.get(a).size===map.get(b).size-1);
  const why=post?'后支配点在通往出口 '+g.exit+' 的每条路径上。':'支配点在从入口 '+g.entry+' 出发到目标的每条路径上。';
  const rule=why+(direct?'排除目标自身，取离目标最近的一点。':strict?'严格支配排除自身。':'包含自身。');
  const s=form.replace(rel,'@');
  if((m=s.match(/^(\w+)是否@(\w+)$/))||(m=s.match(/^(\w+)(?:是否是|是否为|是)(\w+)的@吗?$/))){
    if(!map.has(m[1])||!map.has(m[2]))return null;
    return yes(test(m[1],m[2]),rel+'判断',rule);
  }
  const forward=s.match(/^(?:哪些|谁)?被(\w+)@的?(?:有|共有)?$/)||(/哪些|多少|几个|数量|个数/.test(ask)&&s.match(/^(\w+)@(?:了|的)?(?:有|共有)?$/));
  const target=s.match(/^(\w+)的@(?:有|共有|的个数|的数量)?$/)||s.match(/^(?:哪些|谁|哪个)?@(\w+)的?(?:有|共有)?$/)||s.match(/^(\w+)被(?:哪些|谁|哪个)@$/);
  const v=(forward||target)?.[1];
  if(!v||!g.dom.has(v))return null;
  const values=forward?g.nodes.filter(u=>test(v,u)):[...map.get(v)].filter(u=>test(u,v));
  if(direct&&!forward&&!values.length)return null;
  return send(values,forward?v+rel+'的节点':v+'的'+rel+'者',rule);
}
const timeMs={s:1000,秒:1000,ms:1,毫秒:1,μs:1e-3,us:1e-3,微秒:1e-3,ns:1e-6,纳秒:1e-6};
const bytes={字节:1,B:1,KB:1e3,MB:1e6,GB:1e9,KiB:1024,MiB:1024**2,GiB:1024**3};
const num='(\\d+(?:\\.\\d+)?)';
const sizeUnit='(GiB|MiB|KiB|GB|MB|KB|B|字节)';
const timeUnit='(ms|μs|us|ns|s|毫秒|微秒|纳秒|秒)';
const pretty=n=>Number(n.toPrecision(10));
function scalar(p,value,units,base,kind,why,fallback='') {
  if(!Number.isFinite(value)||value<0||p.mode==='multi')return null;
  const hits=[];
  for(const k of p.keys){
    const m=p.opts[k].replace(/\s|。$/g,'').match(/^(\d+(?:\.\d+)?)([a-zA-Zμ%\u4e00-\u9fff]*)$/);
    const unit=m&&(m[2]||fallback);
    if(!m||!Object.hasOwn(units,unit))return null;
    const expected=value/units[unit];
    const precision=m[1].split('.')[1]?.length||0;
    const distance=Math.abs(Number(m[1])-expected);
    const tolerance=/(?:约为|大约|近似|保留|最接近)/.test(p.prompt)?0.5*10**(-precision):1e-9*Math.max(1,expected);
    if(distance<=tolerance)hits.push(k);
  }
  if(p.keys.length&&hits.length!==1)return null;
  return {kind,choice:hits[0]||'',explanation:why+kind+'为 '+pretty(value)+' '+base+'。'};
}
function serialTransfer(p,raw) {
  let s=raw.replace(/(?:不|没有|无|不能|不可|未)(?:能|发生|允许)?(?:相互|互相|彼此|任何|传输与计算)?重叠/g,'串行')
    .replace(/(?:忽略|不计|不考虑)(?:所有|其余|其他|一切|额外|每次|传输|固定|启动|的)*(?:开销|延迟)/g,'');
  if(/[?！!].*[^?！!。]|另求|并求|分别求|同时求|同时计算/.test(s))return null;
  if(!/串行|顺序执行|依次执行|按顺序|顺次执行/.test(s)||
      /并行|重叠|异步|流水|交叠|并发|延迟|开销|重复|多批|每批|(?:非|不|不是|不完全)串行|峰值|比例|利用率|加速比|分块|另含|另有|额外|只计|仅计|只算|仅算|[−-]\d/.test(s))return null;
  if(!/(?:端到端|总共|总计|合计|整个过程|总的?|一共|全程|串行)(?:的|需|需要|执行|运行|消耗|花费|所需|所用|多少|用|共|耗|花|总){0,6}(?:耗时|用时|时间|时长|毫秒|微秒)/.test(s))return null;
  // Discard explicit unit definitions before collecting data and rates.
  let binary=false,bad=false,decimal=false;
  s=s.replace(/1(Gi?B|Mi?B|Ki?B)(?:=|等于|为)(\d+)(Mi?B|Ki?B|B)/g,(_,u,n,v)=>{
    if(+n===1024&&bytes[u]/bytes[v]===1000)binary=true;
    else if(bytes[u]/bytes[v]!==+n)bad=true;
    else if(+n===1000)decimal=true;
    return '';
  });
  if(bad||binary&&decimal)return null;
  const units=binary?{...bytes,KB:1024,MB:1024**2,GB:1024**3}:bytes;
  const amounts=[...s.matchAll(new RegExp(num+sizeUnit+'(/s|每秒)?(?![A-Za-z/])','g'))];
  const durations=[...s.matchAll(new RegExp(num+timeUnit+'(?![A-Za-z])','g'))];
  const input=/H2D|上传|传入|传到GPU|主机.{0,8}(?:设备|GPU|显存)|拷入|传至GPU|送入GPU/i;
  const output=/D2H|回传|传回|下载|拷回|传出|取回|(?:GPU|设备|显存).{0,6}(?:到|向|至)主机/i;
  if(!input.test(s)||!output.test(s)||durations.length!==1||!/(?:核函数|kernel|内核|计算|运算|执行).{0,12}\d+(?:\.\d+)?(?:ms|μs|us|ns|s|毫秒|微秒|纳秒|秒)/i.test(s))return null;
  const size=amounts.filter(m=>!m[3]),rate=amounts.filter(m=>m[3]);
  if(size.length!==2||amounts.some(m=>!(+m[1]>0)))return null;
  if(rate.length===1&&/(?:双向|两个方向|上传和下载|往返|读写|上下行)(?:传输)?(?:的)?(?:有效|实际)?带宽(?:都|相同|均|皆)?(?:是|为|:|=)?\d/.test(s))rate.push(rate[0]);
  else if(rate.length!==2||amounts[0][3]===amounts[1][3])return null;
  // Require two distinct size/rate pairs. When computation is described
  // separately, each pair must still refer to a distinct direction.
  const exec=durations[0];
  if(rate[0]!==rate[1]){
    const splitAt=amounts[1].index+amounts[1][0].length;
    const a=s.slice(0,splitAt),b=s.slice(splitAt);
    if(!((input.test(a)&&output.test(b))||(output.test(a)&&input.test(b))))return null;
  }
  const times=size.map((m,i)=>1000*+m[1]*units[m[2]]/(+rate[i][1]*units[rate[i][2]]));
  const compute=+exec[1]*timeMs[exec[2]];
  const unit=s.match(new RegExp('(?:单位(?:为|:|是)?|多少|几|以)'+timeUnit))?.[1];
  return scalar(p,times[0]+compute+times[1],timeMs,'ms','串行总耗时',
    '两次传输各自用数据量除以带宽。按毫秒相加得到 '+pretty(times[0])+' + '+pretty(compute)+' + '+pretty(times[1])+'。',unit);
}
const single = xs => xs.length===0?undefined:xs.every(v=>v===xs[0])?xs[0]:NaN;
const values = (s,re) => [...s.matchAll(re)].map(m=>Number(m[1]));
function limits(s) {
  const cap={'线程束':[],'线程块':[],'线程':[]};
  const named=/(线程束|线程块|线程)(?:数|数量)?(?:上限|最大值|最多)(?:为|是|=|:)?(\d+)/g;
  for(const m of s.matchAll(named))cap[m[1]].push(+m[2]);
  const row=/(?:最多|至多|最大|可同时驻留|可驻留|可容纳)(?:可|能|同时|支持|驻留|容纳|活跃){0,4}(\d+个?(?:线程束|线程块|线程|块)(?:[、,和及与]\d+个?(?:线程束|线程块|线程|块)){0,2})/g;
  for(const list of s.matchAll(row))for(const m of list[1].matchAll(/(\d+)个?(线程束|线程块|线程|块)/g))
    cap[m[2]==='块'?'线程块':m[2]].push(+m[1]);
  const width=single(values(s,/(?:线程束(?:的)?(?:大小|宽度|长度|宽)|每束)(?:为|是|=|:|含有|包含|有|含)?(\d+)/g));
  const threads=single([
    ...values(s,/(?:每块|块内|一个线程块|各块)(?:含有|包含|有|含|使用|启动|设有|为|=)?(\d+)个?线程(?!束|块)/g),
    ...values(s,/(?:线程块(?:的)?(?:大小|尺寸)|每块线程数)(?:为|是|=|:)(\d+)/g)
  ]);
  const maxThreads=single(cap['线程']),maxBlocks=single(cap['线程块']);
  const maxWarps=single(cap['线程束'])??(maxThreads/width);
  if(!width||!threads||!maxWarps||(!maxBlocks&&!/其他|其余|仅考虑|只考虑/.test(s)))return null;
  if([width,threads,maxWarps,maxBlocks,maxThreads].some(v=>v!==undefined&&!(Number.isSafeInteger(v)&&v>0)))return null;
  if(maxThreads&&Math.ceil(maxThreads/width)!==maxWarps)return null;
  const warps=Math.ceil(threads/width);
  const blocks=Math.min(Math.floor(maxWarps/warps),maxBlocks??Infinity,Math.floor((maxThreads??Infinity)/threads));
  return {width,threads,warps,maxWarps,blocks};
}
function resources(raw) {
  let s=raw.replace(/(?:不计|忽略|不考虑)(?:寄存器|共享内存|资源)?(?:分配|分配时的)?(?:取整|粒度|对齐)(?:开销|限制)?/g,'');
  if(/向下|四舍五入|就近|分区|预留|保留部分|额外开销|未知|分配开销|并非|不足|不可用/.test(s))return null;
  const regGrains=[],memGrains=[],modes=[];
  const unit=ua=>/束/.test(ua)?'warp':'block';
  for(const m of s.matchAll(/(?:按|以)(线程束|线程块|块|束)(?:为单位)?(?:进行)?(?:分配|申请|取整|对齐|为单位)/g))modes.push(unit(m[1]));
  const grain=/(?:向上(?:取整|舍入)(?:至|到|为)?|(?:分配|对齐)?粒度(?:为|是|=|:)?|向上对齐(?:到|至)?|按|以)(\d+)(KiB|MiB|KB|MB|B|字节|个?寄存器)?(?:的?(?:整数)?倍|为单位|的粒度)?(?:向上(?:取整|舍入|对齐))?|(\d+)(KiB|MiB|KB|MB|B|字节|个?寄存器)?(?:的?整数倍|为单位|的粒度)/g;
  s=s.replace(grain,(token,n,u,other,v,index)=>{
    const amount=Number(n||other),label=u||v;
    if(label&&bytes[label])memGrains.push(amount*bytes[label]);
    else{
      regGrains.push(amount);
      const clause=s.slice(0,index).split(/[,;。]/).at(-1);
      const where=clause.match(/每(束|块)|(?:按|以)(线程束|线程块)/);
      if(where)modes.push(unit(where[1]||where[2]));
    }
    return '';
  });
  const gran=single(regGrains)??1,memGran=single(memGrains)??1,mode=single(modes);
  if(!gran||!memGran||regGrains.length&&!mode||/取整|粒度|整数倍|对齐/.test(s))return null;
  if(Number.isNaN(mode))return null;
  const held=[],pool=[],shared=[],staticUse=[],blockUse=[];
  s=s.replace(/每线程(?:实际)?(?:需要|需|使用|占用|分配|消耗|用|有|的寄存器数为)?(\d+)个?寄存器/g,(_,n)=>{held.push(+n);return '';});
  pool.push(...values(s,/(\d+)个?寄存器/g),...values(s,/寄存器(?:数量|数|总数|容量)(?:为|是|=|:)(\d+)/g));
  for(const clause of s.split(/[,;。]/)){
    for(const m of clause.matchAll(new RegExp(num+sizeUnit,'g'))){
      const amount=+m[1]*bytes[m[2]];
      if(/静态/.test(clause))staticUse.push(amount);
      else if(/每块|各块|块内|每个块/.test(clause))blockUse.push(amount);
      else shared.push(amount);
    }
  }
  const reg=single(pool),use=single(held),mem=single(shared),fixed=single(staticUse),perBlock=single(blockUse);
  if([reg,use,mem,fixed,perBlock,gran,memGran].some(n=>n!==undefined&&!(Number.isSafeInteger(n)&&n>=0)))return null;
  if(/静态/.test(s)&&fixed===undefined&&!/(?:无|没有|不用|不使用)静态/.test(s))return null;
  return {reg,use,mem,fixed,perBlock,gran,memGran,mode};
}
function occupancy(p,raw) {
  const s=raw.replace(/流多处理器|多流处理器|sm/gi,'SM').replace(/warps?/gi,'线程束').replace(/blocks?/gi,'线程块')
    .replace(/每个/g,'每').replace(/(?:每|各)线程(束|块)/g,(m,v)=>m[0]+v)
    .replace(/(\d个?)束/g,'$1线程束')
    .replace(/32位寄存器/g,'寄存器').replace(/(?:寄存器|共享内存)等(?:其他|其余)资源(?:均|都)?充足/g,'其余资源充足');
  if(!/SM/.test(s)||/恰好|正好|严格大于|超过|(?<!不)低于|同时求|分别|实际占用率|平均占用率|变化|改为|不是|并非|[−-]\d/.test(s))return null;
  const geometry=limits(s),spec=resources(s);
  if(!geometry||!spec)return null;
  const {threads,width,warps,maxWarps}=geometry;
  let {blocks}=geometry;
  const {reg,use,mem,fixed,perBlock,gran,memGran,mode}=spec;
  const percents=values(s,/(\d+(?:\.\d+)?)%/g);
  if(percents.length>1||!blocks)return null;
  const target=percents[0],ask=s.split(/[,。;?]/).filter(Boolean).at(-1)||'';
  const needMem=target!==undefined&&/共享内存/.test(ask);
  const needReg=target!==undefined&&/寄存器/.test(ask);
  if(target!==undefined){
    if(!(target>0&&target<=100)||needMem===needReg||!/最多|上限|最大|至多/.test(ask)||
        needReg&&!/每线程|单线程|一个线程/.test(ask)||needMem&&!/每块|各块|单块|一个线程块/.test(ask)||
        !/(?:至少|不小于|不低于|达到|>=|≥|目标)[^,。;?]{0,12}\d+(?:\.\d+)?%/.test(s))return null;
  }else if(!/占用率(?:为|是|约|等于|多少|几|多高|:|=)*$/.test(ask))return null;
  if((!reg&&!mem)||(!needReg&&reg&&!use)||needReg&&(!reg||use!==undefined)||
      needMem&&(!mem||perBlock!==undefined)||!needMem&&mem&&!perBlock&&!fixed)return null;
  if(/共享内存/.test(s)&&!mem||/寄存器/.test(s)&&!reg)return null;
  if(threads%width&&reg&&!/不满.*按(?:完整|整)束/.test(s))return null;
  if(needMem&&/动态/.test(ask)&&fixed===undefined&&!/(?:无|没有|不用|不使用)静态/.test(s))return null;
  // Allocation and its inverse operate in complete hardware units. A block
  // cannot use the unused tail of another block's final allocation unit.
  const byWarp=mode==='warp',groups=byWarp?warps:1,lanes=byWarp?width:threads;
  const roundup=(n,g)=>Math.ceil(n/g)*g;
  let why='每块 '+warps+' 束，SM 最多驻留 '+maxWarps+' 束。';
  if(reg&&!needReg){
    const allocated=roundup(lanes*use,gran)*groups;
    blocks=Math.min(blocks,Math.floor(reg/allocated));
    why+=(byWarp?'每束':'每块')+'分配 '+allocated/groups+' 个寄存器，每块合计 '+allocated+' 个。';
  }
  if(mem&&!needMem){
    if(perBlock&&fixed||/动态/.test(s))return null;
    const allocated=roundup(perBlock||fixed,memGran);
    blocks=Math.min(blocks,Math.floor(mem/allocated));
    why+='每块实际分配 '+allocated+' B 共享内存。';
  }
  if(!blocks)return null;
  if(target===undefined)return scalar(p,blocks*warps*100/maxWarps,{'%':1},'%','理论占用率',
    why+'可驻留 '+blocks+' 块，共 '+blocks*warps+' 束。');
  const needed=Math.ceil(target*maxWarps/(100*warps)-1e-12);
  if(needed>blocks||needed<1)return null;
  why+='达到 '+target+'% 至少要驻留 '+needed+' 个完整线程块。';
  if(needMem){
    const allowance=Math.floor(mem/needed/memGran)*memGran;
    const reserve=/动态|额外|还能|还可/.test(ask)?(fixed??0):0;
    const explicit=ask.match(new RegExp('(?:单位(?:为|:|是)?|多少|几|以)'+sizeUnit))?.[1];
    return scalar(p,allowance-reserve,bytes,'B','每块可申请的共享内存上限',
      why+'每块可分配 '+allowance+' B'+(reserve?'，扣除静态用量 '+reserve+' B':'')+'。',explicit);
  }
  const allowed=Math.floor(reg/needed/groups/gran)*gran;
  return scalar(p,Math.floor(allowed/lanes),{'':1,'个':1,'个寄存器':1,'寄存器':1},'个','每线程寄存器上限',
    why+(byWarp?'每束':'每块')+'按粒度分配至多 '+allowed+' 个寄存器，分给 '+lanes+' 个线程。');
}
function solve(q){
  if(typeof q!=='string'||q.length>7500||!/(控制流图|CFG|支配|回边|自然循环|前驱|后继|dom\(|占用率|带宽|[kmg]i?b\s*\/\s*s)/i.test(q))return null;
  const p=split(q);
  if(p.broken||p.negative)return null;
  const raw=p.stem.replace(/\s/g,'');
  if(/带宽|[KMG]i?B\/s/.test(raw))return serialTransfer(p,raw);
  if(/占用率/.test(raw))return occupancy(p,raw);
  if(CFG.solve(p))return null;
  const s=fold(p.stem).replace(edgePair,'$1→$2').replace(/【本题】/g,'。').replace(/[。?!;\n]+$/,'');
  if(/[?！!]|不|未|除|省略|增加|修改|添加|删|补充|替换|变化|变为|改为|以下皆|\.\.\.|…/.test(s))return null;
  if(/依次|分别求|各自|自然循环.*各|支配.*分别|自然循环.*分别/.test(s))return grouped(p,s);
  const cut=Math.max(s.lastIndexOf('。'),s.lastIndexOf(';'),s.lastIndexOf('\n'),s.lastIndexOf(','));
  if(cut<0)return null;
  const g=graph(s.slice(0,cut));
  return g?query(p,g,s.slice(cut+1)):null;
}
module.exports={solve};
