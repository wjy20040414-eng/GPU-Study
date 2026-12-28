'use strict';
// Side-effect-free choice solver. Every matcher must establish the requested
// quantity separately from its input dimensions. Unparsed claims veto a list.
const Units=require('./units.cjs');
const convolution=require('./v2-tiles-conv.cjs');
const matrix=require('./v2-tiles-matrix.cjs');
function compact(s){
 return String(s||'').normalize('NFKC').replace(/−/g,'-').replace(/(?<=\d)[\u2009\u202f ](?=\d{3}(?!\d))/g,'')
  .replace(/\s+/g,'').replace(/(?<=\d)[xX*](?=\d)/g,'×').replace(/[。?]$/,'');
}
const suffix={
 number:/^(?:个|项|次|倍|个元素|个位置|个像素|次乘法|次加法|个数|elements?|times?)?$/i,
 butterfly:/^(?:个|次|个蝶形|次蝶形(?:运算)?)?$/,stage:/^(?:级|层|轮)?$/,
 frequency:/^(?:个|项|个?(?:复数(?:槽|位置|输出)?|频点)|complex(?:numbers?|elements?)?)?$/i,
 slot:/^(?:个|项|个?(?:实数|float|double)(?:槽位?|位置)?)?$/i,
 round:/^轮?$/, partial:/^(?:份|个|个部分和|份部分和)?$/,
 program:/^(?:个|块|个?(?:programs?|线程块|输出块|blocks?))?$/i,
 block:/^(?:个|块|个?(?:输入块|块|tile))?$/i, message:/^(?:条|条消息)?$/,
 intensity:/^(?:FLOP(?:s)?\/B)?$/i
};
function context(t){
 const s=compact(t.stem),q=compact(t.prompt||t.stem), ask=q.split(/[。;?]/).pop();
 // NFKC flattens e.g. x³. Recover superscripts only from the question,
 // never from the answer options, and only if the stems agree.
 const rawStem=String(t.raw||'').split(/(?:^|\n)\s*(?:[Aa][.、:)]|\([Aa]\))/)[0];
 const powers=compact(rawStem)===s?rawStem.replace(/²/g,'^2').replace(/³/g,'^3'):'';
 const opts=Object.fromEntries(t.keys.map(k=>[k,compact(t.opts[k])]));
 const multi=t.mode==='multi';
 function answer(choice,kind,explanation){return choice?{kind,choice,explanation}:null;}
 function number(n,kind,why,u='number'){
  if(multi||!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)return null;
  const normalized={};
  for(const k of t.keys){
   const raw=opts[k];
   if(u==='bytes'){
    const a=Units.scalar(raw);
    if(!a||a.family!=='bytes'&&(a.family||!/字节|bytes?/i.test(ask)))return null;
    normalized[k]=raw;
    continue;
   }
   const parts=(u==='round'?raw.replace(/^第/,''):raw).match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\/\d+)?)(.*)$/);
   if(!parts||!suffix[u]?.test(parts[2]))return null;
   normalized[k]=parts[1];
  }
  const hit=Units.match(normalized,String(n)+(u==='bytes'?' B':''),Units.approximate.test(q));
  return answer(hit?.key,kind,why);
 }
 function pair(a,b,kind,why,shape=false){
  if(multi||![a,b].every(Number.isSafeInteger))return null;
  const hits=[];
  for(const k of t.keys){
   const v=opts[k].match(shape?/^(\d+)×(\d+)$/:/^\(?(\d+)[,、](\d+)\)?$/);
   if(!v)return null;
   if(+v[1]===a&&+v[2]===b)hits.push(k);
  }
  return hits.length===1?answer(hits[0],kind,why):null;
 }
 function all(check,kind,why){
  if(!multi)return null;
  const hits=[];
  for(const k of t.keys){
   const valid=check(opts[k]);
   if(typeof valid!=='boolean')return null;
   if(valid)hits.push(k);
  }
  return answer(hits.join(''),kind,why);
 }
 return {s,q,ask,powers:compact(powers),multi,number,pair,all};
}
function fft({s,q,ask,multi,number,all}){
 if(!multi&&/FFT/i.test(s)&&/基-?[二2]|radix-?2/i.test(s)&&!/R2C|C2R|实序列|实数|混合基|省略|二维|三维|批量|批次|[23]D/i.test(s)){
  const len=+(s.match(/(?:长度|N)[为是=]?(\d+)/i)?.[1]||s.match(/(\d+)点/)?.[1]);
  const stages=Math.log2(len);
  if(!len||!Number.isInteger(stages)||stages<1||stages>40)return null;
  const per=len/2;
  const why='基 2 FFT 的 '+len+' 个点要做 '+stages+' 级，每级 '+per+' 个蝶形。';
  if(/(?:多少|几)(?:个)?(?:级|层)|(?:级数|层数)是多少/.test(ask))return number(stages,'基二 FFT',why,'stage');
  if(/(?:多少|几)(?:个|次)蝶形|蝶形(?:总数|数量)/.test(ask)){
   if(/每(?:一)?级|每层/.test(ask))return number(per,'基二 FFT',why,'butterfly');
   if(/合计|总|共|完整/.test(ask))return number(per*stages,'基二 FFT',why+'总计 '+per*stages+' 个蝶形。','butterfly');
  }
  return null;
 }
 if(!/R2C|实(?:数)?(?:序列|输入).*傅里叶/i.test(s)||/C2R|C2C|二维|三维|[23]D|完整频谱|去掉直流|省略直流|不含直流|行距|批间距/i.test(s))return null;
 const bins=n=>Math.floor(n/2)+1;
 const name='实数频谱布局';
 const two=s.match(/长度(?:分别)?[为是]?(\d+)[、,和与](\d+)/);
 if(multi&&two){
  const ns=two.slice(1).map(Number),bs=ns.map(bins);
  if(ns.some(n=>!n)||ns[0]===ns[1])return null;
  return all(v=>{
   let m;
   if((m=v.match(/^(?:两种长度|二者)都(?:保留|需要)(\d+)个复数(?:位置)?$/)))return bs.every(x=>x===+m[1]);
   if((m=v.match(/^长度(?:为)?(\d+)(?:需要|需)?保留(\d+)(?:项|个复数)$/)))return ns.includes(+m[1])?bs[ns.indexOf(+m[1])]===+m[2]:null;
   if((m=v.match(/^(?:两种长度|二者)的第(\d+)项都对应直流(?:分量)?$/)))return +m[1]===0;
   if(/^(?:(?:二者|两种长度)(?:输出长度相同)?)(?:就)?(?:可|能)(?:直接)?(?:共用|复用)(?:同一|一个)固定输入长度的(?:plan|计划)$/i.test(v))return ns[0]===ns[1];
  },name,'每条实序列保留从直流到 ⌊N/2⌋ 的频点，分别有 '+bs.join('、')+' 项。固定输入长度的计划还须匹配 N。');
 }
 if(multi||two)return null;
 const n=+(s.match(/(?:长度|序列长|N=)(?:均|都)?[为是=]?(\d+)/i)?.[1]);
 const b=s.match(/(\d+)(?:条|个|组|批)(?:长度|实序列|实数序列|实输入)/)||s.match(/(?:批次(?:数)?|batch)[为=]?(\d+)/i);
 if(!n||b&&!+b[1]||!Number.isSafeInteger(n)||/不同长度/.test(s)||/(?:批间|额外)填充/.test(s.replace(/(?:不另加|没有|无)(?:批间|额外)填充/g,'')))return null;
 const per=/每(?:条|批|行|个序列)/.test(ask);
 if(!b&&!per&&/批量|多条|多批/.test(s))return null;
 const count=per?1:b?+b[1]:1,k=bins(n),size=count*k;
 const why='长度 '+n+' 的每条实序列保留 ⌊'+n+'/2⌋+1='+k+' 个复数频点。';
 if(/(?:原地|in-place)/i.test(s)&&/(?:float|double|实数)槽/.test(ask)){
  if(/(?:双精度|FP64)/i.test(s)&&/float槽/.test(ask)||/(?:单精度|FP32)/i.test(s)&&/double槽/.test(ask))return null;
  const excess=/多出|额外|增加/.test(ask);
  const slots=(2*k-(excess?n:0))*count;
  return number(slots,name,why+'每个复数占两个实数槽，'+(excess?'扣除逻辑输入后':'')+'所求为 '+slots+' 个槽。','slot');
 }
 if(/多出|额外|增加|省下|负频率|与.*差|相差/.test(ask))return null;
 if(/输出.*字节|字节.*输出/.test(ask)){
  const width=+(s.match(/复数(?:占|为)?(\d+)(?:B|字节)/)?.[1]||(/双精度|FP64/i.test(s)?16:/单精度|FP32/i.test(s)?8:0));
  return width?number(size*width,name,why+size+' 个复数各占 '+width+' B，共 '+size*width+' B。','bytes'):null;
 }
 if(/(?:多少|几)(?:个)?(?:复数|频点)|(?:复数|频点)(?:数|数量)(?:为)?(?:多少)?$/.test(ask)&&!/字节|槽位的倍数|线程|工作区|额外|乘法/.test(ask))
  return number(size,name,why+count+' 条共 '+size+' 个复数。','frequency');
 return null;
}
function reduce({s,q,ask,number,pair,all,multi}){
 const title='分组归约';
 let m;
 if(/MPI/i.test(s)&&/halo|晕区/i.test(s)&&/非环形链|线性链/.test(s)&&/双向各(?:发送)?(?:一|1)条/.test(s)&&/发送(?:几|多少)条消息/.test(ask)){
  const p=+s.match(/(\d+)个MPI进程/i)?.[1];
  return p?number(2*(p-1),'相邻块边界交换',p+' 个进程有 '+(p-1)+' 对相邻进程，双向总消息数为 '+(2*(p-1))+'。','message'):null;
 }
 if(!/归约|部分和|折半求和|块内和/.test(s))return null;
 const length=+(s.match(/(?:长度|N)[为=]?(\d+)/)?.[1]||s.match(/(?:把|将|对)(\d+)个(?:数|元素|输入|标量)/)?.[1]);
 const group=+(s.match(/(?:归约|相邻的|负责(?:一段)?连续的?|每组(?:最多)?|每块(?:最多)?)(\d+)个(?:分组|输入|数|元素)/)?.[1]);
 if(length&&group){
  const g=Math.ceil(length/group),a=length-g,b=g-1;
  const why='⌈'+length+'/'+group+'⌉='+g+' 组，第一轮共 '+length+'−'+g+'='+a+' 次加法，再合并需 '+b+' 次。';
  if(/分别.*(?:加法|相加)/.test(ask)&&/组长减一|组长-1|组长减1/.test(s))return pair(a,b,title,why);
  if(/第[二2](?:轮|阶段).*(?:读|合并|处理).*多少.*部分和/.test(ask))return number(g,title,'每组产出一份部分和，第二阶段读取 ⌈'+length+'/'+group+'⌉='+g+' 份。','partial');
  if(multi&&/零基|从0/.test(s)){
   return all(v=>{
    let c;
    if((c=v.match(/^最后一个块的起始下标是(\d+)$/)))return +c[1]===(g-1)*group;
    if((c=v.match(/^第[二2]阶段应合并(\d+)份部分和$/)))return +c[1]===g;
    if((c=v.match(/^(?:块编号|块号|块)(\d+)(?:直接|仅)?(?:对应|处理)(?:输入中的?)?单个元素(\d+)$/)))return +c[1]<g&&+c[2]===+c[1]*group&&Math.min(group,length-+c[2])===1;
    if((c=v.match(/^(?:末块|尾块|最后一块)(?:若)?(?:把|将)?(?:所有)?越界(?:位置|项)(?:填|补)(-?\d+),(?:直接做)?(?:加法归约|求和)(?:仍会|仍可|仍能|能)(?:得到|算出)(?:原数组|输入)的和$/)))return length%group===0||+c[1]===0;
   },title,'共 '+g+' 组，末组从 '+(g-1)*group+' 开始。加法归约越界处应补零。');
  }
 }
 if(!/折半|逐轮减半/.test(s))return null;
 const n=+(s.match(/(\d+)个线程/)?.[1]||length);
 if(!n||!Number.isInteger(Math.log2(n))||n>2**30)return null;
 const rounds=Math.log2(n);
 const first=s.match(/tid<(\d+)/i);
 if(first&&+first[1]!==n/2)return null;
 if(!multi&&length===n&&/折半求和|加法归约|规约求和|求和归约/.test(s)&&!/补齐|每块|分组|每组|初始化/.test(s)){
  const why='每轮把部分和数量减半，'+n+' 个数共 '+rounds+' 轮，合并到一项需 '+(n-1)+' 次加法。';
  if(/(?:几|多少)(?:个)?轮|轮数(?:为|是)?多少/.test(ask)&&!/首|部分|第|每/.test(ask))return number(rounds,title,why,'round');
  if(/(?:总共|共|总计|合计).*多少次加法/.test(ask)&&!/首|部分|第|每|前/.test(ask))return number(n-1,title,why);
  const r=+ask.match(/第(\d+)轮/)?.[1];
  if(r&&r<=rounds&&/第\d+轮(?:需要?|要)?(?:做|执行)?多少次加法/.test(ask))return number(n/2**r,title,why+'第 '+r+' 轮做 '+(n/2**r)+' 次。');
 }
 if(/第几轮.*首.*(?:warp|线程束).*部分线程/.test(ask)){
  const warp=+(s.match(/(?:warp|线程束)(?:宽度|大小|宽|含)?[为=]?(\d+)/i)?.[1]||s.match(/每(?:个)?(?:warp|线程束)(\d+)个线程/i)?.[1]||32);
  if(!first||n<warp||!Number.isInteger(Math.log2(warp))||warp<2)return null;
  const r=Math.log2(n/warp)+1;
  return number(r,title,'第 r 轮仅前 '+n+'/2^r 个线程参加。第 '+r+' 轮剩 '+(warp/2)+' 个，首次不足一束。','round');
 }
 if(length!==n||!/每.*活跃线程.*(?:一|1)次加法/.test(s))return null;
 const digit=x=>/^\d+$/.test(x)?+x:'零一二三四五六七八九十'.indexOf(x);
 return all(v=>{
  const c=v.match(/^(第|前)?(首|[一二三四五六七八九十]|\d+)轮(之后还剩|有|共完成|需做)([一二三四五六七八九十两]|\d+)(个部分和|个活跃线程|次加法)$/);
  if(!c)return null;
  const r=c[2]==='首'?1:digit(c[2]),a=digit(c[4].replace('两','二'));
  if(r<1||r>rounds)return null;
  return a===(c[1]==='前'?n-n/2**r:n/2**r);
 },title,'第 r 轮有 '+n+'/2^r 次加法，前 r 轮合计 '+n+'−'+n+'/2^r 次，最终共 '+(n-1)+' 次。');
}
function solve(t){
 if(!t||t.broken||t.negative||!t.opts||!t.keys||t.keys.length<2||!t.stem||t.stem.length>5200)return null;
 const env=context(t);
 if((env.q.match(/\?/g)||[]).length>1||/下列.*(?:错误|不正确)|以下.*不成立/.test(env.ask)||
    /正确率|能耗|复杂度|延迟|耗时|用时|吞吐|带宽|频率|缓存命中|指令周期|百分比/.test(env.ask))return null;
 for(const f of [fft,reduce,matrix,convolution]){
  const a=f(env);
  if(a)return a;
 }
 return null;
}
module.exports={solve};
