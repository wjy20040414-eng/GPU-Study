'use strict';
// Parameter choices, as opposed to alternative answers to a scalar computation.
// No solution is inferred from the number of candidates or their ordering.
const Core=require('./calculator.cjs');
const Units=require('./units.cjs');
function within(a,max=1e7){return Number.isInteger(a)&&a>0&&a<=max;}
function one(s,pattern){
  const m=[...s.matchAll(new RegExp(pattern.source,'gi'))];
  return m.length===1?Number(m[0][1]):NaN;
}
function select(x,kind,intro,check){
  const yes=[],notes=[],seen=new Set();
  for(const [key,raw] of Object.entries(x.options)){
    const v=Units.scalar(raw);
    if(!v||v.family&&v.family!=='count'||!Number.isSafeInteger(v.n)||seen.has(v.n))return null;
    seen.add(v.n);
    const res=check(v.n);
    if(!res)return null;
    if(res[0])yes.push(key);
    notes.push(key+'（'+v.n+'）'+(res[0]?'应选':'不选')+'，'+res[1]+'。');
  }
  return Core.pick(x,kind,yes,intro+'\n'+notes.join('\n'));
}
function multi(s,ask,x){
  if(!x.multi||/从1编号|从1开始|给出错误|不满足|不可能|至少两|恰好|嵌套|非连续|代码|多个条件|取反|&&|\|\|/.test(s))return;
  if(/threadidx\.x/i.test(s)&&/发散|真假路径|分歧/.test(ask)){
    const cond=s.match(/threadidx\.x(<=|<|>=|>)T(?=[。?,;)]|$)/i);
    const w=one(s,/按(\d+)个?线程一(?:个)?(?:warp|线程束)/);
    const n=one(s,/一维(?:线程)?块(?:有|含|为)(\d+)个?线程/);
    if(!cond||!within(w,128)||!within(n,1024)||(s.match(/[<>]/g)||[]).length!==1||
      !/至少一(?:个)?(?:warp|线程束)/i.test(ask)||/不会|避免|无分歧|不发生|不出现|不发散/.test(ask))return null;
    const op=cond[1];
    return select(x,'分支阈值','逐束检查 '+n+' 个真实线程，每束最多 '+w+' 个，只有两条路径都有人执行才发散。',t=>{
      const cut=t+Number(op==='<='||op==='>');
      const yes=cut>0&&cut<n&&cut%w!==0;
      return [yes,yes?'线程 '+(cut-1)+' 和 '+cut+' 同束且走不同路径':cut<=0||cut>=n?'分界在有效范围之外':'分界恰在束间'];
    });
  }
  if(/最后一(?:个)?(?:warp|线程束)/i.test(ask)&&/哪些lane/i.test(ask)){
    const n=one(s,/一维(?:线程)?块(?:有|含|为)(\d+)个?线程/);
    const w=one(s,/每(?:个)?(?:warp|线程束)(?:含|最多|有|至多)(\d+)个?线程/);
    const valid=/真实线程|有效线程/.test(ask),idle=/无效线程|空闲通道/.test(ask);
    if(!within(n,1024)||!within(w,128)||valid===idle||!/lane从0编号/i.test(s)||/不对应|分支|提前退出|越界|屏蔽|活跃/.test(s))return null;
    const tail=n%w||w;
    return select(x,'尾束线程','末束真实 lane 为 0 至 '+(tail-1)+'。',i=>{
      if(i<0||i>=w)return null;
      return [(i<tail)===valid,i<tail?'对应真实线程':'末束没有对应线程'];
    });
  }
  if(/步长S/i.test(ask)&&/bank冲突/i.test(ask)){
    const n=one(s,/连续的?(\d+)个?lane/), banks=one(s,/(\d+)个?(?:单端口)?bank/);
    const width=one(s,/bank宽(?:度)?[为=]?(\d+)(?:字节|B)/);
    const offset=one(s,/S[*x]lane[+](\d+)个?32位字/);
    const free=/不会产生|不会发生|不产生|无bank冲突/i.test(ask);
    if(!within(n,128)||!within(banks,128)||width!==4||!Number.isSafeInteger(offset)||offset>1e8||
      !/读共享内存/.test(s)||(!free&&!/会(?:产生|发生)/.test(ask))||/多端口|双端口|写|双精度|广播|取模/.test(s))return null;
    return select(x,'步长冲突','按单端口、每个 lane 读一个不同字计算，逐项统计 (S × lane + '+offset+') mod '+banks+'。',stride=>{
      if(!within(stride))return null;
      const counts=new Array(banks).fill(0);
      for(let i=0;i<n;i++)counts[(i*stride+offset)%banks]++;
      const peak=Math.max(...counts);
      return [(peak===1)===free,'最忙的 bank 有 '+peak+' 个不同字'];
    });
  }
}
function resident(s,ask,x,answer){
  if(!/SM/i.test(s)||!/驻留/.test(ask)||!/块/.test(ask)||
    !/每(?:个)?(?:线程)?块(?:有|用|含)?\d+个?线程/.test(s))return;
  if(!/(?:忽略(?:分配)?粒度|不计(?:分配)?粒度)/.test(s)||
    /warp|线程束|向上取整|保留|对齐|动态|编译|其他内核|粒度为|额外|占用率|比例|线程总数/i.test(s))return;
  const block=one(s,/每(?:个)?(?:线程)?块(?:有|含)?(\d+)个?线程(?!块)/);
  const threads=one(s,/(?:最多驻留|SM上限[为是=]?)(\d+)个?线程(?!块)/);
  const blocks=one(s,/(?:和|[、,])(\d+)个?(?:线程)?块/);
  if(!within(block,1024)||!within(threads)||!within(blocks,1024))return;
  const limits={线程数:Math.floor(threads/block),块数:blocks};
  const fields={threads,block,blocks};
  if(/共享内存/.test(s)){
    const used=one(s,/每(?:个)?(?:线程)?块(?:有|含)?\d+个?线程[、,]?(?:占用|使用|用|需)(\d+)KiB共享内存/);
    const shared=one(s,/(?:SM[共有=]+|SM上限[为=是]?\d+个?线程[、,])(\d+)KiB共享内存/);
    if(!within(used)||!within(shared)||(s.match(/KiB/g)||[]).length!==2)return null;
    limits.共享内存=Math.floor(shared/used);
    Object.assign(fields,{shared,used});
  }
  if(/寄存器/.test(s)){
    const regs=one(s,/SM[共有=]+(\d+)个(?:32位)?寄存器/);
    const per=one(s,/每(?:个)?线程(?:占用|使用|用|需)(\d+)个(?:32位)?寄存器/);
    if(!within(regs)||!within(per)||(s.match(/寄存器/g)||[]).length!==2)return null;
    limits.寄存器=Math.floor(regs/(per*block));
    Object.assign(fields,{regs,per});
  }
  if(Object.keys(limits).length<3)return;
  const top=Math.min(...Object.values(limits));
  const why='忽略粒度，各项可放块数为 '+Object.entries(limits).map(([k,v])=>k+' '+v).join('、')+'，取最小值 '+top+'。';
  if(x.multi&&/哪些驻留块数.*可行/.test(ask)&&!/不可行|不满足/.test(ask))
    return select(x,'可行驻留数',why,n=>within(n)?[n<=top,n<=top?'不超过上限':'超出上限']:null);
  if(!x.multi&&/(?:最多|可同时)驻留(?:多少|几)个?(?:线程)?块/.test(ask))
    return answer('同时驻留上限',top,'',why,fields);
}
function solve(s,ask,x,answer){
  const checked=multi(s,ask,x);
  return checked===undefined?resident(s,ask,x,answer):checked;
}
module.exports={solve};
