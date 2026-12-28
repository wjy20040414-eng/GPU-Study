'use strict';
// All source positions are offsets into the NFKC text produced by Paper.split.
// Option text never enters the fact store. Only explicit local overrides win.
const Paper=require('./paper.cjs');
function readFacts(p){
 const s=p.stem, pivot=s.lastIndexOf('【本题】'), buckets=new Map();
 const record=(name,n,start,end,source='stem')=>{
    if(!buckets.has(name))buckets.set(name,[]);
    const raw=s.slice(start,end);
    const override=/改为|改用|替换成|调整为|换成|改成|更正为/.test(s.slice(Math.max(0,start-22),start).split(/[。;?]/).at(-1));
    buckets.get(name).push({name,n,start,end,source:pivot>0&&start<pivot?'material':source,raw,override});
 };
 function get(names,pattern){
    const rx=new RegExp(pattern.source,'igdu');
    for(const m of s.matchAll(rx))names.split(' ').forEach((name,j)=>{
      const loc=m.indices[j+1];if(!loc)return;
      const raw=m[j+1];
      record(name,Number(raw.replace(/,/g,'')),loc[0],loc[1]);
    });
 }
 get('w',/(?:\bx\s*方向(?:\s*\(水平方向\))?|水平(?:方向)?|图像宽(?:度)?|(?<!bank|带|束|存储体)宽(?:度)?|width)\s*(?:有|为|是|=|:)?\s*(\d+(?:,\d{3})*)(?!\d|\s*(?:位|字节|bit))/);
 get('h',/(?:\by\s*方向(?:\s*\((?:竖直|垂直)方向\))?|垂直方向|图像高(?:度)?|高(?:度)?|height)\s*(?:有|为|是|=|:)?\s*(\d+(?:,\d{3})*)/);
 get('w',/col\s*<\s*(\d+)/);
 get('h',/row\s*<\s*(\d+)/);
 if(!buckets.has('h')&&!buckets.has('w')){
   get('w h',/(?:分辨率|宽\s*[x×*]\s*高|图像尺寸|图像大小|图像为)\s*(?:为|是|=|:)?\s*(\d+)\s*[x×*]\s*(\d+)/);
   get('h w',/高\s*[x×*]\s*宽\s*(?:为|是|=|:)?\s*(\d+)\s*[x×*]\s*(\d+)/);
   get('w h',/(\d+)\s*[x×*]\s*(\d+)\s*(?:像素)?(?:的)?图(?:像)?/);
 }
 get('bx by',/(\d+)\s*[x×*]\s*(\d+)\s*(?:的)?\s*(?:线程块|block\b)/);
 get('bx by',/(?:线程块|块形状|block(?:dim|\s+size)?\b|每块)\s*(?:的)?\s*(?:大小|尺寸|形状|布局)?\s*(?:改为|改用|换成|改成|调整为|为|有|由|是|=|:)?\s*\(?\s*(\d+)\s*(?:[x×*]|,\s*)\s*(\d+)/);
 if(/横纵方向都以\s*\d+\s*个线程分块/.test(s)){
   for(const k of ['bx','by'])get(k,/横纵方向都以\s*(\d+)\s*个线程分块/);
 }
 get('bx',/\b(?:bx|blockdim\.x)\s*=\s*(\d+)/);
 get('by',/\b(?:by|blockdim\.y)\s*=\s*(\d+)/);
 get('warp',/(?:warp(?:\s+size)?|线程束|束宽)\s*(?:大小|宽度|长度)?\s*(?:为|有|含|包含|是|=|:|由|is)\s*(\d+)/);
 get('warp',/每(?:个)?\s*(?:warp|线程束)\s*(?:有|含有|包含|含)?\s*(\d+)\s*(?:个)?(?:线程(?!块)|lane)/);
 get('n',/(?:向量|数组|输入)(?:的)?长度\s*(?:为|=|:|是)?\s*(\d+)/);
 get('t',/(?:每(?:个)?\s*(?:(?:线程)?块|block)(?:有|含|包含|使用)?|线程块大小(?:为|是|=)|块大小(?:为|是|=))\s*(\d+)(?!\d|\s*[x×*])\s*(?:个)?(?:线程(?!块)|(?=[,。;?]))/);
 get('rows',/\brows\s*=\s*(\d+)/);
 get('cols',/\bcols\s*=\s*(\d+)/);
 get('rows cols',/(\d+)\s*行\s*(\d+)\s*列/);
 get('word',/(?:int|float|double|每(?:个)?元素|每个数|每项|每个数据|字长)\s*(?:大小|宽度)?\s*(?:占用|占|为|是|=)?\s*(\d+)\s*(?:字节|B\b)/);
 get('word',/(?:读(?:取)?|写(?:入)?|存放|访问)\s*(?:一个|1个)?\s*(\d+)\s*(?:字节|B\b)\s*(?:的)?(?:元素|数|数据|浮点|整数)/);
 if(!buckets.has('word')){
   const kinds=[...s.matchAll(/\b(float|double|fp32|fp64|fp16|int32|int64|half)\b/ig)];
   if(new Set(kinds.map(m=>m[1].toLowerCase())).size===1){
      const a=kinds[0],n=/^(?:fp16|half)$/i.test(a[0])?2:/64|double/i.test(a[0])?8:4;
      record('word',n,a.index,a.index+a[0].length,'type-width');
   }
 }
 get('allBlocks',/(?:总共|一共|共有|总计|共)?(?:加载|启动|发射)?\s*(\d+)\s*个线程块(?:中|,|。|全|共|$)/);
 get('resident',/(?:同时|并发|实际)?驻留\s*(\d+)\s*(?:个)?(?:线程)?块/);
 get('banks',/(\d+)\s*个\s*(?:bank|存储体)/);
 get('bankBytes',/(?:bank|存储体)\s*(?:的)?(?:宽|宽度)\s*(?:为|=)?\s*(\d+)\s*字节/);
 get('stride',/(?:步长|跨距|stride)\s*(?:为|是|=)?\s*(\d+)(?!\d|\s*字节)/);
 get('strideBytes',/(?:步长|跨距|stride)\s*(?:为|是|=)?\s*(\d+)\s*(?:字节|B\b)/);
 get('maxBlocks',/(?:sm|simt\s*核)\s*最多(?:有|支持|容纳|允许)\s*(\d+)\s*个?(?:线程)?块/);
 get('maxThreads',/(?:最大线程数|最多线程数|最多支持的线程数)\s*(?:为|是|=)?\s*(\d+)/);
 get('sharedKiB',/(?:sm|simt\s*核)\s*(?:有|提供|配备)\s*(\d+)\s*KiB\s*(?:的)?共享内存/);
 get('regs',/(?:共有|总计|配备|有)\s*(\d+)\s*个\s*寄存器/);
 get('perReg',/每(?:个)?线程\s*(?:使用|需要|占用)\s*(\d+)\s*个\s*寄存器/);
 get('perShared',/每(?:个)?线程\s*(?:使用|需要|占用)(?:\s*\d+\s*个\s*寄存器\s*和)?\s*(\d+)\s*字节\s*共享内存/);
 get('burst',/(?:突发(?:传输)?(?:大小|长度)|burst(?:\s+size)?)\s*(?:为|=|是)?\s*(\d+)\s*(?:字节|B\b)/);
 get('peak',/峰值带宽\s*(?:为|=|是)?\s*(\d+(?:\.\d+)?)\s*GB\/s/);
 const facts=Object.create(null),conflicts=new Set(),disputed=Object.create(null);
 for(const [name,group] of buckets){
   let list=group;
   if(group.some(v=>v.override&&v.source!=='material'))list=group.filter(v=>v.override&&v.source!=='material');
   if(new Set(list.map(v=>v.n)).size!==1||!Number.isFinite(list[0].n)||list[0].n<=0){
      conflicts.add(name);disputed[name]=[...new Set(list.map(v=>v.n))].slice(0,5);continue;
   }
   facts[name]=list.at(-1);
 }
 if(!buckets.has('warp')&&!/(?:束宽|warp\s*(?:大小|宽度|size))\s*(?:为|是|=|:)\s*(?:未知|[a-z]|未给)/i.test(s))
   facts.warp={name:'warp',n:32,source:'cuda-default',raw:'',start:-1,end:-1};
 return {facts,conflicts,disputed};
}
function focus(p){
 const body=p.prompt.replace(/\x60{3}[\s\S]*?\x60{3}/g,' ').replace(/\/\/[^\n]*/g,' ');
 const clean=body.replace(/(?:请选择所有|若所列选项|选择所有符合|若选项不匹配)[^。?]*/g,'')
   .replace(/^\s*(?:【(?:单选|多选|计算题)】)?\s*\d+(?:\.\d+)?\.?\s*/,'').trim();
 const parts=clean.split(/[。;?\n]/).map(t=>t.trim()).filter(Boolean);
 const questions=parts.filter(t=>/多少|几(?:个|条|束|块|路|字节|次|组)|哪|问|求|何|占比|比例|总数|数量|能否|如何|how\s+many/i.test(t));
 let phrase=questions.at(-1)||parts.at(-1)||clean;
 phrase=phrase.replace(/(?:暂不考虑|不考虑|忽略|无须考虑|无需考虑|不用考虑|尽管|即使|若要统计|为了计算|已知)[^,]*,/g,'')
   .replace(/(?:只问|而是求|改问|现在求|只需求|只计算)[^,]*$/g,m=>m.trim());
 if(/,\s*(?:请问|问|求出)/.test(phrase))phrase=phrase.split(/,\s*(?:请问|问|求出)/).at(-1);
 if(/只问|改问|而是求/.test(phrase))phrase=phrase.split(/只问|改问|而是求/).at(-1);
 return {phrase,parts};
}
function analyze(q){
 const paper=Paper.split(q),{facts,conflicts,disputed}=readFacts(paper),{phrase,parts}=focus(paper);
 const ask=phrase.toLowerCase().replace(/\s+/g,'').replace(/(?:cuda)?blocks?/g,'线程块').replace(/warps?/g,'线程束');
 // Resolve scope against the last explicit phrase. In “同一个 warp 内…
 // 这种 warp 有几束” the first warp is a predicate, not the counted range.
 const segments=ask.split(/[,，]/);
 const identify=t=>
   /右下|最后(?:一|的)|最后(?:线程)?块|尾块|末(?:尾|块|个|端|线程块|的)/.test(t)?'tail':
   /每(?:个)?(?:线程)?块|单(?:个)?(?:线程)?块|(?<!同)一个?(?:线程)?块(?:中|内|里|会|总|的|有|分|共|合计|包含|启动|生成|要)|只看一(?:个)?线程块|块内|单个cta/.test(t)?'block':
   /每个?sm|每个?simt核|每个?多处理器/.test(t)?'sm':
   /所有(?:线程)?块|全部(?:线程)?块|全网格|整个网格|本次启动|各块合|全局|全体线程块/.test(t)?'grid':
   /每个?线程束|(?<!同)一(?:个)?线程束|每束/.test(t)?'warp':'';
 const scope=segments.reverse().map(identify).find(Boolean)||'grid';
 const negative=paper.negative||/错误的是|不正确|不成立|不属于|不可能|除外|不是下列|以下错误/.test(ask);
 const multiple=/分别|分别求|同时求|依次/.test(ask)&&/和|与|、|及/.test(ask);
 return {paper,phrase,ask,scope,negative,multiple,facts,conflicts,disputed,parts};
}
module.exports={analyze};
