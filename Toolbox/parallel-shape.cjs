'use strict';
function vectorBounds({s,q,n,pos,emit}){
 const len=n(/(?:向量|数组|数据)(?:总)?(?:长度?|大小|含|共)(?:为|是|=)?(\d+)/)??n(/长度为(\d+)的(?:向量|数组)/);
 const group=n(/(?:每(?:个)?线程|线程[a-z])(?:负责|计算|处理|装入|管理)(?:从[^，,。]{0,18}开始的)?(?:连续)?(\d+)个?(?:项|元素|数|值)/i);
 const t=n(/每(?:个)?(?:线程)?块(?:包含|分配|为|含|有|使用|配置|=)?(\d+)个?线程/);
 if(!pos(len,group,t)||t>1024||group>1024||!/最后|末块|尾块/.test(q)||/跨步|交错|循环|不连续/.test(s))return;
 const rem=(len-1)%(group*t)+1,whole=Math.floor(rem/group),partial=Number(rem%group!==0);
 const why='每块覆盖 '+t*group+' 项，末块有 '+rem+' 项。其中完整线程 '+whole+' 个，部分有效 '+partial+' 个。';
 if(/部分有效|只.*部分/.test(q))return emit(partial,'不完整分组',why);
 if(/全(?:都|部)?有效|完整|全部合法|均有效|均合法|全部在界内/.test(q))
  return emit(whole,'完整分组',why);
 if(/全部无效|无任务|完全无效/.test(q))return emit(t-whole-partial,'空分组',why);
 if(/至少.*有效|有任务/.test(q))return emit(whole+partial,'有效分组',why);
}
function stencil({s,q,n,pos,emit}){
 if(!/滑窗|窗口|卷积|模板|半径/.test(s)||/2维|循环边界|镜像|反射|步长(?:为|=)?(?:[2-9]|\d\d)|膨胀|空洞/.test(s))return;
 const window=s.match(/([a-z])-(\d+)(?:至|到|~)\1\+(\d+)/);
 const r=n(/半径(?:是|为|=)?(\d+)/),left=window?+window[2]:r,right=window?+window[3]:r;
 if(!pos(left,right))return;
 const len=n(/输入(?:向量|数组)?长度?(?:为|=|是)?(\d+)/),threads=n(/(?:启动|发射|配置|总共)(\d+)个?线程/);
 if(pos(len,threads)&&/完整窗口|完整邻域|不允许越界/.test(s)&&!/(?<!无|不)补零|(?<!无|不)填充|padding|从1开始|非零起点/.test(s)){
  const valid=Math.max(0,Math.min(threads,len-right)-left);
  const why='中心下标需落在 ['+left+', '+(len-right-1)+']，与启动范围相交得 '+valid+' 个有效线程。';
  if(/无效|没有合法|无合法|不写|不产生|无法|越界/.test(q))return emit(threads-valid,'滑窗无效线程',why);
  if(/有效|合法输出/.test(q))return emit(valid,'滑窗有效线程',why);
 }
 const k=n(/(\d+)个?(?:连续的?|相邻的?)(?:线程)?块/);
 const out=n(/(?:产生|生成|计算|负责|各算|各自算)(?:连续的?)?(\d+)个?(?:连续的?)?输出/);
 const combinedLength=n(/(\d+)个?输出(?:合并|一起计算|作为1块)/);
 if(combinedLength!=null&&out*k!==combinedLength)return;
 if(pos(k,out)&&k>1&&/内部|无越界|不越界|远离边界|无边界截断/.test(s)&&/合并|共享|去重|复用/.test(s)){
  const separate=k*(out+left+right),combined=k*out+left+right;
  const why='各块分别装入 '+separate+' 项，合并后只有区间的两个外侧需要额外输入，共 '+combined+' 项。';
  if(/少读|节约|减少|少加载|省下|节省|多加载|多读入|多读取/.test(q))return emit(separate-combined,'相邻块复用',why);
  if(/合并后|不同输入|去重后/.test(q))return emit(combined,'去重载入',why);
 }
}
function alias({s,q,n,pos,emit}){
 const m=s.match(/y\*(\d+)\+x<(\d+)/i);
 const x=n(/x(?:=|从|为)0(?:到|至|~|\.{2,3})(\d+)/i),y=n(/y(?:=|从|为)0(?:到|至|~|\.{2,3})(\d+)/i);
 if(!m||!pos(x,y,+m[1],+m[2])||x>4096||y>4096||x*y>250000||!/仅|只|错误|误把|忘/.test(s)||!/写/.test(q))return;
 const hits=new Map();
 for(let j=0;j<=y;j++)for(let i=0;i<=x;i++){
  const addr=j*Number(m[1])+i;
  if(addr<+m[2])hits.set(addr,(hits.get(addr)||0)+1);
 }
 const twice=/2次|恰好两/.test(q);
 if(!twice&&!/重复|多次/.test(q))return;
 const num=[...hits.values()].filter(k=>twice?k===2:k>1).length;
 return emit(num,'重复地址','按启动坐标枚举 y×'+m[1]+'+x，小于 '+m[2]+' 时累计写入次数，再按地址去重计数。');
}
function product({s,q,n,tuple,fn,emit}){
 if(!/矩阵|点积|内积|向量积|乘积/.test(s)||/做了转置|先转置|转置后|加上|偏置|逐元素/.test(s))return;
 const row=s.match(/第(\d+)行(?:向量)?(?:是|为|=|:)(\([-\d,、]+\)|\[[\d,、-]+\])/);
 const col=s.match(/第(\d+)列(?:向量)?(?:是|为|=|:)(\([-\d,、]+\)|\[[\d,、-]+\])/);
 if(!row&&!col&&/左矩阵|矩阵[AB]/i.test(s)&&/右矩阵|矩阵B/i.test(s)&&!/第\d+|求和|平方|元素数|次数|输出尺寸/.test(s)){
  const r=s.match(/(?:左矩阵|矩阵A)(?:的|选中的?|相应|对应|指定的?)?(?:1)?行(?:向量)?(?:为|是|=|:)(\[[\d,、-]+\]|\([-\d,、]+\))/i);
  const k=s.match(/(?:右矩阵|矩阵B)(?:的|选中的?|相应|对应|指定的?)?(?:1)?列(?:向量)?(?:为|是|=|:)(\[[\d,、-]+\]|\([-\d,、]+\))/i);
  if(r&&k&&/输出|结果|元素|点积/.test(s)){
   const a=tuple(r[1]),b=tuple(k[1]);
   if(!a||!b||a.length!==b.length||a.length>64||[...a,...b].some(x=>Math.abs(x)>1e6))return;
   const v=fn.dot(a,b);
   if(v!=null)return emit(v,'矩阵元素计算','将给定行列的对应分量相乘后求和。各项乘积为 '+a.map((x,i)=>x*b[i]).join('、')+'。');
  }
 }
 if(!row||!col||!/结果|积|元素|数值|什么值|多少/.test(q))return;
 const dest=q.match(/第(\d+)行第(\d+)列/);
 if(dest&&(dest[1]!==row[1]||dest[2]!==col[1]))return;
 const a=tuple(row[2]),b=tuple(col[2]);
 if(!a||!b||a.length>64||[...a,...b].some(v=>Math.abs(v)>1e6))return;
 const v=fn.dot(a,b);
 if(v!=null)return emit(v,'行列点积','逐项相乘后求和，'+a.map((x,i)=>'('+x+'×'+b[i]+')').join(' + ')+'。');
}
function filter1(c){
 const {s,q,n,pos,nat,tuple,fn,emit,vector}=c;
 if(!/卷积|相关|滑动|滤波器/.test(s)||!/输出|结果/.test(q)||/循环填充|反射|镜像|多通道/.test(s))return;
 const values=[...s.matchAll(/(?:=|为|:|是|对|用)(\[[-\d,、]+\])/g)].map(m=>tuple(m[1]));
 const stride=n(/步[长幅](?:为|是|=|:)?(\d+)/);
 const d=n(/(?:膨胀率|空洞率)(?:为|是|=|:)?(\d+)/)??1;
 const pad=n(/(?:左右|首尾|2侧|两侧)?(?:各|分别)?(?:补|补零|填充|padding)(?:为|=)?(\d+)/i)??(/无填充|不补零|不填充|valid/i.test(s)?0:undefined);
 if(!pos(stride,d)||!nat(pad)||pad>100||values.length!==2||!values.every(a=>a&&a.length<=128&&a.every(v=>Math.abs(v)<=1e6)))return;
 const [x,z]=values;
 const unflipped=/不(?:做|进行)?(?:核)?翻转|互相关|不反转/.test(s);
 if(!unflipped&&!/先翻转|需翻转|反转卷积核/.test(s))return;
 const w=unflipped?z:z.slice().reverse();
 const len=fn.convOut(x.length,w.length,stride,d,pad);
 if(!pos(len)||len>256)return;
 const out=Array.from({length:len},(_,i)=>fn.dot(w,w.map((_,j)=>x[i*stride+j*d-pad]??0)));
 if(out.some(v=>v==null))return;
 const why='两侧各补 '+pad+' 个零，按步长 '+stride+' 移窗，各窗口与'+(unflipped?'原核':'反转核')+'求点积。';
 if(/从1开始|按1开始|从1计|下标从1|下标自1/.test(s))return;
 const index=/首个输出|第1个输出/.test(q)?0:n(/(?:下标|索引)(?:为|=)?(\d+)(?!\d|开始|起)/,q)??n(/(?:y|out|输出)\[(\d+)\]/i,q);
 if(index!=null&&index<out.length)return emit(out[index],'滑动点积',why);
 if(/向量|序列|依次|数组|分别/.test(q))return vector(out,'滑动点积序列',why);
}
function filter2({s,q,n,pos,fn,emit,vector}){
 const rect=s.match(/输出(?:tile|块)(?:大小)?(?:为|是|=)?(\d+)行[,、]?(\d+)列/i);
 const window=s.match(/(\d+)[×x](\d+)(?:的)?(?:内积|卷积核|窗口)/);
 if(rect&&window&&/内部块|远离边界/.test(s)&&/不同.*输入/.test(q)&&!/多通道|膨胀|空洞|纵向|水平|竖直|横向|字节|圆形|转置/.test(s)){
  const step=n(/步[幅长](?:为|是|=)?(\d+)/);
  const [h,w,a,b]=[rect[1],rect[2],window[1],window[2]].map(Number);
  if(!pos(h,w,a,b,step)||a!==b&&!/高.*宽|行.*列.*行.*列/.test(s))return;
  const rows=a+(h-1)*Math.min(step,a),cols=b+(w-1)*Math.min(step,b);
  return emit(rows*cols,'滑动窗口复用','每移动一格新增的采样点数为步长与窗口长度的较小值。去重后覆盖 '+rows+' 行、'+cols+' 列。');
 }
 if(!/卷积|滑窗|模板|卷积核/.test(s)||/转置卷积|反卷积|多通道|多批|分组卷积|池化/.test(s))return;
 const wh=s.match(/输入(?:图像)?(?:为)?高(?:为|=)?(\d+)[,、]?宽(?:为|=)?(\d+)/);
 const filter=s.match(/核(?:为)?高(?:为|=)?(\d+)[,、]?宽(?:为|=)?(\d+)/);
 const tile=s.match(/(?:负责|产生|计算|输出块为)(\d+)列[,、]?(\d+)行/);
 const k=s.match(/(?:核|窗口)(?:为|是|=)?(\d+)列[,、]?(\d+)行/);
 if(!(wh&&filter)&&!(tile&&k))return;
 function axes(name,def){
  const re=name==='stride'?/(?:水平|横向|水平轴)(?:方向)?(?:输出)?步[幅长](?:为|是|=)?(\d+)/:/(?:水平|横向)(?:方向)?(?:膨胀|空洞)率(?:为|是|=)?(\d+)/;
  const ry=name==='stride'?/(?:竖直|纵向|垂直)(?:方向)?(?:输出)?步[幅长](?:为|是|=)?(\d+)/:/(?:竖直|纵向|垂直)(?:方向)?(?:膨胀|空洞)率(?:为|是|=)?(\d+)/;
  const common=name==='stride'?/步[幅长](?:均为|为|=|是)?(\d+)/:/(?:膨胀|空洞)率(?:均为|为|=|是)?(\d+)/;
  const x=n(re),y=n(ry);
  if(x||y)return [x,y??(name==='stride'?n(/(?:竖直|纵向|垂直)方向为(\d+)/):undefined)];
  const both=n(common)??def;
  return [both,both];
 }
 const [sx,sy]=axes('stride'),[dx,dy]=axes('dilation',/膨胀|空洞/.test(s)?undefined:1);
 if(!pos(sx,sy,dx,dy))return;
 if(tile&&k&&/输入.*元素|装入|读取|载入/.test(q)&&/外接|矩形|包含未采样/.test(s)){
  const w=(+tile[1]-1)*sx+(+k[1]-1)*dx+1,h=(+tile[2]-1)*sy+(+k[2]-1)*dy+1;
  if(!pos(w,h)||!pos(...tile.slice(1).map(Number),...k.slice(1).map(Number)))return;
  return emit(w*h,'输入外接矩形','每轴覆盖跨度等于末输出的起点加上有效核长。宽 '+w+'，高 '+h+'。');
 }
 if(!wh||!filter||!/输出/.test(q))return;
 const px=n(/左右各(?:填充|补)(\d+)/)??(/无填充|不填充/.test(s)?0:undefined);
 const py=n(/上下各(?:填充|补)(\d+)/)??(/无填充|不填充/.test(s)?0:undefined);
 const w=fn.convOut(+wh[2],+filter[2],sx,dx,px),h=fn.convOut(+wh[1],+filter[1],sy,dy,py);
 if(!pos(w,h))return;
 const why='每轴有效核长为 (核长−1)×膨胀率+1。填充后减有效核长，除以步长下取整再加 1，得高 '+h+'、宽 '+w+'。';
 const order=q.match(/\((高|宽)[,、](宽|高)\)/)||q.match(/输出(?:的)?(?:尺寸|形状)?(?:为|按)?(高|宽)[、,和及与×x]*(宽|高)/)||q.match(/(高|宽)[、,和及与×x]+(宽|高)/);
 if(order&&order[1]!==order[2])return vector(order[1]==='高'?[h,w]:[w,h],'卷积输出尺寸',why);
 if(/个数|元素|面积/.test(q))return emit(h*w,'卷积输出规模',why);
}
function resources({s,q,n,pos,emit}){
 if(!/SM|多处理器/i.test(s)||!/驻留|并发|同时/.test(s)||!/忽略.*(?:粒度|取整)|不考虑.*(?:取整|粒度)/.test(s))return;
 const split=s.split(/每(?:个)?(?:线程)?块/);
 if(split.length!==2)return;
 const [sm,block]=split;
 const size=n(/(\d+)个?线程(?!块|束)/,block),regs=n(/(\d+)个?(?:32位)?寄存器/,sm);
 const threadLimit=n(/(\d+)个?线程(?!块|束)/,sm),blockLimit=n(/(\d+)个?(?:线程)?块/,sm);
 const need=n(/至少(?:同时|要)?(?:能|可|保持|保证)?(?:并发|驻留|容纳|放下|放入)(\d+)个?(?:线程)?块/);
 const shared=v=>n(/(\d+)KiB(?:的)?共享(?:内存|存储)/i,v);
 if(!pos(need,size,regs)||size>1024||need>64||blockLimit<need||threadLimit<need*size)return;
 if(/共享/.test(s)&&(!pos(shared(sm),shared(block))||shared(sm)<shared(block)*need))return;
 if(/每(?:个)?线程.*(?:最多|至多|上限|最大).*寄存器|寄存器.*(?:上限|最大)/.test(q)){
  const workers=size*need,v=Math.floor(regs/workers);
  if(!v||v>255)return;
  return emit(v,'驻留约束反解','所需线程数 '+workers+'。寄存器总量 '+regs+' 除以线程数后向下取整。');
 }
}
module.exports=[vectorBounds,stencil,alias,product,filter1,filter2,resources];