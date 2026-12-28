'use strict';
// Conservative parsers for Chinese geometry and memory questions.
// Read all quantities from the stem, then compare the computed result with every option.
const {split}=require('./paper.cjs');
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\x60]/g,'').replace(/×|(?<=\d)x(?=\d)/g,'*').replace(/−/g,'-').replace(/、/g,',');
const positive=(...ns)=>ns.every(n=>Number.isSafeInteger(n)&&n>0&&n<=0x7fffffff);
const list=(s,rx)=>[...s.matchAll(rx)];
function unique(s,rx){
 const a=list(s,rx);
 return a.length===1?a[0].slice(1).map(Number):[];
}
function decide(q,kind,which,explanation){
 const keys=q.p.keys.filter((k,i)=>which[i]);
 if(!keys.length||keys.length!==1&&q.p.mode!=='multi')return null;
 return {kind,choice:keys.join(''),explanation};
}
function scalar(q,kind,n,why,unit=''){
 if(!Number.isSafeInteger(n)||n<0||q.p.mode==='multi')return null;
 const rx=new RegExp('^(\\d+)(?:个)?(?:'+unit+')?$');
 const numbers=q.opts.map(v=>+v.match(rx)?.[1]);
 if(!numbers.every(Number.isSafeInteger))return null;
 return decide(q,kind,numbers.map(v=>v===n),why);
}
function layout(q){
 const {s}=q;
 if(/三维|每(?:个)?线程[^,。;]{0,6}(?:多|[2-9两二三四])个|行对齐|行距|pitch|跨步|补齐行|填充|重叠|对角|反向|交错|x对应行|列主序|按列存|转置|从1|偏移|步长|向下取整|字节|交界|网格步幅|奇数|偶数|网格尺寸为|grid(?:dim)?=/.test(s))return null;
 const blocks=list(s,/(?:block(?:dim)?|线程块)(?:的)?(?:维度|大小|尺寸|形状|配置)?(?:为|=|是|:)?\((\d+),(\d+)(?:,1)?\)|(?:使用|采用|按|用|以|分成|划分为|配置为)?\((\d+),(\d+)(?:,1)?\)的?线程块|(?:使用|采用|按|用|以|分成|划分为|配置为)?(\d+)\*(\d+)的?线程块|(?:block(?:dim)?|线程块)(?:的)?(?:维度|大小|尺寸|形状|配置)?(?:为|=|是|:)?(\d+)\*(\d+)/g);
 if(blocks.length!==1)return null;
 const [bx,by]=blocks[0].slice(1).filter(Boolean).map(Number);
 if(!positive(bx,by)||bx*by>1024)return null;
 const [w]=unique(s,/(?:宽(?:度)?|列数)(?:为|=|是|:)?(\d+)/g);
 const [h]=unique(s,/(?:高(?:度)?|行数)(?:为|=|是|:)?(\d+)/g);
 const [cols]=unique(s,/(\d+)列(?!线程块|块)/g),[rows]=unique(s,/(\d+)行(?!线程块|块)/g);
 if((cols&&w)||(h&&rows))return null;
 const W=w??cols,H=h??rows;
 if(!positive(W))return null;
 if(/blockidx|threadidx/.test(s)){
  const [u,v]=unique(s,/blockidx(?:为|=|是|:)\((\d+),(\d+)(?:,0)?\)/g);
  const [a,b]=unique(s,/threadidx(?:为|=|是|:)\((\d+),(\d+)(?:,0)?\)/g);
  if(![u,v,a,b].every(Number.isSafeInteger)||a>=bx||b>=by||!/行主序|按行(?:紧密|连续|顺序)?存/.test(s)||
      !/一维(?:线性)?(?:下标|索引)|线性(?:下标|索引)/.test(s)||/孔洞|对齐|带宽|间隔|边框|子矩阵/.test(s))return null;
  const x=u*bx+a,y=v*by+b;
  if(x>=W||(H!==undefined&&y>=H))return null;
  return scalar(q,'row-major',y*W+x,'全局列 x='+u+'×'+bx+'+'+a+'='+x+'，行 y='+v+'×'+by+'+'+b+'='+y+'。行主序下标 y×'+W+'+x='+(y*W+x)+'。');
 }
 if(!positive(H)||!/向上取整|最小网格|最少(?:线程)?块|刚好覆盖|恰好覆盖/.test(s)||
   !/每个?线程(?:对应|负责|计算|处理|写入|映射到)(?:1|一)个?(?:像素|元素|位置|点|输出)/.test(s))return null;
 const tail=/右下角|最后一(?:个)?(?:线程)?块|末块|尾块|(?:x和y|两个维度|两维)(?:的)?块编号(?:均|都)?最大/.test(s);
 if(!/多少个?(?:已启动)?(?:的)?线程|(?:线程数|线程个数|线程)(?:为|是|有)?(?:几|多少)|(?:多少|几)个?(?:无效|有效|越界)线程/.test(s))return null;
 if(/(?:最后一行|最后一列|右侧|最右|最下|内侧|第一行|第一列|边界块|边缘块|第\d+个|全部无效|完全越界|部分越界|有多少个块|x方向|y方向|左上|左下|右上)/.test(s))return null;
 const bad=/无效|(?<!未|不)越界|范围(?:之)?外|落在(?:图像|矩阵|数组)外|超出/.test(s);
 const good=/有效|合法|界内|未越界|不越界/.test(s);
 if(bad===good)return null;
 const gx=Math.ceil(W/bx),gy=Math.ceil(H/by);
 const x=tail?(W-1)%bx+1:W,y=tail?(H-1)%by+1:H;
 const all=tail?bx*by:gx*gy*bx*by;
 if(!Number.isSafeInteger(all))return null;
 const n=bad?all-x*y:x*y;
 return scalar(q,'grid-edge',n,'网格 '+gx+'×'+gy+'。'+(tail?'右下角块':'全网格')+'有效线程 '+x+'×'+y+'='+x*y+'。'+(bad?'无效线程 '+all+'−'+x*y+'='+n+'。':''),'线程');
}
function vector(q){
 const {s}=q;
 if(/网格步长|逆序|从1开始|二维|三维|步幅|grid(?:dim)?=|奇数|偶数|倒数|向下取整|跨步|连续处理/.test(s))return null;
 const [n]=unique(s,/(?:长度|元素数|n)(?:为|=|是|:)?(\d+)/g);
 const [size]=unique(s,/(\d+)个元素(?:的?(?:一维)?(?:数组|向量)|[,。])/g);
 if(size&&n&&size!==n)return null;
 const length=n??size;
 const [t]=unique(s,/(?:每个?(?:一维)?(?:线程)?块|线程块)(?:含有?|有|包含|大小为|为|大小是|=)?(\d+)个?线程/g);
 if(!positive(length,t)||t>1024||!/尾块|最后一(?:个)?(?:线程)?块|末块/.test(s)||
    !/最少|向上取整|最小(?:网格|块数)|刚好覆盖|恰好覆盖/.test(s)||!/线程/.test(s))return null;
 let count=1;
 const pair=s.match(/(\d+)\*([a-z])\+([a-z])(?:和|,|与|及|以及)\1\*\2\+\3\+(\d+)(?![+\-*\d])/);
 if(pair&&+pair[1]===2*t&&+pair[4]===t&&pair[2]!==pair[3]&&/至少(?:处理|有|计算|访问)?(?:一|1)个有效/.test(s)){
   count=2;
 }else if(!/每个?线程(?:对应|负责|计算|处理|写入)(?:1|一)个?(?:元素|位置|点|项)/.test(s)||/至少|至多|\*|\+/.test(s))return null;
 const rem=(length-1)%(count*t)+1,good=Math.min(rem,t);
 const bad=/无效|(?<!未|不)越界线程|线程(?:会)?越界|没有有效/.test(s);
 if(!/有效|无效|越界线程|线程(?:会)?越界/.test(s)||/无效.*有效|有效.*无效|全部有效|都有效|未越界|不越界/.test(s))return null;
 if(!/(?:多少|几)个?(?:无效|有效|越界)?线程|线程数(?:为|是)?(?:多少|几)/.test(s))return null;
 return scalar(q,'tail-threads',bad?t-good:good,'每块覆盖 '+count*t+' 项，尾块剩 '+rem+' 项。'+(count===2?'第二批由同一组线程处理。':'')+'有效线程 '+good+'，无效线程 '+(t-good)+'。','线程');
}
function unitSize(s){
 const names=new Set(s.match(/(?:float|double|int|half)(?![0-9])/g));
 if(names.size!==1)return null;
 const [name]=names;
 const size={float:4,double:8,int:4,half:2}[name];
 const info=list(s,/(?:元素|float|double|int|half)(?:大小)?(?:占|为|是|=|\()?(\d+)(?:字节|b)/g);
 return info.every(f=>+f[1]===size)?size:null;
}
function shared(q){
 const {s,opts}=q;
 if(!/共享|sharedmemory|halo|分块矩阵乘/.test(s))return null;
 if(/空洞|膨胀|通道|稀疏|偏移|跨步|交错|转置|边界|对齐开销为|其余内存|额外分配|复合/.test(s.replace(/无空洞|不含空洞|单通道/g,'')))return null;
 const bytes=unitSize(s);
 const cap=s.match(/每(?:个)?(?:线程)?块(?:可|允许|能够)?(?:最多(?:使用|分配)?|共享内存(?:限制|上限)(?:是|为|=)?)(\d+)kib/);
 const fixed=s.match(/静态(?:共享内存)?(?:已)?(?:占用|分配|使用|为|占|需要)(\d+)kib/);
 const arr=s.match(/(\d+|[一二两三四五六七八九])个等长的?(?:float|double|int|half)数组/);
 if(bytes&&cap&&fixed&&arr&&/动态/.test(s)&&/每个?数组(?:里|中)?最多(?:可|能)?(?:放|容纳|存放|存储|包含)多少个?元素/.test(s)&&
    (s.match(/kib/g)||[]).length===2&&!/双缓冲|填充|其他|保留|另有/.test(s)){
  const n=parseInt(arr[1],10)||'零一二三四五六七八九'.indexOf(arr[1].replace('两','二')),free=(cap[1]-fixed[1])*1024;
  if(!positive(n,free))return null;
  const m=Math.floor(free/(n*bytes));
  return scalar(q,'shared-space',m,'扣除静态分配，余 '+free+' 字节。每组 '+n+' 个元素占 '+n*bytes+' 字节，向下取整可放 '+m+' 组。','元素');
 }
 if(/一维卷积|1d卷积/.test(s)&&/内部|不越界/.test(s)&&/步(?:长|幅)(?:是|为|=)?1(?!\d)/.test(s)&&
   /(?:多少|几)个?输入(?:元素|位置|点)/.test(s)&&!/额外|减少|少读|不含|字节|每线程|每个输出|单侧/.test(s)){
  const [n]=unique(s,/(?:相邻|连续)的?(\d+)个?输出/g);
  const [r]=unique(s,/半径(?:为|=|是)?(\d+)/g);
  if(!positive(n,r)||(s.match(/\d+/g)||[]).length!==3)return null;
  return scalar(q,'halo-line',n+2*r,'输出段两边各扩展半径 '+r+'，需要 '+n+'+2×'+r+'='+(n+2*r)+' 个输入。','输入元素|元素|点');
 }
 const out=s.match(/(\d+)\*(\d+)个?(?:相邻的?)?输出(?:点|元素|像素)?/);
 const kernel=s.match(/(?:卷积核|滤波器|窗口)(?:尺寸|大小)?(?:是|为|=)?(\d+)\*(\d+)|(\d+)\*(\d+)的?(?:卷积核|滤波器|窗口)/);
 if(out&&kernel&&/内部|不越界/.test(s)&&/步(?:长|幅)(?:是|为|=)?1(?!\d)/.test(s)&&/一次|1次|去重|不同/.test(s)&&
    !/额外|减少|少读|仅|只算|不含|不包括|字节|每线程|每个输出/.test(s)&&/(?:多少|几)个?(?:不同的?)?(?:输入(?:点|元素|像素)?|元素|像素)/.test(s)){
  const [w,h]=out.slice(1).map(Number),[kx,ky]=kernel.slice(1).filter(Boolean).map(Number);
  if(!positive(w,h,kx,ky))return null;
  const x=w+kx-1,y=h+ky-1;
  return scalar(q,'halo-union',x*y,'步长 1，每个方向所需输入数为输出长度加核长减 1。输入并集为 '+x+'×'+y+'='+x*y+'。','输入点|元素|像素');
 }
 if(!/矩阵乘/.test(s)||/填充|双缓冲|多缓冲|padding|无效|不完整/.test(s.replace(/(?:无|不含|没有|不使用)(?:填充|双缓冲|padding)/g,'')))return null;
 const a=s.match(/a(?:的)?(?:子块|块|分块)(?:大小)?(?:为|是|=)?(\d+)\*(\d+)/);
 const b=s.match(/b(?:的)?(?:子块|块|分块)(?:大小)?(?:为|是|=)?(\d+)\*(\d+)/);
 const both=s.match(/a(?:和|,|与|及)b(?:的)?(?:各)?(?:一个)?(\d+)\*(\d+)的?(?:子块|块|分块)/);
 if(!both&&(!a||!b)||both&&(a||b))return null;
 const m=+(a||both)[1],k=+(a||both)[2],n=+(b||both)[2];
 if(!positive(m,k,n)||+(b||both)[1]!==k)return null;
 const reuse=s.match(/([ab])(?:的)?(?:子块|块)(?:中|里)[^。,]{0,15}元素[^。,]*?(?:参与|用于)(?:多少|几)次(?:标量)?乘法/);
 if(reuse&&/输出(?:均|都|全部)?有效/.test(s)&&!/所有轮|跨轮|总共.*轮/.test(s)){
  const c=reuse[1]==='a'?n:m;
  return scalar(q,'gemm-reuse',c,'一个 A 元素用于各输出列，一个 B 元素用于各输出行。该轮 '+reuse[1].toUpperCase()+' 中每个元素参与 '+c+' 次乘法。','次');
 }
 if(bytes&&/两块数据|两个子块|这两块|共需/.test(s)&&/多少(?:字节)?(?:的)?(?:共享内存|sharedmemory|字节)/.test(s)&&!/再加|额外|另需/.test(s)){
  const vals=opts.map(o=>{let m=o.match(/^(\d+(?:\.\d+)?)(kib|字节|b)?$/);return m?+m[1]*(m[2]==='kib'?1024:1):NaN});
  const nBytes=(m*k+n*k)*bytes;
  if(!Number.isSafeInteger(nBytes)||!vals.every(Number.isSafeInteger))return null;
  return decide(q,'gemm-space',vals.map(v=>v===nBytes),'A 与 B 分块共 '+(m*k+n*k)+' 个元素，每个 '+bytes+' 字节，共 '+nBytes+' 字节。');
 }
 return null;
}
// Evaluate affine accesses only; no executable text, no symbolic unknowns.
function affine(s){
 const lane=s.match(/lane([a-z])(?![a-z])/);
 const sub=list(s,/\[([^\[\]]+)\]/g);
 if(!lane||sub.length!==1)return null;
 const expr=sub[0][1],v=lane[1];
 const m=expr.match(/^(\d+)\*?([a-z])(?:\+(\d+))?$|^([a-z])(?:\*(\d+))?(?:\+(\d+))?$/);
 if(!m||(m[2]||m[4])!==v)return null;
 const step=Number(m[1]??m[5]??1),start=Number(m[3]??m[6]??0);
 if(!positive(step,start+1))return null;
 return {step,start};
}
function lanes(s){
 if(require('./v12-lanes.cjs').width(s)!==32)return 0;
 const widths=[...list(s,/warp(?:大小|宽度|长度)?(?:为|=|是|:|有|包含|含)(\d+)/g),...list(s,/(\d+)(?:个?线程|条?lane)(?:的)?warp/g)];
 if(widths.some(v=>+v[1]!==32)||/部分|仅|只有|掩码|奇数|偶数|lane\d|半个|半warp|warp的前|warp的后|前\d|后\d+(?:个|条)|从1开始|第一组|跨warp|两个warp|[2-9]个warp/.test(s))return 0;
 return /完整(?:的)?warp|一个warp|整(?:个|条)warp|全warp/.test(s)||widths.length?32:0;
}
function bank(q){
 const {s,opts}=q;
 if(!/bank/.test(s)||!/冲突/.test(s)||/双端口|双口|写入|字节地址|异或|广播|swizzle|以列|列主序|按列存|(?:两|多个)warp|吞吐|每轮/.test(s))return null;
 const [banks]=unique(s,/(\d+)(?:个|-)?bank/g);
 const [width]=unique(s,/bank(?:的)?(?:宽|宽度)(?:为|是|=)?(\d+)(?:字节|b)/g);
 const r=lanes(s);
 if(!r||!positive(banks)||banks>1024||unitSize(s)!==4||
    !(width===4||width===undefined&&/相邻32位字依次映射到相邻bank|每(?:个)?bank(?:为|是)?4字节/.test(s)))return null;
 const maxConflict=(step)=>{
  const counts=Array(banks).fill(0);
  for(let i=0;i<r;i++)counts[(step*i)%banks]++;
  return Math.max(...counts);
 };
 const a=affine(s);
 if(a&&/(?:几|多少)路|冲突度(?:是|为)?多少/.test(s)&&!/多少个bank|总共|次数|最多额外/.test(s)){
  const vals=opts.map(o=>o==='无冲突'||o==='没有冲突'?1:+o.match(/^(\d+)(?:路(?:bank)?(?:冲突)?)?$/)?.[1]);
  if(!vals.every(Number.isSafeInteger))return null;
  const n=maxConflict(a.step);
  return decide(q,'bank-ways',vals.map(v=>v===n),'每条 lane 相隔 '+a.step+' 个字，字下标模 '+banks+' 得 bank 号。最忙 bank 收到 '+n+' 个不同字，'+(n===1?'无冲突。':'为 '+n+' 路冲突。'));
 }
 const decl=s.match(/(?:float|int)([a-z_]\w*)\[(\d+)\]\[([a-z])\]/);
 if(!decl||+decl[2]<r||!/按行存|行主序|按行布局/.test(s)||!/没有|无bank|避免|消除/.test(s)||!/哪/.test(s))return null;
 const access=s.match(new RegExp('lane([a-z])(?:读取?|访问)'+decl[1]+'\\[\\1\\]\\[(\\d+)\\]'));
 if(!access||decl[3]===access[1]||!/哪(?:个|种|一项)/.test(s)||/额外|最小|最大|填充量|不能|padding量/.test(s))return null;
 const lengths=opts.map(v=>+v.match(new RegExp('^(?:'+decl[3]+'=)?(\\d+)$'))?.[1]);
 if(!positive(...lengths)||lengths.some(n=>n<=+access[2]))return null;
 const cs=lengths.map(maxConflict);
 return decide(q,'bank-pitch',cs.map(n=>n===1),'同列访问时，行距等于第二维长度。按 '+banks+' 个 bank 取模，各项最忙 bank 的访问数依次为 '+cs.join('、')+'，仅 1 表示无冲突。');
}
function sectors(q){
 const {s,opts}=q;
 if(!/lane/.test(s)||/未对齐|不对齐|缓存命中|缓存行|基址偏移|地址偏移|偏移量|带宽|共享内存|bank|掩码|部分|仅有|lane\d+|交织|结构体/.test(s))return null;
 const a=affine(s),bytes=unitSize(s);
 if(!a||!bytes)return null;
 const delta=a.step*bytes;
 if(/相邻(?:的)?(?:lane|线程)/.test(s)&&/地址(?:之间)?(?:相差|间距|之差|差)(?:为|是)?(?:多少|几)字节/.test(s))
  return scalar(q,'address-gap',delta,'相邻 lane 下标相差 '+a.step+'，每项 '+bytes+' 字节，相差 '+delta+' 字节。','字节|b');
 const r=lanes(s);
 const [count]=unique(s,/(\d+)(?:字节|b)(?:的)?(?:对齐)?扇区/g);
 const [page]=unique(s,/每个?扇区(?:是|为|有|大小为)?(\d+)(?:字节|b)/g);
 if(count&&page&&page!==count)return null;
 const sector=count??page;
 const [alignment]=unique(s,/(?:首地址|基址|首址|起始地址)(?:对齐(?:到|至)?|为|按|是)?(\d+)(?:字节|b)/g);
 if(!r||!positive(sector,alignment)||alignment%sector||!/对齐/.test(s)||/之前|重复读取|重复访问|次读取|浪费|多读|额外|最少|最多/.test(s))return null;
 const touched=new Set();
 for(let i=0;i<r;i++){
   const first=(a.start+i*a.step)*bytes;
   for(let j=0;j<bytes;j++)touched.add(Math.floor((first+j)/sector));
 }
 const actual=touched.size*sector,used=r*bytes;
 const why='按 ('+a.step+'×lane+'+a.start+')×'+bytes+' 计算字节偏移，将所有触及的 '+sector+' 字节扇区去重，共 '+touched.size+' 个。';
 if(/(?:几|多少)个?(?:不同的?)?扇区|扇区数(?:是|为)?多少/.test(s))
  return scalar(q,'sector-footprint',touched.size,why,'扇区');
 if(/(?:总读取|总传输|实际传输|总共读取)字节数[^。;?]*(?:使用的|有效|需要的)字节数分别/.test(s)){
  const pairs=opts.map(o=>o.replace(/字节|b/g,'').match(/^\(?(\d+)(?:,|和|与|及)(\d+)\)?$/));
  if(!pairs.every(Boolean))return null;
  return decide(q,'sector-byte-pair',pairs.map(m=>+m[1]===actual&&+m[2]===used),why+'总读取 '+actual+' 字节，有效载荷 '+r+'×'+bytes+'='+used+' 字节。');
 }
 if(/(?:利用率|效率|有效字节占比)(?:是|为)?多少/.test(s)&&!/损失|提高|降低/.test(s)){
  const ratios=opts.map(v=>+v.match(/^(\d+(?:\.\d+)?)%$/)?.[1]);
  if(!ratios.every(Number.isFinite))return null;
  return decide(q,'sector-efficiency',ratios.map(n=>n*actual===used*100),why+'有效字节比例为 '+used+'/'+actual+'。');
 }
 return null;
}
// For a nonnegative index i and consecutive requests [i] and [i+d],
// equivalent integer guards have a largest feasible i of N-d-1.
function adjacent(q){
 const {s,opts}=q;
 if(!/一维数组|数组长度/.test(s)||!/判断条件|防止越界|保护条件|边界条件/.test(s)||
    !/非负整数|从0开始|从0编号/.test(s)||/反向|填充|环绕|取模|允许越界|或|只需|任一|任意一个|溢出时|溢出风险/.test(s))return null;
 const n=s.match(/(?:数组(?:有|含|长度(?:为|是|=)?)|长度为)([a-z])(?:个?元素|的?数组|[,。])/);
 const reads=list(s,/([a-z])\[([a-z])(?:\+(\d+))?\]/g);
 if(!n||reads.length!==2||list(s,/\[/g).length!==2||
   reads[0][1]!==reads[1][1]||reads[0][2]!==reads[1][2]||reads[0][2]===n[1])return null;
 const i=reads[0][2],d=Math.max(...reads.map(r=>+(r[3]||0)));
 if(!positive(d))return null;
 const rx=new RegExp('^'+i+'(?:\\+(\\d+))?(<=?)'+n[1]+'(?:-(\\d+))?$');
 const offsets=opts.map(o=>{
  const t=o.replace(/≤/g,'<=').match(rx);
  return t?+(t[1]||0)+ +(t[3]||0)+(t[2]==='<'?1:0):NaN;
 });
 if(!offsets.every(Number.isSafeInteger))return null;
 return decide(q,'guard-pair',offsets.map(x=>x===d+1),'下标非负。最大访问下标为 '+i+'+'+d+'，必须严格小于长度 '+n[1]+'。');
}
// Accept only an explicit forward, non-flipped sum on a complete slice.
function correlation(q){
 const {s,opts}=q;
 if(!/从0(?:编号|开始)|下标从0/.test(s)||/翻转|翻折|反转|倒序|填充|补零|步长|偏置|偏移|空洞|归一化|取模|环绕|池化/.test(s.replace(/不(?:翻转|反转)/g,'')))return null;
 const arrays=list(s,/([a-z])=\[(-?\d+(?:,-?\d+)+)\]/g);
 const expr=s.match(/([a-z])\[([a-z])\]=σ\(([a-z])=0\.\.(\d+)\)([a-z])\[\2\+\3\]\*([a-z])\[\3\](?![-+*/\d])/);
 const at=s.match(/([a-z])\[(\d+)\](?:的值)?(?:等于|是|为)(?:多少|几)?[?。]?$/);
 if(!at||!expr||arrays.length!==2||at[1]!==expr[1]||arrays[0][1]!==expr[5]||arrays[1][1]!==expr[6]||
    new Set([expr[1],expr[2],expr[3],expr[5],expr[6]]).size!==5||list(s,/\[/g).length!==6)return null;
 const [x,w]=arrays.map(m=>m[2].split(',').map(Number)),i=+at[2];
 if(w.length>12||w.length!==+expr[4]+1||i+w.length>x.length||![...x,...w].every(Number.isSafeInteger))return null;
 let sum=0;const terms=[];
 for(let k=0;k<w.length;k++){
  const v=x[i+k]*w[k];
  if(!Number.isSafeInteger(v)||!Number.isSafeInteger(sum+v))return null;
  terms.push('('+x[i+k]+')×('+w[k]+')');
  sum+=v;
 }
 if(!opts.every(v=>/^-?\d+$/.test(v)))return null;
 return decide(q,'correlation',opts.map(v=>+v===sum),'按题给下标取片段，权重不翻转。'+terms.join(' + ')+' = '+sum+'。');
}
function solve(question){
 if(typeof question!=='string'||question.length>2800)return null;
 const p=split(question);
 if(p.broken||p.negative||p.keys.length<2||p.stem.includes('【材料】'))return null;
 const s=clean(p.prompt).replace(/(?:没(?:有)?|不会|不曾)越界/g,'未越界');
 if(/错误|不正确|不满足|不成立|不清|图示|如图|下图|看图|未给出|不确定|条件不足|(?:几|多少)[^?。]{0,22}(?:几|多少)|(?:\?.*){2}|\d+\.\d+|[<>]=?|[÷/]|若改|如果改|改为|换成|非完整|不完整/.test(s))return null;
 const opts=p.keys.map(k=>clean(p.opts[k]).replace(/[。.]$/,''));
 if(new Set(opts).size!==opts.length)return null;
 const q={p,s,opts};
 if(s.includes('σ'))return correlation(q);
 if(/-\d/.test(s))return null;
 if(s.includes('一维数组')&&s.includes('['))return adjacent(q);
 if(/bank/.test(s))return bank(q);
 if(/扇区|相邻(?:的)?lane/.test(s))return sectors(q);
 if(/共享|sharedmemory|halo|分块矩阵乘/.test(s))return shared(q);
 return layout(q)||vector(q);
}
module.exports={solve};
