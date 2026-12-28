'use strict';
// Alternative Chinese wording. Operate only on the stem; associate each number
// with an explicit role and reject conflicting measurements before calculation.
const {finish}=require('./structured.cjs');
const {pick}=require('./calculator.cjs');
const pos=(n,max=1e8)=>Number.isSafeInteger(n)&&n>0&&n<=max;
const once=(s,re)=>{
  const a=[...s.matchAll(new RegExp(re.source,'gi'))];
  return a.length===1?Number(a[0][1]):NaN;
};
const cn='零一二三四五六七八九';
function number(t){
  t=t.replaceAll('两','二');
  if(t.length===1&&t!=='十')return cn.indexOf(t);
  const [a,b]=t.split('十');
  return (a?cn.indexOf(a):1)*10+(b?cn.indexOf(b):0);
}
function normalized(raw){
  return raw.normalize('NFKC').replace(/\s+/g,'').replace(/[×✕]/g,'x')
    .replace(/(?<![零一二三四五六七八九十两])(?:[一二三四五六七八九两]?十[一二三四五六七八九]?|[零一二三四五六七八九两])(?=条(?:指令|[,。])|名线程|个线程(?!块|束)|项数据)/g,number)
    .replace(/(?:每|一)条线程/g,'每线程');
}
const perBlock=s=>once(s,/每(?:个)?(?:线程块|块|block)(?:内)?(?:有|配置|含有|包含|含|为|启动)?(\d+)(?:个|名)?线程(?!块|束)/i);
function mapping(s,q,x,num){
  if(/blockDim[=为]\(/i.test(s)&&/threadIdx[=为]\(/i.test(s)&&/块内.*(?:线程号|编号|索引|序号)/.test(q)){
    if(/全局|反向|(?:y|z)(?:维|方向)?最快|从1开始/i.test(s))return null;
    const coord=name=>{
      const ms=[...s.matchAll(new RegExp(name+'[=为]\\((\\d+),(\\d+)(?:,(\\d+))?\\)','gi'))];
      if(ms.length!==1)return [];
      return [Number(ms[0][1]),Number(ms[0][2]),Number(ms[0][3]??(name==='blockDim'?1:0))];
    };
    const b=coord('blockDim'),t=coord('threadIdx');
    if(b.length!==3||t.length!==3||!b.every(v=>pos(v,1024))||b[0]*b[1]*b[2]>1024||!t.every((v,i)=>v>=0&&v<b[i]))return null;
    const [bx,by]=b,[i,j,k]=t;
    return num('块内线性化',i+bx*(j+by*k),'','按 x 先变化，x + Bx × (y + By × z) = '+i+' + '+bx+' × ('+j+' + '+by+' × '+k+')。',{b,t});
  }
  if(/(?:warp|线程束)/i.test(s)&&/(?:覆盖|包含|横跨|跨).{0,15}行/.test(q)&&/第\d+个(?:warp|线程束)/i.test(s)){
    const dims=s.match(/(?:线程块|block)(?:为|有|=|是|大小为)?(\d+)x(\d+)(?![\dx])/i);
    const w=once(s,/(?:每(?:个)?(?:warp|线程束|束)|束宽|warp大小)(?:为|是|=|含|有)?(\d+)/);
    const ordinal=once(s,/第(\d+)个(?:warp|线程束)/);
    if(!dims||!pos(ordinal)||!pos(w,128)||!/(?:沿x(?:方向)?编号|x(?:维|方向)?最快)/i.test(s)||/从1|从一|第0个|改为|变为|全局|完整行/.test(s))return null;
    const bx=+dims[1],by=+dims[2],start=(ordinal-1)*w,end=Math.min(ordinal*w,bx*by)-1;
    if(!pos(bx*by,1024)||start>end)return null;
    return num('线程束行范围',Math.floor(end/bx)-Math.floor(start/bx)+1,'','按第 1 束起算，线程号 '+start+' 至 '+end+'，分别整除行宽 '+bx+'，首尾行均计。',{bx,by,w,ordinal});
  }
  if(/向量|一维数组/.test(s)&&/(?:尾块|末块|最后一(?:个)?(?:线程)?块)/.test(q)&&/线程/.test(q)&&/有效|无效|越界/.test(q)){
    const n=once(s,/长度[为是=]?(\d+)/),t=perBlock(s);
    const bad=/无效|越界/.test(q),valid=/有效/.test(q);
    if(bad===valid||!pos(n)||!pos(t,1024)||!/每(?:个)?线程(?:仅|只)?(?:处理|计算|负责)(?:一|1)个?元素/.test(s)||
      !/最小|向上取整/.test(s)||/循环|步长|起始偏移|比例|百分比/.test(s))return null;
    const left=n%t||t;
    return num('一维尾块',bad?t-left:left,'','按每线程一项。'+n+' 除以 '+t+'，整除时尾块为满块。有效 '+left+'，无效 '+(t-left)+'。',{n,t});
  }
  if(/向量/.test(s)&&/至少|最少/.test(q)&&/块|block/i.test(q)&&/每(?:个)?线程(?:最多|至多)?(?:负责|处理|计算)\d+/.test(s)){
    if(/循环|步长|偏移|二维|重叠|驻留|分批|(?:^|[^a-z])N[=为]\d+/i.test(s))return null;
    const n=once(s,/长度[为是=]?(\d+)/),t=perBlock(s),v=once(s,/每(?:个)?线程(?:最多|至多)?(?:负责|处理|计算)(\d+)(?:项|个?数据|个?元素)/);
    if(!pos(n)||!pos(t,1024)||!pos(v))return;
    return num('向量最小网格',Math.ceil(n/(t*v)),'','总项数 '+n+' 除以每块最大处理量 '+t+'×'+v+' 后向上取整。',{n,t,v});
  }
  if(/像素/.test(s)&&/越界线程|无效线程/.test(q)&&/横纵方向|两个维度/.test(s)){
    const size=s.match(/(\d+)x(\d+)(?:个)?像素/),t=once(s,/(?:横纵方向|两个维度)(?:都|均)?(?:以|按)(\d+)个?线程分块/);
    if(!size||!pos(t,32)||!/向上取整|最小覆盖/.test(s)||!/每(?:个)?线程(?:对应|负责|处理)(?:一|1)个?像素/.test(s)||
      /最后|边界块|比例|步长|卷积|横向|纵向|每块/.test(s))return null;
    const w=+size[1],h=+size[2];
    if(!pos(w)||!pos(h))return null;
    const all=Math.ceil(w/t)*Math.ceil(h/t)*t*t;
    return num('二维网格补齐',all-w*h,'','两个轴分别补到 '+t+' 的整数倍，启动线程 '+all+'，减去 '+w+'×'+h+' 个有效像素。',{w,h,t});
  }
}
function branches(s,q,x,num){
  if(x.multi&&/至少一(?:个)?(?:线程束|warp)/i.test(q)&&/发散|真假分支同时|分歧/.test(q)&&/blockDim\.x/i.test(s)){
    const n=once(s,/blockDim\.x[为=](\d+)/),w=once(s,/(?:warp(?:大小|宽度)|束宽)(?:为|=)?(\d+)/);
    const m=s.match(/threadIdx\.x(<=|<|>=|>)T(?=[。;,?]|$)/i);
    if(!m||!pos(n,1024)||!pos(w,128)||!/一维/.test(s)||/不会|不发生|不出现|&&|\|\||取反/.test(s)||(s.match(/[<>]/g)||[]).length!==1)return null;
    const notes=[],ks=[];
    for(const [k,v] of Object.entries(x.options)){
      if(!/^\d+$/.test(v)||+v>1e8)return null;
      const a=+v+Number(m[1]==='<='||m[1]==='>');
      const yes=a>0&&a<n&&a%w!==0;
      if(yes)ks.push(k);
      notes.push(k+' 分界 '+a+(yes?' 在束内':' 不在束内'));
    }
    return pick(x,'分支阈值',ks,'按每束 '+w+' 个线程和实际块长 '+n+' 判断。'+notes.join('，')+'。');
  }
  if(/SIMD利用率/i.test(q)&&/共同执行/.test(s)&&/分支/.test(s)){
    const common=s.match(/(\d+)个?线程(?:先)?共同执行(\d+)条指令/);
    const paths=[...s.matchAll(/(\d+)个?线程(?:跑|执行)(\d+)条/g)];
    if(!common||paths.length!==2||!/串行/.test(s)||/嵌套|循环|冲突|发射开销/.test(s))return null;
    const w=+common[1],c=+common[2],[[,a,u],[,b,v]]=paths.map(m=>m.map(Number));
    if(!pos(w,128)||!pos(c)||![a,b,u,v].every(n=>pos(n))||a+b!==w||(/束宽/.test(s)?once(s,/束宽[为=]?(\d+)/)!==w:w!==32))return null;
    const total=w*(c+u+v),active=w*c+a*u+b*v;
    return num('分支动态槽位',100*active/total,'%','公共指令和两个串行分支共占 '+total+' 槽。有效槽 '+w+'×'+c+' + '+a+'×'+u+' + '+b+'×'+v+' = '+active+'。',{w,c,a,b,u,v});
  }
}
function tensors(s,q,x,num){
  if(/矩阵乘/.test(s)&&/每轮/.test(s)&&/一共读入|共装入|共加载/.test(q)&&/输入元素/.test(q)){
    const tiles=[...s.matchAll(/(\d+)x(\d+)的?([AB])分块/gi)];
    if(tiles.length!==2||/补零|转置|额外|重复加载|只读/.test(s))return null;
    const a=tiles.find(m=>m[3]==='A'),b=tiles.find(m=>m[3]==='B');
    if(!a||!b||a[2]!==b[1]||![+a[1],+a[2],+b[2]].every(v=>pos(v,1e6)))return null;
    const m=+a[1],k=+a[2],n=+b[2];
    return num('矩形分块加载',(m+n)*k,'','两块各装入一次，输入元素数 '+m+'×'+k+' + '+k+'×'+n+'。',{m,n,k});
  }
  if(/方形分块/.test(s)&&/边长/.test(s)&&/矩阵乘/.test(s)&&/读取量.*原来/.test(q)&&/理想复用/.test(s)){
    const side=once(s,/边长[为=]?(\d+)/),reuse=once(s,/理想复用(\d+)次/);
    if(!pos(side)||side!==reuse||/边界|长方形|减少了/.test(s))return null;
    return num('输入分块复用',1/reuse,'','每份读入数据复用 '+reuse+' 次，读取量为原来 1/'+reuse+'。',{side,reuse});
  }
  if(/FMA/i.test(s)&&/FLOP/i.test(q)&&/\d+x\d+矩阵/.test(s)){
    const mats=[...s.matchAll(/(\d+)x(\d+)矩阵/g)],k=once(s,/每个(?:结果元素|输出)(?:进行|执行)(\d+)次FMA/);
    const cost=once(s,/每次(?:计|算)(\d+)FLOP/);
    if(mats.length!==2||!pos(k)||!pos(cost)||!/(乘积|相乘)/.test(s)||/额外|转置|分批|稀疏|偏置|批量/.test(s))return null;
    const [[,m,a],[,b,n]]=mats.map(t=>t.map(Number));
    if(!pos(m)||!pos(n)||a!==k||b!==k)return null;
    return num('矩阵乘法 FLOP',m*n*k*cost,'','输出 '+m+'×'+n+' 个元素，每项 '+k+' 次乘加，每次计 '+cost+' FLOP。',{m,n,k,cost});
  }
  if(!/卷积/.test(s)||!/(?:一维|1D|同长|居中)/i.test(s))return;
  if(/(步长|步幅)/.test(s)&&(s.match(/步长|步幅/g)||[]).length>1)return null;
  const stride=once(s,/步[长幅][为=是]?(\d+)(?![x\d])/);
  if(/输入区间|输入片段|连续输入范围/.test(q)&&/内部连续输出/.test(s)){
    const o=once(s,/内部连续输出(\d+)个?(?:点|元素|输出)/),k=once(s,/核(?:长度|长|宽度|宽)[为=是]?(\d+)/);
    const d=/膨胀|空洞/.test(s)?once(s,/(?:膨胀率|空洞率)[为=是]?(\d+)/):1;
    if(![stride,o,k,d].every(v=>pos(v))||/转置|多通道|池化|越界/.test(s))return null;
    return num('卷积连续跨度',(o-1)*stride+(k-1)*d+1,'','先算首末窗口的起点距离，再加膨胀后核宽。('+o+'−1)×'+stride+' + ('+k+'−1)×'+d+' + 1。',{o,k,d,stride});
  }
  if(/相邻的?(?:两|2)个输出块/.test(s)&&/相同|交叠|重叠/.test(q)&&/halo|输入块/i.test(q)){
    const k=once(s,/核(?:宽度|宽|长)[为是=]?(\d+)/);
    if(!pos(k)||stride!==1||/空洞|膨胀|二维|多通道/.test(s)||!/内区|内部|不考虑序列边界/.test(s))return null;
    return num('相邻输入块交叠',k-1,'','每块输入长度为输出长度加 '+(k-1)+'，相邻块起点只移动一个输出块宽度。',{k,stride});
  }
  if(/乘法/.test(q)&&/越界.*不参与乘法/.test(s)&&/居中/.test(s)&&/同长|同尺寸/.test(s)){
    const n=once(s,/长度[为是=]?(\d+)的?向量/),k=once(s,/宽[为是=]?(\d+)的?卷积核/);
    if(stride!==1||!pos(k)||!pos(n)||!(k%2)||/膨胀|空洞|二维/.test(s))return null;
    const r=Math.min(n-1,(k-1)/2);
    return num('有效乘法次数',n*(1+2*r)-r*(r+1),'','按中心和左右有效项累加，'+n+'×'+(1+2*r)+' − '+r+'×'+(r+1)+'。',{n,k,stride});
  }
}
function memory(s,q,x,num){
  const bank=/bank/i.test(s)&&/几路冲突|冲突度/.test(q);
  const sectors=/扇区/.test(q)&&/多少个|几个/.test(q);
  const bytes=/首?地址(?:间隔|相差|差).*字节/.test(q)&&/相邻lane/i.test(q);
  if(!bank&&!sectors&&!bytes)return;
  if(!/float/i.test(s)||/float(?:2|4|16|64)|非连续|多端口|双端口|广播|写入|跨度未知|重复|未对齐|列主序|部分活跃|第\d+束/.test(s))return;
  const b=once(s,/(\d+)个?单端口bank/),w=once(s,/宽(?:度)?[为是=]?(\d+)(?:字节|B)/);
  const lanes=once(s,/(\d+)个?(?:线程|lane)(?!块|束)/);
  if(bank&&/同一列/.test(s)&&/改为/.test(s)){
    const tiles=[...s.matchAll(/([A-Za-z_]+)\[(\d+)\]\[(\d+)\]/g)];
    if(!pos(b,128)||w!==4||!pos(lanes,128)||!/行主序/.test(s)||!/各读一行|每线程.*一行/.test(s)||
       tiles.length!==2||!tiles[0][1].endsWith(tiles[1][1])||+tiles[1][2]<lanes||+tiles[1][3]<1||
       !/改为\w+\[\d+\]\[\d+\]后冲突度/.test(s))return null;
    const stride=+tiles[1][3],counts=new Array(b).fill(0);
    if(!pos(stride))return null;
    for(let i=0;i<lanes;i++)counts[i*stride%b]++;
    return num('填充后列访存',Math.max(...counts),'','只看修改后的行跨度 '+stride+' 个字，按 (行号 × '+stride+' + 列号) mod '+b+' 统计最忙的 bank。',{lanes,stride,b});
  }
  const parts=[...s.matchAll(/\[(?:(\d+)\+)?(\d+)[*x](lane|t|i)(?:\+(\d+))?\]/gi)];
  if(!parts.length)return;
  if(parts.length!==1||parts[0][1]&&parts[0][4])return null;
  const [,before,coef,v,after]=parts[0],step=+coef,offset=+(before||after||0);
  if(!pos(step)||!pos(offset+1))return null;
  if(bytes){
    if(!/float占4字节/i.test(s)||!new RegExp('lane'+v+'访问','i').test(s))return null;
    return num('相邻地址差',step*4,'B','下标递增 '+step+'，常数项抵消。每个元素 4 B。',{step,offset});
  }
  if(!pos(lanes,128)||!/读/.test(s))return null;
  if(v.toLowerCase()!=='lane'){
    const range=s.match(new RegExp(v+'=(\\d+)\\.\\.(\\d+)','i'));
    if(!range||+range[1]!==0||+range[2]!==lanes-1)return null;
  }
  if(bank&&/共享内存/.test(s)){
    if(!pos(b,128)||w!==4)return null;
    const counts=new Array(b).fill(0);
    for(let i=0;i<lanes;i++)counts[(step*i+offset)%b]++;
    return num('单端口 bank',Math.max(...counts),'','每个 float 占一个字，计算 ('+step+'×lane + '+offset+') mod '+b+'，逐 bank 统计不同字数。',{b,lanes,step,offset});
  }
  if(sectors){
    const size=once(s,/按(\d+)(?:B|字节)划分扇区/),align=once(s,/首(?:地)?址(?:按)?(\d+)(?:B|字节)对齐/);
    if(!pos(size)||!pos(align)||align%size!==0)return null;
    const ids=new Set();
    for(let i=0;i<lanes;i++)for(let j=0;j<4;j++)ids.add(Math.floor((4*(i*step+offset)+j)/size));
    return num('全局访存扇区',ids.size,'','每个地址为 4×('+step+'×线程号 + '+offset+')，按 '+size+' 字节分段，统计不同段。',{lanes,size,step,offset});
  }
}
function capacity(s,q,x,num){
  if(/共享内存/.test(s)&&/对齐.*向上取整/.test(s)&&/最大.*KiB/.test(q)){
    const total=once(s,/(\d+)KiB的?SM共享内存/),reserve=once(s,/(?:扣除|预留|减去)(\d+)KiB/);
    const grain=once(s,/按(\d+)KiB对齐/),n=once(s,/同时(?:容纳|驻留)(\d+)个?(?:线程块|块|block)/i);
    if(![total,reserve,grain,n].every(v=>pos(v))||reserve>=total||!/只按|仅按|只看/.test(s)||/额外|寄存器/.test(s))return null;
    return num('共享内存可申请量',Math.floor((total-reserve)/(n*grain))*grain,'KiB','扣除保留量后可用 '+(total-reserve)+' KiB。分给 '+n+' 块，按 '+grain+' KiB 向下取整。',{total,reserve,grain,n});
  }
  if(/寄存器/.test(s)&&/线程槽/.test(s)&&/驻留.*上限/.test(q)){
    const regs=once(s,/SM(?:上)?有(\d+)个?寄存器/),threads=once(s,/(\d+)个?线程槽/),blocks=once(s,/(\d+)个?块槽/);
    const block=perBlock(s),per=once(s,/每(?:个)?线程(?:使用|用|需)(\d+)个?寄存器/);
    if(![regs,threads,blocks,block,per].every(v=>pos(v))||!/忽略(?:分配)?粒度/.test(s)||/共享内存|warp|线程束/i.test(s))return null;
    const limits=[Math.floor(regs/(block*per)),Math.floor(threads/block),blocks];
    return num('驻留块数上限',Math.min(...limits),'','按寄存器、线程和块槽三项分别可驻留 '+limits.join('、')+' 块，取最小值。',{regs,threads,blocks,block,per});
  }
  if(/占用率|occupancy/i.test(q)&&/活跃(?:warp|线程束)上限/i.test(s)&&/驻留/.test(s)){
    const max=once(s,/活跃(?:warp|线程束)上限[为=是]?(\d+)/),n=once(s,/同时驻留(\d+)个?(?:线程)?块/),b=perBlock(s);
    const w=once(s,/(?:warp(?:大小|宽度)|束宽)[为=是]?(\d+)/);
    if(![max,n,b,w].every(v=>pos(v))||/寄存器|按线程数|其他限制|还受/.test(s))return null;
    const live=n*Math.ceil(b/w);
    if(live>max)return null;
    return num('理论占用率',100*live/max,'%','每块占 ceil('+b+'/'+w+') 束，'+n+' 块共 '+live+' 束，除以最大 '+max+' 束。',{b,w,n,max});
  }
}
function solve(p,x){
  if(p.broken||x.negative||/【公共条件】|【本题】|[{}]|\x60{3}/.test(p.stem))return;
  const s=normalized(p.stem),q=s.split(/[。;?!]/).filter(Boolean).at(-1)||'';
  if(s.length>850||!/[\u4e00-\u9fff]/.test(s)||!/几|多少|计算|求|哪些|利用率|占用率|冲突度|上限|编号|线程数|最大|最小/.test(q))return;
  if(/未知|未给出|未说明|另有|换成|改成|变为|更改|不确定/.test(s)||/改为/.test(s)&&!/改为\w+\[\d+\]\[\d+\]后冲突度/.test(s)||
    /(?:^|[^\d])[-−]\d|\d\.\d/.test(s)||(s.match(/\?/g)||[]).length>1)return;
  const num=(kind,n,unit,why,fields)=>finish(x,kind,n,unit,why,fields);
  for(const fn of (x.multi?[branches]:[mapping,branches,tensors,memory,capacity])){
    const result=fn(s,q,x,num);
    if(result!==undefined)return result;
  }
}
module.exports={solve};
