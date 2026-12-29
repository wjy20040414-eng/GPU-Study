'use strict';
// Bounded resource accounting and counts over explicit integer domains.
function occupancy({s,q,n,emit,pos}){
 if(!/SM|多处理器/i.test(s)||!/占用率|occupancy|最多.*驻留|最大驻留/i.test(q)||/调整|提高|增加|降低|另需|动态|变化|至少|保留|额外/.test(s))return;
 const first=s.search(/每(?:个)?(?:线程)?块|(?:1个|单)(?:线程)?块(?:使用|包含|共|需要|有|为)?\d+个?线程/);
 if(first<0)return;
 const before=s.slice(0,first),after=s.slice(first);
 const maximum=n(/(\d+)个?(?:warp|线程束)/i,before),maxThreads=n(/(\d+)个?线程(?!块|束|warp)/i,before);
 const width=n(/(?:warp|束)(?:宽度?|大小)(?:为|是|=|:)?(\d+)/i)??n(/每(?:个)?(?:warp|束)(?:包含|有|为|含)?(\d+)个?线程/i)??32;
 const threads=n(/(?:块)(?:中|内)?(?:包含|使用|共|采用|占用|有|含|为|分配|=|:)?(\d+)个?线程/,after);
 if(!maximum&&!maxThreads&&/忽略其他限制|仅考虑寄存器|只考虑寄存器/.test(s)&&/驻留.*块/.test(q)){
  const cap=n(/(\d+)个?寄存器/,before.split(/每个?线程/)[0]),each=n(/每个?线程(?:使用|用|占用|分配|需要)?(\d+)个?寄存器/);
  if(pos(cap,each,threads)&&threads<=1024&&/忽略.*粒度/.test(s)&&!/共享/.test(s))
   return emit(Math.floor(cap/(threads*each)),'寄存器上限','每块消耗 '+threads*each+' 个寄存器，总量除以每块用量再下取整。');
 }
 const capacity=maximum??Math.floor(maxThreads/width);
 if(!pos(capacity,width,threads)||width>128||threads>1024||capacity>256)return;
 const per=Math.ceil(threads/width);
 const resident=n(/同时驻留(?:了)?(\d+)个?(?:线程)?块/,after);
 const limits=[Math.floor(capacity/per)];
 const maxBlocks=n(/(\d+)个?(?:线程)?块/,before);
 if(pos(maxBlocks))limits.push(maxBlocks);
 if(maxThreads)limits.push(Math.floor(maxThreads/threads));
 if(/寄存器|共享|KiB/.test(s)){
  if(!/忽略|不考虑/.test(s))return;
  if(/寄存器/.test(s)){
   const cap=n(/(\d+)个?(?:32位)?寄存器/,before)??n(/寄存器(?:总量|数目|数量)(?:为|是|=|:)?(\d+)/,before),each=n(/每(?:个)?线程(?:用|使用|分配|需要|占用|含|有|消耗)?(\d+)个?(?:32位)?寄存器/,after);
   if(!pos(cap,each))return;
   limits.push(Math.floor(cap/(each*threads)));
  }
  if(/共享|KiB/.test(s)){
   const mem=v=>n(/(\d+)KiB(?:的)?共享(?:内存|存储)/i,v);
   if(!pos(mem(before),mem(after)))return;
   limits.push(Math.floor(mem(before)/mem(after)));
  }
 }else if(!resident&&!maxBlocks)return;
 if(resident&&resident>Math.min(...limits))return;
 const count=resident??Math.min(...limits);
 const why='每块 '+per+' 束，'+(resident?'给定驻留 '+resident+' 块':'按各项资源分别可放 '+limits.join('、')+' 块，取最小值')+'，活跃束 '+count*per+'，上限 '+capacity+'。';
 if(/占用率|occupancy/i.test(q))return emit(count*per/capacity,'理论驻留率',why,'ratio');
 if(/块/.test(q))return emit(count,'同时驻留块数',why);
}
function groups({s,q,n,emit,pos}){
 const size=n(/每(?:个)?(?:束|warp)(?:宽|最多|为|有|包含|含)?(\d+)个?线程/i)??n(/(?:束宽|warp宽)(?:度)?(?:为|=)?(\d+)/i);
 const total=n(/(\d+)个?(?:满员|满)(?:warp|束|线程束)/i);
 const a=s.match(/(?:分别有|各(?:束|组)有|分别为)(\d+(?:[,、]\d+)+)个?线程(?:走|去|进入)/);
 if(!pos(size,total)||!a||!/其余|其他|剩余/.test(s)||!/重组|重排|重新编组/.test(s)||/不允许|禁止|无法重组/.test(s)||!/发射|指令实例/.test(q))return;
 const count=a[1].split(/[,、]/).map(Number);
 if(count.length!==total||count.some(k=>k>size)||!/首条|第1条|1条/.test(s))return;
 const left=count.reduce((x,y)=>x+y),right=size*total-left;
 return emit(Math.ceil(left/size)+Math.ceil(right/size),'按 PC 重组','两条路径分别有 '+left+' 和 '+right+' 个线程，同一 PC 以 '+size+' 为组分别向上取整。');
}
function predicate({s,q,n,pos,emit,select,t}){
 const a=s.match(/(?:lane|通道|编号)(?:号)?(?:从|为|=)?(\d+)(?:到|至|~)(\d+)(?:活跃|有效|参与)/i)
   ||s.match(/(?:活跃|有效)(?:通道|线程)(?:仅为|只有|为|是)(?:lane|通道)(\d+)(?:到|至|~)(\d+)/i);
 const rule=s.match(/(?:lane|i|tid|threadIdx\.x)%(\d+)==(\d+)/i);
 if(!rule||!pos(+rule[1])||/&&|\|\||取反|逆序|从左/.test(s))return;
 if(a&&/仅|只有/.test(s)&&/线程数|几个|多少|通道数/.test(q)&&!/ballot|循环|for\(/i.test(s)){
  const lo=+a[1],hi=+a[2];
  if(lo>hi||hi>1023||/不含|不包括/.test(s))return;
  let count=0;
  for(let i=lo;i<=hi;i++)if(i%Number(rule[1])===+rule[2])count++;
  return emit(count,'活动通道筛选','在 ['+lo+', '+hi+'] 内，逐项检查编号模 '+rule[1]+' 等于 '+rule[2]+'。');
 }
 if(!/__ballot_sync\(0xffffffffu?,lane%\d+==\d+\)/i.test(s)||!/满warp|活跃|完整warp/i.test(s)||a||t.mode!=='multi')return;
 const ids=Array.from({length:32},(_,i)=>i).filter(i=>i%Number(rule[1])===+rule[2]);
 if(!ids.length)return;
 const mask=ids.reduce((m,k)=>m+2**k,0);
 return select(v=>{
  const x=v.replace(/\s+/g,'');
  if(/不|大于|小于|!=|不是|非/.test(x))return null;
  const m=x.match(/^(?:m|掩码)(?:的值)?(?:为|是|=|==)(0x[\da-f]+)$/i);
  if(m)return Number(m[1])===mask;
  const bit=x.match(/(?:最高|最低).*?(?:lane|通道)(\d+)$/i);
  if(bit)return (/最高/.test(x)?ids.at(-1):ids[0])===+bit[1];
  const k=x.match(/^(?:__popc\(m\)(?:为|是|==|=)(\d+)|m有(\d+)个置位)$/);
  return k?+(k[1]??k[2])===ids.length:null;
 },'投票掩码','逐通道检查谓词，置位编号为 '+ids.join('、')+'，掩码 0x'+mask.toString(16).padStart(8,'0')+'。');
}
function outdegree({s,q,n,pos,emit}){
 if(!/控制流图|CFG/i.test(s)||!/出度/.test(s)||!/几条边|边数|多少条.*边/.test(q))return;
 const list=s.match(/出度(?:依次|分别)为(\d+(?:[,、]\d+)+)(?=。|;|$)/);
 if(list&&!/其余|此外|部分|另外/.test(s)){
  const a=list[1].split(/[,、]/).map(Number);
  if(a.every(x=>x<=a.length))return emit(a.reduce((x,y)=>x+y),'有向图边数','每条边在起点计一次，故求各节点出度之和。');
 }
 const v=n(/(\d+)个?(?:基本块|节点|结点)/);
 const records=[...s.matchAll(/(\d+)个(?:节点|结点|基本块)?(?:的)?出度(?:为|等于|是|=)(\d+)/g)];
 const rest=n(/(?:剩余|其余|剩下)(?:节点|结点|基本块)?(?:的)?出度(?:为|是|=)(\d+)/);
 if(!pos(v)||!records.length||rest==null||records.length+1!==(s.match(/出度/g)||[]).length)return;
 const other=v-records.reduce((p,m)=>p+Number(m[1]),0);
 if(other<0||records.some(m=>+m[2]>=v)||rest>=v)return;
 const counts=records.map(m=>[+m[1],+m[2]]).concat([[other,rest]]);
 return emit(counts.reduce((x,[a,b])=>x+a*b,0),'出度求和','边数等于所有节点的出度之和，即 '+counts.map(v=>v.join('×')).join(' + ')+'。');
}
function matrix({s,q,n,pos,emit}){
 if(!/矩阵乘|矩阵积|矩阵相乘|A[×x*]B/.test(s)||/转置|多批|填充|尾块|补零|额外|稀疏|重复装入|偏置/.test(s))return;
 const dims=s.match(/(?:计算|产生|输出|矩阵积的?)(\d+)行[,、]?(\d+)列(?:的)?输出/);
 const ab=s.match(/A(?:的尺寸|大小)?(?:为|是|=)(\d+)[×x](\d+)[、,](?:矩阵)?B(?:的尺寸|大小)?(?:为|是|=)(\d+)[×x](\d+)/i)
  ||s.match(/(\d+)行(\d+)列的?矩阵乘(?:以)?(?:1个)?(\d+)行(\d+)列的?矩阵/);
 const k=n(/(?:公共维|归约长度|内积长度|归约维度)(?:为|是|=)?(\d+)/);
 if(dims&&pos(k,...dims.slice(1).map(Number))&&/每轮.*(?:子块|输入块).*各(?:读入|载入|读取|装入)1次/.test(s)&&/合计|累计|共|总/.test(q)&&/元素|标量/.test(q)&&!/字节/.test(q)){
  const rows=+dims[1],cols=+dims[2],rounds=n(/分(?:成|为)?(\d+)轮/);
  if(rounds&&k%rounds)return;
  return emit((rows+cols)*k,'输入块读取量','沿归约维累加，左、右输入分别读取 '+rows+'×'+k+' 和 '+k+'×'+cols+' 项。');
 }
 if(ab&&ab[2]===ab[3]&&pos(...ab.slice(1).map(Number))&&/乘加|浮点操作|FMA|FLOP/i.test(q)){
  const out=+ab[1]*Number(ab[4]),inner=+ab[2],factor=/FLOP|浮点操作/i.test(q)?2:1;
  if(factor===2&&!/(?:FMA|乘加)(?:计算|按|计为|计|算)2次?(?:浮点|FLOP)/i.test(s))return;
  if(/不计|不使用|分开|分别|独立乘法/.test(s))return;
  return emit(out*inner*factor,'矩阵乘运算量','输出 '+out+' 个元素，每个 '+inner+' 次乘加，每次计 '+factor+'。');
 }
}
function boundary({s,q,n,pos,emit,fn}){
 const dims=s.match(/(?:图像|图片|矩阵|数组)(?:大小|尺寸|分辨率)?(?:是|为|=)?(\d+)[×x](\d+)/)||s.match(/宽(?:为|=)?(\d+)[,、]?高(?:为|=)?(\d+)/);
 const block=s.match(/(\d+)[×x](\d+)(?:的)?(?:线程块|块)/);
 if(dims&&block&&/向上取整|最少|刚好覆盖/.test(s)&&/越界|有效|无效|失效/.test(q)&&!/每个?线程(?:处理|计算|对应|负责)(?:连续)?(?:[2-9]|\d{2,})(?:个|项|像素)|滑窗|卷积|步长/.test(s)){
  const [w,h]=dims.slice(1).map(Number),[a,b]=block.slice(1).map(Number);
  if(!pos(w,h,a,b)||a*b>1024)return;
  const padX=(a-w%a)%a,padY=(b-h%b)%b;
  const both=/同时|均越界|都越界/.test(q);
  const why='水平方向多出 '+padX+' 列，竖直方向多出 '+padY+' 行。';
  if(both&&/越界/.test(q))return emit(padX*padY,'两维交集',why+'两个方向都越界取交集。');
  const last=/右下|最后1个?块|末块/.test(q);
  const valid=last?(a-padX)*(b-padY):w*h,total=last?a*b:(w+padX)*(h+padY);
  if(!last&&!/整个|总共|全网格|所有块/.test(q))return;
  return emit(/无效|越界/.test(q)?total-valid:valid,'矩形边界',why+'所问范围有 '+total+' 个线程、'+valid+' 个有效位置。');
 }
 const code=s.match(/for\((?:int)?(\w+)=(\w+);\1<(\d+);\1\+=(\d+)\)/i);
 const runs=n(/(?:恰好|刚好|正好)(?:执行|运行|循环|迭代)?(\d+)(?:轮|次)/);
 const range=s.match(/([a-z])(?:是|为|=|从|取)0(?:至|到|~)(\d+)/i);
 if(code&&range&&range[1]===code[2]&&+code[4]===Number(range[2])+1&&pos(+code[3],+code[4])&&runs!=null&&/线程/.test(q)&&!/break|continue|return/.test(s)){
  const end=+code[3],step=+code[4];
  return emit(fn.iterations(step,end,runs),'网格步长迭代',end+' 除以 '+step+' 得商 '+Math.floor(end/step)+'，前 '+end%step+' 个线程额外迭代一轮。');
 }
}
function interval({s,q,n,pos,nat,emit}){
 if(!/线程/.test(s)||!/写入|写回|输出|有效|合法|通过|无效/.test(q)||!/从0起|从0开始|从0编号|从零起|由0起|起点为0|从[a-z]=0编号/.test(s))return;
 if(/或|\|\||跨步|取反|步长|循环|偏移|取模|%|取余|每块|2维|3维|跳过/.test(s)||(s.match(/&&|且/g)||[]).length!==1)return;
 const range=s.match(/([a-z])-(\d+)(>=|≥|>)0(?:并?且|&&)\1\+(\d+)(<=|≤|<)(\d+)/i);
 const count=n(/(?:发射|启动|分配|共计|共有)(\d+)个?线程/);
 if(!range||!pos(count)||!nat(+range[2],+range[4],+range[6])||(s.match(/[<>≤≥]/g)||[]).length!==2)return;
 const lo=+range[2]+Number(range[3]==='>'),hi=+range[6]-range[4]+Number(range[5]!=='<');
 const valid=Math.max(0,Math.min(count,hi)-lo);
 const why='合法下标范围 ['+lo+', '+hi+') 与实际发射范围 [0, '+count+') 相交，得到 '+valid+' 个线程。';
 if(/不写|无效|不满足|未写|不能写|越界/.test(q))return emit(count-valid,'区间外线程',why+' 用发射线程数减去合法数。');
 if(/有效|合法|写入|写回/.test(q))return emit(valid,'有效线程区间',why);
}
module.exports=[interval,occupancy,groups,predicate,outdegree,matrix,boundary];