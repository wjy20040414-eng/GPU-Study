'use strict';
const Units=require('./units.cjs');
const {bitMask}=require('./paper.cjs');
function numeric(p) {
  return p.keys.length>=2 && !bitMask(p) && !p.negative && p.mode!=='multi' &&
    !/可行|可能使用|可能的|哪些|哪种|哪个|最佳|下列|以下.*配置|configuration|which of|all possible/i.test(p.prompt) &&
    p.keys.every(k=>Units.scalar(p.opts[k])) &&
    /多少|几个|几次|计算|等于|求出|数量|占用率|利用率|宽度|线程数|大小为|how many|how much|what is|calculate|determine|number of/i.test(p.prompt);
}
function directive(p,review) {
  const hint=review?'独立复核。先辨认题目要求的量及限定词，检查边界、维度和单位。对容易混淆的地方说明依据。\n':'';
  if (p.broken) return hint+'选项编号可能不连续，请核对缺失的选项，不能补造选项文字。';
  if (bitMask(p)) {
    const bits='先按父路径列出活跃 lane，再明确判断前后和 lane 0 的方向。按题设位宽保留前导零，禁止按十进制数选择。';
    if (!p.keys.length) return hint+bits+'首行给完整掩码。';
    return hint+bits+'逐项简述证据，末行按是否应选写 1 或 0，无法判断写 ?。格式为“判定 '+p.keys.map(k=>k+'=?').join(' ')+'”。';
  }
  if (!p.keys.length) return hint+
    '若有填空，逐空给出大小写准确的答案，保留空号。需要编程时给可用代码和必要条件。其余题首行给结论或数值，后附简明公式或依据。';
  if (numeric(p)) return hint+
    '先用简短算式列出题中参数和所求量，注意每块与总量、向上取整和边界条件。末行仅写一次“数值=结果”，保留与选项一致的单位，百分数带 %。等号后只写最终数字和单位，不写字母选项或算式。条件不足时说明缺失项。';
  const intent=p.mode==='single'?'单选。仅一个选项应当入选，若有矛盾则直接说明。':
    p.mode==='multi'?'逐项判断，所有符合要求的选项都要选。除非题面规定，不定项可以仅选一项，也可以全选。':'题目没有指定单选。允许一个或多个选项成立，不强制凑数。';
  const polarity=p.negative?'特别核对否定词的作用范围。若题目要选错误项，错误项才标 1。':'';
  return hint+intent+polarity+
    '\n逐项核对，简述关键依据，保留题中符号和单位。末行写“判定 '+p.keys.map(k=>k+'=?').join(' ')+
    '”。把每个 ? 替换为 1（应该选）或 0（不选），确实无法确定才留 ?。只写这一次判定，不另写答案字母串。';
}
const warn=(why,text)=>'**待核对**　'+why+'\n\n'+text;
function render(p,input) {
  const raw=String(input||'').trim();
  if (p.broken && raw) return warn('选项序列不完整，请核对原图或贴出文字。',raw);
  if (!raw || !p.keys.length) return raw;
  const clean=raw.normalize('NFKC').replace(/\*\*([^\n]*?)\*\*/g,'$1').replace(/\x60/g,'').trim();
  const first=clean.split('\n',1)[0].trim();
  const scalar=clean.match(/(?:^|\n)[ \t]*(?:最终)?(?:数值|结果|计算结果)[ \t]*[=:][ \t]*([^\n]+)/i);
  const requested=first.match(/^(?:(?:答案|选项|正确答案)\s*[:=]\s*)?([A-F](?:[、,， ]*[A-F])*)(?:[.。]?$|[.。\s:])/i);
  if (bitMask(p) && p.mode!=='multi' && !p.negative && !/判定|[A-F]\s*[:=]\s*[01?]/i.test(clean)) {
    const bits=first.match(/^(?:(?:活跃掩码|掩码|结果|答案)\s*[:=]\s*)?(?:0b)?([01]+)$/i)?.[1];
    if(bits){
      const vals=p.keys.map(k=>p.opts[k].trim().replace(/^0b/i,''));
      const hit=p.keys.filter((k,i)=>vals[i]===bits);
      if(!vals.every(v=>/^[01]+$/.test(v)&&v.length===bits.length)||hit.length!==1)
        return warn('掩码位宽不一致或没有唯一匹配项，请核对前导零。',raw);
      return hit[0]+'\n'+raw;
    }
  }
  if (numeric(p)) {
    const results=[...clean.matchAll(/^[ \t]*(?:最终)?(?:数值|结果|计算结果)[ \t]*[=:][ \t]*([^\n]+)/gm)];
    if(new Set(results.map(v=>v[1].trim())).size>1)return warn('出现多个不同数值，请核对计算口径。',raw);
    const value=scalar ? scalar[1].trim() : Units.scalar(first)?first:'';
    if (value) {
      const match=Units.match(p.opts,value,Units.approximate.test(p.prompt));
      if (!match) return warn('数值或单位无法与选项可靠比对。',raw);
      if (match.hits.length!==1) return warn(match.hits.length?
        '多个选项数值相同，不能唯一定位。':'计算值与选项无匹配，请检查单位和取整方式。',raw);
      const key=match.key;
      const parsedLines=clean.split('\n');
      const explanation=raw.split('\n').filter((_,i)=>{
        const line=parsedLines[i]||'';
        return !(i===0 && (requested || line.trim()===value)) &&
          !/^\s*(?:最终)?(?:数值|结果|计算结果)\s*[=:]/.test(line);
      }).join('\n').trim();
      const conflict=requested && requested[1].toUpperCase()!==key;
      return key+'\n'+value+'，'+(match.rounded?'按选项精度取整后':'')+'对应 '+key+'。'+
        (conflict?'模型原选项与数值冲突，请复查算式。':'')+(explanation?'\n'+explanation:'');
    }
    if (requested) return warn('只有字母，未取得可比对的独立数值。',raw);
    return raw;
  }
  const lines=clean.split('\n');
  const isTally=line=>/^\s*(?:最终)?判定(?:\s|[:=]|[A-F])/i.test(line) ||
    /^(?:[A-F]\s*[:=]\s*[01?]\s*[,、 ]*){2,}$/i.test(line.trim());
  const i=lines.findLastIndex(isTally);
  if (i>=0) {
    if(lines.filter(isTally).length!==1)return warn('存在多行判定，请核对。',raw);
    const data=lines[i].trim().replace(/^(?:最终)?判定\s*[:=]?\s*/,'').replace(/[。.]$/,'');
    if(!/^(?:[A-F]\s*[:=]\s*[01?][\s,、;]*){2,6}$/i.test(data))
      return warn('判定格式或选项编号有误。',raw);
    const pairs=[...lines[i].matchAll(/([A-F])\s*[:=]\s*([01?])(?!\d)/gi)];
    const tally=new Map(pairs.map(m=>[m[1].toUpperCase(),m[2]]));
    if (pairs.length!==p.keys.length || p.keys.some(k=>!tally.has(k)||tally.get(k)==='?'))
      return warn('有选项缺失、重复或尚未判定。',raw);
    const selected=p.keys.filter(k=>tally.get(k)==='1').join('');
    if (!selected || (p.mode==='single' && selected.length!==1))
      return warn('逐项结论与题型不符，请检查否定词与选项。',raw);
    const rest=raw.split('\n').filter((_,j)=>i!==j).join('\n').trim();
    const summary=/^(?:(?:最终)?(?:答案|选择|正确答案)\s*[:=]\s*)?([A-F](?:[、, ]*[A-F])*)[。.]?$/i;
    for(const line of lines){
      const m=line.trim().match(summary);
      if(m&&m[1].toUpperCase().replace(/[^A-F]/g,'').split('').sort().join('')!==selected)
        return warn('汇总结论与逐项判定不一致。',raw);
    }
    return selected+'\n'+(rest || p.keys.map(k=>k+(tally.get(k)==='1'?' 选':' 不选')).join('，'));
  }
  if (requested) {
    const picked=requested[1].toUpperCase().replace(/[^A-F]/g,'');
    if ([...picked].some(k=>!p.keys.includes(k)) || new Set(picked).size!==picked.length ||
        (p.mode==='single' && picked.length!==1))
      return warn('答复的选项编号或数量与题面不符。',raw);
  }
  return warn('未收到完整逐项判定，以下为模型原答。',raw);
}
function incomplete(p,raw){
  if(!raw||p.broken||p.keys.length<2||numeric(p)||bitMask(p))return false;
  const text=raw.normalize('NFKC').replace(/[*\x60]/g,'').trim();
  if(/[?？]|有分歧|不确定|条件不足|无法确定|缺少条件|需核对|证据不足/.test(text))return false;
  const lines=text.split('\n').map(s=>s.trim()).filter(s=>/^(?:最终)?判定|^[A-F]\s*[:=]\s*[01]/i.test(s));
  if(!lines.length)return true;
  if(lines.length!==1)return false;
  const data=lines[0].replace(/^(?:最终)?判定\s*[:=]?\s*/,'').replace(/[。.]$/,'');
  if(!/^(?:[A-F]\s*[:=]\s*[01][\s,、;]*){1,6}$/i.test(data))return false;
  const keys=data.toUpperCase().match(/[A-F]/g)||[];
  return keys.length<p.keys.length&&new Set(keys).size===keys.length&&keys.every(k=>p.keys.includes(k));
}
module.exports={directive,render,numeric,incomplete};
