'use strict';
// Distinguish input length, number of launched threads, index, and byte offsets.
function index1({s,q,n,emit,nat,pos}){
 if(!/1维|一维|blockDim\.x/i.test(s)||/2维|3维|偏移|步长|循环|每线程处理|跨步|每个线程处理/.test(s))return;
 const block=n(/(?:blockDim\.x|块长|块大小)(?:为|是|=)?(\d+)/i);
 const bid=n(/(?:blockIdx\.x|块号)(?:为|是|=)(\d+)/i);
 const tid=n(/(?:threadIdx\.x|块内(?:下标|编号))(?:为|是|=)(\d+)/i);
 if(!pos(block)||!nat(bid,tid)||tid>=block||block>1024)return;
 if(/全局.*(?:下标|索引|编号)/.test(s)&&!/从1开始|加上|再加|减去/.test(s))
  return emit(block*bid+tid,'全局下标','前面 '+bid+' 块各有 '+block+' 个线程，加上块内编号 '+tid+'。');
}
function line(c){
 const {s,q,n,pos,emit}=c;
 if(/卷积|循环|二维|2维|3维|每次|交错|跨步|网格步长|共享|网格有|每个块内只有|分歧|分支|发散|warp|线程束|重叠|halo|偏移|每线程.*字节/i.test(s))return;
 const length=n(/(?:输入|向量|数组|数据|输出)(?:的)?(?:长度?|含|共|有|共有|包含)(?:是|为|=|:)?(\d+)/);
 const threads=n(/每(?:个)?(?:线程)?块(?:启动|含有|含|分配|使用|有|为|=|配置)?(\d+)个?线程/);
 const pack=n(/(?:每(?:个)?|1)线程(?:各)?(?:负责|处理|计算|对应)(?:连续的?)?(\d+)个?(?:项|元素|数据|数值)/);
 const single=/(?:一|1|单个?|每个?)线程(?:只)?(?:处理|计算|对应|负责)(?:1个?|单个?)(?:项|元素|数)/.test(s);
 const g=pack??(single?1:undefined);
 if(!pos(g,length,threads)||threads>1024||g>1024)return;
 const grid=n(/(?:发射|有|共|包含|启动|配置)(\d+)个?(?:线程)?块/);
 if(grid&&g===1&&/越界线程|无效线程/.test(q)&&!/末块|最后|每块.*(?:越界|无效)|尾块/.test(q)&&grid*threads>=length)
  return emit(grid*threads-length,'全网格越界线程','发射 '+grid+'×'+threads+' 个线程，只有 '+length+' 项合法数据。');
 const blocks=Math.ceil(length/(threads*g)),rest=length-(blocks-1)*threads*g;
 const why='每块处理 '+threads*g+' 项，按 '+length+' 项向上取整需 '+blocks+' 块，最后一块剩 '+rest+' 项。';
 if(/(?:最少|至少|需要|发射).*(?:多少|几)个?(?:线程)?块|最少块数/.test(q)&&!/末块|最后/.test(q))return emit(blocks,'所需块数',why);
 if(!/最少|最小|刚好覆盖|向上取整/.test(s)||!/(?:末块|最后1?个?块|尾块)/.test(q))return;
 if(g===1&&/有效线程|合法线程|未越界|线程(?:仍|是)?有效/.test(q))return emit(rest,'一维末块',why);
 if(g===1&&/无效线程|越界|线程(?:是)?无效/.test(q))return emit(threads-rest,'一维末块',why);
}
function index2({s,q,n,pos,nat,emit}){
 if(!/行主序|列主序|按行连续|行优先|列优先/.test(s)||/转置|pitch|padding|填充|从1开始|从1计|下标自1|分块|首地址|步长/.test(s))return;
 const dims=s.match(/(\d+)行[,、]?(\d+)列/),rc=s.match(/(?:元素|坐标|下标)(?:为)?\((\d+)[,、](\d+)\)/)||s.match(/第(\d+)行第(\d+)列/);
 const cols=dims?+dims[2]:n(/每行(?:共|有|含|包含)?(\d+)个?(?:项|元素)/);
 const rowMajor=/行主序|按行连续|行优先/.test(s);
 if(!rc||!pos(cols)||!nat(+rc[1],+rc[2])||+rc[2]>=cols||!rowMajor&&!dims||dims&&+rc[1]>=+dims[1]||!/从零|从0|0起|零起|0开始|行列号均从0/.test(s))return;
 if(/线性(?:下标|索引|编号)|1维下标/.test(q)&&!/字节/.test(q)){
  const major=rowMajor?+rc[1]:+rc[2],minor=rowMajor?+rc[2]:+rc[1],pitch=rowMajor?cols:+dims[1];
  return emit(major*pitch+minor,'矩阵存储下标',(rowMajor?'按行':'按列')+'存储。线性编号为 '+major+'×'+pitch+'+'+minor+'。');
 }
}
function conv1({s,q,n,pos,nat,fn,emit}){
 if(!/1维|输入长度|半径/.test(s)||!/卷积|滑窗|窗口|模板|滤波/.test(s)||/2维|反卷积|转置|多通道|分组|边界处|循环填充|输出填充/.test(s))return;
 const input=n(/输入(?:序列)?长(?:度)?(?:为|=|是)?(\d+)/);
 const r=n(/半径(?:为|是|=)?(\d+)/);
 const kernel=n(/(?:卷积核|核|滤波器|窗口)(?:宽度?|长度?|尺寸|大小)(?:为|=|是)?(\d+)/)??(r==null?undefined:2*r+1);
 const stride=n(/步[幅长](?:是|=|为|取)?(\d+)/);
 const d=n(/(?:膨胀率|空洞率)(?:是|=|为|取)?(\d+)/)??(/膨胀|空洞/.test(s)&&!/不膨胀|无膨胀/.test(s)?undefined:1);
 if(!pos(kernel,d,stride)||kernel>8192)return;
 const padding=n(/(?:左右|两侧|2侧|首尾|两端|2端)?(?:各|均)?(?:补|填充|padding)(?:为|=)?(\d+)/i)??(/无填充|不填充|无补零|不补零|valid/i.test(s)?0:undefined);
 if(pos(input)&&nat(padding)&&/输出(?:序列)?(?:的)?长度|输出有几|输出.*多少.*元素/.test(q)){
  if(/左补|右补|合计填充|总共补/.test(s))return;
  const m=fn.convOut(input,kernel,stride,d,padding);
  if(m)return emit(m,'一维输出长度','有效核长 '+((kernel-1)*d+1)+'，填充后输入长度 '+(input+2*padding)+'，有效中心按步长 '+stride+' 排列。');
 }
 const out=n(/(?:连续(?:计算|生成|处理|的)?|计算内部)(\d+)个?(?:内部)?输出/);
 if(pos(out)&&stride===1&&d===1&&/内部|远离边界/.test(s)&&/输入/.test(s)&&/连同|含两侧|含2侧|包括/.test(q)&&/halo/i.test(q)&&/元素/.test(q)&&!/不同|截断|相邻块|合并|单侧|边缘/.test(s))
  return emit(out+kernel-1,'含两侧边界的输入长度','步长为 1，每增加一个输出只增加一个输入。总长度等于输出长度加窗口宽度减一。');
 if(pos(out)&&/不同.*输入|输入.*不同/.test(q)&&/内部|远离边界|均不越界|不靠边界/.test(s)&&kernel*out<=100000&&!/相邻块|(?<!窗口)合并|多块/.test(s)){
  const indices=new Set();
  for(let j=0;j<out;j++)for(let z=0;z<kernel;z++)indices.add(j*stride+z*d);
  return emit(indices.size,'滑窗输入复用','将 '+out+' 个窗口的每一个采样下标放入集合，重复加载只计一次。');
 }
}
function vectors({s,q,n,pos,fn,tuple,emit}){
 if(!/点积|内积/.test(q)||/矩阵|转置|乘加|归一化|浮点|维度|长度|次数|多少次|平方/.test(s))return;
 const a=[...s.matchAll(/(?:\([-\d,、]+\)|\[[-\d,、]+\])/g)].map(m=>tuple(m[0]));
 if(a.length!==2||!a[0]||!a[1]||a[0].length!==a[1].length||a[0].length>32||a.flat().some(x=>Math.abs(x)>1e6))return;
 return emit(fn.dot(...a),'向量点积','相同位置的元素分别相乘，累加 '+a[0].length+' 个乘积。');
}
function masks({s,q,emit}){
 if(!/掩码|mask/i.test(s)||/谓词|位图|路径|翻转|按位|相与|无效|不活跃|初始.*之后|改为|清除|退出/.test(s))return;
 let v=s.match(/(?:活跃|活动|有效)(?:掩码|mask)(?:是|为|:|=)?(0x[\da-f]+|(?:0b)?[01]{2,})(?![\da-z])/i);
 if(!v){
  const u=s.match(/用(0x[\da-f]+|(?:0b)?[01]+)表示(\d+)个?(?:lane|通道|线程)的活跃掩码/i);
  if(u&&+u[2]===((/^0x/i.test(u[1]))?(u[1].length-2)*4:u[1].replace(/^0b/i,'').length))v=u;
 }
 if(v&&/几(?:个|条)|多少|数目|数量/.test(q)&&!/第几|最高|最低|字节/.test(q)){
  const b=/^0x/i.test(v[1])?Number(v[1]).toString(2):v[1].replace(/^0b/i,'');
  if(b.length<=32)return emit(b.split('1').length-1,'活跃掩码计数','按每个置位对应一个活跃通道，统计 '+b+' 中 1 的个数。');
 }
}
function capacity({s,q,n,pos,emit}){
 if(/额外|另有|另需|动态|加上|降低|提高|调节|寄存器|阶梯|分配粒度|变化|其他线程|不对齐|偏移/.test(s))return;
 if(/占用率|occupancy/i.test(q)&&/SM/i.test(s)){
  const cap=n(/(?:最多|上限|至多)(?:为|是|能)?(?:容纳|支持|驻留)?(\d+)个?(?:warp|线程束)/i);
  const active=n(/(?:当前|目前|实际|现)(?:共有|仅有|有|为)?(\d+)个?活跃(?:warp|线程束)/i);
  if(pos(cap,active)&&active<=cap)return emit(active/cap,'活跃束占用率','活跃束 '+active+' 个，最大束数 '+cap+'。','ratio');
 }
 if(/驻留/.test(q)&&/共享内存/.test(s)&&/仅考虑|只考虑/.test(s)){
  const cap=n(/共享内存(?:容量|总量|上限|总共)(?:为|是|=|有)?(\d+)KiB/i);
  const used=n(/每(?:个)?(?:线程)?块(?:静态)?(?:占用|使用|需要)(\d+)KiB/i);
  if(pos(cap,used))return emit(Math.floor(cap/used),'共享内存驻留上界','可用 '+cap+' KiB，每块使用 '+used+' KiB，整块向下取整。');
 }
 if(/扇区/.test(q)&&/首字节在扇区边界|起点与扇区对齐/.test(s)&&!/跨步|间隔|不连续|每(?:个)?线程/.test(s)){
  const size=n(/(\d+)(?:字节|B)(?:的)?扇区/i);
  const span=n(/(\d+)(?:字节|B)(?:的)?区间/i)??n(/区间长度(?:为|是)?(\d+)(?:字节|B)/i);
  if(pos(size,span)&&/多少个?|几个|扇区数/.test(q))return emit(Math.ceil(span/size),'对齐区间覆盖','从扇区边界开始，'+span+' 字节按 '+size+' 字节向上取整。');
 }
}
function lastIndex({s,q,n,pos,emit}){
 if(!/1维/.test(s)||!/最后1?个?线程的?(?:全局)?(?:编号|下标|索引)|最大全局(?:索引|下标|编号)/.test(s)||!/从0|由零起|由0起|从零|第1个编号为0/.test(s)||/有效|仅有|越界|掩码|偏移|起始地址|部分|步长|最后1?个?块/.test(s))return;
 const b=n(/(?:发射|共|启动|包含|有)(\d+)个?(?:线程)?块/);
 const t=n(/每个?(?:线程)?块(?:含有|含|使用|有|为|=)?(\d+)个?线程/);
 if(pos(b,t)&&t<=1024)return emit(b*t-1,'最后线程编号','共 '+b+'×'+t+' 个线程。编号从零开始，最后的编号是总数减一。');
}
module.exports=[lastIndex,capacity,index1,line,index2,conv1,vectors,masks];
