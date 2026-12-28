'use strict';
const { D, LEX, Retriever } = require('./retrieval.cjs');
const { Engine, chooseComputation } = require('./formulas.cjs');
function evaluate(expression) {
  const raw = String(expression)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '')
    .replace(/\*\*/g, '^');
  if (!raw.length || raw.length > 256) throw Error('限 256 字符');
  const t = raw.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z]+\d*|[-+*/%^(),]/g) || [];
  if (t.join('') !== raw) throw Error('算式有非法字符');
  let i = 0;
  const eat = (a) => {
    if (t[i] !== a) throw Error('算式格式不正确');
    i++;
  };
  const ops = {
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    sqrt: Math.sqrt,
    abs: Math.abs,
    min: Math.min,
    max: Math.max,
    log2: Math.log2,
    pow: Math.pow,
  };
  function num() {
    let a = t[i++];
    if (a === '(') {
      let n = sum();
      eat(')');
      return n;
    }
    if (Object.hasOwn(ops, a)) {
      eat('(');
      let x = [sum()];
      while (t[i] === ',') {
        i++;
        x.push(sum());
      }
      eat(')');
      if (a === 'pow' ? x.length !== 2 : !['min', 'max'].includes(a) && x.length !== 1)
        throw Error('参数个数错误');
      return ops[a](...x);
    }
    if (!Number.isFinite(Number(a))) throw Error('请使用纯数字算式');
    return +a;
  }
  function power() {
    if (['-', '+'].includes(t[i])) return (t[i++] === '-' ? -1 : 1) * power();
    let n = num();
    if (t[i] === '^') {
      i++;
      n = n ** power();
    }
    return n;
  }
  function mul() {
    let n = power();
    while (['*', '/', '%'].includes(t[i])) {
      let op = t[i++],
        b = power();
      n = op === '*' ? n * b : op === '/' ? n / b : n % b;
    }
    return n;
  }
  function sum() {
    let n = mul();
    while (t[i] === '+' || t[i] === '-') {
      let op = t[i++],
        b = mul();
      n = op === '+' ? n + b : n - b;
    }
    return n;
  }
  let result = sum();
  if (i !== t.length || !Number.isFinite(result)) throw Error('无有效数值');
  return result;
}
const clean = (s) => s.replace(/\s+/g, ' ').trim(),
  page = (i) => String(Math.floor(i / 2) + 1) + (i % 2 ? '下' : '上');
const formulae = [
  [
    /occupancy|驻留|占用率|simt core|max\w* threads per/i,
    '驻留块数=min(块数上限, floor(线程上限/块线程数), floor(共享容量/块共享需求), floor(寄存器容量/块寄存器需求))，忽略未给的限制。理论占用率=活跃束数/最大束数。',
  ],
  [
    /image|picture|线程束|warps?|网格|block size|grid size|vector addition/i,
    '一维块数=ceil(N/B)，二维各轴分别向上取整后相乘。每块发射 ceil(块内线程数/束宽) 个束，线程索引 x 先变化。整束同进同退无发散。',
  ],
  [
    /convol|halo|卷积|mask (width|size|of)|ghost (?:cells|elements)/i,
    '居中同长卷积，步幅为1，奇数核 m=2r+1。含补零的输入长 n+2r。计零乘法数 nm，跳过越界时为 nm−r(r+1)，各维独立相乘。输出块边长 O 对应输入边长 O+m−1，平均复用=(O×m/(O+m−1))^维数。',
  ],
  [
    /bank conflict|访存合并|coalesc|banking|存储体/i,
    '同一束同一条访存指令，bank=floor(字节地址/体宽) mod 体数。同字读取可广播。全局合并访问看相邻通道地址是否相邻。行主序偏移=行×列数+列。',
  ],
  [
    /transaction|bw\b|bandwidth|throughput|burst|带宽|吞吐量/i,
    '理论带宽(GB/s)=时钟(MHz)×每周期传输次数×位宽/8/1000，有效带宽=读写总字节数/时间。每束有效数据量=活跃通道数×元素字节数，物理突发另计。',
  ],
  [
    /tiled?|分块矩阵乘|matrix multiplication/i,
    '边长 N 的方阵，宽 T 的方形分块，每块沿归约维循环 ceil(N/T) 轮。每个输入分块每轮协作读入一次，在块内复用。',
  ],
  [
    /utilization|利用率|active mask|reconvergen|simt stack/i,
    'SIMD 利用率=各发射指令活跃通道数之和/(发射束指令数×束宽)。真分支掩码=父掩码 AND 谓词，假分支掩码=父掩码 AND 谓词取反。',
  ],
  [
    /roofline|tflop|gflop|flops?|算术强度/i,
    '算术强度=运算次数/传输字节数，性能上界=min(峰值算力,带宽×算术强度)。',
  ],
  [
    /sizeof|allocate|分配|bytes|字节|memory size/i,
    '数组所占字节数=各维长度之积×sizeof(元素类型)，1 KiB=1024 B，1 MiB=1024 KiB，1 B=8 bit。',
  ],
];
function priorMath(q, x) {
  let calc = [];
  if (!/\d/.test(x.stem) || q.length > 5000) return calc;
  try {
    const r = chooseComputation(x);
    if (r && !r.missing && r.steps?.length)
      calc.push({ engine: r.kind, detail: clean(r.steps.join(' ')).slice(0, 300), inputs: r.vars });
  } catch {}
  let opts = Object.values(x.opts || {}).map((a) => clean(a).replace(/\x60/g, ''));
  if (opts.length >= 2 && opts.some((s) => s.length > 1 && /\d\s*[-+*/^%×]\s*\d/.test(s))) {
    let values = opts
      .filter((s) => s.length <= 100 && /\d/.test(s))
      .map((s) => [s, Engine.numeric(s)])
      .filter((a) => Number.isFinite(a[1]));
    if (values.length >= 2)
      calc.push({
        engine: 'numeric',
        detail: values.map(([s, x]) => s + ' = ' + Number(x.toPrecision(8))).join('，'),
      });
  }
  return calc;
}
const Library=require('./library.cjs');
const Notes=require('./boost-notes.cjs');
const Paper=require('./paper.cjs');
function codeTerms(q) {
  const api=q.match(/(?:\b(?:cuda|cuBLAS|cufft|cudnn|hip|roc|__|atomic|threadIdx|blockIdx|blockDim|gridDim|tl\.|T\.|wmma::|AscendC::)[a-zA-Z0-9_.:]+|\b[A-Za-z_]\w{2,}(?=\s*(?:\(|<\w+>)))/gi)||[];
  return [...new Set(api)].slice(-16).join(' ');
}
async function lookup(text,signal,auto=true) {
  const x=Engine.split(text), p=Paper.split(text);
  const stem=clean(p.stem||text);
  const focus=clean(p.prompt.replace(/\x60{3}[^]*?\x60{3}/g,' '))||stem;
  const apis=codeTerms(p.stem||text);
  const options=Object.values(p.opts).map(v=>clean(v).slice(0,70)).join(' ');
  // Put the actual question and API names first within the embedding limit.
  const query=clean([focus.slice(-130),apis.slice(0,84),focus.length>130?focus.slice(0,80):'',
    options.slice(0,190)].join(' ')).slice(0,500);
  // A distractor can supply search terms but cannot turn off lecture retrieval.
  const topic=clean([focus.slice(-220),apis,stem.slice(0,400)].join(' '));
  const scope=Library.subject(topic);
  const specialist=!!scope;
  const cards=Library.cards(topic,specialist?2:1,!auto);
  const note=Notes.find(p);
  const hits=await Retriever.get({stem:query,raw:query,opts:{}},signal,{generate:true,focus:topic});
  signal?.throwIfAborted();
  const gloss = LEX.filter(
    ([zh, en]) =>
      en?.length >= 3 &&
      (topic.toLowerCase().includes(en.toLowerCase()) || (zh?.length >= 2 && topic.includes(zh))),
  )
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5);
  const dataArray=require('./tensor.cjs').relevant(p.stem);
  const facts = (dataArray?[]:formulae)
    .filter(([re]) => re.test(stem))
    .slice(0, 4)
    .map((row) => row[1]);
  const refs = hits.refs.slice(0, 3).map((i) => {
    const [heading] = Retriever.textFor(i);
    const snippet=clean(Retriever.excerpt(i,query));
    const en = D[i][1].map((row) => row[0]).join(' ');
    const code = (en.match(/(?:cuda\w+\s*\([^)]{2,140}\)|\b\w+\s*\[[^\]]+\]\s*=\s*[^;]{1,80};)/g) || [])
      .slice(0, 2)
      .join(' ');
    return {
      id: i,
      page: page(i),
      title: heading,
      excerpt: (snippet+(code&&!snippet.includes(code)?' '+code:'')).slice(0,390),
    };
  });
  const compatible=!p.broken && !p.negative && !Paper.bitMask(p) && p.mode!=='multi' &&
    !/【公共条件】|每(?:个)?(?:线程)?块|个\s*warp\b/i.test(text) &&
    Object.keys(x.opts).join('')===p.keys.join('') && !specialist;
  const math=auto && compatible && !dataArray ? priorMath(text,x) : [];
  const guide=hits.context.split('\n\n').filter(s=>s.startsWith('复习要点。')).join(' ').slice(0,190);
  const context=[
    note?'['+note.topic+' · '+note.title+'] '+note.body:'',
    math.length?'试算，仅在输入和所求量都相符时采用。\n'+math.map(d=>d.detail).join('\n'):'',
    ...facts.slice(0,specialist?1:3),
    ...refs.slice(0,1).map(r=>'讲义'+r.page+'　'+r.title+'。'+r.excerpt),
    ...cards.map(d=>'['+d.topic+' · '+d.title+'] '+d.body.replace(/\x60{3}\w*/g,'').slice(0,specialist?450:320)),
    !specialist && gloss.length ? gloss.map(s=>s.join('=')).join('，'):'',
    guide,
    ...refs.slice(1).map(r=>'讲义'+r.page+'　'+r.title+'。'+r.excerpt)
  ].filter(Boolean).join('\n').slice(0,2350);
  return {context,dense:hits.dense,gloss,refs,guide,facts,math,cards:note?[note,...cards]:cards,note:note?.id};
}
async function find(text,signal) {
  const data=await lookup(text,signal,false);
  const parts=[
    ...data.cards.map(d=>'**'+d.topic+' · '+d.title+'**　'+d.id+'\n\n'+d.body),
    ...data.refs.map(r=>'**讲义 '+r.page+'**　'+r.title+'\n\n'+r.excerpt),
    ...data.facts
  ];
  return parts.join('\n\n---\n\n') || '本机资料未找到对应条目。可换用中英文术语、函数名或讲义页码。';
}
// The second pass is lexical only. It cannot request embeddings, answers or old exams.
async function evidence(prompt,option,signal) {
  signal.throwIfAborted();
  const focus=clean(option).slice(0,240);
  const exact=Notes.option(prompt,focus);
  if(exact)return {text:exact.body,sources:[exact.title]};
  const query=focus+' '+clean(prompt).slice(-130);
  const names=Retriever.identifiers(focus);
  const match=text=>names.length?Retriever.identifiers(text).some(w=>names.includes(w)):
    [...Library.terms(focus)].some(k=>k.length>=2&&!/^\d+$/.test(k)&&text.toLowerCase().includes(k));
  const hits=await Retriever.get({stem:query,opts:{}},signal,{generate:false,focus});
  signal.throwIfAborted();
  const excerpts=[],sources=[];
  for(const id of hits.refs){
    const snippet=clean(Retriever.excerpt(id,focus,248));
    if(!match(snippet))continue;
    const label='讲义 '+page(id);
    excerpts.push(label+'　'+snippet);sources.push(label);
    break;
  }
  const specialist=Library.subject(query);
  if(!excerpts.length||specialist){
    for(const card of Library.cards(query,3,false)){
      const piece=clean(card.title+' '+card.body.replace(/\x60{3}\w*/g,'')).slice(0,315);
      if(!match(piece))continue;
      const label=card.topic+' · '+card.id;
      excerpts.push(label+'　'+piece);sources.push(label);
      break;
    }
  }
  return {text:excerpts.join('\n').slice(0,420),sources};
}
module.exports={lookup,evaluate,find,evidence};
