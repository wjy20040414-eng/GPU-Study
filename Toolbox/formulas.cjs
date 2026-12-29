'use strict';
// Formula extraction and conservative checks for the course's textbook notation.
const Engine = (() => {
  const fold = (t) =>
    String(t)
      .normalize('NFKC')
      .replace(/[\u200b-\u200f\ufeff]/g, '')
      .replace(/[–−]/g, '-')
      .replace(/(\d)[,，](?=\d{3}(?:[^\d]|$))/g, '$1');
  const cut = (t) =>
    fold(t)
      .trim()
      .replace(/^(?:#{1,6}\s+)?(?:第\s*)?(?:Q\s*)?\d+(?:\.\d+)*[.、:题]\s*(?!\d)/i, '')
      .replace(/^\d+\.\d+\s+(?=[a-z])/i, '');
  const tidy = (t) =>
    fold(t)
      .toLowerCase()
      .replace(/\*\*/g, '')
      .replace(/[\x60]/g, '')
      .replace(/(\d)\s*(?:×|✕|x|\*|乘以|乘)\s*(?=\d)/g, '$1x')
      .replace(/(\d)\s*[×✕*]\s*(?=\d)/g, '$1x')
      .replace(/(\d)\s+(?=(?:ki?b|mi?b|gi?b|mhz|ghz|bytes?|bits?)\b)/g, '$1')
      .replace(/[\r\n\t ]+/g, ' ')
      .trim();
  function split(text) {
    let raw = fold(text)
        .trim()
        .replace(/[●•]\s*/g, ' '),
      opts = {};
    const pattern =
      /(?:^|\s+|[?？;；。:，,])(?:\(([A-Fa-f])\)|([A-Fa-f])(?:[.、:)\]](?![a-zA-Z_.])|[、:)])|\[([A-Fa-f])\])\s*/gm;
    const markers = [...raw.matchAll(pattern)]
      .filter(
        (m) =>
          !/(?:\b(?:either|neither|or|nor|both|and)|选项)\s*$/i.test(raw.slice(0, m.index)) ||
          /^\s*[\r\n]/.test(m[0]),
      )
      .map((x) => ({ pos: x.index, end: x.index + x[0].length, k: (x[1] || x[2] || x[3]).toUpperCase() }));
    let best = [];
    for (let a = 0; a < markers.length; a++) {
      const s = markers.slice(a);
      let n = 0;
      if (s[0].k !== 'A') continue;
      for (; n < s.length && s[n].k === 'ABCDEF'[n]; n++);
      if (n >= 2 && n >= best.length) best = s.slice(0, n);
    }
    if (best.length) {
      best.forEach((m, j) => {
        opts[m.k] = raw
          .slice(m.end, best[j + 1]?.pos ?? raw.length)
          .trim()
          .replace(/\n(?:请给出答案|请作答|求解|答案|ans\s*[:：]).*$/is, '')
          .trim();
      });
      raw = raw.slice(0, best[0].pos).trim();
    }
    let stem = cut(raw).trim();
    return { text, raw, stem, s: tidy(stem), opts };
  }
  const pgs = (s) =>
    s
      .split(' ')
      .filter(Boolean)
      .map((t) => (parseInt(t) - 1) * 2 + (t.endsWith('b') ? 1 : 0));
  function numeric(t) {
    let z = fold(t)
      .trim()
      .toLowerCase()
      .replace(/\x60/g, '')
      .replace(/threads?\s+per\s+block/g, '')
      .replace(
        /(?:个|块|线程束|线程|次|threads?|blocks?|warps?|times|bytes?|字节|gb\/s|gib\/s|kb|kib|b|束|倍|次乘法|%|。|\.|;|\s)+$/g,
        '',
      )
      .replace(/\s/g, '')
      .replace(/[×x]/g, '*')
      .replace(/÷/g, '/');
    if (!z || z.length > 100 || /[^\d.()+*/-]/.test(z)) return NaN;
    let tok = z.match(/\d+(?:\.\d+)?|[()+*/-]/g) || [],
      i = 0;
    if (tok.join('') !== z) return NaN;
    function atom() {
      let a = tok[i++];
      if (a === '(') {
        let n = sum();
        if (tok[i++] !== ')') return NaN;
        return n;
      }
      return Number(a);
    }
    function product() {
      let a = atom();
      while (tok[i] === '*' || tok[i] === '/') {
        let op = tok[i++],
          b = atom();
        a = op === '*' ? a * b : a / b;
      }
      return a;
    }
    function sum() {
      let a = product();
      while (tok[i] === '+' || tok[i] === '-') {
        let op = tok[i++],
          b = product();
        a = op === '+' ? a + b : a - b;
      }
      return a;
    }
    let ans = sum();
    return i === tok.length && Number.isFinite(ans) ? ans : NaN;
  }
  function matchOps(opts, value, pct = false, approx = false) {
    if (!Number.isFinite(value)) return [];
    return Object.keys(opts).filter((k) => {
      let n = numeric(opts[k]);
      if (pct && (/[%％]/.test(opts[k]) || n > 1)) n /= 100;
      return (
        Number.isFinite(n) &&
        (Math.abs(n - value) < Math.max(1e-7, Math.abs(value) * 1e-8) ||
          (approx && Math.round(value) === n) ||
          (pct && Math.abs(n - value) < 0.000051))
      );
    });
  }
  const num = (s, ...rx) => {
    for (let r of rx) {
      let a = s.match(r);
      if (a && a[1] != null) return Number(a[1]);
    }
  };
  const f = (v, d = 5) => (Number.isFinite(v) ? String(+v.toFixed(d)) : '—'),
    ceil = Math.ceil,
    fl = Math.floor;
  const pageTopic = {
    grid: '94b 103b 138a 142b',
    occ: '102b 104b 127b',
    conv: '159b 160a 161b 175a',
    tile: '164a 175a 178b 179a',
    bank: '65a 664a 672b 675b',
    bw: '146a 152a 154b',
    mm: '115b 125b 126b 134b',
    fft: '244a 245a',
    simd: '138a 140a 404b',
    time: '207b 213b 214a',
    fp: '184b 187b 190a',
    triton: '340b 344a 383b',
    roof: '146a 154b',
  };
  function result(kind, top, steps, vars, notes = '', val = null, pct = false, approx = false) {
    return { kind, top, steps, vars, notes, val, pct, approx, pages: pgs(pageTopic[kind] || '') };
  }
  function need(kind, vars, msg) {
    return { ...result(kind, '请补充题目条件', [msg], vars), missing: true };
  }
  const pos = (...a) => a.every((t) => Number.isSafeInteger(t) && t > 0 && t <= 1e10);
  function size(n, u) {
    return n * ({ k: 1024, m: 1048576, g: 1073741824 }[u?.[0]] || 1);
  }
  function mem(s, ...rx) {
    for (let r of rx) {
      let a = s.match(r);
      if (a) return size(+a[1], a[2]);
    }
  }
  const dims = (s, reg) => {
    const z = reg.exec(s);
    return z ? [+z[1], +z[2]] : [];
  };
  function oneOrTwo(x, ov) {
    const s = x.s,
      warp = num(
        s,
        /(\d+)\s*个?线程\s*(?:为?一(?:个)?|每(?:个)?)\s*(?:warp|束|线程束)/,
        /(?:warp\s*(?:size|width)(?:\s+of)?|线程束(?:宽度|大小)|束宽|每(?:个)?\s*(?:warp|线程束|束)(?:含有|包含|有|含|为|宽)?)[^\d,。;]{0,10}(\d+)/,
        /(\d+)\s*(?:threads?\s*(?:per|\/)\s*warp|线程\s*\/\s*束|线程\s*一束)/,
        /warp\s*(?:为|宽|=|含|有|是|包含|consists of)\s*(\d+)/,
      );
    const ans = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, ov[k] ?? v]));
    return { s, warp: warp || 32, ans };
  }
  function getBlock(s) {
    return num(
      s,
      /(?:线程块大小|(?:线程)?块大小|线程块|block size|(?:每个|每)\s*block)\s*(?:有|为|大小为|是|=|:|is|of)?\s*(\d+)(?![\dx])(?=\s*(?:[,。;]|个?线程(?!束)|threads?|$))/,
      /(?:thread\s*)?block\s*size(?:\s*(?:is|of|=|:))?\s*(\d+)(?![\dx])/,
      /(?:每(?:个)?(?:线程)?块|一个(?:线程)?块|块大小|每个\s*block|blockdim\.x|每块线程数|线程块大小|每\s*block)[^,\d。;]{0,8}(\d+)(?![\dx])\s*(?:个?\s*(?:线程|threads?|thread)|$|[,.。;\s])/,
      /(\d+)\s*(?:threads?\s*(?:per|\/|in (?:each|a))\s*(?:thread\s*)?block|(?:个)?线程\s*\/\s*(?:线程)?块|线程(?:为|组成|编成|组成一|一)块|线程的(?:线程)?块)/,
      /(?:block|each of which|每块|线程块|块大小|块内|blockdim)[^,\d。;]{0,9}(\d+)\s*(?:个)?\s*(?:线程|threads?)/,
      /(?:block|blockdim|块大小|线程块大小|块长|每块)\s*(?:=|:|为|有|是)?\s*(\d+)(?![\dx])\b/,
      /\b(?:each|a)\s+block(?:\s+has|\s+of|\s+contains|\s+with)\s+(\d+)/,
    );
  }
  function baseGrid(W, H, B, Y, U) {
    let gx = ceil(W / B),
      gy = ceil(H / Y),
      warps = ceil((B * Y) / U),
      all = gx * gy * warps;
    let remX = W - (gx - 1) * B,
      remY = H - (gy - 1) * Y;
    function tile(w, h) {
      let split = 0,
        idle = 0;
      for (let st = 0; st < B * Y; st += U) {
        let count = Math.min(U, B * Y - st),
          good = 0;
        for (let z = st; z < st + count; z++) good += +(z % B < w && fl(z / B) < h);
        if (!good) idle++;
        else if (good < count) split++;
      }
      return [split, idle];
    }
    let [r, i] = tile(remX, Y),
      [b, j] = tile(B, remY),
      [c, k] = tile(remX, remY);
    return {
      gx,
      gy,
      warps,
      all,
      r,
      b,
      c,
      split: r * (gy - 1) + b * (gx - 1) + c,
      idle: i * (gy - 1) + j * (gx - 1) + k,
      valid: remX * remY,
    };
  }

  function solve(x, ov = {}, force = '') {
    let { s, warp, ans } = oneOrTwo(x, ov);
    if (/how many warps.+\bwe are to process\b/.test(s)) s = s.slice(s.lastIndexOf('we are to process'));
    s = s
      .replace(/个字节/g, '字节')
      .replace(/(\d+)-byte/g, '$1byte')
      .replace(/每(?:个)?\s*block(?=使用|占|还|需|另|有)/g, '每块');
    const number = /\d/.test(s),
      ck = (t, rx) => (force ? force === t : rx.test(s));
    const dim =
      num(s, /(?:^|[^\d])([123])\s*(?:维|d\b)/) ||
      (/三维|立方|cube|3-dimensional/.test(s) ? 3 : /二维|square|image|图像|2-dimensional/.test(s) ? 2 : 1);
    const vec = num(
      s,
      /(?:向量|数组|序列|元素)(?:加法|相加)?(?:的)?(?:长度|大小|长|总数|个数|数)?\s*(?:=|:|为|是|有|共|为\s*n\s*=)?\s*(\d+)/,
      /(?:length|长度|总元素数|n_elements|n\b)\s*(?:of(?: the)? vector|is|of|=|:|为|是|有)?\s*(\d+)/,
      /(\d+)\s*(?:个)?(?:向量)?(?:元素|像素|实数|点|elements?|real elements?|samples?)/,
      /共\s*(\d+)/,
    );
    const pairs = [...s.matchAll(/(\d+)\s*x\s*(\d+)/g)].map((m) => [+m[1], +m[2]]);
    let tilepair = dims(
      s,
      /(?:block(?:dim)?|线程块|块(?:大小|尺寸|宽高|维度|形状)?|block size)\s*(?:是|为|=|:|of|is|采用|为每块)?\s*[(]?\s*(\d+)\s*[x,]\s*(\d+)/,
    );
    let t = getBlock(s);
    const isOccup =
      /occupancy|占用率|驻留|(?:每|一个)\s*(?:个\s*)?sm|simt core|per (?:sm|multiprocessor)|\bsm(?:的|最多|上限|可|支持)|\bsm\b|\bsm['’]s/.test(
        s,
      );
    const isConv = /卷积|convol|halo|掩模|掩码宽|ghost (?:element|cell)|掩膜|滤波核/.test(s);
    if (
      ck('occ', /occupancy|占用率|驻留|residen|最多|maximum|up to|每\s*sm|每个\s*sm|simt core/) &&
      (force || (isOccup && number && !isConv && /线程|thread|块|block|每\s*sm/.test(s))) &&
      !/代码|kernel\s*\(/.test(s)
    ) {
      // Convert spelled-out element counts before extracting count × byte width.
      const counts =
        'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen'.split(
          ' ',
        );
      s = s.replace(/\b[a-z]+(?=\s+\d+\s*(?:bytes?|b)\s+(?:elements?|values?|items?|words?)\b)/g, (w) =>
        counts.includes(w) ? String(counts.indexOf(w) + 1) : w,
      );
      const m = num(
        s,
        /(?:resident threads per multiprocessor|threads per simt core)[\s:=]*(\d+)/,
        /(?:和|、|,|及|以及)\s*(\d{3,5})\s*(?:个)?线程(?!束|块)/,
        /(?:maximum number of threads|threads? per (?:sm|simt core)|线程(?:数)?(?:上限|最大值)|最大线程数|最多线程数|最大(?:驻留)?线程)[^,。;\d]{0,14}(\d+)/,
        /(?:sm|simt core|多处理器|最多|支持|容纳|至多|上限|up to)[^\d,。;]{0,12}(\d+)\s*(?:个)?\s*(?:线程(?!块|束)|threads?)/,
        /(\d+)\s*(?:个)?\s*(?:threads? (?:per|\/) (?:sm|multiprocessor)|线程\s*\/\s*sm)/,
        /(?:\d+)\s*(?:个)?\s*(?:块|blocks?|线程块)\s*(?:和|及|and|,|、|\s)\s*(\d+)\s*(?:个)?\s*(?:线程|threads?)/,
      );
      const l = num(
        s,
        /(?:resident blocks per multiprocessor)[\s:=]*(\d+)/,
        /(?:maximum number of (?:thread )?blocks|blocks? per (?:sm|simt core)|块数上限|最多块数|最大块数)[^,。;\d]{0,14}(\d+)/,
        /(?:sm|最多|至多|最大|上限|up to|及|和|,|、|and)[^\d,。;]{0,11}(\d+)\s*(?:个)?\s*(?:块|线程块|(?:thread )?blocks?)/,
        /(\d+)\s*(?:个)?\s*(?:blocks?|线程块|块)\s*\/\s*sm/,
      );
      const sh = mem(
        s,
        /(?:sm|simt core|共享内存|shared memory|共享存储)[^，,。;0-9]{0,13}(\d+(?:\.\d+)?)\s*(kib|kb|mib|mb)/,
        /(\d+(?:\.\d+)?)\s*(kib|kb|mib|mb)\s*(?:的)?\s*(?:shared\s*memory|共享内存|共享存储)/,
        /(\d+(?:\.\d+)?)\s*(kib|kb|mib|mb|b|bytes?|字节)\s*(?:的)?\s*(?:shared\s*memory|共享内存|共享存储)/,
        /(?:sm|simt core|共享内存|shared memory|共享存储)[^，,。;0-9]{0,13}(\d+(?:\.\d+)?)\s*(kib|kb|mib|mb|bytes?|b|字节)/,
      );
      const use = mem(
        s,
        /(?:每(?:个)?线程(?!块|束)|each thread(?! block)|每线程共享内存)[^\d。;,]{0,14}(\d+)\s*(kib|kb|bytes?|b|字节)/,
        /(\d+)\s*(b|bytes?|字节)[^。,;]{0,12}(?:\/\s*线程|per thread\b)/,
      );
      let fixed = mem(
        s,
        /(?:每(?:个)?(?:线程)?块(?:中)?(?:还|另|额外|再|占|使用|需要|需|申请|分配|共享内存)|each (?:thread )?block (?:needs|uses|has|requires)|额外|另需|通信区)[^,。;\d]{0,15}(\d+(?:\.\d+)?)\s*(kib|kb|bytes?|b|字节)/,
        /(\d+(?:\.\d+)?)\s*(kib|kb|b|bytes?|字节)(?:\s*shared memory|的共享内存|共享内存)?\s*(?:per block|\/\s*块)/,
      );
      let pairA = s.match(
          /(?:每(?:个)?线程(?!块)|each thread)[^,。;\d]{0,10}(\d+)(?:\s*(?:个|x)\s*|\s+)(\d+)\s*[- ]?(?:byte|字节|b)/,
        ),
        pairC = s.match(
          /(?:每(?:个)?(?:线程)?块|each block)[^,。;\d]{0,10}(\d+)(?:\s*(?:个|x)\s*|\s+)(\d+)\s*[- ]?(?:byte|字节|b)/,
        );
      const r = num(
        s,
        /(?:寄存器)\s*每(?:个)?线程\s*(?:用|占|为)?\s*(\d+)/,
        /(?:每(?:个)?线程(?!块|束)|each thread(?! block))[^,。;\d]{0,13}(\d+)\s*(?:个)?\s*(?:寄存器|registers?)/,
        /(\d+)\s*(?:registers? per thread|个?寄存器\s*\/\s*线程)/,
      );
      const regs = num(
        s,
        /(?:total number of (?:4byte )?registers)[^,。;\d]{0,10}(\d+)/,
        /(?:sm|共有|总共|总计|总寄存器|total number of (?:4-byte )?registers)[^,。;\d]{0,10}(\d+)\s*(?:个)?\s*(?:寄存器|registers?)/,
        /(\d{4,})\s*(?:个)?\s*(?:32位|32-bit|4-byte)?\s*(?:寄存器|registers?)/,
      );
      if (!fixed)
        fixed = mem(
          s,
          /(?:每(?:个)?(?:线程)?块|each block)\s*(?:另(?:需|占)?|还需|固定|额外)?\s*(\d+)\s*(kib|kb|b|字节)/,
        );
      if (!t && tilepair.length) t = tilepair[0] * tilepair[1];
      let limW =
        num(
          s,
          /(\d+)\s*(?:个)?\s*(?:线程束|warps?)\s*(?:\/|per)\s*sm/,
          /(?:sm|流式多处理器)[^\d,。;]{0,10}(\d+)\s*(?:个)?\s*(?:线程束|warps?)/,
        ) || 0;
      if (!m && !limW && /总共|一共|并发/.test(s) && !force) return null;
      const bytesR = num(s, /each thread needs (\d+)byte in registers/),
        bytesS = num(s, /(\d+)byte in shared memory/);
      let vars = ans({
        M: m || (limW ? limW * warp : undefined),
        L: l || 0,
        T: t,
        U: warp,
        S: sh || 0,
        A: pairA ? +pairA[1] * pairA[2] : bytesR && bytesS ? bytesS : use || 0,
        C: pairC ? +pairC[1] * pairC[2] : fixed || 0,
        J: r || (bytesR && /4byte registers/.test(s) ? bytesR / 4 : 0),
        P: regs || 0,
        smW: limW,
      });
      let { M, L, T, U, S, A, C, J, P, smW } = vars;
      const cap = (n) =>
        Math.min(
          fl(M / n),
          L || Infinity,
          S && n * A + C ? fl(S / (n * A + C)) : Infinity,
          J && P ? fl(P / (n * J)) : Infinity,
          fl((smW || fl(M / U)) / ceil(n / U)),
        );
      if (!force && /which of the following assignments|哪些.*配置.*可行|哪些方案可行/.test(s)) return null;
      if (!T && M && Object.keys(x.opts).length >= 2 && /largest|most|maximize|最高|最大|最佳|最多/.test(s)) {
        let c = Object.entries(x.opts)
          .map(([k, v]) => [k, numeric(v)])
          .filter(([k, n]) => pos(n) && n <= 1024);
        if (c.length === Object.keys(x.opts).length) {
          let max = Math.max(...c.map(([k, n]) => cap(n) * n)),
            ids = c.filter(([k, n]) => cap(n) * n === max).map((a) => a[0]);
          return {
            ...result(
              'occ',
              ids.join('、') + ' · 最多 ' + max + ' 个驻留线程',
              c.map(([k, n]) => k + '　' + n + ' × ' + cap(n) + ' 块 = ' + n * cap(n) + ' 线程'),
              {},
              '仅按题给资源比较。',
            ),
            letter: ids,
          };
        }
      }
      if (
        ![L, S, A, C, J, P, smW].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        !pos(M, T, U) ||
        (J && !P) ||
        (S && !A && !C) ||
        (!S && (A || C)) ||
        (!L && !S && !J && !smW)
      )
        return need(
          'occ',
          vars,
          '给出每 SM 线程上限、每块线程数，以及至少一种块数、寄存器或共享内存限制。用量和容量要配对，未知限制留 0。',
        );
      const st = T * A + C,
        ww = ceil(T / U),
        mw = smW || fl(M / U),
        lim = [
          ['线程数', fl(M / T)],
          ['束数', fl(mw / ww)],
        ];
      if (L) lim.push(['块数', L]);
      if (st && S) lim.push(['共享内存', fl(S / st)]);
      if (P && J) lim.push(['寄存器', fl(P / (T * J))]);
      let high = cap(T),
        fraction = (high * ww) / mw;
      if (!Number.isFinite(fraction) || !mw || T > 1e6 || U > 1024 || !Number.isSafeInteger(st))
        return need('occ', vars, '检查块大小、束宽和资源数值。');
      let steps = [];
      if (st)
        steps.push(
          '每块共享内存 = ' +
            T +
            ' × ' +
            A +
            ' + ' +
            C +
            ' = ' +
            st +
            ' B。共享容量可放 ⌊' +
            S +
            ' / ' +
            st +
            '⌋ = ' +
            fl(S / st) +
            ' 块。',
        );
      if (P && J)
        steps.push(
          '每块寄存器数 = ' +
            T +
            ' × ' +
            J +
            ' = ' +
            T * J +
            '，上限 ⌊' +
            P +
            ' / ' +
            T * J +
            '⌋ = ' +
            fl(P / (T * J)) +
            ' 块。',
        );
      steps.push(
        '各项允许的块数为 ' +
          lim.map(([k, v]) => k + ' ' + v).join('，') +
          '。取最小值 ' +
          high +
          '，限制项为' +
          lim
            .filter((a) => a[1] === high)
            .map((a) => a[0])
            .join('、') +
          '。',
      );
      steps.push(
        '实际驻留 ' +
          high * T +
          ' 个线程。理论占用率 = ' +
          high +
          ' × ' +
          ww +
          ' 束 / ' +
          mw +
          ' 束 = ' +
          f(fraction * 100) +
          '%。' +
          (st ? '驻留块合计使用 ' + high * st + ' B 共享内存。' : ''),
      );
      let resByThread =
        /多少(?:个)?线程(?!块|束)|how many threads(?! per)|驻留线程数/.test(s) && !/占用率|occupancy/.test(s);
      let resByMem = /用了多少.*共享|多少(?:字节|.*)?共享内存|how much share(?:d)? memory/.test(s) && !!st;
      let resByWarp = /多少(?:个)?(?:warp|线程束)|how many warps/.test(s) && !/占用率|occupancy/.test(s);
      let byBlocks =
        /多少(?:个)?(?:线程)?块|how many (?:thread )?blocks|最多.*?几块|块数是多少/.test(s) &&
        !/占用率|occupancy/.test(s);
      let shown = resByMem
        ? high * st + ' B / SM'
        : resByThread
          ? high * T + ' 个驻留线程 / SM'
          : resByWarp
            ? high * ww + ' 个驻留束 / SM'
            : high
              ? high + ' 块 / SM，理论占用率 ' + f(fraction * 100) + '%'
              : '无法驻留一个完整块';
      return result(
        'occ',
        shown,
        steps,
        vars,
        '按线程束计，假设未给出的资源不限制驻留，忽略分配粒度。容量 KB 按 KiB 解释。',
        resByMem ? high * st : resByThread ? high * T : resByWarp ? high * ww : byBlocks ? high : fraction,
        !(byBlocks || resByMem || resByThread || resByWarp),
      );
    }
    if (
      ck('branch', /发散|分歧|diverg/) &&
      /threadidx\.x|\btid\b|laneid/.test(s) &&
      !/归约|reduc|&&|\|\||else if/.test(s)
    ) {
      const test = s.match(
        /\b(threadidx\.x|tid|laneid)\s*(?:([%&])\s*(\d+)\s*\)?\s*)?(==|!=|<=|>=|<|>)\s*(\d+)\b/,
      );
      if (test && t && !tilepair.length && !/0x|>>|<<|\bfor\s*\(|blockidx|while|维度/.test(s)) {
        const [_, ref, op, r, cmp, c] = test;
        let vars = ans({ T: t, U: warp }),
          { T, U } = vars;
        if (!pos(T, U) || T > 65536 || U > 1024 || (op === '%' && +r === 0)) return null;
        let yes = 0,
          mixed = 0,
          whole = 0,
          all = ceil(T / U);
        for (let i = 0; i < T; i += U) {
          let ct = 0;
          for (let j = i; j < Math.min(T, i + U); j++) {
            let z = ref === 'laneid' ? j % U : j,
              val = op === '%' ? z % +r : op === '&' ? z & +r : z;
            ct += +{
              '==': val === +c,
              '!=': val !== +c,
              '>': val > +c,
              '<': val < +c,
              '>=': val >= +c,
              '<=': val <= +c,
            }[cmp];
          }
          yes += ct;
          if (ct === Math.min(U, T - i)) whole++;
          else if (ct) mixed++;
        }
        return {
          ...result(
            'branch',
            mixed + ' 束发生发散',
            [
              '按每束 ' + U + ' 个线程分组，在一个一维线程块中分别判断 ' + test[0] + '。',
              '真分支共 ' +
                yes +
                ' 个线程。整束为真 ' +
                whole +
                ' 束，整束为假 ' +
                (all - whole - mixed) +
                ' 束，混合 ' +
                mixed +
                ' 束。',
            ],
            vars,
            '按单个线程块、单一分支判断。tid 视为块内线性线程号，laneid 为束内编号。',
            mixed,
          ),
          pages: pgs('138a 140a 141b'),
        };
      }
    }
    if (
      ck(
        'footprint',
        /占.*(?:字节|内存|空间)|多少字节|数组多大|缓冲区多大|size of .* (?:data|buffer|array)|how many bytes/,
      ) &&
      pairs.length === 1 &&
      !isConv &&
      !/带宽|突发|寄存器|matrix multip|矩阵乘法|channel|通道|padding|填充|对齐/.test(s) &&
      /int\b|float\b|double\b|fp32|fp64|int32|int64|半精度|单精度|双精度/.test(s)
    ) {
      const v = ans({
        nrow: pairs[0][0],
        ncol: pairs[0][1],
        Z:
          num(s, /(?:每个|每元素|each)[^,。;\d]{0,9}(\d+)\s*(?:b|字节|bytes?)/) ||
          (/double|int64|fp64|双精度/.test(s) ? 8 : /fp16|half|半精度/.test(s) ? 2 : 4),
      });
      let { nrow: h, ncol: w, Z } = v,
        n = h * w * Z;
      if (!pos(h, w, Z) || !Number.isSafeInteger(n)) return null;
      return {
        ...result(
          'footprint',
          n + ' B（' + f(n / 1024) + ' KiB）',
          [
            '元素个数 = ' + h + ' × ' + w + ' = ' + h * w + '。',
            '各占 ' + Z + ' B，总量为 ' + h * w + ' × ' + Z + ' = ' + n + ' B。',
          ],
          v,
          '按单个密排二维数组或每线程一个元素计算，不含额外缓冲区。',
          n,
        ),
        pages: pgs('109b 110a 111b'),
      };
    }

    if (
      ck(
        'grid',
        /warp|线程束|发散|分歧|越界|grid|网格|启动|线程数|线程总数|多少.*?线程|边界|多少块|how many threads|how many blocks|picturekernel|wraps/,
      ) &&
      (force ||
        (number &&
          !isConv &&
          !/矩阵乘法.*分块|bank conflict|存储体|每个线程计算.*两|每.*线程.*两个|reduce|reduction|归约|规约|num_warps|triton|共享内存.*(?:冲突|步长)|(?:访问|指令).*事务|全局.*合并|%|[&|]{1}\s*[0-9]|(?:tid|threadidx\.x)\s*[<>]|每线程(?:计算|处理)(?:多个|[2-9])|分支指令|归并/.test(
            s,
          )))
    ) {
      const image = /图像|图宽|图高|图片|picture|pixels?|image|矩阵|matrix/.test(s);
      const sizeBlock = num(s, /(?:\bblockdim\.x|块宽|bx)\s*(?:=|:|为)?\s*(\d+)/),
        heightBlock = num(s, /(?:\bblockdim\.y|块高|by)\s*(?:=|:|为)?\s*(\d+)/);
      const W = num(
        s,
        /(?:图像宽|图宽|图片宽|横向|宽度|宽|width|(?:^|\s)w)\s*(?:度|为|是|=|:|is|of)?\s*(\d+)/,
        /(\d+)\s*(?:pixels?\s*)?(?:in|along)\s*(?:the )?x\b/,
        /\bn(?:'s value is|\s*=)\s*(\d+)/,
      );
      const H = num(
        s,
        /(?:图像高|图高|图片高|高度|纵向|高|height|(?:^|\s)h)\s*(?:度|为|是|=|:|is|of)?\s*(\d+)/,
        /(\d+)\s*(?:pixels?\s*)?(?:in|along)\s*(?:the )?y\b/,
        /\bm(?:'s value is|\s*=)\s*(\d+)/,
      );
      // Grid coverage by one worker per element does not hold for packed workers.
      if (/(?:每个?线程|线程[a-z])(?:负责|计算|处理|装入)(?:连续的?)?(?:[2-9]|\d{2,})个?(?:项|元素|像素)|同时越界|均越界|都越界/.test(s.replace(/\s/g, ''))) return null;
      const BL = num(
        s,
        /(\d+)\s*(?:个)?\s*(?:线程块|(?:thread )?blocks?)\b/,
        /(\d+)\s*个(?:线程)?块/,
        /(?:共|launch(?:ed)?|启动)\s*(\d+)\s*(?:个)?\s*(?:块|blocks?)/,
      );
      let block = tilepair.length
        ? tilepair
        : pairs.length > 1
          ? [...pairs].sort((u, v) => u[0] * u[1] - v[0] * v[1])[0]
          : (W || H || !image) && pairs.length
            ? pairs[0]
            : [];
      let sz = pairs.find((z) => z[0] !== block[0] || z[1] !== block[1]) || [];
      const onlyBlock =
        !W &&
        !H &&
        !vec &&
        !sz.length &&
        !BL &&
        !image &&
        /线程块|block/.test(s) &&
        /warp|线程束/.test(s) &&
        !/发散|diverg|分歧|网格|grid|总共|总计/.test(s);
      let v = ans({
        W: W ?? sz[0] ?? vec ?? (onlyBlock ? (sizeBlock ?? block[0] ?? t) : undefined),
        H: H ?? sz[1] ?? (onlyBlock ? (heightBlock ?? block[1] ?? 1) : 1),
        B: sizeBlock ?? block[0] ?? t,
        Y: heightBlock ?? block[1] ?? 1,
        U: warp,
      });
      if (BL && !v.W && v.B && pos(BL, v.B, v.Y, v.U) && !ov.W) {
        let vars = ans({ BL, B: v.B, Y: v.Y, U: v.U }),
          { B, Y, U } = vars;
        if (/(?:最后(?:一|1)?个?|末尾)(?:启动的)?线程的?(?:全局)?(?:编号|下标|索引)|最大(?:的)?全局(?:编号|下标|索引)/.test(s.replace(/\s/g, ''))) return null;
        let c = ceil((B * Y) / U);
        return result(
          'grid',
          vars.BL * c + ' 个线程束，' + vars.BL * B * Y + ' 个线程',
          [
            '每块 ⌈' + B + ' × ' + Y + ' / ' + U + '⌉ = ' + c + ' 束，每块独立向上取整。',
            '总束数 = ' + vars.BL + ' × ' + c + ' = ' + vars.BL * c + '。',
          ],
          vars,
          '',
          /线程束|warp/.test(s) ? vars.BL * c : vars.BL * B * Y,
        );
      }
      let { B, Y, U } = v,
        w = v.W,
        h = v.H;
      if (!pos(w, h, B, Y, U)) {
        if (
          (image || vec || force) &&
          /多少|几|求|算|how many|what|网格/.test(s) &&
          (block.length || t || W || vec || force)
        )
          return need('grid', v, '请给出数据和线程块的形状。一维问题将高填 1，二维按宽 × 高输入。');
        return null;
      }
      if (B * Y > 65536 || U > 1024 || !Number.isSafeInteger((w + B) * (h + Y) * U))
        return need('grid', v, '识别的规模超出计算范围，请检查参数。');
      let { gx, gy, warps, all, split, idle, r, b, c, valid } = baseGrid(w, h, B, Y, U);
      const total = gx * gy * B * Y,
        invalid = total - w * h;
      let steps = [
        '网格 = ⌈' +
          w +
          '/' +
          B +
          '⌉ × ⌈' +
          h +
          '/' +
          Y +
          '⌉ = ' +
          gx +
          ' × ' +
          gy +
          '，共 ' +
          gx * gy +
          ' 块。',
        '每块 ' +
          B * Y +
          ' 线程，⌈' +
          B * Y +
          ' / ' +
          U +
          '⌉ = ' +
          warps +
          ' 束。共 ' +
          all +
          ' 束，启动 ' +
          total +
          ' 线程，越界 ' +
          invalid +
          ' 个。',
      ];
      if (h === 1 && Y === 1)
        steps.push(
          '末块有效 ' + valid + ' 个线程。按每束 ' + U + ' 个线程检查有效/越界掩码，仅混合的束算发散。',
        );
      else
        steps.push(
          '按每束逐个检查线程坐标。右缘（去角）' +
            (gy - 1) +
            ' × ' +
            r +
            '，下缘（去角）' +
            (gx - 1) +
            ' × ' +
            b +
            '，右下角 ' +
            c +
            '，合计 ' +
            split +
            ' 束发散。',
        );
      steps.push(
        '边界发散 ' +
          split +
          ' 束，整束越界 ' +
          idle +
          ' 束。末块有效 / 越界线程 = ' +
          valid +
          ' / ' +
          (B * Y - valid) +
          '。',
      );
      let mode = /发散|分歧|diverg/.test(s)
        ? [split, split + ' 个线程束发散']
        : /(?:多少|几个|how many).*?(?:线程束|warp|wrap)|(?:总|共)\s*(?:warp|线程束)|warps?\s*(?:总)?(?:数|数量)|总束数|线程束(?:总)?数/.test(
              s,
            )
          ? [all, all + ' 个线程束']
          : /越界线程|多少.*?越界|invalid thread/.test(s)
            ? [invalid, invalid + ' 个线程越界']
            : /网格|块数|多少(?:个)?(?:线程)?块|几个(?:线程)?块|how many (?:thread )?blocks/.test(s) &&
                !/线程数|how many threads|多少.*线程(?!块)|几条线程/.test(s)
              ? [gx * gy, '网格 ' + gx + ' × ' + gy + '，共 ' + gx * gy + ' 块']
              : [total, '共启动 ' + total + ' 个线程'];
      return result(
        'grid',
        mode[1],
        steps,
        v,
        '一线程一元素，x 优先，按最少完整块覆盖。只检查坐标边界引起的发散。' +
          (B * Y > 1024 ? ' 该块超过常见 CUDA 每块 1,024 线程上限。' : ''),
        mode[0],
      );
    }

    if (
      force === 'conv' ||
      force === 'tile' ||
      (isConv &&
        number &&
        /次|宽|长|边|大小|输入|输出|一维|二维|三维|1d|2d|3d|多少|计算|乘|元素|how|what|mask|halo/.test(s))
    ) {
      const mask = s.match(
        /(?:mask|掩模|掩码|掩膜|卷积核|核|m\s*=)\s*(?:为|是|:|=)?\s*[\[{(]([ \d.+,;/-]+)[\]})]/,
      );
      const signal = s.match(
        /(?:array(?: n)?|输入(?:序列)?|序列|信号|n\s*=)\s*(?:为|是|:|=)?\s*[\[{(]([ \d.+,;/-]+)[\]})]/,
      );
      const unpack = (m) =>
        m[1]
          .trim()
          .split(/[ ,;]+/)
          .map((n) => {
            if (n[0] === '-') return -numeric(n.slice(1));
            return numeric(n);
          });
      if (mask && signal) {
        const v = unpack(signal),
          m = unpack(mask);
        if (
          !v.length ||
          v.length > 2048 ||
          !m.length ||
          m.length > 511 ||
          !v.concat(m).every(Number.isFinite) ||
          m.length % 2 === 0 ||
          /步[长幅][为是= ]*[2-9]|stride [2-9]|valid|full convolution|有效卷积|完全卷积|全卷积|无填充|不补零|不填充|膨胀|dilation/.test(s)
        )
          return null;
        if (/数学卷积|翻转后|flip the/.test(s)) m.reverse();
        const r = fl(m.length / 2),
          a = v.map((_, i) => m.reduce((acc, w, j) => acc + (v[i + j - r] || 0) * w, 0)),
          k = num(s, /p\[(\d+)\]/);
        return result(
          'conv',
          k != null && k < a.length
            ? 'P[' + k + '] = ' + f(a[k])
            : 'P = [' + a.map((x) => f(x)).join(', ') + ']',
          [
            '按步幅 1，居中补零。实际使用的权重为 [' + m.map((z) => f(z)).join(', ') + ']。',
            'P[i] = Σ N[i+j−' + r + '] × M[j]，越界输入按零计。',
            '输出 [' + a.map((z) => f(z)).join(', ') + ']。',
          ],
          {},
          '按讲义 P160 直接使用掩模顺序，数组从下标 0 开始。',
          k != null ? a[k] : null,
        );
      }
      if (mask && !signal && !/次数|元素个数/.test(s)) return null;
      let k = num(
        s,
        /(?:mask|filter|kernel)(?:\s*\w+){0,4}\s+with\s+(\d+)\s*elements/,
        /(\d+)(?:x\d+)?\s*filter\b/,
        /(?:掩模|掩膜|掩码|滤波器|卷积核|核)(?:的)?(?:边长|宽度|尺寸|宽|大小|长|长为)?[为是:=\s]*(\d+)/,
        /(?:mask|kernel)(?:\s+(?:width|size|of size|is a cube with|of width|has|is))?[^0-9,。;]{0,10}(\d+)/,
        /(?:^|[ ,])(?:m|k)\s*=\s*(\d+)/,
        /(\d+)\s*(?:x\d+)?\s*(?:掩模|掩码|卷积核|mask)/,
      );
      let n = num(
        s,
        /(?:输入(?:数组|信号|矩阵)?|数组|信号|序列|矩阵)(?:的)?(?:长度|尺寸|边长|长|大小|宽度|宽)?[为是:=\s]*(\d+)/,
        /(?:length|array of size|阵列长度|长度|输入宽|^n\b| n\b)\s*(?:为|是|=|:|为\s*n\s*=|of)?\s*(\d+)/,
      );
      if (/掩模|掩码|卷积核|mask/.test(s) && !k) k = pairs.at(-1)?.[0];
      if (!n && pairs.length > 1) n = pairs[0][0];
      if (
        pairs.some(([a, b]) => a !== b) ||
        (/输出.*(?:多大|尺寸)|output (?:size|dimension)/.test(s) && !/分块|tile|复用|乘法|multipli/.test(s))
      )
        return null;
      if (
        /步(?:幅|长)\s*(?:为|=|是)?\s*(?:[2-9]|\d{2})|stride\s*(?:is|of|=)?\s*[2-9]|空洞率\s*[2-9]|不补零|有效卷积|\bvalid\s*(?:mode|convolution)|full convolution/.test(
          s,
        )
      )
        return null;
      let o = num(
        s,
        /output tile is a (?:square|cube) with (\d+) elements/,
        /(?:输出(?:分块|块|tile|矩阵)?|output tile)(?:尺寸|边长|的边长|宽度|宽|长|大小| width| of size)?[^,。;\d]{0,16}(\d+)/,
        /\bt\s*=\s*(\d+)/,
        /(\d+)\s*(?:个)?(?:元素的|elements? (?:on |in )?)?输出/,
      );
      const d = dim;
      if (force === 'tile' || /分块|输出块|tiled|tile width|output tile|input tile/.test(s)) {
        let { D: dimv, O, K } = ans({ D: d, O: o, K: k }),
          v = { D: dimv, O, K };
        if (!pos(dimv, O, K) || dimv > 3)
          return need('tile', v, '请给出维度（1、2、3）、输出分块边长以及掩模边长。');
        const inp = O + K - 1,
          total = inp ** dimv,
          loads = (K * O) ** dimv,
          rate = loads / total;
        if (!Number.isSafeInteger(loads) || !Number.isSafeInteger(total)) return null;
        let reuse = /复用|减少|比值|平均|ratio|average/.test(s);
        return result(
          'tile',
          reuse ? '输入平均复用 ' + f(rate, 4) + ' 次' : '输入边长 ' + inp + '，共 ' + total + ' 个元素',
          [
            '边长 = ' +
              O +
              ' + ' +
              K +
              ' − 1 = ' +
              inp +
              '，输入分块有 ' +
              inp +
              '^' +
              dimv +
              ' = ' +
              total +
              ' 个元素。',
            '输出计算使用 ' +
              loads +
              ' 个输入项，理想共享内存复用比 = ' +
              loads +
              ' / ' +
              total +
              ' ≈ ' +
              f(rate, 5) +
              '。',
          ],
          v,
          '各维等长、步幅 1、无空洞、整个输入块只加载一次且不含虚拟元素。',
          reuse
            ? rate
            : /(?:多少|几)(?:个)?元素|(?:多少|几)(?:个)?输入|number of elements|how many elements/.test(s)
              ? total
              : inp,
          false,
          reuse,
        );
      }
      if (!n && !k && !force) return null;
      const v = ans({ D: d, N: n, K: k }),
        { D: dv, N, K } = v;
      if (!pos(dv, N, K) || dv > 3 || K % 2 === 0)
        return need('conv', v, '请给出输入长度或边长、奇数核宽和维度。偶数核需要指定左右补齐量。');
      let r = (K - 1) / 2,
        j = Math.min(r, N - 1),
        one = N * (2 * j + 1) - j * (j + 1),
        valid = one ** dv,
        all = (N * K) ** dv,
        halo = (N + K - 1) ** dv - N ** dv;
      if (!Number.isSafeInteger(all) || !Number.isSafeInteger(halo)) return null;
      let skip =
        /跳过|忽略|不(?:把|与|含|计|考虑|做|乘|处理|进行|算|包括)|仅(?:做|计|算)|有效乘法|不参与|排除|省略|无需|not treated|without|skip|exclude/i.test(
          s,
        );
      let incl = /也计|计入|包含|算入|参与乘法|包括|计乘|也乘|均执行|也算|treated as|including|include/.test(
        s,
      );
      let hh =
        /多少.*(?:halo|补零格|补零单元|虚拟单元)|halo (?:cells|elements)|填充单元|外圈格/.test(s) &&
        !/乘法|乘零|multipli/.test(s);
      let ret = hh ? halo : skip ? valid : incl ? all : null;
      const title = hh
        ? halo + ' 个补零单元'
        : skip
          ? valid + ' 次有效乘法'
          : incl
            ? all + ' 次乘法'
            : '跳过补零 ' + valid + ' 次，计入补零 ' + all + ' 次';
      let steps = [
        '半径 r = (' +
          K +
          ' − 1) / 2 = ' +
          r +
          '。补零单元数为 ' +
          halo +
          '，计入补零的总乘法数为 ' +
          all +
          '。',
        '每一维的有效配对数 = ' +
          N +
          ' × ' +
          (2 * j + 1) +
          ' − ' +
          j +
          ' × ' +
          (j + 1) +
          ' = ' +
          one +
          '。' +
          (j !== r ? '核半径超过输入范围，最大有效偏移取 ' + j + '。' : ''),
      ];
      if (N <= 32 && dv === 1)
        steps.push(
          '逐个输出的有效乘法数为 ' +
            Array.from({ length: N }, (_, i) => 1 + Math.min(i, r) + Math.min(N - 1 - i, r)).join(' + ') +
            ' = ' +
            valid +
            '。',
        );
      if (dv > 1) steps.push('各维有效配对数相乘，' + one + '^' + dv + ' = ' + valid + ' 次。');
      return result(
        'conv',
        title,
        steps,
        v,
        '假设输出与输入同尺寸，居中补零，步幅 1，无空洞。一个零可被多次访问。',
        ret,
      );
    }
    if (
      ck('bank', /bank.*冲突|bank conflict|存储体冲突|bank\s*冲突|存储体|合并访存|coalesc|事务段/) &&
      (force ||
        /步长|stride|间隔|跨距|a\s*\[|连续访问|连续读取|连续的?\s*(?:float|int|字)|连续地址|按列|列访问/.test(
          s,
        )) &&
      number
    ) {
      let stride = num(
        s,
        /(?:步长|stride|间隔|跨距)(?:为|是|=|:| of| is)?\s*(\d+)(?![\d.]*\s*(?:b|字节))/,
        /\[\s*(\d+)\s*\*\s*(?:i|t|tid|lane)/,
        /(?:tid|lane|i|tx)\s*\*\s*(\d+)\s*\]/,
      );
      let bytes = num(s, /(?:步长|stride|间隔|跨距)(?:为|是|=|:| of| is)?\s*(\d+)\s*(?:b|字节)/);
      if (stride == null && /按列|列访问/.test(s) && !/double|fp64|64位/.test(s))
        stride = num(s, /\[\d+\]\s*\[(\d+)\]/);
      if (stride == null && /连续|consecutive|\[\s*(?:i|t|tid|lane)\s*\]/.test(s)) stride = 1;
      let vars = ans({
        V: num(s, /(\d+)\s*(?:个)?\s*(?:存储体|banks?)/, /(?:存储体数|bank数量|bank数)[为是=: ]*(\d+)/) || 32,
        U: num(s, /(\d+)\s*(?:个)?(?:活跃)?线程(?!块|束)/) || warp,
        word: num(s, /(?:每(?:个)?(?:存储体|bank)|体宽|bank width)[^\d,。;]{0,6}(\d+)/) || 4,
        F: stride ?? (bytes != null ? bytes / 4 : undefined),
        G: num(s, /(?:从|起始字号|offset)[^\d,。;]{0,5}(\d+)\s*(?:个)?(?:字(?!节)|号)/) || 0,
        X:
          num(
            s,
            /(\d+)\s*(?:字节|b|bytes?)\s*(?:的)?(?:事务段|段|transaction|segment)/,
            /(?:段长|事务段|事务大小|segment size)[^\d,。;]{0,5}(\d+)/,
          ) || 32,
      });
      let { V, U, word, F, G, X } = vars;
      if (bytes != null && ov.F == null) vars.F = F = bytes / word;
      if (
        !pos(V, U, word, X) ||
        !Number.isSafeInteger(F) ||
        F < 0 ||
        U > 1024 ||
        !Number.isSafeInteger(G) ||
        X % word !== 0
      )
        return need('bank', vars, '填写一组同时访问的线程数、存储体数、每个存储体的字节宽度和按字计的步长。');
      let banks = new Map(),
        segs = new Set(),
        trace = [];
      for (let i = 0; i < U; i++) {
        let w = G + i * F,
          b = w % V;
        if (!banks.has(b)) banks.set(b, new Set());
        banks.get(b).add(w);
        segs.add(fl((w * word) / X));
        if (i < 10) trace.push(b);
      }
      let n = Math.max(...[...banks.values()].map((x) => x.size)),
        co = /全局|事务段|global|coalesc|合并访存/.test(s) && !/冲突|bank/.test(s);
      return result(
        'bank',
        co
          ? '覆盖 ' + segs.size + ' 个事务段'
          : n === 1
            ? F === 0
              ? '同字读取可广播，无冲突'
              : '无存储体冲突'
            : n + ' 路存储体冲突',
        [
          '存储体号 = (' + G + ' + ' + F + ' × lane) mod ' + V + '。前几项为 ' + trace.join('、') + '。',
          '共触及 ' + banks.size + ' 个存储体。每体最多要读 ' + n + ' 个不同字。',
          '若同样的访问模式用于全局内存，则覆盖 ' + segs.size + ' 个 ' + X + ' B 对齐段。',
        ],
        vars,
        '假设每线程读一个对齐字，单端口、同字可广播，起始字号默认 0。多字访问须分指令分析。',
        co ? segs.size : n,
      );
    }
    if (ck('fft', /fft|傅里叶/) && /实数|real |r2c|复数/.test(s) && number) {
      let v = ans({
        N:
          vec ||
          num(
            s,
            /(\d+)\s*(?:个)?(?:点|实|real|samples|point)/,
            /(?:fft|r2c)(?:\s*length| 长度)?[ :=为]+(\d+)/,
          ),
      });
      if (!pos(v.N))
        return result(
          'fft',
          '⌊N/2⌋ + 1 个复数',
          ['一维 N 个实数的频谱具有共轭对称性，保留频率下标 0 到 ⌊N/2⌋。'],
          {},
          '按实数到复数的 R2C 非冗余输出计。',
        );
      return result(
        'fft',
        fl(v.N / 2) + 1 + ' 个复数',
        [
          '一维实数到复数的频谱共轭对称，保留 k=0 到 ⌊N/2⌋。',
          '⌊' + v.N + '/2⌋ + 1 = ' + (fl(v.N / 2) + 1) + '。',
        ],
        v,
        '按 R2C 非冗余输出计。',
        fl(v.N / 2) + 1,
      );
    }
    if (ck('bw', /带宽|bandwidth|hbm|显存位宽/) && /mhz|ghz|兆赫|频率|位宽|bit.wide/.test(s) && number) {
      let v = ans({
        Q: mem(s, /(\d+(?:\.\d+)?)\s*(mhz|ghz|兆赫)/),
        E: num(s, /(\d+)\s*[- ]?(?:bit|位)/, /(?:位宽|总线宽度|bus width)[ =为是:]*(\d+)/),
      });
      let hz = s.match(/(\d+(?:\.\d+)?)\s*(mhz|ghz|兆赫)/);
      if (hz && ov.Q == null) v.Q = +hz[1] * (hz[2] === 'ghz' ? 1000 : 1);
      if (!Number.isFinite(v.Q) || v.Q <= 0 || !pos(v.E))
        return need('bw', v, '需要实际时钟频率（MHz）和总线位宽（bit）。');
      let rate = /有效频率|等效频率|effective clock|single data rate|单倍/.test(s) ? 1 : 2,
        bw = (v.Q * rate * v.E) / 8 / 1000;
      return result(
        'bw',
        f(bw) + ' GB/s',
        [
          '每次传输 ' + v.E + ' / 8 = ' + v.E / 8 + ' B。',
          '理论峰值 = ' + v.Q + ' × 10⁶ × ' + rate + ' × ' + v.E + ' / 8 = ' + f(bw) + ' × 10⁹ B/s。',
        ],
        v,
        rate === 2 ? '按双倍数据率及实际时钟计算，GB 使用十进制。' : '所给速率按已计入数据率的值处理。',
        bw,
        false,
        true,
      );
    }

    if (ck('simd', /归约|规约|reduction|reduc[eE]/) && /发散|diverg|多少束|多少个warp/.test(s) && number) {
      const inter = /交错|朴素|简单|simple|interleav|naive|tid\s*%/.test(s),
        half = /连续|折半|改进|半区|improved|sequential/.test(s);
      let v = ans({
        T: t || num(s, /(\d+)\s*个?\s*(?:线程(?!束)|threads?)/),
        U: warp,
        it: num(
          s,
          /第\s*(\d+)\s*(?:轮|次|步)/,
          /(\d+)(?:st|nd|th|rd)\s+(?:iteration|step)/,
          /iteration\s*(\d+)/,
        ),
      });
      const { T, U, it } = v;
      if (inter === half) return null;
      if (!pos(T, U, it) || T > 65536 || !Number.isInteger(Math.log2(T)) || it > Math.log2(T))
        return need('simd', v, '请核对块内线程数（2 的幂）、束宽和从 1 开始的轮次。');
      const gap = 2 ** it,
        active = T / gap;
      let diff = 0;
      for (let j = 0; j < T; j += U) {
        let on = 0;
        for (let a = j; a < Math.min(T, j + U); a++) on += +(inter ? a % gap === 0 : a < active);
        if (on > 0 && on < Math.min(U, T - j)) diff++;
      }
      return result(
        'simd',
        diff + ' 束发生发散',
        [
          '第 ' + it + ' 轮有 ' + T + ' / 2^' + it + ' = ' + active + ' 个加法线程。',
          inter
            ? '交错式的条件是 tid % ' + gap + ' == 0，步长 ' + gap / 2 + '。'
            : '连续半区的条件是 tid < ' + active + '。',
          '每 ' + U + ' 个线程分为一束。逐束检查同一束内既有真又有假的情况，得到 ' + diff + ' 束。',
        ],
        v,
        '按基本归约算法，每一轮活跃线程数减半。',
        diff,
      );
    }
    if (
      ck('mm', /分块矩阵乘|矩阵乘法|tiled matrix|矩阵分块|matmul|tile_width/) &&
      number &&
      /共享内存|shared memory|阶段|几轮|phase|访存量|读.*降|读取量|减少.*倍|reduction of memory bandwidth/.test(
        s,
      ) &&
      !/占用率|occupancy|寄存器|padding|填充|转置|冲突|异步|double.buffer|双缓冲/.test(s)
    ) {
      const v = ans({
        TILE:
          num(s, /(?:tile_width|tile width|分块(?:宽|大小|边长)?|块宽|t)\s*(?:=|:|为|is|of)?\s*(\d+)/) ||
          pairs.find((a) => a[0] === a[1] && a[0] <= 64)?.[0],
        N:
          num(s, /(?:n|k|阶数|内维|矩阵边长)\s*[为=:是]\s*(\d+)/, /(\d+)\s*阶/) ||
          pairs.find((p) => p[0] > 64)?.[0],
        Z:
          num(s, /(\d+)\s*(?:b|字节)\s*\/\s*(?:元素|数)/) ||
          (/double|fp64|双精度/.test(s) ? 8 : /half|fp16|半精度/.test(s) ? 2 : 4),
      });
      const { TILE: w, N, Z } = v;
      let phase = /阶段|几轮|phase/.test(s),
        sh = /多少.*(?:共享内存|字节)|共享内存.*(?:大小|多少)|how much shared/.test(s);
      if (!pos(w, Z) || w > 65536 || (phase && !pos(N)))
        return need('mm', v, '请填写分块宽度、内维 K（求阶段数时必填）、每元素字节数。');
      const m = 2 * w * w * Z,
        steps = [
          '两个输入块的共享内存合计 2 × ' + w + '² × ' + Z + ' = ' + m + ' B。',
          '每个输入在一个完整输出块内复用 ' + w + ' 次，理想输入读取量降至 1/' + w + '。',
        ];
      if (N) steps.push('沿内维分块，⌈' + N + ' / ' + w + '⌉ = ' + ceil(N / w) + ' 个阶段。');
      let ratio = /降|读取|减少|访存量|reduction/.test(s);
      return result(
        'mm',
        phase ? ceil(N / w) + ' 个阶段' : sh || !ratio ? m + ' B 共享内存' : '输入读取量降至 1/' + w,
        steps,
        v,
        '按两个方形输入分块、单缓冲，默认元素为 FP32。理想复用比忽略边界及输出写回。',
        phase ? ceil(N / w) : sh || !ratio ? m : /倍/.test(s) ? w : 1 / w,
      );
    }
    if (
      ck('roof', /tflop|roofline|算术强度|运算强度|访存比|计算强度/) &&
      number &&
      /gb\s*\/\s*s|带宽/.test(s)
    ) {
      const v = ans({
        OPS: num(s, /(\d+(?:\.\d+)?)\s*(?:次)?\s*(?:flo?p|浮点|floating.point)/),
        loads: num(s, /(\d+)\s*(?:个|次)?\s*(?:\d+\s*位|32.bit)?\s*(?:字(?!节)|访存|words?|loads?)/),
        Z:
          num(s, /(\d+)\s*(?:字节|bytes?|b)\s*\/\s*(?:字|word|元素)/) ||
          (/64\s*位|double|fp64/.test(s) ? 8 : 4),
        peak: num(s, /(\d+(?:\.\d+)?)\s*tflop/),
        mem: num(s, /(\d+(?:\.\d+)?)\s*gb\s*\/\s*s/),
      });
      let { OPS, loads, Z, peak, mem: bw } = v;
      if (![OPS, loads, Z, peak, bw].every((x) => isFinite(x) && x > 0)) return null;
      let ai = OPS / (loads * Z),
        pivot = (peak * 1000) / bw,
        limit = Math.min(peak, (ai * bw) / 1000);
      return result(
        'roof',
        ai < pivot ? '内存带宽受限' : ai === pivot ? '恰好位于转折点' : '计算吞吐受限',
        [
          '算术强度 = ' + OPS + ' / (' + loads + ' × ' + Z + ') = ' + f(ai) + ' FLOP/B。',
          '机器转折点 = ' + peak + ' × 1000 / ' + bw + ' = ' + f(pivot) + ' FLOP/B。',
          '性能上限为 min(峰值算力, 强度 × 带宽) = ' + f(limit) + ' TFLOP/s。',
        ],
        v,
        '按给出的总访存字数，默认每字 4 B。',
      );
    }
    return null;
  }

  return { split, matchOps, solve, numeric };
})();
function chooseComputation(x) {
  const s = (x.stem || x.raw || '').replace(/\s+/g, ' ');
  const entries = Object.entries(x.opts);
  if (
    s.length > 1800 ||
    /不正确|不属于|错误|哪些|以下说法|哪种说法|为何|为什么|原因|目的|作用域|定义|比较|区别|代码|分析原因|解释|所有正确|无法|多选|incorrect|not true|which of the following statements|which statements|false|except|why\b|purpose|explain|select all|__device__|__global__|threadIdx|blockIdx|cudaMemcpy|[{}]|\x60{3}/i.test(
      s,
    )
  )
    return null;
  let r;
  try {
    r = Engine.solve(x);
  } catch {
    return null;
  }
  if (!r || r.missing) return null;
  const v = r.vars || {},
    tail = s.slice(-340);
  if (r.kind === 'grid') {
    if (
      /字节|存储|带宽|寄存器|共享内存|冲突|事务|吞吐|有效载荷|归约|规约|减速|加速|每个线程块中有多少|读取矩阵|加载矩阵|每块最多|bank|throughput|byte|load(?:ing)?\s+(?:the )?(?:matrix|tile)|per block.*diverg|diverg.*(?:per block|within a block)|maximum number of warps|transaction|memory|register|reduction|stride|每(?:个)?线程(?:处理|计算|负责)(?:两个|多个|[2-9])|each thread[^.]{0,25}(?:two|multiple) (?:output|element)/i.test(
        s,
      )
    )
      return null;
    if (!(v.B > 0 && v.Y > 0 && v.B * v.Y <= 1024 && v.U > 0)) return null;
    if (
      !/多少|几[个块条束]|块数|线程数|束数|网格|发散|块的数量|数目|how many|divergence|number of (?:threads|warps|wraps|blocks)|grid size/i.test(
        tail,
      )
    )
      return null;
    if (/线程束发散/.test(r.top) && !/边界|越界|PictureKernel|boundar|image|图像|向量|vector/i.test(s))
      return null;
    if (
      /^共启动/.test(r.top) &&
      !/多少(?:个)?线程(?!块|束)|启动的?线程总?数|总线程数|how many threads|number of threads (?:will|are|launched)/i.test(
        tail,
      )
    )
      return null;
    if (
      /网格/.test(r.top) &&
      !/多少(?:个)?(?:线程)?块|块数|网格|how many (?:thread )?blocks|grid size/i.test(tail)
    )
      return null;
    if (
      /上限|maximum|最多|分配粒度/i.test(s) &&
      !/(?:最高|最大|minimum|最少).*?(?:块数|线程块数量|blocks)/i.test(s)
    )
      return null;
    if (/多少束发散|diverg/i.test(tail) && !/发散/.test(r.top)) return null;
  } else if (r.kind === 'occ') {
    if (/图像|网格|矩阵宽|grid|matrix|image|覆盖|dim3|block configuration|tile coverage/i.test(s))
      return null;
    if (
      r.letter?.length === 1 &&
      /最大|最多|maximi|largest|most|highest/i.test(s) &&
      /线程|threads?/i.test(s) &&
      !/(?:寄存器|register|共享内存|shared memory|per thread .*bytes)/i.test(s)
    ) {
      return { ...r, top: r.top.replace(/^[A-F]\s*·\s*/, '') };
    }
    if (!v.T || !v.M || !v.U || v.T > 1024 || v.T % v.U || v.M % v.U) return null;
    if (
      !/驻留|占用率|occupancy|residen|active (?:warps|blocks|threads)|最多(?:可|能|放)|how many blocks/i.test(
        tail,
      )
    )
      return null;
    if (/共享内存|shared memory/i.test(s) && !(v.S && (v.A || v.C))) return null;
  } else if (r.kind === 'tile') {
    if (
      !v.K ||
      !v.O ||
      /空洞率|步长(?:为|是)?[2-9]|strid[e]?\s*(?:is|=|of)?\s*[2-9]|dilat|asymmetr|halo cells are/i.test(s)
    )
      return null;
    if (!/卷积|convolution|mask_width/i.test(s)) return null;
    if (
      /number of (?:input )?elements|how many (?:input )?elements|多少(?:个)?(?:输入)?元素|元素总数|数据个数/i.test(
        tail,
      ) &&
      !/^输入平均/.test(r.top)
    )
      r = { ...r, val: (v.O + v.K - 1) ** v.D };
  } else if (r.kind === 'conv') {
    if (
      !/卷积|convol|掩模|掩膜/i.test(s) ||
      /空洞率|步长(?:为|是)?[2-9]|strid[e]?\s*(?:is|=|of)?\s*[2-9]|dilat|asymmetr|valid convolution/i.test(s)
    )
      return null;
    if (/^P = \[/.test(r.top) && !entries.length) return r;
    if (!/多少|几次|几格|halo|乘法|number|how many|multipl|P\[|P\s*=|输出数组/i.test(tail)) return null;
  } else if (r.kind === 'simd') {
    if (!/归约|规约|reduction/i.test(s) || !/发散|diverg/i.test(tail) || !/轮|迭代|iteration/i.test(tail))
      return null;
  } else if (r.kind === 'bw') {
    if (!/带宽|bandwidth/i.test(tail) || /GiB|实际读写|effective/i.test(s)) return null;
  } else if (r.kind === 'fft') {
    if (!/r2c|实数.{0,10}复数/i.test(s)) return null;
  } else if (r.kind === 'bank') {
    if (
      !/步长|stride|连续读取|相隔/i.test(s) ||
      !/多少路|几路|冲突度|how many.*(?:conflict|transaction)|度数/i.test(tail)
    )
      return null;
  } else return null;
  if (!Number.isFinite(r.val)) return null;
  if (!entries.length) return r;
  if (entries.length < 2) return null;
  const hits = Engine.matchOps(x.opts, r.val, r.pct, r.approx);
  if (hits.length !== 1) return null;
  const opt = x.opts[hits[0]];
  if (/KiB|KB|MiB|GB|字节|\bbytes?\b/i.test(opt) && !/(?:字节| B\b|GB\/s)/i.test(r.top)) return null;
  if (
    (r.kind === 'grid' || r.kind === 'simd') &&
    entries.some(([, o]) => /MiB|GiB|KB|bytes?|字节|\/s|%|bits?|内存|带宽/i.test(o))
  )
    return null;
  return r;
}

module.exports = { Engine, chooseComputation };
