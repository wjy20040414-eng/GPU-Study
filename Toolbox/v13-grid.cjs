'use strict';
const {split}=require('./paper.cjs');
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\x60]/g,'')
 .replace(/×|(?<=\d)x(?=\d)/g,'*').replace(/−/g,'-').replace(/、/g,',');
const valid=(...vs)=>vs.every(v=>Number.isSafeInteger(v)&&v>0&&v<=2147483647);
const number=s=>s==='两'?2:/^[一二三四五六七八九]$/.test(s)?'零一二三四五六七八九'.indexOf(s):Number(s);
// Account for every number before computing, so an unknown parameter cannot be silently ignored.
function quantities(s){
 let rest=s;
 return {
   one(rx){
    const matches=[...rest.matchAll(rx)];
    if(matches.length!==1)return [];
    const m=matches[0];
    rest=rest.slice(0,m.index)+'#'+rest.slice(m.index+m[0].length);
    return m.slice(1).filter(x=>x!==undefined);
   },
   complete:()=>!/\d/.test(rest)
 };
}
function choose(q,kind,value,explanation,unit){
 if(!Number.isSafeInteger(value)||value<0)return null;
 const parse=o=>{
   if(unit==='bank'&&/^(?:无|没有|不存在)(?:bank)?冲突$/.test(o))return 1;
   if(unit==='bytes'){
     const m=o.match(/^(\d+(?:\.\d+)?)(kib|b|字节)?$/);
     return m?+m[1]*(m[2]==='kib'?1024:1):NaN;
   }
   const suffix={threads:'(?:个|条)?(?:线程)?',blocks:'个?(?:线程块|块|block)?',bank:'(?:路(?:bank)?(?:冲突)?|个?(?:不同)?字(?:地址)?|个)?',pixels:'个?(?:输入)?(?:点|元素|像素|像素点)?',segments:'个?(?:段|扇区|区段|内存段|事务)?',rounds:'轮?',plain:'个?',writes:'次?',items:'个?(?:不同)?(?:元素|下标|位置)?'}[unit];
   return +o.match(new RegExp('^(\\d+)'+suffix+'$'))?.[1];
 };
 const values=q.opts.map(parse);
 if(!values.every(Number.isSafeInteger)||new Set(values).size!==values.length)return null;
 const i=values.indexOf(value);
 return i<0?null:{choice:q.keys[i],kind,explanation};
}
function launch(q){
 const s=q.s;
 if(/有效|越界|无效|可用|活跃|边界|不|仅|第|一层|一个(?:线程块|block)|每个?(?:线程块|块|block)|最[大小]|warp|区域|线程束|驻留|空闲|同时|资源|工作|层数|多个网格|两次/.test(s))return null;
 const d=quantities(s);
 const g=d.one(/(?:dim3)?grid(?:dim)?(?:为|是|=|:)?(?:dim3)?\((\d+),(\d+)(?:,(\d+))?\)/g).map(Number);
 const b=d.one(/(?:dim3)?block(?:dim)?(?:为|是|=|:)?(?:dim3)?\((\d+),(\d+)(?:,(\d+))?\)/g).map(Number);
 if(!g.length||!b.length||!d.complete()||!valid(...g,...b))return null;
 const blocks=g.reduce((a,v)=>a*v,1),per=b.reduce((a,v)=>a*v,1);
 if(!Number.isSafeInteger(blocks)||per>1024||(b[2]||1)>64||g.slice(1).some(n=>n>65535))return null;
 const ask=s.split(/[。;?]/).filter(Boolean).at(-1)||'';
 if(!/整个|总|共|全部/.test(ask))return null;
 const group=/(?:几|多少)个?(?:线程块|block)|块数(?:是|为)?多少/.test(ask);
 if(!group&&!/(?:几|多少)(?:个|条)?线程(?!块)|线程总数(?:是|为)?多少/.test(ask))return null;
 const proof=g.join('×')+'='+blocks+' 个块，每块 '+b.join('×')+'='+per+' 个线程。';
 return group?choose(q,'launch-blocks',blocks,proof,'blocks'):
   choose(q,'launch-all',blocks*per,proof+'共 '+(blocks*per)+' 个线程。','threads');
}
function coverage(q){
 let s=q.s.replace(/(?<![\da-z])(?:1d|2d)(?![a-z])/g,'');
 // Cover one item per thread, with both axes rounded up independently.
 if(!/上取整|上整|最小(?:的)?(?:二维|一维)?(?:网格|grid)|最少的?(?:block|线程块|块)|恰好覆盖|刚好覆盖/.test(s)||
   /每行|每列|跨|步长|向下|最大公|倍数|倍线程|一组线程|最少的?[两二三四]|转置|列优先|x对应行|y对应列|三维|额外(?:的)?块|交换|平铺|循环|连续处理|每个?线程[^\d,。;]*[两二三四五六七八九多]个|warp|共享|填充|卷积|边框|映射到同一|逆序|偏移|奇数|偶数|分别有|除外|除去|某个块/.test(s))return null;
 const item=/(?:每(?:个|条)?|一个|一条|一)线程(?:只|仅|恰好|正好)?(?:管|处理|负责|映射到|对应|覆盖|计算|写入)(?:一|1)个?(?:像素|位置|元素|项|点|输出)|(?:每个?|一个|一)(?:像素|位置|元素|项|点)(?:由|对应|分配给)(?:一|1)(?:条|个)?线程/;
 if(!item.test(s))return null;
 s=s.replace(item,'#');
 const dims=quantities(s);
 let [bx,by]=dims.one(/(?:线程块|block(?:dim)?)(?:的)?(?:形状|大小|配置|维度|尺寸)?(?:为|取|=|是|:)?(?:dim3)?\((\d+),(\d+)(?:,1)?\)|(?:线程块|block(?:dim)?)(?:的)?(?:形状|大小|配置|维度|尺寸)?(?:为|取|=|是|:)?(\d+)\*(\d+)|(\d+)\*(\d+)的?(?:线程块|block)/g).map(Number);
 let w,h;
 if(bx){
  [w,h]=dims.one(/(?:宽\*高|宽高|宽,高)(?:\))?(?:分别)?(?:为|是|=|:)?\(?(\d+)[*,](\d+)/g).map(Number);
  if(!w){
   [w]=dims.one(/(?:宽度?|列数)(?:为|是|=|:)?(\d+)|(\d+)列/g).map(Number);
   [h]=dims.one(/(?:高度?|行数)(?:为|是|=|:)?(\d+)|(\d+)行/g).map(Number);
  }
 }else{
  [bx]=dims.one(/(?:每个?)?(?:线程块|block)(?:内|中)?(?:含|有|包含|设置|使用)?(\d+)(?:条|个)?线程|(?:blockdim\.x|(?:线程块|block)(?:的)?(?:大小|尺寸|长度))(?:为|是|=|:)?(\d+)/g).map(Number);
  [w]=dims.one(/(?:长度|元素数|(?<![a-z])n)(?:为|是|=|:)?(\d+)|(\d+)个?(?:元素|项|数据点|像素)/g).map(Number);
  if(/二维|行数|列数/.test(s))return null;
  by=h=1;
 }
 if(!valid(w,h,bx,by)||!dims.complete()||bx*by>1024)return null;
 const gx=Math.ceil(w/bx),gy=Math.ceil(h/by),blocks=gx*gy,n=blocks*bx*by;
 if(!Number.isSafeInteger(n))return null;
 const goal=s.split(/[。;?]/).filter(Boolean).at(-1)||'';
 if(/同时越界|均越界|都越界|最右一列|下方一行|左边|最左|上方|最上|左上|右上|左下|第一(?:行|列|块)|边缘块|角落|最后一(?:行|列)|最右侧|最下侧|部分越界|全(?:部)?越界|倒数|最右边|块编号|最底|以外|每个?(?:block|块|线程块)(?:中|里|内)?(?:有)?多少|只统|只算|仅|最低|剩下/.test(s))return null;
 const tail=/最?右下(?:方|角|端)?|尾块|末块|最后(?:一|这|那)(?:个)?(?:线程块|block|块)|末尾的?(?:线程块|block|块)/.test(s);
 if(tail&&/整个(?:grid|网格)|全网格/.test(s))return null;
 const why='网格为 ⌈'+w+'/'+bx+'⌉×⌈'+h+'/'+by+'⌉='+gx+'×'+gy+'，共 '+blocks+' 块。';
 if(!tail&&/(?:几|多少)个?(?:block|线程块|块)|(?:块数|block数量|线程块数量)(?:是|为)?多少/.test(goal)){
   if(/无效|越界|超出|有效|空闲|空块|边界块|合法|至少|包含|完全|部分|坐标/.test(goal))return null;
   return choose(q,'cover-blocks',blocks,why,'blocks');
 }
 if(!/(?:几|多少)(?:个|条)?(?:已(?:启动|分配)的?)?(?:多余|有效|无效|合法|越界|活跃|空闲)?线程(?!块)|线程(?:总数|数量|数|个数)?(?:是|为|有)?(?:几|多少)/.test(goal))return null;
 const yes=/有效|合法|对应真实|通过边界检查|界内|不越界|未越界|不会越界|实际(?:参与|执行|工作|写入)|能写入|在范围内/.test(goal);
 const no=/越界|无效|不合法|多余|范围外|超出|没有工作|不执行|不通过|闲置|空闲|被屏蔽/.test(goal.replace(/未越界|不越界|不会越界/g,''));
 if(yes&&no)return null;
 if(!yes&&!no){
  if(tail||!/启动|发射|分配|线程总数/.test(goal)||/实际工作|参与|仅|只|没有|不|剩余|边界|活跃/.test(goal))return null;
  return choose(q,'cover-threads',n,why+'共启动 '+blocks+'×'+(bx*by)+'='+n+' 个线程。','threads');
 }
 const x=tail?(w-1)%bx+1:w,y=tail?(h-1)%by+1:h;
 const all=tail?bx*by:n,ok=x*y;
 return choose(q,'cover-edge',no?all-ok:ok,why+(tail?'最后一块':'全网格')+'有效 '+x+'×'+y+'='+ok+' 个线程。'+(no?'无效 '+all+'−'+ok+'='+(all-ok)+'。':''),'threads');
}
function padded(q){
 const {s}=q;
 if(!/共享|shared/.test(s)||!/字节|容量|占用/.test(s)||/另|总共用到|相同|每个?sm|双缓冲|多份|多个|两块|两个|两份|额外分配|寄存器|对齐|偏移|行距|每行占|每列|原来占|之前占|单位为kib/.test(s))return null;
 const dims=quantities(s);
 const [type,r,c,d]=dims.one(/(float|int|double|half)[a-z_][a-z_0-9]*\[(\d+)\]\[(\d+)\+(\d+)\]/g);
 const bytes={float:4,int:4,double:8,half:2}[type];
 if(!bytes||!valid(+r,+c,+d)||!dims.complete()||/\*|[><]|多大空间.*和/.test(s))return null;
 const count=s.match(/(?:最后|填充|追加|补)(?:的)?([一二两三四五六七八九])列/)?.[1];
 if(count&&number(count)!==+d)return null;
 const delta=/额外占|多占|增加了|增加多少|浪费|多用/.test(s);
 if(!delta&&(!/共占|总共|总字节|实际|共需|总容量|占用|总大小/.test(s)||/相对于|不含|未填充|不计|不考虑|原始|原来|单独|去掉|除去/.test(s)))return null;
 const width=delta?+d:+c + +d,n=r*width*bytes;
 return choose(q,'pitch-size',n,(delta?'仅额外填充的列':'完整数组')+'占 '+r+'×'+width+'×'+bytes+'='+n+' 字节。','bytes');
}
function halo(q){
 const {s}=q;
 if(!/halo|光环|晕圈/.test(s)||!/内部|不越界/.test(s)||!/一次|去重|不同/.test(s)||
    /空洞|稀疏|十字|分离|通道|字节|卷积层|膨胀|跨步|逐行|共享边|每线程|每个?输出(?:像素|点)|重复|单侧|上边|左边|右边|下边|仅一|一边|角点|不含|未含|去掉/.test(s.replace(/无空洞|单通道/g,'')))return null;
 const dims=quantities(s);
 const [stride]=dims.one(/(?:步长|步幅|stride)(?:为|是|=|:)?(\d+)/g);
 const [w,h]=dims.one(/(\d+)\*(\d+)个?(?:连续的?)?输出|输出(?:区域|分块|块|tile)(?:大小|尺寸)?(?:为|是|=|:)?(\d+)\*(\d+)/g).map(Number);
 const [r]=dims.one(/半径(?:r)?(?:为|是|=|:)?(\d+)|(?:四边|四周|每边)(?:各|均)?(?:增加|扩展|需要|多读)(\d+)(?:层|圈)/g).map(Number);
 if(stride!=='1'||!valid(w,h,r)||!dims.complete()||!/正方形|方形|四边|四周|每边/.test(s))return null;
 const extra=/只计halo|仅(?:计算|算|指|计)?halo|额外(?:需|要|加载|读取)|halo区(?:域)?(?:共|有)/.test(s);
 if(!extra&&!/计入|包含|连同|总计|一共|总共|含halo/.test(s))return null;
 if(!/(?:几|多少)个?(?:不同的?)?输入(?:点|元素|像素)/.test(s))return null;
 const x=w+2*r,y=h+2*r;
 if(!Number.isSafeInteger(x*y))return null;
 return choose(q,'halo-region',x*y-(extra?w*h:0),'完整输入为 '+x+'×'+y+'='+x*y+'。'+(extra?'扣除中心 '+w+'×'+h+'，余 '+(x*y-w*h)+'。':''),'pixels');
}
function bank(q){
 const {s}=q;
 if(!/bank/.test(s)||!/完整(?:的)?warp|整个warp/.test(s)||!/冲突度(?:为|是)?多少|(?:多少|几)路(?:bank)?冲突/.test(s)||
   /仅|部分|奇数|偶数|半个?|非完整|不完整|分组|掩码|广播|异或|双端口|多端口|最大步长|填充量|消除|如何|写入|无效|越界|列主序|两次/.test(s))return null;
 const dims=quantities(s);
 const [banks]=dims.one(/(\d+)(?:个|-)?bank/g).map(Number);
 const [width]=dims.one(/bank(?:的)?(?:宽度?|大小)(?:为|是|=|:)?(\d+)(?:字节|b)/g).map(Number);
 if(!valid(banks)||banks>256||width!==4||!/float|int/.test(s)||/double|half|float[234]|int[234]/.test(s))return null;
 const [name,rows,cols,plus]=dims.one(/(?:float|int)([a-z_]\w*)\[(\d+)\]\[(\d+)(?:\+(\d+))?\]/g);
 let pitch;
 if(name){
   const [a,col]=dims.one(/lane([a-z])(?:读取?|访问)[a-z_]\w*\[\1\]\[(\d+)\]/g);
   if(!a||!s.includes(name+'['+a+']['+col+']')||!valid(+rows,+cols)||+rows<32||!/按行存|行主序|按行排/.test(s))return null;
   pitch=+cols+Number(plus||0);
   if(+col>=pitch||!Number.isSafeInteger(+col))return null;
 }else{
   const [v]=dims.one(/(?:lane|线程)([a-z])(?:同时|分别|各自|都)?(?:读|访问)/g);
   const [expr]=dims.one(/\[([a-z\d+*]+)\]/g);
   if(!v||!expr||!s.includes('lane'+v)&&!s.includes(v+'是lane编号'))return null;
   const m=expr.match(/^(\d+)\*([a-z])(?:\+\d+)?$|^([a-z])\*(\d+)(?:\+\d+)?$/);
   if(!m||(m[2]||m[3])!==v)return null;
   pitch=Number(m[1]||m[4]);
 }
 if(!valid(pitch)||!dims.complete())return null;
 const load=Array(banks).fill(0);
 for(let i=0;i<32;i++)load[i*pitch%banks]++;
 const worst=Math.max(...load);
 return choose(q,'bank-pitch-ways',worst,'相邻 lane 的下标相隔 '+pitch+' 个字。以 '+banks+' 取模统计 32 个不同字，最拥挤的 bank 收到 '+worst+' 个请求。','bank');
}

// Parse only the small integer language needed for array indices and guards.
// Unknown identifiers, unsigned wrapping, overflow and division by zero cause abstention.
const fail=Symbol('unsupported');
function check(ok){if(!ok)throw fail}
function bounded(x){check(Number.isSafeInteger(x)&&Math.abs(x)<=2147483647);return x}
const prec={'||':1,'&&':2,'==':3,'!=':3,'<':4,'<=':4,'>':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
function arithmetic(op,x,y){
 switch(op){
  case '+':return bounded(x+y);
  case '-':return bounded(x-y);
  case '*':return bounded(x*y);
  case '/':return bounded(Math.trunc(x/y));
  case '%':return bounded(x%y);
  case '<':return +(x<y);
  case '>':return +(x>y);
  case '<=':return +(x<=y);
  case '>=':return +(x>=y);
  case '==':return +(x===y);
  case '!=':return +(x!==y);
  case '&&':return +(!!x&&!!y);
  case '||':return +(!!x||!!y);
  default:throw fail;
 }
}
function integerExpr(src,names,guard=false){
 const tokens=src.match(/[a-z_]\w*(?:\.[xyz])?|\d+|&&|\|\||==|!=|<=|>=|[<>()+*/%\-]/g);
 check(tokens&&tokens.length<=48&&tokens.join('')===src);
 let pos=0;
 function parse(min){
  const t=tokens[pos++];
  let fn;
  if(t==='('){fn=parse(1);check(tokens[pos++]===')')}
  else if(/^(?:0|[1-9]\d*)$/.test(t)){const c=bounded(+t);fn=()=>c}
  else {check(names.includes(t));fn=env=>bounded(env[t])}
  while(prec[tokens[pos]]>=min){
   const op=tokens[pos++],priority=prec[op];
   check(guard||priority>4);
   const left=fn,right=parse(priority+1);
   fn=env=>arithmetic(op,left(env),right(env));
  }
  return fn;
 }
 const fn=parse(1);
 check(pos===tokens.length);
 return fn;
}
function tuple(q,kind,a,b,why){
 const pairs=q.opts.map(v=>v.match(/^\(?(\d+)(?:个|路)?(?:,|和|与|及)(\d+)个?\)?$/));
 check(pairs.every(Boolean));
 const hits=q.keys.filter((k,i)=>+pairs[i][1]===a&&+pairs[i][2]===b);
 return hits.length===1?{kind,choice:hits[0],explanation:why}:null;
}
function rectWindow(q){
 const {s}=q;
 if(!/内部|不越界/.test(s)||!/不同|去重|一次/.test(s)||
   /边缘块|图像边缘|边界|填充|跨步|分离|稀疏|角点|十字|通道|空洞|膨胀|奇数|偶数|重叠率|字节|单侧|每个?输出(?:点|像素)|边界外|部分|左右两侧|上下两侧/.test(s.replace(/单通道|无空洞/g,'')))return null;
 const d=quantities(s);
 const [step]=d.one(/(?:步长|步幅|stride)(?:均)?(?:为|等于|是|=|:)?(一|\d+)|(?:每次|每步)(?:平移|移动|滑动)(一|\d+)个?(?:像素|点)/g);
 const [kw]=d.one(/宽(?:度)?(?:为|等于|=|:)?(\d+)/g).map(Number);
 const [kh]=d.one(/高(?:度)?(?:为|等于|=|:)?(\d+)/g).map(Number);
 const [w]=d.one(/(\d+)列/g).map(Number),[h]=d.one(/(\d+)行/g).map(Number);
 if(number(step)!==1||!valid(w,h,kw,kh)||!d.complete())return null;
 // Do not interchange output/footprint or implicitly assume the order of unlabeled dimensions.
 if(!/(?:宽(?:度)?|高(?:度)?)[^。;]{0,16}(?:矩形窗口|滤波窗口|卷积核)|(?:矩形窗口|滤波窗口|卷积核)[^。;]{0,7}(?:宽(?:度)?|高(?:度)?)/.test(s)||
    !/(?:行|列)的?输出|输出[^。;]{0,10}\d+(?:列|行)/.test(s))return null;
 if(!/(?:多少|几)个?(?:不同的?)?(?:输入|外缘|边沿|halo)(?:元素|像素|点)?/.test(s))return null;
 const extra=/(?:几|多少)个?(?:外缘|边沿|halo)|额外(?:需|要|读|加载)|除.*(?:之外|外),还/.test(s);
 if(!extra&&!/总共|一共|共需|共读|计入|包含|含halo/.test(s))return null;
 const x=w+kw-1,y=h+kh-1;
 check(Number.isSafeInteger(x*y));
 const proof='步长为 1，宽方向覆盖 '+w+'+'+kw+'−1='+x+'，高方向覆盖 '+h+'+'+kh+'−1='+y+'，共 '+x*y+' 个位置。';
 return choose(q,'window-footprint',x*y-(extra?w*h:0),proof+(extra?'扣除中心 '+w*h+' 个，外缘为 '+(x*y-w*h)+' 个。':''),'pixels');
}
function laneCount(d,s){
 const [lo,hi]=d.one(/(?:lane|线程编号[a-z])(?:号|编号)?(?:的)?(?:取值|取|为|从|=|范围为|取值为)?(\d+)(?:~|\.\.|至|到|-)(\d+)/g).map(Number);
 const [width]=d.one(/(?:warp|线程束)(?:共有|有|宽度为|大小为|为|长为|的|包含|含|中)?(\d+)个?(?:线程(?!块)|通道|lane)|(\d+)个?线程(?:的)?(?:warp|束)/g).map(Number);
 const [start]=d.one(/lane(?:号|编号)?从(\d+)开始/g).map(Number);
 check(lo===undefined||lo===0&&hi===31);
 check(width===undefined||width===32);
 check(start===undefined||start===0);
 check(lo===0||width===32||/完整(?:的)?(?:warp|线程束)|整个(?:warp|线程束)/.test(s));
}
function wordSize(d,s){
 const types=[...new Set(s.match(/(?:float|int|double|half)(?!\d)/g))];
 check(types.length<=1&&!/(?:float|int|double|half)\d/.test(s));
 const size={float:4,int:4,double:8,half:2}[types[0]];
 const [n]=d.one(/(?:元素|float|double|half|int)(?:的)?(?:大小|长度)?(?:占用?|是|为|=|:)?(?:一个)?(\d+)(?:字节|b)/g).map(Number);
 check(!size||n===undefined||n===size);
 const bytes=n??size;
 check([1,2,4,8,16].includes(bytes));
 return bytes;
}
function laneOffsets(expr,s){
 const alias=s.match(/(?:lane|通道)([a-z])(?:读|访问)/)?.[1]||s.match(/([a-z])(?:为|是)lane编号/)?.[1]||s.match(/线程编号([a-z])从0(?:到|至|~)31/)?.[1];
 const fn=integerExpr(expr,alias?['lane',alias]:['lane']);
 const indices=Array.from({length:32},(_,lane)=>fn(alias?{lane,[alias]:lane}:{lane}));
 check(indices.every(i=>i>=0));
 return indices;
}
function pitchedRows(q){
 const {s}=q;
 if(!/按行(?:连续)?存|行主序/.test(s)||!/相邻(?:的)?(?:通道|lane|线程)/.test(s)||
   !/地址(?:之间)?(?:相差|之差|间隔|差值|差)(?:是|为|等于)?(?:几|多少)字节/.test(s)||
   /列主序|按列存|转置|额外对齐|首尾|越界|循环|未对齐|跳过|最后一行|偏移量/.test(s))return null;
 const d=quantities(s);
 const [width]=d.one(/每行(?:共有|有|含有?|包含|存放)(\d+)个?(?:有效)?元素|每行(?:有效)?元素数为(\d+)/g).map(Number);
 const [pad]=d.one(/(?:行尾|每行)(?:再|还|额外)?(?:补|填充|增加|补齐)(\d+)个?元素/g).map(Number);
 const b=wordSize(d,s);
 const [er,ec]=d.one(/第?([a-z\d*+()]+)行,?第?([a-z\d*+()]+)列/g);
 if(!er||!ec||!valid(width)||pad===undefined||!d.complete()||!s.includes('lane'))return null;
 const rows=laneOffsets(er,s),cols=laneOffsets(ec,s);
 check(cols.every(c=>c<width));
 const addr=rows.map((r,i)=>bounded(r*(width+pad)+cols[i]));
 const gap=addr[1]-addr[0];
 check(addr.slice(1).every((v,i)=>v-addr[i]===gap));
 const bytes=Math.abs(gap)*b;
 return choose(q,'pitch-address-delta',bytes,'行距为 '+width+'+'+pad+'='+ (width+pad)+' 个元素。将行号乘行距加列号，相邻下标相差 '+Math.abs(gap)+'，即 '+bytes+' 字节。','bytes');
}
function laneMemory(q){
 const {s}=q;
 if(!/(?:lane|通道|线程束|线程编号[a-z]从0(?:到|至|~)31)/.test(s)||!/读取?|访问|加载/.test(s)||
 /仅|部分|有些|少数|半个|半束|奇数|偶数|掩码|异或|轮转偏移|活跃|提前退出|退出|不完整|非完整|前一半|条件分支|不对齐|未对齐|偏移量|起始偏移|未激活|不参与|无效|写入|双端口|多端口|分组服务|列主序|按列存|另有|二次读取|多条指令/.test(s))return null;
 const d=quantities(s);
 laneCount(d,s);
 const shared=/存储体|bank/.test(s);
 const bytes=wordSize(d,s);
 if(shared)return countBanks(q,d,bytes);
 const [align]=d.one(/(?:首地址|起始地址|基地?址|首址)(?:按|以|对齐到|对齐至|是|为)?(\d+)(?:字节|b)(?:对齐)?/g).map(Number);
 const [unit]=d.one(/(\d+)(?:字节|b)(?:的)?(?:对齐的?)?(?:段|扇区|内存段|区段|事务)/g).map(Number);
 const [sub]=d.one(/\[([a-z\d()*+%/]+)\]/g);
 if(!sub||!d.complete()||!valid(unit,align)||align%unit||unit>4096||
    !/(?:首地址|起始地址|基地?址|首址)(?:按|以|是|为)?(?:\d+(?:字节|b)对齐|对齐(?:到|至))/.test(s)||
    /非对齐|共享|命中率|已命中|拆分|浪费|额外|两倍|总线|不占|取最大|不合并/.test(s))return null;
 const elems=laneOffsets(sub,s),segments=new Set();
 for(const i of elems){
  for(let j=0;j<bytes;j++)segments.add(Math.floor((i*bytes+j)/unit));
 }
 const actual=segments.size*unit,need=elems.length*bytes;
 const proof='对每个 lane 的首、尾字节分别求所在的 '+unit+' 字节段，将段编号去重后共 '+segments.size+' 段，取回 '+actual+' 字节。';
 if(/(?:多少|几)个?(?:不同的?)?(?:段|扇区|内存段|区段|事务)|(?:扇区|段)数(?:为|是)?多少/.test(s))
   return choose(q,'sector-distinct',segments.size,proof,'segments');
 if(/(?:所需|有效|利用)[^。?]{0,20}(?:占|除以)[^。?]{0,24}(?:比例|百分比)|(?:利用率|效率)(?:为|是)?(?:几|多少)/.test(s)){
  if(new Set(elems).size!==elems.length)return null;
  const pairs=q.opts.map(o=>{
   const ratio=o.match(/^(\d+)\/(\d+)$/);
   if(ratio)return [+ratio[1],+ratio[2]];
   const percent=o.match(/^(\d+)(?:\.(\d{1,4}))?%$/);
   return percent?[+(percent[1]+(percent[2]||'')),100*10**(percent[2]||'').length]:null;
  });
  if(!pairs.every(p=>p&&p.every(Number.isSafeInteger)&&p[1]>0&&p[0]<=p[1]))return null;
  const hits=q.keys.filter((k,i)=>pairs[i][0]*actual===pairs[i][1]*need);
  return hits.length===1?{kind:'sector-util',choice:hits[0],explanation:proof+'有效载荷为 '+need+' 字节，占比 '+need+'/'+actual+'。'}:null;
 }
 if(/(?:实际|一共|总共)(?:取回|传输|读取?|加载)了?(?:多少|几)字节/.test(s))
  return choose(q,'sector-traffic',actual,proof,'bytes');
 return null;
}
function countBanks(q,d,bytes){
 const {s}=q;
 const [banks]=d.one(/(\d+)(?:个|-)?(?:存储体|bank)/g).map(Number);
 const [width]=d.one(/(?:bank|存储体|#),?(?:的)?(?:宽度?|大小)(?:均|都)?(?:为|是|=|:)?(\d+)(?:字节|b)|(\d+)(?:字节|b)(?:的)?字(?:按字)?(?:循环|轮转|交错)/g).map(Number);
 if(!valid(banks)||banks>128||/禁止广播|不(?:能|可|允许|支持)广播|无广播|不按|合并写|按列连续/.test(s))return null;
 if((width??(/(?:存储体|bank)按字循环/.test(s)?bytes:0))!==bytes)return null;
 const [name,height,cols,more]=d.one(/([a-z_]\w*)\[(\d+)\]\[(\d+)(?:\+([a-z]|\d+))?\]/g);
 const [access,expr,ec]=d.one(/([a-z_]\w*)\[([a-z\d()*+%/]+)\](?:\[([a-z\d()*+%/]+)\])?/g);
 if(!access||!expr||!d.complete()||!!name!==!!ec)return null;
 // Remove a type prefix merged by whitespace normalization, but never merge unrelated arrays.
 if(name&&!(name===access||name.endsWith('float'+access)||name.endsWith('int'+access)||name.endsWith('double'+access)))return null;
 if(name&&(!valid(+height,+cols)||!/按行(?:连续)?存|行主序|按行排/.test(s)))return null;
 const rows=laneOffsets(expr,s),col=ec?laneOffsets(ec,s):null;
 if(name&&(rows.some(v=>v>=+height)||col.some(v=>v>=+cols)))return null;
 const variable=more&&/^[a-z]$/.test(more);
 const pitch=Number(cols||1)+(variable?0:Number(more||0));
 function count(add){
   const words=new Set(rows.map((v,i)=>bounded(v*(pitch+add)+(col?.[i]||0))));
   if(words.size<rows.length&&!/广播|同(?:一|字)?地址[^。]{0,9}只计一次|同一(?:个)?字[^。]{0,9}只计一次/.test(s))throw fail;
   const buckets=new Array(banks).fill(0);
   for(const word of words)buckets[word%banks]++;
   return {max:Math.max(...buckets),unique:words.size};
 }
 if(variable){
  if(!new RegExp(more+'(?:为|是|取)(?:非负整数|大于等于0的整数)').test(s)||
     !/最小|最低|最少/.test(s)||!/冲突/.test(s))return null;
  let best=Infinity,extra=0;
  // Bank assignment repeats every bank count. Check one full period in ascending order.
  for(let offset=0;offset<banks;offset++){
   const {max}=count(offset);
   if(max<best){best=max;extra=offset}
  }
  const why='逐个枚举 '+more+'=0…'+(banks-1)+'，按行距和列号计算不同字地址，再模 '+banks+'。最小冲突度为 '+best+'，第一次出现在 '+more+'='+extra+'。';
  if(new RegExp('(?:最低|最小)(?:的)?冲突度[^。?]*最小(?:的)?'+more).test(s))
   return tuple(q,'bank-padding-pair',best,extra,why);
  if(best===1&&/无冲突|消除冲突|没有冲突/.test(s)&&s.includes(more))return choose(q,'bank-min-pad',extra,why,'plain');
  return null;
 }
 const {max,unique}=count(0);
 const why='先统计 '+unique+' 个不同字地址，将字地址模 '+banks+' 分组，最忙的存储体有 '+max+' 个不同字。';
 if(/(?:几|多少)轮/.test(s)&&/每轮[^。]{0,10}(?:一|1)个(?:不同)?字/.test(s))
  return choose(q,'bank-serialized',max,why+'每轮只服务一个字，需要 '+max+' 轮。','rounds');
 if(/冲突度(?:为|是)?多少|冲突(?:为|是)(?:多少|几)路|(?:多少|几)路(?:bank)?冲突|(?:单个|同一)(?:个)?(?:bank|存储体)[^。?]*最多[^。?]*(?:几|多少)个/.test(s)&&!/几个字节|多少字节|多少个(?:bank|存储体)/.test(s))
  return choose(q,'bank-unique',max,why,'bank');
 return null;
}

// Recognize explicit CUDA launches before using the symbolic integer evaluator.
// Never execute snippets supplied by a question. Enumeration is bounded in time and memory.
function linearGrid(d){
 const [g]=d.one(/(?:一维)?(?:网格|grid(?:dim)?(?:\.x)?)(?:共|共有|有|含有|为|=|:|共启动|启动)?(\d+)(?:个(?:一维)?(?:线程块|block|块))?|(?:共)?启动(\d+)个(?:一维)?(?:线程块|block|块)/g).map(Number);
 const [t]=d.one(/每个?(?:线程块|块|block)(?:内|中)?(?:有|含有?|包含|为)?(\d+)个?线程(?!块)|blockdim\.x(?:为|=|:)(\d+)/g).map(Number);
 check(valid(g,t)&&t<=1024&&Number.isSafeInteger(g*t));
 return [g,t];
}
function strideWalk(q){
 const {s}=q;
 if(!/一维|1维/.test(s)||/跳过|提前|倒序|逆向|break|continue|if\(|逆序|两次|每次处理多个|不含|求和结果|数组值/.test(s))return null;
 const d=quantities(s);
 const [g,t]=linearGrid(d);
 const [bx]=d.one(/blockidx\.x(?:为|=|:)(\d+)/g).map(Number);
 const [tx]=d.one(/threadidx\.x(?:为|=|:)(\d+)/g).map(Number);
 if(!(bx<g&&tx<t)||g*t>2147483647)return null;
 const [v,init]=d.one(/(?:int)?([a-z_]\w*)=((?:blockidx\.x\*blockdim\.x|blockdim\.x\*blockidx\.x)\+threadidx\.x|threadidx\.x\+(?:blockdim\.x\*blockidx\.x|blockidx\.x\*blockdim\.x))(?=[^\da-z.+*/\-]|$)/g);
 if(!v||!init||v.length>30)return null;
 const [limitVar,op,end]=d.one(/([a-z_]\w*)(<=?)(\d+|n)(?![\d_a-z.+*%/\-])/g);
 const [delta]=d.one(/([a-z_]\w*)\+=(?:griddim\.x\*blockdim\.x|blockdim\.x\*griddim\.x)(?![\d_a-z.+*%/\-])/g);
 const upper=end==='n'?+d.one(/n(?:为|=|:)(\d+)/g)[0]:+end;
 if(/\+\+|--|&&|\|\||!=/.test(s))return null;
 if(!valid(upper)||v!==limitVar||v!==delta||!d.complete())return null;
 const start=t*bx+tx,step=g*t,bound=upper-(op==='<'?1:0);
 const count=start>bound?0:Math.floor((bound-start)/step)+1,last=start+(count-1)*step;
 if(last+step>2147483647)return null;
 const why='起点 '+bx+'×'+t+'+'+tx+'='+start+'，每轮加 '+g+'×'+t+'='+step+'，下标不超过 '+bound+'。';
 if(/最后(?:一|第)?(?:次|个)?[^。?]{0,12}(?:索引|下标|编号)|(?:索引|下标)最大值/.test(s)&&count)
   return choose(q,'grid-stride-last',last,why+'最后一个是 '+start+'+'+(count-1)+'×'+step+'='+last+'。','plain');
 if(/(?:该|这个|此)线程[^。?]{0,10}(?:处理|访问|计算)(?:几|多少)个?元素/.test(s))
   return choose(q,'grid-stride-count',count,why+'满足条件的下标共有 '+count+' 个。','items');
 return null;
}
function writes(q,length){
 const freq=new Map();
 let attempts=0,multiple=0,out=0,badThreads=0;
 function write(thread){
  let bad=false;
  for(const a of thread){
   attempts++;
   if(a<0||a>=length){out++;bad=true;continue}
   const n=freq.get(a)||0;
   if(n===1)multiple++;
   freq.set(a,n+1);
  }
  if(bad)badThreads++;
 }
 function answer(why){
  const s=q.s;
  const missing=length-freq.size;
  const dup=s.search(/被多个线程|重复写|重复(?:访问|下标)|多个线程写入|写入多次/);
  const gap=s.search(/遗漏|漏写|没有线程|未被写|无人写|没有写入|未写到|未被访问/);
  const bad=/越界写|写入越界|越界的写|写到[^。?]{0,16}(?:之外|外面)|写越界/.test(s);
  if(bad){
    if(dup>=0||gap>=0||/越界(?:的)?不同|不同(?:的)?越界|多少个地址/.test(s))return null;
    const byThread=/(?:多少|几)个?线程(?!块|束)[^。;?]{0,24}(?:越界|区间之外)|越界写(?:入)?的?线程数/.test(s);
    const byWrite=/(?:多少|几)次(?:越界|写入)|越界写(?:入)?(?:次数|了)?(?:为|是)?(?:几|多少)/.test(s);
    if(byThread===byWrite)return null;
    return choose(q,'bounds-enumerated',byThread?badThreads:out,why+'枚举 '+attempts+' 次写入尝试，其中 '+out+' 次超出 [0,'+(length-1)+']，涉及 '+badThreads+' 个线程。',byThread?'threads':'writes');
  }
  if(out||/额外写|总次数|多写了|重复次数|冗余|百分比/.test(s))return null;
  const proof=why+'覆盖 '+freq.size+' 个不同下标，'+multiple+' 个下标被多次写入，遗漏 '+missing+' 个。';
  if(dup>=0&&gap>=0){
   if(!/多少.*多少|依次|分别|各是/.test(s))return null;
   return tuple(q,'written-and-missed',dup<gap?multiple:missing,dup<gap?missing:multiple,proof);
  }
  if(dup>=0&&/不同(?:的)?下标|(?:多少|几)个下标/.test(s))return choose(q,'repeated-index',multiple,proof,'items');
  if(gap>=0&&/下标|位置/.test(s))return choose(q,'missing-index',missing,proof,'items');
  return null;
 }
 return {write,answer};
}
function repeatedWrites(q){
 const {s}=q;
 if(!/下标|索引/.test(s)||!/每个?线程(?:[^。;]{0,12}(?:写入?|访问)(?:一|1)个元素|向(?:一|1)个元素写入(?:一|1)次)/.test(s)||/偶数|奇数|只考虑|除去|额外|写入两次|if\(|仅|其中|循环|跳过|条件|未越界|边界检查|取模后|插入|第二次/.test(s))return null;
 const d=quantities(s);
 const [g,t]=linearGrid(d);
 const [n]=d.one(/(?:长度|元素数|n)(?:为|是|=|:)?(\d+)|(\d+)个元素的(?:一维)?数组/g).map(Number);
 const [src]=d.one(/(?:[a-z]\w*|下标|索引)(?:为|=)([a-z\d_.*+%/()\-]*blockidx\.x[a-z\d_.*+%/()\-]*)/g);
 if(!valid(n)||g*t>120000||!src||!src.includes('threadidx.x')||!d.complete())return null;
 const addr=integerExpr(src,['blockidx.x','threadidx.x','blockdim.x','griddim.x']);
 const result=writes(q,n);
 for(let b=0;b<g;b++)for(let a=0;a<t;a++)
   result.write([addr({'blockidx.x':b,'threadidx.x':a,'blockdim.x':t,'griddim.x':g})]);
 return result.answer('代入 '+g+' 块、每块 '+t+' 个线程，逐项统计目标下标。');
}

function batchWrites(q){
 const s=q.s;
 if(!/越界/.test(s)||!s.includes('for(')||!s.includes('if(')||/break|continue|return|else|跳过|提前|倒序|if\(.*if\(|for\(.*for\(/.test(s))return null;
 const d=quantities(s);
 const [last]=d.one(/(?:有效|合法)?(?:下标|索引)(?:范围)?(?:从|为|是|:|=)?0(?:到|至|~|\.\.|-)(\d+)/g).map(Number);
 const [length]=d.one(/(?:数组长度|长度|元素数)(?:为|是|=|:)?(\d+)/g).map(Number);
 const [total]=d.one(/(?:共启动|总共启动|启动|共有|有)(\d+)个?线程(?!块|束)/g).map(Number);
 const [tid]=d.one(/([a-z_]\w*)(?:是|为|表示)(?:从|由)0开始的?全局(?:线程)?(?:编号|下标|索引|id)/g);
 const n=last===undefined?length:last+1;
 if(!valid(n,total)||!tid||total>120000||length&&length!==n||/[{}].*?}\s*(?:if|for)/.test(s))return null;
 // One initialized scalar, one group predicate and a bounded contiguous inner loop.
 const code=d.one(/int([a-z_]\w*)=([a-z_\d*+()/%\-]+);if\(([a-z_\d*+()/%<>=!&|\-]+)\)\{?for\(int([a-z_]\w*)=(\d+);\4(<=?)(\d+);(?:\+\+\4|\4\+\+)\)\{?[a-z_]\w*\[([a-z_\d*+()/%\-]+)\]=[\da-z_]+;\}?(\}?)/g);
 const [i,base,cond,j,begin,op,end,sub]=code;
 if(!i||new Set([i,j,tid]).size!==3||!d.complete()||listCount(s,';')!==4||listCount(s,'[')!==1)return null;
 const limit=+end+(op==='<='?1:0);
 if(!(limit>+begin&&limit<=4096&&total*(limit-begin)<=120000))return null;
 const index=integerExpr(base,[tid]),take=integerExpr(cond,[i,tid],true),addr=integerExpr(sub,[i,j,tid]);
 const result=writes(q,n);
 for(let thread=0;thread<total;thread++){
   const env={[tid]:thread};
   env[i]=index(env);
   if(!take(env))continue;
   const addresses=[];
   for(let offset=+begin;offset<limit;offset++){env[j]=offset;addresses.push(addr(env))}
   result.write(addresses);
 }
 return result.answer('先对 '+total+' 个线程判断外层条件，再逐项检查内层循环的 '+(limit-begin)+' 个实际目标。');
}
const listCount=(s,c)=>s.split(c).length-1;
function twoDim(q,multi){
 const {s}=q;
 if(!/全局/.test(s)||/横,?纵坐标(?:为)?y[,和]x|y对应列|纵,?横坐标(?:为)?x[,和]y/.test(s)||!/从0开始|从零开始|0为起点/.test(s)||/转置|向量化|从1开始|偏移|奇数|偶数|局部坐标|仅一半|交换|考虑空洞|上界为|x对应行|列主序/.test(s))return null;
 const d=quantities(s.replace(/从0开始|0为起点/g,'从零开始'));
 const [w]=d.one(/(?:宽度?|列数)(?:w)?(?:为|=|:)?(\d+)|(\d+)列/g).map(Number);
 const [h]=d.one(/(?:高度?|行数)(?:h)?(?:为|=|:)?(\d+)|(\d+)行/g).map(Number);
 const [gx,gy]=d.one(/(?:网格|grid(?:dim)?)(?:为|是|:|=)?\((\d+),(\d+)(?:,1)?\)/g).map(Number);
 const [bx,by]=d.one(/(?:线程块|block(?:dim)?)(?:为|是|:|=)?\((\d+),(\d+)(?:,1)?\)/g).map(Number);
 const [capacity]=d.one(/分配(?:了|为)?(\d+)个元素/g).map(Number);
 const X=gx*bx,Y=gy*by;
 if(!valid(w,h,gx,gy,bx,by)||bx*by>1024||w*h>120000||X*Y>120000||gx>65535||gy>65535||
    (capacity!==undefined&&w*h!==capacity))return null;
 const env={w,h,'blockdim.x':bx,'blockdim.y':by,'griddim.x':gx,'griddim.y':gy};
 const ids=['x','y',...Object.keys(env)];
 if(multi){
   if(!/写入/.test(s)||!/越界/.test(s)||!/没有块内同步|无块内同步|没有同步|不含同步/.test(s)||!d.complete()||
      !/哪些[^。?]{0,12}(?:满足|正确|符合)/.test(s)||!/\[y\*w\+x\]/.test(s)||X<w||Y<h)return null;
   const choices=q.opts.map(o=>{
    const predicate=o.match(/^(?:仅|只)?(?:当|在|若|如果)([xywh\d<>!=&|+*()\-]+)(?:成立)?(?:时|则|才|就)(?:执行)?写入$/);
    const stop=o.match(/^(?:先(?:执行)?)?if\(([xywh\d<>!=&|+*()\-]+)\)return;?,?(?:留下的|剩余|其余|其他)(?:的)?线程(?:执行)?写入$/);
    const cond=predicate?.[1]??stop?.[1];
    check(cond&&/[<>!=]/.test(cond));
    const checkXY=integerExpr(cond,ids,true);
    for(let y=0;y<Y;y++)for(let x=0;x<X;x++){
      env.x=x;env.y=y;
      const willWrite=Boolean(checkXY(env))!==Boolean(stop);
      if(willWrite!==(x<w&&y<h))return false;
    }
    return true;
   });
   const hit=q.keys.filter((k,i)=>choices[i]);
   if(!hit.length||multi==='single'&&hit.length!==1)return null;
   return {kind:'xy-guard',choice:hit.join(''),explanation:'逐个核对所有 '+X+'×'+Y+' 个坐标。执行写入应与 x<'+w+' 且 y<'+h+' 完全等价，提前返回条件则取反。'+(X>w?'横坐标超宽时，线性地址仍可能落入下一行。':'')};
 }
 if(!/紧密|连续分配|按行分配/.test(s)||listCount(s,'if(')!==1||listCount(s,'[')!==1||listCount(s,';')!==1||
    /else|return|for\(|while\(|填充|额外/.test(s))return null;
 const [condition,sub]=d.one(/if\(([a-z\d_.<>!=+*/%&|()\-]+)\)\{?[a-z_]\w*\[([a-z\d_.+*/%()\-]+)\]=[a-z\d_]+;\}?/g);
 if(!condition||!d.complete())return null;
 const guard=integerExpr(condition,ids,true),address=integerExpr(sub,ids);
 const result=writes(q,w*h);
 for(let y=0;y<Y;y++)for(let x=0;x<X;x++){
   env.x=x;env.y=y;
   if(guard(env))result.write([address(env)]);
 }
 return result.answer('按代码中的实际地址表达式计算，网格覆盖 '+X+'×'+Y+' 个坐标。');
}
function reduction(q){
 const {s}=q;
 if(!/共享/.test(s)||!/初始化后[^。]{0,10}同步/.test(s)||!/最终|结束后/.test(s)||/忽略|未完成|没有|不做|提前|部分|退出|分歧|发散|拒绝|改写|未同步|上取整|向上|非整数|return|else|break|continue/.test(s))return null;
 const d=quantities(s);
 const [threads]=d.one(/(?:线程块|block)(?:中)?(?:有|共|共计|共有|含|包含|为)(\d+)个?线程/g).map(Number);
 const [tid]=d.one(/([a-z_]\w*)(?:为|是|表示)从0开始的块内(?:线程)?(?:编号|索引|下标|id)/g);
 const [array,count]=d.one(/(?:共享)?数组([a-z_]\w*)(?:含|有|长|长度为|包含)(\d+)个?(?:整数|元素|整型数)/g);
 const [init]=d.one(/初始?值(?:均|都)?(?:为|是)(\d+)/g).map(Number);
 const [v,start,div,thread,target]=d.one(/for\(int([a-z_]\w*)=(\d+);\1>0;\1\/=(\d+)\)\{if\(([a-z_]\w*)<\1\)\{?([a-z_]\w*)\[\4\]\+=\5\[\4\+\1\];\}?__syncthreads\(\);\}/g);
 const [name,at]=d.one(/(?:最终|结束后)([a-z_]\w*)\[(\d+)\](?:的值)?(?:为|是|等于)?(?:几|多少)/g);
 if(!tid||!target||tid!==thread||v===tid||array!==target||array!==name||!valid(threads,+count,+start,+div)||
    threads>1024||+count>2048||+start>threads||+start*2>+count||+at>=+count||+div<=1||!d.complete()||
    !Number.isSafeInteger(init)||listCount(s,'[')!==3||listCount(s,';')!==4)return null;
 const buf=new Array(+count).fill(init),steps=[];
 for(let step=+start;step>0;step=Math.floor(step/(+div))){
  // At each barrier the update and source intervals are disjoint.
  for(let i=0;i<step;i++)buf[i]=bounded(buf[i]+buf[i+step]);
  steps.push(step);
 }
 return choose(q,'reduce-exact',buf[at],'按整数除法更新步长，依次为 '+steps.join('、')+'。每轮只合并前 '+v+' 个位置与后续对应位置，模拟得到 '+name+'['+at+']='+buf[at]+'。','plain');
}
function indexed(q,mode){
 const s=q.s;
 if(/(?:网格|grid(?:dim)?)\S{0,2}\(\d+,\d+/.test(s)&&/越界|重复写|写到|写入/.test(s))
   return twoDim(q,mode==='multi'||/哪些写法|哪些判断/.test(s)?mode:null);
 if(mode==='multi')return null;
 if(s.includes('blockidx.x')&&s.includes('写入')&&s.includes('<')&&!/[&|%]|循环|最后两|跳过|偶数|奇数|第|仅部分|单独|块内编号|griddim|for\(|取反|若非|反之|否则|不满足/.test(s)){
   const d=quantities(s), [g,t]=linearGrid(d);
   const [idx]=d.one(/(?:int)?([a-z_]\w*)=(?:blockidx\.x\*blockdim\.x\+threadidx\.x|threadidx\.x\+blockidx\.x\*blockdim\.x)(?![+\-*\/%])/g);
   const [target,op,bound]=d.one(/([a-z_]\w*)(<=?)(\d+)(?![\d+*\/%\-])/g);
   const goal=s.split(/[。?]/).filter(Boolean).at(-1)||'';
   const tail=/最后一(?:个)?(?:线程块|块|block)|末块|尾块/.test(goal);
   const miss=/无效线程|不执行写入/.test(goal);
   if(idx&&idx===target&&d.complete()&&(tail||/全网格|整个网格/.test(goal))&&/线程/.test(goal)&&(miss||/有效线程|执行写入/.test(goal))&&Number.isSafeInteger(+bound)){
    const start=tail?(g-1)*t:0,total=tail?t:g*t,limit=+bound+(op==='<='?1:0);
    const valid=Math.min(total,Math.max(0,limit-start));
    return choose(q,'bounded-grid',miss?total-valid:valid,'编号范围 ['+start+','+(start+total)+')，与 [0,'+limit+') 相交后有 '+valid+' 个有效线程，余 '+(total-valid)+' 个。','threads');
   }
 }
 if(/__syncthreads\(\)/.test(s)&&s.includes('for('))return reduction(q);
 if(s.includes('griddim.x')&&s.includes('+=')&&s.includes('blockidx.x'))return strideWalk(q);
 if(s.includes('for(')&&s.includes('if(')&&/越界/.test(s))return batchWrites(q);
 if(s.includes('blockidx.x')&&s.includes('threadidx.x')&&/遗漏|重复|多个线程写|没有线程写|未被写/.test(s))return repeatedWrites(q);
 return null;
}
function solve(text){
 if(typeof text!=='string'||text.length>1800)return null;
 const p=split(text);
 if(p.broken||p.negative||p.keys.length<2||/【材料】|【公共/.test(p.stem))return null;
 const s=clean(p.prompt);
 const q={s,keys:p.keys,opts:p.keys.map(k=>clean(p.opts[k]).replace(/[。.]$/,''))};
 if(/不清|图示|下图|如图|换成|改为|增加到|变为|变成|不考虑.*线程|错误|不正确|不成立|未知|至少还有|同时求|分别求|额外问题|\d+\.\d+|\?.*\?/.test(s))return null;
 try{
   if(/(?:多少|几).*(?:多少|几)/.test(s)&&!(/重复|被多个线程/.test(s)&&/未被写|没有线程写|遗漏|漏写/.test(s)))return null;
   const v=indexed(q,p.mode);
   if(v)return v;
 }catch(e){if(e!==fail)throw e;return null}
 if(p.mode==='multi'||/以下哪|下列哪|识别失败|无须回答/.test(s))return null;
 if(/(?:多少|几).*(?:多少|几)/.test(s))return null;
 try{
  if(/外缘|矩形窗口|滤波窗口/.test(s))return rectWindow(q);
  if(/行尾|相邻(?:的)?(?:通道|lane|线程)/.test(s)&&/地址/.test(s)&&!s.includes('['))return pitchedRows(q);
  if(/存储体|扇区|字节段|内存段|合并访问|bank/.test(s)&&s.includes('[')){
   const r=laneMemory(q);
   if(r||/存储体|扇区|字节段|合并访问|整数除法/.test(s))return r;
  }
 }catch(e){if(e!==fail)throw e;return null}
 if(/分别是|-\d|[<>/%]/.test(s))return null;
 if(/平均|不计|忽略halo|只有|部分线程|退出|活跃的|不包含|只选|第[一二三四五六七八九]层/.test(s))return null;
 if(/bank/.test(s))return bank(q);
 if(/halo|光环|晕圈/.test(s))return halo(q);
 if(/共享|shared/.test(s))return padded(q);
 if(/grid(?:dim)?(?:为|是|=|:)?(?:dim3)?\(/.test(s))return launch(q);
 return coverage(q);
}
module.exports={solve};
