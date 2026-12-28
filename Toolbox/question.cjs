'use strict';
// A task contains only the student's current input. No history, question ID or answer key.
const Paper=require('./paper.cjs'),Units=require('./units.cjs'),Verdict=require('./verdict.cjs');
function type(p,common){
 const q=p.prompt.replace(/\s+/g,' ').trim();
 const explicit=q.match(/^(?:第?\d+[.、:]\s*)?(?:【|\[|\()?(单选(?:题)?|多选(?:题)?|不定项(?:选择)?|single[ -]choice|multiple[ -]select)/i)||
   common.match(/^(?:【|\[|\()?(单选题?|多选题?|不定项)(?:】|\]|\)|[:：])/);
 if(explicit)return [/单选|single/i.test(explicit[1])?'single':'multi','explicit'];
 if(p.mode!=='unknown')return [p.mode,'wording'];
 const manyNouns=/\b(?:what|which)\s+(?:(?:possible|valid|supported|available|permitted|different|input|output|block|data|CUDA|kernel|device|shared|memory)\s+){0,4}(?:arrays|sizes|values|factors|conditions|restrictions|components|libraries|algorithms|types|items|APIs|settings|dimensions|techniques|instructions|operations|methods|languages|functions|tools|resources|parameters|optimizations)\s+(?:are|can|must|should|support|have|need|lead|allow|apply|do)\b/i;
 if(manyNouns.test(q))return ['multi','plural'];
 const plural=/所有可能|可能使用多少|可选择多项|可多选|不止一|所有满足|哪几|各项中|(?:可|需|应)同时选择|\b(?:check all|select (?:two|three|all)|what (?:are|factors|techniques|methods|steps|optimizations|types)|which (?:are|[^?]{0,36} are (?:supported|valid|possible|true|correct)))\b/i;
 const collection=/\bwhich (?:of the following )?(?:[\w-]+\s+){0,3}(?:functions|languages|instructions|statements|devices|factors|operations|optimizations|tools|techniques|methods|parameters|conditions|strategies|APIs|options|approaches|features|representations|types)\b(?![^?]{0,65}\bis\b)/i;
 if(plural.test(q)||collection.test(q))return ['multi','plural'];
 if(/哪个|哪一个|哪种|多少|几(?:个|次|条|路|束)|是什么|等于|最大|最少|最小|(?:which|what) (?:of the following )?(?:is|does|instruction\b|statement\b)|how (?:many|much)|maximum|minimum|\bcalculate\b/i.test(q))
   return ['single','target'];
 // Unmarked conceptual lists may have several valid items. Singular quantities do not.
 if(/包括|有哪些|因素|可采用的|可用的|分别|下列.*(?:属于|符合)|以下.*(?:包含|具有)|^(?:all|select)\b/i.test(q))
   return ['unknown','ambiguous'];
 return ['single','inferred'];
}
function build(raw){
 // A complete annotated kernel can come directly from a screenshot, with no study-kit tags.
 const p=Paper.split(raw);
 let marker=p.stem.lastIndexOf('【本题】');
 if(marker<0 && p.keys.length>=2 && /\b__global__\b/.test(p.stem)){
  const end=p.stem.lastIndexOf('}');
  const body=p.stem.slice(0,end+1),rest=p.stem.slice(end+1);
  if(end>0&&/^\s*\n/.test(rest)&&!/[{}]/.test(rest)&&rest.trim()&&
     (body.match(/\{/g)||[]).length===(body.match(/\}/g)||[]).length){
    marker=end+1;p.prompt=rest.trim();
  }
 }
 const common=marker<0?'':p.stem.slice(0,marker).replace(/^【公共条件】/,'').trim();
 const [mode,modeSource]=type(p,common);
 const t={...p,raw,common,mode,modeSource,...require('./v2-task.cjs').profile(p)};
 const complete=p.keys.length>=2&&!p.broken;
 if(!complete)return {...t,family:p.broken?'malformed':'open'};
 const scalars=p.keys.map(k=>Units.scalar(p.opts[k]));
 const mask=Paper.bitMask(p)&&p.keys.every(k=>/^(?:0b)?[01]{2,}$|^0x[0-9a-f]+$/i.test(p.opts[k]));
 const number=!mask&&mode!=='multi'&&!p.negative&&scalars.every(Boolean)&&
    (Verdict.numeric(t)||/几(?:个|次|项|块|轮|束|组|拍|批|条|页|片|秒|位|字节|份|倍|张|周期|行|列)|哪(?:个|一)(?:全局)?(?:下标|位置|编号|坐标|寄存器)|多久|何时|第几|占总耗时|输出为|间距是|占比是|最少需|最小非负|比例为|占用率|是什么值/.test(t.target)||/^(?:求|计算)|how (?:many|much)|maximum number|是多少|百分之几|(?:the )?(?:ratio|fraction) of/i.test(p.prompt));
 const family=mask&&mode!=='multi'?'mask':number?'number':mode==='single'?'single':'multiple';
 if((mask||number)&&mode==='unknown')t.mode='single';
 const units=scalars.every(Boolean)?[...new Set(scalars.map(s=>s.u))]:[];
 return {...t,family,unit:units.length===1?units[0]:''};
}
function normalize(t,record){
 if(!record||typeof record.choice!=='string')return null;
 const letters=record.choice.trim().toUpperCase(),values=[...letters];
 if(!values.length||new Set(values).size!==values.length||values.some(k=>!t.keys.includes(k))||
   (t.mode==='single'&&values.length!==1))return null;
 const choice=t.keys.filter(k=>letters.includes(k)).join('');
 const explanation=String(record.explanation||record.why||record.reply?.split('\n').slice(1).join('\n')||'').trim();
 if(!explanation)return null;
 return {...record,choice,explanation,reply:record.reply&&record.reply.split('\n')[0]===choice?record.reply:choice+'\n'+explanation};
}
function consensus(t,proposals){
 const valid=proposals.map(z=>normalize(t,z)).filter(Boolean);
 const choices=new Set(valid.map(z=>z.choice));
 return {answer:choices.size===1?valid[0]:null,conflict:choices.size>1,checks:valid.length,
    evidence:valid.map(v=>v.kind).filter(Boolean)};
}
module.exports={build,normalize,consensus};
