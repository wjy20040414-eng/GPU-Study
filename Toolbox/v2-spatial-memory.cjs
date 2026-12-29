'use strict';
// Address expressions have one bound lane variable and integer arithmetic only.
function address(expr,check){
 check(expr.length>0&&expr.length<=72&&/^[\d()+*/%\-itlj]+$/.test(expr.replaceAll('lane','i')));
 const aliases=new Set(expr.match(/lane|[a-z]/g));
 check(aliases.size<=1);
 const tokens=expr.match(/\d+|lane|./g);let p=0;
 function atom(){
  const v=tokens[p++];
  if(v==='('){const f=sum();check(tokens[p++]===')');return f;}
  if(aliases.has(v))return i=>i;
  check(/^\d+$/.test(v)&&Number(v)<=2**32);
  return ()=>Number(v);
 }
 function exprLevel(next,operators){
  let lhs=next();
  while(operators.includes(tokens[p])){
   const op=tokens[p++],a=lhs,b=next();
   lhs=i=>{
    const x=a(i),y=b(i);
    const out=op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:op==='/'?Math.trunc(x/y):x%y;
    check(Number.isSafeInteger(out));return out;
   };
  }
  return lhs;
 }
 function product(){return exprLevel(atom,['*','/','%']);}
 function sum(){return exprLevel(product,['+','-']);}
 const fn=sum();check(p===tokens.length);
 return i=>{const v=fn(i);check(v>=0);return v;};
}
function lanes(a){
 const {one,many,s,nat,requireFact:check}=a;
 const members=s.match(/(?:仅有?|只有)(?:编号为)?lane(?:号|为|=)?(\d+(?:[,、]\d+)+)(?:的线程)?(?:读|访问)/);
 if(members){
  const v=members[1].split(/[,、]/).map(Number);
  const bound=one(/(\d+)个?(?:lane|线程)(?!块|束)/,/warp(?:大小|宽度|宽)(?:是|为|=)?(\d+)/)??32;
  check(v.length<=128&&new Set(v).size===v.length&&v.every(i=>i<bound)&&!/掩码|非活跃|退出|未激活/.test(s));
  return v;
 }
 const [lo,hi]=many(/(?:lane|线程)(?:[a-z])?(?:编号)?(?:为|从|取)?(\d+)(?:至|到|~|-)(\d+)/);
 const width=one(/(\d+)个?(?:活跃)?(?:lane|线程)(?!块|束)/,/warp(?:大小|宽度|宽)(?:是|为|=)?(\d+)/);
 if(nat(lo,hi)){
  check(!/非活跃|不活跃|未活跃|不参与|未参与|禁用|屏蔽/.test(s)&&lo<=hi&&hi<128);
  return Array.from({length:hi-lo+1},(_,i)=>lo+i);
 }
 check(!/(?:只有|仅有?)lane|部分|仅前|前一半|奇数|偶数编号|半束|半个|掩码|不全|条件执行|不参与|退出|未激活|不活跃|lane[<>]|lane号为/.test(s));
 const n=width??(/warp|线程束/.test(s)?32:null);
 check(Number.isInteger(n)&&n>0&&n<=128);
 return Array.from({length:n},(_,i)=>i);
}
function word(s,a){
 const types=[[/(?:float|fp32|int32|单精度)(?!\d)/,4],[/(?:half|fp16|int16|半精度)(?!\d)/,2],[/(?:double|fp64|int64|双精度)(?!\d)/,8],[/int8|uint8/,1]].filter(([re])=>re.test(s));
 const bytes=a.one(/(?:每个?(?:元素|项|字)|各读取?|各取)(?:的)?(?:数量|大小|长度)?(?:为|是|有|占|占用)?(\d+)(?:b|字节)/,/(\d+)(?:b|字节)(?:的)?(?:元素|字)(?!节)/);
 const bits=a.one(/(\d+)位字/);
 const values=[...new Set([...types.map(x=>x[1]),bytes,bits!=null?bits/8:null].filter(x=>x!=null))];
 a.requireFact(values.length<=1);
 return values[0];
}
function sectors(a){
 const {s,ask,many,one,pos,nat,emit,requireFact:check}=a;
 if(!/扇区|对齐块传输|虚拟页|页大小|字节段|内存段|\d+b段/.test(s)||/写回|命中率|预取|传输延迟|不合并|缓存命中|旧值|保留|乘加|bank|总线宽度|空闲周期/.test(s))return;
 const pages=/虚拟页|页大小/.test(s);
 const unit=pages?one(/页大小(?:为|=|是)?(\d+)(?:字节|b)/):
  one(/(\d+)(?:b|字节)(?:的)?(?:对齐)?(?:扇区|内存段|段|对齐块传输)/,/(?:扇区|段)(?:大小|粒度|长度)?(?:为|是|=)?(\d+)(?:字节|b)/);
 if(!pos(unit))return;
 function result(count,why,used,need){
  if(!pos(count)||!pos(count*unit))return;
  if(/利用率|占比|比例|效率|百分比/.test(ask)){
   if(!pos(used)||!/(?:有效|实际使用|利用率)/.test(ask)||need!==used&&!/不同有效|去重/.test(s))return;
   const bytes=count*unit;
   return emit('访存有效字节比例',used/bytes,'ratio',why+'不同的有效字节共 '+used+' B，取回 '+bytes+' B，占 '+used+'/'+bytes+'。');
  }
  if(/(?:传输|取回|搬运)[^,。?]{0,10}(?:字节|多少b)/.test(ask)&&!/有效字节|净荷|节省|多取|额外/.test(ask))
   return emit('对齐传输量',count*unit,'bytes',why+'每次传输 '+unit+' B，共 '+count*unit+' B。');
  if(/(?:几个?|多少个?|共需)(?:不同的?)?(?:\d+(?:字节|b))?(?:扇区|内存段|段|虚拟页|页)|扇区数|段数/.test(ask))
   return emit('不同地址段计数',count,pages?'pages':'segments',why);
 }
 function span(start,len){
  if(!nat(start)||!pos(len)||!nat(start+len))return;
  const lo=Math.floor(start/unit),hi=Math.floor((start+len-1)/unit),count=hi-lo+1;
  return result(count,'字节 '+start+' 至 '+(start+len-1)+' 按 '+unit+' B 分段，段号 '+lo+' 至 '+hi+'，共 '+count+' 段。',len,len);
 }
 const [lo,hi]=many(/(?:覆盖|访问)(?:的)?字节(?:偏移)?(\d+)(?:到|至|~|-)(\d+)/);
 if(nat(lo,hi)&&/两端均含|包含两端|含首尾/.test(s))return span(lo,hi-lo+1);
 const list=s.match(/(?:字节偏移|字节地址)(?:为|是)?(\d+(?:,\d+)+),各读(\d+)(?:b|字节)/);
 const offset=one(/(?:偏移|偏移量)(?:为|是|=)?(\d+)(?:b|字节)/,/相对对齐基址(\d+)(?:b|字节)处/);
 const len=one(/(?:总长|总长度|共)(?:为|是|=)?(\d+)(?:b|字节)/);
 if(nat(offset)&&pos(len)&&/连续请求|连续缓冲|连续区域/.test(s))return span(offset,len);
 const aligned=one(/(\d+)(?:b|字节)对齐(?:的)?(?:首址|基址|地址|首地址)/,/(?:首址|基址|地址|首地址|首指针)(?:按|为|对齐到|对齐至)(\d+)(?:b|字节)/);
 const base=offset??(pos(aligned)&&aligned%unit===0||/对齐基址加/.test(s)?0:null);
 const size=word(s,a);
 const contiguous=one(/(?:读|读取|访问|加载)(\d+)个连续/,/(\d+)个线程从[^,。;]{0,24}各取一个相邻/);
 if(nat(base)&&pos(contiguous,size)&&!/跨步|间隔|掩码|步长/.test(s))return span(base,contiguous*size);
 let locs,width;
 if(list){
  locs=list[1].split(',').map(Number);width=+list[2];
 }else{
  if(!nat(base)||/不对齐|未对齐|未知|不确定|任意偏移|活跃掩码|只在|若果|额外/.test(s)||!pos(size))return;
  const indices=[...s.matchAll(/\[([a-z0-9()+%*/\-]+)\]/g)];
  const stride=one(/对齐基址加(\d+)\*(?:lane|[it])字节/);
  const spaced=one(/加载第(\d+)\*?[it]个(?:float|double|half)/);
  const group=lanes(a);
  if(pos(stride))locs=group.map(i=>base+i*stride);
  else if(pos(spaced))locs=group.map(i=>base+i*spaced*size);
  else if(indices.length===1&&/读|读取|加载|访问/.test(s)){
   const f=address(indices[0][1],check);
   locs=group.map(i=>base+f(i)*size);
  }else return;
  width=size;
 }
 if(!pos(width)||width>64||locs.length>256||locs.some(x=>!nat(x+width)))return;
 const touched=new Set(),used=new Set();
 for(const x of locs)for(let j=0;j<width;j++){touched.add(Math.floor((x+j)/unit));used.add(x+j);}
 return result(touched.size,'对 '+locs.length+' 次访问的每个字节按 '+unit+' B 计算段号并去重，共触及 '+touched.size+' 段。',used.size,width*locs.length);
}
function banks(a){
 const {s,t,ask,many,one,pos,nat,requireFact:check,emit,choose}=a;
 if(!/bank|存储体/.test(s)||/寄存器|调度|dram|关闭|预充电|端口争|多端口|双端口|双读|写入|改变bank|异或|非循环/.test(s))return;
 const count=one(/(\d+)个?(?:单读端口|单端口)?(?:bank|存储体)/);
 if(/同字广播|同址广播/.test(s)&&/均读同一个|都读同一/.test(s)&&/几轮/.test(ask))return emit('同字广播',1,'bank','同一字的请求由一次读取广播给全部活跃 lane。');
 if(!pos(count)||count>1024)return;
 const loads=s.match(/分别收到(\d+(?:,\d+)+)个不同字请求/);
 if(loads&&/每轮接受一个不同字/.test(s)&&/首轮.*剩/.test(ask)){
  const ns=loads[1].split(',').map(Number);if(ns.length!==count)return;
  const remaining=ns.reduce((n,x)=>n+Math.max(0,x-1),0);
  return emit('单端口剩余请求',remaining,'bank','只有非空 bank 能在首轮完成一项，逐个减 1 并截断到零，剩余 '+remaining+' 项。');
 }
 if(!/按字|字地址|字序号|按\d+b字|按\d+位字|循环|交错|轮转|取模/.test(s))return;
 const ids=lanes(a);
 const b=one(/(?:按|宽度为|宽)(\d+)(?:b|字节)字/);
 const size=word(s,a);
 if(b&&size&&b!==size)return;
 if(/double|half|fp64|fp16/.test(s)&&!b&&!/占一个字/.test(s))return;
 const broadcast=/广播/.test(s)&&!/不.{0,4}广播|无广播|禁止广播/.test(s);
 function stats(words){
  const unique=new Set(words);
  check(unique.size===words.length||broadcast);
  const buckets=new Map();
  for(const x of unique)buckets.set(x%count,(buckets.get(x%count)??0)+1);
  return {peak:Math.max(...buckets.values()),used:buckets.size};
 }
 if(t.mode==='multi'&&/哪些/.test(ask)){
  const target=ask.match(/恰好(?:需要|需)(\d+|一|两|三|四)轮/);
  let values;
  if(target&&/下列字下标/.test(s)){
   const rounds=Number(target[1])||'〇一两三四'.indexOf(target[1]);
   values=t.keys.map(k=>stats(ids.map(address(t.opts[k].replace(/\s/g,'').replace(/×/g,'*'),check))).peak);
   return choose('bank 访问模式',values.map(v=>v===rounds),'先对同址读广播，再按字下标模 '+count+' 分组，各项所需轮数依次为 '+values.join('、')+'。');
  }
  if(/每行物理元素数/.test(s)&&/分别落在不同bank/.test(ask)&&/第t行第\d+列/.test(s)){
   const col=one(/第t行第(\d+)列/);
   values=t.keys.map(k=>{
    const pitch=Number(t.opts[k]);check(pos(pitch)&&pitch>col&&pitch<1e7);
    return stats(ids.map(i=>i*pitch+col)).peak;
   });
   return choose('共享矩阵列访问',values.map(v=>v===1),'将各行同一列的字地址按 '+count+' 个 bank 分组，各项最大冲突度依次为 '+values.join('、')+'。');
  }
  return;
 }
 const pitch=one(/行跨度(?:由\d+改成|为|是|=)(\d+)个?元素/,/每行原有(\d+)个?(?:float|字)/,/每行(?:有|含)(\d+)个?(?:float|字)/);
 if(pos(pitch)&&/同一列|同列/.test(s)&&/各读一行|相邻行|连续行/.test(s)){
  const limit=one(/(?:冲突度|冲突路数)不超过(\d+)/);
  if(pos(limit)&&/补p/.test(s)&&/最小非负p/.test(ask)&&!/奇数|限定范围|至少补/.test(s)){
   const even=/偶数/.test(s);
   for(let pad=0;pad<2*count;pad++){
    if(even&&(pitch+pad)%2)continue;
    const {peak}=stats(ids.map(i=>i*(pitch+pad)));
    if(peak<=limit)return emit('共享矩阵填充',pad,'elements','从 0 起枚举填充量，按行距对 '+count+' 取模。首个满足要求的行距为 '+(pitch+pad)+'，冲突度 '+peak+'，填充 '+pad+' 个元素。');
   }
   return;
  }
 }
 let words;
 if(pos(pitch)&&/同一列|同列/.test(s)&&/各读一行|相邻行|连续行/.test(s)&&!/补|填充/.test(s))words=ids.map(i=>i*pitch);
 else{
  const expr=[...s.matchAll(/\[([a-z\d()+%*/\-]+)\]|字下标(?:为|是|=)([a-z\d()+%*/\-]+)/g)];
  if(expr.length!==1)return;
  const fn=address(expr[0][1]||expr[0][2],check);
  words=ids.map(fn);
 }
 const {peak,used}=stats(words);
 const why='对同字请求去重后按字地址模 '+count+' 分组，共用到 '+used+' 个 bank，最忙的 bank 需服务 '+peak+' 个不同字。';
 if(/使用几(?:个)?不同bank|多少个?不同(?:的)?bank|涉及几个bank/.test(ask))return emit('涉及的 bank 数',used,'bank',why);
 if(/(?:最大)?冲突度(?:为|是|有)?(?:多少|几)|最忙的?bank.*多少个?不同的?字|(?:多少|几)轮|几路冲突/.test(ask))return emit('最大 bank 冲突度',peak,'bank',why);
}
function cache(a){
 const {s,ask,emit,one,many,pos,nat}=a;
 if(/直接映射|路组相联/.test(s)&&/组索引.*(?:多少|几)位/.test(ask)){
  const cap=s.match(/(\d+)(kib|mib|b)(?:的)?(?:缓存|cache)/);
  const line=one(/行大小(?:为|=)?(\d+)(?:b|字节)/),ways=/直接映射/.test(s)?1:one(/(\d+)路组相联/);
  if(!cap||!pos(line,ways))return;
  const sets=+cap[1]*({kib:1024,mib:1048576,b:1})[cap[2]]/line/ways;
  const bits=Math.log2(sets);
  if(nat(bits))return emit('缓存组索引位数',bits,'bits','容量除以行大小和相联度，共 '+sets+' 组，组索引需 log₂('+sets+')='+bits+' 位。');
 }
 const seq=s.match(/(?:按序|依次)访问行号(\d+(?:,\d+)+)/);
 if(seq&&/同一bank初始无打开行/.test(s)&&/每次保留/.test(s)&&/行命中率/.test(ask)){
  const xs=seq[1].split(',').map(Number);
  const hits=xs.filter((v,i)=>i&&v===xs[i-1]).length;
  return emit('打开行命中率',hits/xs.length,'ratio','首次访问不命中，后续仅与前次同行时命中，共 '+hits+'/'+xs.length+'。');
 }
 const partitions=s.match(/(\d+|[二三四五六七八九])(?:个)?分区按(\d+)b粒度交错/);
 if(partitions&&/命中几个分区/.test(ask)){
  const n=Number(partitions[1])||'〇一二三四五六七八九'.indexOf(partitions[1]),size=Number(partitions[2]);
  const delta=one(/地址(?:是|为|=)(\d+)\*?t/),[lo,hi]=many(/t从(\d+)(?:至|到)(\d+)/);
  if(!nat(lo,hi)||!pos(n,size,delta)||hi<lo||hi-lo>4096||!nat(hi*delta))return;
  const seen=new Set();for(let i=lo;i<=hi;i++)seen.add(Math.floor(i*delta/size)%n);
  return emit('交错分区覆盖',seen.size,'partitions','每个地址除以粒度 '+size+' 向下取整，再对 '+n+' 取模，实际命中 '+seen.size+' 个分区。');
 }
}
function verifyAccess(a){
 const {s,options,one,choose,pos,requireFact:check}=a;
 const align=one(/(?:首址|首地址|基址)?对齐到(\d+)(?:字节|b)/,/首址按(\d+)(?:字节|b)对齐/);
 if(!pos(align)||!/warp/.test(s)||!/读取|各读/.test(s)||/偏移|缓存|写入|不对齐/.test(s))return;
 const group=lanes(a),size=word(s,a);
 if(!pos(size)||size>16)return;
 const unit=one(/(\d+)(?:字节|b)扇区/);
 const access=s.match(/\[([a-z\d()+%*/\-]+)\]/);
 function footprint(expr,granule){
  check(pos(granule)&&align%granule===0);
  const loc=group.map(address(expr,check)).map(n=>n*size);
  const bytes=new Set(),segments=new Set();
  for(const start of loc)for(let j=0;j<size;j++){
   check(Number.isSafeInteger(start+j));
   bytes.add(start+j);segments.add(Math.floor((start+j)/granule));
  }
  return {first:loc[0],last:loc.at(-1),unique:bytes.size,segs:segments};
 }
 const details=[];
 const flags=options.map(v=>{
  if(access){
   const m=v.match(/^按对齐的(\d+)b段计(?:共|只)?涉及(\d+)段$/);
   if(m){
    const n=footprint(access[1],+m[1]).segs.size;
    details.push(m[1]+' B 段有 '+n+' 个');return n===+m[2];
   }
   const b=v.match(/^(首元素位于相对字节|最后一个元素的起始字节偏移为)(\d+)$/);
   if(!b)return;
   const info=footprint(access[1],align);
   const offset=b[1].startsWith('首')?info.first:info.last;
   details.push('偏移 '+offset+' B');return offset===+b[2];
  }
  if(!unit||!/不同.*扇区/.test(s))return;
  const m=v.match(/^读[a-z]\[([a-z\d()+%*/\-]+)\](?:只)?触及(\d+)个扇区$/);
  if(m){
   const n=footprint(m[1],unit).segs.size;
   details.push(n+' 个扇区');return n===+m[2];
  }
  const same=v.match(/^读([a-z])\[([a-z\d()+%*/\-]+)\]与读\1\[([a-z\d()+%*/\-]+)\]触及相同的扇区集合$/);
  if(same){
   const x=footprint(same[2],unit).segs,y=footprint(same[3],unit).segs;
   const equal=x.size===y.size&&[...x].every(k=>y.has(k));
   details.push(equal?'扇区集合相同':'扇区集合不同');return equal;
  }
  const b=v.match(/^读[a-z]\[([a-z\d()+%*/\-]+)\]的不同有效数据合计为(\d+)b$/);
  if(!b)return;
  const used=footprint(b[1],unit).unique;
  details.push('不同字节 '+used+' B');return used===+b[2];
 });
 return choose('分项核对地址集合',flags,'按各线程访问的字节范围去重，逐项计算为 '+details.join('、')+'。');
}
module.exports=a=>a.t.mode==='multi'?banks(a)||verifyAccess(a):cache(a)||banks(a)||sectors(a);
