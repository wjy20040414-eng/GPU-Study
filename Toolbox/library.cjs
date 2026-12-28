'use strict';
// Data is text only. Course notes and the explicitly requested practice archive
// have different entry points; model retrieval can only see notes.
const notes=require('./cards.json');
const stop=new Set(('for if else do from to and or the that these when then which what how many an of by is are can '+
  'given about you not have does be with in this it per each size answer select one use following true false '+
  '下列 以下 选项 正确 可能 多少 其中 使用 计算 为什么 需要 时候 如果 关于 代码 错误 单选 多选 一个 每个 题目 采用 选择 哪里 哪些 给定').split(' '));
const fold=v=>String(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
function terms(text) {
  const out=new Set();
  for (const m of fold(text).matchAll(/[a-z_][a-z_.0-9]*|\d+(?:\.\d+)?|[\u3400-\u9fff]+/g)) {
    const w=m[0].replace(/\.+$/,'');
    if (/^[\u3400-\u9fff]/.test(w)) {
      for (let j=0;j+1<w.length;j++) if (!stop.has(w.slice(j,j+2))) out.add(w.slice(j,j+2));
    } else {
      for (const p of [w,...w.split('.')]) if (p.length>=2 && !stop.has(p)) out.add(p);
    }
  }
  return out;
}
function subject(q) {
  if (/ascend\s*c|昇腾|cann\b|__aicore__|gm_addr|tque\b|tpipe\b|datacopy|alloctensor|freetensor|globaltensor|localtensor|[.]\s*(?:de|en)que\b|初始化队列|initbuffer|doublebuffer/i.test(q)) return 'CANN';
  if (/\b(?:thor|xavier|jetson|tegra|orin)\b/i.test(q)) return 'Tegra';
  if (/tilelang|\bT\.(?:gemm|pipelined|kernel|alloc_|prim_func|tensor|copy|ceildiv)/i.test(q)) return 'TileLang';
  if (/triton|\btl\.|num_warps|\bsoftmax\b/i.test(q)) return 'Triton';
  return '';
}
function makeIndex(rows,common={}) {
  const freq=new Map();
  const docs=rows.map(d=>{
    const title=fold(d.id+' '+d.title+' '+d.topic);
    const body=fold(d.body), shared=fold(common[d.common]||'');
    const strong=terms(title), mid=terms(body), any=new Set([...strong,...mid,...terms(shared)]);
    for(const t of any)freq.set(t,(freq.get(t)||0)+1);
    return {d,title,body,shared,strong,mid,any};
  });
  return function rank(text,limit,scope='') {
    const q=fold(text), keys=[...terms(q)].slice(0,128);
    if (!q) return [];
    const found=[];
    for (const doc of docs) {
      const {d,title,body,shared,strong,mid,any}=doc;
      if (scope && scope!==d.topic) continue;
      let score=0, matches=0;
      if (fold(d.id)===q) score=10000;
      if (title.includes(q)) score+=42;
      if (body.includes(q)) score+=20;
      if (shared.includes(q)) score+=8;
      for (const k of keys) {
        if (!any.has(k)) continue;
        const idf=Math.log(1+(docs.length+1)/(freq.get(k)+0.5));
        const boost=/^\d/.test(k)?0.25:k.length>6?1.55:1;
        score+=idf*boost*(strong.has(k)?2.8:mid.has(k)?1:0.4);
        matches++;
      }
      if (score>0) found.push({d,score:score*(1+Math.min(matches,8)*0.04)});
    }
    return found.sort((a,b)=>b.score-a.score).slice(0,limit);
  };
}
let cardRank, testRank, archive;
function cards(text,limit=3,manual=false) {
  const scope=subject(text);
  cardRank ||= makeIndex(notes);
  const list=cardRank(text,limit,scope);
  if (scope && !list.length) return notes.filter(d=>d.topic===scope).slice(0,1);
  return list.filter(m=>manual||scope||m.score>6).map(m=>m.d);
}
function papers(text) {
  if (require('./settings.cjs').blind) return '盲测已关闭查题。';
  const q=text.trim();
  if(!q) return '输入“查题 关键词”或“查题 编号”。例如“查题 SIMT 栈”“查题 f25-29”“查题 T300”。';
  archive ||= require('./archive.json');
  testRank ||= makeIndex(archive.rows,archive.common);
  const key=fold(q).replace(/^202([345])\s*(?:年|秋季|秋)?\s*期末\s*第?\s*([\d.]+)\s*题?$/,(_,yr,id)=>'f2'+yr+'-'+id.replace(/\./g,'-'));
  const direct=archive.rows.find(d=>fold(d.id)===key);
  if (direct) {
    const d=direct;
    return ['**'+d.id+'　'+d.topic+'**　'+d.title,archive.common[d.common]||'',d.body,d.answer,
      '原资料摘录，推算和讲评可能不一致。请按题设复核。'].filter(Boolean).join('\n\n');
  }
  const controversial=/需辨析|争议题/.test(q);
  const hits=controversial?archive.rows.filter(d=>d.answer.includes('需辨析')).filter(d=>!/\d{4}/.test(q)||q.includes(d.topic.slice(0,4))).slice(0,20):
    testRank(q,8).map(r=>r.d);
  if(!hits.length) return '未找到相关题目。可试用英文 API 名、中文概念或原题号。';
  return ['按“查题 编号”查看题组材料、题干与原讲评。',...hits.map(d=>
    '**'+d.id+'**　'+d.topic+' · '+d.title+(d.answer.includes('需辨析')?'　⚠ 需辨析':'')+
    '\n'+d.body.replace(/\x60{3}\w*/g,'').replace(/\s+/g,' ').trim().slice(0,88))].join('\n\n');
}
module.exports={cards,papers,subject,terms};
