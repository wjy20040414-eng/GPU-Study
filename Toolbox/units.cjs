'use strict';
// Parse a whole option as a scalar. Keep dimensions and letter case (bit vs byte).
const factors = {
  B:1, KiB:1024, MiB:1048576, GiB:1073741824, KB:1e3, MB:1e6, GB:1e9,
  'GB/s':1e9, 'MB/s':1e6, 'GiB/s':1073741824, 'TB/s':1e12, 'B/s':1
};
const times={s:1e9,ms:1e6,'μs':1000,us:1000,ns:1,'秒':1e9,'毫秒':1e6,'微秒':1000,'纳秒':1};
const counts = /^(?:个|倍|路|次|块|束|次乘法|个?(?:线程|线程块|线程束|扇区|元素|页|通道|像素|行|窗口|波|输出块)|(?:个\s*)?(?:blocks?|threads?|warps?|elements?|floats?|sectors?|pixels?|loads?|pages?|times)|[- ]?way(?: conflict)?)$/i;
function scalar(value) {
  if (/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/u.test(String(value)))return null;
  const t = String(value).normalize('NFKC').replace(/[\x60]/g,'').trim()
    .replace(/^([+-]?\d{1,3}(?: \d{3})+)(?=\s*[^\d ]|$)/,n=>n.replace(/ /g,''))
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,'').replace(/[−–]/g,'-')
    .replace(/[。.]$/,'').trim();
  const m=t.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:\s*\/\s*(\d+))?\s*([^\d]*)$/);
  if (!m || m[3].length>22) return null;
  const value0=Number(m[1])/Number(m[2]||1);
  if (!Number.isFinite(value0) || Math.abs(value0)>Number.MAX_SAFE_INTEGER) return null;
  let u=m[3].trim();
  if(/^(?:°|度|deg(?:rees?)?)$/i.test(u))return {n:value0,u:'度',family:'angle',factor:1,decimals:(m[1].split('.')[1]||'').length,fraction:!!m[2]};
  if (/^bytes?$|^字节$/i.test(u)) u='B';
  if (u==='kB') u='KB';
  if (Object.hasOwn(times,u)) return {n:value0,u,family:'time',factor:times[u],
    decimals:(m[1].split('.')[1]||'').length,fraction:!!m[2]};
  if (/^KiB$|^MiB$|^GiB$/i.test(u) && u.endsWith('B')) u=u[0].toUpperCase()+'iB';
  if (/^%$/.test(u) || !u || Object.hasOwn(factors,u) || counts.test(u)) {
    const family=u==='%'?'percent':u.endsWith('/s')?'rate':Object.hasOwn(factors,u)?'bytes':u?'count':'';
    const decimals = (m[1].split('.')[1]||'').length;
    return {n:value0, u, family, factor:factors[u]||1, decimals, fraction:!!m[2]};
  }
  return null;
}
function match(options,target,approx=false) {
  const value=scalar(target);
  if (!value) return null;
  const pairs=Object.entries(options).map(([k,s])=>[k,scalar(s)]);
  if (!pairs.length || pairs.some(([,v])=>!v)) return null;
  const kinds=new Set(pairs.map(([,v])=>v.family).filter(Boolean));
  if (kinds.size>1 || (kinds.size && value.family && !kinds.has(value.family))) return null;
  if (!value.family && [...kinds].some(k=>k!=='count')) return null;
  if (value.family==='percent' && !kinds.size && pairs.every(([,v])=>v.n>=0 && v.n<=1)) return null;
  const exact=[], rounded=[];
  for (const [key,o] of pairs) {
    const n=value.n*value.factor/(o.u?o.factor:value.factor);
    const diff=Math.abs(n-o.n);
    if (diff<=Math.max(1e-8,Math.abs(n)*1e-11)) exact.push(key);
    else if (approx && !o.fraction && diff<=0.5*10**(-o.decimals)+1e-10) rounded.push(key);
  }
  const hits=exact.length ? exact : rounded;
  return {hits, key:hits.length===1 ? hits[0] : '', rounded:!exact.length && !!rounded.length};
}
const approximate = /最接近|约为|大约|近似|保留.{0,5}位|四舍五入|closest|approximate|about|nearest|round(?:ed)? to/i;
module.exports={scalar,match,approximate};
