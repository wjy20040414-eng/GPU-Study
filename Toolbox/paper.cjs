'use strict';
// Only look for a final ordered block. Code signatures like A: T.Tensor(...) are not choices.
const multiple = /多选|不定项|可选多|一个或多个|所有(?:正确|错误|符合)|哪些|select all|choose all|multiple (?:answers|correct)|all that apply|all (?:of )?the (?:correct|valid)|one or more/i;
const single = /单选|唯一正确|仅有一项|只有一项|single (?:answer|choice)|choose (?:only )?one|exactly one/i;
const negative = /不正确|不成立|错误的|有误|不属于|不符合|不可能|不能|不包括|不对的|不合理|\b(?:not|except|false|incorrect|invalid|wrong)\b/i;
// A restriction on counted work is different from a request to pick false statements.
function reverse(prompt) {
  const ask=prompt.slice(-420)
    .replace(/跨块不能(?:组束|合并|混编)(?=[,，。;；])/g,' ')
    .replace(/(?:但|且|规定)不能(?:混合|合并|混编)不同(?:\s*PC|路径)(?:的线程)?(?=[,，。;；])/gi,' ')
    .replace(/不能(?:把|将)不同(?:\s*PC\s*|路径)(?:的线程)?(?:放进|放入|编入|合并到|混入)同一(?:个)?(?:束|warp)(?=[,，。;；])/gi,' ')
    .replace(/(?:不同\s*PC|PC\s*不同|不同路径)(?:的线程)?不能(?:混合|合并|混编)(?=[,，。;；])/gi,' ')
    .replace(/(?:传输|计算|拷贝|复制|通信|访存)(?:过程)?不能(?:与|和)(?:传输|计算|拷贝|复制|通信|访存)(?:相互)?(?:重叠|并行)(?=[,，。;；])/g,' ').replace(/\x60{3}[\s\S]*?\x60{3}/g,' ')
    .replace(/\b(?:halo(?: cells?)?|padding|padded zeros?|out.of.bounds (?:cells?|multiplications?))\s+(?:are|is|do|does)\s+not\s+(?:count(?:ed)?|treated|included)\b/gi,' ')
    .replace(/\b(?:do not count|not counting|not including|not taking into account)\s+(?:halo|padding|padded|out.of.bounds)\b/gi,' ')
    .replace(/(?:不包括|不计入)(?:越界|补零|填充|边界|初始化|额外)(?:的)?(?:操作|开销|乘法|位置|元素|项)?/g,' ');
  // A premise excluding ghost cells is a boundary condition, not a false-statement request.
  return negative.test(ask.replace(/\b(?:do|does|will)\s+not\s+(?:involve|include|contain|require)\s+(?:any\s+)?(?:ghost|halo|padding|padded|invalid|out.of.bounds)\b/gi,' '));
}
function bitMask(p) {
  return /活跃掩码|活动掩码|执行掩码|位掩码|掩码|active\s*mask|execution\s*mask|bit\s*mask|lane\s*mask/i.test(p.prompt)
    && (p.keys.length===0||p.keys.some(k=>/^(?:0b)?[01]{2,}$|^0x[\da-f]+$/i.test(p.opts[k].trim())));
}
// Before Unicode compatibility folding, retain the difference between 2³, 23 and 2⁻³.
const superscript=/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/u;
function notation(text){
 const sup='⁰¹²³⁴⁵⁶⁷⁸⁹';
 return String(text).replace(/[⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+|[⁺⁻]/gu,n=>'^'+[...n].map(c=>c==='⁻'?'-':c==='⁺'?'+':sup.indexOf(c)).join('')).normalize('NFKC');
}
function split(text) {
  const raw = notation(text).replace(/\r/g, '').trim();
  const offset = Math.max(0, raw.lastIndexOf('【本题】'));
  const body = raw.slice(offset);
  const code = [...body.matchAll(/\x60{3}[\s\S]*?\x60{3}/g)].filter(m=>
    !/^\x60{3}(?:text|markdown|md)?\s*\n/i.test(m[0]) || !/^\s*A[.、:)]/im.test(m[0]) || !/^\s*B[.、:)]/im.test(m[0]));
  const markers = [];
  const rx = /(^|[ \t\n?。;])(?:\(([a-f])\)|\[([a-f])\]|([a-f])[.。:、)\]])[ \t]*/gim;
  for (const m of body.matchAll(rx)) {
    const k = (m[2] || m[3] || m[4]).toUpperCase();
    const pos = m.index + m[1].length, end = m.index + m[0].length;
    if (code.some(c => c.index <= pos && pos < c.index + c[0].length)) continue;
    const next = body.slice(end, end + 50);
    if (/(?:[:.])\s*$/.test(m[0]) && /^(?:T\.Tensor|tl\.tensor|Tensor\[|shape\b|dtype\b(?!\s*=)|stride\b(?!\s*=))/i.test(next)) continue;
    if (m[1]!=='\n' && /\.$/.test(m[0]) && /^[a-z_]\w*\s*[(.\[]/.test(next)) continue;
    if (m[1]!=='\n' && /\b(?:and|or|both|neither|either|nor)[ \t]+$/i.test(body.slice(0,pos))) continue;
    markers.push({ k, pos, end, line: !body.slice(body.lastIndexOf('\n',pos-1)+1,pos).trim() });
  }
  function last(list) {
    for (let j=list.length-1; j>=0; --j) {
      if (list[j].k!=='A' || list[j+1]?.k!=='B') continue;
      let len=2;
      while (len<6 && list[j+len]?.k==='ABCDEF'[len]) len++;
      const group = list.slice(j,j+len);
      if (list.slice(j+len).some(m=>m.line)) continue;
      if (group.some((m,i)=>!body.slice(m.end, group[i+1]?.pos ?? body.length).trim())) continue;
      if (!body.slice(0,group[0].pos).trim().replace(/^【本题】$/, '')) continue;
      return group;
    }
    return [];
  }
  const lines = last(markers.filter(m=>m.line)), all = last(markers);
  const valid = all.length && (!lines.length || (all[0].pos>=lines[0].pos && all.length>lines.length)) ? all : lines;
  const opts = {};
  valid.forEach((m,i) => {
    opts[m.k] = body.slice(m.end, valid[i+1]?.pos ?? body.length).trim()
      .replace(/\n\x60{3}\s*$/, '')
      .replace(/\n(?:请给出答案|请作答|求解|答案|ans\s*[:：]).*$/is,'').trim();
  });
  const stem = valid.length ? raw.slice(0,offset+valid[0].pos).trim() : raw;
  const prompt = stem.slice(offset).replace(/^【本题】/,'').trim();
  const mode = /^【单选】/.test(prompt) ? 'single' : multiple.test(prompt) ? 'multi' : single.test(prompt) ? 'single' : 'unknown';
  const broken = !valid.length && (markers.filter(m=>m.line).length>1 || markers.some(m=>m.line && m.k==='A'));
  return { stem, prompt, opts, keys:Object.keys(opts), mode, negative:reverse(prompt), broken };
}
module.exports = { split, notation, superscript, multiple, single, negative, reverse, bitMask };
