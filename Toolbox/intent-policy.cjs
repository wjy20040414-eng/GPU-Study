'use strict';
const {analyze}=require('./intent-facts.cjs');
const Core=require('./calculator.cjs'),Q=require('./cn-quantities.cjs');
const titles={
 grid_warps:'全网格线程束数',block_warps:'每块线程束数',mixed:'边界发散线程束数',
 uniform:'边界不发散线程束数',mixed_ratio:'发散线程束占比',tail_valid:'末块有效线程数',
 tail_invalid:'末块无效线程数',grid_threads:'网格总线程数',grid_invalid:'网格越界线程数',
 grid_blocks:'网格线程块数',block_threads:'每块线程数',shared_total:'跨块共享内存',
 shared_block:'每块共享内存',array_bytes:'输入容量',bank:'bank 冲突路数',payload:'每束有效载荷',
 burst:'物理突发传输量',bandwidth:'理想吞吐上限',sm_blocks:'每个 SM 驻留块数',occupancy:'理论占用率',
};
function arbitrate(candidates){
 const [a,...rest]=candidates.filter(Boolean);
 const conflict=rest.some(b=>a.choice!==b.choice||
    (a.value!=null&&b.value!=null&&a.value!==''&&b.value!==''&&
      String(a.value)+(a.unit||'')!==String(b.value)+(b.unit||'')));
 return {answer:conflict?null:a||null,conflict};
}
function gridTarget(a,scope){
 if(/行号|列号|行数|第\d+|编号|掩码|最多|每行|寻址|占用|利用率|寻址|分配到|驻留|资源|sm上|每个?sm|每个?线程束|指令|周期|共享内存|字节|同一时刻|同时执行|不同的行/.test(a))return '';
 const target=a.split(/[,，]/).at(-1);
 if(/分母/.test(a)&&/线程束/.test(a))return 'grid_warps';
 if(/线程束|几束/.test(a)){
   if(!/线程束|几束/.test(target)&&/线程块|线程数/.test(target))return '';
   if(!['grid','block'].includes(scope))return '';
   if(/(?:没有|未)(?:发生|出现)?(?:分支|控制流)?发散|不(?:会)?(?:发生|出现)?(?:分支|控制流)?发散|无分歧|同一路径/.test(a))
     return scope==='grid'&&!/比例|占比|百分比/.test(a)?'uniform':'';
   if(/发散|分歧|两条路径|有效.*无效|无效.*有效|通过.*不通过|真假|一部分.*另一部分|部分越界/.test(a)){
     if(scope!=='grid')return '';
     return /比例|占比|百分比/.test(a)?'mixed_ratio':'mixed';
   }
   if(/有效|无效|越界|活跃|部分|空闲|全满|满足|含有|百分比|比例/.test(a))return '';
   if(scope==='block')return 'block_warps';
   if(/总|所有|全部|整个|一共|共有|生成|全网格|合计|全局|总计|启动/.test(a))return 'grid_warps';
   return '';
 }
 const valid=/有效|没(?:有)?越界|未越界|不越界|实际参与|未超出|未超界|未超限/.test(a);
 const invalid=!valid&&/无效|越界|超界|闲置|多余|未参与/.test(a);
 if(scope==='tail')return valid?'tail_valid':invalid?'tail_invalid':'';
 if(scope==='grid'&&invalid)return 'grid_invalid';
 if(valid||invalid)return '';
 if(/多少(?:个)?(?:线程)?块|几个(?:线程)?块|块的?(?:数量|总数|数目)/.test(target))return 'grid_blocks';
 if(/(?:多少|几)个?线程(?!块)|线程(?:的)?(?:总数|数量|数目)/.test(target))
    return scope==='block'?'block_threads':scope==='grid'?'grid_threads':'';
 return '';
}
function complete(p,names){
 return names.every(k=>{
   const v=p.facts[k];
   return v&&!p.conflicts.has(k)&&Number.isFinite(v.n)&&v.n>0&&
      (v.source==='cuda-default'?k==='warp'&&v.n===32:
       v.start>=0&&v.raw&&p.paper.stem.slice(v.start,v.end)===v.raw);
 });
}
function candidates(p){
 const {ask:a,scope,facts:f,x:{s}}=p,defs={};
 const add=(id,keys)=>{if(complete(p,keys))defs[id]=keys};
 const size=f.bx&&f.by?['bx','by']:['t'];
 const dims=size.length===2?['w','h',...size]:['n','t'];
 const hardware=size.length===2?f.bx.n*f.by.n:f.t?.n;
 const grid=/(?:图像|像素|向量长度|数组长度|输入长度)/.test(s);
 const cover=/最小|最少|恰好覆盖|刚好覆盖|向上取整|尽量少/.test(s);
 const unusual=/额外启动|额外分配|可以多|步长|跨步|转置|卷积|分块矩阵|向量化|每(?:个)?线程(?:负责|需要|计算|处理|对应|读取|写入)(?:多|两|若干|[二三四五六七八九]|[2-9]|\d{2})|每(?:个)?线程(?:处理|计算)一行|每行一个线程|三维|blockdim\.z|y方向变化最快/.test(s);
 const simple=!/卷积|矩阵乘|掩码|占用率|warp\s*利用率|共享内存|寄存器|流水线|规约|t\.kernel|threadidx\.[xy]\s*[%&]|if\s*\([^)]*(?:==|>|%)/i.test(s);
 const question=/多少|几个|几束|几路|几字节|占比|总数|数目|求|数量|问|合计|多大|总计|字节数/.test(a);
 const target=gridTarget(a,scope);
 if(/blockidx\.[xy]\s*={1,2}\s*\d|第\s*\d+\s*个?\s*(?:线程块|block)/.test(p.paper.prompt.toLowerCase()))return defs;
 if(simple&&question&&grid&&(cover||unusual)&&
    (target||/线程束|几束|最后一个|末块|右下角/.test(a))&&!/如何划分|哪|根据.*表|分别属于/.test(a)){
    p.domain='grid';
    if(unusual||!hardware||hardware>1024||!cover){p.blocked='mapping';return defs}
    if(scope==='grid'){
      for(const id of ['grid_warps','mixed','uniform','mixed_ratio'])add(id,[...dims,'warp']);
      for(const id of ['grid_blocks','grid_threads','grid_invalid'])add(id,dims);
    }else if(scope==='block'){
      add('block_warps',[...size,'warp']);add('block_threads',size);
    }else if(scope==='tail'){
      add('tail_valid',dims);add('tail_invalid',dims);
    }
    if(!target&&/活跃|行号|掩码|多少行|最多|几行|范围|路径数|利用率|百分比|同一时刻/.test(a)){
       p.domain=null;return {};
    }
    p.intent=target;
    return defs;
 }
 if(question&&scope==='sm'&&/占用率|驻留.*块/.test(a)&&f.t&&f.regs&&f.perReg&&f.perShared&&
    !/每(?:个)?线程块(?:还|额外|另)|固定|静态|粒度为|向上取整|取整到|warp上限|最大线程束/.test(s)){
    p.domain='occupancy';p.intent=/占用率/.test(a)?'occupancy':'sm_blocks';
    add(p.intent,['t','maxThreads','maxBlocks','regs','perReg','perShared','sharedKiB','warp']);
    return defs;
 }
 if(question&&/最大吞吐量|带宽上限|峰值吞吐/.test(a)&&/充分利用|利用率(?:为|是)?100%/.test(s)&&
    !/未充分|不充分|不能|一半|无法|额外流量|有效带宽/.test(s)&&f.peak&&/gb\/s/.test(s)){
    p.domain='memory';p.intent='bandwidth';add(p.intent,['peak']);return defs;
 }
 if(question&&/输入(?:整数|浮点数|浮点)?(?:数组|矩阵)|矩阵总共|数组共占/.test(a)&&/字节|容量|空间/.test(a)&&f.rows&&f.cols&&
    !/对齐|填充|padding|pitch|批次|矩阵乘|两个数组/.test(s)){
    p.domain='memory';p.intent='array_bytes';add('array_bytes',['rows','cols','word']);return defs;
 }
 if(!question||/(?:\x60{3}|__global__|__shared__|\{|\}|卷积|矩阵乘|halo|多维数组)/.test(s))return defs;
 if(/bank|存储体/.test(a)&&/几路|冲突度|冲突路数/.test(a)&&(f.stride||f.strideBytes)&&!/字节步长|字节为单位|广播|偏移|部分活跃/.test(s)){
    p.domain='memory';p.scope='warp';p.intent='bank';add('bank',['banks','bankBytes','warp','word',f.stride?'stride':'strideBytes']);
    if(f.stride&&f.strideBytes)p.blocked='units';
 }else if(/(?:一次|每次|单次)(?:物理)?(?:dram)?突发传输/.test(a)&&/字节/.test(a)&&!/利用率|有效|分别|浪费|多少次/.test(a)){
    p.domain='memory';p.intent='burst';add('burst',['burst']);
 }else if(/共享内存/.test(a)&&/字节|容量|空间/.test(a)&&hardware&&hardware<=1024&&
    /每(?:个)?线程.{0,13}(?:存放|写入|分配|存储|保存)(?:一个|1个)/.test(s)&&!/缓冲|填充|额外|对齐|双份/.test(s)){
    p.domain='memory';
    const per=[...size,'word'];
    if(/同时|驻留|并发/.test(a)){p.intent='shared_total';add(p.intent,[...per,'resident'])}
    else if(/累计|累积|所有|全部/.test(a)){p.intent='shared_total';add(p.intent,[...per,'allBlocks'])}
    else if(scope==='block'){p.intent='shared_block';add(p.intent,per)}
    else p.blocked='scope';
 }else if(/线程束|每束/.test(a)&&/有效字节|有效载荷|有效负载|实际请求/.test(a)&&
      /每(?:个)?线程(?:各)?(?:读(?:取)?|写(?:入)?|访问)(?:一个|1个)/.test(s)&&!/部分|半个|未激活|禁用|不活跃|掩码/.test(s)){
    p.domain='memory';p.scope='warp';p.intent='payload';add(p.intent,['warp','word']);
 }
 return defs;
}
function project(p,id){
 const keys=p.eligible?.[id];
 if(!keys||!complete(p,keys)||p.blocked||p.negative||p.multiple||p.paper.mode==='multi')return null;
 const v=Object.fromEntries(keys.map(k=>[k,p.facts[k].n]));
 if(!keys.every(k=>Number.isSafeInteger(v[k])))return null;
 const {bx=v.t,by=1,w=v.n,h=1,warp=32,word}=v;
 const threads=bx*by;
 let n,why,unit='';
 if(p.domain==='grid'){
   if(!threads||threads>1024||warp>1024)return null;
   const per=Math.ceil(threads/warp);
   if(id==='block_warps'){n=per;why='按块划分，⌈'+threads+'/'+warp+'⌉ = '+n+'。'}
   else if(id==='block_threads'){n=threads;why='一块有 '+n+' 个线程。'}
   else{
     const g=Core.shape({w,h,bx,by,warp});if(!g)return null;
     const tail=((w-1)%bx+1)*((h-1)%by+1);
     n=({grid_warps:g.warps,grid_blocks:g.blocks,grid_threads:g.threads,grid_invalid:g.invalid,
       mixed:g.mixed,uniform:g.warps-g.mixed,mixed_ratio:g.mixed/g.warps*100,
       tail_valid:tail,tail_invalid:threads-tail})[id];
     why='网格 '+g.nx+'×'+g.ny+'，每块 '+threads+' 个线程。';
     if(keys.includes('warp'))why+='每块独立向上取整得 '+per+' 束，全网格 '+g.warps+' 束。';
     if(['mixed','uniform','mixed_ratio'].includes(id))why+='逐束检查边界条件，束内真假并存的有 '+g.mixed+' 束。';
     if(id==='mixed_ratio')unit='%';
     if(id.startsWith('tail'))why+='右下块覆盖 '+((w-1)%bx+1)+'×'+((h-1)%by+1)+' 个有效元素。';
     if(id==='grid_invalid')why+='总启动数减去有效元素数，'+g.threads+' − '+w*h+'。';
   }
   if(keys.includes('warp')&&p.facts.warp.source==='cuda-default')why+='按 CUDA 默认每束 32 个线程。';
  }else if(p.domain==='occupancy'){
    if(v.t>1024||v.maxThreads%warp!==0||v.t%warp!==0)return null;
    const g=Core.resources({threads:v.maxThreads,blocks:v.maxBlocks,regs:v.regs,perThread:v.perReg,
      shared:v.sharedKiB*1024,perBlock:v.t*v.perShared,t:v.t,warp});
    if(!g)return null;
    n=g.n;if(id==='occupancy'){n=g.occupied;unit='%'}
    why='按每个 SM 计算，'+Object.entries(g.limits).map(([k,m])=>k+'允许 '+m+' 块').join('，')+'，取最小值 '+g.n+' 块。';
    if(id==='occupancy')why+='占用率为 '+g.total+' / '+v.maxThreads+'。';
 }else if(id==='bandwidth'){
    n=v.peak;unit='GB/s';why='假定每次突发都充分利用，吞吐量上限等于给出的物理峰值。';
 }else if(id==='bank'){
    if(v.bankBytes!==word)return null;
    const step=v.stride??(v.strideBytes/word);
    if(!Number.isSafeInteger(step)||step<=0)return null;
    n=Core.lanes({w:warp,banks:v.banks,word,step})?.degree;
    why=(v.strideBytes?v.strideBytes+' 字节 / '+word+' 字节 = '+step+' 个元素。':'')+'按 (lane × '+step+') mod '+v.banks+' 分组，同一 bank 中不同地址的最大个数为 '+n+'。';
 }else{
    const factors=keys.map(k=>v[k]);n=factors.reduce((t,k)=>t*k,1);unit='B';
    why=titles[id]+'按 '+factors.join(' × ')+' 计算，单位为字节。';
 }
 const x={...p.x,pairs:p.x.pairs.map(([k,t])=>[k,unit?t:t.replace(
   /warps|threads|blocks/.test(id)||['mixed','uniform'].includes(id)?
   (/warps/.test(id)||['mixed','uniform'].includes(id)?/(?:个)?(?:线程束|warps?|束)$/:/blocks/.test(id)?/(?:个)?(?:线程块|块|blocks?)$/:/(?:个)?(?:线程|threads?)$/):/(?!)/,'')])};
 const z=Q.calc(x,titles[id],n,why,unit);
 return z&&{...z,proof:keys.map(k=>p.facts[k])};
}
function plan(q,old){
 const raw=Core.read(q);
 if(!raw)return {answer:null,reason:'malformed',eligible:{}};
 const p={...analyze(q),answer:old||null,eligible:{},intent:'',conflict:false,reason:old?'specialist':'open',x:Q.input(raw)};
 const stop=reason=>Object.assign(p,{answer:null,reason,blocked:reason});
 if(p.negative){if(old&&/控制流|支配|掩码|SIMT/i.test(old.kind))return p;return stop('negative')}
 if(p.paper.mode==='multi')return p;
 p.eligible=candidates(p);
 if(!p.domain)return p;
 if(p.multiple)return stop('multiple');
 const related={
   grid:['w','h','n','t','bx','by','warp'],occupancy:['t','maxThreads','maxBlocks','regs','perReg','perShared','sharedKiB','warp'],
   array_bytes:['word','rows','cols'],bank:['banks','bankBytes','stride','strideBytes','word','warp'],
   shared_block:['t','bx','by','word'],shared_total:['t','bx','by','word','resident','allBlocks'],
   bandwidth:['peak'],burst:['burst'],payload:['warp','word'],
 };
 const used=p.eligible[p.intent]||related[p.intent]||related[p.domain]||[];
 p.disagreement=used.filter(k=>p.conflicts.has(k));
 if(p.disagreement.length){p.conflict=true;return stop('inconsistent')}
 if(p.blocked)return stop(p.blocked);
 // A scalar launch projection assumes one element per worker and a union of invalid axes.
 if(p.scope==='tail'||p.domain==='grid'){
   const stem=p.paper.stem.replace(/\s/g,'');
   if(/(?:每(?:个)?线程|线程[a-z])(?:负责|计算|处理|装入)(?:从[^。]{0,18}开始的)?连续(?:[2-9]|\d{2,})|部分有效|同时越界|均越界|都越界/.test(stem))
     return Object.assign(p,{reason:'open',answer:null,eligible:{},intent:''});
 }
 if(!Object.keys(p.eligible).length)return stop('missing');
 if(!p.intent){p.answer=null;p.reason='uncertain';p.needsModel=true;return p}
 if(!p.eligible[p.intent])return stop('missing');
 const next=project(p,p.intent);
 if(!next)return stop('options');
 // A general solver may have answered another scope. Only compare tools
 // that claim the same quantity, e.g. divergence vs divergence.
 const same={mixed:/^(二维发散|边界发散|发散线程束数)$/,grid_threads:/^一维网格$/,grid_warps:/^(二维网格|网格线程束|全网格线程束数)$/,
   block_warps:/^每块线程束数$/,tail_valid:/^末块有效线程数$/,bank:/^bank 冲突路数$/,array_bytes:/^输入数组$/,bandwidth:/^吞吐上限$/};
 const peer=old&&same[p.intent]?.test(old.kind)?old:null;
 const vote=arbitrate([next,peer]);
 return Object.assign(p,vote,{checked:peer?2:1,reason:vote.conflict?'disagreement':'verified'});
}
module.exports={plan,arbitrate,project,titles,complete};
