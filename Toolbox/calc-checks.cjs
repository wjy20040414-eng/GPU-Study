'use strict';
// Independent checks for quantities. The neural gate never supplies parameters, units or answers.
const Units=require('./units.cjs');
const pos=(...a)=>a.every(n=>Number.isSafeInteger(n)&&n>0&&n<=1e8);
const nat=(...a)=>a.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e8);
function branch(masks,truth,width){
 if(!pos(width)||width>32||masks.length!==truth.length+1||
   masks.some(x=>!Number.isInteger(x)||x<0||x>=2**width))return null;
 return truth.reduce((p,yes,j)=>(p&(yes?masks[j+1]:~masks[j+1]))>>>0,masks[0]);
}
function degree(banks,lanes,stride){
 if(!pos(banks,lanes)||!nat(stride)||lanes>1024||banks>1024)return null;
 const hits=new Map();
 for(let i=0;i<lanes;i++){
  const word=i*stride,b=word%banks;
  if(!hits.has(b))hits.set(b,new Set());
  hits.get(b).add(word);
 }
 return Math.max(...Array.from(hits.values(),words=>words.size));
}
function sectors(index,bytes,unit,base){
 if(!pos(bytes,unit)||!nat(base)||bytes>16||!index.length||index.length>1024||!nat(...index))return null;
 const touched=new Set();
 for(const i of index)for(let j=0;j<bytes;j++)touched.add(Math.floor((base+i*bytes+j)/unit));
 return touched.size;
}
function offset(dims,ix){
 if(!dims.length||dims.length!==ix.length||!pos(...dims)||!nat(...ix)||ix.some((x,i)=>x>=dims[i]))return null;
 const flat=ix.reduce((n,v,j)=>n*dims[j]+v,0);
 return Number.isSafeInteger(flat)?flat:null;
}
function convOut(n,k,stride,dilation,padding){
 if(!pos(n,k,stride,dilation)||!nat(padding))return null;
 const count=1+Math.floor((n+2*padding-(k-1)*dilation-1)/stride);
 return pos(count)?count:null;
}
function dot(a,b){
 if(!a.length||a.length!==b.length||![...a,...b].every(Number.isSafeInteger))return null;
 const x=a.reduce((sum,v,i)=>sum+v*b[i],0);
 return Number.isSafeInteger(x)?x:null;
}
function warpChecks({s,q,num,emit,select}){
 const width=num(/(?:warp|线程束)(?:的)?(?:宽度?|大小|有|包含)(?:为|是|=)?(\d+)/i);
 const blocks=num(/(?:启动|驻留|一共|共计|网格有)(?:了)?(\d+)个?(?:线程)?块/);
 const th=num(/每(?:个)?(?:线程)?块(?:有|含|只有|为)?(\d+)个?线程/);
 if(pos(blocks,th,width)&&/空槽|空lane|浪费.*槽|未使用.*槽/.test(q)&&!/比例|占比|最后一块|仅看|单块|每块.*空槽|%/.test(q)){
  const lanes=Math.ceil(th/width)*width;
  return emit(blocks*(lanes-th),'尾束空槽','每块分配 '+lanes+' 个槽，空槽总数为 '+blocks+'×('+lanes+'−'+th+')。');
 }
 if(/掩码|mask/i.test(q)&&!/(?:位序|反转|反向|先低|从左|popc|位数|活跃线程数)/i.test(s)){
  const values=[...s.matchAll(/(?:掩码|谓词|mask)(?:是|为|=|:)?(0x[0-9a-f]+|(?:0b)?[01]{2,})(?![\da-z])/gi)].map(m=>m[1]);
  const truth=/外(真|假)内(真|假)/.exec(q);
  const steps=truth?truth.slice(1).map(x=>x==='真'):/else|假(?:分支|路径)/i.test(q)?[false]:/if|真(?:分支|路径)/i.test(q)?[true]:[];
  if(!steps.length||values.length!==steps.length+1||!/初始|入口|父|原始|当前/.test(s))return;
  const bits=v=>/^0x/i.test(v)?4*(v.length-2):v.replace(/^0b/i,'').length;
  const parse=v=>/^0x/i.test(v)?parseInt(v.slice(2),16):parseInt(v.replace(/^0b/i,''),2);
  const n=width||bits(values[0]);
  if(values.some(v=>bits(v)!==n))return;
  const result=branch(values.map(parse),steps,n);
  if(result==null)return;
  return select(v=>/^(?:0x[\da-f]+|(?:0b)?[01]+)$/i.test(v)&&bits(v)===n?parse(v)===result:null,
   '路径活跃掩码','从入口开始，真路径与谓词相交，假路径与其补集相交。结果为 '+result.toString(2).padStart(n,'0')+'。');
 }
 const all=num(/(\d+)个?lane(?:全部|全)活跃/i);
 const even=num(/偶数(?:lane|通道)?(?:走|执行)(\d+)条/i),odd=num(/奇数(?:lane|通道)?(?:走|执行)(\d+)条/i);
 const common=num(/(?:汇合|汇聚|合流)后(?:全员|全部|所有线程)?(?:走|执行)(\d+)条/);
 if(pos(all,even,odd,common)&&!(all%2)&&/利用率/.test(q)&&/串行|依次/.test(s)&&!/分支前|汇合前有|先执行/.test(s)){
  const useful=all/2*(even+odd)+all*common,total=all*(even+odd+common);
  return emit(useful/total,'SIMD 利用率','两路各有 '+all/2+' 个活跃通道。汇合后的 '+common+' 条全员执行，有效槽占 '+useful+'/'+total+'。','ratio');
 }
 const only=s.match(/仅(?:有)?lane(\d+)(?:再|额外|还)?执行(\d+)条/i);
 if(only&&/(?:一个|1个)warp.*(?:所有线程|全部线程|全员).*公共指令/i.test(s)&&/空闲.*槽/.test(q)&&!/分支开销计入|不满|部分|尾束/.test(s)){
  const w=width||32;
  if(+only[1]<w&&pos(+only[2]))return emit((w-1)*Number(only[2]),'空闲指令槽','公共段无空闲槽，单通道执行段空闲槽为 ('+w+'−1)×'+only[2]+'。');
 }
 const wraps=num(/(\d+)个?完整(?:warp|线程束)/i),cut=num(/threadIdx\.x<(\d+)/i);
 if(pos(wraps)&&nat(cut)&&/一维/.test(s)&&/发散|分歧/.test(q)&&!/&&|\|\||\+|\*|\/|%|==|!=|部分|掩码/.test(s)&&/未谓词化|实际分支|真实分支|分支体都非空/.test(s)){
  const w=width||32,inside=cut<wraps*w&&cut%w!==0;
  return emit(+inside,'分支发散','按 '+w+' 个线程分组，阈值 '+cut+(inside?' 落在第 '+Math.floor(cut/w)+' 束内部，只有该束分歧。':' 未切开任何完整线程束。'));
 }
 const loop=s.match(/for\((?:int)?([a-z])=0;\1<([a-z])%(\d+);(?:\+\+\1|\1\+\+)\)/i);
 const round=num(/第(\d+)次(?:发射|执行)/),lanes=num(/(?:全束|一束|warp有)(\d+)个?线程/i);
 if(loop&&s.toLowerCase().includes('lane'+loop[2].toLowerCase())&&pos(round,lanes,+loop[3])&&lanes<=1024&&/活跃/.test(q)){
  const n=Array.from({length:lanes},(_,i)=>i%Number(loop[3])).filter(v=>v>=round).length;
  return emit(n,'循环活跃通道','逐通道计数，通道号模 '+loop[3]+' 的余数至少为 '+round+' 才会参与本轮，共 '+n+' 个。');
 }
}
function memoryChecks({s,q,num,emit,select}){
 const count=num(/(\d+)个?(?:[\d]+(?:B|字节))?bank/i);
 const width=num(/(?:warp|线程束)(?:宽度?|大小)(?:为|是|=)?(\d+)/i);
 const n=num(/(\d+)个?(?:lane|通道)/i)||width||(/满warp|完整warp/i.test(s)?32:0);
 if(pos(count,n)&&/共享|shared/i.test(s)&&/冲突|几路/.test(q)&&
   /float(?![234])|int(?![28])|32位字/i.test(s)&&/32位字|4(?:B|字节)/i.test(s)&&
   !/double|half|广播|异或|xor|不足|部分|64位|8(?:B|字节)/i.test(s)){
  const indexing=s.match(/\[([a-z]|\d+)\*(?:lane|i|t)\]/i);
  const pitch=s.match(/\[(\d+)\]\[([a-z])\]/i);
  const column=pitch&&+pitch[1]>=n&&/行主序/.test(s)&&/各读一行|连续行/.test(s)&&/同一列|同列/.test(s);
  if(indexing&&(s.match(/\[[^\]]*\]/g)||[]).length!==1)return;
  if(indexing&&pos(+indexing[1])&&/冲突度|几路冲突/.test(q)){
   const d=degree(count,n,+indexing[1]);
   return emit(d,'共享内存冲突度','按字地址模 '+count+' 分组，同一 bank 最多包含 '+d+' 个不同的字。');
  }
  if(column||indexing&&/^[a-z]$/i.test(indexing[1])){
   const target=/不(?:会)?(?:出现|发生|产生).*冲突|无冲突/.test(q)?1:num(/(\d+)路冲突/);
   if(!pos(target))return;
   const values=[];
   return select(v=>{
    if(!/^\d+$/.test(v)||!pos(+v))return null;
    const d=degree(count,n,+v);if(d===null)return null;
    values.push(d);return d===target;
   },'跨步访问冲突度',()=> '按步长逐个枚举 '+n+' 个通道，将不同字地址按 '+count+' 个 bank 分组，各项的冲突度依次为 '+values.join('、')+'。');
  }
 }
 const words=s.match(/(?:不同的?|一个)(double|float|half|int)(?![a-z\d])/i);
 const distance=num(/(?:相距|相差|间隔|步长)(?:为|是)?(\d+)(?:字节|B)/i);
 const sizes={double:8,float:4,half:2,int:4};
 if(words&&pos(n,distance)&&/跨度|首字节.*末字节/.test(q)&&/包含|含两端|末字节/.test(q)&&!/对齐后|缓存行|扇区|事务|反向/.test(s)){
  const size=sizes[words[1].toLowerCase()];
  if(distance<size)return;
  return emit((n-1)*distance+size,'访问字节跨度','共有 '+(n-1)+' 个起点间隔，末元素还占 '+size+' B。跨度为 '+(n-1)+'×'+distance+'+'+size+' B。','B');
 }
 const seq=s.match(/\[(?:(\d+)\*)?lane(?:\+(\d+))?\]/i);
 const unit=num(/(\d+)(?:字节|B)(?:段|扇区)/i);
 const align=num(/(?:对齐到|对齐至|首地址(?:对齐到|按)?)(\d+)(?:字节|B)/i);
 const type=s.match(/(float|double|half|int)数组/i);
 if(seq&&type&&pos(unit,align,n)&&align%unit===0&&n<=1024&&/对齐/.test(s)&&/满warp|完整warp/i.test(s)&&
    /(?:几|多少)(?:个)?(?:段|扇区)/.test(q)&&!/偏移|仅|非对齐|不对齐|未对齐|掩码|缓存命中|比例|利用率/.test(s)){
  const stride=Number(seq[1]??1),bias=Number(seq[2]??0),size=sizes[type[1].toLowerCase()];
  const hits=sectors(Array.from({length:n},(_,i)=>stride*i+bias),size,unit,0);
  return emit(hits,'合并访存','枚举 '+n+' 个通道的字节地址，以 '+unit+' B 为一段去重，共触及 '+hits+' 段。');
 }
 const arr=s.match(/(float|double|half|int)([a-z_]\w*)((?:\[\d+\]){2,6})/i);
 if(arr&&/行主序|按行连续/.test(s)&&/字节偏移/.test(q)&&!/(?<!无|不|不含|没有)填充|pitch|间距|列主序|对齐|转置|步幅|从1/.test(s)){
  const dims=v=>v.match(/\d+/g).map(Number);
  const refs=[...s.matchAll(/([a-z_]\w*)((?:\[\d+\]){2,6})/ig)];
  if(refs.length!==2||refs[1][1]!==arr[2])return;
  const shape=dims(arr[3]),ix=dims(refs[1][2]),size=sizes[arr[1].toLowerCase()];
  const i=offset(shape,ix);if(i===null)return;
  return emit(i*size,'行主序偏移','从最外维起，逐维乘下一维长度再加下标，线性下标为 '+i+'。每项 '+size+' B，偏移 '+(i*size)+' B。','B');
 }
}
function shapeChecks({s,q,num,emit}){
 const r=num(/半径(?:为|是|=)?(\d+)/);
 if(pos(r)&&/一维.*(?:滑窗|模板|卷积)/.test(s)&&/连续.*输出/.test(s)&&/相邻.*重叠/.test(q)&&
  /内部|不越界/.test(s)&&!/步[幅长](?![为是]?1(?!\d))|膨胀|空洞|间隔|采样/.test(s))
  return emit(2*r,'相邻窗口重叠','步长为 1 时，两块各向交界线外延伸 '+r+' 项，交集为 '+(2*r)+' 项。');
 const out=s.match(/(\d+)[×x](\d+)个?输出/i),k=s.match(/(\d+)[×x](\d+)(?:模板|卷积核|滤波器|窗口)/i);
 const stride=num(/(?:步长|步幅)(?:均|为|是|=)?(\d+)/);
 if(out&&k&&/输入.*元素|输入点/.test(q)&&/去重|不同|至少/.test(s)&&/内部|不越界|无填充/.test(s)&&
    !/膨胀|空洞|通道|跳过|边缘|越界填/.test(s)&&pos(stride,+out[1],+out[2],+k[1],+k[2])&&stride<=Math.min(+k[1],+k[2])){
  const size=i=>(+out[i]-1)*stride+Number(k[i]),w=size(1),h=size(2);
  return emit(w*h,'模板覆盖','每轴覆盖为 (输出长度−1)×步长＋核长。去重后大小为 '+w+'×'+h+'。');
 }
 const input=s.match(/输入宽(?:为)?(\d+)[,、]?高(?:为)?(\d+)/),filter=s.match(/核宽(?:为)?(\d+)[,、]?高(?:为)?(\d+)/);
 if(input&&filter&&/输出.*(?:元素|点).*数/.test(q)&&pos(stride)&&/无填充|不填充|填充为?0/.test(s)&&
   !/转置|反卷积|池化|多批|分组|\d+个?输出通道|步长.{0,7}(?:和|、|×)\d/.test(s)){
  const d=num(/(?:空洞率|膨胀率)(?:为|是|=)?(\d+)/)||1;
  if(/膨胀|空洞/.test(s)&&!/无膨胀|无空洞|(?:空洞率|膨胀率)[为是=]?\d+/.test(s))return;
  const w=convOut(+input[1],+filter[1],stride,d,0),h=convOut(+input[2],+filter[2],stride,d,0);
  if(w&&h)return emit(w*h,'卷积输出尺寸','每轴取 ⌊(输入长度−有效核长)/步长⌋+1，输出宽 '+w+'、高 '+h+'，共 '+(w*h)+' 项。');
 }
}
function countChecks({s,q,num,emit}){
 const stride=s.match(/(?:^|[,;:(]|遍历)([a-z])=([a-z]);\1<(\d+);\1\+=(\d+)/i);
 const rounds=num(/(?:执行|迭代)(\d+)(?:轮|次)/);
 if(stride&&pos(rounds,+stride[3],+stride[4])&&/线程数|多少.*线程/.test(q)&&!/至少|至多|超过|break|return|continue|不满/.test(s)){
  const step=+stride[4],limit=+stride[3],g=stride[2];
  const range=s.match(/([a-z])(?:在|从|=)0(?:到|至|~)(\d+)/i);
  if(!range||g!==range[1]||+range[2]!==step-1)return;
  const whole=Math.floor(limit/step),rem=limit%step;
  return emit(iterations(step,limit,rounds),'网格步长迭代',
   '按步长 '+step+' 整除，商 '+whole+'、余 '+rem+'。前 '+rem+' 个线程比其余线程多执行一轮。');
 }
 const row=s.match(/第([一二三四五六七八九]|\d+)行(?:是|为|=)\(([-\d,]+)\)/),col=s.match(/第([一二三四五六七八九]|\d+)列(?:是|为|=)\(([-\d,]+)\)/);
 if(row&&col&&/矩阵积|矩阵乘|乘积|AB/.test(q)&&q.includes('第'+row[1]+'行')&&q.includes('第'+col[1]+'列')&&!/转置|偏置/.test(s)){
  const a=row[2].split(',').map(Number),b=col[2].split(',').map(Number);
  const dim=[...s.matchAll(/(\d+)[×x](\d+)/g)];
  if(dim.length!==2||+dim[0][2]!==a.length||+dim[1][1]!==b.length||/,,|,\)|\(,/.test(s))return;
  const n=dot(a,b);
  if(n!==null)return emit(n,'矩阵元素点积',a.map((z,i)=>'('+z+')×('+b[i]+')').join(' + ')+' = '+n+'。');
 }
 const binary=num(/(\d+)个?(?:二路|双路|两路)分支块/),nodes=num(/共(?:有)?(\d+)个?(?:基本)?块/);
 if(pos(binary,nodes)&&nodes>binary+1&&/单出口|唯一出口/.test(s)&&/其余非出口块.*(?:1|一)个后继/.test(s)&&/边数|几条边/.test(q))
  return emit(nodes-1+binary,'CFG 出度求和','出口没有出边，其余 '+(nodes-1)+' 块各计一条，'+binary+' 个二路块再各加一条。');
 const w=num(/(?:warp宽|线程束宽)(?:度)?(?:为|是|=)?(\d+)/i);
 const cap=s.match(/SM(?:上限|最多|可驻留)(\d+)个?warp[,、](\d+)个?块[,、](\d+)个?寄存器[,、](\d+)KiB共享内存/i);
 const threads=num(/每块(\d+)个?线程/),regs=num(/每线程(\d+)个?寄存器/),shared=num(/每块(\d+)KiB共享内存/i);
 if(cap&&pos(w,threads,regs,shared,...cap.slice(1).map(Number))&&/占用率|occupancy/i.test(q)&&/忽略.*粒度/.test(s)&&!/变化|改[成为]|增加|上调|至少|降低|动态|另外|额外/.test(s)){
  const per=Math.ceil(threads/w),limits=[Math.floor(+cap[1]/per),+cap[2],Math.floor(+cap[3]/(regs*threads)),Math.floor(+cap[4]/shared)];
  const active=per*Math.min(...limits);
  if(active>0)return emit(active/+cap[1],'SM 理论占用率','按 warp、块数、寄存器和共享内存分别可驻留 '+limits.join('、')+' 块，取最小值。占用率为 '+active+'/'+cap[1]+'。','ratio');
 }
}
// Coverage is determined by parameter and target recognition, never by the closest training question.
function mixed(shape,width,predicate){
 const [nx,ny,nz]=shape;
 const n=nx*ny*nz;
 if(!pos(nx,ny,nz,width)||width>1024||n>1024)return null;
 const groups=[];
 for(let i=0;i<n;i++){
  const w=Math.floor(i/width);
  groups[w]=(groups[w]||0)|(predicate(i%nx,Math.floor(i/nx)%ny,Math.floor(i/(nx*ny)))?1:2);
 }
 return groups.filter(mask=>mask===3).length;
}
function iterations(step,end,times){
 if(!pos(step)||!nat(end,times))return null;
 const base=Math.floor(end/step),extra=end%step;
 return times===base?step-extra:times===base+1?extra:0;
}
function grouped({s,q,num,emit}){
 const width=num(/(?:宽度?|每组至多)(\d+)/)||num(/(\d+)线程(?:逻辑束|warp)/i)||num(/每个?warp含连续的?(\d+)/i)||num(/(\d+)个?线程组成一个warp/i);
 const active=s.match(/活跃(?:lane|通道)(?:为|是|=)(\d+(?:[、,]\d+)+)/i);
 const size=num(/按(\d+)线程连续分片/);
 if(active&&pos(size,width)&&width%size===0&&/每拍.*非空一片/.test(s)&&/跳过全空片/.test(s)&&/几拍|周期数/.test(q)){
  const ids=active[1].split(/[、,]/).map(Number);
  if(ids.some(x=>x>=width))return;
  const count=new Set(ids.map(x=>Math.floor(x/size))).size;
  return emit(count,'非空分片','每 '+size+' 个通道一片，对活跃编号整除后去重，非空片数为 '+count+'。');
 }
 const groups=s.match(/分别(?:只有|有)(\d+(?:[、,]\d+)+)个?(?:活跃线程|线程去路径)/);
 if(groups&&pos(width)&&/重组/.test(s)&&!/不允许|不能|禁止|不可/.test(s)&&/最少.*发射/.test(q)){
  const counts=groups[1].split(/[、,]/).map(Number);
  if(counts.some(x=>x>width))return;
  const total=counts.reduce((a,b)=>a+b);
  if(/只看这一路/.test(s)&&/同一路径/.test(s))
   return emit(Math.ceil(total/width),'动态线程束重组','同一路径合计 '+total+' 个线程，除以 '+width+' 向上取整。');
  if(/满员/.test(s)&&/其余线程去路径/.test(s)&&/两条路径的第一条指令/.test(s)&&
     num(/(\d+)个满员/)===counts.length&&num(/每组至多(\d+)/)===num(/(\d+)线程warp/i)){
   const rest=counts.length*width-total;
   return emit(Math.ceil(total/width)+Math.ceil(rest/width),'分路径重组','两条路径分别有 '+total+' 和 '+rest+' 个线程，分别除以 '+width+' 向上取整后相加。');
  }
 }
 const n=num(/一维线程块有(\d+)个?线程/);
 const divisor=s.match(/\(([a-z])\/(\d+)\)%(\d+)/);
 const dim=s.match(/blockDim(?:为|=)?\((\d+),(\d+),(\d+)\)/i),pred=s.match(/threadIdx\.([xyz])%(\d+)/i);
 if(pos(width)&&/保留.*分支/.test(s)&&/发散|分歧|不同的分支/.test(q)&&/是否为0/.test(s)&&!/&&|\|\||提前|退出|谓词|掩码/.test(s)){
  let answer;
  if(dim&&pred&&pos(+pred[2]))answer=mixed(dim.slice(1).map(Number),width,(...v)=>v['xyz'.indexOf(pred[1])]%Number(pred[2]));
  if(n&&divisor&&pos(+divisor[2],+divisor[3])&&s.includes(divisor[1]+'=threadIdx.x'))
    answer=mixed([n,1,1],width,x=>Math.floor(x/Number(divisor[2]))%Number(divisor[3]));
  if(answer!=null)return emit(answer,'线程束分歧','按 x 最快的顺序枚举真实线程，每 '+width+' 个一组，同时包含真值和假值的组有 '+answer+' 个。');
 }
 const blocks=num(/网格有(\d+)个?(?:线程)?块/),th=num(/每块(\d+)个?线程/);
 if(pos(blocks,th,width)&&/槽位没有对应.*线程/.test(q)&&/合计|一共|总计/.test(q)&&/独立划分/.test(s))
  return emit(blocks*(Math.ceil(th/width)*width-th),'尾束空槽','每块线程数单独按 '+width+' 向上补齐，再把各块的空位相加。');
 const code=s.match(/([a-z])=blockIdx\.x\*(\d+)\+threadIdx\.x;\1<(\d+);\1\+=(\d+)/);
 const times=num(/恰好执行(\d+)次/),grid=num(/(\d+)个?一维块/);
 if(code&&pos(th,grid)&&nat(times)&&+code[2]===th&&+code[4]===grid*th&&!/break|continue|return/.test(s)&&/线程.*多少|多少.*线程/.test(q)){
  const count=iterations(+code[4],+code[3],times);
  return emit(count,'网格步长迭代','总线程数和循环步长均为 '+code[4]+'，用 '+code[3]+' 除以步长，按商与余数分配迭代次数。');
 }
}
function tiles({s,q,num,emit}){
 if(/稀疏|部分|末块|最后一轮|越界|不完整|边界|批量|精度转换/.test(s))return;
 const out=s.match(/(\d+)[×x](\d+)个?输出/),k=num(/(?:内积长度|本轮公共维)(?:为|取|=)?(\d+)/);
 if(out&&pos(k,+out[1],+out[2])&&/子块.*(?:从全局|装入|读入).*一次/.test(s)&&
    /(?:读取|装入).*多少.*(?:元素|标量)/.test(q)&&!/不同轮|重复读|填充/.test(s)){
  const m=+out[1],n=+out[2],step=num(/沿内积维每次处理(\d+)/);
  if(step&&k%step)return;
  return emit(k*(m+n),'矩阵分块读入量','两个输入块分别需要 '+m+'×'+k+' 和 '+k+'×'+n+' 个标量，共 '+k*(m+n)+' 个。');
 }
 const shape=s.match(/输出有(\d+)行(\d+)列/),ab=s.match(/A(?:为|=)(\d+)×(\d+)[,、]B(?:为|=)(\d+)×(\d+)/);
 const times=num(/执行(\d+)次(?:浮点)?(?:融合乘加|FMA)/i);
 if(pos(times)&&/矩阵乘/.test(s)&&/(?:总|共计).*(?:FLOP|浮点操作)/i.test(q)&&
   /(?:每次算|乘加计)2次?(?:FLOP|浮点操作)/i.test(s)&&!/转置|加偏置/.test(s)){
  const m=Number(shape?.[1]||ab?.[1]),n=Number(shape?.[2]||ab?.[4]);
  if(!pos(m,n)||(ab?+ab[2]!==times||+ab[3]!==times:k!==times))return;
  return emit(2*m*n*times,'矩阵浮点运算量','输出 '+m+'×'+n+' 项，每项 '+times+' 次融合乘加，每次计两次浮点操作。');
 }
 const stride=s.match(/\[(\d+)\*([a-z])(?:\+\d+)?\]/i),rng=s.match(/编号([a-z])为0(?:至|到|~)(\d+)/);
 const bytes=num(/元素大小(?:为|=)(\d+)字节/);
 if(rng&&stride&&pos(bytes,+stride[1])&&rng[1]===stride[2]&&nat(+rng[2])&&/每个lane/i.test(s)&&/包含中间空隙/.test(s)&&/区间.*长/.test(q))
  return emit((+rng[2]*Number(stride[1])+1)*bytes,'跨步访问跨度','末元素起点与首元素起点相隔 '+rng[2]+'×'+stride[1]+' 项，再包含末元素自身。','B');
}
function solve(t){
 if(!t||t.broken||t.negative||t.common||t.keys.length<2||!t.stem||t.stem.length>900||
    /[⁰¹²³⁴⁵⁶⁷⁸⁹]|题干有误|以下不|错误的|不正确|题设不|无法确定|修改为|改为/.test(t.raw))return null;
 const s=t.stem.replace(/\s+/g,'').replace(/[−–]/g,'-'),q=t.target.replace(/\s+/g,'');
 let conflict=false;
 const num=re=>{
  const values=[...s.matchAll(new RegExp(re.source,re.flags+'g'))].map(m=>Number(m[1]));
  if(new Set(values).size>1)conflict=true;
  return values[0]??NaN;
 };
 if(/(?:宽度?|大小|粒度)(?:为|是|=)?0(?![\d.])/.test(s))return null;
 function select(fn,kind,why){
  const flags=t.keys.map(k=>fn(t.opts[k].trim()));
  if(flags.some(x=>typeof x!=='boolean'))return null;
  const keys=t.keys.filter((_,i)=>flags[i]);
  if(!keys.length||keys.length!==1&&t.mode!=='multi')return null;
  return {choice:keys.join(''),kind,explanation:typeof why==='function'?why():why};
 }
 function emit(value,kind,why,unit=''){
  if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER||t.mode==='multi')return null;
  const percent=unit==='ratio'&&t.keys.every(k=>/%$/.test(t.opts[k]));
  const target=percent?value*100+'%':unit==='B'?value+' B':String(value);
  const key=Units.match(t.opts,target)?.key;
  if(!key)return null;
  return {choice:key,kind,explanation:why+' 计算结果为 '+target+'。'};
 }
 const ctx={s,q,num,emit,select};
 const hits=[];
 for(const check of [warpChecks,memoryChecks,shapeChecks,countChecks,grouped,tiles]){
  conflict=false;
  const answer=check(ctx);
  if(answer&&conflict)return null;
  if(answer)hits.push(answer);
 }
 if(!hits.length)return require('./parallel-parse.cjs').solve(t,module.exports);
 return hits.length===1?hits[0]:null;
}
module.exports={solve,mixed,iterations,branch,degree,sectors,offset,convOut,dot};