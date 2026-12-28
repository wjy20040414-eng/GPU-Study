'use strict';
const { split } = require('./paper.cjs');
const compact = s=>s.toLowerCase().replace(/[\s`]/g,'').replace(/−/g,'-').replace(/×/g,'*');
const integer = n=>Number.isSafeInteger(n)&&n>=0;
const digits='零一二三四五六七八九十';
const count=s=>s==='两'?2:digits.includes(s)?digits.indexOf(s):Number(s);
function result(kind,value,choice,why){
  return {kind,value,choice,unit:'',why,reply:choice+'\n'+why};
}
function pick(p,kind,value,why){
  if(p.mode==='multi'||!Number.isFinite(value)||value<0||value>Number.MAX_SAFE_INTEGER)return null;
  const matches=[];
  for(const k of p.keys){
    const m=compact(p.opts[k]).match(/^(\d+(?:\.\d+)?)(?:\/(\d+)|(%))?(个?(?:元素|扇区|线程)|个|轮|次)?[。.]?$/);
    if(!m||(m[2]!==undefined&&!+m[2]))return null;
    if(m[3]&&kind!=='sector-efficiency')return null;
    if(m[4]&&m[4]!=='个'){
      const unit={'bank-rounds':'轮','halo-size':'元素','halo-saving':'次','sector-count':'扇区','tile-load':'线程'}[kind];
      if(m[4].replace(/^个/,'')!==unit)return null;
    }
    const x=Number(m[1])/(m[2]?Number(m[2]):m[3]?100:1);
    if(x===value)matches.push(k);
  }
  return matches.length===1?result(kind,value,matches[0],why):null;
}
// Limit the grammar to sums of constants and scaled lane indices, with optional outer modulo.
function index(expr,v,i){
  const mod=expr.match(/^\(([^()]+)\)%(\d+)$/);
  if(mod)expr=mod[1];
  if(!/^[+-]?[\da-z*]+(?:[+-][\da-z*]+)*$/.test(expr))return NaN;
  let n=0;
  for(const part of expr.match(/[+-]?[^+-]+/g)){
    const term=part.replace(/^[+-]/,'');
    const product=term.match(/^(\d+)\*?([a-z])$|^([a-z])\*(\d+)$/);
    let a;
    if(term===v)a=i;
    else if(/^\d+$/.test(term))a=Number(term);
    else if(product&&(product[2]||product[3])===v)a=Number(product[1]||product[4])*i;
    else return NaN;
    n+=part[0]==='-'?-a:a;
    if(!Number.isSafeInteger(n))return NaN;
  }
  return mod?n%Number(mod[2]):n;
}
function laneRange(s){
  const m=s.match(/lane([a-z])/);
  if(!m)return null;
  const r=s.match(new RegExp(m[1]+'(?:的?编号)?(?:为|从|=|取值为)(\\d+)(?:到|至|~|-)(\\d+)'));
  if(!r||+r[1]>+r[2]||+r[2]>4095)return null;
  return {v:m[1],lanes:Array.from({length:+r[2]-+r[1]+1},(_,i)=>i+Number(r[1]))};
}
function sector(p,s){
  const bytes=+s.match(/(\d+)(?:字节|b)(?:的)?(?:对齐)?扇区/)?.[1];
  const align=+s.match(/(?:首址|首地址|基址|起始地址)(?:按|为|以)?(\d+)(?:字节|b)对齐/)?.[1];
  const size=+s.match(/(?:元素|float|double|int)(?:的)?(?:大小|长度)?(?:为|占|是|=)?(\d+)(?:字节|b)/)?.[1];
  const r=laneRange(s);
  if(!r||!bytes||!align||align%bytes||!size||size>256||/偏移|掩码|仅有|部分|不对齐|未对齐|分别|下标从[1-9]|无效|浪费|命中|传输[^,。;]*除以/.test(s))return null;
  function visit(expr){
    const sectors=new Set(),indices=new Set();
    for(const i of r.lanes){
      const n=index(expr,r.v,i);
      if(!integer(n)||!integer((n+1)*size))return null;
      indices.add(n);
      const end=Math.floor(((n+1)*size-1)/bytes);
      for(let j=Math.floor(n*size/bytes);j<=end;j++)sectors.add(j);
    }
    return {total:sectors.size,unique:indices.size};
  }
  if(/哪些|下列|哪种/.test(s)&&/下标|映射/.test(s)){
    const target=+s.match(/(?:触及|覆盖|访问)(\d+)个?扇区/)?.[1];
    if(!target||/至少|至多|超过/.test(s))return null;
    const totals=p.keys.map(k=>visit(compact(p.opts[k]))?.total);
    if(totals.some(t=>!t))return null;
    const ks=p.keys.filter((_,j)=>totals[j]===target);
    if(!ks.length||(ks.length>1&&p.mode!=='multi'))return null;
    return result('sector-map',target,ks.join(''),'逐个下标换算字节地址，将触及的扇区编号去重。各项依次触及 '+totals.join('、')+' 个扇区。');
  }
  const expr=s.match(/(?:读取?|访问)[^,。;\[]*?\[([^\]]+)\]/)?.[1]??s.match(/数组的?第([a-z\d+*%()\-]+)个元素/)?.[1];
  if(!expr||s.split('[').length>2)return null;
  const a=visit(expr);
  if(!a)return null;
  const why='按 '+bytes+' 字节划分扇区，统计各元素首尾字节覆盖的不同扇区，共 '+a.total+' 个。';
  if(/(?:比例|效率|利用率)(?:为|是)?多少/.test(s)&&a.unique===r.lanes.length&&/有效|利用率|所需[^,。;]*除以传输/.test(s)){
    const need=a.unique*size,real=a.total*bytes;
    return pick(p,'sector-efficiency',need/real,why+'有效字节占比为 '+need+'/'+real+'。');
  }
  if(/(?:多少|几)个?扇区|扇区数(?:为|是)?多少/.test(s))return pick(p,'sector-count',a.total,why);
  return null;
}
function bank(p,s){
  const b=+s.match(/(\d+)个bank/)?.[1];
  if(!b||b>1024||/双端口|写入|掩码|异或|(?:不|无|禁止|关闭|禁用)[^,。;]{0,7}广播/.test(s))return null;
  const r=laneRange(s);
  const pad=s.match(/行主序[^。;,]*?(?:float|double|int)([a-z_]\w*)\[(\d+)\]\[(\d+)\+([a-z])\]/);
  if(pad&&r&&/循环|轮转/.test(s)&&/占(?:一|1)个字/.test(s)&&/最小非负/.test(s)&&/无|没有|消除|避免/.test(s)&&/冲突/.test(s)){
    const [,name,h,w,v]=pad;
    const access=s.match(new RegExp('(?:读取?|访问)'+name+'\\['+r.v+'\\]\\[(\\d+)\\]'));
    if(!access||+h<=r.lanes.at(-1)||!integer(+w)||+w>1e7||v===r.v||!s.includes('整数'+v)||r.lanes.length>b)return null;
    for(let d=0;d<b;d++){
      const pitch=+w+d;
      if(+access[1]>=pitch)continue;
      if(new Set(r.lanes.map(i=>(i*pitch+Number(access[1]))%b)).size===r.lanes.length)
        return pick(p,'bank-padding',d,'逐一检查非负填充量。行距为 '+pitch+' 个字时，各行同列的字地址对 '+b+' 取余首次互异，填充量为 '+d+'。');
    }
    return null;
  }
  if(!/(?:几|多少)轮/.test(s)||!/bank[^。;]*?(?:提供|服务|读取?|处理|返回)(?:一|1)个(?:不同的?)?字/.test(s)||!/(?:每|同一)轮/.test(s))return null;
  const m=s.match(/bank[a-z]%(\d+)(?=[,。;]|$)/);
  if(!m||+m[1]!==b)return null;
  let words=[];
  if(r){
    const expr=s.match(/(?:读取?|访问)(?:不同的?)?字([a-z0-9+*%()\-]+)(?=[,。;]|$)/)?.[1];
    if(!expr||(s.match(/lane[a-z]/g)||[]).length!==1)return null;
    words=r.lanes.map(i=>index(expr,r.v,i));
  }else{
    const spans=[...s.matchAll(/lane(\d+)(?:至|到|~|-)(\d+)(分别|各自?|全部|均|都)?读取?字(\d+)(?:(?:至|到|~|-)(\d+))?(?=[,。;]|$)/g)];
    if(!spans.length||spans.length!==(s.match(/lane\d/g)||[]).length)return null;
    const active=new Set();
    for(const [,a,z,type,x,y] of spans){
      if(+a>+z||+z>4095||(y===undefined?!/全部|均|都/.test(type):+y- +x!==+z- +a))return null;
      for(let i=+a;i<=+z;i++){
        if(active.has(i))return null;
        active.add(i);words.push(+x+(y===undefined?0:i- +a));
      }
    }
  }
  const unique=new Set(words);
  if(!words.every(integer)||(unique.size!==words.length&&!s.includes('广播')))return null;
  const loads=Array(b).fill(0);
  for(const w of unique)loads[w%b]++;
  const rounds=Math.max(...loads);
  return pick(p,'bank-rounds',rounds,'同一字只计一次。将 '+unique.size+' 个不同字按字地址模 '+b+' 分组，最繁忙的 bank 有 '+rounds+' 个不同字，因此需 '+rounds+' 轮。');
}
function tiles(p,s){
  const dims=s.match(/(\d+)\*(\d+)(?:个)?(?:相邻的?)?(?:二维)?输出/);
  if(dims&&/内部|不越界/.test(s)&&/步(?:长|幅)(?:为|=|是)?1(?!\d)/.test(s)&&/共享|halo/.test(s)&&/各(?:装入|读|加载)?(?:共享内存)?(?:一|1)次|只读一次/.test(s)&&!/空洞|膨胀|十字|稀疏|通道|间隔/.test(s)){
    const w=+dims[1],h=+dims[2];
    const rect=s.match(/(\d+)\*(\d+)(?:的)?窗口/);
    const radius=s.match(/横向半径(?:为)?(\d+)[、,]纵向半径(?:为)?(\d+)[^。;]*矩形/);
    if((!rect&&!radius)||(rect&&radius))return null;
    const x=rect?+rect[1]:2*radius[1]+1,y=rect?+rect[2]:2*radius[2]+1;
    if(!w||!h||!x||!y)return null;
    const area=(w+x-1)*(h+y-1),raw=w*h*x*y;
    const why='相邻窗口步幅为 1，输入并集为 '+(w+x-1)+'×'+(h+y-1)+'，共 '+area+' 个元素。';
    if(/少读|减少/.test(s)&&/单独/.test(s)&&/多少次/.test(s))
      return pick(p,'halo-saving',raw-area,why+'原先需要 '+raw+' 次读取，减少 '+(raw-area)+' 次。');
    if(/(?:需|共)[^,。;]*?(?:装入|加载|读)多少个?元素/.test(s)&&!/额外|少读|减少/.test(s))return pick(p,'halo-size',area,why);
  }
  const block=s.match(/(\d+)\*(\d+)(?:个)?线程块/);
  const tile=s.match(/(?:装入|加载)(\d+)\*(\d+)的?输入/);
  const seq=s.match(/([a-z])[、,]\1\+(\d+)[、,]\1\+(\d+)/);
  const target=s.match(/多少个?线程恰好(?:加载|装入)(\d+|[一二三四五六七八九十两])个元素/);
  if(block&&tile&&seq&&target&&/从0/.test(s)&&/等|\.\.\./.test(s)){
    const n=block[1]*block[2],total=tile[1]*tile[2],k=count(target[1]);
    if(n!==+seq[2]||2*n!==+seq[3]||!n||!integer(total)||!integer(n))return null;
    const q=Math.floor(total/n),r=total%n;
    return pick(p,'tile-load',k===q?n-r:k===q+1?r:0,total+' 除以 '+n+' 商 '+q+' 余 '+r+'，每个线程先加载 '+q+' 个，前 '+r+' 个再各加载一个。');
  }
  return null;
}
function budget(p,s){
  const cap=s.match(/每块共享内存上限(?:为|是|=)?(\d+)kib/);
  const fixed=s.match(/固定(\d+)kib/);
  const arr=s.match(/输入([a-z](?:[、,][a-z])+)各(?:开|分配)?(\d+|[一二三四两])份([a-z])\*\3的?(float|double|int)缓冲/);
  const step=s.match(/([a-z])(?:必须)?为(\d+)的倍数/);
  if(!cap||!fixed||!arr||!step||step[1]!==arr[3]||!s.includes('最大')||!/多少/.test(s)||/额外|寄存器|线程数/.test(s))return null;
  const bytes=+s.match(new RegExp(arr[4]+'(?:为|占)(\\d+)字节'))?.[1];
  const cost=arr[1].split(/[、,]/).length*count(arr[2])*bytes,free=(cap[1]-fixed[1])*1024,m=+step[2];
  if(!cost||!m||!integer(free)||!integer(cost))return null;
  const n=Math.floor(Math.sqrt(free/cost)/m)*m;
  if(!n||n*n*cost>free||(n+m)**2*cost<=free)return null;
  return pick(p,'shared-budget',n,'扣除固定空间后剩 '+free+' 字节。缓冲区占 '+cost+'×'+arr[3].toUpperCase()+'² 字节，满足容量的最大 '+m+' 的倍数为 '+n+'。');
}
function solve(q){
  const p=split(q),s=compact(p.prompt);
  if(p.broken||p.negative||p.keys.length<2||/错误|不正确|不满足|不成立|分别为|各是多少/.test(s)||(s.match(/多少|几轮|几个/g)||[]).length>1||(s.match(/\?/g)||[]).length>1)return null;
  if(/奇数|偶数|仅有|仅当|仅前|仅后|只有|交替|掩码|(?:不|不会|未)(?:触及|访问|覆盖)|(?:几轮|几个|多少)[^。;?]*(?:并|且|和|及|与|如何)/.test(s))return null;
  if(s.includes('扇区'))return sector(p,s);
  if(s.includes('bank'))return bank(p,s);
  if(s.includes('共享内存上限'))return budget(p,s);
  return tiles(p,s);
}
module.exports={solve};



