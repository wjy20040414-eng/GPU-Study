'use strict';
// Only interpret declared bounds, not arbitrary CUDA statements.
const Units=require('./units.cjs');
function iterations(code){
 const c=code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g,' ');
 if((c.match(/\bfor\s*\(/g)||[]).length!==1||/\b(?:while|break|continue|goto|return)\b/.test(c))return null;
 const m=c.match(/\bfor\s*\(\s*(?:(?:unsigned\s+)?int\s+)?(\w+)\s*=\s*(\d{1,9})\s*;\s*\1\s*(<=?)\s*(\d{1,9})\s*;\s*(?:\1\s*\+\+|\+\+\s*\1|\1\s*\+=\s*(\d{1,8}))\s*\)/);
 if(!m||m[1].length>40)return null;
 const after=c.slice(m.index+m[0].length);
 if(new RegExp('\\b'+m[1]+'\\s*(?:[+*/%-]?=(?!=)|\\+\\+|--)|(?:\\+\\+|--)\\s*'+m[1]+'\\b').test(after))return null;
 const step=Number(m[5]??1);
 if(step<=0)return null;
 return Math.max(0,Math.ceil((Number(m[4])+(m[3]==='<='?1:0)-Number(m[2]))/step));
}
function single(s,re){
 const ns=[...new Set([...s.matchAll(re)].map(m=>+m[1]))];
 return ns.length===1&&ns[0]>0?ns[0]:null;
}
function solve(t){
 if(t.broken||t.negative||!t.keys.length)return null;
 const q=t.prompt.replace(/\s+/g,' '),s=t.stem.replace(/\s+/g,' ');
 const emit=(n,kind,explanation,u='')=>{
  if(!(n>0&&Number.isSafeInteger(n)))return null;
  const hit=Units.match(t.opts,String(n)+u);
  return hit?.key?{choice:hit.key,kind,explanation}:null;
 };
 if(/(?:每[轮次].{0,6}循环由一个(?:独立)?线程|每个线程.{0,7}(?:一次|一轮)迭代|each thread (?:executes|performs|handles) (?:a single|one) iteration)/i.test(s)&&
   !/blockDim|blockIdx|per block|每块|partial|padding|填充|提前退出|每个线程块/i.test(s)){
  const n=iterations(t.stem);
  const width=single(s,/(?:warp(?:\s+in\s+(?:the\s+)?GPU)?\s*(?:consists of|contains|size is|size\s*=|有|含有|包含)\s*)(\d+)\s*(?:个?线程|threads?)?/gi);
  if(n&&t.mode!=='multi'&&width&&width<=128&&/多少个?\s*(?:warp|线程束)|how many warps/i.test(q)&&!/发散|活跃|inactive|active|diverg/i.test(q)){
   return emit(Math.ceil(n/width),'并行迭代映射','按题设每轮由一个线程执行，连续分组时至少需要 ceil('+n+' / '+width+') = '+Math.ceil(n/width)+' 个 warp。若每块另有尾束，需按块计。');
  }
 }
 if(/(?:DRAM|显存|突发)/i.test(q)&&/每次|every|per (?:memory )?(?:access|burst)/i.test(q)&&
    /bytes|字节/i.test(q)&&!/payload|useful|requested|有效|实际请求|利用率|per warp|per thread/i.test(q)){
  const burst=single(s,/(?:\bburst size|突发(?:传输)?大小)\s*(?:=|is|of|为|是|:)\s*(\d+)\s*(?:bytes?|字节)/gi);
  if(burst)return emit(burst,'突发传输粒度','单次物理突发按给定粒度传输 '+burst+' 字节，每条指令实际使用的字节数可能更少。',' B');
 }
 if(/input (?:integer |float |double )?array|输入(?:整数|整型|浮点)?数组/i.test(q)&&/byte|字节/i.test(q)&&
    !/pitch|padding|额外|步长|每个|per (?:thread|block)|分块|对齐|改为|change/i.test(s)){
  const ry=single(s,/\b(?:rows|height|n_rows)\s*=\s*(\d+)\s*;/gi);
  const cx=single(s,/\b(?:cols|columns|width|n_cols)\s*=\s*(\d+)\s*;/gi);
  const elem=single(s,/(?:size of (?:an? )?(?:integer|float|double)|每个元素)\s*(?:is|=|为|占)\s*(\d+)\s*(?:bytes?|字节)/gi);
  if(ry&&cx&&elem&&/rows[\s\S]*cols|height[\s\S]*width/i.test(s)&&!/\b(?:depth|channels)\s*=/.test(s))
   return emit(ry*cx*elem,'数组容量','按题设二维紧密存储，行数 × 列数 × 元素字节数 = '+ry+' × '+cx+' × '+elem+' = '+ry*cx*elem+' 字节。',' B');
 }
 if(/(?:suitable|valid|可用|合适|适合)/i.test(q)&&/\bBLOCK_SIZE\b/.test(q)&&
    /tl\.arange\(\s*0\s*,\s*BLOCK_SIZE\s*\)/.test(s)&&/\btl\.program_id\b/.test(s)&&
    /\bmask\s*=\s*offsets\s*<\s*n_elements\b/.test(s)&&/tl\.store\([^)]*mask\s*=\s*mask/.test(s)&&
    !/minimum|maximum|最小|最大|最优|最佳|最少|best|fixed|固定|num_warps|next_power_of_2/i.test(s)){
  const sizes=t.keys.map(k=>Units.scalar(t.opts[k]));
  if(sizes.some(z=>!z||z.u||!Number.isInteger(z.n)||z.n<1||z.n>1024))return null;
  const pick=t.keys.filter((k,i)=>Number.isInteger(Math.log2(sizes[i].n)));
  if(!pick.length||t.mode==='single'&&pick.length!==1)return null;
  return {choice:pick.join(''),kind:'Triton 向量块',explanation:'按一维 grid 覆盖输入，tl.arange 的上界采用二次幂。尾块由 offsets < n_elements 掩码保护，块长无需整除向量长度。'};
 }
 return null;
}
module.exports={iterations,solve};
