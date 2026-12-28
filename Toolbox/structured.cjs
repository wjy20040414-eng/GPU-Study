'use strict';
// Parse literal roles from the stem only. Undefined delegates to existing routes.
// Null means this family matched but is unsafe, so do not try a weaker formula.
const Core=require('./calculator.cjs');
const Units=require('./units.cjs');
const Paper=require('./paper.cjs');
const Constraints=require('./constraints.cjs');
const nat=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const pos=n=>nat(n)&&n>0;
const first=(s,re)=>Number(re.exec(s)?.[1]);
const rem=(n,d)=>n%d||d;
const product=a=>a.reduce((p,n)=>p*n,1);
function finish(x,kind,value,unit,steps,fields) {
  if(!Number.isFinite(value)||value<0||value>Number.MAX_SAFE_INTEGER) return null;
  let options=x.options;
  const parsed=Object.entries(options).map(([k,v])=>[k,Units.scalar(v)]);
  if(parsed.some(([,v])=>!v)) return null;
  // Fractions such as 3/8 and percentages can coexist in a rate question.
  if(unit==='%' && parsed.length && parsed.every(([,v])=>v.family==='percent'||(!v.family&&v.n>=0&&v.n<=1))){
    options=Object.fromEntries(parsed.map(([k,v])=>[k,v.family?options[k]:String(100*v.n)+'%']));
  }
  const trace={source:'stem',fields};
  if(parsed.length){
    const m=Units.match(options,String(value)+unit,Units.approximate.test(x.last));
    if(!m?.key) {
      const why=m?.hits.length?'多个选项等值或精度相同。':'数值或单位与选项无唯一匹配。';
      return Core.result({...x,options:{}},kind,value,steps+' '+why+'请核对题设。',unit,trace);
    }
  }
  return Core.result({...x,options},kind,value,steps,unit,trace);
}
function warpWidth(s) {
  const found=[...s.matchAll(/(?:warp(?:大小|宽度|Size)|线程束(?:大小|宽度)|束宽|每(?:个)?warp)(?:为|是|=|有|含)?(\d+)/gi)];
  return found.length>1?NaN:found.length?Number(found[0][1]):32;
}
function lanes(s,ask,answer) {
  if (/(?:warp|线程束)/i.test(s) && /覆盖.*行|跨.*行/.test(ask)) {
    if((s.match(/(?:warp|线程束)(?:的?编号|Id|#)(?:为|=|是)?\d+|编号(?:为|是|=)?\d+的?(?:warp|线程束)/gi)||[]).length!==1)return null;
    const block=s.match(/(?:线程块|block)(?:的?大小|尺寸)?(?:为|=|是)?\(?(\d+)x(\d+)(?![x\d])/i);
    const i=first(s,/(?:warp|线程束)(?:的?编号|Id|#)?(?:为|=|是)?(\d+)/i);
    const index=nat(i)?i:first(s,/编号(?:为|是|=)?(\d+)的?(?:warp|线程束)/i);
    const warp=warpWidth(s);
    if(!block||!/x(?:方向|变化|维度)?(?:变化)?最快/i.test(s)||!nat(index)||!pos(warp)||
       /从1|第\d+个|绕回|三维|3维|总行数|完整行|全局/.test(s))return null;
    const bx=+block[1],by=+block[2],lo=warp*index,hi=Math.min(lo+warp,bx*by)-1;
    if(!pos(bx)||!pos(by)||lo>hi||bx*by>1e7)return null;
    const start=Math.floor(lo/bx),end=Math.floor(hi/bx);
    return answer('线程束跨行',end-start+1,'','按 0 起始、x 最快、每束 '+warp+'。线程 '+lo+' 到 '+hi+
      '，分别整除 '+bx+' 得行号 '+start+' 到 '+end+'，两端均计入。',{bx,by,index,warp});
  }
  if(/(?:simd|执行槽|通道)利用率/i.test(ask)&&/完整(?:warp|线程束)/i.test(s)&&/两路|两条路径/.test(s)){
    const warp=warpWidth(s), common=first(s,/(\d+)条公共指令/);
    const t=s.match(/(\d+)个?(?:lane|线程)执行(\d+)条指令/i);
    const other=first(s,/(?:其余|剩余)(?:lane|线程)执行(\d+)条指令/i);
    if(!t||!pos(warp)||!nat(common)||!pos(other)||!pos(+t[1])||+t[1]>=warp||!pos(+t[2])||
       (s.match(/条(?:公共)?指令/g)||[]).length!==3||/嵌套|跳过|重复|循环/.test(s))return null;
    const active=+t[1],yes=+t[2],used=common*warp+active*yes+(warp-active)*other,all=(common+yes+other)*warp;
    if(!Number.isSafeInteger(all))return null;
    return answer('SIMD 利用率',100*used/all,'%','两路径串行。有效槽 '+common+'×'+warp+' + '+active+'×'+yes+
      ' + '+(warp-active)+'×'+other+' = '+used+'，总槽 '+warp+'×'+(common+yes+other)+' = '+all+'。',{common,active,yes,other,warp});
  }
  if(/右下角/.test(ask)&&/有效线程/.test(ask)&&!/无效|发散|比例/.test(ask)){
    const w=first(s,/宽(?:度)?(?:为|=)?(\d+)/),h=first(s,/高(?:度)?(?:为|=)?(\d+)/);
    const block=s.match(/(?:每(?:个)?(?:线程)?块|线程块|block)(?:大小|尺寸)?(?:为|=|是)?(\d+)x(\d+)(?![\dx])/i);
    if(!block||!/(?:每|每个)线程处理(?:一|1)个像素/.test(s)||!/最小覆盖|最小网格|恰好覆盖/.test(s)||
       /卷积|偏移|边距|跨步|高度在前/.test(s))return undefined;
    const bx=+block[1],by=+block[2];
    if(![w,h,bx,by].every(pos))return null;
    const a=rem(w,bx),b=rem(h,by);
    return answer('边界块有效线程',a*b,'','按宽×高。末列有效宽 '+a+'，末行有效高 '+b+'，有效线程 '+a+'×'+b+'。',{w,h,bx,by});
  }
}
function capacity(s,ask,answer){
  if(/共享内存/.test(s)&&/向上取整/.test(s)&&/每块最多申请.*KiB/.test(ask)){
    const total=first(s,/(\d+)KiB(?:的)?共享内存/),reserved=first(s,/(?:预留|保留)(\d+)KiB/);
    const grain=first(s,/按(\d+)KiB向上取整/),n=first(s,/(\d+)块同时驻留/);
    if(![total,grain,n].every(pos)||!nat(reserved)||reserved>=total||!/只看|仅考虑/.test(s)||
       /寄存器|额外|每块预留/.test(s))return null;
    const result=Math.floor((total-reserved)/(n*grain))*grain;
    return answer('共享内存粒度',result,'KiB','可用 '+(total-reserved)+' KiB，除以 '+n+
      ' 后向下取 '+grain+' KiB 的整数倍，确保分配后仍能驻留。',{total,reserved,grain,n});
  }
  if(/仅按(?:warp|线程束)(?:数量|数)?限制/i.test(s)&&/最多.*驻留.*块/.test(ask)){
    const limit=first(s,/最多(?:容纳|驻留)?(\d+)个?(?:warp|线程束)/i);
    const threads=first(s,/每(?:个)?(?:线程)?块(?:含有|有|含)?(\d+)个?线程/),warp=warpWidth(s);
    if(![limit,threads,warp].every(pos))return null;
    const slots=Math.ceil(threads/warp);
    return answer('束数限制',Math.floor(limit/slots),'','每块占 ceil('+threads+'/'+warp+') = '+slots+
      ' 束，尾束也占一个槽。每 SM 为 floor('+limit+'/'+slots+') 块。',{limit,threads,warp});
  }
  if(/至少.*(?:多少|几)波/.test(ask)&&/驻留/.test(s)&&/SM/i.test(s)){
    const sm=first(s,/(\d+)个?SM/i),n=first(s,/每(?:个)?SM最多(?:同时)?驻留(\d+)个?(?:线程)?块/i);
    const blocks=first(s,/网格共(?:有)?(\d+)个?(?:线程)?块/);
    if(![sm,n,blocks].every(pos)||/异构|不同规格|半满/.test(s))return null;
    return answer('调度波数',Math.ceil(blocks/(sm*n)),'','一波最多 '+sm+'×'+n+' 块，'+blocks+
      ' 块除以每波容量向上取整。',{sm,n,blocks});
  }
}
const sizes={float:4,double:8,half:2,float16:2,float32:4,int32_t:4,int16_t:2,int8_t:1,fp16:2,fp32:4};
function memory(s,ask,answer){
  if(/不同段|不同扇区/.test(ask)&&/连续\d+位字/.test(s)&&/对齐边界偏移/.test(s)){
    const access=s.match(/(\d+)个?(?:线程|lane)(?:读|读取)(?:相邻|连续)(\d+)位字/i);
    const base=s.match(/首地址相对(\d+)字节对齐边界偏移(\d+)字节/);
    const size=first(s,/每(?:段|扇区)(\d+)字节/);
    if(!access||!base||!pos(size)||size!==+base[1]||+base[2]>=size||
      /步长|间隔|跨步|广播|双字|重叠|掩码|屏蔽/.test(s))return null;
    const lanes=+access[1],bytes=+access[2]/8,offset=+base[2];
    if(!pos(lanes)||lanes>128||!pos(bytes)||bytes>16)return null;
    return answer('非对齐连续访问',Math.ceil((offset+lanes*bytes)/size),'','每线程一个连续字。首段前移量 '+
      offset+' B，覆盖段数 ceil(('+offset+' + '+lanes+' × '+bytes+') / '+size+')。',{lanes,bytes,offset,size});
  }
  if(/bank编号/i.test(ask)&&/首字落在bank/i.test(s)){
    const banks=first(s,/(\d+)个?bank/i),width=first(s,/bank宽(?:为)?(\d+)字节/i);
    const base=first(s,/首字落在bank(\d+)/i),lane=first(s,/lane(\d+)访问的bank编号/i);
    const line=s.match(/lanei访问第(\d+)\+(\d+)[*x]i个(\d+)位字/i);
    if(!line||!pos(banks)||!pos(width)||width!==+line[3]/8||!nat(base)||base>=banks||
      !nat(lane)||lane>=warpWidth(s)||!nat(+line[1])||!nat(+line[2])||/异或|哈希|交错映射/.test(s))return null;
    const step=+line[2],start=+line[1];
    return answer('存储体编号',(base+start+step*lane)%banks,'','每字恰占一个 bank 的宽度，编号为 ('+base+
      ' + '+start+' + '+step+'×'+lane+') mod '+banks+'。',{banks,width,base,lane,step,start});
  }
  if(/字节偏移/.test(ask)&&/[行列]主序/.test(s)){
    const col=s.includes('列主序');
    const shape=s.match(/(\d+)行[,、]?(\d+)列/);
    const coord=s.match(/(?:元素|下标|位置)\((\d+),(\d+)\)/)||s.match(/第(\d+)行第(\d+)列/);
    const step=first(s,/(?:[行列]首间距(?:lda)?|lda|每[行列]实际占)(?:为|=|是)?(\d+)个?元素/i);
    const bytes=sizes[s.match(/主序(?:的)?(float16|float32|float|double|half|int32_t|int16_t|int8_t|fp16|fp32)矩阵/i)?.[1]?.toLowerCase()];
    if(!shape||!coord||!bytes||!pos(step)||!/从0|以0开始/.test(s)||/转置|子矩阵|非零|从1/.test(s)||
       (col?/每行实际占|行首间距|行主序/:/每列实际占|列首间距/).test(s))return null;
    const r=+coord[1],c=+coord[2],rows=+shape[1],cols=+shape[2];
    if(![r,c].every(nat)||![rows,cols].every(pos)||r>=rows||c>=cols||step<(col?rows:cols))return null;
    const major=col?c:r,minor=col?r:c;
    return answer('带间距矩阵寻址',(major*step+minor)*bytes,'B',(col?'列':'行')+'主序，字节偏移 = ('+major+
      ' × '+step+' + '+minor+') × '+bytes+'。',{r,c,rows,cols,col,step,bytes});
  }
  if(/GM_ADDR/i.test(s)&&/字节偏移/.test(ask)){
    const ptr=s.match(/GM_ADDR(?:强制)?(?:转成|转换为|转为)(?:__gm__)?(\w+)\*后(?:再)?(?:加上?|[+])(\d+)(?![\d*.])/i);
    const bytes=ptr&&sizes[ptr[1].toLowerCase()];
    if(!ptr||!Number.isInteger(bytes)||!nat(+ptr[2])||/再转|随后|再减|先加|加\d+字节/.test(s))return null;
    return answer('指针寻址',bytes* +ptr[2],'B','先转成 '+ptr[1]+'*，每步 '+bytes+' B，偏移 '+ptr[2]+'×'+bytes+' B。',{bytes,delta:+ptr[2]});
  }
  if(/行命中率/.test(ask)&&/行号/.test(s)){
    const seq=s.match(/行号(?:为|是|=)?(\d+(?:[、,→]\d+)+)(?=[。;]|,(?!\d)|$)/);
    if(!seq||/去掉|剔除|不计|忽略|除外|从第|统计后/.test(s)||!/同一(?:个)?bank初始(?:行)?关闭/i.test(s)||!/保留刚访问的行|开放行策略|openpage/i.test(s)||
       /预充电|重排|切换bank/i.test(s))return null;
    const rows=seq[1].split(/[、,→]/).map(Number);
    if(!rows.every(nat))return null;
    const hits=rows.filter((r,i)=>i>0&&r===rows[i-1]).length;
    return answer('行命中率',100*hits/rows.length,'%','初始关闭。相邻两次行号相同才命中，命中 '+hits+
      ' 次，共访问 '+rows.length+' 次。',{rows,hits});
  }
  const bank=/冲突度/.test(ask)&&/bank/i.test(s),sector=/不同扇区/.test(ask);
  if(!bank&&!sector)return;
  if(/平均|最小|冲突次数|冲突总数|无冲突[计记]0/.test(ask))return null;
  const lanes=first(s,/(\d+)个?(?:活跃)?(?:lane|线程)(?!块|束)/i),width=first(s,/(?:bank[,、]?)宽(?:度)?(?:为|=)?(\d+)(?:字节|B)/i);
  const banks=first(s,/(\d+)个?(?:单端口)?bank/i);
  if(bank&&/同一个/.test(s)){
    if(!/同时读取同一个32位字/.test(s)||!/支持广播/.test(s)||/不支持|写|禁止/.test(s)||width!==4||
       !pos(banks)||!pos(lanes)||!/无冲突记1/.test(s))return null;
    return answer('共享内存广播',1,'','同一字的读由广播服务，每个 bank 最多只读取一个不同的字。',{lanes,banks,width});
  }
  const affine=s.match(/下标(?:为|是|=)?(\d+)[*x]lane(?:\+(\d+))?(?=的|[。,;?]|$)/i);
  const reverse=s.match(/下标(?:为|是|=)?(\d+)\+(\d+)[*x]lane(?=的|[。,;?]|$)/i);
  if(!affine&&!reverse)return;
  if(affine&&reverse)return null;
  const stride=+(affine?affine[1]:reverse[2]),offset=+(affine?affine[2]||0:reverse[1]);
  if(!pos(lanes)||lanes>128||!pos(stride)||!nat(offset)||!/读/.test(s)||/写|跨束|多端口|未对齐|非对齐/.test(s))return null;
  const word=i=>stride*i+offset;
  if(bank){
    if(!pos(banks)||width!==4||!/单端口/.test(s)||!/32位(?:共享内存)?字/.test(s))return null;
    const counts=new Map();
    for(let i=0;i<lanes;i++){
      const b=word(i)%banks;
      counts.set(b,(counts.get(b)||0)+1);
    }
    return answer('单端口冲突',Math.max(...counts.values()),'','对 '+lanes+' 个 lane 计算 ('+stride+'×lane + '+
      offset+') mod '+banks+'，取同一 bank 的最大不同字数。',{lanes,stride,offset,banks,width});
  }
  const alignment=first(s,/首(?:地)?址按(\d+)(?:B|字节)对齐/),size=first(s,/扇区大小(?:为|是|=)?(\d+)(?:B|字节)/);
  const bytes=sizes[s.match(/读取(\w+)数组/i)?.[1]?.toLowerCase()];
  if(!pos(bytes)||!pos(size)||!pos(alignment)||alignment%size!==0||/基址偏移|子数组/.test(s))return null;
  const sectors=new Set();
  for(let i=0;i<lanes;i++) for(let k=0;k<bytes;k++)sectors.add(Math.floor((bytes*word(i)+k)/size));
  return answer('扇区计数',sectors.size,'','首地址按扇区对齐。对每个访问字节按 '+size+
    ' B 取整后去重，首字节为 '+bytes+'×('+stride+'×lane + '+offset+')。',{size,alignment,bytes,lanes,stride,offset});
}
function pipeline(s,ask,answer){
  if(/阶段/.test(s)&&/批/.test(s)&&/多久|多少时间|总耗时|总时间/.test(ask)){
    const n=first(s,/处理(\d+)批/);
    const parts=s.match(/([二两三23])个?独立阶段每批(?:耗时分别|分别耗时)(?:为|=)?([\d.、,μusnm秒微毫纳]+)(?=。|;|,(?!\d)|$)/i);
    if(!parts||!pos(n)||!/完全重叠|理想流水线/.test(s)||/部分重叠|不可|不能|共享|不允许|不重叠|开销/.test(s))return null;
    const t=parts[2].replace(/,$/,'').split(/[、,]/).map(Units.scalar);
    if(t.length!==(/[三3]/.test(parts[1])?3:2)||t.some(u=>!u||u.n<=0||(u.family&&u.family!=='time')))return null;
    const last=t.at(-1);
    if(!last.family||t.some(v=>!v.family)&&t.some(v=>v.family&&v.factor!==last.factor))return null;
    const times=t.map(v=>v.n*(v.u?v.factor:last.factor)/last.factor);
    const firstBatch=times.reduce((a,b)=>a+b),slow=Math.max(...times);
    return answer('理想流水线',firstBatch+(n-1)*slow,last.u,'首批 '+times.join(' + ')+'，后续每批增加最慢阶段的 '+
      slow+'。共 '+firstBatch+' + '+(n-1)+' × '+slow+' '+last.u+'。',{times,n});
  }
  if(/完整窗口/.test(ask)&&/帧/.test(s)) {
    const n=first(s,/序列(?:含有|含|共|有)(\d+)帧/),len=first(s,/窗口(?:使用|取)?连续(\d+)帧/);
    const start=first(s,/从第(\d+)帧起/),step=first(s,/每次(?:前进|滑动|移动)(\d+)帧/);
    if(![n,len,step].every(pos)||!nat(start)||start>0&&!/从0编号|从0开始编号/.test(s)||
        !/不允许补齐|不补齐|无填充|不补零/.test(s))return null;
    const count=Math.max(0,Math.floor((n-start-len)/step)+1);
    return answer('完整滑窗',count,'','起点从 '+start+' 到 '+(n-len)+'，步长 '+step+'，只统计能完整放下的窗口。',{n,start,len,step});
  }
  if(/GEMM/i.test(s)&&/最后一轮.*K方向.*有效元素/i.test(ask)){
    if((s.match(/(?:^|[^a-z_])K[=为]/gi)||[]).length!==1||(s.match(/TK[=为]/gi)||[]).length!==1||
       /(?:T?K)[=为]\d+[+\-*x/%^]/i.test(s))return null;
    const n=first(s,/(?:^|[^a-z_])K[=为](\d+)/i),step=first(s,/TK[=为](\d+)/i);
    if(!pos(n)||!pos(step)||/split.?k|填充后/i.test(s))return null;
    return answer('K 分块尾部',rem(n,step),'','K = '+n+'，分块宽 '+step+'。取余，整除时末块为满块。',{n,step});
  }
  if(/(?:AscendC|CANN|逻辑块)/i.test(s)&&/最后一个tile.*有效元素/i.test(ask)){
    const n=first(s,/每(?:个)?逻辑块(?:处理|包含)(\d+)个?元素/),step=first(s,/tileLength[=为](\d+)/i);
    if(![n,step].every(pos)||/双缓冲|双buffer|半块|尾核|对齐|doublebuffer/i.test(s))return null;
    return answer('分片尾部',rem(n,step),'','逻辑块含 '+n+' 个元素，每片 '+step+' 个，整除时最后一片也满。',{n,step});
  }
  if(/轮转/.test(s)&&/program处理.*输出块/i.test(ask)){
    const n=first(s,/共(?:有)?(\d+)个?输出块/),step=first(s,/(\d+)个?(?:常驻)?program/i);
    const i=first(s,/编号[为=是]?(\d+)的?program/i);
    if(![n,step].every(pos)||!nat(i)||i>=step||/从1|倒序|动态|偏移/.test(s))return null;
    return answer('轮转调度',Math.max(0,Math.ceil((n-i)/step)),'','按 0 起始，编号 '+i+' 从同号块开始，每次加 '+step+
      '，块号小于 '+n+'。',{n,step,i});
  }
}
function convolution(s,ask,answer){
  if(!/卷积/.test(s))return;
  if(/二维/.test(s)&&/输入矩形.*元素/.test(ask)&&/内区|内部/.test(s)&&/halo/i.test(s)){
    const dims=s.match(/(?:块计算|输出块为)(\d+)x(\d+)个?(?:相邻|连续)输出/);
    const radius=first(s,/卷积核半径[为=是]?(\d+)/);
    if(!dims||!pos(+dims[1])||!pos(+dims[2])||!nat(radius)||/多通道|分离卷积|转置|非方形核/.test(s)||
      !/步[长幅](?:与|和)膨胀(?:系数|率)均[为是=]1(?!\d)/.test(s))return null;
    const w=+dims[1],h=+dims[2];
    return answer('二维输入矩形',(w+2*radius)*(h+2*radius),'','每边增加半径 '+radius+'，输入为 '+
      (w+2*radius)+' × '+(h+2*radius)+'。',{w,h,radius});
  }
  if(!/最小.*输入区间|输入块.*元素|填充.*halo.*单元|跳过越界乘法/i.test(s))return;
  if(/空洞|多通道|反卷积|分组卷积|非对称|不同步长|补齐到/.test(s))return null;
  const stride=first(s,/步[长幅][为是=]?(\d+)(?![\dx])/);
  const dil=/膨胀/.test(s)&&!s.includes('无膨胀')?first(s,/膨胀率[为是=]?(\d+)(?![\dx])/):1;
  if(!pos(stride)||!pos(dil))return null;
  const width=(o,k)=>(o-1)*stride+(k-1)*dil+1;
  if(/一维/.test(s)){
    const k=first(s,/(?:卷积)?核(?:长度|宽度|宽)[为=是]?(\d+)/);
    if(!pos(k))return null;
    if(/跳过越界乘法/.test(s)&&/乘法/.test(ask)){
      const n=first(s,/输入长度[为=是]?(\d+)/);
      if(!(k%2)||!pos(n)||stride!==1||dil!==1||!/同尺寸/.test(s))return null;
      const radius=(k-1)/2,r=Math.min(n-1,radius);
      return answer('边界乘法',n*(1+2*r)-r*(r+1),'','中心项有 '+n+' 次。偏移 j 的两侧各有 '+n+
        ' − j 次，j 从 1 到 '+r+'，越界项跳过。',{n,k,stride,dil});
    }
    const o=first(s,/连续(\d+)个?内部输出/);
    if(!pos(o)||!/输入区间/.test(ask))return null;
    return answer('卷积输入区间',width(o,k),'','连续输入跨度 = ('+o+' − 1) × '+stride+' + ('+k+' − 1) × '+dil+' + 1。',{o,k,stride,dil});
  }
  const kernel=s.match(/核(?:大小|尺寸)?[为是=]?(\d+x\d+(?:x\d+)?)(?![\dx])/);
  const shape=s.match(/(内部输出块|输入)(?:大小|尺寸)?[为是=]?(\d+x\d+(?:x\d+)?)(?![\dx])/);
  if(!kernel||!shape)return null;
  const k=kernel[1].split('x').map(Number),o=shape[2].split('x').map(Number);
  if(![...k,...o].every(pos)||k.length!==o.length||k.length!==(/三维/.test(s)?3:2))return null;
  const dims=o.map((v,i)=>width(v,k[i])),total=product(dims);
  if(!Number.isSafeInteger(total))return null;
  const why='逐维按 (输出 − 1) × '+stride+' + (核 − 1) × '+dil+' + 1，得到 '+dims.join(' × ')+'。';
  if(shape[1]==='内部输出块'&&/输入块.*元素/.test(ask)&&!/不含|除去|去掉/.test(ask))
    return answer('分块输入范围',total,'',why,{o,k,stride,dil});
  if(shape[1]==='输入'&&/同尺寸/.test(s)&&stride===1&&/填充.*halo.*单元/i.test(ask))
    return answer('卷积填充',total-product(o),'',why+'减去原输入 '+product(o)+' 个单元。',{o,k,stride,dil});
  return null;
}
function work(s,ask,answer){
  if(/归约|规约/.test(s)&&/多少次加法/.test(ask)&&/二元加法/.test(s)){
    const n=first(s,/(\d+)个?标量的?(?:总和|和)/);
    if(!pos(n)||!/不做冗余|无冗余|最少/.test(s)||/额外加法|部分和|分段|初始值|补零|填充/.test(s))return null;
    return answer('二元归约',n-1,'','每次加法把两个数合为一个，共从 '+n+' 个数归约到 1 个。',{n});
  }
  if(/矩阵乘法/.test(s)&&/总FLOP数/i.test(ask)&&/每个输出执行/i.test(s)){
    const dims=s.match(/输出(?:有|为)(\d+)行[、,]?(\d+)列/);
    const n=first(s,/每个输出执行(\d+)次FMA/i),cost=first(s,/每次(?:算|计)(\d+)FLOP(?!\/)/i);
    const k=first(s,/内积长度[为=是]?(\d+)/);
    if(!dims||![+dims[1],+dims[2],n,cost].every(pos)||/内积长度/.test(s)&&k!==n||
      /额外|批次|偏置|稀疏|激活函数|冗余|不计|补零/.test(s))return null;
    const rows=+dims[1],cols=+dims[2];
    return answer('浮点运算量',rows*cols*n*cost,'','按题设每次 FMA 计 '+cost+' FLOP。输出 '+rows+
      ' × '+cols+' 个，每个 '+n+' 次 FMA。',{rows,cols,n,cost});
  }
  if(/每块.*分配.*(?:warp|线程束)/i.test(ask)&&!/驻留|SM|共享内存|寄存器|全部活跃|完整|仅算|有效/i.test(s)){
    const warp=first(s,/每(?:个)?(?:warp|线程束)(?:含|包含|有|最多)(\d+)个?线程/i);
    const n=first(s,/每(?:个)?(?:block|线程块)(?:启动|有|含)(\d+)个?线程/i);
    if(!pos(warp)||!pos(n)||n>1024||warp>128)return null;
    return answer('块内线程束数',Math.ceil(n/warp),'','每块 '+n+' 个线程，每束 '+warp+' 个，尾束也需分配，向上取整。',{n,warp});
  }
}
function parentMask(s,p){
  const bits=s.match(/父(?:路径)?掩码[为是=:]?(?:0b)?([01]+)(?!\d)/i)?.[1];
  const warp=warpWidth(s),left=/lane0在(?:最)?左/i.test(s),right=/lane0在(?:最)?右/i.test(s);
  const positive=/真分支|then分支/i.test(s),negative=/假分支|else分支/i.test(s);
  const expr=s.match(/(?:^|[。,;:])lane(?:%(\d+))?(==|!=|>=|<=|>|<)(\d+)(?=[。,;])/i);
  if(!bits||warp!==bits.length||warp>128||!expr||left===right||positive===negative||
    (s.match(/[<>]|==|!=/g)||[]).length!==1||
    /&&|\|\||嵌套|取反|右移|左移|异或/.test(s))return null;
  const mod=expr[1]?Number(expr[1]):null,op=expr[2],rhs=Number(expr[3]);
  if((mod!==null&&!pos(mod))||!nat(rhs))return null;
  const active=[];
  const value=[...bits].map((v,j)=>{
    const id=left?j:warp-j-1,lhs=mod?id%mod:id;
    const hit=({'==':lhs===rhs,'!=':lhs!==rhs,'>':lhs>rhs,'<':lhs<rhs,'<=':lhs<=rhs,'>=':lhs>=rhs})[op];
    if(v==='0'||positive!==hit)return '0';
    active.push(id);
    return '1';
  }).join('');
  const opt=k=>p.opts[k].trim().replace(/^0b/i,'');
  const keys=p.keys.filter(k=>opt(k)===value);
  if(p.keys.some(k=>opt(k).length!==warp||!/^[01]+$/.test(opt(k))))return null;
  const choice=keys.length===1?keys[0]:'';
  const why='lane 0 在'+(left?'左':'右')+'，仅保留父掩码中已激活且走'+(positive?'真':'假')+'分支的 lane，得到 '+
    (active.join('、')||'空集')+'。'+(!choice&&p.keys.length?'没有唯一匹配项，请核对。':'');
  return {kind:'父路径掩码',choice,value,unit:'',why,reply:(choice?choice+'\n':'')+value+'\n'+why};
}
function solve(p,x) {
  if(p.broken||x.negative||/【公共条件】|【本题】|[{}]|\x60{3}/.test(p.stem))return;
  const s=p.stem.normalize('NFKC').replace(/\s+/g,'').replace(/[×✕]/g,'x');
  if(!/[\u4e00-\u9fff]/.test(s))return;
  const ask=s.split(/[。;?!]/).filter(Boolean).at(-1)||'';
  if(!/哪些|多少|几|求|计算|多久|什么|率|数目|字节偏移/.test(ask))return;
  if(/改为|换成|未知|未给出|条件不足|改成|假如改|分别是多少/.test(s)||
    (s.match(/\?/g)||[]).length>1)return null;
  if(!x.multi&&Paper.bitMask(p)&&/父(?:路径)?掩码/.test(s))return parentMask(s,p);
  if(/(?:^|[^\d])[-−]\d|\d\.\d(?!\d*(?:ms|μs|ns|us|秒|毫秒|微秒|纳秒|s))/.test(s))return;
  const answer=(...args)=>finish(x,...args);
  const constraint=Constraints.solve(s,ask,x,answer);
  if(constraint!==undefined||x.multi)return constraint;
  for(const fn of [lanes,capacity,memory,pipeline,convolution,work]){
    const out=fn(s,ask,answer);
    if(out!==undefined)return out;
  }
}
module.exports={solve,finish};
