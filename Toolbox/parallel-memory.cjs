'use strict';
// Interpret only bounded affine subscripts. A broadcast touches one word in its bank.
function affine(s){
 const hits=[...s.matchAll(/(?:\[|字(?:编号|地址)(?:为|是|=)?\(?|下标(?:为|是|=)\(?)(?:(\d+|[a-z])\*)?(lane(?:id)?|i|t|tid|threadIdx\.x)(?:\*(\d+|[a-z]))?(?:\+(\d+))?(?=\]|\)|[,。;]|$)/ig)];
 if(hits.length!==1)return;
 const [,a,,b,d]=hits[0];
 if(a&&b)return;
 const coefficient=a||b||'1';
 return {stride:Number(coefficient),name:/^[a-z]$/i.test(coefficient)?coefficient:null,bias:+(d||0)};
}
function lanes({n,s}){
 const range=s.match(/(?:lane|通道|编号|线程号|[it](?:取|为))(?:[a-z])?(?:为|从|=|取)?0(?:至|到|~|-)(\d+)/i);
 const w=n(/(?:warp|线程束|束)(?:的)?(?:宽度?|大小)(?:为|=|是)?(\d+)/i);
 const size=n(/(\d+)个?(?:连续编号的?)?(?:线程(?!块|束)|lane|通道)/i);
 if(range)return +range[1]+1;
 return size??w??(/(?:满|完整|整个|1个)(?:warp|线程束)/i.test(s)?32:undefined);
}
function bytes({s,n}){
 const unit=n(/每(?:个)?数组按(\d+)(?:B|字节)元素/)??n(/(?:每(?:个)?(?:元素|项|数据|字|值)|元素(?:大小|宽度)?)\s*(?:大小)?(?:占用?|长|为|是|=|:)?(\d+)(?:个)?(?:B|字节)/);
 const types={float:4,double:8,int:4,half:2,char:1};
 const sizes=new Set([...s.matchAll(/(float|double|half|int|char)(?!\d|[a-z])/gi)].map(m=>types[m[1].toLowerCase()]));
 if(unit!=null)sizes.add(unit);
 if(sizes.size===1)return [...sizes][0];
}
function bank(c){
 const {s,q,n,fn,emit,select,pos}=c;
 if(!/bank|存储体/i.test(s)||!/共享|shared/i.test(s)||/double|64位|half|多端口|双端口|分组访问|不连续|非连续|部分|8(?:B|字节)|原子|写入/i.test(s))return;
 const banks=n(/(\d+)个?(?:单端口)?(?:bank|存储体)/i,s.replace(/同1个(?:bank|存储体)/ig,'同一存储体'))??n(/(?:bank|存储体)(?:数|数量)(?:为|是|=)(\d+)/i);
 const size=lanes(c);
 if(!pos(size,banks)||size>1024||banks>1024||!/字编号|字地址|32位字|4B|4字节|1个字/.test(s))return;
 const tiled=s.match(/(?:字地址|字编号)(?:为|=)?(?:(\d+)\+)?(\d+)\*\(lane%(\d+)\)/i);
 if(tiled&&pos(+tiled[2],+tiled[3])&&/广播/.test(s)&&/轮|冲突度/.test(q)){
  const words=Math.min(+tiled[3],size);
  return emit(fn.degree(banks,words,+tiled[2]),'广播与存储体冲突','按相同字地址合并为 '+words+' 个请求，再将不同字按 '+banks+' 个存储体分组。');
 }
 const r=affine(s);
 const pitch=s.match(/(?:行跨度|行距|每行(?:占|含)|物理列数|行长|领先维度|pitch)(?:为|是|=)?(\d+)\+([a-z])/i);
 const col=/同(?:一|1)列|同列|按列读/.test(s)&&!/跨行步长|隔行|隔\d+行/.test(s);
 const d=x=>fn.degree(banks,size,x);
 if((pitch&&col)||r?.name){
  const value=n(/(\d+)路(?:bank)?冲突/i)??n(/冲突度(?:为|是|等于|=)(\d+)路/)??(/无冲突|无bank冲突|不发生冲突/i.test(q)?1:0);
  if(!pos(value)||/最小|最大|至少|至多|小于|大于|超过/.test(q))return;
  const base=pitch?+pitch[1]:0,values=[];
  return select(x=>{
   const m=x.match(/^(?:[a-z]\s*=\s*)?(\d+)$/i);
   if(!m||+m[1]>1e6)return null;
   const step=base+Number(m[1]);
   if(!step)return null;
   const result=d(step);values.push(step+'→'+result);
   return result===value;
  },'按冲突度反求步长',()=> '逐项计算实际步长与冲突度（步长→路数）为 '+values.join('、')+'。');
 }
 if(!pos(r?.stride)||!/几轮|几路|多少轮|几次|冲突度|冲突倍数|多少路|最少.*轮|轮数|几个bank|多少个bank/i.test(q))return;
 const degree=d(r.stride),distinct=new Set(Array.from({length:size},(_,i)=>(i*r.stride+r.bias)%banks)).size;
 const why='将 '+size+' 个字按字地址模 '+banks+' 分组，涉及 '+distinct+' 个 bank。最忙的 bank 内有 '+degree+' 个不同的字。';
 if(/几个bank|多少个bank/i.test(q))return emit(distinct,'访问存储体数',why);
 return emit(degree,'存储体串行轮数',why);
}
function globalMemory(c){
 const {s,q,n,fn,pos,nat,emit}=c;
 if(/共享|bank|shared|纹理|cache命中|掩码|部分线程|转置|多次|向量化|从高到低|反向|步长为?0(?!\d)/i.test(s))return;
 const data=s.match(/(\d+)个?线程(?:分别|各自|各)读取1个不同的(\d+)(?:字节|B)元素/);
 if(data&&/有效载荷/.test(q)&&/字节/.test(q)&&!/效率|传输量|浪费|扇区|比例/.test(q)&&pos(+data[1],+data[2]))
  return emit(data[1]*data[2],'有效载荷','不同元素数量乘以每个元素的字节数。','B');
 const b=bytes(c),l=lanes(c);
 if(!pos(b)||b>16)return;
 const r=affine(s);
 const step=n(/(?:地址|起点|起始位置)(?:按线程号)?(?:依次)?(?:相距|相差|相隔|之差为|间隔为|间距为)(\d+)(?:字节|B)/);
 const consecutive=/连续(?:读取|读|访问|的元素|元素|浮点|地址)|依次读取下标0到|下标(?:为)?0(?:到|至|~)\d+|相邻(?:字|元素)/.test(s);
 const stride=r?r.stride:n(/(?:步长|跨距)(?:是|为|=)?(\d+)(?:个)?(?:元素|项)/)??(consecutive?1:undefined);
 const distance=step??(stride*b);
 if(!pos(distance)||r?.name)return;
 if(/扇区|事务|缓存行|内存段|字节段|B段/i.test(s)){
  const unit=n(/(\d+)(?:字节|B)(?:的)?(?:扇区|段|缓存行|事务)/)??n(/(?:扇区|段|缓存行)(?:大小|宽度)?(?:是|为|=)(\d+)(?:B|字节)/);
  const off=n(/(?:偏移|之后|以内|后移|偏离|错开|向后|向后偏|起点后|多出)(?:了|为|=)?(\d+)(?:个)?(?:字节|B)/);
  const aligned=n(/(?:对齐到|按|按模|对齐至)(\d+)(?:B|字节)对齐?/);
  if(!pos(l,unit,stride)||l>1024||distance!==stride*b||distance<b||!/读|访问|加载/.test(s))return;
  if(off==null&&(!/对齐|扇区起点|边界开始/.test(s)||/未对齐|错位|不对齐|非对齐|偏移|错开/.test(s)||aligned&&aligned%unit))return;
  const start=off??0;
  if(!nat(start)||start>=unit)return;
  const sparse=s.match(/(?:仅有?|只有)(?:编号为)?lane(?:号|为|=)?(\d+(?:[、,]\d+)+)(?:的线程)?(?:读|访问)/i);
  if(/仅有?|只有|仅限|活跃|如果|条件|偶数|奇数/.test(s)&&!sparse)return;
  const ids=sparse?sparse[1].split(/[,、]/).map(Number):Array.from({length:l},(_,i)=>i);
  if(ids.some(i=>i>=l)||new Set(ids).size!==ids.length)return;
  const hits=fn.sectors(ids.map(i=>i*stride+(r?.bias||0)),b,unit,start);
  if(!hits)return;
  const why='按起点偏移 '+start+' B 逐线程枚举每个字节，触及 '+hits+' 个 '+unit+' B 段，实际请求 '+ids.length*b+' B。';
  if(/效率|利用率|比例|占比|有效.*率/.test(q))return emit(ids.length*b/(unit*hits),'有效载荷比例',why,'ratio');
  if(/扇区数|几(?:个|段|次)|多少(?:个|次)|数量/.test(q)&&!/多少字节|字节数/.test(q))return emit(hits,'访存扇区数',why);
  if(/传输|实际搬运/.test(q)&&/字节/.test(q))return emit(unit*hits,'扇区传输量',why,'B');
  return;
 }
 if(/相邻|紧邻|相继/.test(s)&&/相隔|间隔|间距|起始地址差|相差|地址差|起点距离/.test(q)&&!/首尾|首个.*末|最远/.test(q))
  return emit(distance,'相邻通道字节步长','元素大小 '+b+' B，按相邻通道的下标差计算起点距离。','B');
 if(!pos(l)||l>1024||!/首|第1|最小/.test(q)||!/末|最后|最大|最远/.test(q))return;
 const gap=(l-1)*distance;
 if(/跨度|含两端|包含.*空隙|末字节|含中间|末尾|含首尾|末项末|地址区间|共跨/.test(q)){
  if(/两.*起点|起始地址.*起始地址|不含末/.test(q))return;
  return emit(gap+b,'访存跨度',(l-1)+' 个起点间隔各 '+distance+' B，再加末项 '+b+' B。','B');
 }
 if(/起始地址|起点/.test(q)&&/间距|相差|差值|差多少/.test(q))return emit(gap,'首尾地址差',(l-1)+' 个间隔，每个 '+distance+' B。','B');
}
function sharedTiles(c){
 const {s,q,n,pos,emit}=c;
 if(!/缓冲|共享|shared/i.test(s)||!/字节|容量|空间|多少B/.test(q)||/对齐|局部|全局|每个线程|减少|节省/.test(q))return;
 const spans=[...s.matchAll(/(\d+)[×x](\d+)/ig)].map(m=>m.slice(1).map(Number));
 if(!spans.length||spans.length>2||!spans.flat().every(x=>pos(x)&&x<65536))return;
 if(spans.length===2&&!/矩阵|[AB].*[AB]/i.test(s))return;
 const b=bytes(c);
 const pad=n(/(?:额外|多|额外放|加|填充|补|增加|多放|padding)(?:添加|填充|放入|放|补|插入|增加|留|为)?(\d+)个?(?:float|元素|项|列|int|double)/i);
 if(!pos(b)||/padding|填充|补齐|多放|额外|加一列/i.test(s)&&(pad==null||!/每(?:一|1)?行|行末|额外.*列/.test(s)))return;
 if(/仅对|只对|只给|仅给|分别填充/.test(s))return;
 const copies=n(/(?:同时)?(?:分配|保留|存放|使用)(\d+)个(?:大小)?(?:完全)?相同的?\d+[×x]\d+(?:的)?共享数组/);
 if(copies!=null&&(!pos(copies)||spans.length!==1||/双缓冲|每个数组.*多少|单个数组|2套|3套|1套/.test(q)||!/合计|总计|共占/.test(q)))return;
 const buffers=copies??(/双缓冲|2套(?:缓冲|同时)|pingpong/i.test(s)?2:/三缓冲|3套缓冲/.test(s)?3:1);
 const words=spans.reduce((v,[x,y])=>v+x*(y+(pad??0)),0);
 if(!Number.isSafeInteger(words*buffers*b))return;
 return emit(words*buffers*b,'分块共享存储',spans.map(([x,y])=>x+'×(' +y+'+'+(pad??0)+')').join(' + ')+' = '+words+' 项每套。共 '+buffers+' 套，每项 '+b+' B。','B');
}
function halo({s,q,pos,emit}){
 const tile=s.match(/(\d+)行(?:和|、|,)?(\d+)列(?:的)?输出/);
 const edge=s.match(/(?:四边|4边|每边|四周)(?:各|均)?(?:需|需要|增加|补)?(\d+)层(?:的)?halo/i);
 if(!tile||!edge||!pos(+tile[1],+tile[2],+edge[1])||!/含角|连同.*角|完整输入矩形|包括.*角/.test(s)||!/元素/.test(q)||/字节|不含|不包括|额外|增加多少|步长|间隙|边界块/.test(s))return;
 const h=+tile[1]+2*edge[1],w=+tile[2]+2*edge[1];
 return emit(h*w,'含角光环区','每轴两端各增加 '+edge[1]+' 层，输入矩形为 '+h+' 行 '+w+' 列。');
}
module.exports=[halo,bank,globalMemory,sharedTiles];
