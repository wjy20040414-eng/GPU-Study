'use strict';
// Numeric decisions are derived from the stem alone. Options are used only for
// a unique, dimension-compatible final match.
const Paper=require('./paper.cjs');
const Units=require('./units.cjs');
const numeric=s=>require('./tools.cjs').evaluate(s);
function single(s,patterns){
 const values=new Set();
 for(const re of patterns)for(const m of s.matchAll(re)){
   const rest=s.slice(m.index+m[0].length);
   if(/^(?:\.\d|[a-z_]\w*\d|\s*(?:[+\-*/×÷^%]|<<|>>|或|到|至|~|、|or\b))/.test(rest))return NaN;
   values.add(Number(m[1]));
 }
 return values.size>1?NaN:[...values][0];
}
function prepare(q){
 if(typeof q!=='string'||!q.trim()||q.length>7500)return null;
 const p=Paper.split(q);
 if(p.broken||p.negative||p.mode==='multi')return null;
 return p;
}
function workload(p){
 const norm=s=>s.toLowerCase().replace(/\x60/g,'').replace(/\s+/g,' ').replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu,'');
 const s=norm(p.stem),ask=norm(p.prompt).slice(-245);
 if(!/(?:\btriton\b|\btl\.program_id)/.test(s)||!/\bnum_warps\b/.test(s))return null;
 const clean=s.replace(/(?:不(?:进行|启用|采用|使用|做)?|没有|无|未(?:开启|启用|使用)?|禁用|关闭)\s*(?:自动调优|autotune)|(?:without|no)\s+autotun(?:e|ing)/g,'');
 if(/amd|rocm|wavefront|hip\b|intel|xpu|autotun|调优|调参|启发式|heuristics|多\s*cta|多个\s*cta|warp.specializ|kernel cluster|线程块簇|分别|同时求|不正确|错误的是/.test(clean))return null;
 if(/num_ctas\s*(?:=|为|设为)(?!\s*1(?![\d.]))/.test(s))return null;
 const nvidia=/(?:nvidia|英伟达|\bcuda\b|\b[avh]100\b)/.test(s);
 const width=single(s,[
   /(?:每个?|一个)?\s*(?:warp|线程束|束)\s*(?:大小|宽度|size)?\s*(?:为|包含|含有|含|有|是|=|:)?\s*(\d+)\s*(?:个)?(?:线程(?!块|束)|lanes?|threads?)/g,
   /(?:warp(?:\s+(?:size|宽度|大小))?|线程束(?:宽度|大小)|束宽)\s*(?:=|为|是|:)\s*(\d+)/g
 ]);
 if(!(width===32||(width===undefined&&nvidia)))return null;
 const explicit=single(s,[
   /\bnum_warps\b\s*(?:默认[，,]?(?:但)?(?:显式)?)?(?:=|:|为|是|设为|设置为|指定为|取值为|取|改为|is)\s*(\d+)/g,
   /(?:设置|指定|使用)\s*(\d+)\s*(?:个)?\s*(?:warp|线程束)/g
 ]);
 const defaults=/(?:num_warps\s*(?:的)?(?:取|使用|采用|保持|沿用|为|是|按)?(?:其)?默认|默认(?:配置|值|参数)?(?:的)?\s*num_warps|(?:没有|未|不)\s*(?:显式)?(?:设置|指定|传入|覆盖)\s*num_warps|default\s+(?:value\s+of\s+)?num_warps)/.test(s);
 const asksDefault=/(?:num_warps\s*(?:的)?默认(?:值|配置)?(?:通常)?(?:为|是|有|取)?(?:多少|几|什么)|默认(?:的)?\s*num_warps\s*(?:值)?(?:为|是)?(?:多少|几)|what.{0,16}default.{0,10}num_warps)/.test(ask);
 if(/num_warps\s*(?:=|:)\s*(?!\s*\d)/.test(s)||/num_warps\s*(?:为|是|取)?(?:不确定|未知|动态|未给)/.test(s))return null;
 if(explicit!==undefined&&(!Number.isInteger(explicit)||![1,2,4,8,16,32].includes(explicit)||asksDefault))return null;
 // The NVIDIA default here is tied to Triton 3.3.1 CUDAOptions. Do not
 // generalize it to other specified versions, backends, or tuned launches.
 if(explicit===undefined&&(!defaults||!nvidia||/triton\s*(?:版本|v)?\s*(?!3\.3\.1\b)\d+\.\d+/.test(s)))return null;
 const w=explicit??4,hw=w*32;
 const config=explicit===undefined?'按 Triton 3.3.1 NVIDIA 后端默认配置，每实例 4 束。':'按显式 num_warps = '+w+'。';
 if(asksDefault){
   if(/每(?:个)?(?:硬件)?线程(?!块|束)|平均|输出元素|多少个?线程/.test(ask))return null;
   return {target:'warps',kind:'Triton 默认束数',expr:String(w),why:config};
 }
 if(!/平均|average|per thread/.test(ask)){
   if(!/实例|单个程序|每个程序|每个块|单个块|单个\s*cta|单\s*cta|per (?:program|block)/.test(ask)||
     !/多少(?:个)?(?:硬件)?线程(?!块|束)|几个(?:硬件)?线程(?!块|束)|(?:硬件)?线程(?:总)?数(?:是|为)?多少|how many (?:hardware )?threads/.test(ask)||
     /活跃|驻留|有效|资源|每个?\s*sm|最多|全网格|合计|总共启动|网格共/.test(ask))return null;
   return {target:'threads',kind:'Triton 实例线程数',expr:w+'×32',why:config+'每束有 32 个硬件线程。'};
 }
 if(!/每(?:个|条)?(?:硬件)?线程(?!块|束)|每个?lane|per (?:hardware )?thread/.test(ask)||
    !/元素|有效输出|向量|elements?/.test(ask)||!/几|多少|how many|数量|数目/.test(ask))return null;
 if(/尾块|尾部|最后(?:一个|一块)|掩码失效|不完整|无效|越界|边界块|部分|每个活跃|活跃线程|地址|周期|时间|位宽|延迟|开销|吞吐|次数之和|字节|带宽|跨步|归约|规约|矩阵|softmax|多个输出|两个输出|双输出|多输出|乘加|浮点操作|指令|reduction|tail block|masked|partial block|persistent|常驻|循环|迭代/.test(s))return null;
 const full=/完整(?:的)?(?:一维)?(?:输出|程序|线程)?块|一个(?:完整)?输出块|full block|entire block/.test(s);
 const vector=/向量|一维|vector|元素的运算/.test(s);
 if(!vector||(!full&&/(?:mask|掩码|有效元素不足|n_elements)/.test(s)))return null;
 if((s.match(/\btl\.store\s*\(/g)||[]).length>1||/\b(?:for|while)\b.*(?:range\(|:)/.test(s))return null;
 const n=single(s,[
   /(?:\bblock_size\b|每(?:个)?(?:程序)?实例(?:负责|处理|产生|输出)|每(?:个)?(?:输出)?块(?:有|包含|含))\s*(?:=|为|是|:|设为|设置为|取|is)?\s*(\d+)/g,
   /(?:程序实例|一个程序|一个块|每块).{0,18}?(?:完成一段|处理一段|负责一段|处理长度为|计算长度为)\s*(\d+)\s*(?:个)?元素/g
 ]);
 if(!Number.isSafeInteger(n)||n<1||n>2**32||n%hw!==0)return null;
 if(!full&&!/(?:程序实例|一个程序|一个块|每块).{0,20}(?:处理|负责|完成|输出).{0,12}元素/.test(s))return null;
 return {target:'elements',kind:'Triton 平均工作量',expr:n+'/('+w+'×32)',why:config+'每实例 '+hw+' 个硬件线程，平分 '+n+' 个有效输出。'};
}
const labels={
 warps:/^(?:个|束|个?线程束|warps?)$/i,
 threads:/^(?:个|个?线程|threads?)$/i,
 elements:/^(?:个|次|个?元素|elements?|times)$/i,
 scalar:/^$/
};
function resolved(p,spec,reason=''){
 if(!spec)return null;
 const n=numeric(spec.expr);
 if(!Number.isSafeInteger(n)||n<0)return null;
 if(!p.keys.length&&/【单选】|选择题/.test(p.prompt))return null;
 const value=String(n),unit='';
 let choice='';
 if(p.keys.length){
  for(const k of p.keys){
   const v=Units.scalar(p.opts[k]);
   if(!v||(v.u&&!labels[spec.target].test(v.u.replace(/\s+/g,''))))return null;
  }
  const hit=Units.match(p.opts,value,false);
  if(!hit?.key||hit.hits.length!==1)return null;
  choice=hit.key;
 }
 const why=reason+spec.why+(spec.expr===value?'':spec.expr+' = '+value+'。');
 return {kind:spec.kind,value,choice,unit,why,reply:(choice||value)+'\n'+why};
}
function solve(q){
 const p=prepare(q);if(!p)return null;
 return resolved(p,workload(p));
}
// A general calculation is eligible only if the stem itself contains exactly
// one complete literal expression. Check order and grouping, not just numbers.
function literal(p){
 const s=p.prompt.replace(/^【单选】/,'').replace(/\x60/g,'').trim();
 const m=s.match(/^(?:请)?(?:计算|求出|求|evaluate)\s*([0-9()+*×÷\/\-\s]{3,120})(?:的)?(?:结果|值)?(?:为|是)?(?:多少)?[?。]?$/i);
 if(!m||!/[+*×÷\/-]/.test(m[1]))return null;
 return {target:'scalar',kind:'算式复算',expr:m[1].trim(),why:''};
}
function recompute(q,raw){
 const p=prepare(q);
 if(!p||!p.keys.length||typeof raw!=='string'||raw.length>1200)return null;
 const s=raw.normalize('NFKC').replace(/\x60/g,'').trim();
 const m=s.match(/^(?:\*\*待核对\*\*[^\n]*\n\s*)?(?:最终)?(?:数值|结果|计算结果)\s*[=:]\s*(\d+(?:\.\d+)?)\s*\n\s*([0-9()+*×÷\/\-\t ]{3,120})(?:\s*=\s*(\d+(?:\.\d+)?))?[。.]?$/);
 if(!m||(m[3]!==undefined&&+m[1]!==+m[3]))return null;
 const spec=workload(p)||literal(p);
 const canon=x=>x.replace(/\s+/g,'').replace(/×/g,'*').replace(/÷/g,'/');
 if(!spec||spec.target==='warps'||canon(m[2])!==canon(spec.expr))return null;
 try{
   const corrected=numeric(m[2]);
   if(corrected===+m[1])return null;
   return resolved(p,spec,'原数值与算式不符，已按题干复算。');
 }catch{return null}
}
module.exports={solve,recompute};
