'use strict';
const {num,positive,calc,select,exact,result,scalar}=require('./cn-quantities.cjs');
const {same}=require('./cn-polynomial.cjs');
const Core=require('./calculator.cjs');
const power=(v,d)=>Array(d).fill('('+v+')').join('*');
function symbolic(x,expr,why){
 const hits=x.pairs.filter(([,v])=>same(v.replace(/\s+x\s+/g,'*'),expr));
 if(hits.length===1)return result('符号卷积',hits[0][0],expr,why);
 if(hits.length)return null;
 if(x.pairs.length&&x.pairs.every(([,v])=>same(v,v)))return result('符号卷积','',expr,why+'所列公式均不匹配。');
 return exact(x,'符号卷积',expr,why);
}
function list(s){
 const v=s.trim().split(/[\s,]+/).map(a=>{
   const m=a.match(/^(-?\d+(?:\.\d+)?)(?:\/(\d+))?$/);
   return m?+m[1]/+(m[2]||1):NaN;
 });
 return v.length<=96&&v.every(Number.isFinite)?v:null;
}
function filter(x){
 const {s}=x;
 if(!/居中|中心对齐/.test(s)||!/按给出的顺序|互相关|按原顺序|不翻转/.test(s))return null;
 const mask=s.match(/卷积核(?:[a-z]\s*=\s*)?[[{]([^\]}]+)[\]}]/),m=mask&&list(mask[1]);
 if(!m||m.length%2!==1)return null;
 const a=s.match(/(?:输入|数组)(?:[a-z]\s*=\s*)?[[{]([^\]}]+)[\]}]/),n=a&&list(a[1]);
 const r=(m.length-1)/2;
 if(n&&/输出数组|完整.*输出/.test(s)&&/补零|零填充/.test(s)){
    const y=n.map((_,i)=>m.reduce((z,v,k)=>z+v*(n[i+k-r]??0),0));
    if(!y.every(Number.isFinite))return null;
    const eq=v=>{const b=list(v.replace(/[[\]{}]/g,''));return b&&b.length===y.length&&b.every((n,i)=>Math.abs(n-y[i])<1e-8)};
    const why='对每个中心位置按所给顺序点乘，超出输入的部分取零。';
    return select(x,'逐点卷积',eq,why)||exact(x,'逐点卷积','['+y.join(',')+']',why);
 }
 if(!/作用|功能|效果/.test(s))return null;
 const nz=m.map((v,k)=>[v,k-r]).filter(([v])=>v!==0);
 if(nz.length===1&&nz[0][0]===1){
   const step=nz[0][1];
   const rule=step===0?/原值|恒等|保持不变|不变换/:step>0?/左移|向左平移/:/右移|向右平移/;
   return select(x,'卷积移位',v=>rule.test(v)&&(!/\d/.test(v)||num(v,/(\d+)/)===Math.abs(step)),
     '输出位置 i 直接取输入 i'+(step<0?step:'+'+step)+'，数据移动方向与取样偏移相反。');
 }
 if(nz.length===2&&m.every((v,i)=>v===-m[m.length-1-i]))
   return select(x,'差分核',v=>/求导|差分|一阶导/.test(v),'两个对称位置的权重互为相反数，计算中心差分。');
 if(nz.length>1&&m.every(v=>v>=0)&&Math.abs(m.reduce((a,b)=>a+b,0)-1)<1e-9)
   return select(x,'平滑核',v=>/平均|平滑/.test(v),'非负核系数和为一，计算邻域加权平均。');
 return null;
}
function convolution(x){
 const {s,question:q}=x;
 if(!/卷积|halo|掩码/.test(s)||/非居中|不居中|非中心|空洞|膨胀|多通道|转置卷积|非对称|步(?:幅|长)(?:为|=|是)?(?!1(?!\d))\d/.test(s))return null;
 const d=/三维|3d/.test(s)?3:/二维|2d|方阵/.test(s)?2:/一维|1d/.test(s)?1:0;
 if(!d)return null;
 const known=filter(x);if(known)return known;
 const kernel=num(s,/(?:卷积核|掩码)(?:宽度|宽|尺寸|长度)?(?:为|是)?(?:每边有)?(\d+)/)??num(s,/(?:卷积核|掩码).{0,8}?每边有(\d+)/);
 const out=num(s,/输出分块(?:宽度|宽|边长)?(?:为|是)?(?:每边有)?(\d+)/);
 if(/分块/.test(s)&&positive(kernel)){
    if(kernel>1&&/随着.*宽度|宽度增大/.test(s)&&/平均/.test(q)){
      const limit=kernel**d;
      return select(x,'复用极限',v=>/增加|上升|递增|增大.*增大/.test(v)&&!/减少|降低/.test(v)&&num(v,/(?:极限为|趋于|接近|达到)(\d+)/)===limit,
        '输入边长为 L 时复用率为 ['+kernel+'×(L−'+(kernel-1)+')/L]^'+d+'，单调趋于 '+limit+'。');
    }
    if(positive(out)){
      const width=out+kernel-1,vol=width**d;
      if(/输入分块.*多少.*元素/.test(q))return calc(x,'输入分块',vol,'每维输入宽度 '+out+'+'+(kernel-1)+'='+width+'，共 '+d+' 维。');
      if(/平均.*访问|读取次数减少|分块前.*除以/.test(q))
        return calc(x,'分块复用率',(out*kernel)**d/vol,'总读取量 ('+out+'×'+kernel+')^'+d+' 除以 '+vol+' 个输入元素。','',true);
    }
 }
 if(d>2||!/居中|中心对齐/.test(s)||!/奇数/.test(s)||!/补零|零填充|补.*零/.test(s)||!/m/.test(s)||!/步长(?:为|是|=)?1(?!\d)/.test(s))return null;
 if(!/(?:长度|宽度|大小)(?:为)?m|m\s*x\s*m|奇数m/.test(s))return null;
 if(/平均.*(?:访问|读取)/.test(q)&&/包括填充|含填充/.test(s))return symbolic(x,power('n*m',d)+'/('+power('n+m-1',d)+')','计算所有乘法需要的输入读取，再除以含填充的输入数。');
 if(/乘法/.test(q)){
   if(/不计|不参与|忽略|跳过/.test(q)&&/m\s*<=\s*n|m不超过n/.test(s))
      return symbolic(x,power('n*m-((m-1)/2)*((m+1)/2)',d),'令 r=(m−1)/2，每维从 n×m 扣除左右共 r(r+1) 个填充乘法，再按维度相乘。');
   if(/计入|计及/.test(q)&&!/不计/.test(q))return symbolic(x,power('n*m',d),'每个输出都遍历整个核，乘法总数等于输出数乘核元素数。');
 }
 if(/多少.*halo|halo.*总数/.test(q))return symbolic(x,power('n+m-1',d)+'-'+power('n',d),'每一维两端合计多出 m−1 个位置，用填充后的大小减去原大小。');
 if(/输出|结果数组/.test(q)&&/大小/.test(q))return symbolic(x,power('n',d),'两侧填充刚好补齐卷积核半径，输出尺寸与输入相同。');
 return null;
}
function matrix(x){
 const {s,question:q}=x;
 if(!/矩阵乘|矩阵相乘|矩阵的乘积|矩阵.*相乘/.test(s)||/非方形|转置|混合精度|列主序/.test(s))return null;
 if(/合并访/.test(q)&&/输入矩阵/.test(q)&&/行主序/.test(s)&&/threadidx\.x/.test(s)&&/行固定/.test(s)){
    const op=s.match(/(?:^|[=( ])([a-z]\w*)\s*\*\s*([a-z]\w*)(?=[),\s])/);
    if(!op||!/分块|简单|朴素/.test(s))return null;
    const tile=/分块/.test(s);
    const targets=(tile?[op[1],op[2]]:[op[2]]).sort().join(' ');
    return select(x,'矩阵合并访问',v=>v.split(/\s*(?:,|、|和|与)\s*/).sort().join(' ')===targets,
     tile?'常规协同分块时，两块的加载列下标都随 lane 递增。':'朴素内积中左矩阵的行和内积下标固定，右矩阵按连续的列读取。');
 }
 if(!/分块/.test(s))return null;
 if(/每个输入元素.*(?:加载多少次|请求.*多少次)/.test(q)&&/n\s*x\s*n/.test(s)&&/t\s*x\s*t/.test(s))
   {
     if(/整除|整倍数/.test(s)&&!/不能整除|不整除|不保证整除/.test(s)){
        const h=select(x,'逻辑加载',v=>same(v.replace(/次$/,''),'n/t'),'按另一输出维度的分块数计算，整除时为 N/T。');
        if(h)return h;
     }
     return exact(x,'逻辑加载','ceil(N/T)','每个输入元素沿另一输出维度被不同块各读一次。若整除即 N/T。');
   }
 const d=s.match(/(\d+)\s*x\s*(\d+)(?:的)?分块/)||s.match(/分块(?:大小|尺寸)(?:为|是|=)(\d+)\s*x\s*(\d+)/);
 if(!d||!positive(+d[1],+d[2]))return null;
 const r=+d[1],c=+d[2];
 if(r===c&&/带宽|读取量/.test(q)&&/降至原来|降为原来|原来的多少/.test(q)){
   return calc(x,'矩阵复用',1/c,'完整方块的每个输入复用 '+c+' 次，理想读取量缩小为原来的 1/'+c+'。');
 }
 const bytes=/双精度|fp64/.test(s)?8:/单精度|fp32|float\b/.test(s)?4:undefined;
 const burst=num(s,/突发(?:传输)?大小(?:为|=|是)(\d+)字节/);
 if(bytes&&burst&&/各行.*对齐|每行.*对齐/.test(s)&&!/不对齐|未对齐/.test(s)&&/加载.*一个分块/.test(s)&&/多少次.*突发/.test(s))
    return calc(x,'整块突发',r*Math.ceil(c*bytes/burst),r+' 行，每行向上取整为 ceil('+c+'×'+bytes+'/'+burst+') 次。');
 const matrix=s.match(/(\d+)\s*x\s*(\d+)(?:的)?方阵/);
 if(matrix&&/加载a/.test(s)&&/每个warp覆盖.*一行/.test(s)&&/发散/.test(s)&&/最多/.test(q)&&+matrix[1]===+matrix[2]){
   const n=+matrix[1];
   return calc(x,'尾块发散',n%c?Math.min(r,n):0,'沿内积维有余数时，每个有效行的 warp 都会在最后一轮部分有效，整除时没有混合束。');
 }
 return null;
}
function addresses(x){
 const {s,question:q,pairs}=x;
 if(!/warp/.test(s)||!/连续|合并/.test(q)||/非合并/.test(q)||!/col|输出列/.test(s)||!/固定|行主序/.test(s))return null;
 if(/col[^。?]{0,24}(?:增加|递增|步长为)(?!1(?!\d))\d+/.test(s))return null;
 const refs=pairs.map(([k,v])=>[k,v.match(/^\w+\[([^\]]+)\]$/)?.[1]]);
 if(refs.filter(([,e])=>e).length<2)return null;
 const good=[];
 for(const [key,e] of refs){
   if(!e)continue;
   const a=e,b=e.replace(/\bcol\b/g,'(col+1)');
   if(same('('+b+')-('+a+')','1'))good.push(key);
 }
 if(!good.length||good.length>1&&!x.multi)return null;
 return result('地址步长',good.join(''),'','按题中下标固定行和内积索引，将 col 加一。只有下标恰好加一的访问连续，增量为零是广播。真按列主序改写后须重新判断。');
}
function banking(x){
 const {s,question:q,pairs}=x;
 if(!/bank冲突|存储体冲突|改动的直接作用/.test(q)||!s.includes('__shared__'))return null;
 const lanes=num(s,/每个warp有(\d+)个lane/)??num(s,/warp大小(?:为|是|=)(\d+)/);
 const banks=num(s,/(\d+)个bank/),word=num(s,/每个bank宽(\d+)字节/);
 const bx=num(s,/blockdim\s*=\s*\(\s*(\d+)/)??num(s,/线程块有(\d+)\s*x/);
 if(!positive(lanes,banks,bx)||word!==4||bx%lanes||lanes>1024||banks>2048)return null;
 const decl=/__shared__\s+float\s+(\w+)\s*\[[^\]]+\]\s*\[\s*(\w+)\s*(?:\+\s*(\d+))?\s*\]/g;
 const body=s.replace(decl,''),arrays=new Map();
 for(const [,name,key,extra] of s.matchAll(decl)){
   const base=/^\d+$/.test(key)?+key:num(s,new RegExp('\\b'+key+'\\s*=\\s*(\\d+)\\b'));
   if(!positive(base)||base<lanes)return null;
   const refs=[];
   for(const [,a,b]of body.matchAll(new RegExp('\\b'+name+'\\s*\\[([^\\]]+)\\]\\s*\\[([^\\]]+)\\]','g'))){
     if(![a,b].every(v=>/^(?:threadidx\.[xy]|[ijk]|\d+)$/.test(v.trim())))return null;
     refs.push([a.trim()==='threadidx.x',b.trim()==='threadidx.x']);
   }
   if(!refs.length)return null;
   const degree=pad=>Math.max(...refs.map(([i,j])=>Core.lanes({w:lanes,banks,word,step:(i?base+pad:0)+(j?1:0)})?.degree||0));
   const pad=+(extra||0);
   arrays.set(name,{base,key,degree,pad,now:degree(pad)});
 }
 if(!arrays.size)return null;
 const bad=[...arrays].filter(([,a])=>a.now>1);
 const why=[...arrays].map(([name,a])=>name+' 的行距 '+(a.base+a.pad)+'，最大冲突度 '+a.now).join('。')+'。';
 if(/消除|解决|缓解/.test(q)){
   if(!bad.length)return null;
   return select(x,'填充与冲突',v=>{
     const m=v.match(/^(\w+)\[[^\]]+\]\[\s*(\w+)\s*\+\s*(\d+)\s*\]$/),a=m&&arrays.get(m[1]);
     return a&&a.now>1&&a.key===m[2]&&a.degree(+m[3])===1;
   },why+'按候选行距重新计算各 lane 对应的 bank。');
 }
 if(/直接作用|填充的目的/.test(q)){
   const recovered=[...arrays].filter(([,a])=>a.pad&&a.now===1&&a.degree(0)>1);
   if(!recovered.length)return null;
   return select(x,'填充效果',v=>/避免|消除/.test(v)&&/bank冲突/.test(v)&&recovered.some(([n])=>v.includes(n)),why+'与填充前比较，冲突度降至一，无法据此保证带宽提升。');
 }
 if(!/数组/.test(q)||!bad.every(([n])=>pairs.some(([,v])=>v===n)))return null;
 return select(x,'共享数组地址',v=>arrays.get(v)?.now>1,why);
}
module.exports={solve:x=>convolution(x)||matrix(x)||addresses(x)||banking(x)};
