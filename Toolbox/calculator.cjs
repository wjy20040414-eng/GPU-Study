/* Offline, deterministic CUDA calculations. Public interface solve(text) returns null if not supported. */
'use strict';

const int = (n) => Number.isSafeInteger(n) && n >= 0,
  pos = (n) => int(n) && n > 0;
const norm = (s) =>
  String(s)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')
    .replace(/[×✕]/g, 'x')
    .replace(/[−–]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
const num = (s, ...res) => {
  for (const exp of res) {
    let a = s.match(exp);
    if (a) return +a[1];
  }
  return null;
};
const fmt = (n) => String(Math.round(n * 1e6) / 1e6);
const Paper=require('./paper.cjs');
const Units=require('./units.cjs');
function read(raw) {
  if (typeof raw !== 'string' || raw.length > 7500 || !raw.trim()) return null;
  const p=Paper.split(raw);
  if (p.broken) return null;
  const stem=norm(p.stem);
  const last=norm(p.prompt).split(/(?=what |how many |which |find the |calculate the |求出|求该|问题[:：])/).at(-1);
  return {stem,options:p.opts,multi:p.mode==='multi',mode:p.mode,last,negative:p.negative};
}
function numeric(s) {
  const m = norm(s).match(
    /^([-+]?\d+(?:\.\d+)?)\s*(%|(?:ki|mi|k|m)?(?:b|bytes?)|个|倍|路|次|blocks?|threads?|warps?|elements?|floats?|sectors?|pixels?|loads?|字节|线程束|线程块|线程|扇区|[- ]?way(?: conflict)?)?\.?$/,
  );
  return m ? { n: +m[1], unit: m[2] || '' } : null;
}
function result(x, kind, v, why, unit = '', trace = null) {
  if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER || x.multi) return null;
  let keys = Object.keys(x.options),
    choice = '',
    value = fmt(v);
  if (keys.length) {
    const m=Units.match(x.options, String(v)+unit, Units.approximate.test(x.last));
    if (!m?.key) return null;
    choice=m.key;
    if (m.rounded) why+=' 按选项精度四舍五入。';
  }
  return {
    kind,
    value,
    unit,
    choice,
    why,
    trace,
    reply: (choice || value + unit) + '\n' + (choice ? value + unit + '。' : '') + why,
  };
}
function pick(x, kind, ks, why) {
  if (!ks.length || (!x.multi && ks.length !== 1)) return null;
  const choice = ks.join('');
  return { kind, choice, value: '', unit: '', why, reply: choice + '\n' + why };
}
function resources({ threads, blocks, warps, shared, perBlock, regs, perThread, t, warp = 32 }) {
  if (
    !pos(t) ||
    !pos(warp) ||
    !pos(threads) ||
    !pos(blocks) ||
    threads > 1e7 ||
    blocks > 1e6 ||
    warp > 1024 ||
    t > 1e6
  )
    return null;
  const wt = Math.ceil(t / warp),
    maxw = warps ?? Math.floor(threads / warp);
  if (!pos(maxw) || !int(t * (perThread ?? 0))) return null;
  const limits = { 块数: blocks, 线程: Math.floor(threads / t), 线程束: Math.floor(maxw / wt) };
  if (perThread) {
    if (!pos(regs)) return null;
    limits['寄存器'] = Math.floor(regs / (t * perThread));
  }
  if (perBlock) {
    if (!pos(shared)) return null;
    limits['共享内存'] = Math.floor(shared / perBlock);
  }
  const n = Math.min(...Object.values(limits));
  return { limits, n, occupied: ((n * wt) / maxw) * 100, warps: n * wt, total: n * t, used: n * (perBlock ?? 0) };
}
function bytes(s, re) {
  let m = s.match(re);
  if (!m) return null;
  return +m[1] * (m[2]?.startsWith('k') ? 1024 : m[2]?.startsWith('m') ? 1048576 : 1);
}
function occ(x) {
  let { stem: s, last: q, options } = x;
  if (
    !/(\bsm\b|multiprocessor|每个?\s*sm|simt core)/.test(s) ||
    !/occupancy|residen|concurrent|host up to|simultaneous|驻留|占用率/.test(s)
  )
    return null;
  if (
    /round up|allocation unit|round(?:ed|ing) (?:up|to)|分配粒度为|granularity of|dynamic plus|(?:additional|extra|static plus) .{0,15}shared|shared.{0,12}per thread|每线程.{0,14}共享内存/.test(
      s,
    )
  )
    return null;
  // A per-block or per-warp count cannot fill an SM capacity slot.
  const capacity=s
    .replace(/每(?:个)?(?:线程块|块|线程束|束|warp|thread block)\s*(?:中|内)?(?:含有|包含|含|有|为|使用|占用|需要|=|:)?\s*\d+\s*(?:个\s*)?(?:线程(?!块|束)|threads?|warps?|线程束)/g,' ')
    .replace(/每(?:个)?线程\s*(?:使用|需要|占用)?\s*\d+\s*个?寄存器/g,' ')
    .replace(/每(?:个)?(?:线程)?块\s*(?:使用|需要|占用)?\s*\d+\s*(?:kib|kb|mib|mb|b|字节)\s*共享内存/g,' ');
  let threads = num(
      capacity,
      /(\d+)\s*(?:resident |active |simultaneous )?threads(?!\s*(?:per |\/)(?:the )?block)/,
      /(\d+)\s*个?\s*(?:驻留)?线程(?!块|束)/,
      /max(?:imum)? threads per sm\s*(?:=|:|is)\s*(\d+)/,
    ),
    blocks = num(
      s,
      /(\d+)\s*(?:resident |active |concurrent )?(?:thread )?blocks(?!\s*per grid)/,
      /(\d+)\s*个?\s*(?:常驻|驻留)?(?:线程)?块(?!大小)/,
      /max(?:imum)? blocks per sm\s*(?:=|:|is)\s*(\d+)/,
    ),
    t = num(
      s,
      /(\d+)\s*threads?\s*(?:per|\/)\s*(?:thread )?block/,
      /block size(?: of| is|=|:)?\s*(\d+)/,
      /每(?:个)?(?:线程)?块\s*(?:内|中)?(?:含有|含|有|使用|包含|为|=|:)?\s*(\d+)\s*个?\s*线程(?!束|块)/,
      /线程块大小(?:为|是|=|:)?\s*(\d+)(?!\d|\s*x)/,
    ),
    warp = num(s,/warp\s*(?:大小|宽度|size|width)\s*(?:为|是|is|of|:|=)?\s*(\d+)/,/每(?:个)?(?:线程束|束|warp)\s*(?:包含|含|有)?\s*(\d+)/) ?? 32,
    warps = num(capacity,/(\d+)\s*个?\s*(?:(?:resident|active)\s+|驻留)?(?:warps?\b|线程束)(?!\s*(?:per|\/)\s*block)/),
    regs = num(capacity, /(\d+)\s*(?:32-bit )?registers(?!\s*(?:per|\/)\s*thread)/, /(\d+)\s*个?寄存器/),
    perThread = num(
      s,
      /(\d+)\s*(?:32-bit )?registers?\s*(?:per|\/)\s*thread/,
      /每(?:个)?线程(?:使用|需要|占用)?\s*(\d+)\s*个?寄存器/,
    ),
    shared = bytes(
      capacity,
      /(\d+)\s*(kib|kb|bytes?|mib|mb|b|字节)(?:\s*of)?\s*(?:shared memory|共享内存)(?!\s*(?:per|\/)\s*block)/,
    ),
    perBlock =
      bytes(
        s,
        /(\d+)\s*(kib|kb|bytes?|mib|mb|b|字节)(?:\s*of)?\s*(?:shared memory|共享内存)\s*(?:per|\/)\s*block/,
      ) ?? bytes(s, /每(?:个)?(?:线程)?块[^。.;]{0,55}?(\d+)\s*(kib|kb|bytes?|mib|mb|b|字节)\s*共享内存/);
  if (threads===null && pos(warps) && pos(warp)) threads=warps*warp;
  if (
    !pos(threads) ||
    !pos(blocks) ||
    !perThread !== !regs ||
    !shared !== !perBlock ||
    /bytes? per thread|per thread in shared|(?:registers|shared memory) per warp/.test(s)
  )
    return null;
  if (
    (!perThread && /registers? (?:per|\/) thread|每线程.{0,9}寄存器/.test(s)) ||
    (!perBlock && /shared memory (?:per|\/) block/.test(s))
  )
    return null;
  let args = { threads, blocks, warps, shared, perBlock, regs, perThread, warp };
  if (
    /(?:block sizes|块大小|线程块配置)/.test(q) &&
    /most|largest|maximum|highest|最多|最大|最高/.test(q) &&
    !/(?:except|not |不满足|不能)/.test(q)
  ) {
    let entries = Object.entries(options).map(([k, v]) => [k, numeric(norm(v).replace(/\s*(?:threads? per block|个线程|线程\/块)$/,''))?.n]);
    if (entries.length < 2 || entries.some(([, n]) => !pos(n))) return null;
    let max = num(s, /(\d+) threads per block/);
    let values = entries.map(([k, n]) => [
      k,
      max && n > max ? -1 : resources({ ...args, t: n })?.[/occupancy|占用率/.test(q) ? 'occupied' : 'total'],
    ]);
    if (values.some((r) => !Number.isFinite(r[1]))) return null;
    let best = Math.max(...values.map((r) => r[1]));
    if (best <= 0 || !/resident threads|occupancy|驻留(?:的)?线程|占用率/.test(q)) return null;
    return pick(
      x,
      '驻留配置',
      values.filter((r) => r[1] === best).map((r) => r[0]),
      '各候选的' +
        (/occupancy|占用率/.test(q) ? '占用率百分比' : '驻留线程数') +
        '为 ' +
        values.map(([k, n]) => k + ' ' + fmt(n)).join('，') +
        '。',
    );
  }
  let r = resources({ ...args, t });
  if (!r) return null;
  let explain =
    '每 SM 各项允许的块数为 ' +
    Object.entries(r.limits)
      .map(([k, n]) => k + ' ' + n)
      .join('，') +
    '，最多同时驻留 ' +
    r.n +
    ' 块。';
  const ask=q.split(/[。?;!]/).map(z=>z.trim()).filter(Boolean).at(-1)||q;
  if (
    /(?:shared memory|共享内存)/.test(ask) &&
    /bytes|字节/.test(q) &&
    perBlock &&
    /occupied|total|使用|占用|总共/.test(q)
  )
    return result(x, '驻留共享内存', r.used, explain + r.n + ' × ' + perBlock + ' B。', 'B');
  if (/occupancy|占用率/.test(ask) && !/how many|多少个|how much|几块/.test(ask))
    return result(
      x,
      '理论占用率',
      r.occupied,
      explain + '每块 ' + Math.ceil(t / warp) + ' 束，共 ' + r.warps + ' 束。占用率为 ' + r.warps + '/' + (warps ?? Math.floor(threads/warp)) + '。',
      '%',
    );
  if (/(?:maximum|how many|最多|几|上限|多少).{0,55}(?:blocks|块)/.test(ask) && !/grid|grid-wide|全设备/.test(q))
    return result(x, '驻留块数', r.n, explain);
  if (/(?:how many|maximum|最多|多少).{0,30}(?:resident threads|驻留(?:的)?线程)/.test(ask))
    return result(x, '驻留线程数', r.total, explain);
  return null;
}

function lanes({ w = 32, banks = 32, word = 4, sector = 32, step, base = 0 }) {
  if (
    ![w, banks, word, sector].every(pos) ||
    w > 1024 ||
    banks > 2048 ||
    word > sector ||
    sector % word ||
    !int(step) ||
    !int(base) ||
    !int((base + w * step) * word)
  )
    return null;
  let byBank = Array.from({ length: banks }, () => new Set()),
    sectors = new Set(),
    addresses = [];
  for (let i = 0; i < w; i++) {
    const k = base + step * i,
      bank = k % banks,
      id = Math.floor((k * word) / sector);
    byBank[bank].add(k);
    sectors.add(id);
    addresses.push([i, k, bank, id]);
  }
  return {
    degree: Math.max(...byBank.map((m) => m.size)),
    banks: byBank.filter((m) => m.size).length,
    count: sectors.size,
    addresses,
  };
}
function affine(s) {
  s = s.replace(/\s+/g, '').replace(/^\((.*)\)$/, '$1');
  const a = s.match(
    /^(?:(\d+)\+)?(?:(\d+)\*)?(?:lane(?:_?id)?|threadidx\.x|i|t|l|tid|tx|x)(?:\*(\d+))?(?:\+(\d+))?$/,
  );
  if (!a) {
    if (/^\d+$/.test(s)) return [0, +s];
    return null;
  }
  if (a[2] && a[3]) return null;
  return [+(a[2] || a[3] || 1), +(a[1] || 0) + +(a[4] || 0)];
}
function memory(x) {
  const { stem: s, last: q, options } = x;
  if (
    !/sector|bank|存储体|扇区/.test(s) ||
    /double|fp64|float[234]|64-bit|64 bit|vectorized|partial warp|masked|misaligned|bank width of 8|写入|写操作|stores?\b/.test(
      s,
    )
  )
    return null;
  const w =
    num(s, /(\d+)\s*(?:active )?lanes/, /warp (?:of |size (?:is )?)(\d+)/, /(\d+)\s*个?(?:活跃)?通道/) ?? 32;
  const banks = num(s, /(\d+)\s*(?:memory )?banks/, /(\d+)\s*个?存储体/) ?? 32;
  const sector =
    num(
      s,
      /sectors?(?: of| size(?: of| is)?| are)?\s*(\d+)\s*[- ]?bytes?/,
      /(\d+)[ -]byte sectors?/,
      /(\d+)\s*字节(?:的)?扇区/,
    ) ?? 32;
  const word = 4;
  if (!/\bfloat\b|floats|32-bit|fp32|4[- ]bytes?|4\s*字节|float32/.test(s)) return null;
  const baseArgs = { w, banks, sector, word };
  if (x.multi && /no bank conflict|conflict[- ]free|without bank conflict|无冲突|不会.*冲突/.test(s)) {
    let pairs = [];
    for (const [k, text] of Object.entries(options)) {
      let a = norm(text).match(/^\w+\[([^\[\]]+)\]$/);
      if (!a) return null;
      const idx = affine(a[1]);
      if (!idx) return null;
      let z = lanes({ ...baseArgs, step: idx[0], base: idx[1] });
      if (!z) return null;
      pairs.push([k, z.degree]);
    }
    return pick(
      x,
      '存储体冲突',
      pairs.filter(([, v]) => v === 1).map(([k]) => k),
      '逐通道枚举并合并同字广播。各选项的最大冲突度为 ' +
        pairs.map(([k, n]) => k + ' ' + n).join('，') +
        '。',
    );
  }
  let pair = null;
  if (/row[ -]major|行主序/.test(s) && /column|读.{0,4}列|\[(?:l|i|lane|tid|threadidx\.x)\]\[\d+\]/.test(s)) {
    const dims = [...s.matchAll(/(?:float|int|unsigned)\s+\w+\s*\[\s*\d+\s*\]\s*\[\s*(\d+)\s*\]/g)];
    const col = s.match(/\[\s*(?:lane|l|tid|tx|threadidx\.x|i)\s*\]\s*\[\s*(\d+)\s*\]/);
    if (dims.length === 1 && col) pair = [+dims[0][1], +col[1]];
  } else {
    const accesses = [
      ...s.matchAll(/(?:reads?|loads?|access(?:es)?|读取|访问)\s+(?:the )?\w+\s*\[([^\[\]]+)\]/g),
    ];
    if (accesses.length === 1) pair = affine(accesses[0][1]);
  }
  if (!pair) {
    let n = num(
      s,
      /(?:stride(?: of| is|:|=)?|步长(?:为|是|=)?)\s*(\d+)\s*(?:words|floats|elements|个元素|个字)/,
    );
    if (n === null) return null;
    let o = num(s, /offset(?: of| is|=)?\s*(\d+)\s*(?:words|floats|elements)/);
    if (o === null && /offset|偏移/.test(s)) return null;
    pair = [n, o ?? 0];
  }
  let r = lanes({ ...baseArgs, step: pair[0], base: pair[1] });
  if (!r) return null;
  let lead = '通道 i 读取字 ' + pair[1] + ' + ' + pair[0] + ' × i。';
  if (/sectors?|扇区/.test(q)) {
    let align = num(
      s,
      /(\d+)[- ]bytes? aligned/,
      /aligned (?:on|to) (?:a )?(\d+)[ -]bytes?/,
      /(\d+)\s*字节对齐/,
    );
    if (!align || align % sector || /bank|存储体/.test(q)) return null;
    return result(
      x,
      '全局内存扇区',
      r.count,
      lead + '按 ' + sector + ' B 分段，逐通道枚举并去重。',
      '',
      r.addresses,
    );
  }
  if (
    /conflict degree|depth of .{0,8}conflict|way bank conflict|冲突度|几路冲突|冲突倍数/.test(q) &&
    /bank|存储体/.test(s)
  )
    return result(
      x,
      '存储体冲突',
      r.degree,
      lead + '字下标对 ' + banks + ' 取余，同字广播后取每个存储体的最大不同字数。',
      '',
      r.addresses,
    );
  return null;
}
function shape({ w, h, bx, by, warp = 32 }) {
  if (![w, h, bx, by, warp].every(pos) || !int((w + bx) * (h + by) * warp) || bx * by > 32768 || warp > 1024)
    return null;
  let nx = Math.ceil(w / bx),
    ny = Math.ceil(h / by),
    b = bx * by,
    per = Math.ceil(b / warp),
    mixed = 0;
  for (const [lx, cx] of [
    [bx, nx - 1],
    [w - (nx - 1) * bx, 1],
  ])
    for (const [ly, cy] of [
      [by, ny - 1],
      [h - (ny - 1) * by, 1],
    ]) {
      if (!cx || !cy || (lx === bx && ly === by)) continue;
      for (let j = 0; j < b; j += warp) {
        let ok = 0,
          count = Math.min(warp, b - j);
        for (let i = j; i < j + count; i++) if (i % bx < lx && Math.floor(i / bx) < ly) ok++;
        if (ok && ok < count) mixed += cx * cy;
      }
    }
  return {
    nx,
    ny,
    blocks: nx * ny,
    warps: nx * ny * per,
    threads: b * nx * ny,
    invalid: b * nx * ny - w * h,
    mixed,
  };
}
function grid(x) {
  const { stem: s, last: q } = x;
  if (
    !/(?:image|pixel|二维|图像)/.test(s) ||
    !/block|线程块/.test(s) ||
    /conv|mask|halo|grid[- ]stride|每线程处理多个|(?:two|[2-9]|multiple|four) pixels per thread|y varies fastest|column-major thread/.test(
      s,
    )
  )
    return null;
  let w = num(s, /width(?: of| is|=|:)?\s*(\d+)/, /宽(?:度)?(?:为|=)?\s*(\d+)/),
    h = num(s, /height(?: of| is|=|:)?\s*(\d+)/, /高(?:度)?(?:为|=)?\s*(\d+)/);
  let dims = s.match(
    /(\d+)\s*x\s*(\d+)\s*(?:thread )?block|(?:block(?: size| shape)?|线程块)(?: is| of|=|为|大小为)?\s*\(?(\d+)\s*[,x]\s*(\d+)/,
  );
  if (!dims) return null;
  let bx = +(dims[1] || dims[3]),
    by = +(dims[2] || dims[4]);
  let warp = num(s, /warp (?:contains |of |size (?:is )?)(\d+)/, /每束\s*(\d+)/) ?? 32;
  const r = shape({ w, h, bx, by, warp });
  if (!r) return null;
  let reason =
    '每轴向上取整得到 ' +
    r.nx +
    ' × ' +
    r.ny +
    ' 个块，每块 ' +
    bx * by +
    ' 线程、' +
    Math.ceil((bx * by) / warp) +
    ' 束。';
  if (/grid dimensions|网格维度/.test(q) && /\.x\s*,\s*(?:griddim\.)?y|x\s*[,，]\s*y/.test(q)) {
    let ks = Object.entries(x.options)
      .filter(([k, v]) => norm(v).replace(/[()\s]/g, '') === r.nx + ',' + r.ny)
      .map(([k]) => k);
    return pick(x, '网格维度', ks, reason);
  }
  if (/how many warps? (?:will )?diverge|how many divergent warps|多少.*发散|发散.*多少/.test(q))
    return result(x, '边界发散', r.mixed, reason + '在末列、末行、右下角逐束统计真假混合的边界判断。');
  if (/how many warps? (?:are )?(?:generated|launched)|总.*线程束|启动.*束/.test(q))
    return result(x, '网格线程束', r.warps, reason);
  if (/threads? (?:fail|outside|are out)|无效线程|越界线程/.test(q))
    return result(x, '越界线程', r.invalid, reason + '减去有效像素 ' + w * h + '。');
  if (/threads (?:are )?launched in total|total number of (?:launched )?threads|总共.*启动.*线程/.test(q))
    return result(x, '网格线程', r.threads, reason);
  return null;
}

function convolution(dims, kernels) {
  if (
    ![1, 2, 3].includes(dims.length) ||
    dims.length !== kernels.length ||
    ![...dims, ...kernels].every(pos) ||
    !kernels.every((k) => k % 2 === 1)
  )
    return null;
  let full = 1,
    valid = 1,
    padded = 1,
    plain = 1;
  dims.forEach((n, i) => {
    const k = kernels[i],
      r = (k - 1) / 2,
      d = Math.min(r, n - 1);
    plain *= n;
    full *= n * k;
    padded *= n + k - 1;
    valid *= n * (2 * d + 1) - d * (d + 1);
  });
  if (![full, valid, padded, plain].every(int)) return null;
  return { full, valid, zeros: full - valid, ghost: padded - plain, padded, plain };
}
function convolutionQuestion(x) {
  let { stem: s, last: q } = x;
  if (
    !/convol|卷积|filter|滤波器/.test(s) ||
    /different channels|multi.?channel|stride(?: of| is)?\s*(?:[2-9]|\d{2})|stride[- ](?:two|three|four)|dilation(?: of| is)?\s*[2-9]|dilated|空洞卷积|valid convolution|步幅(?:为|是)?\s*[2-9]/.test(
      s,
    )
  )
    return null;
  let vector = s.match(/(?:input(?: is)? |输入(?:序列)?(?:为)?\s*)[a-z]?\s*[=:]?\s*\[([\s\d,+-]+)\]/);
  let kernel = s.match(/(?:weights?|filter|mask|卷积核|权重)\s*(?:[a-z]\s*)?[=:]\s*\[([\s\d,+-]+)\]/);
  let at = num(q, /\b(?:p|out|y|output)\[(\d+)\]/);
  if (
    vector &&
    kernel &&
    at !== null &&
    /without reversal|not reversed|cross.correlation|不翻转/.test(s) &&
    /zero|零/.test(s)
  ) {
    const a = vector[1].split(',').map(Number),
      k = kernel[1].split(',').map(Number);
    if (a.length <= at || !k.length || k.length % 2 !== 1 || ![...a, ...k].every(Number.isSafeInteger))
      return null;
    const terms = k.map((v, j) => [v, a[at + j - (k.length - 1) / 2] ?? 0]);
    return result(
      x,
      '卷积样本',
      terms.reduce((v, [u, w]) => v + u * w, 0),
      '越界补零，按给定顺序求和 ' + terms.map(([u, w]) => '(' + u + ' × ' + w + ')').join(' + ') + '。',
    );
  }
  let f =
    s.match(/(\d+)\s*x\s*(\d+)\s*(?:convolution )?(?:mask|kernel|filter|卷积核|掩模)/) ||
    s.match(/(?:mask|kernel|filter|卷积核|掩模)(?: of| size| is|大小为|为|=)?\s*(\d+)\s*x\s*(\d+)/);
  let tile =
    s.match(/(?:output tile|输出分块|输出块)(?: of| size| is|大小为|为|=)?\s*(\d+)\s*x\s*(\d+)/) ||
    s.match(/(\d+)\s*x\s*(\d+)\s*(?:output tile|输出块)/);
  let dims = [],
    kernels = [];
  if (f && tile && /input (?:elements|pixels)|输入元素/.test(q) && /halo|边缘|边界/.test(s)) {
    let a = +tile[1] + +f[1] - 1,
      b = +tile[2] + +f[2] - 1;
    if (+f[1] !== +f[2] && +tile[1] !== +tile[2]) return null;
    return result(
      x,
      '卷积输入分块',
      a * b,
      '在每个方向补上核宽减一的输入范围，得到 ' + a + ' × ' + b + ' 个元素。',
    );
  }
  if (f) {
    let h = num(s, /height(?: of|=| is)?\s*(\d+)/, /高(?:为)?\s*(\d+)/),
      w = num(s, /width(?: of|=| is)?\s*(\d+)/, /宽(?:为)?\s*(\d+)/);
    const rect =
      s.match(/(\d+)\s*x\s*(\d+)\s*(?:image|input|图像)/) ||
      s.match(/(?:image|input|图像)(?: of size| size| is|大小为|为|=)?\s*(\d+)\s*x\s*(\d+)/);
    if ((!h || !w) && rect) {
      h = +rect[1];
      w = +rect[2];
    }
    if (!h || !w) return null;
    dims = [h, w];
    kernels = [+f[1], +f[2]];
  } else {
    const n = num(
      s,
      /(?:input|signal|vector|array)(?: of| has| with)?(?: a)? length(?: of|=| is)?\s*(\d+)/,
      /长度(?:为|是|=)?\s*(\d+)/,
    );
    const k = num(
      s,
      /(?:mask|kernel|filter)(?: of| has)? (?:length|width|size)(?: of|=| is)?\s*(\d+)/,
      /(?:卷积核|掩模|掩码)(?:长|宽|大小)?(?:为|=)?\s*(\d+)/,
    );
    dims = [n];
    kernels = [k];
  }
  if (!/same|pad|相同|同长|同尺寸|补零|等长/.test(s)) return null;
  const r = convolution(dims, kernels);
  if (!r) return null;
  const info = '输入 ' + dims.join(' × ') + '，掩模 ' + kernels.join(' × ') + '。';
  if (/ghost cells|padding (?:elements|pixels|cells)|填充元素|补零元素|填充格/.test(q) && !/multipl/.test(q))
    return result(x, '补零单元', r.ghost, info + '补零后 ' + r.padded + '，减去原有 ' + r.plain + '。');
  if (!/multiplicat|multiplies|乘法/.test(q)) return null;
  if (
    /(?:by|with|involv\w*) (?:the )?(?:padding zeros|ghost)|和补零相乘/.test(q) &&
    !/includ|skip|excluding/.test(q)
  )
    return result(x, '补零乘法', r.zeros, info + '所有乘法减去有效乘法。');
  let skip = /skip|ignore|omit|excluding|only valid|non.?padding|跳过|忽略|不计|不含/.test(s);
  let all =
    /includ(?:es?|ing)|count(?:ing)? (?:the )?zeros|every (?:mask )?tap|all taps|计入补零|包含补零|包括补零/.test(
      s,
    );
  if ((!all && !skip) || (skip && all)) return null;
  let detail = dims.map((n, i) => convolution([n], [kernels[i]]).valid).join(' × ');
  return result(
    x,
    '卷积乘法数',
    skip ? r.valid : r.full,
    info +
      (skip ? '逐轴统计输入与掩模相交的有效位置对，共 ' + detail + '。' : '完整计算每个输出上的全部掩模项。'),
  );
}
function solve(text) {
  try {
    const x = read(text);
    if (!x || x.negative) return null;
    for (let fn of [memory, convolutionQuestion, grid, occ]) {
      const ans = fn(x);
      if (ans) return ans;
    }
  } catch (_) {}
  return null;
}
module.exports = { solve, shape, resources, lanes, convolution, read, result, pick };
