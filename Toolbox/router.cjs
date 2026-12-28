'use strict';
// Parse common textbook notation. All operations on code strings use fixed grammars.
const Core = require('./calculator.cjs');
const Units = require('./units.cjs');
const Paper = require('./paper.cjs');
const Conditions = require('./conditions.cjs');
const Structured = require('./structured.cjs');
const Tensor = require('./tensor.cjs');
const CFG = require('./cfg.cjs');
const SIMT = require('./simt.cjs');
const Roles = require('./roles.cjs');
const { Engine, chooseComputation } = require('./formulas.cjs');
const letters = (x, ks, why, kind, value = '') => {
  if (!ks.length || (!x.multi && ks.length !== 1)) return null;
  return { kind, choice: ks.join(''), why, unit: '', value: String(value), reply: ks.join('') + '\n' + why };
};
function numeric(x, v, why, kind, percent = false, approx = false) {
  if (!Number.isFinite(v) || v < 0 || v > Number.MAX_SAFE_INTEGER || x.multi) return null;
  let opts = x.options;
  const pairs = Object.entries(opts);
  const onlyValue =
    (!pairs.length && !/which |选择|单选/.test(x.stem)) ||
    /if (?:the )?(?:listed )?choices do not match|若.*选项.*不符/.test(x.stem);
  const plain=pairs.length && pairs.every(([,s])=>Units.scalar(s));
  const comparable=plain && Units.match(opts,percent?String(v*100)+'%':String(v),approx || Units.approximate.test(x.last));
  if (plain && !comparable && pairs.some(([,s])=>['bytes','rate','percent','time'].includes(Units.scalar(s).family))) return null;
  const hits=comparable?comparable.hits:Engine.matchOps(opts,v,percent,approx);
  const value = String(+((percent ? 100 : 1) * v).toFixed(6)) + (percent ? '%' : '');
  if (onlyValue && !hits.length) return { choice: '', kind, value, why, unit: '', reply: value + '\n' + why };
  if (hits.length !== 1 || pairs.some(([, raw]) => !Number.isFinite(Engine.numeric(raw)))) return null;
  return letters(x, hits, value + '。' + why, kind, value);
}
const num = (s, re) => {
  let m = s.match(re);
  return m ? +m[1] : null;
};
function grid(x) {
  let { stem: s } = x;
  if (
    !/warp/.test(s) ||
    !/picture|image|matrix/.test(s) ||
    !/(minimal|smallest|covering)/.test(s) ||
    /within each|maximum.*warps|interleaved|convol|more than one|two pixels|tile size|reduction/.test(s)
  )
    return null;
  let w = num(s, /(\d+)\s*pixels? (?:in|along) the x/),
    h = num(s, /(\d+)\s*pixels? (?:in|along) the y/);
  const bound = s.match(/row\s*<\s*(\d+)[() ]*&&[() ]*col\s*<\s*(\d+)/);
  if (!w && !h && bound) {
    w = +bound[2];
    h = +bound[1];
  }
  let dims =
    s.match(/(\d+)\s*x\s*(\d+)[ -]+(?:thread )?blocks?/) || s.match(/block size (?:of|is) (\d+)\s*x\s*(\d+)/);
  if (!w || !h || !dims || !/(?:row\s*<|col\s*<|boundary check)/.test(s)) return null;
  let warp = num(s, /warp size (?:of|is) (\d+)/) || 32,
    bx = +dims[1],
    by = +dims[2];
  let g = Core.shape({ w, h, bx, by, warp });
  if (!g) return null;
  const q = s.slice(s.lastIndexOf('how many'));
  let diverge = /diverg/.test(q);
  if (!/how many warps?/.test(q) || (!diverge && !/generated|launched/.test(q))) return null;
  const v = diverge ? g.mixed : g.warps;
  return numeric(
    x,
    v,
    '按 x 方向先编号。网格 ' +
      g.nx +
      ' × ' +
      g.ny +
      '，块 ' +
      bx +
      ' × ' +
      by +
      '。' +
      (diverge ? '边界处逐束核对部分有效的线程束，共 ' : '总共启动 ') +
      v +
      ' 束。',
    '二维网格',
  );
}
function config(x) {
  const s = x.stem;
  if (
    !/\bsm\b|multiprocessor|simt core/.test(s) ||
    !/block (?:configuration|size)/.test(s) ||
    !/largest number of threads|most number of threads|most resident threads/.test(s) ||
    /register|shared|warp limit|except|least|minimum/.test(s)
  )
    return null;
  const t = num(s, /(?:up to|at most|maximum of) (\d+) (?:resident )?threads/),
    b = num(s, /(?:up to|at most|maximum of) (\d+) (?:thread )?blocks/);
  const limit = num(s, /(\d+) threads per block/);
  if (!t || !b) return null;
  let a = Object.entries(x.options).map(([k, val]) => [k, Engine.numeric(val)]);
  if (a.some(([, v]) => !Number.isSafeInteger(v) || v <= 0 || v > 65536)) return null;
  let counts = a.map(([k, v]) => [k, limit && v > limit ? -1 : Math.min(b, Math.floor(t / v)) * v]);
  let max = Math.max(...counts.map(([, z]) => z));
  if (!(max > 0)) return null;
  return letters(
    x,
    counts.filter(([, n]) => n === max).map(([k]) => k),
    '每块线程数乘以可驻留块数。各选项的驻留线程数为 ' + counts.map(([k, v]) => k + ' ' + v).join('，') + '。',
    '驻留配置',
  );
}
function simt(x) {
  const s = x.stem;
  if (
    !/simt core|multiprocessor|per sm/.test(s) ||
    !/(?:occupancy|shared memory|resident)/.test(s) ||
    !/(?:ignore allocation rounding|ignore allocation granularity)/.test(s)
  )
    return null;
  const cap = num(s, /(\d+)\s*kib (?:of )?shared memory per/),
    reg = num(s, /(?:total )?number of (?:4-byte |32-bit )?registers (?:is|=) (\d+)/),
    blocks = num(
      s,
      /maximum number of (?:thread )?blocks per (?:simt core|sm|multiprocessor) (?:is|=) (\d+)/,
    ),
    threads = num(s, /maximum number of threads(?: per (?:simt core|sm|multiprocessor))? (?:is|=) (\d+)/),
    t = num(s, /block size (?:of|is|=) (\d+)/) || num(s, /use (\d+) threads per block/);
  const fixed = s.match(/each block (?:needs|requires|uses) (\d+) (\d+)-byte elements? in shared memory/);
  const sizes = s.match(
    /each thread (?:needs|uses|requires) (?:\d+-byte in registers and )?(?:(one|two|three|four|\d+) )?(\d+)-byte (?:elements? )?in shared memory/,
  );
  let rb = num(s, /each thread (?:needs|uses|requires) (\d+)-byte in registers/);
  if (
    ![cap, blocks, threads, t].every(Boolean) ||
    !fixed ||
    !sizes ||
    (rb && (!reg || rb % 4)) ||
    (!rb && !/unspecified|ignore (?:unlisted|other)/.test(s))
  )
    return null;
  const n = { one: 1, two: 2, three: 3, four: 4 }[sizes[1]] || +(sizes[1] || 1);
  const perBlock = t * n * +sizes[2] + +fixed[1] * +fixed[2];
  const z = Core.resources({
    t,
    threads,
    blocks,
    shared: cap * 1024,
    perBlock,
    perThread: rb / 4,
    regs: reg,
  });
  if (!z || !z.n || t % 32) return null;
  let why =
    '每块 ' +
    perBlock +
    ' B。最多驻留 ' +
    z.n +
    ' 块，' +
    z.total +
    ' 个线程，合计 ' +
    z.used +
    ' B。' +
    (rb ? '' : '按题设仅计算已知约束。');
  if (/limitation factor|which (?:resource|limit).*?(?:limits|bottleneck|binds)|actual bottleneck/.test(x.last) &&
      !/which (?:resources|factors) (?:may|can|could)|in general|potential/.test(x.last)) {
    const mapping = Object.entries(x.options).map(([k,raw])=>{
      const v=raw.toLowerCase();
      const names=[[/share(?:d)? memory/,'共享内存'],[/register/,'寄存器'],
        [/number of (?:thread )?blocks|block limit/,'块数'],[/number of threads|thread limit/,'线程']];
      const found=names.filter(([re])=>re.test(v));
      return [k,found.length===1?found[0][1]:''];
    });
    if(!mapping.length || mapping.some(([,name])=>!name || (name==='寄存器'&&!rb)) ||
       new Set(mapping.map(p=>p[1])).size!==mapping.length) return null;
    const chosen=mapping.filter(([,name])=>z.limits[name]===z.n).map(([k])=>k);
    return letters(x,chosen,why+'各限制允许的块数为 '+
      mapping.map(([k,name])=>k+' '+name+' '+z.limits[name]).join('，')+'。保留全部并列最小值。','实际驻留瓶颈');
  }
  if (/how many bytes of shared memory/.test(s)) return numeric(x, z.used, why, '共享内存总量');
  if (/(?:what is|determine|find) the (?:highest|maximum|theoretical) occupancy/.test(s))
    return numeric(x, z.total / threads, why, '资源上限', true);
  return null;
}
function matrix(x) {
  let s = x.stem;
  if (
    !/tile|分块/.test(s) ||
    !/matrix|矩阵/.test(s) ||
    /except|not aligned|double.precision|partial tile/.test(s)
  )
    return null;
  const shape = s.match(/(\d+)\s*x\s*(\d+) tiles?/) || s.match(/tile size (?:is|of) (\d+)\s*x\s*(\d+)/);
  if (!shape || !+shape[1] || !+shape[2]) return null;
  const m = +shape[1],
    n = +shape[2];
  if (
    m === n &&
    /reduction of memory bandwidth usage|reduction in (?:global )?memory (?:traffic|bandwidth)/.test(s) &&
    /input matrices/.test(s)
  ) {
    let opts = {};
    for (const [k, v] of Object.entries(x.options)) {
      const f = v.match(/^(\d+\s*\/\s*\d+)(?:\s+of the original(?: usage)?)?\.?$/i);
      if (!f) return null;
      opts[k] = f[1];
    }
    return numeric(
      { ...x, options: opts },
      1 / m,
      '标准方形分块内重用每个输入 ' + m + ' 次，理想全局读取量为原来的 1/' + m + '。',
      '分块复用',
    );
  }
  if (
    /how many (?:dram )?bursts/.test(s) &&
    /loading one|load one/.test(s) &&
    /aligned/.test(s) &&
    /single.precision|float|fp32/.test(s)
  ) {
    const burst = num(s, /burst size (?:of|is) (\d+) bytes/);
    if (!burst) return null;
    if (!/aligned,? (?:and )?contiguous rows/.test(s) && (n * 4) % burst) return null;
    let v = Math.ceil((n * 4) / burst) * m;
    return numeric(
      x,
      v,
      '按行首对齐计算，每行 ' + n * 4 + ' B，' + m + ' 行共 ' + v + ' 个突发。',
      'DRAM 突发',
    );
  }
  if (m === n && /how many phases|number of phases/.test(s) && /square matr/.test(s)) {
    const side = num(s, /\bn\s*=\s*(\d+)/);
    if (!side) return null;
    return numeric(
      x,
      Math.ceil(side / m),
      '内积维长 ' + side + '，每轮 ' + m + ' 项，向上取整。',
      '矩阵分块',
    );
  }
  return null;
}

function buffer(x) {
  const s = x.stem;
  if (!/shared|局部内存/.test(s)) return null;
  if (
    /(?:instances|versions|copies)/.test(s) &&
    /(?:entire launch|lifetime|entire grid)/.test(s) &&
    !/(?:concurrent|at a time|per sm|simultaneous|resident)/.test(s)
  ) {
    const n = num(s, /launched with (\d+) (?:thread )?blocks/);
    if (n && /shared memory variable|independent instances/.test(s))
      return numeric(x, n, '整个启动过程中每个块有独立实例，一共有 ' + n + ' 块。', '共享变量实例');
  }
  if (/bytes.*(?:shared memory|block-local buffer)|size of a thread block.*byte/.test(s)) {
    let n = num(s, /(\d+) threads per block/),
      m = num(s, /(\d+) (?:floats?|ints?) per thread/);
    if (/two (?:floats?|ints?) per thread/.test(s)) m = 2;
    if (/one (?:\w+ )?entry per thread/.test(s)) {
      const bx = num(s, /\bbx\s*=\s*(\d+)/),
        by = num(s, /\bby\s*=\s*(\d+)/);
      if (bx && by) {
        n = bx * by;
        m = 1;
      }
    }
    if (
      n &&
      m &&
      /(?:4-byte (?:int|float)|(?:float|int) is 4 bytes)/.test(s) &&
      /per block|one block/.test(s) &&
      !/additional|alignment overhead/.test(s)
    ) {
      return numeric(x, n * m * 4, '每块 ' + n + ' 线程，每线程 ' + m + ' 项，每项 4 B。', '每块共享字节');
    }
  }
  return null;
}
function banking(x) {
  let s = x.stem;
  if (
    !/which (?:of the )?arrays/.test(s) ||
    !/bank conflicts?/.test(s) ||
    !/32 (?:shared.memory )?banks/.test(s) ||
    !/32 (?:lanes|threads) per warp|warp size (?:is|of) 32/.test(s) ||
    !/block(?:dim)?\s*(?:=|of|size of)?\s*\(?32\s*[,x]\s*32|block of 32 by 32/.test(s)
  )
    return null;
  let declarations = [
    ...s.matchAll(/__shared__\s+float\s+(\w+)\s*\[[^\]]{1,30}\]\s*\[\s*(\w+)\s*(?:\+\s*(\d+))?\s*\]/g),
  ];
  if (!declarations.length) return null;
  let hits = [],
    why = [];
  for (const d of declarations) {
    const n = /^\d+$/.test(d[2]) ? +d[2] : num(s, new RegExp('\\b' + d[2] + '\\s*=\\s*(\\d+)\\b'));
    const pitch = n + +(d[3] || 0);
    if (!n || pitch < 32) return null;
    let deg = 1,
      found = false;
    let body = s.replace(d[0], '');
    for (const ref of body.matchAll(
      new RegExp('\\b' + d[1] + '\\s*\\[([^\\]]+)\\]\\s*\\[([^\\]]+)\\]', 'g'),
    )) {
      let [a, b] = [ref[1].trim(), ref[2].trim()];
      if (![a, b].every((e) => /^(?:threadidx\.[xy]|\d+|[ijk])$/.test(e))) return null;
      const step = (a === 'threadidx.x' ? pitch : 0) + (b === 'threadidx.x' ? 1 : 0);
      let z = Core.lanes({ step });
      if (!z) return null;
      deg = Math.max(z.degree, deg);
      found = true;
    }
    if (!found) return null;
    if (deg > 1) {
      const option = Object.entries(x.options).filter(([k, v]) => v.toLowerCase().trim() === d[1]);
      if (option.length !== 1) return null;
      hits.push(option[0][0]);
    }
    why.push(d[1] + ' 行距 ' + pitch + '，最大冲突度 ' + deg);
  }
  return letters(x, hits.sort(), why.join('。') + '。', '共享数组地址');
}
function textbook(x) {
  let s = x.stem;
  if (/(?:how many|what).*(?:versions|statements|instances)/.test(s)) return buffer(x);
  if (
    /how many (?:halo|ghost) (?:cells|elements)/.test(s) &&
    /1d/.test(s) &&
    /odd (?:length|width) m/.test(s) &&
    /zero padding/.test(s) &&
    /stride 1|unit stride/.test(s)
  ) {
    let hits = Object.keys(x.options).filter((k) => x.options[k].replace(/\s|\x60/g, '') === 'm-1');
    return letters(x, hits, '每端半径为 (m−1)/2，左右合计 m−1。', '卷积边界');
  }
  const launched = num(s, /(\d+)[\s-]+sms?\b(?!\s*(?:per|\/))/),
    per = num(s, /(\d+) blocks?\s*(?:\/|per)\s*sm\b/);
  if (launched && per && /one wave|single wave/.test(s) && /how many blocks|number of blocks/.test(s))
    return numeric(
      x,
      launched * per,
      launched + ' 个 SM 每个驻留 ' + per + ' 块，共 ' + launched * per + '。',
      '整波块数',
    );
  if (
    /\bfp16\b/.test(s) &&
    /\bfp32\b/.test(s) &&
    /changes? (?:its |the )?size from/.test(s) &&
    /fp16 instead of fp32/.test(s)
  ) {
    let before = num(s, /size from (\d+) gb/);
    if (before && Object.values(x.options).every((v) => /^\d+(?:\.\d+)?\s*gb$/i.test(v))) {
      const hits = Object.keys(x.options).filter((k) => parseFloat(x.options[k]) === before / 2);
      return letters(x, hits, '元素数不变，位宽减半，容量为 ' + before / 2 + ' GB。', '精度换算');
    }
  }
  return null;
}
// Chinese course phrasing. Each rule needs a well-defined quantity and all its operands.
function chinese(x) {
  const s=x.stem, last=x.last, ask=last.split(/[。;?!]/).map(v=>v.trim()).filter(Boolean).at(-1)||last;
  if (!/[\u3400-\u9fff]/.test(s) || /不同配置|多次启动|不等长|不对齐|未对齐|除外/.test(last)) return null;
  const warp=num(s,/(?:warp|线程束)\s*(?:大小|宽度|size)\s*(?:为|是|=|:|is)?\s*(\d+)/)||
    num(s,/每(?:个)?(?:线程)?束\s*(\d+)/)||32;
  if (warp<1 || warp>1024) return null;
  const B=num(s,/(?:每(?:个)?(?:线程)?块(?:含有|含|有|包含|为|内有)?|线程块大小(?:为|是|=|:))\s*(\d+)(?!\d|\s*x)/);
  if (/共享(?:内存|存储器)变量|__shared__/.test(s) && /整个|全网格|执行期间/.test(s) &&
      /实例|副本/.test(ask) && !/同时|驻留|每个\s*sm|并发/.test(ask)) {
    const blocks=num(s,/启动(?:了)?\s*(\d+)\s*个?\s*(?:线程)?块/);
    if (blocks) return numeric(x,blocks,'每个块拥有自己的共享变量实例。整个网格共 '+blocks+' 个块。','共享变量实例');
  }
  if (/向量|一维数组/.test(s) && /每(?:个)?线程(?:计算|产生|处理|负责)(?:一个|1个)/.test(s) &&
      B && B<=1024 && !/步长|偏移|grid.stride|循环|卷积/.test(s)) {
    const n=num(s,/(?:向量|数组|输入)?(?:的)?长度(?:为|是|=|:)\s*(\d+)/);
    const g=n && Core.shape({w:n,h:1,bx:B,by:1,warp});
    if (g) {
      const why='最小覆盖网格需 ceil('+n+'/'+B+') = '+g.nx+' 块，每块 '+B+' 线程。';
      if (/发散|分歧/.test(ask) && /边界|越界/.test(s) && /warp|线程束/.test(ask))
        return numeric(x,g.mixed,why+'只计边界条件有真有假的线程束。','一维发散');
      if (/无效线程|越界线程/.test(ask)) return numeric(x,g.invalid,why+'启动线程数减去 '+n+'。','无效线程');
      if (/启动|整个网格|一共|总共/.test(ask) && /多少(?:个)?线程(?!块|束)|线程总数/.test(ask) && !/有效|实际参与/.test(ask))
        return numeric(x,g.threads,why+'启动线程数为 '+g.nx+' × '+B+'。','一维网格');
    }
  }
  if (/行|row/.test(s) && /最小覆盖|最少.*块/.test(s) && /发散|分歧/.test(ask) &&
      /warp|线程束/.test(ask) && !/卷积|y\s*变化最快|转置|每线程.*多个/.test(s)) {
    const dim=s.match(/线程块(?:大小)?(?:为|=|是)\s*(\d+)\s*x\s*(\d+)/);
    const bound=s.match(/row\s*<\s*(\d+)[() ]*&&[() ]*col\s*<\s*(\d+)/);
    if (dim && bound && +dim[1]*+dim[2]<=1024) {
      const g=Core.shape({w:+bound[2],h:+bound[1],bx:+dim[1],by:+dim[2],warp});
      if (g) return numeric(x,g.mixed,'网格 '+g.nx+' × '+g.ny+'。按 x 最快逐束检查行列边界，部分有效的束共 '+g.mixed+' 个。','二维发散');
    }
  }
  if (/归约|规约/.test(s) && /发散/.test(ask) && /从\s*1\s*开始|第\s*1\s*轮/.test(s) &&
      /warp|线程束/.test(ask) && B && B<=1024 && (B & (B-1))===0) {
    const k=num(ask,/第\s*(\d+)\s*(?:轮|次)/);
    const inter=/交错/.test(s) && /tid\s*%\s*\(\s*2\s*\*\s*s\s*\)\s*==\s*0/.test(s);
    const seq=/顺序/.test(s) && /tid\s*<\s*s/.test(s) && /blockdim\.x\s*\/\s*2/.test(s);
    if (k && k<=Math.log2(B) && inter!==seq) {
      const stride=inter ? 2**(k-1) : B/2**k;
      let n=0;
      for(let a=0;a<B;a+=warp) {
        const size=Math.min(warp,B-a);
        let yes=0;
        for(let t=a;t<a+size;t++) if(inter ? t%(2*stride)===0 : t<stride) yes++;
        if(yes && yes<size) n++;
      }
      return numeric(x,n,'第 '+k+' 轮 s = '+stride+'。按 '+(inter?'tid % '+(2*stride)+' == 0':'tid < '+stride)+' 逐束计数，只有部分线程满足才算发散。','归约发散');
    }
  }
  if (/分块/.test(s) && /矩阵乘/.test(s) && !/双精度|边界块|不满|非方形|转置/.test(s)) {
    const dim=s.match(/(\d+)\s*x\s*(\d+)\s*(?:的)?分块/) || s.match(/(?:分?块大小|分块尺寸)(?:为|=|是)\s*(\d+)\s*x\s*(\d+)/);
    if (dim && +dim[1] && +dim[2]) {
      const r=+dim[1],c=+dim[2];
      if (r===c && /降为原来|是原来的|变为原来/.test(ask) && /带宽|读取量/.test(ask) && /输入矩阵/.test(s))
        return numeric(x,1/c,'标准方块中每个输入理想复用 '+c+' 次，所需读取量为原来的 1/'+c+'。','分块复用');
      const burst=num(s,/突发(?:传输)?大小(?:为|是|=)\s*(\d+)\s*(?:字节|b\b)/);
      if (burst && /多少次.*突发/.test(ask) && /单精度|fp32|float\b/.test(s) &&
          /(?:每|各)行(?:首)?对齐/.test(s) && /(?:装载|加载|读入).{0,18}一个分块/.test(ask) && !/两块|两个|a\s*和\s*b/.test(ask))
        return numeric(x,r*Math.ceil(c*4/burst),r+' 行，每行 '+c+' × 4 B。独立对齐时每行需要 ceil('+c*4+'/'+burst+') 个突发。','DRAM 突发');
    }
  }
  if (/卷积/.test(s) && !/步(?:幅|长)(?:为|是|=)?\s*(?:[2-9]|\d{2})|空洞|膨胀|多通道/.test(s)) {
    if (/一维/.test(s) && /两端|总共/.test(ask) && /halo|补零单元/.test(ask) && /奇数\s*m/.test(s) && /零填充|补零/.test(s) && /居中/.test(s)) {
      const hits=Object.keys(x.options).filter(k=>x.options[k].replace(/[\s\x60]/g,'').replace(/[−–]/g,'-')==='m-1');
      return letters(x,hits,'奇数核左右各需 (m−1)/2 个，合计 m−1。','卷积边界');
    }
    const out=num(s,/输出(?:分)?块(?:宽度|宽|边长|为边长|的边长)(?:为|是|=)?\s*(\d+)/);
    const kernel=num(s,/卷积核(?:宽度|宽|边长|为边长|的边长)(?:为|是|=)?\s*(\d+)/);
    if (out && kernel) {
      const n=out+kernel-1;
      if (/一维/.test(s) && /输入块宽度|输入分块宽度/.test(ask))
        return numeric(x,n,'按步幅 1 计算，输入宽 = '+out+' + '+kernel+' − 1。','卷积输入宽');
      if (/三维/.test(s) && /立方体/.test(s) && /平均.*访问/.test(ask) && /共享内存/.test(ask)) {
        const total=(out*kernel)**3, count=n**3;
        if (Number.isSafeInteger(total) && Number.isSafeInteger(count))
          return numeric(x,total/count,'按完整分块，读取 '+out+'³ × '+kernel+'³ 次，输入 '+n+'³ 个。平均 '+total+'/'+count+'。','卷积复用');
      }
    }
  }
  if (/页大小|页面大小|每页/.test(s) && /多少.*页|页数/.test(ask) && /页对齐|从页首|起始.*对齐/.test(s) &&
      !/缺页|访问次数|页表|偏移|换出|跨步/.test(s)) {
    const amount=s.match(/(\d+)\s*mib/), page=s.match(/(?:页大小|页面大小|每页)(?:是|为|=)?\s*(\d+)\s*kib/);
    if (amount && page && +page[1] && (s.match(/\d+\s*mib/g)||[]).length===1)
      return numeric(x,Math.ceil(+amount[1]*1024/+page[1]),'按页对齐，将 MiB 乘 1024 换为 KiB，再除以每页 '+page[1]+' KiB 向上取整。','内存页数');
  }
  if (/理论.*带宽|峰值.*带宽/.test(ask) && /hbm2|双倍数据率|ddr/.test(s) && !/有效时钟|有效频率|gib\/s|数据速率/.test(s)) {
    const f=num(s,/时钟(?:频率)?(?:为|是|=)?\s*(\d+)\s*mhz/), width=num(s,/(?:接口宽度|位宽)(?:为|是|=)?\s*(\d+)\s*(?:位|bits?)/);
    if (f && width) return Core.result(x,'理论带宽',f*2*width/8000,'按每周期两次传输，'+f+' MHz × 2 × '+width+' bit ÷ 8 ÷ 1000。','GB/s');
  }
  return null;
}
// Shared-memory requirements specified in elements have both a thread term
// and a fixed block term. Only infer the block size from a *unique* feasible candidate.
function sharedResources(x) {
  const s=x.stem;
  if (!/共享内存/.test(s) || !/每(?:个)?\s*sm/.test(s) ||
      /粒度|对齐|额外的动态|动态共享|条件改变/.test(s)) return null;
  const q=x.last.split(/[。?;!]/).map(a=>a.trim()).filter(Boolean).at(-1)||'';
  const cap=s.match(/共享内存\s*\(\s*(\d+)\s*个\s*(\d+)\s*字节(?:基本)?(?:存储)?单元/);
  const per=num(s,/每(?:个)?线程(?:需要|使用|占用)\s*(\d+)\s*个?共享内存(?:基本)?(?:存储)?单元/);
  const extra=num(s,/每(?:个)?(?:线程)?块(?:另外|额外|还)?(?:需要|需|使用|占用)\s*(\d+)\s*个?(?:共享内存)?(?:基本)?(?:存储)?单元/);
  const maxB=num(s,/(?:最多驻留|上限为)\s*(\d+)\s*个?线程块/);
  const maxT=num(s,/(?:最多驻留|上限为)[^。]{0,50}?(\d+)\s*个线程(?!块|束)/);
  const warp=num(s,/(?:每(?:个)?(?:warp|线程束)|warp\s*大小)\s*(?:为|有|含)?\s*(\d+)/)||32;
  if (!cap || !per || !extra || !maxB || !maxT || !+cap[1] || !+cap[2] || maxT%warp) return null;
  const req=t=>t*per+extra;
  const allowed=t=>t>0 && Number.isSafeInteger(t) && t<=maxT && req(t)<=+cap[1];
  const entries=Object.entries(x.options).map(([k,v])=>[k,Engine.numeric(v)]);
  const basic='每块需求为线程数 × '+per+' + '+extra+' 个单元，每个 SM 有 '+cap[1]+' 个单元。';
  if (/可能采用|可行|可以采用/.test(q) && /线程块大小/.test(q) && entries.length &&
      entries.every(([,v])=>Number.isSafeInteger(v)&&v>0)) {
    return letters(x,entries.filter(([,v])=>allowed(v)).map(([k])=>k),basic+
      entries.map(([k,v])=>k+' 需 '+req(v)).join('，')+'。按已给的资源约束估算。','可行块大小');
  }
  const selected=num(s,/(?:选定|采用|使用|指定)(?:的)?(?:线程)?块大小(?:为|是|=)?\s*(\d+)/) ||
    num(s,/每(?:个)?(?:线程)?块(?:含有|含|有)?\s*(\d+)\s*个?线程/);
  const list=s.match(/候选(?:项|块大小)?\s*[:为]?\s*(\d+(?:\s*[,、]\s*\d+)+)/);
  const choices=list ? list[1].split(/[,、]/).map(Number).filter(allowed) : [];
  const t=selected || (choices.length===1?choices[0]:null);
  if (!allowed(t)) return null;
  const regs=num(s,/(\d+)\s*个\s*(?:\d+\s*字节)?寄存器/);
  const perThread=num(s,/每(?:个)?线程(?:需要|使用|占用)\s*(\d+)\s*个\s*(?:\d+\s*字节)?寄存器/);
  if (perThread && !regs) return null;
  const res=Core.resources({threads:maxT,blocks:maxB,warp,t,shared:+cap[1],perBlock:req(t),regs,perThread});
  if (!res || !res.n) return null;
  const why=basic+'选取 '+t+' 线程，每块需 '+req(t)+' 单元，即 '+req(t)* +cap[2]+' B。';
  if (/每(?:个)?线程可能使用多少.*寄存器/.test(q) && regs && !perThread && entries.length &&
      entries.every(([,v])=>Number.isSafeInteger(v) && v>0))
    return letters(x,entries.filter(([,v])=>v*t<=regs).map(([k])=>k),why+
       '至少放入一块时，按总量每线程至多 '+Math.floor(regs/t)+' 个寄存器。','寄存器限制');
  if (/单块|每块/.test(q) && /共享内存.*单元/.test(q) && !/字节/.test(q))
    return numeric(x,req(t),why,'单块共享内存');
  const detail=why+'按已给限制，每 SM 可驻留 '+res.n+' 块。';
  if (/最多.*驻留.*线程块/.test(q)) return numeric(x,res.n,detail,'共享内存限制');
  if (/占用率/.test(q) && /活跃\s*warp|最大\s*warp/.test(s)) {
    const pct=res.occupied;
    const reason=detail+'活跃束数与最大束数之比为 '+res.warps+'/'+(maxT/warp)+'。';
    const a=Core.result(x,'理论占用率',pct,reason,'%');
    if (a) return a;
    const match=Units.match(x.options,String(pct)+'%',true);
    if (match && !match.hits.length && Object.values(x.options).every(v=>/%/.test(v)))
      return Core.result({...x,options:{},multi:false},'理论占用率',pct,reason+'没有匹配的百分比选项，请核对题设。','%');
  }
  return null;
}
function baseline(q) {
  if (typeof q !== 'string' || q.length > 7500) return null;
  try {
    let x=Core.read(q);
    if(!x)return null;
    const paper=Paper.split(q);
    const graph=CFG.solve(paper);
    if(graph!==undefined)return graph;
    const simtProgram=SIMT.solve(paper,x);
    if(simtProgram!==undefined)return simtProgram;
    if (x.negative || /all of the above|none of the above|以上皆|以上均|下列说法|以下说法|哪些说法|which statements?/.test(x.last)) return null;
    if (x.mode==='unknown' && /可能使用多少|有哪些可能|所有满足/.test(x.last)) x.multi=true;
    const tensor=Tensor.solve(paper,x);
    if(tensor!==undefined)return tensor;
    const byRole=Roles.solve(paper,x);
    if(byRole!==undefined)return byRole;
    const exact=Structured.solve(paper,x);
    if(exact!==undefined)return exact;
    const scoped=Conditions.solve(q,x);
    if(scoped)return scoped;
    if (Paper.bitMask(Paper.split(q))) return null;
    // Opaque shared code must never fall through to the broad text formulas.
    if (/【公共条件】/.test(q) && /[{}]|\x60{3}(?:cpp|cu|c\+\+|python)|__global__|T\.Kernel|def\s+\w+/i.test(q)) return null;
    if (/每(?:个)?线程(?:使用|需要|占用).{0,12}共享内存(?:基本)?(?:存储)?单元/.test(x.stem)) return sharedResources(x);
    const a=chinese(x)||Core.solve(q);
    if (a) return a;
    for (const fn of [grid, config, simt, matrix, banking, buffer, textbook]) {
      let r = fn(x);
      if (r) return r;
    }
    const extra=require('./zhcalc.cjs').solve(x);
    if (extra) return extra;
    if (x.multi || !Object.keys(x.options).length) return null;
    const y = Engine.split(q),
      r = chooseComputation(y);
    if (
      !r ||
      r.missing ||
      !['grid', 'occ', 'tile', 'conv', 'simd', 'bank', 'bw', 'fft'].includes(r.kind) ||
      !Number.isFinite(r.val)
    )
      return null;
    if (Object.keys(x.options).join('') !== Object.keys(y.opts).join('')) return null;
    if (r.kind === 'bw') return Core.result(x,'理论带宽',r.val,r.steps.join(' ').slice(0,320),'GB/s');
    if (r.kind === 'grid' && /diverg|发散/.test(x.stem) && !/发散/.test(r.top)) return null;
    if (r.kind === 'occ' && /thread block sizes|哪个|which|每(?:个)?(?:线程)?块|个\s*warps?\b/.test(x.stem)) return null;
    return numeric(x, r.val, [r.top, ...r.steps].join(' ').slice(0, 320), '课件公式', !!r.pct, !!r.approx);
  } catch {
    return null;
  }
}
const Course = require('./cn-course.cjs');
function legacy(q) {
  const known=baseline(q);
  if(known || typeof q!=='string' || q.length>7500) return known;
  const raw=Core.read(q);
  if (!raw) return null;
  return Course.solve(raw,Paper.split(q));
}
const Policy=require('./intent-policy.cjs');
const tiles12=require('./v12-tiles.cjs');
const experts=[require('./v12-lanes.cjs'),tiles12,require('./v12-ops.cjs'),require('./v12-resource.cjs'),
  require('./boost-math.cjs'),require('./boost-simd.cjs'),require('./boost-concepts.cjs'),
  require('./general-index.cjs'),require('./general-grid.cjs'),require('./general-memory.cjs'),require('./general-lanes.cjs')];
function plan(q){
  try{
    const p=Policy.plan(q,legacy(q));
    const stem=p.paper?.prompt.replace(/\s/g,'').toLowerCase()||'';
    // Some legacy methods assume 32 or count diverging warps only.
    if(/(?:没(?:有)?|未|不)(?:会|发生|出现|产生|造成|发生过)?(?:分支)?发散/.test(stem)&&
       /(?:几|多少|个数|数量|比例|占比)/.test(stem)&&!p.conflict&&p.intent!=='uniform')
      return {...p,answer:null,reason:'inverse',blocked:'inverse'};
    const lanes=require('./v12-lanes.cjs');
    if(!p.conflict&&!p.negative&&!p.blocked&&/blockdim[=为]\(/.test(stem)&&/warp/.test(stem)){
      const r=lanes.solve(q);
      if(r&&['block-warps','last-warp','thread-warp','thread-lane','thread-warp-lane'].includes(r.kind))
        return {...p,answer:r,reason:'grounded',intent:r.kind,checked:1,needsModel:false};
    }
    if(!p.conflict&&/warp/.test(stem)&&/bank|扇区/.test(stem)&&lanes.width(stem)!==32&&
       !(p.intent==='bank'&&p.answer?.proof&&p.facts.warp?.n===lanes.width(stem)))
      return {...p,answer:null,reason:'warp-width',blocked:'warp-width'};
    // A ban on mixing two paths is a constraint. Keep negative selection questions blocked.
    if(p.reason==='negative'&&!p.answer&&!p.conflict&&!p.multiple&&/不能混编/.test(stem)){
      const a=require('./v13-ops.cjs').solve(q);
      if(a?.kind==='regroup-paths')return {...p,answer:{...a,why:a.explanation,reply:a.choice+'\n'+a.explanation},
        intent:a.kind,reason:'grounded',needsModel:false,checked:1,negative:false,blocked:null};
    }
    if(p.answer||p.conflict||p.blocked||p.negative||!p.paper||p.paper.broken)return p;
    // A complete tuple can be one choice. Never combine separate question targets.
    const pool=p.multiple?[require('./general-index.cjs'),tiles12]:experts;
    const choices=pool.map(m=>{try{return m.solve(q)}catch{return null}})
      .filter(v=>v&&(!p.multiple||(v.kind==='contiguous-index'&&Array.isArray(v.value)&&v.value.length===3)||
         (v.kind==='sector-byte-pair'&&!/同时求|另外|还需|以及|并求|再求/.test(p.paper.prompt))))
      .map(v=>v.reply?v:{...v,why:v.explanation,reply:v.choice+'\n'+v.explanation});
    // Only consider paraphrase specialists if every existing solver abstains.
    if(!choices.length && p.reason==='open'){
      for(const solver of [require('./v13-simt.cjs'),require('./v13-grid.cjs'),require('./v13-cfg.cjs'),require('./v13-ops.cjs')]){
        try{
          const a=solver.solve(q);
          if(!a||!a.explanation||(!a.choice&&p.paper.keys.length))continue;
          if(p.multiple&&(!['conv-output-pair','bank-padding-pair','thread-pair'].includes(a.kind)||
             /同时求|另外|还需|以及|并求|再求/.test(p.paper.prompt)))continue;
          choices.push({...a,why:a.explanation,reply:(a.choice?a.choice+'\n':'')+a.explanation});
        }catch{ /* unsupported input */ }
      }
    }
    if(!choices.length)return p;
    const r=Policy.arbitrate(choices);
    return {...p,...r,checked:choices.length,needsModel:!r.answer,
      reason:r.conflict?'disagreement':'grounded',intent:r.answer?.kind||''};
  }
  catch{return {answer:null,reason:'malformed',eligible:{}}}
}
function solve(q){return plan(q).answer}
module.exports = { solve, plan, arbitrate:Policy.arbitrate };
