'use strict';
const Core=require('./calculator.cjs');
const {simulate}=require('./simt-stack.cjs');
const {finish}=require('./structured.cjs');
const clean=t=>t.replace(/\s+/g,'');
function widths(s){
  const matches=[...s.matchAll(/(?:warp(?:大小|宽度|size)|线程束(?:大小|宽度)|束宽|位宽|每(?:一|个)?束)(?:为|是|=|:|含|有)?(\d+)|(\d+)个?lane(?:从0|起初|初始|均|全部|全活跃)/gi)];
  const widths=new Set(matches.map(m=>+(m[1]||m[2])));
  if(widths.size!==1)return null;
  const [w]=widths;return w>=1&&w<=128?w:null;
}
function arithmetic(s,q,x,w){
  const run=s.match(/(\d+)个?lane从0编号[,。]?(?:分别|各自)?执行lane次循环/i);
  const ith=q.match(/循环体第(\d+)次执行/);
  if(run&&ith&&/活跃/.test(q)&&/几个|多少/.test(q)&&!/提前|跳过|break|continue|不同入口/i.test(s)){
    const n=+run[1],k=+ith[1];
    if(n!==w||!k||k>=n)return null;
    return finish(x,'循环活跃数',n-k,'','第 '+k+' 次执行只保留 lane ≥ '+k+'，直到 '+(n-1)+'。',{n,k});
  }
  if(/(?:动态(?:warp|线程束)形成|DWF|重组)/i.test(s)&&/最少|至少/.test(q)&&/束|warp/i.test(q)&&/活跃线程/.test(s)){
    if(!w||!/同一路径|按路径|相同路径/.test(s)||/禁止|不可|不允许|不能跨|不同块|跨块|限[制两一0-9]|不重组|线程序|拆分|栏位/.test(s))return null;
    const counts=s.match(/(?:分别(?:有|为)|各有)(\d+(?:[、,和与]\d+)+)个?活跃线程/);
    if(!counts)return null;
    const totals=counts[1].split(/[、,和与]/).map(Number);
    if(totals.length>64||totals.some(n=>n>1e7))return null;
    const chunks=totals.map(n=>Math.ceil(n/w));
    return finish(x,'动态 warp 形成',chunks.reduce((v,n)=>v+n,0),'','按同路径内可任意重组、束宽 '+w+
      ' 计算。各路径独立向上取整，所需束数 '+chunks.join(' + ')+'。',{totals,w});
  }
  if(/SIMD利用率/i.test(q)&&/依次发射|各条指令|每条指令/.test(s)&&/活跃(?:通道|线程)数/.test(s)){
    const counts=s.match(/活跃(?:通道|线程)数(?:分别)?(?:为|是|=|:)(\d+(?:[,、]\d+)+)(?=[。;?]|$)/);
    if(!w||!counts||/循环|重复|权重/.test(s))return null;
    const entries=counts[1].split(/[,、]/).map(Number);
    const n=s.match(/(?:发射|共)(\d+)条指令/);
    if(entries.some(c=>c>w)||n&&+n[1]!==entries.length)return null;
    const live=entries.reduce((a,b)=>a+b,0),slots=entries.length*w;
    return finish(x,'SIMD 指令槽',100*live/slots,'%','有效槽 '+entries.join(' + ')+' = '+live+'，总槽 '+
      entries.length+' × '+w+' = '+slots+'。',{entries,w});
  }
}
function show(p,x,ids,w,left,why,trace){
  const lanes=[...ids].sort((a,b)=>a-b),q=clean(p.prompt).split(/[。;?]/).filter(Boolean).at(-1)||'';
  const info='活跃 lane 为 '+(lanes.join('、')||'空集')+'。'+why;
  const bit=q.match(/(?:几|多少)(?:个|位)?(?:为|是)?([01])(?=[个位]|$)/);
  if(bit&&/掩码|掩模|mask/i.test(q)){
    const count=bit[1]==='1'?ids.length:w-ids.length;
    return finish(x,'SIMT 掩码计数',count,'','统计掩码中的 '+bit[1]+'。'+info,trace);
  }
  if(/非活跃|未活跃/.test(q)){
    if(!/多少|几个|数量|线程数/.test(q)||/掩码|掩模|mask/i.test(q))return null;
    return finish(x,'SIMT 非活跃数',w-ids.length,'','束宽 '+w+' 减去 '+ids.length+' 个活跃线程。'+info,trace);
  }
  if(/掩码|掩模|mask/i.test(q)&&!/多少(?:个)?[1位]|几个1/.test(q)){
    if(left===null||x.multi||/十六进制|0x|取反|反转/.test(q))return null;
    const bits=Array.from({length:w},(_,i)=>ids.includes(left?i:w-1-i)?1:0).join('');
    const val=k=>p.opts[k].trim().replace(/^0b/i,'');
    if(p.keys.some(k=>!/^[01]+$/.test(val(k))||val(k).length!==w))return null;
    const hits=p.keys.filter(k=>val(k)===bits);
    const choice=hits.length===1?hits[0]:'';
    const notes='lane 0 在'+(left?'左':'右')+'，'+info+(p.keys.length&&!choice?'选项未能唯一匹配。':'');
    return {choice,value:bits,kind:'SIMT 掩码',trace,unit:'',why:notes,reply:(choice?choice+'\n':'')+bits+'\n'+notes};
  }
  if(/哪些|线程编号|lane编号/i.test(q)&&/活跃/.test(q)){
    if(!p.keys.length){
      const value=lanes.join('、')||'空集';
      return {choice:'',value,kind:'SIMT 通道',trace,unit:'',why:info,reply:value+'\n'+info};
    }
    if(!p.keys.every(k=>/^\d+$/.test(p.opts[k])&&+p.opts[k]<w)||new Set(Object.values(p.opts).map(Number)).size!==p.keys.length)return null;
    return Core.pick(x,'SIMT 通道',p.keys.filter(k=>lanes.includes(+p.opts[k])),info);
  }
  if(/活跃|工作|置位/.test(q)&&/多少|几个|数量|总数|线程数/.test(q)&&!/不活跃|无效/.test(q))
    return finish(x,'SIMT 活跃数',ids.length,'',info,trace);
  return null;
}
function solve(p,x){
  if(p.negative||p.broken)return;
  const s=clean(p.stem),q=clean(p.prompt).split(/[。;?]/).filter(Boolean).at(-1)||'';
  if(!/SIMD|SIMT|lane|warp|线程束|掩码|分支|栈上|栈深/i.test(s))return;
  const w=widths(s);
  const arith=arithmetic(s,q,x,w);
  if(arith!==undefined)return arith;
  const source=p.stem.replace(/^\s*【单选】|^\s*【多选】/g,'').split('【本题】')[0].replace(/\x60{3}(?:cpp|cu|cuda|c\+\+|text)?/gi,'');
  const start=source.match(/(?:[A-Za-z0-9_]+\s*:\s*)?(?:if|for)\s*\(/i);
  const isCode=!!start&&/[{}]/.test(source)&&/PC|活跃掩码|发散|栈深|SIMD利用率/i.test(q);
  const branch=/假分支|假路径|else分支|falsepath/i.test(q),yes=/真分支|真路径|条件为真|then分支|truepath/i.test(q);
  if(!isCode&&(!/掩码|掩模|活跃.*(?:线程|lane)/i.test(q)||branch===yes||!/lane(?:%|[<>=!&|])/i.test(s)))return;
  if(!w||/改为|改成|未知|变为|翻倍|不活跃|十六进制|父掩码.*父掩码|执行之前|跳过该条件/.test(s))return null;
  const left=/lane0(?:在|位于)(?:最)?左|(?:最)?左(?:端|侧|边|位)(?:是|为|表示|对应)?lane0/i.test(s);
  const right=/lane0(?:在|位于)(?:最)?右|(?:最)?右(?:端|侧|边|位)(?:是|为|表示|对应)?lane0/i.test(s);
  const direction=left===right?null:left;
  const input=s.match(/(?:父(?:路径)?|初始)掩码(?:为|是|:|=)?(?:0b)?([01]+)(?!\d)/i);
  if(input&&(input[1].length!==w||direction===null))return null;
  if(!input&&!/初始(?:均|全部|全)?活跃|全体活跃|起初(?:都|均|全部|全)?活跃|最初全活跃|initiallyallactive/i.test(s))return null;
  const ids=Array.from({length:w},(_,i)=>i).filter(i=>!input||input[1][left?i:w-1-i]==='1');
  if(!ids.length)return null;
  let code,constants={},pc,offset=0;
  if(isCode){
    let header=source.slice(0,start.index);
    const alias=header.match(/\b(?:const\s+)?int\s+(index|idx|tid)\s*=\s*(?:threadIdx\.x|lane)\s*;\s*$/);
    if(alias)header=header.slice(0,alias.index);
    if(/[{};]|\b(?:while|goto|break|continue|return|switch)\b/.test(header))return null;
    if(/warp编号|第\d+个(?:warp|线程束)|blockIdx/.test(clean(header)))return null;
    const origins=[...clean(header).matchAll(/线程(?:编)?号从(\d+)(?:开始|起)/g)];
    if(origins.length>1||!origins.length&&/线程(?:编)?号从|偏移|起始线程/.test(clean(header)))return null;
    offset=origins.length?+origins[0][1]:0;
    if(offset+w>1024)return null;
    for(const m of header.matchAll(/(?:^|[,\s。])([A-Z])\s*=\s*(\d+)(?=$|[,\s。])/g)){
      if(Object.hasOwn(constants,m[1]))return null;
      constants[m[1]]=+m[2];
    }
    if(s.includes('【本题】')){
      const prompt=clean(p.prompt);
      for(const name of Object.keys(constants)){
        const assigned=[...prompt.matchAll(new RegExp('(?<![a-zA-Z0-9_])'+name+'(?:=|为|是|取)([^,。;?]+)','g'))];
        if(!assigned.length)continue;
        if(assigned.length!==1||!/^\d{1,9}$/.test(assigned[0][1]))return null;
        constants[name]=+assigned[0][1];
      }
    }
    code=source.slice(start.index).trim();
    if(alias)code=code.replace(new RegExp('\\b'+alias[1]+'\\b','g'),alias[0].includes('threadIdx')?'tid':'lane');
    if(!s.includes('【本题】')){
      const stop=code.lastIndexOf('。');
      if(stop<0)return null;
      code=code.slice(0,stop).trim();
    }
    if(/分别/.test(q)||(q.match(/PC(?:为|是|=|:)?[A-Za-z0-9_]+/ig)||[]).length>1)return null;
    pc=q.match(/PC(?:为|是|=|:)?([A-Za-z0-9_]+)(?=时|的|处|在|上|$)/i)?.[1];
  }else{
    const parts=s.split(/[。;,?]/).filter(t=>/lane(?:%|[<>=!&|])/i.test(t));
    if(parts.length!==1||/嵌套|判断前|之外|执行前|PC[=:]|反转|取反/i.test(s))return null;
    const expr=parts[0].replace(/^(?:若|当|条件(?:是|为|:)|如果|判断|满足条件)/,'').replace(/时$/,'');
    code='test: if('+expr+'){ op; }';pc='test';
  }
  const run=simulate(code,ids,constants,offset);
  const {events,splitPCs,divergences,maxStack}=run;
  const trace={w,splitPCs,divergences,maxStack,executions:events.length};
  if(/栈深|栈项|栈高度/.test(q)){
    if(!/先真.*后假/.test(s)||!/初始栈为空/.test(s)||!/待执行路径和汇合标记/.test(s)||!/最大/.test(q)||/\bfor\b|break|continue|return/.test(code))return null;
    return finish(x,'SIMT 栈峰值',maxStack,'','初始栈为空，先真后假。每次发散先保存汇合标记和待执行的假路径，真路径结束取出假路径，再在汇合处弹出标记。',trace);
  }
  if(/发散/.test(q)&&/几|多少|次数/.test(q)&&!pc){
    if(!/分支PC|发散次数|几次发散|多少次发散|多少个PC/i.test(q))return null;
    const dynamic=/次数|几次|多少次/.test(q);
    return finish(x,'SIMT 发散',dynamic?divergences:splitPCs,'','只计两路均有活跃线程的判断。不同分支点 '+splitPCs+' 处，动态发散 '+divergences+' 次。',trace);
  }
  if(/SIMD利用率/i.test(q)&&/每个标号计一条(?:发射)?指令/.test(s)){
    if(events.some(e=>!e.pc))return null;
    const sum=events.reduce((a,e)=>a+e.active.length,0);
    return finish(x,'SIMT 动态利用率',100*sum/(events.length*w),'%','按执行到的每个标号计一次发射，有效槽 '+sum+'，总槽 '+events.length+'×'+w+'。',trace);
  }
  if(!pc||yes&&branch)return null;
  const hits=events.filter(e=>e.pc===pc);
  const visit=q.match(/第(\d+)次/);
  if(!hits.length||!visit&&hits.length>1)return null;
  const e=hits[visit?+visit[1]-1:0];
  if(!e)return null;
  const selected=branch?e.no:yes?e.yes:e.active;
  if(!selected)return null;
  const path=isCode?'PC '+pc+(visit?' 第 '+visit[1]+' 次执行':'')+'。'+
    (/\btid\b|threadIdx\.x/.test(code)?'本束起始线程号按 '+offset+' 计算。':''):'';
  const detail=events.filter(v=>v.yes).slice(0,5).map(v=>(v.pc==='test'?'条件':v.pc||'分支')+' 真 '+v.yes.length+'、假 '+v.no.length).join('，');
  return show(p,x,selected,w,direction,path+detail+'。',trace);
}
module.exports={solve};
