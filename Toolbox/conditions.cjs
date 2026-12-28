'use strict';
// Evidence-only parsing. Never interpret the attached source as executable code.
const Core=require('./calculator.cjs');
const Units=require('./units.cjs');
const Paper=require('./paper.cjs');
function one(s,re) {
  const values=[...s.matchAll(re)].map(m=>Number(m[1]));
  return values.length && values.every(n=>Number.isSafeInteger(n)&&n===values[0])?values[0]:null;
}
function quantity(x,kind,n,why,u='') {
  if(!Number.isSafeInteger(n)||x.multi) return null;
  const answer=Core.result(x,kind,n,why,u);
  if(answer) return answer;
  const m=Units.match(x.options,String(n)+u,false);
  if(!m) return null;
  return Core.result({...x,options:{}},kind,n,why+
    (m.hits.length?' 多个选项等值，请检查单位。':' 无匹配选项，请核对题设和单位。'),u);
}
function limit(base,question,re) {
  // Only an explicit replacement in the subquestion may supersede a shared value.
  if(re.test(question)) {re.lastIndex=0;return one(question,re);}
  re.lastIndex=0;
  return one(base,re);
}
function image(base,ask,x) {
  const s=base+' '+ask;
  if(!/图像|图片|像素|picture|pixel|image/i.test(s) ||
    /卷积|转置|缩放|多张|多幅|步长|stride|每.{0,3}线程.{0,5}(?:多个|两个|两|[2-9])个?像素|多个网格|双元素|gridstride|blockidx\.z|threadidx\.z|[a-z]+\s*\+=|for\s*\(/i.test(s))return null;
  const direct=/每(?:个)?线程.{0,6}(?:一个|一|1个?)像素|one pixel per thread/i.test(s);
  const code=/blockidx\.x\s*\*\s*blockdim\.x\s*\+\s*threadidx\.x/i.test(base)&&
    /blockidx\.y\s*\*\s*blockdim\.y\s*\+\s*threadidx\.y/i.test(base)&&
    /row\s*<\s*\w+\s*\)*\s*&&\s*\(*\s*col\s*<\s*\w+/i.test(base);
  if(!direct&&!code)return null;
  if(/翻倍|沿用上题|分别计算|同时计算|每个像素.{0,8}多个线程|一个线程.{0,6}多个像素/.test(ask))return null;
  if(/修改|改为|变为|替换|改成|换成/.test(ask)&&
      !/(?:宽度?|高度?|线程块|块大小)\s*(?:改为|变为|换成|改成)\s*\d+/.test(ask))return null;
  if(code&&((base.match(/\bif\s*\(/gi)||[]).length!==1||/\belse\b|\|\||\breturn\b/i.test(base)))return null;
  if(!/最小|最少|刚好覆盖|向上取整|minim(?:al|um)|ceil/i.test(s) &&
      !(code&&/边界|最后|末块|线程块数量|越界|无效|有效|分歧|总共/.test(ask)))return null;
  if(/gridDim\s*[=(]|网格(?:大小|尺寸|形状)(?:为|是|=)\s*\(?\d+|启动\s*\d+\s*(?:个)?块/i.test(s))return null;
  const changes=ask.replace(/(宽度?|高度?|线程块|块大小)\s*(?:改为|变为|换成|改成)/g,'$1为');
  const w=limit(base,changes,/(?:宽(?:度)?|水平(?:方向)?|width|\bn\s*=)\s*(?:为|是|=|:|is)?\s*(\d+)/gi);
  const h=limit(base,changes,/(?:高(?:度)?|垂直(?:方向)?|height|\bm\s*=)\s*(?:为|是|=|:|is)?\s*(\d+)/gi);
  const shape=part=>[...part.matchAll(/(?:(?:线程块|块大小|blockdim|block size)\s*(?:大小)?(?:为|是|=|:|改为)?\s*\(?(\d+)\s*[,x×*]\s*(\d+)(?:\s*,\s*1\s*\))?|(\d+)\s*[x×*]\s*(\d+)\s*(?:的)?(?:二维)?线程块)/gi)]
    .map(m=>[+(m[1]||m[3]),+(m[2]||m[4])]);
  let sizes=shape(changes);
  if(!sizes.length)sizes=shape(base);
  if(!w||!h||!sizes.length||sizes.some(d=>d.join()!==sizes[0].join()))return null;
  const [bx,by]=sizes[0];
  if(!bx||!by||bx*by>1024||/\d+\s*[×x*]\s*\d+\s*[×x*]\s*[2-9]/i.test(s))return null;
  const warp=limit(base,ask,/(?:每(?:个)?\s*(?:warp|线程束|束)|(?:warp|线程束)\s*(?:大小|宽度|size))\s*(?:为|有|是|=|:)?\s*(\d+)/gi)||32;
  const g=Core.shape({w,h,bx,by,warp});
  if(!g)return null;
  const why='按每线程一像素、最小矩形覆盖，网格 ceil('+w+'/'+bx+') × ceil('+h+'/'+by+') = '+g.nx+' × '+g.ny+'。';
  const goal=ask.split(/[。;?!]/).map(v=>v.trim()).filter(Boolean).at(-1)||ask;
  if(/分别|以及|同时求|和.*多少|各是|各为|比例|效率|占用率|比值/.test(goal))return null;
  const ix=one(ask,/blockidx\.x\s*=\s*(\d+)/gi), iy=one(ask,/blockidx\.y\s*=\s*(\d+)/gi);
  if(/blockidx/i.test(ask)&&(ix===null||iy===null))return null;
  const last=/右下|最后(?:一|的|一个|1个)?(?:个)?(?:线程)?块|末块|last block/i.test(ask);
  const local=last||ix!==null||iy!==null;
  if(!local&&/块中|块内|单个块|某个块|每个块/.test(goal))return null;
  if(/warp|线程束|发散|分歧/i.test(goal)){
    if(local||/未发散|不发散|未分歧|不分歧|无分歧|全员|全部有效|至少|至多|第几/.test(goal))return null;
    if(/发散|分歧/.test(goal))return quantity(x,'二维边界发散',g.mixed,why+'仅统计边界判断中同时有真、假两路的束。');
    if(/启动|总数|共|发出/.test(goal)&&!/有效|无效/.test(goal))return quantity(x,'启动线程束',g.warps,why+'每块独立按束宽向上取整。');
    return null;
  }
  if(/线程块(?:的)?(?:数量|数目|总数)|多少(?:个)?(?:线程)?块|几个块|how many blocks/i.test(goal)&&!local&&!/无效|有效|越界|边界|横向|纵向|行|列|水平方向|垂直方向/.test(goal))
    return quantity(x,'网格块数',g.blocks,why);
  if(!/线程(?!块|束)|threads?/i.test(goal))return null;
  const bad=/无效线程|越界线程|未处理像素|不处理像素的线程|inactive threads|invalid threads|线程.{0,5}(?:无效|越界)/i.test(goal);
  const valid=/有效线程|活跃线程|valid threads|active threads|线程.{0,4}有效/i.test(goal);
  if(!bad&&!valid&&!/总数|发出|启动|launched/i.test(goal))return null;
  if(!local)return quantity(x,'网格线程数',bad?g.invalid:valid?w*h:g.threads,why+
    '启动 '+g.threads+'，覆盖 '+w*h+' 个像素。');
  const i=ix??g.nx-1,j=iy??g.ny-1;
  if(i>=g.nx||j>=g.ny)return null;
  const cw=Math.min(bx,w-i*bx),ch=Math.min(by,h-j*by);
  return quantity(x,'指定块线程数',bad?bx*by-cw*ch:valid?cw*ch:bx*by,
    why+'块 ('+i+','+j+') 有效范围 '+cw+' × '+ch+'，块内线程共 '+bx*by+'。');
}

function convolution(base,ask,x) {
  if(!/卷积|相关运算|convol/i.test(base+ask)||/步长\s*(?:为|=)?\s*[2-9]|膨胀|dilat|\bstride\b|反转后|改为|替换|重新赋值/i.test(base+ask))return null;
  const arrays=[...base.matchAll(/\b([a-zA-Z])\s*=\s*[{[]\s*([+-]?\d+(?:\s*,\s*[+-]?\d+)*)\s*[}\]]/g)];
  if(arrays.length!==2 || !/不翻转|不反转|不进行翻转|不做翻转|without (?:flipping|reversing)|cross.correlation/i.test(base+ask))return null;
  const dict=Object.fromEntries(arrays.map(m=>[m[1].toUpperCase(),m[2].split(',').map(Number)]));
  const a=dict.N,b=dict.M;
  if(!a||!b||a.length>512||b.length>a.length||!a.concat(b).every(t=>Number.isSafeInteger(t)&&Math.abs(t)<1e6))return null;
  if(!/下标从\s*0|从\s*0\s*开始|零基|0.based|zero.based/i.test(base+ask))return null;
  const full=/完全卷积|全卷积|full convolution/i.test(ask),valid=/有效卷积|valid convolution/i.test(ask),
    same=/同尺寸卷积|同长卷积|same convolution/i.test(ask);
  if(+full+(+valid)+(+same)!==1 || (same&&b.length%2===0))return null;
  if(!valid&&!/补零|零填充|zero.pad|越界.{0,5}(?:为|填)\s*0/i.test(base+ask))return null;
  const indices=[...ask.matchAll(/\bP\s*\[\s*(\d+)\s*\]/gi)];
  if(indices.length!==1||/累加|次数|读取|下标是多少|元素数|乘法|写入|减去|加上|差值|求和/.test(ask))return null;
  const k=+indices[0][1],pad=full?b.length-1:same?(b.length-1)/2:0;
  if(k>=a.length+2*pad-b.length+1)return null;
  const terms=b.map((m,j)=>[a[k+j-pad]??0,m]);
  const v=terms.reduce((sum,[n,m])=>sum+n*m,0);
  return quantity(x,'一维卷积单点',v,'按给定权重顺序不翻转，窗口起点 '+(k-pad)+'。'+
    (terms.length<=14?terms.map(([n,m])=>'('+n+')×('+m+')').join(' + ')+' = '+v+'。':'核宽 '+b.length+'。'));
}

function buffers(base,ask,x) {
  if(!/InitBuffer\s*\(/.test(base)||!/总字节|合计|总共|总大小|总量/.test(ask)||
      !/每个?块|单块|单核|每个?核/.test(ask)||!/缓冲|队列|UB/.test(ask)||
      /只计|仅|输入|输出|倍|修改|变为|改为|KiB|KB|对齐后|总流量|所有核|所有块/i.test(ask))return null;
  const code=base.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
  if(/\b(if|for|while|switch|goto|return)\b|\?|#if|\x22/.test(code))return null;
  const calls=[...code.matchAll(/\bInitBuffer\s*\(\s*(\w+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g)];
  if(!calls.length||calls.length!==(code.match(/\bInitBuffer\s*\(/g)||[]).length||
     new Set(calls.map(m=>m[1])).size!==calls.length||
     !calls.every(m=>+m[2]>0&&+m[3]>0&&+m[3]%32===0))return null;
  const bytes=calls.reduce((s,m)=>s+Number(m[2])*Number(m[3]),0);
  return quantity(x,'单块队列字节数',bytes,'按每次初始化各执行一次，显式申请 '+
    calls.map(m=>m[1]+'('+m[2]+'×'+m[3]+')').join(' + ')+' 字节。','B');
}

// A flat lane predicate is sufficient only if the active parent and the display
// convention have been stated. Do not infer PC order from nested source code.
function mask(p,x) {
  const s=p.stem,ask=p.prompt;
  if(x.multi||x.negative||/0x|十六进制|假分支|else|嵌套|PC\s*=|父掩码|执行之前|判断前|反转|取反|不活跃|或是|\|\||(?:if|for|while)\s*\(/i.test(s))return null;
  if(!/初始全活跃|初始全部活跃|初始均活跃|全体活跃|initially all active/i.test(s)||
     !/真分支|条件为真|满足条件|true path|true branch/i.test(ask))return null;
  const width=one(s,/(?:束宽|位宽|warp\s*(?:size|大小|宽度))\s*(?:为|是|=|:|is)?\s*(\d+)/gi);
  if(!width||width<2||width>64)return null;
  const left=/lane\s*0\s*(?:在|位于)(?:最)?左/i.test(s),right=/lane\s*0\s*(?:在|位于)(?:最)?右/i.test(s);
  if(left===right)return null;
  const predicates=[...s.matchAll(/\blane\s*(?:%\s*(\d+)\s*)?(<=|>=|==|!=|<|>)\s*(\d+)(?![\d.])(?=\s*(?:[,。;?，]|$))/gi)];
  if(predicates.length!==1 || (s.match(/[<>]|==|!=/g)||[]).length!==1)return null;
  const [,mod,op,arg]=predicates[0];
  if((mod&&!(+mod>0))||!Number.isSafeInteger(+arg))return null;
  const lanes=[],bits=[];
  for(let i=0;i<width;i++){
    const a=mod?i%Number(mod):i,b=Number(arg);
    const hit=({'<':a<b,'>':a>b,'<=':a<=b,'>=':a>=b,'==':a===b,'!=':a!==b})[op];
    if(hit)lanes.push(i);
    bits.push(hit?'1':'0');
  }
  const value=(left?bits:bits.reverse()).join('');
  const hits=p.keys.filter(k=>p.opts[k].replace(/^0b/i,'')===value);
  if(p.keys.length&&(!p.keys.every(k=>/^(?:0b)?[01]+$/i.test(p.opts[k])&&
     p.opts[k].replace(/^0b/i,'').length===width)||hits.length!==1))return null;
  const choice=hits[0]||'';
  const why='真分支活跃 lane 为 '+(lanes.join('、')||'空集')+'，lane 0 在'+(left?'左':'右')+'。';
  return {kind:'位串掩码',choice,value,why,unit:'',reply:(choice?choice+'\n':'')+value+'\n'+why};
}
function solve(raw,x) {
  if(x.negative||x.multi)return null;
  const p=Paper.split(raw);
  if(p.broken)return null;
  if(Paper.bitMask(p))return mask(p,x);
  const at=p.stem.lastIndexOf('【本题】');
  if(at<0) {
    if(!/每(?:个)?线程.{0,5}(?:一|一个|1个?)像素/.test(p.prompt))return null;
    return image('',p.prompt,x);
  }
  const base=p.stem.slice(0,at).replace(/^【公共条件】/,'').trim();
  if(!base||/[{}]|__global__|(?:for|if)\s*\(/.test(p.prompt))return null;
  return convolution(base,p.prompt,x)||buffers(base,p.prompt,x)||image(base,p.prompt,x);
}
module.exports={solve};
