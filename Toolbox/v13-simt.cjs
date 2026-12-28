'use strict';
// Called only as the final, open-question fallback. Resolve the scope and
// target independently of the options. Never infer hardware parameters
// from the offered choices.
const {split}=require('./paper.cjs');
const {simulate}=require('./simt-stack.cjs');
const {width}=require('./v12-lanes.cjs');
const clean=t=>t.normalize('NFKC').toLowerCase().replace(/[\s\x60]/g,'').replaceAll('−','-')
  .replace(/线程束/g,'warp').replaceAll('、',',').replaceAll('≤','<=').replaceAll('≥','>=');
const requireFact=ok=>{if(!ok)throw new Error('incomplete or ambiguous SIMT problem')};
function unique(s,rx){
  const found=[...s.matchAll(rx)];
  requireFact(found.length<=1);
  return found[0];
}
function select(p,kind,expected,explanation,read){
  const values=p.keys.map(k=>read(clean(p.opts[k]).replace(/[。.]$/,'')));
  if(values.some(v=>v==null)||new Set(values).size!==values.length)return null;
  const at=values.indexOf(expected);
  return at<0?null:{kind,choice:p.keys[at],explanation};
}
const number=t=>/^\d+$/.test(t)?Number(t):null;
const ratio=t=>{
  const m=t.match(/^(\d+(?:\.\d+)?)(?:\/([1-9]\d*)|(%))?$/);
  if(!m)return null;
  const v=+m[1]/(m[3]?100:+(m[2]||1));
  return Number.isFinite(v)?+v.toFixed(12):null;
};
function warpWidth(s){
  const t=s.replace(/simd(?:宽度|宽)|每条指令(?:占用|有)(?=\d+个(?:通道|lane)?槽位)/g,'warp宽度')
    .replace(/(?:一个|完整的?|满的?|单个|每个)(\d+)warp(?!\d)/g,'warp宽度为$1')
    .replace(/每个?warp(?:最多)?(?:容纳|可容纳|能容纳|最多有)(\d+)个?(?:线程|通道|lane)/g,'warp宽度为$1')
    .replace(/warp(?:中|内)(?:共计|共有|共|包含|含有|有|含|由)(?=\d+(?:个?线程|条?lane))/g,'warp含')
    .replace(/warp(?:分成|包含|有|由|含有)?(\d+)(?:个?线程|条?lane)(?=[,。;]|组成)/g,'warp宽度为$1')
    .replace(/warp(?:长度|宽度|大小)(?:是|为)?(\d+)个?线程/g,'warp宽度为$1');
  const w=width(t);
  requireFact(w>=2&&w<=128&&!/warp(?:大小|长度|宽度|size)?(?:为|是|=)?(?:未知|另|[一二三四五六七八九十])/.test(t));
  const bounds=[...s.matchAll(/(?:lane|通道)(?:号|编号)?(?:为|从)?0(?:到|至|~|-)(\d+)/g)];
  requireFact(bounds.every(m=>+m[1]===w-1));
  return w;
}
// Natural-language grouping clauses are declarations, not second predicates.
function groupWidths(s){
  return s.replace(/每(\d+)个(?:按threadidx\.x)?连续(?:编号的?)?线程(?:组成|形成|编成)一?个?warp/g,'warp宽度为$1')
    .replace(/每(\d+)个线程(?:组成|形成|编成)一?个?warp/g,'warp宽度为$1');
}
// Accept either a declared vector or independent x/y[/z] assignments.
// Mixed representations, repeated axes, holes and out-of-range coordinates fail.
function tuple(s,position){
  const name=position?'threadidx':'blockdim';
  const axes=[...s.matchAll(new RegExp(name+'\\.([xyz])(?:=(?!=)|为|是)(\\d+)(?![\\d+*/.\\-])','g'))];
  const patterns=position?[
    /(?:threadidx|线程(?:的)?坐标|块内坐标|线程索引|线程的块内索引)(?:为|=|是|:)?\((\d+,\d+(?:,\d+)?)\)/g
  ]:[
    /(?:blockdim|dim3block|(?:线程块|block)(?:的)?(?:维度|尺寸|形状|大小)?)(?:为|=|是|:)?\((\d+,\d+(?:,\d+)?)\)/g,
    /(?:blockdim|线程块|block)(?:的)?(?:维度|尺寸|形状|大小)?(?:为|=|是|:)?(\d+(?:[x×*]\d+){1,2})(?![\dx×*])/g,
    /(?<![\dx×*])(\d+(?:[x×*]\d+){1,2})的?(?:二维|三维)?(?:线程块|block)/g
  ];
  const forms=patterns.flatMap(rx=>[...s.matchAll(rx)]);
  requireFact(forms.length+(axes.length?1:0)<=1);
  if(forms.length)return forms[0][1].split(/[,x×*]/).map(Number);
  if(!axes.length)return null;
  const values=[];
  for(const [,axis,n] of axes){
    const i='xyz'.indexOf(axis);
    requireFact(values[i]==null);
    values[i]=+n;
  }
  requireFact(axes.length===values.length);
  return values;
}
function dimensions(s){
  const dims=tuple(s,false);
  if(!dims)return null;
  requireFact(dims.every(n=>n>0)&&dims.reduce((a,b)=>a*b,1)<=1024&&(dims[2]||1)<=64);
  return dims;
}
function locate(p,s){
  if(/发散|分歧|mask|掩码|条件|执行|多少个|最后|偏移|线程总|第\d|起始|从非|编号为1起|非零/.test(s))return null;
  if((s.match(/\(\d+,\d+(?:,\d+)?\)/g)||[]).length>2||/\)[,与和及]\(\d+,/.test(s))return null;
  const dims=dimensions(s),coords=tuple(s,true);
  if(/x(?:方向|维|轴)?(?:变化)?最慢/.test(s)||dims?.length===3&&/y(?:方向|维|轴)?(?:变化)?最慢/.test(s))return null;
  const supplied=unique(s,/(?:线性(?:线程)?(?:下标|索引|编号|id)|扁平化编号)(?:为|=|是)(\d+)(?![+\-*/\d])/g);
  let tid,detail;
  if(supplied){
    if(coords||!/块内|block内|线程块中/.test(s))return null;
    tid=+supplied[1];
    if(tid>=(dims?dims.reduce((a,b)=>a*b):1024))return null;
    detail='该线程在块内的线性编号为 '+tid+'。';
  }else{
    if(!dims||!coords||coords.length!==dims.length||coords.some((n,i)=>n>=dims[i]))return null;
    const [dx,dy=1]=dims,[x,y=0,z=0]=coords;
    tid=x+dx*(y+dy*z);
    detail='按 x 最快的顺序，块内编号为 '+x+' + '+dx+'×('+y+' + '+dy+'×'+z+') = '+tid+'。';
  }
  // A width declaration and a thread coordinate are inputs, not requested IDs.
  const target=s.replace(supplied?.[0]||'','').replace(/warp(?:大小|宽度|长度|宽|size)(?:为|是|=)?\d+/g,'')
    .replace(/(?:顺序|方式|次序|进行)线性编号/g,'')
    .replace(/(?:warp内|束内)(?:的)?(?:通道|lane)(?=号|编号|id|序号)/g,'lane')
    .replace(/通道(?=号|编号|id|序号)/g,'lane');
  const linear=/线性(?:线程)?(?:下标|索引|编号|id)|扁平化编号/.test(target);
  const labels=[...target.matchAll(/(warp|lane)(?:的)?(?:号|编号|id|索引|序号)|(?:哪个|哪一个|哪条)(warp|lane)/g)].map(m=>m[1]||m[2]);
  if(linear&&!labels.length)return select(p,'linear-index',tid,detail,number);
  if(linear||!labels.length||labels.length>2||new Set(labels).size!==labels.length)return null;
  const w=warpWidth(s),ids={warp:Math.floor(tid/w),lane:tid%w};
  const why=detail+'除以 '+w+'，商为 warp 编号 '+ids.warp+'，余数为 lane 编号 '+ids.lane+'。';
  if(labels.length===1){
    const id=labels[0];
    return select(p,'thread-'+id,ids[id],why,t=>number(t.replace(new RegExp('^'+id+'(?:id|编号|号)?[=:]?'),'')));
  }
  const rx=new RegExp('^'+labels[0]+'(?:id|编号|号)?[=:]?(\\d+),'+labels[1]+'(?:id|编号|号)?[=:]?(\\d+)$');
  return select(p,'thread-pair',labels.map(id=>ids[id]).join(','),why,t=>{
    const pair=t.replaceAll('通道','lane').match(rx)||t.match(/^\((\d+),(\d+)\)$/)||t.match(/^(\d+),(\d+)$/);
    return pair?pair.slice(1).map(Number).join(','):null;
  });
}
// Extract the whole predicate from a clause. Unsupported suffixes are
// rejected so a second conjunct cannot disappear during tokenization.
function predicate(s){
  const matches=[...s.matchAll(/if\(([^,;。?{}]{1,96}?)\)(?=[时后则,;。?{}]|$)|(?:判断条件|分支条件|条件|谓词)(?:为|:|是)([^,;。?]{1,96})(?=[,;。?]|$)|(?:若|当|以|对于)([^,;。?]{1,96}?)(?=则|时|为条件|成立)/g)];
  if(matches.length!==1)return null;
  const m=matches[0];
  const rest=s.replace(m[0],'').replace(/且(?:所有|全部)线程(?:都|均)?(?:到达|执行)/g,'');
  if(/threadidx\.|blockidx|&&|\|\||且|if\(|否则若|嵌套|并且|或者|另有|再执行|取反|跳过|提前|break|continue|return/.test(rest))return null;
  const pred=m[1]||m[2]||m[3];
  if(!/^(?:threadidx\.[xyz]|lane|0x[a-f0-9]+|[0-9()&|!=<>%+*^/\-])+$/.test(pred)||
    !/lane|threadidx\./.test(pred)||/--|\+\+|(?<!\w)0\d|(?<![<>=!])=(?!=)/.test(pred))return null;
  return pred;
}
function evaluate(expr,lanes,offset=0){
  return simulate('if('+expr+'){op;}',lanes,{},offset).events[0];
}
const ids=n=>Array.from({length:n},(_,i)=>i);
function divergent(p,s){
  if(/相同(?:的)?代码|半个warp|尾部忽略|只读|不同意/.test(s))return null;
  s=s.replace(/不同的?代码/g,'独立代码');
  if(/没|不|无|未|仅|只|部分|偶数线程|奇数线程|谓词化|活跃|屏蔽|掩码|不满|作用域|多少个线程|多少线程|有几个线程|占比|百分比|比例|除外|全块外|退出/.test(s))return null;
  if(!/(?:多少|几)个?warp[^,。?]{0,12}(?:发散|分歧)|(?:发散|分歧)(?:的)?warp(?:有|共有|数量|数目|总数|数|个数|为|是){0,3}(?:几|多少|\?)/.test(s))return null;
  const pred=predicate(s);
  if(!pred)return null;
  const w=warpWidth(s),dims=dimensions(s);
  const total=unique(s,/(?:线程块|block|每块)(?:中|内)?(?:含有?|包含|有|共有|共|启动|为|大小为)?(\d+)个?线程|(\d+)个?线程的?(?:一维)?(?:线程块|block)/g);
  if(total&&dims)return null;
  if(!dims&&(!total||!/一维|1维/.test(s)))return null;
  const n=dims?dims.reduce((a,b)=>a*b):Number(total[1]||total[2]);
  if(!(n>0&&n<=1024))return null;
  const [dx,dy=1]=dims||[n];
  if(!dims&&/threadidx\.[yz]/.test(pred))return null;
  const expr=pred.replaceAll('threadidx.x','(tid%'+dx+')').replaceAll('threadidx.y','(tid/'+dx+'%'+dy+')').replaceAll('threadidx.z','(tid/'+(dx*dy)+')');
  const mixed=[];
  for(let offset=0;offset<n;offset+=w){
    const {yes,no}=evaluate(expr,ids(Math.min(w,n-offset)),offset);
    if(yes.length&&no.length)mixed.push(offset/w);
  }
  const why='每块 '+n+' 个线程，按 '+w+' 个一组，在每组内计算 '+pred+'。同时存在真、假线程的有 '+mixed.length+' 组'+
    (mixed.length&&mixed.length<=12?'，从 0 起编号为 '+mixed.join('、'):'')+'。';
  return select(p,'divergent-count',mixed.length,why,t=>number(t.replace(/个?(?:warp|束)$/,'')));
}
function filtered(p,s){
  if(/threadidx|退出|屏蔽|跳过|嵌套|跨|之前|进入前|反转|翻转|汇合|合流|取逆|之外|除外|非活跃|不活跃|未活跃|未进入|不会|没有|而非|不走|没有参加/.test(s))return null;
  const w=warpWidth(s),pred=predicate(s);
  if(!pred||w>32)return null;
  const yes=/真(?:分支|路径)|then(?:分支|路径)/.test(s);
  const no=/假(?:分支|路径)|else(?:分支|路径)/.test(s);
  if(yes===no)return null;
  const askCount=/(?:几|多少)个?(?:活跃|活动)?(?:lane|线程)|(?:活跃|活动)(?:lane|线程)数(?:为|是|有)?(?:几|多少)/.test(s);
  const prior=unique(s,/(?:当前|初始|原有|输入|父)(?:活跃|活动|执行)?(?:掩码|mask)(?:为|是|:|=)?(0x[0-9a-f]+|(?:0b)?[01]+)(?!\w)/g);
  const full=/(?:全部|全体|所有)(?:lane|线程)?(?:都|均|全部)?活跃|(?:lane|线程)(?:全部|全都|都|均)活跃/.test(s);
  if(full===!!prior)return null;
  const ordered=/lane0(?:对应|是|为|位于|在)(?:最低位|最右(?:侧|端)?|bit0)|(?:最低位|最右位|bit0)(?:对应|表示|为)lane0/.test(s);
  if((!askCount||prior)&&(!ordered||/最高位|最左|位序反/.test(s)))return null;
  if(prior&&!prior[1].startsWith('0x')&&prior[1].replace(/^0b/,'').length!==w)return null;
  const mask=prior?(prior[1].startsWith('0x')?Number(prior[1]):parseInt(prior[1].replace(/^0b/,''),2)):2**w-1;
  if(!mask||mask>=2**w)return null;
  const group=ids(w).filter(i=>mask>>>i&1);
  const result=evaluate(pred,group);
  const chosen=yes?result.yes:result.no;
  const why='在 '+group.length+' 个初始活跃 lane 中检查 '+pred+'，'+(yes?'真':'假')+'分支保留 '+chosen.length+' 个 lane。';
  if(askCount)return select(p,'filtered-count',chosen.length,why,t=>number(t.replace(/个?(?:线程|lane)$/,'')));
  if(!/(?:分支|路径)[^。?]{0,10}(?:掩码|mask)/.test(s))return null;
  const bits=chosen.reduce((v,i)=>v+2**i,0);
  return select(p,'filtered-mask',bits,why+'lane 0 对应最低位，结果为 0b'+bits.toString(2).padStart(w,'0')+'。',t=>{
    if(/^0x[\da-f]+$/.test(t)&&+t<2**w)return +t;
    return /^(?:0b)?[01]+$/.test(t)&&t.replace(/^0b/,'').length===w?parseInt(t.replace(/^0b/,''),2):null;
  });
}
function utilization(p,s){
  if(!/活跃|活动|槽|simd|lane/.test(s)||/峰值|最少|最多|开销计入|计入分支|循环|加权|重复|并行|加速比|相同权重|流水|重叠|乘法|访存|带宽|字节|内存|仅有|退出|不含公共|屏蔽|无效|空闲|损失|空置|浪费|理论占用|闲置|总周期|其他|额外|动态/.test(s))return null;
  const w=warpWidth(s);
  const mean=/平均[^,。?]{0,12}(?:活跃|活动)(?:lane|线程)(?:(?:数|数量)?(?:为|是|有)?(?:多少|几个)|[?])/.test(s);
  const ratioAsked=/(?:利用率|simd效率|lane效率|槽位效率|有效比例)/.test(s);
  if(mean===ratioAsked)return null;
  const series=unique(s,/(?:活跃|活动)(?:线程|lane|通道)(?:数|数量)(?:分别|依次)?(?:为|是|:|=)(\d+(?:[,和与]\d+)+)(?=[,。;?]|$)/g);
  let count,slots,detail;
  if(series){
    const active=series[1].split(/[,和与]/).map(Number);
    const announced=unique(s,/(\d+)条(?:已发射的?)?指令/g);
    if(!announced||+announced[1]!==active.length||active.length>40||active.some(n=>n>w)||
       /分支|路径|公共|其他|另|\d+(?:倍|轮|次)/.test(s))return null;
    count=active.length;
    slots=active.reduce((x,y)=>x+y);
    detail='将每条指令的活跃数相加，'+active.join(' + ')+' = '+slots+'。';
  }else{
    if(!/(?:串行|顺序|依次)(?:执行|发射)/.test(s)||!/忽略(?:控制|分支|汇合)|只计算(?:各|两条)路径|不计(?:入)?(?:分支|控制)/.test(s)||
       /共同|共享|其余指令|另需|同时|除此|只考虑其中|不统计|不计入其中|只有一条分支/.test(s))return null;
    const shared=[...s.matchAll(/(?:汇合后|分支前|分叉前|重汇合后)(?:全束|所有线程|全部线程|整个warp|全体线程)(?:再|先|还)?执行(\d+)条(?:公共)?指令/g)];
    if(shared.length>2||shared.length&&/仅统计分支|只计算|只计分支/.test(s))return null;
    const uniform=shared.reduce((v,m)=>v+Number(m[1]),0);
    const branches=[...s.matchAll(/(\d+)个?(?:线程|lane)(?:只|仅)?(?:执行|走|进入)(?:[a-z](?:分支|路径)?|(?:真|假)?(?:分支|路径)[a-z]?)?(?:,|的)?(?:含有?|包含|共|有|长|各|各执行)?(\d+)条指令/g)];
    if(branches.length<2||branches.length>8||branches.length+shared.length!==s.match(/\d+条/g)?.length||
       branches.some(m=>+m[1]===0||!Number.isSafeInteger(+m[2])||!+m[2])||
       branches.reduce((v,m)=>v+Number(m[1]),0)!==w)return null;
    count=branches.reduce((v,m)=>v+Number(m[2]),uniform);
    slots=branches.reduce((v,m)=>v+m[1]*m[2],uniform*w);
    const terms=branches.map(m=>m[1]+'×'+m[2]);
    if(uniform)terms.push(w+'×'+uniform);
    detail='各段按活跃线程数乘指令数，'+terms.join(' + ')+' = '+slots+'。';
  }
  const divisor=count*(ratioAsked?w:1);
  if(!Number.isSafeInteger(divisor)||!divisor||!Number.isSafeInteger(slots))return null;
  if(ratioAsked)return select(p,'issued-efficiency',+(slots/divisor).toFixed(12),detail+'可用槽有 '+count+'×'+w+' = '+divisor+'，利用率为 '+slots+'/'+divisor+'。',ratio);
  return select(p,'mean-active',+(slots/count).toFixed(12),detail+'平均活跃数为 '+slots+'/'+count+'。',t=>/%/.test(t)?null:ratio(t.replace(/个?(?:线程|lane)$/,'')));
}
// A warp never crosses block boundaries. Rows are numbered by the slow
// coordinate y. The final warp may cover fewer than w real threads.
function rowsOfWarp(p,s){
  if(!/行/.test(s)||!/线程(?:数|数量|个数)|多少个?线程/.test(s)||!/编号从0|从0(?:开始)?编号/.test(s)||
    /列主序|第几列|仅|去除|跳过|补齐|写回|有效|无效|越界|活跃|条件分支|奇数|偶数|偏移/.test(s))return null;
  const index=unique(s,/(?:第(\d+)号warp|warp(?:编号|号|id)(?:为|=|是)?(\d+)|warp(\d+)(?!\d))/g);
  const order=unique(s,/(?:threadidx\.y|行号|行编号)(?:的)?(从小到大|从大到小|递增|递减|升序|降序)/g);
  const dims=dimensions(s);
  if(!index||!order||!dims||dims.length!==2)return null;
  const [x,y]=dims,w=warpWidth(s),warp=Number(index[1]??index[2]??index[3]);
  // An explicitly specified linearization must agree with CUDA.
  if(/threadidx\.[xy][*+]|线性编号(?:为|等于|=)/.test(s)){
    const expr=unique(s,/(?:线性(?:线程)?编号|tid)(?:为|等于|=)([^,。;?]+)/g);
    if(!expr||![x+'*threadidx.y+threadidx.x','threadidx.y*'+x+'+threadidx.x',
      'threadidx.x+'+x+'*threadidx.y','threadidx.x+threadidx.y*'+x].includes(expr[1]))return null;
  }
  const start=w*warp,end=Math.min(start+w,x*y);
  if(start>=end)return null;
  const rows=new Map();
  for(let t=start;t<end;t++){
    const row=Math.floor(t/x);
    rows.set(row,(rows.get(row)||0)+1);
  }
  const counts=[...rows.values()];
  if(/从大到小|递减|降序/.test(order[1]))counts.reverse();
  return select(p,'warp-rows',counts.join(','),'该束覆盖块内编号 '+start+' 到 '+(end-1)+'，逐个以 '+x+' 整除得到行号，按题设顺序各行计数为 '+counts.join('、')+'。',t=>{
    const v=t.replace(/^\((.*)\)$/,'$1');
    return /^\d+(?:,\d+)*$/.test(v)?v.split(',').map(Number).join(','):null;
  });
}
function gridWarps(p,s){
  if(!/网格(?:中|内|的)?(?:一共|共|总计|总共)?(?:包含|有)?(?:(?:多少|几)个?(?:逻辑)?warp|(?:逻辑)?warp(?:总数|总量|数量))/.test(s)||
    /不(?:算|计|含|包含|包括)|忽略|去掉|完整(?:的)?warp|仅计算|只统计|有效|每个sm|同时|发散|退出|屏蔽|分支|线程总数|驻留|活跃|补充|合并/.test(s))return null;
  const blocks=unique(s,/(\d+)个(?:一维|二维|三维)?(?:线程块|block)/g);
  const size=unique(s,/每个?(?:线程)?块(?:含有?|有|包含|共)?(\d+)个?线程/g);
  const dims=dimensions(s.replace(/每(?:个)?块(?=的?(?:维度|尺寸|大小))/g,'线程块'));
  if(!blocks||!!dims===!!size||!+blocks[1])return null;
  const n=size?+size[1]:dims.reduce((a,b)=>a*b),w=warpWidth(s);
  const per=Math.ceil(n/w),total=per*blocks[1];
  if(n<1||n>1024||!Number.isSafeInteger(total))return null;
  return select(p,'grid-logical-warps',total,'每块 '+n+' 个线程，按 '+w+' 个线程一束在块内向上取整为 '+per+' 束。块间不拼接，共 '+blocks[1]+'×'+per+' = '+total+' 束。',t=>number(t.replace(/个?(?:warp|束)$/,'')));
}
function fullWarp(s){
  if(!/(?:完整|满的?|全体|所有线程|全部线程|初始全活跃|所有lane)/.test(s)||
    /非完整|不完整|未满|不满|半束|部分线程|缺少线程|并非|未参与|跳过|缺席/.test(s))return 0;
  return warpWidth(s);
}
function laneExpr(raw){
  const expr=raw.replaceAll('或者','||').replaceAll('或','||').replaceAll('并且','&&').replaceAll('且','&&');
  requireFact(expr.length<=100&&/lane/.test(expr)&&/^(?:lane|0x[a-f0-9]+|[0-9()&|!=<>%+*^/\-])+$/.test(expr)
    &&!/--|\+\+|(?<!\w)0\d|(?<![<>=!])=(?!=)/.test(expr));
  return expr;
}
function maskOf(active){return active.reduce((n,lane)=>n+2**lane,0)}
const hex=n=>'0x'+n.toString(16).toUpperCase();
function asMask(t,w){
  if(/^0x[\da-f]+$/.test(t)&&+t<2**w)return +t;
  if(/^(?:0b)?[01]+$/.test(t)&&t.replace(/^0b/,'').length===w)return parseInt(t.replace(/^0b/,''),2);
  return null;
}
function bitOrder(s){
  return /最低位(?:为|是|对应|表示)(?:第?0位|通道0|lane0)|(?:通道0|lane0)对应最低位|位k对应通道k|bit0对应lane0/.test(s)&&
    !/最左|最高位(?:为|是|对应|表示)(?:第?0位|通道0|lane0)|反转|逆序|位序相反/.test(s);
}
function survivors(p,s){
  const w=fullWarp(s);
  if(!w||w>32||!/(?:汇合|汇聚|合流)后[^。?]{0,18}(?:活跃|活动)(?:掩码|mask)/.test(s)||
    !bitOrder(s)||/退出循环|跳出|初始掩码|仅部分|以下哪项|之前|取反|失活|(?:真|假)分支的掩码/.test(s))return null;
  const text=s.replace(/(?:没有|无|未有)(?:其他|其它)?线程再?(?:提前)?退出/g,'');
  const cond=unique(text,/(?:使|让|满足|令)([^,。;?]{1,96}?)的线程(?:直接|立即|提前)?退出(?:核函数|kernel)|if\(([^,。;?{}]+)\)\{?return;?\}?/g);
  if(!cond||/退出|return|if\(|lane(?:%|<|>|==|!=|&)/.test(text.replace(cond[0],'')))return null;
  const pred=laneExpr(cond[1]||cond[2]);
  const execution=simulate('if('+pred+'){return;}op;',ids(w));
  const active=execution.events.find(e=>e.op==='op')?.active??[];
  if(!active.length)return null; // No common instruction issued after all threads return.
  const m=maskOf(active);
  return select(p,'join-survivors',m,'先删去满足 '+pred+' 的 '+(w-active.length)+' 个已退出线程。其余路径重汇合，恢复 '+active.length+' 个线程，活跃掩码为 '+hex(m)+'。',t=>asMask(t,w));
}
function compactIndex(p,s){
  const w=fullWarp(s);
  if(/[+\-*/%&|^]__popc|最高位对应|最低位对应(?:通道|lane)[1-9]|最左|取反/.test(s))return null;
  if(!w||w>32||!/起始下标(?:为|是|=)0|从0开始写入/.test(s)||!/递增|从小到大|升序/.test(s)||
    /递减|从大到小|倒序|未保留|其他线程|额外|偏移|退出|不满足|跳过|多轮/.test(s))return null;
  const kept=unique(s,/(?:保留|选择)(?:所有)?满足([^,。;?]+)的线程/g);
  const target=unique(s,/(?:通道|lane)(\d+)(?:写入|输出|对应)(?:的)?(?:数组)?(?:下标|位置|索引)/g);
  const mask=unique(s,/(?:掩码|mask)(?:为|记为)?([a-z]\w{0,12})/g);
  const pop=unique(s,/__popc\(([a-z]\w{0,12})&\(\(1u?<<lane\)-1u?\)\)(?!\s*[+\-*/%])/g);
  if(!kept||!target||!mask||!pop||mask[1]!==pop[1]||+target[1]>=w)return null;
  const lane=+target[1],retained=evaluate(laneExpr(kept[1]),ids(w)).yes;
  if(!retained.includes(lane))return null;
  const earlier=retained.filter(i=>i<lane);
  return select(p,'warp-prefix-rank',earlier.length,'掩码 '+hex(maskOf(retained))+' 中只数低于通道 '+lane+' 的置位。'+
    (earlier.length?'对应通道 '+earlier.join('、')+'。':'没有更小的保留通道。')+'零基写入下标为 '+earlier.length+'。',number);
}
// Each CUDA collective below accepts only a single, full-width participating
// mask. Calling a shuffle with a missing source lane is not well-defined.
function ballot(p,s){
  const w=fullWarp(s);
  if(w!==32||/退出|提前|部分|if\(|混合|未执行|不参与|最左|最高位(?:为|是|对应|表示)(?:第?0位|通道0|lane0)|最低位(?:为|是|对应|表示)(?:第?31位|通道31|lane31)|__ffs[^。;,]{0,16}(?:从0|按0|最高位)|(?:通道|lane)(?:号)?(?:从|起始为)1/.test(s))return null;
  const call=unique(s,/(?:unsigned(?:int)?|int|uint32_t|auto)([a-z]\w{0,15})=__ballot_sync\((0x[\da-f]+|\d+)u?,([^,;]{1,96})\);/g);
  if(!call||+call[2]!==2**w-1||/=[^=]|__ballot_sync\(/.test(s.replace(call[0],'')))return null;
  const voters=evaluate(laneExpr(call[3]),ids(w)).yes;
  const bits=maskOf(voters),count=voters.length,first=count?voters[0]+1:0;
  const why='谓词为真的 lane 形成 '+hex(bits)+'，共有 '+count+' 位置位，__ffs 从 1 开始计数，返回 '+first+'。';
  const n=call[1];
  const asked=unique(s.replace(call[0],''),/(?:请问|求|[。;,?】])(?:([a-z]\w{0,15})|__(ffs|popc)\(([a-z]\w{0,15})\))(?:的)?(?:值|结果)?(?:为|是|等于)?(?:多少|几)?\?$/g);
  if(asked){
    if(p.mode==='multi'||(asked[1]||asked[3])!==n)return null;
    const value=asked[2]==='popc'?count:asked[2]==='ffs'?first:bits;
    return select(p,'ballot-value',value,why,t=>/^(?:0x[\da-f]+|0b[01]+|\d+)u?$/.test(t)?Number(t.replace(/u$/,'')):null);
  }
  const expression=new RegExp('^(?:'+n+'|__(popc|ffs)\\('+n+'\\))(?:的)?(?:值|结果)?(?:为|是|等于|==|=)(0x[0-9a-f]+|0b[01]+|\\d+)u?$');
  const bitTest=new RegExp('^'+n+'(?:的)?(?:第(\\d+)位|(最[高低])位)(?:为|是|等于|==|=)([01])$');
  // Multi-select is safe here only when every option is a verifiable assertion.
  const correct=[],seen=new Set();
  for(const key of p.keys){
    const opt=clean(p.opts[key]).replace(/[。.]$/,'');
    if(seen.has(opt))return null;
    seen.add(opt);
    const attr=opt.match(expression),bit=opt.match(bitTest);
    let actual,proposed;
    if(attr){
      actual=attr[1]==='popc'?count:attr[1]==='ffs'?first:bits;
      proposed=+attr[2];
    }else if(bit){
      const index=bit[2]?(bit[2]==='最高'?w-1:0):+bit[1];
      if(index>=w)return null;
      actual=(bits>>>index)&1;
      proposed=+bit[3];
    }else return null;
    if(actual===proposed)correct.push(key);
  }
  if(!correct.length||correct.length>1&&p.mode!=='multi')return null;
  return {kind:'ballot-facts',choice:correct.join(''),explanation:why};
}
function shuffle(p,s){
  const w=fullWarp(s);
  if(w!==32||/退出|提前|部分|if\(|奇数|偶数|未执行|无效|逆序|全局|跨组/.test(s))return null;
  const call=unique(s,/(?:int|unsigned|auto)([a-z]\w{0,15})=__shfl_sync\((0x[\da-f]+|\d+)u?,([a-z]\w{0,15}),(\d+)(?:,(\d+))?\);/g);
  const dest=unique(s,/(?:lane|通道)(\d+)(?:上|中|的线程)?(?:读到|得到|获得|接收)?的?([a-z]\w{0,15})(?:的值|值)?(?:是|为|等于|=)?(?:几|多少|\?)/g);
  if(!dest||!call||call[1]!==dest[2]||call[1]===call[3]||+call[2]!==2**w-1)return null;
  const lane=+dest[1],source=+call[4],size=+(call[5]||w);
  if(!size||(size&(size-1))||size>w||lane>=w||source>=size)return null;
  const init=unique(s,/(?:int|unsigned|auto)([a-z]\w{0,15})=((?:\d+\*)?lane(?:\*\d+)?(?:[+\-]\d+)?);/g);
  if(!init||init[1]!==call[3]||init.index>=call.index||/=|\+\+|--|__shfl_sync\(/.test(s.replace(call[0],'').replace(init[0],'')))return null;
  const m=init[2].match(/^(?:(\d+)\*)?lane(?:\*(\d+))?([+\-]\d+)?$/);
  if(!m||m[1]&&m[2])return null;
  const base=Math.floor(lane/size)*size,src=base+source;
  const scale=Number(m[1]??m[2]??1),offset=Number(m[3]??0);
  if(scale*(w-1)+Math.abs(offset)>2147483647||offset<0&&/unsigned/.test(init[0]))return null;
  const result=scale*src+offset;
  return select(p,'shuffle-source',result,'每组 '+size+' 条 lane。通道 '+lane+' 的子组从 '+base+' 开始，源为 '+base+' + '+source+
    ' = '+src+'。把源编号代入 '+init[2]+' 得 '+result+'。',t=>/^-?\d+$/.test(t)?Number(t):null);
}
function loopOccupancy(p,s){
  const w=fullWarp(s);
  if(/(?:前|后|第|最后)[一二两三四五六七八九十\d]+(?:个)?(?:循环|轮|次)|分批|跳过|非统一|不统一|排除|去掉|仅统计/.test(s))return null;
  if(!w||!/每(?:次|轮)(?:循环体)?(?:只|仅)?(?:发射|执行|含有?|包含)(?:1|一)条(?:计算|算术)?指令/.test(s)||
    !/忽略(?:循环)?控制|不计(?:循环)?控制|只计(?:算|入)?循环体/.test(s)||
    /提前|break|continue|return|if\(|展开|嵌套|额外|并行发射|分组执行|反转|不同循环体/.test(s))return null;
  const mean=/平均[^。?]{0,12}(?:活跃|活动)(?:lane|线程|通道)/.test(s);
  const efficiency=/利用率|simd效率/.test(s);
  if(mean===efficiency)return null;
  const loop=unique(s,/for\((?:int)?([a-z])=(\d+);\1(<|<=)([^;]{1,96});(?:\+\+\1|\1\+\+)\)(?:\{([^{}]{1,48})\}|(op\(\);|work\(\);|计算操作;))/g);
  if(!loop||/for\(|lane(?:%|==|&|[+\-*])/i.test(s.replace(loop[0],''))||!/^(?:op|work|计算操作|计算|计算指令|执行计算|算术操作)(?:\(\))?;?$/.test(loop[5]||loop[6]))return null;
  const upper=laneExpr(loop[4]);
  const code='for('+loop[1]+'='+loop[2]+';'+loop[1]+loop[3]+upper+';++'+loop[1]+'){op;}';
  const events=simulate(code,ids(w)).events;
  const active=events.filter(e=>e.op==='op').map(e=>e.active.length);
  const count=active.length;
  if(!count)return null;
  const work=active.reduce((a,b)=>a+b),den=count*(efficiency?w:1);
  const detail=count<=20?'各轮活跃数为 '+active.join('、')+'。':'';
  const n=+(work/den).toFixed(12);
  return select(p,'loop-lanes',n,detail+'共发射 '+count+' 轮，有效线程指令数 '+work+'。'+
    (efficiency?'利用率':'每轮平均活跃数')+'为 '+work+'/'+den+'。',t=>!efficiency&&/%/.test(t)?null:ratio(t.replace(/个?(?:通道|lane|线程)$/,'')));
}
function integerLabel(t){
  if(t==='两')return 2;
  if(/^\d+$/.test(t))return +t;
  return '零一二三四五六七八九十'.indexOf(t);
}
function stackDepth(p,s){
  if(!/simt栈/.test(s)||!/弹出当前(?:执行)?项/.test(s)||/不弹|未弹|不压|最大|最多|峰值|溢出|退栈|共享汇合点|相同汇合点|同一汇合点|不占栈/.test(s))return null;
  const init=unique(s,/初始(?:栈内|栈中)?(?:只有|有|为|包含)([一二三四五六七八九十两]|\d+)个?(?:执行|活动|路径)?项/g);
  const rule=unique(s,/压入([^。;]{1,48})(?=[。;])/g);
  const target=unique(s,/第([一二三四五六七八九十两]|\d+)次(?:发散|分支|发散分支)?(?:完成|刚完成)?(?:压栈|入栈)(?:后|的瞬间|时)/g);
  if(!init||!rule||!target||!/(?:栈内|栈中|栈上|栈深)(?:总|共|一共|总共)?(?:有|为|是)?(?:几|多少)个?(?:栈?项|条目)?[。?]?$/.test(s))return null;
  const parts=rule[1].split(/[,和与及]/);
  if(parts.length!==3||!/^(?:重)?汇合项$/.test(parts[0])||!/^(?:待执行|暂缓|后执行)(?:路径)?项$/.test(parts[1])||
    !/^(?:先执行|当前|正在执行)(?:路径)?项$/.test(parts[2]))return null;
  const initial=integerLabel(init[1]),depth=integerLabel(target[1]);
  if(!(initial>=1&&depth>=1&&depth<1024&&Number.isSafeInteger(initial+2*depth)))return null;
  const count=unique(s,/(?:连续(?:发生|遇到)?|嵌套(?:发生)?)([一二三四五六七八九十两]|\d+)次(?:分支)?发散/g);
  if(count){
    if(integerLabel(count[1])!==depth||!/汇合(?:点)?(?:之)?前|嵌套|未(?:发生|出现)汇合/.test(s))return null;
  }else if(depth!==2||!/外层分支[^。;]{0,8}发散/.test(s)||!/先执行[^。;]{0,20}外层汇合(?:点)?前又(?:发生|出现)(?:一|1)次发散/.test(s))return null;
  if(!/未发生其他入栈或出栈|没有其他(?:栈操作|出入栈)|无其他栈操作/.test(s))return null;
  const total=initial+depth*(parts.length-1);
  return select(p,'simt-stack-entries',total,'每次发散弹出当前项，再压入 '+parts.length+' 项，栈深净增 '+(parts.length-1)+'。从 '+initial+' 项开始，'+depth+' 次后为 '+total+' 项。',t=>number(t.replace(/项$/,'')));
}
function scheduler(p,s){
  if(!/调度器/.test(s)||!/发射/.test(s)||/分支预测|乱序|同时发射|并发发射|(?<!最)多发射|优先级|抢占|无关指令/.test(s))return null;
  const delay=unique(s,/周期([a-z])\+(\d+)(?:才|即可|可|时)/g);
  if(delay&&(!/稳态[^。;]{0,20}每个?周期(?:都)?(?:能|可)?发射(?:一|1)条(?:warp)?指令/.test(s)||
    /[二两三四五六七八九十\d多]条[^,。;]{0,6}依赖链|独立的?依赖链|多条链/.test(s)))return null;
  if(delay&&/依赖链/.test(s)&&/每(?:个)?周期最多(?:能)?发射(?:一|1)条(?:warp)?指令/.test(s)&&/最早/.test(s)&&
     /(?:各|不同)(?:warp|束)(?:之间)?(?:互不依赖|相互独立|彼此独立)/.test(s)&&/切换(?:不耗时|无开销|零开销)/.test(s)&&
     /没有其他停顿|无其他停顿/.test(s)&&/稳态/.test(s)&&/最少|至少/.test(s)&&/多少个?[^,。?]{0,6}warp/.test(s)){
    const latency=+delay[2];
    if(!Number.isSafeInteger(latency)||latency<1||!s.includes('周期'+delay[1]+'发射'))return null;
    return select(p,'latency-cover',latency,'同一束连续两次发射至少相隔 '+latency+' 个周期。每周期轮换发射一束，至少 '+latency+' 个独立束才可填满这个间隔。',t=>number(t.replace(/个?warp$/,'')));
  }
  if(!/束内顺序发射|warp内顺序发射/.test(s)||!/哪个warp发射/.test(s)||!/(?:当前|本|这一)周期/.test(s))return null;
  const n=unique(s,/(\d+)个(?:驻留)?warp/g);
  if(!n||+n[1]!==p.keys.length)return null;
  const statements=s.split(/[,。;?]/).filter(t=>/^w\d+(?!至|到|~|-)/.test(t));
  const labels=p.keys.map(k=>clean(p.opts[k]).replace(/[。.]$/,''));
  if(new Set(labels).size!==labels.length||statements.length!==labels.length||labels.some(x=>!/^w\d+$/.test(x)))return null;
  const ready=[];
  for(const k of labels){
    const candidate=statements.filter(r=>r.match(/^w\d+/)?.[0]===k);
    if(candidate.length!==1)return null;
    const status=candidate[0];
    const waiting=/尚未返回的加载|未满足(?:条件)?的?块级屏障|执行单元(?:正忙|忙碌|不可用)/.test(status);
    const available=/操作数(?:已|均已|都已)?就绪且(?:所需)?执行单元(?:已)?可用/.test(status);
    if(waiting===available||/但|除非|并非|不是|不依赖|已解除/.test(status))return null;
    if(available)ready.push(k);
  }
  return ready.length===1?select(p,'scheduler-ready',ready[0],'逐束排除未返回的依赖、尚未满足的屏障和忙碌单元。只有 '+ready[0].toUpperCase()+' 的操作数就绪且执行单元可用。',t=>t):null;
}
function solve(question){
  if(typeof question!=='string'||question.length>2400)return null;
  const p=split(question);
  if(p.broken||p.negative||p.keys.length<2||p.stem!==p.prompt&&p.stem!=='【本题】'+p.prompt)return null;
  let s=groupWidths(clean(p.prompt));
  if(/(?:仅|只)(?:有|让|考虑)?(?:奇数|偶数|部分)(?:号)?(?:线程|通道|lane)|从最高位(?:开始|起)|(?:编号|下标)(?:均|都)?从(?:1|一)(?:开始|起)/.test(s))return null;
  if(/材料|图中|见图|下图|如图|图示|参考图|图表|图所示|不清|不足|不明确|未知|错误|不对|改成|替换|改为|变为|若改|补充|反转|逆序|转置|\?.*\?|不是|并非|不成立|不满足条件的选项/.test(s))return null;
  try{
    if(/__ballot_sync\(/.test(s))return ballot(p,s);
    if(p.mode==='multi'||/从1|从一开始|[yz](?:轴|方向|维)?(?:变化)?(?:优先|最快)|非0开始|偏移量/.test(s))return null;
    if(/__shfl_sync\(/.test(s))return shuffle(p,s);
    if(/__popc\(/.test(s)&&/保留|紧凑/.test(s))return compactIndex(p,s);
    if(/for\(/.test(s)&&/循环体/.test(s))return loopOccupancy(p,s);
    if(/simt栈/.test(s)&&/压入/.test(s))return stackDepth(p,s);
    if(/调度器/.test(s)&&/发射/.test(s))return scheduler(p,s);
    if(/(?:掩码|mask)/.test(s)&&/退出|return/.test(s))return survivors(p,s);
    if(/网格/.test(s)&&/warp/.test(s))return gridWarps(p,s);
    if(/warp/.test(s)&&/行中|每一行|各行/.test(s))return rowsOfWarp(p,s);
  }catch{return null}
  s=s.replace(/\?(?:所有|全部|各)?(?:编号|下标)(?:均|都)?从0(?:开始|起算|起)[。.]?$/,'?');
  if(/全部块|全部线程块|一半|每(?:个)?sm|多处理器|驻留|只有部分|并非|以外|之外|除去|额外|额定/.test(s))return null;
  if(/\?[^。]|总计|所有块|所有线程块|全体块|最后两条|只考虑|单独考虑|仅考虑|只算|只在|每组宽|交换|第[一二三\d]+个?warp|最先递增|不满足|不是从|按[yz]排列|先[yz]后/.test(s))return null;
  if(/材料|图中|见图|下图|如图|图示|代码如下|参考图|图表|图所示|不清|不足|不明确|未知|错误|不对|改成|替换|改为|变为|默认值|若改|不考虑以上|补充|反向|逆序|转置|从[1一]|非0开始|从右到左|[yz](?:轴|方向|维)?(?:变化)?(?:优先|最快)|grid|blockidx|全局|各块|跨块|索引从非|越界|补齐|偏移量|\?.*\?/.test(s))return null;
  try{
    if(/发散|分歧/.test(s))return divergent(p,s);
    if(/利用率|效率|平均|有效比例/.test(s))return utilization(p,s);
    if(/掩码|mask|真分支|假分支|真路径|假路径/.test(s))return filtered(p,s);
    if(/warp|lane|线性|扁平化/.test(s))return locate(p,s);
  }catch{return null}
  return null;
}
module.exports={solve};
