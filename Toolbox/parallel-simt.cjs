'use strict';
const range=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const count=(n,f)=>range(n,f).filter(Boolean).length;
const pop=x=>x.toString(2).split('1').length-1;
const prod=v=>v.reduce((a,b)=>a*b,1);
function width({s,n}){
 return n(/^宽度(?:为|=|是)?(\d+)/)??n(/(?:warp|线程束|束|逻辑束)(?:的)?(?:宽度?|大小|容量|上限|含|有|最多|包含|长)(?:为|是|:|=)?(\d+)/i)
 ?? n(/每(?:个)?(?:warp|线程束|束|组)(?:最多|至多|有|包含|容纳|含|可容纳|上限为)?(\d+)个?(?:槽|线程|lane|通道)/i)
 ?? n(/(\d+)个?(?:线程|通道|lane)(?:的)?(?:逻辑)?(?:warp|线程束|束)/i)
 ?? n(/(?:1束|全束|满warp|一束)(?:中|包含|有)?(\d+)个?线程/i) ??n(/(?:每|按)(\d+)个?(?:线程)?(?:组成|划分|划为|构成)(?:1个?)?(?:束|warp)/i)??n(/连续(\d+)个?线程(?:组成|构成|算作)1束/)??n(/每(\d+)个?连续线程(?:为|划分成)?1束/)??32;
}
function at(s,name){
 const a=s.match(new RegExp(name+'(?:为|是|=|:)?\\((\\d+[,、]\\d+(?:[,、]\\d+)?)\\)','i'));
 return a?a[1].split(/[,、]/).map(Number):null;
}
function blockSize(n){
 return n(/(?:每(?:个)?(?:线程)?块|1维(?:线程)?块)(?:内|中)?(?:共|配置)?(?:含有|为|含|有|使用|分配|包含|是|=|:)?(\d+)个?线程/)
 ??n(/(\d+)个?线程的(?:1维)?(?:线程)?块(?!数)/)
 ??n(/(?:线程)?块(?:的)?(?:大小|分到)(?:是|为|=)?(\d+)个?线程/);
}
function coordinates(c){
 const {s,n,pos,nat,emit,vector}=c;
 const q=/(?:从0|从零).*(?:起|编号|开始)|^(?:warp|束)宽/i.test(c.q)?c.tail:c.q;
 const shape=at(s,'blockDim'),tid=at(s,'threadIdx'),grid=at(s,'gridDim'),bid=at(s,'blockIdx');
 const w=width(c);
 if(!shape||!pos(...shape,w)||prod(shape)>1024||w>128||/从1|优先按[yz]|[yz](?:维)?最(?:快|先)|列主序|1开始/.test(s))return;
 const flat=(sh,ix)=>sh&&ix&&sh.length===ix.length&&ix.every((x,i)=>x>=0&&x<sh[i])?
  ix.reduceRight((v,x,i)=>x+sh[i]*v,0):null;
 if(tid){
  const i=flat(shape,tid);
  if(i==null||/全局|grid|blockIdx/i.test(q))return;
  const why='x 优先，块内编号为 '+i+'，除以 '+w+' 得商 '+Math.floor(i/w)+'、余数 '+i%w+'。';
  const pair=[Math.floor(i/w),i%w];
  if(/(?:warp|束).*(?:lane|通道)|(?:lane|通道).*(?:warp|束)/i.test(q)){
   const swapped=/(?:lane|通道).*(?:warp|束)/i.test(q)&&!/(?:warp|束).*(?:lane|通道)/i.test(q);
   return vector(swapped?pair.reverse():pair,'线程束与通道',why);
  }
  if(/lane|通道号/i.test(q))return emit(i%w,'束内编号',why);
  if(/warp号|束号|warp编号/i.test(q))return emit(pair[0],'块内束号',why);
  if(/线性|一维编号/.test(q))return emit(i,'块内线性化',why);
 }
 if(grid&&pos(...grid)&&prod(grid)<=1e7&&!bid&&/写回|写入|执行次数|满足.*线程/.test(q)&&!/或|不等于|!=|\|\||[<>%]|循环|边界/.test(s)){
  const axes=[grid,shape],limits=new Map();
  const pred=/(blockIdx|threadIdx)\.([xyz])(?:为|是|==?|取)(奇数|偶数|[0-9]+)/ig;
  for(const [,id,dim,v]of s.matchAll(pred)){
   const a=Number(/^thread/i.test(id)),b='xyz'.indexOf(dim.toLowerCase()),size=axes[a][b];
   if(!size||limits.has(a+':'+b)||/^\d+$/.test(v)&&+v>=size)return;
   limits.set(a+':'+b,v==='奇数'?Math.floor(size/2):v==='偶数'?Math.ceil(size/2):1);
  }
  if(!limits.size||limits.size!==(s.match(/(?:blockIdx|threadIdx)\./ig)||[]).length||/每.*(?:2次|多次)/.test(s))return;
  const [blocks,threads]=axes.map((v,a)=>prod(v.map((x,b)=>limits.get(a+':'+b)??x)));
  return emit(blocks*threads,'多维条件计数','各维独立筛选，满足条件的块有 '+blocks+' 个，每块有 '+threads+' 个线程执行。');
 }
}
function slots(c){
 const {s,q,n,pos,emit}=c,w=width(c);
 if(!pos(w)||w>128)return;
 if(/空闲|空出|空槽|浪费|未用|未使用|空置|闲置/.test(q)&&/槽|lane|通道/i.test(q)&&!/占比|率|百分|分歧|发散/.test(q)){
  const k=n(/(?:仅(?:有|由)?|只有|只剩(?:下)?)(?:lane|通道)(\d+)(?:号)?(?:再|额外|还)?(?:运行|执行|多执行)/i);
  const more=n(/(?:lane|通道)\d+(?:号)?(?:再|额外|还)?(?:运行|执行|多执行)(\d+)条/i);
  if(k!=null&&k<w&&pos(more)&&/全(?:体|员)|所有|全部|共同/.test(s)&&!/另有|不满|部分活跃/.test(s))
   return emit(more*(w-1),'空闲指令槽','公共段无空闲槽，余下每条指令有 '+(w-1)+' 个空槽，共 '+more+' 条。');
  const b=n(/(\d+)个?(?:线程)?块(?:[。,、;]|每|同时|并|按|各|合)/);
  const total=n(/(\d+)个?线程(?:平均分配|均分|平分)(?:给|到|成)/);
  const th=blockSize(n)??(total/b);
  if(total&&th*b!==total)return;
  if(pos(b,th)&&th<=1024&&!/最后|每块.*(?:有多少|多少|几个).*槽|执行(?:[2-9]|\d{2,})条|掩码/.test(q)){
   const cap=Math.ceil(th/w)*w;
   return emit((cap-th)*b,'尾束空槽','块之间不能拼束。每块占 '+cap+' 个槽，未用 '+(cap-th)+' 个，再乘以 '+b+' 块。');
  }
 }
 if(/重组|重新编组|重排|合并/.test(s)&&/同(?:一|1)(?:条)?(?:路径|指令|PC)|相同(?:路径|PC)/i.test(s)&&/发射|几束|几组|几个warp|至少.*次/i.test(q)&&!/其余|分别去|冲突|不能|不同|禁止|不允许|不可|无需|无法|不支持|不做|不进行/.test(s)){
  const list=s.match(/(?:分别(?:剩|有|剩余|留下)?|各剩|各有|依次为)(\d+(?:个?[,、和与及]\d+)+)个?(?:活跃|有效)?线程/);
  if(!list)return;
  const v=list[1].split(/个?[,、和与及]/).map(Number);
  if(v.some(x=>x>w))return;
  const sum=v.reduce((a,b)=>a+b);
  return emit(Math.ceil(sum/w),'同路径动态重组',v.join(' + ')+' = '+sum+' 个线程，每组 '+w+' 个，向上取整。');
 }
 if(/非空片|空片|分片|非空分组/.test(s)&&/几拍|周期|次数/.test(q)){
  const step=n(/(?:每|按)(?:连续)?(?:的)?(\d+)个?(?:连续)?槽(?:位)?(?:分为|划为|为|组成|分片)/),groups=[...s.matchAll(/\{([\d,、]+)\}/g)];
  const size=n(/(?:逻辑束|warp)(?:中)?(?:含|有|宽)(\d+)/i);
  if(!pos(size,step)||!groups.length||!/跳过|跳空/.test(s))return;
  const sets=groups.map(m=>m[1].split(/[,、]/).map(Number));
  if(sets.some(a=>a.some(i=>i>=size)))return;
  const counts=sets.map(a=>new Set(a.map(i=>Math.floor(i/step))).size);
  return emit(counts.reduce((a,b)=>a+b),'非空分片','按槽号整除 '+step+'，每条指令占用的非空分片数依次为 '+counts.join('、')+'。');
 }
}
function divergence(c){
 const {s,q,n,pos,emit,tail}=c,w=width(c),shape=at(s,'blockDim');
 if(!pos(w)||w>128||!/发散|分歧|同时涉及两条路径|同时涉及2条路径/.test(tail)||/或/.test(s.replace(/完全走(?:真|假)路径或完全走(?:真|假)路径/g,''))||/无分支|谓词化后|掩码|提前退出的|嵌套|else\s*if|&&.+&&/.test(s))return;
 const line=s.match(/线程([a-z])从0(?:编|编号)?(?:至|到|~)(\d+)/i);
 const x=shape?.[0],y=shape?.[1],total=shape?prod(shape):blockSize(n)??(line?+line[2]+1:undefined);
 if(!pos(total)||total>1024)return;
 let predicate;
 const m=s.match(/threadIdx\.([xyz])%(\d+)(?:是否为|是否等于|==|等于|为)(\d+)/i);
 const r=s.match(/(\d+)(≤|<=|<)([a-z]|threadIdx\.x)(?:且|并且|&&)\3(≤|<=|<)(\d+)/i);
 const bound=line&&!shape&&s.match(/(?:分支|条件|当|若|if\()([a-z])(?:%(\d+))?(<=|<|>=|>|==|!=)(\d+)/i);
 const limit=bound&&bound[1]===line[1]?[null,'x',...bound.slice(2)]:s.match(/threadIdx\.([xyz])(?:%(\d+))?(<=|<|>=|>|==|!=)(\d+)/i);
 const axis=d=>d==='x'?1:d==='y'?x:x*y;
 if(shape&&m&&pos(+m[2])&&axis(m[1]))predicate=i=>Math.floor(i/axis(m[1]))%shape['xyz'.indexOf(m[1])]%Number(m[2])===+m[3];
 else if(r&&!shape)predicate=i=>(r[2]==='<'?+r[1]<i:+r[1]<=i)&&(r[4]==='<'?i<+r[5]:i<=+r[5]);
 else if(limit&&(!limit[2]||+limit[2])&&!/&&|且|\|\|/.test(s)){
  const [_,d,mod,op,value]=limit;
  if(!shape&&d!=='x'||shape&&!shape['xyz'.indexOf(d)])return;
  predicate=i=>{
   let a=shape?Math.floor(i/axis(d))%shape['xyz'.indexOf(d)]:i;
   if(mod)a%=+mod;
   const b=+value;return {'<':a<b,'<=':a<=b,'>':a>b,'>=':a>=b,'==':a===b,'!=':a!==b}[op];
  };
 }else return;
 let mixed=0,yes=0,no=0;
 for(let i=0;i<total;i+=w){
  const size=Math.min(w,total-i),t=count(size,j=>predicate(i+j));
  if(t&&t<size){mixed++;yes+=t;no+=size-t}
 }
 const why='按线性编号每 '+w+' 个线程分束，逐束检查谓词。'+mixed+' 束内同时有真、假通道，其中真 '+yes+' 个、假 '+no+' 个。';
 const target=tail.match(/(?:发散|分歧)[^。]*?(?:内|中|束|warp)(?:。?[^。]*?)(假路径|else|真路径)/i);
 if(target)return emit(/假路径|else/i.test(target[1])?no:yes,'分歧束内计数',why);
 if(/多少个?(?:warp|束|线程束)|几(?:个)?(?:warp|束|线程束)|束数|warp数/i.test(q)&&!/不发散|不分歧/.test(q))return emit(mixed,'线程束分歧',why);
}
function bits(c){
 const {s,q,w,n,emit,select,fn}=c;
 if(!/掩码|位图|mask/i.test(s)||!/入口|原始|初始|当前/.test(s)||/异或|左移|右移|取反后|反转|最高|最低|低位|压栈/.test(s))return;
 const patterns=[...s.matchAll(/(?:掩码|谓词|位图|mask)(?:的值)?(?:是|为|=|:)?(0x[0-9a-f]+|(?:0b)?[01]{2,})(?![\da-z])/ig)].map(m=>m[1]);
 if(patterns.length<2||patterns.length>3)return;
 const request=/(?:真|假|else|if)/i.test(q)?q:c.tail;
 const branch=request.match(/外(?:层)?(真|假)(?:路径|分支)?(?:且|、|,)?内(?:层)?(真|假)/);
 const truth=branch?branch.slice(1).map(x=>x==='真'):/假(?:分支|路径)|else/i.test(request)?[false]:/真(?:分支|路径)|if/i.test(request)?[true]:[];
 const width=x=>/^0x/i.test(x)?(x.length-2)*4:x.replace(/^0b/i,'').length;
 const parse=x=>/^0x/i.test(x)?Number(x):parseInt(x.replace(/^0b/i,''),2);
 const len=width(patterns[0]);
 if(truth.length!==patterns.length-1||patterns.some(x=>width(x)!==len))return;
 const v=fn.branch(patterns.map(parse),truth,len);
 if(v==null)return;
 const why='从入口掩码依次与各层谓词或其补集相交，得到 '+v.toString(2).padStart(len,'0')+'，其中 '+pop(v)+' 位为 1。';
 const target=q.split(/[,;]/).at(-1);
 if(/个数|多少|几个|线程数|通道数|几条/.test(q)&&!/掩码为|位图为/.test(target))return emit(pop(v),'有效位计数',why);
 return select(x=>/^(?:0x[\da-f]+|(?:0b)?[01]+)$/i.test(x)&&width(x)===len?v===parse(x):null,'嵌套活跃掩码',why);
}
function laneOps(c){
 const {s,q,n,pos,emit}=c,w=width(c);
 if(!pos(w)||w>128)return;
 const laneRange=s.match(/(?:通道号|lane号?|编号)(?:[a-z])?(?:为|从|=)?0(?:~|至|到)(\d+)/i);
 const less=s.match(/(?:仅|仅当|只有|只让)lane(<|<=)(\d+)(?:时|的线程)(?:执行)?(?:写入|写回)/i);
 if(laneRange&&less&&/多少|几个/.test(q)&&/不写|未写/.test(q)&&!/或|且|%|掩码|部分|提前|循环|\|\||&&/.test(s)){
  const size=Number(laneRange[1])+1,stop=Number(less[2])+Number(less[1]==='<=');
  if(size<=128&&stop<=size)return emit(size-stop,'写回条件取补','连续编号从 0 开始，'+size+' 个通道中有 '+stop+' 个写回。');
 }
 const loop=s.match(/for\((?:int)?(\w+)=0;\1<\(?(lane|[a-z])%(\d+)\)?(?:\+(\d+))?;(?:\+\+\1|\1\+\+)\)/i);
 const round=n(/第(\d+)(?:次|轮)/,q);
 if(loop&&laneRange&&pos(round,+loop[3])&&/活跃|有效/.test(q)&&!/break|continue|return|掩码/.test(s)){
  const size=+laneRange[1]+1,step=+loop[3],plus=Number(loop[4]||0);
  if(size>1024||size<1)return;
  return emit(count(size,i=>i%step+plus>=round),'循环活跃通道','枚举 '+size+' 个通道，通道号模 '+step+' 加 '+plus+' 至少为 '+round+' 的通道仍活跃。');
 }
 const shuffle=s.match(/__shfl_xor_sync\((?:0xffffffff|4294967295|~0u?),(\d+\*)?lane(?:\*(\d+))?([+-]\d+)?,(\d+)(?:,(\d+))?\)/i);
 const id=n(/(?:lane|通道)(\d+)/i,q);
 if(shuffle&&id!=null&&id<32&&/完整warp|满warp|全(?:部|体)活跃/i.test(s)&&!/掩码|部分|未活跃/.test(s)){
  const [,a,b,d,m,g]=shuffle,group=Number(g??32),mask=+m;
  if(![2,4,8,16,32].includes(group)||mask>=group||a&&b)return;
  const source=id^mask,mult=a?parseInt(a):Number(b??1);
  return emit(mult*source+Number(d||0),'异或洗牌','通道号低位与 '+mask+' 异或，高位不变。来源是 lane '+source+'，代入来源通道的表达式。');
 }
}
function utilization(c){
 const {s,q,n,pos,emit}=c,w=width(c);
 if(!pos(w)||w>128||!/比例|利用率|有效率|有效.*槽数|空闲槽/.test(q)||!/串行|先后执行|依次执行/.test(s)||/掩码|提前退出|嵌套|额外开销为\d/.test(s))return;
 const a=s.match(/(\d+)个?线程(?:选择|走|执行|进入)(?:包含|共|有)?(\d+)条(?:指令)?/);
 const b=s.match(/(?:其余|其他|剩下|剩余)(?:\d+个?)?(?:线程)?(?:执行|走|进入)(?:包含|共|有)?(\d+)条/);
 if(!a||!b||!pos(+a[1],+a[2],+b[1])||+a[1]>=w)return;
 const common=[...s.matchAll(/(?:共同|一起|统一|全员|汇合后|汇聚后|全部)(?:再)?(?:执行|运行)(\d+)条/g)].map(m=>+m[1]);
 if((s.match(/\d+条(?!路径|分支|路)/g)||[]).length!==common.length+2)return;
 const pre=common.reduce((x,y)=>x+y,0),p=+a[1],x=+a[2],y=+b[1];
 const total=w*(pre+x+y),use=w*pre+p*x+(w-p)*y;
 const why='公共指令 '+pre+' 条，分支分别有 '+p+' 和 '+(w-p)+' 个活跃线程。有效槽 '+use+'，发射槽 '+total+'。';
 const v=/空闲|浪费|无效/.test(q)?total-use:use;
 if(/率|比例/.test(q))return emit(v/total,'串行分支利用率',why,'ratio');
 return emit(v,'分支槽位',why);
}
function launch(c){
 const {s,q,pos,n,emit}=c,w=width(c);
 if(!pos(w)||w>128||/未启动|不参与|仅当|条件|剔除|移除|除了|排除|越界|无效|退出|索引从1|从1开始|由1起/.test(s))return;
 const grid=at(s,'(?:gridDim|网格(?:的)?(?:维度|尺寸|形状|大小)?)');
 const block=at(s,'(?:blockDim|线程块(?:的)?(?:维度|尺寸|形状|大小)?)');
 if(grid&&block&&pos(...grid,...block)&&prod(block)<=1024&&prod(grid)<=1e8&&!/blockIdx|threadIdx|(?:活跃|有效|分歧|发散|满员|完整)(?:的)?(?:warp|线程|束)|空闲|分支/i.test(s)){
  const x=prod(grid),y=prod(block);
  const why='网格维数相乘得到 '+x+' 块，块的各维相乘得到每块 '+y+' 个线程。';
  if(/整个网格|网格中|所有块|共启动|总共/.test(q)){
   if(/(?:多少|几)个?(?:warp|线程束)|(?:warp|线程束)(?:的)?(?:总数|数量)/i.test(q))return emit(x*Math.ceil(y/w),'全网格线程束',why+' 每块独立按 '+w+' 向上取整后再乘块数。');
   if(/线程总量|线程总数|(?:多少|几)个?线程(?!块|束)/.test(q))return emit(x*y,'发射线程总数',why);
  }
 }
 const linear=n(/块内(?:线程)?线性(?:编号|索引|下标)(?:为|是|=)?(\d+)/)??(/块.*线性编号/.test(s)?n(/编号(\d+)(?:的线程|在|对应)/):undefined);
 if(linear!=null&&linear<1024&&!block&&/由零起|从0|从零|由0起/.test(s)&&!/全局|偏移|重组/.test(s)){
  if(/哪1束|哪个warp|束号|warp编号/i.test(q))return emit(Math.floor(linear/w),'块内束号','线性编号 '+linear+' 除以束宽 '+w+' 取整数商。');
  if(/lane号|通道号/i.test(q))return emit(linear%w,'束内通道','线性编号 '+linear+' 除以束宽 '+w+' 取余数。');
 }
 const same=s.match(/(\d+)条(?:连续)?指令(?:上|中)?(?:各有|均有|每条有)(\d+)个?活跃(?:通道|线程|lane)/i);
 if(same&&pos(+same[1])&&+same[2]<=w&&/有效槽位占|利用率/.test(q)&&!/其余|公共|额外|其他|空闲/.test(s))
  return emit(+same[2]/w,'多次发射利用率','总发射槽数 '+w*same[1]+'，总有效槽数 '+same[2]*same[1]+'。','ratio');
 const list=s.match(/(?:只有|仅有)((?:lane|通道|编号)\d+(?:[,、和与](?:lane|通道)?\d+)*)(?:参与|活跃|有效)/i);
 if(list&&/利用率|有效.*占比|未用槽|空闲.*槽/.test(q)&&!/分支|无效|其他指令|[2-9]条|多条|累计|比例之和/.test(s)){
  const ids=list[1].match(/\d+/g).map(Number);
  if(ids.some(x=>x>=w)||new Set(ids).size!==ids.length)return;
  if(/空闲|未用/.test(q)){
   if(!/率|比/.test(q))return emit(w-ids.length,'未用槽数','从束宽 '+w+' 减去列出的 '+ids.length+' 个通道。');
   return;
  }
  return emit(ids.length/w,'活跃槽位比例','列出 '+ids.length+' 个不同的活跃通道，束宽为 '+w+'。','ratio');
 }
}
function simpleSIMD(c){
 const {s,q,n,pos,emit}=c,w=width(c);
 if(!pos(w)||w>128||/额外|另有|串行|循环|部分束|[2-9]条|多条|累计|路径|汇合|执行两/.test(s))return;
 const th=blockSize(n);
 if(pos(th)&&th<=1024&&/末束|尾束|最后1束/.test(q)&&/没有对应|没分配|未用|空闲|空槽|无对应/.test(q)&&!/总计|所有块|比例|百分|活跃/.test(s)){
  return emit((w-th%w)%w,'块内尾束空槽','单个块按 '+w+' 分组，'+th+' 个线程需要 '+Math.ceil(th/w)+' 束。');
 }
 if(!/SIMD|指令/i.test(s)||!/利用率|有效.*占比/.test(q)||/空闲率|闲置率|浪费|加权|空闲.*占比/.test(q))return;
 const slots=n(/(?:发射|占据|一共|共)(\d+)个?槽/)??w;
 const active=n(/(?:有|共|仅)(\d+)个?(?:线程|通道|槽位?|lane)(?:为|是)?(?:有效|活跃|参与)/i);
 const idle=n(/(?:有|共|仅)(\d+)个?(?:线程|通道|槽位?|lane)(?:为|是)?(?:闲置|空闲)/i);
 if(!pos(slots)||slots>128||(idle==null)===(active==null)||active>slots||idle>slots)return;
 const use=active??(slots-idle);
 return emit(use/slots,'单次发射利用率','本次发射 '+slots+' 个槽，其中有效 '+use+' 个。','ratio');
}
function launchCounts(c){
 const {s,q,n,pos,emit}=c,w=width(c);
 if(!pos(w)||w>128||/偏移|循环|跨步|同时越界|分歧|分支|发散|多维|2维|3维|合并|动态|掩码|重组|空闲|槽位|额外|合法元素|每线程.*多项/.test(s))return;
 const th=blockSize(n)??n(/线程块内(?:共|有|含)?(\d+)个?线程/);
 if(th>1024)return;
 const g=n(/(?:有|发射|启动|包含|共计)(\d+)个?(?:线程)?块/);
 const direct=n(/(?:总共|实际)?(?:发射|启动|创建)(\d+)个?线程(?!块|束)/);
 if(direct&&pos(th,g)&&direct!==th*g)return;
 const total=direct??g*th;
 const checks=[...s.matchAll(/(?:下标|编号|仅允许|只有|仅当)(?:为)?(?:[a-z]|tid|idx)(<=|<)(\d+)/ig)];
 if(checks.length===1&&pos(total)&&/(?:写入|写出|处理|访问)/.test(s)&&!/&&|且|或|步长|从1|%|threadIdx|局部|块内编号|逆序|循环|lane/i.test(s)){
  const end=Number(checks[0][2])+Number(checks[0][1]==='<=');
  if(end>1e8||/末块|最后|每个?块|每束/.test(q))return;
  if(/未写|不写|超出范围|越界|未访问|被屏蔽/.test(q))
   return emit(Math.max(0,total-end),'写入条件','发射 '+total+' 个线程，下标小于 '+end+' 才能访问。');
 }
 if(/[<>=]|未写|仅允许|只[有让]|有效|无效|被屏蔽|越界|条件|非满|至少|最少|利用率|编号|下标/.test(s))return;
 if(pos(g,th)&&/共(?:启动|创建|发射)?多少个?线程(?!块|束)|线程总量|总线程数/.test(q))
  return emit(total,'一维网格总线程数',g+' 个块，每块 '+th+' 个线程。');
 if(!pos(th)||g>1||!/warp|线程束|尾束|束宽/i.test(s))return;
 if(/尾束|最后1束/.test(q)&&/实际线程|有效通道|有几个线程/.test(q))return emit((th-1)%w+1,'尾束实际线程数','最后一束从编号 '+Math.floor((th-1)/w)*w+' 开始，共 '+th+' 个线程。');
 if(/(?:多少|几)个?(?:完整|满员)(?:的)?(?:warp|线程束)/i.test(q))return emit(Math.floor(th/w),'完整束数量','只统计完整的 '+w+' 通道组。');
 if(/(?:多少|几)个?(?:warp|线程束)/i.test(q)&&!/完整|满束|不完整/.test(q))
  return emit(Math.ceil(th/w),'块内线程束数量',th+' 个线程按 '+w+' 分组，最后不足一束也计入。');
}
function maskList({s,q,n,pos,select}){
 if(!/掩码|位图/.test(s)||!/lane0(?:对应|为|是)最低位/i.test(s)||/翻转|取反|谓词|移位|分支|最高位|不活跃/.test(s))return;
 const size=n(/(\d+)位(?:掩码|位图)/);
 const m=s.match(/(?:只有|仅有|仅)(?:lane|通道)(\d+(?:[,、和与](?:lane|通道)?\d+)+)(?:有效|活跃|参与)/i);
 if(!pos(size)||size>32||!m||!/二进制|掩码|位图/.test(q))return;
 const lanes=m[1].match(/\d+/g).map(Number);
 if(lanes.some(i=>i>=size)||new Set(lanes).size!==lanes.length)return;
 const mask=lanes.reduce((m,i)=>m+2**i,0).toString(2).padStart(size,'0');
 return select(v=>v.length===size&&/^[01]+$/.test(v)?v===mask:null,'通道集合转掩码','从最低位起，置位的通道是 '+lanes.join('、')+'，结果为 '+mask+'。');
}
module.exports=[launchCounts,maskList,simpleSIMD,launch,coordinates,slots,divergence,bits,laneOps,utilization];