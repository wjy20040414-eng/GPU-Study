'use strict';
// Local display layer only. The model, course index and scoring scripts never call this module.
const {split}=require('./paper.cjs');
const {terms}=require('./library.cjs');
const {blind}=require('./settings.cjs');
const plain=s=>String(s||'').replace(/^\*\*题组材料\*\*\s*/,'').replace(/\x60{3}(?:text|cuda|cpp|c\+\+)?/gi,'').trim();
const norm=s=>String(s).normalize('NFKC').replace(/\s+/g,' ').trim();
const vals=s=>(norm(s).match(/0x[0-9a-f]+|\d+(?:\.\d+)?%?/gi)||[]).join(' / ');
const aliases=[
  [/线程束|线程组|\bwarps?\b/gi,'warp'],[/线程块|线程组块|\b(?:thread )?blocks?\b/gi,'block'],
  [/共享(?:内存|存储器)|shared memory/gi,'shared_memory'],[/全局(?:内存|存储器)|global memory/gi,'global_memory'],
  [/合并访存|访存合并|coalesc\w*/gi,'coalescing'],[/发散|分歧|divergen\w*/gi,'divergence'],
  [/存储体|存储库|银行|\bbanks?\b/gi,'bank'],[/冲突|\bconflicts?\b/gi,'conflict'],
  [/占用率|\boccupancy\b/gi,'occupancy'],[/寄存器|\bregisters?\b/gi,'register'],
  [/矩阵乘法|矩阵乘|matrix multipli\w*|gemm/gi,'gemm'],[/卷积|convol\w*/gi,'convolution'],
  [/归约|规约|reduction/gi,'reduction'],[/前缀和|prefix sum|\bscan\b/gi,'scan'],
  [/直方图|histogram/gi,'histogram'],[/原子操作|atomic\w*/gi,'atomic'],
  [/分块|平铺|\btil(?:ing|es?)\b/gi,'tiling'],[/带宽|bandwidth/gi,'bandwidth'],
  [/核函数|内核|\bkernels?\b/gi,'kernel'],[/网格|\bgrids?\b/gi,'grid'],
  [/同步|synchroni\w*/gi,'synchronization'],[/掩码|\bmasks?\b/gi,'mask']
];
function tokens(s) {
  const x=terms(s);
  for (const [pattern,k] of aliases) if (s.search(pattern)!==-1) x.add('@'+k);
  return new Set([...x].slice(0,400));
}
function parse(raw) {
  const p=split(raw);
  const topic=norm(p.prompt);
  const common=p.stem.includes('【本题】')?norm(p.stem.split('【本题】')[0].replace(/^【公共条件】/,'')):'';
  return {p,topic,common,v:tokens(topic),shared:tokens(common),o:tokens(Object.values(p.opts).join(' '))};
}
function index(archive) {
  const rows=archive.rows.filter(d=>/^(?:m23|f23|f24|f25)-[\d-]+$/.test(d.id) && !/^题干及选项见/.test(d.body)).map(d=>{
    const c=plain(archive.common[d.common]);
    return {d,...parse((c?'【公共条件】\n'+c+'\n【本题】\n':'')+plain(d.body))};
  });
  const count=new Map();
  for (const r of rows) for (const k of new Set([...r.v,...r.shared,...r.o])) count.set(k,(count.get(k)||0)+1);
  const w=k=>Math.log(1+(rows.length+1)/(1+(count.get(k)||0)))*(/^\d/.test(k)?.35:k.startsWith('@')?1.8:1);
  const weight=s=>[...s].reduce((n,k)=>n+w(k),0);
  function overlap(a,b) {
    const both=[...a].filter(k=>b.has(k));
    return {n:both.length,score:2*weight(both)/Math.max(1,weight(a)+weight(b))};
  }
  return function match(raw,expanded=false) {
    const q=parse(raw);
    if(!q.topic)return [];
    const hits=[];
    for(const r of rows) {
      const same=r.topic===q.topic && r.common===q.common && q.topic.length>=6 && !r.p.broken && !q.p.broken;
      const t=overlap(q.v,r.v),c=overlap(q.shared,r.shared),o=overlap(q.o,r.o);
      const score=(same?2:0)+t.score+.30*c.score+.18*o.score;
      const enough=t.n>=3 || t.n>=1 && c.n>=5 || t.n>=2 && [...q.v].filter(k=>k.startsWith('@')&&r.v.has(k)).length>=2;
      if (same || (enough && score>=(expanded?.12:.43))) hits.push({r,q,score,same});
    }
    hits.sort((a,b)=>b.score-a.score || b.r.d.id.localeCompare(a.r.d.id));
    return hits.slice(0,expanded?3:1);
  };
}
function mapped({r,q,same}) {
  if(!same || /需辨析|存在争议|无正确选项/.test(r.d.answer))return '';
  const answer=r.d.answer.match(/^\*\*答案\s+([A-F]+)\*\*/)?.[1];
  const a=r.p,b=q.p;
  if(!answer || !a.keys.length || a.keys.length!==b.keys.length ||
     (b.mode==='single'&&answer.length!==1) || new Set(answer).size!==answer.length)return '';
  const moved=new Map();
  for(const k of a.keys) {
    const candidates=b.keys.filter(j=>norm(b.opts[j])===norm(a.opts[k]));
    if(candidates.length!==1)return '';
    moved.set(k,candidates[0]);
  }
  if(new Set(moved.values()).size!==a.keys.length || [...answer].some(k=>!moved.has(k)))return '';
  const switched=a.keys.some(k=>moved.get(k)!==k);
  if(switched && a.keys.some(k=>/以上|上述|前两|[A-F]\s*(?:项|和|或|与|、|,)|\b(?:above|both|neither|either|and [A-F]|or [A-F]|option [A-F])\b/i.test(a.opts[k])))return '';
  const current=[...answer].map(k=>moved.get(k)).sort().join('');
  return (switched?'选项顺序变化。按选项原文重新对应，旧题 '+answer+' → 本题 '+current:'题干与选项一致。旧题记录为 '+answer)+'。仅供核对。';
}
function format(hit) {
  const {r,q}=hit,d=r.d,old=vals(r.common+' '+r.topic),now=vals(q.common+' '+q.topic);
  const map=mapped(hit);
  const tags=[d.topic,d.id,d.title.replace(/\s+/g,' ')];
  const notes=[];
  if(/需辨析|存在争议|无正确选项/.test(d.answer))notes.push('原讲评有争议或无正确选项。');
  if(old!==now)notes.push('数字条件有变化。原题 '+(old.slice(0,72)||'未列')+'，本题 '+(now.slice(0,72)||'未列')+'。');
  if(r.common!==q.common)notes.push('公共材料不同或缺失。');
  if(r.p.negative!==q.p.negative)notes.push('否定词可能有变化。');
  if(!map)notes.push('仅供查阅，请按当前条件和选项重算。');
  else notes.push(map);
  return tags.join(' · ')+'\n\n原题　'+r.topic.replace(/[*_\x60\[\]<>]/g,' ').slice(0,128)+'\n\n'+notes.join('')+' 可输入“查题 '+d.id+'”查看原题及讲评。';
}
let rank;
function reference(raw,expanded=false) {
  if(blind)return '';
  rank ||= index(require('./archive.json'));
  const list=rank(raw,expanded);
  if(!list.length)return expanded?'历年题中未找到可靠匹配。可输入“查题 关键词”手动检索。':'';
  return '**历年题参考**　独立作答后检索，历史记录可能有误。\n\n'+list.map(format).join('\n\n');
}
module.exports={reference,index,mapped,format};
