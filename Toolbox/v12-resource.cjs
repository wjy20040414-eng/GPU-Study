'use strict';
const {split}=require('./paper.cjs');
// Explicit SM limits and per-block quantities only. Compare units in KiB.
// Do not resolve ties, register-allocation rounding, or implicit block sizes.
function solve(q){
 if(typeof q!=='string'||q.length>2000)return null;
 const p=split(q);
 if(p.broken||p.negative||p.mode==='multi'||p.keys.length<2)return null;
 const s=p.prompt.replace(/\s/g,'').toLowerCase().replace(/sharedmemory/g,'共享内存');
 if(!/sm/.test(s)||!/最多.*驻留.*块/.test(s)||!/限制|瓶颈/.test(s)||
    /变为|改为|增加|减少|不考虑共享内存|同时运行|多种|额外分配|分别|对齐到|向上|向下|占用率|[+\-*/]|[.]\d/.test(s))return null;
 const one=re=>{const hits=[...s.matchAll(re)];return hits.length===1?+hits[0][1]:NaN};
 const R=one(/(?:有|含|共|提供|为)(\d+)个(?:32位)?寄存器/g),S=one(/(\d+)kib可用共享内存/g);
 const max=one(/最多(?:可)?(?:同时)?驻留(\d+)个线程/g),blocks=one(/(?:和|与|,|、)(\d+)个(?:线程)?块/g);
 const threads=one(/每(?:个)?(?:线程)?块(?:用|含|含有|使用|有)?(\d+)个线程/g);
 const regs=one(/每(?:个)?线程(?:用|使用|占用|需要)(\d+)个寄存器/g);
 const shared=one(/每(?:个)?(?:线程)?块(?:用|使用|占用|需要)(\d+)kib共享内存/g);
 if(![R,S,max,blocks,threads,regs,shared].every(n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647)||
    threads>1024||threads%32||s.replace(/32位寄存器/g,'寄存器').match(/\d+/g)?.length!==7)return null;
 const limits={寄存器:Math.floor(R/(regs*threads)),共享内存:Math.floor(S/shared),线程数:Math.floor(max/threads),块数上限:blocks};
 const n=Math.min(...Object.values(limits));
 if(n<1)return null;
 const why=Object.keys(limits).filter(k=>limits[k]===n);
 if(why.length!==1)return null;
 const opts=p.keys.map(k=>p.opts[k].replace(/\s/g,'').match(/^(\d+)个?(?:线程)?块[,、](寄存器|共享内存|线程数|块数上限)[。.]?$/));
 if(!opts.every(Boolean))return null;
 const keys=p.keys.filter((k,i)=>+opts[i][1]===n&&opts[i][2]===why[0]);
 if(keys.length!==1)return null;
 return {kind:'resident-limit',choice:keys[0],explanation:'每个 SM 按寄存器、共享内存、线程数、块数上限分别可放 '+
 Object.values(limits).join('、')+' 块。最小值为 '+n+'，受'+why[0]+'限制。'};
}
module.exports={solve};
