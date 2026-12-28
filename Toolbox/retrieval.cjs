'use strict';
const { D, T, G, N, LEX } = require('./course.json');
const norm = (s) =>
    String(s)
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\u3400-\u9fffa-z\d_]+/g, ' ')
      .trim(),
  han = (s) => /[\u3400-\u9fff]/.test(s);
const E = D.map((d) => d[1].map((r) => r[0]).join(' ')),
  C = D.map((d) => d[2] + ' ' + d[1].map((r) => r[1]).join(' '));
const terms = [
  ['线程束', 'warp', 'warps'],
  ['线程块', 'thread block', 'blockdim'],
  ['流式多处理器', 'sm'],
  ['核函数', 'kernel'],
  ['共享内存', 'shared memory', '共享存储器'],
  ['全局内存', 'global memory', '全局存储器'],
  ['bank conflict', '存储体冲突', '银行冲突', 'bank冲突', 'bank 冲突'],
  ['合并访存', '访存合并', '合并访问', 'coalescing', 'coalesced'],
  ['发散', '分歧', 'divergence'],
  ['重汇合', '收敛', 'reconvergence'],
  ['pinning', 'pinned', '锁页', '页锁定'],
  ['寄存器堆', 'register file', '寄存器文件'],
  ['记分板', 'scoreboard'],
  ['仿射', 'affine'],
  ['分块', 'tiling', 'tile'],
  ['矩阵乘法', '矩阵乘', 'matmul', 'gemm'],
  ['同步', 'syncthreads', '__syncthreads', '屏障', 'barrier'],
  ['卷积', 'convolution'],
  ['浮点', 'floating point'],
  ['统一内存', 'unified memory'],
  ['流', 'stream'],
  ['访存', 'memory access'],
  ['占用率', 'occupancy', '驻留'],
  ['压缩', 'compaction'],
  ['行缓冲', 'row buffer'],
  ['写回', 'write back'],
  ['死锁', 'deadlock'],
  ['归约', '规约', 'reduction'],
  ['缓存', 'cache', '高速缓存'],
  ['多卡', '多gpu', '多 gpu'],
  ['掩码', 'mask'],
  ['同步', 'synchronization'],
  ['异步', 'asynchronous'],
  ['预取', 'prefetch'],
  ['操作数收集器', 'operand collector'],
  ['直接后支配', 'post dominator'],
  ['胖二进制','胖二进制文件','复合二进制','fat binary','fatbin'],
  ['流多处理机','流式多处理器','流多处理器','streaming multiprocessor'],
  ['页锁存储区','锁页存储器','固定页内存','页锁定内存','pinned memory','page locked memory'],
  ['可分页内存','pageable memory'],
  ['异步复制','异步拷贝','异步传输','asynchronous copy','cudamemcpyasync'],
  ['设备同步','设备级同步','cudadevicesynchronize'],
  ['流同步','流内同步','cudastreamsynchronize'],
  ['编译驱动','cuda编译器','英伟达编译器','nvcc'],
  ['机器指令','目标机器码','反汇编','sass'],
  ['线程束调度','束调度器','warp scheduler'],
  ['控制分歧','控制流发散','控制流分歧','control divergence','branch divergence'],
  ['张量核心','张量核','tensor core'],
  ['页迁移','按需迁移','page migration'],
  ['双缓存','双缓冲','double buffer','double buffering'],
  ['程序实例编号','程序编号','program id','program ids','program_id'],
  ['分组映射','成组排序','分组排序','grouped ordering'],
  ['融合式归一化','融合softmax','fused softmax'],
  ['数据竞争','竞争条件','race condition','data race'],
  ['线程束数量','束数量','num_warps'],
];
const bytes = require('node:fs').readFileSync(require('node:path').join(__dirname, 'slides.i8'));
const vec = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
if (vec.length !== (D.length + G.length) * 512) throw new Error('Invalid course vector dimensions');
let vecCfg = null;
const Retriever = (() => {
  let inv, dl, docs, avg;
  const cross = terms.concat([
    ['访存合并', '合并访存', 'coalesce', 'coalesced access'],
    ['写后读', 'raw', 'read after write'],
    ['交错', 'interleaved'],
    ['访问冲突', '存储体冲突', 'bank conflict'],
    ['锁页内存', '页锁定内存', 'pinned memory', 'page locked'],
    ['并行度', 'parallelism'],
    ['常量缓存', 'constant memory', '常量存储器', '常量内存'],
    ['延迟隐藏', '隐藏延迟', 'latency hiding', 'hide latency'],
    ['线程块', 'blockdim', 'blocks'],
    ['流水线', 'pipeline', 'pipelining'],
    ['统一寻址', 'uva', 'unified virtual addressing'],
    ['算术强度', '运算强度', 'arithmetic intensity', 'roofline'],
    ['寄存器', 'registers'],
    ['通道', 'lane', 'lanes'],
    ['分支', 'branch', 'branches'],
    ['异步', 'async', 'asynchronous'],
    ['核函数', '内核', 'kernel', 'kernels'],
    ['吞吐量', 'throughput'],
    ['延迟', '延时', 'latency'],
    ['溢出', 'spilling', 'spill'],
    ['起始地址', 'base address'],
    ['内存屏障', 'memory fence', 'threadfence'],
    ['掩模', 'mask', '掩膜'],
    ['分配', 'allocation', 'malloc'],
    ['依赖', 'dependency', '相关性'],
  ]);
  const skip = new Set(
    'how in on of with or if the that for this an as define is are why to and be have has it each per by than from what into would which using use many one more we at a for answer among can will when then does do all 是什么 什么 多少 可以 怎样 为什么 怎么 如何 一个 哪个 下列 以下 问题 其中 哪些 用于 需要 解释 区别 请问 影响 能够 是否 进行 之间 计算 说法 正确 错误 个数 给出 下面 答案 选项 条件 请用 请解 分析'.split(
      ' ',
    ),
  );
  function parts(t) {
    let m = norm(t).match(/[a-z_][a-z0-9_]*|\d+|[\u3400-\u9fff]+/g) || [],
      a = [];
    for (let w of m) {
      if (han(w)) {
        for (let i = 0; i < w.length - 1; i++) a.push(w.slice(i, i + 2));
      } else if (w.length >= 2 && w.length <= 80) {
        a.push(w);
        if (w.length >= 5 && w.endsWith('s')) a.push(w.slice(0, -1));
        if (w.includes('_')) a.push(...w.split('_').filter((x) => x.length >= 3));
      }
    }
    return a.filter((k) => !skip.has(k));
  }
  const textFor = (i) => {
    const [k, p, o] = D[i],
      translated = p.map((z) => z[1]).join(' ').trim(),
      n = N.find((t) => t[0] === i),
      snippet = translated.length ? translated : o || E[i];
    return [
      T[k][2],
      (n ? '核对说明。' + n[4] + ' ' : '') +
        snippet +
        (translated.length < 70 && o && o !== snippet ? ' ' + o : ''),
    ];
  };
  // Only use whole identifiers, never prefixes such as cudaMemcpy in cudaMemcpyAsync.
  function identifiers(q){
    const tokens=String(q).toLowerCase().match(/[a-z_][a-z_0-9]*/g)||[];
    return [...new Set(tokens.filter(t=>
      /^(?:cuda[a-z]\w{3,}|__\w{4,}|threadidx|blockidx|blockdim|griddim|num_warps|num_stages|nvcc|ptxas|sass|cublas\w+|cufft\w+|atomic\w+|cuobjdump)$/.test(t)
    ))].slice(0,8);
  }
  function excerpt(i,query,max=240){
    const ids=identifiers(query);
    const words=norm(query).split(' ');
    const keys=[...new Set(ids.concat(words.filter(w=>/^[a-z_]\w{3,}$/.test(w))))];
    const narrow=terms.filter(t=>t.some(w=>w.length>=3&&han(w)&&query.includes(w)));
    for(const row of narrow)keys.push(...row.filter(w=>!han(w)&&w.length>=4));
    const note=N.find(t=>t[0]===i);
    const raw=textFor(i)[1];
    if(!keys.length)return raw.slice(0,max);
    let best=null;
    for(const row of D[i][1]){
      for(const j of [1,0]){
        const body=String(row[j]||'').replace(/\s+/g,' ').trim();
        const lower=body.toLowerCase();
        let rank=j,at=-1,peak=0;
        for(const k of keys){
          let pos=lower.indexOf(k);
          while(pos>=0&&(/[a-z0-9_]/.test(lower[pos-1]||'')||/[a-z0-9_]/.test(lower[pos+k.length]||'')))
            pos=lower.indexOf(k,pos+1);
          if(pos<0)continue;
          const score=ids.includes(k)?100:k.length;
          rank+=score;
          if(score>peak){at=pos;peak=score;}
        }
        if(at>=0&&(!best||best.rank<rank))best={body,at,rank,j,row};
      }
    }
    if(!best)return raw.slice(0,max);
    const intro=note?'核对说明。'+String(note[4]).slice(0,60)+'。':'';
    const room=max-intro.length-2;
    const start=Math.max(0,Math.min(best.body.length-room,best.at-Math.floor(room/3)));
    const body=best.body.slice(start,start+room);
    const extra=!best.j&&best.row[1]&&body.length<room-25?' '+best.row[1]:'';
    return (intro+(start?'…':'')+body+(start+room<best.body.length?'…':'')+extra).slice(0,max);
  }
  function init() {
    docs = [
      ...D.map((d, i) => T[d[0]][2] + ' ' + C[i] + ' ' + E[i]),
      ...G.map((g) => g.slice(0, 2).join(' ') + ' ' + g.slice(3).join(' ')),
    ];
    inv = new Map();
    dl = docs.map((d, i) => {
      let pt = parts(d),
        freq = new Map();
      for (let a of pt) freq.set(a, (freq.get(a) || 0) + 1);
      for (let [k, c] of freq) {
        if (!inv.has(k)) inv.set(k, []);
        inv.get(k).push([i, c]);
      }
      return pt.length;
    });
    avg = dl.reduce((a, b) => a + b) / dl.length;
  }
  function score(q) {
    if (!inv) init();
    const cnt = new Map();
    let v = norm(q);
    const emit = (t, c) => {
      for (let k of parts(t)) cnt.set(k, Math.max(cnt.get(k) || 0, /^\d+$/.test(k) ? 0.27 : c));
    };
    emit(q, 1);
    for (let row of cross)
      if (
        row.some(
          (w) =>
            w.length > 1 &&
            (han(w)
              ? v.includes(w)
              : (' ' + v.replace(/([\u3400-\u9fff])/g, ' $1 ') + ' ').includes(' ' + w + ' ')),
        )
      )
        row.forEach((w) => emit(w, 0.55));
    let point = new Float32Array(docs.length),
      n = docs.length;
    for (let [k, c] of cnt) {
      let list = inv.get(k);
      if (!list) continue;
      let idf = Math.log(1 + (n - list.length + 0.5) / (list.length + 0.5));
      for (let [i, tf] of list)
        point[i] += (c * idf * (tf * 2.35)) / (tf + 1.35 * (0.35 + (0.65 * dl[i]) / avg));
    }
    return point;
  }
  async function embedIntent(q, signal) {
    if (!vecCfg) return null;
    try {
      let t = AbortSignal.timeout(3500),
        signal2 = signal ? AbortSignal.any([t, signal]) : t;
      let res = await fetch('http://127.0.0.1:' + vecCfg.v + '/v1/embeddings', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + vecCfg.s, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: [q.slice(0, 218)],
          model: 'bge-small-zh-v1.5',
          encoding_format: 'float',
        }),
        signal: signal2,
        cache: 'no-store',
        redirect: 'error',
      });
      if (!res.ok) return null;
      let a = (await res.json()).data?.[0]?.embedding;
      if (!Array.isArray(a)||a.length!==512||!a.every(Number.isFinite)||!Math.hypot(...a)) return null;
      return a;
    } catch {
      return null;
    }
  }
  async function semantic(q, signal) {
    try {
      const a=await embedIntent(q,signal);
      if(!a)return null;
      const rows = vec.length / 512,
        sc = new Float32Array(rows),
        len = Math.hypot(...a);
      for (let i = 0; i < rows; i++) {
        let dot = 0,
          mag = 0;
        for (let j = 0; j < 512; j++) {
          let w = vec[i * 512 + j];
          dot += w * a[j];
          mag += w * w;
        }
        sc[i] = dot / Math.sqrt(mag) / len;
      }
      return sc;
    } catch {
      return null;
    }
  }
  async function get(x, signal, opt = {}) {
    const q = x.stem || x.raw,
      query = q + (q.length < 36 ? ' ' + Object.values(x.opts).join(' ').slice(0, 130) : '');
    let v = opt.generate ? semantic(query, signal) : null,
      h = score(query),
      dense = await v;
    const select = (offset, n, max) => {
      const list = Array.from({ length: n }, (_, i) => i + offset).filter(
        (i) => h[i] > 0 || (dense?.[i] || 0) > 0.55,
      );
      let lex = list.slice().sort((a, b) => h[b] - h[a]),
        rg = new Map(lex.map((u, i) => [u, i]));
      let vs = dense ? list.slice().sort((a, b) => dense[b] - dense[a]) : [],
        rv = new Map(vs.map((u, i) => [u, i]));
      const hi = h[lex[0]] || 1;
      const weigh = (i) =>
        (h[i] > 0 ? 1 / (6 + rg.get(i)) + (0.115 * h[i]) / hi : 0) +
        (dense && dense[i] > 0.5 ? (han(query) ? 1.48 : 0.78) / (6 + rv.get(i)) : 0);
      return list
        .sort((a, b) => weigh(b) - weigh(a))
        .slice(0, max)
        .map((i) => ({ id: i - offset, lex: h[i], sim: dense?.[i] || 0 }));
    };
    const found = select(0, D.length, 7),
      guide = select(D.length, G.length, 1)[0];
    let refs = [],
      push = (i) => {
        if (i >= 0 && i < D.length && !refs.includes(i)) refs.push(i);
      };
    for (let m of q.matchAll(/第\s*(\d+)\s*页\s*([上下ab]?)/gi))
      push((Number(m[1]) - 1) * 2 + Number(/下|b/i.test(m[2])));
    let fixed = opt.pages || [];
    let first = fixed.slice().sort((a, b) => h[b] - h[a]);

    if (opt.kind === 'grid' && /发散|diverg/.test(q)) push(278);
    if (opt.kind === 'occ') push(203);
    if (fixed.length) first.slice(0, 2).forEach(push);
    // Explicitly requested pages win. Reserve up to two slots for exact names,
    // using lexical relevance only to order pages containing that same name.
    const reserved=new Set();
    for(const key of identifiers(opt.focus??q)){
      const pages=(inv.get(key)||[]).map(([i])=>i).filter(i=>i<D.length&&
        (E[i]+' '+C[i]).toLowerCase().match(/[a-z_][a-z_0-9]*/g)?.includes(key));
      if(!pages.length)continue;
      const id=pages.sort((a,b)=>h[b]-h[a])[0];
      reserved.add(id);push(id);
      if(reserved.size===2)break;
    }
    found
      .filter((t) => t.lex > 1.8 || t.sim > 0.62)
      .slice(0, fixed.length ? 2 : 4)
      .forEach((t) => push(t.id));
    first.forEach(push);
    if (!refs.length && guide?.lex > 5) G[guide.id][2].slice(0, 2).forEach(push);
    refs = refs.slice(0, 5);
    let notes = [];
    if (guide && (guide.lex >= 7 || guide.sim > 0.72)) {
      let g = G[guide.id];
      notes.push('复习要点。' + g[0] + '。' + g[3] + ' ' + g[4]);
    }
    for (let i of refs.slice(0, 4)) {
      let [heading, t] = textFor(i);
      notes.push('讲义片段。' + heading + '。' + t.slice(0, 300));
    }
    return { refs, dense: !!dense, context: notes.join('\n\n').slice(0, 1500) };
  }
  return { get, textFor, excerpt, identifiers, embedIntent };
})();

module.exports = {
  embedIntent:Retriever.embedIntent,
  D,
  LEX,
  Retriever,
  configure: (v) => {
    vecCfg = v;
  },
};
