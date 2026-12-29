'use strict';
const {shape}=require('./calculator.cjs');
const ceil=Math.ceil,floor=Math.floor;
function image(a,bx,by,warp){
 const {s,ask,emit,many,one,pos,nat,requireFact}=a;
 if(!pos(bx,by)||bx*by>1024||/同时越界|均越界|都越界|多张|每个?线程(?:计算|处理)?(?:两个|多个|[2-9])|每个?像素.{0,3}多个线程|每行一个warp|y最快|轴交换|偏移|前缀和|缩放|halo|滑动|卷积|转置|旋转|每个?线程块计算/.test(s))return;
 const [lw,lh]=many(/(?:局部|块内)x(?:小于|<)(\d+)(?:且|和|,|&&)(?:局部)?y(?:小于|<)(\d+)/);
 const w=one(/(?<!warp|线程束|块)(?:图像|图片)?宽(?:度)?(?:为|是|=)?(\d+)(?:个?像素)?(?=[,。;高])/,/(?:图像|图片)(\d+)列/);
 const h=one(/(?:图像|图片)?高(?:度)?(?:为|是|=)?(\d+)/,/(?:图像|图片)\d+列,?(\d+)行/);
 const [wi,hi]=many(/(\d+)\*(\d+)的?(?:图像|图片)/,/(?:图像|图片)(?:为|是|大小为|尺寸为)?(\d+)\*(\d+)/);
 const W=w??wi,H=h??hi;
 requireFact((w==null||wi==null||w===wi)&&(h==null||hi==null||h===hi));
 const tail=/右下|末块|最后一(?:个)?(?:线程)?块/.test(ask);
 const local=nat(lw,lh);
 const scoped=local||tail;
 if(local){
  requireFact(lw<=bx&&lh<=by&&/有效|界内|范围内/.test(s)&&W==null&&H==null);
 }else if(!pos(W,H)||!/每个?线程(?:对应|处理|计算|负责|负责处理)?(?:1个?|一个)像素|最小|向上取整|进位覆盖|分别进位/.test(s))return;
 if(/指定|任意|每块|每个(?:线程)?块|第\d+块|块号|blockidx|每行|每列/.test(ask)||/额外启动|多启动|额外一块|多一块/.test(s))return;
 const nx=ceil(W/bx),ny=ceil(H/by);
 const dx=local?lw:tail?W-(nx-1)*bx:W,dy=local?lh:tail?H-(ny-1)*by:H;
 const g=dx&&dy?shape({w:dx,h:dy,bx,by,warp}):{warps:ceil(bx*by/warp),mixed:0,threads:bx*by,blocks:1};
 if(!g)return;
 if(scoped&&a.t.mode==='multi'){
  let active=0;
  for(let start=0;start<bx*by;start+=warp){
   for(let i=start;i<Math.min(start+warp,bx*by);i++){
    if(i%bx<dx&&floor(i/bx)<dy){active++;break;}
   }
  }
  const flags=a.options.map(v=>{
   const m=v.replace(/一个/g,'1个').match(/^(?:该块)?(?:只有|恰有|有)(\d+)个?(线程对应有效像素|线程越界|warp同时包含有效和越界线程|warp至少包含一个有效线程|warp至少包含1个有效线程)$/);
   if(!m)return;
   const n=m[2].includes('越界线程')?g.mixed:m[2].includes('warp')?active:m[2].includes('有效')?dx*dy:bx*by-dx*dy;
   return +m[1]===n;
  });
  return a.choose('末块线程与分歧',flags,'末块有效范围 '+dx+'×'+dy+'，越界 '+(bx*by-dx*dy)+' 个线程，含有效线程的束数为 '+active+'，其中 '+g.mixed+' 束真假混合。');
 }
 const lead=scoped?'块内有效区域 '+dx+'×'+dy+'。':'网格为 '+nx+'×'+ny+' 块，每块 '+bx+'×'+by+' 个线程。';
 if(/(?:warp|线程束|几束)/.test(ask)){
  const mixed=/发散|分歧|真(?:和|与|也有|又有|也含)?假|有效.*无效|部分越界|有真.*有假/.test(ask);
  if(/占比|比例|利用率|指令|掩码|编号|至少有一个|完全有效|无效warp|全真|全假/.test(ask))return;
  const uniform=/(?:未|不|无|没有)(?:发生|出现)?(?:分支)?(?:发散|分歧)/.test(ask);
  if(mixed||/总共|合计|启动|生成|总数/.test(ask)&&!/有效|无效|活跃/.test(ask)){
   const n=mixed?(uniform?g.warps-g.mixed:g.mixed):g.warps;
   return emit('图像网格线程束',n,'warps',lead+'按 x 最快，每 '+warp+' 线程一束。共 '+g.warps+' 束，其中 '+g.mixed+' 束同时含有效和越界线程，所求为 '+n+' 束。');
  }
  return;
 }
 if(/比例|百分|编号|下标|坐标|每个|每束|第一|首个|地址/.test(ask))return;
 if(/线程/.test(ask)&&!/线程块(?:数|总数)/.test(ask)){
  const invalid=/无效|越界|未参与/.test(ask),valid=/有效|界内/.test(ask);
  if(invalid&&valid)return;
  if(!invalid&&!valid&&!/启动|总共|总数|合计/.test(ask))return;
  const n=invalid?g.threads-dx*dy:valid?dx*dy:g.threads;
  return emit('图像线程覆盖',n,'threads',lead+'启动 '+g.threads+' 个线程，有效 '+dx*dy+' 个，越界 '+(g.threads-dx*dy)+' 个。');
 }
 if(!scoped&&/多少个?(?:线程)?块|线程块数/.test(ask))return emit('最小网格块数',g.blocks,'blocks',lead+'最小覆盖需 '+g.blocks+' 块。');
}
function warpMapping(a,bx,by,bz,warp){
 const {s,ask,emit,many,one,tuple,nat,pos,requireFact}=a;
 if(!pos(bx,by,bz)||bx*by*bz>1024||/y最快|z最快|x最慢|列优先|按列/.test(s))return;
 const linear=one(/块内线性(?:号|编号|下标|索引)(?:为|是|=)?(\d+)/);
 if(linear!=null&&/threadidx|线程坐标/.test(ask)&&linear<bx*by*bz){
  const v=[linear%bx,floor(linear/bx)%by,floor(linear/(bx*by))];
  return tuple('反解线程坐标',v,'按 x 最快，线性号依次对 '+bx+'、'+by+' 做商余分解，坐标为 ('+v+')。');
 }
 const [x,y,z=0]=many(/(?:线程(?:号|坐标)?|threadidx)(?:为|是|=)?\((\d+),(\d+)(?:,(\d+))?\)/);
 if(nat(x,y,z)){
  requireFact(x<bx&&y<by&&z<bz);
  const n=x+bx*(y+by*z);
  const why='块内线性编号 '+x+'+'+bx+'×('+y+'+'+by+'×'+z+')='+n+'，每束 '+warp+' 线程。';
  if(/warp.*lane/.test(ask))return tuple('线程束与通道号',[floor(n/warp),n%warp],why+'商和余数对应束号与 lane。',/^\(?(?:warp)?(\d+),(?:lane)?(\d+)\)?$/);
  if(/块内线性(?:编号|号|索引|下标)/.test(ask))return emit('块内线性编号',n,'scalar',why);
 }
 const w=one(/编号(?:为|是|=)?(\d+)的?warp/,/第(\d+)个?warp/,/warp(?:编号|号)?(?:为|是|=)?(\d+)覆盖/);
 if(w!=null&&w*warp<bx*by&&bz===1&&/覆盖/.test(ask)&&!/全局|无效|有效|越界/.test(ask)){
  if(/第[1-9]/.test(ask)&&!/零基|从0/.test(s))return;
  const lo=floor(w*warp/bx),hi=floor((Math.min((w+1)*warp,bx*by)-1)/bx);
  const why='束号 '+w+' 的块内首尾编号分别整除 '+bx+'，覆盖行 '+lo+' 到 '+hi+'。';
  if(/几|多少/.test(ask)&&/局部行|行号/.test(ask))return emit('线程束覆盖行数',hi-lo+1,'rows',why);
  if(/threadidx\.y|哪些行/.test(ask))return tuple('线程束覆盖范围',[lo,hi],why,/^(?:仅)?(\d+)(?:(?:到|至|~|-)(\d+))?$/);
 }
}
function sequence(a){
 const {s,ask,one,many,nat,pos,emit,tuple}=a;
 const [start,limit,step]=many(/for\([a-z]=(\d+);[a-z]<(\d+);[a-z]\+=(\d+)\)/);
 const total=one(/网格(?:共|包含|有|共有)(\d+)个?线程(?!块)/);
 const i0=start??one(/线程(\d+)从自身(?:索引|下标)/);
 const stop=limit??one(/循环条件[a-z]<(\d+)/);
 const stride=step??(/每次增加总线程数/.test(s)?total:null);
 if(nat(i0)&&pos(stop,stride)&&i0<stop&&!/break|提前|跳过|continue|反向/.test(s)){
  const n=ceil((stop-i0)/stride),last=i0+(n-1)*stride;
  const why='从 '+i0+' 起每次增加 '+stride+'，严格小于 '+stop+' 的项数为 '+n+'，末项为 '+last+'。';
  if(/最后.*下标/.test(ask))return emit('网格步长末项',last,'elements',why);
  if(/处理几项|处理多少项|多少次迭代/.test(ask))return emit('网格步长计数',n,'elements',why);
 }
 if(/grid-stride|网格步长/.test(s)&&/前进多少项|相邻.*迭代.*间距/.test(ask)&&/一维/.test(s)){
  const grid=one(/griddim\.x=(\d+)/),block=one(/blockdim\.x=(\d+)/);
  if(pos(grid,block))return emit('网格步长',grid*block,'elements','每轮加全网格线程数 '+grid+'×'+block+'='+grid*block+'。');
 }
 const [n,chunk]=many(/每个?线程处理连续(\d+)项,每块(\d+)个?线程/);
 const count=one(/覆盖(\d+)项/);
 if(pos(n,chunk,count)&&/至少启动多少块/.test(ask))return emit('一维网格覆盖',ceil(count/(n*chunk)),'blocks','每块覆盖 '+n*chunk+' 项，向上取整需 '+ceil(count/(n*chunk))+' 块。');
 if(/opencl|ndrange/.test(s)&&/一维/.test(s)){
  const group=one(/组号(?:为|=)?(\d+)/),local=one(/局部(?:编号|id)(?:为|=)?(\d+)/),size=one(/(?:组|局部)大小(?:为|=)?(\d+)/);
  const off=one(/(?:全局)?偏移(?:为|=)?(\d+)/)??(/不设偏移|无全局偏移/.test(s)?0:null);
  const gid=one(/全局(?:id|编号)(?:为|=)?(\d+)/);
  if(!pos(size)||!nat(off))return;
  if(nat(group,local)&&local<size&&/全局(?:id|编号)/.test(ask)){
   const v=off+group*size+local;
   return emit('OpenCL 全局编号',v,'elements','偏移加组号乘组大小，再加局部编号，得 '+off+'+'+group+'×'+size+'+'+local+'='+v+'。');
  }
  if(nat(gid)&&gid>=off&&/组号和局部/.test(ask))return tuple('OpenCL 组内定位',[floor((gid-off)/size),(gid-off)%size],'全局号减偏移后对 '+size+' 取商和余数，得到组号和局部号。');
 }
 if(/(?:轮流|依次领取|常驻program|片号b,b\+\d+)/.test(s)&&!/反向|不均匀|动态|按需/.test(s)){
  const n=one(/(\d+)个?(?:tile|输出块|输出tile|片数据)/,/[a-z]<(\d+)/,/编号小于(\d+)/);
  const step=one(/(\d+)个?(?:常驻program|逻辑块|块)(?!号)/,/[a-z]\+=(\d+)/,/片号b,b\+(\d+)/);
  const id=one(/(?:块号|块)(\d+)(?:总共|最后|一共|共|处理)/,/编号(\d+)的实例/,/pid=(\d+)/);
  if(!pos(n,step)||!nat(id)||id>=step||id>=n||n>1e8)return;
  const count=ceil((n-id)/step),last=id+(count-1)*step;
  const why='按轮转，编号从 '+id+' 起每次增加 '+step+'，小于 '+n+' 的共有 '+count+' 项，最后一项为 '+last+'。';
  if(/最后/.test(ask))return emit('轮转分块末项',last,'elements',why);
  if(/几个|多少/.test(ask))return emit('轮转分块数量',count,'elements',why);
  if(/哪组编号/.test(ask)&&count<=30)return tuple('轮转分块编号',Array.from({length:count},(_,i)=>id+i*step),why);
 }
}
module.exports=function grid(a){
 const {s,ask,many,one,pos,nat,emit}=a;
 const warp=one(/(?:warp|线程束)(?:宽度|大小|宽)(?:为|=|是)?(\d+)/,/每(?:个)?(?:warp|束|线程束)(?:有|含|包含)?(\d+)(?:个?线程|个?槽|[。?])/,/(\d+)线程warp/)??32;
 if(!pos(warp)||warp>128||/膨胀|卷积|归约|放大|寄存器|局部内存/.test(s))return;
 const [bx,by,bz=1]=many(/(\d+)\*(\d+)的?(?:二维)?(?:线程块|块)/,
  /(?:块|块大小|线程块形状)(?:为|是|=)?(\d+)\*(\d+)/,/(?:blockdim|块形状|块大小)(?:为|=)?\((\d+),(\d+)(?:,(\d+))?\)/,
  /\((\d+),(\d+)\)(?:的)?(?:线程)?块网格/);
 if(pos(bx,by)&&bz===1&&/图像|局部x|像素|图片/.test(s)){
  const r=image(a,bx,by,warp);if(r)return r;
 }
 if(pos(bx,by)){
  const r=warpMapping(a,bx,by,bz,warp);if(r)return r;
 }
 const per=one(/每个?(?:线程块|块|block)(?:恰有|含|有|包含|为)?(\d+)个?线程(?!块|束)/);
 const blocks=one(/(?:共有|驻留|共|有|启动)(\d+)个?(?:这样的)?(?:线程块|块|block)/);
 if(pos(per)&&per<=1024&&!/活跃|条件|分歧|寄存器|允许|最多|至少|上限|每个?sm|占用率|每块不同|线程束重组/.test(s)){
  const groups=ceil(per/warp),holes=groups*warp-per,empty=one(/(?:留下|剩余|浪费)(\d+)个?空(?:槽|lane)/);
  const why='每块独立分成 '+groups+' 个线程束，每块空 '+holes+' 个槽。';
  if(holes&&pos(empty)&&!(empty%holes)&&/启动了?多少块/.test(ask))return emit('尾束反推块数',empty/holes,'blocks',why+'总空槽除以每块空槽得 '+empty/holes+' 块。');
  if(pos(blocks)&&!/每块|单块|每个(?:线程)?块/.test(ask.split(',').at(-1))){
   if(/(?:多少|几)个?空(?:槽|lane)/.test(ask))return emit('逐块空槽数',blocks*holes,'threads',why+'共 '+blocks+'×'+holes+'='+blocks*holes+' 个空槽。');
   if(/(?:共|总).*?(?:多少|几个).*?(?:warp|线程束)/.test(ask))return emit('逐块线程束数',blocks*groups,'warps',why+'合计 '+blocks*groups+' 束。');
  }
 }
 if(/完整warp|完整线程束/.test(s)&&/写回线程数/.test(ask)&&!/或|!=|else|退出|反向/.test(s)){
  const k=one(/lane<(\d+)/),[m,r]=many(/lane%(\d+)==(\d+)/);
  if(pos(k,m)&&nat(r)&&r<m&&k<=warp&&(s.match(/lane/g)||[]).length===2){
   const ls=Array.from({length:k},(_,i)=>i).filter(i=>i%m===r);
   return emit('嵌套条件活跃线程',ls.length,'threads','在前 '+k+' 个 lane 中，满足模 '+m+' 余 '+r+' 的共 '+ls.length+' 个。');
  }
 }
 return sequence(a);
};
