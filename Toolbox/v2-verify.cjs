'use strict';
// Change labels only when neither the image nor the text depends on their order.
// The second pass never sees the first answer or the retrieval evidence.
const Units=require('./units.cjs');
function orderSensitive(text){
 const s=String(text).normalize('NFKC').replace(/\(([A-F])\)|\[([A-F])\]/gi,'$1$2');
 return /以上|上述|前述|上文|[前后][面边头]?的?[一两二三四五六1-6]|[二两]者|前者|后者|其余(?:的)?(?:各?项|选项)|第[一二三四五六1-6](?:个?选项|个?答案|项|种方法|种方案|[、,和或及])|下列各项均|都不对/.test(s)||
   /[A-F]\s*(?:项|选项|和|与|、|及|或|都|均|正确|错误)|(?:选项|答案|option|choice)\s*[A-F]|(?:^|[^A-Za-z])[A-F]\s*(?:and|or|[&+,/\\|])\s*[A-F](?![A-Za-z])/i.test(s)||
   /\b(?:(?:all|none|both|any|either|neither)\s+(?:of\s+)?(?:the\s+)?(?:above|these|those|them|previous|preceding)|(?:first|second|third|fourth|last|previous|preceding|above|other)\s+(?:(?:two|three|four|five)\s+)?(?:options?|choices?|answers?|statements?))\b/i.test(s);
}
function check(t,photo=false){
 const keys=t.keys,opts=t.opts;
 const rotate=!photo&&keys.length>1&&!orderSensitive(t.stem+'\n'+Object.values(opts).join('\n'));
 const index=rotate?keys.slice(1).concat(keys[0]):keys;
 const task={...t,opts:rotate?Object.fromEntries(keys.map((k,i)=>[k,opts[index[i]]])):opts,
  family:t.family==='multiple'?'multiple':'single'};
 function restore(selection){
  if(typeof selection!=='string'||!selection||new Set(selection).size!==selection.length||[...selection].some(k=>!keys.includes(k)))return '';
  const saved=[...selection].map(x=>index[keys.indexOf(x)]);
  return keys.filter(k=>saved.includes(k)).join('');
 }
 return {task,restore,rotate};
}
// An unchanged literal, even surrounded by neutral or cancelling arithmetic,
// does not independently corroborate the selected number. A min/max choice
// and a modulo operation can genuinely yield one of their operands.
function trivial(ex,value){
 const s=String(ex).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 if(value===undefined){
  try{value=require('./tools.cjs').evaluate(s)}catch{return true}
 }
 const literals=(s.match(/[a-z]+\d*|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/g)||[]).map(Number).filter(Number.isFinite);
 if(!literals.length)return true;
 if(/%|(?:min|max)\(/.test(s)&&new Set(literals).size>1)return false;
 return literals.some(n=>n===Math.abs(value));
}

// The existing scalar matcher handles unit scales. Distinguish quantities that
// its generic count family deliberately treats alike for other callers.
const counts=[
 ['threads',/^(?:线程|threads?)$/i],['blocks',/^(?:线程块|块|blocks?)$/i],
 ['warps',/^(?:线程束|束|warps?)$/i],['lanes',/^(?:通道|lanes?)$/i],
 ['elements',/^(?:元素|elements?)$/i],['pixels',/^(?:像素|pixels?)$/i],
 ['sectors',/^(?:扇区|sectors?)$/i],['pages',/^(?:页|pages?)$/i],
 ['times',/^(?:次|times)$/i],['loads',/^(?:loads?)$/i],
 ['floats',/^floats?$/i],['degree',/^(?:路|[- ]?way(?: conflict)?)$/i],
];
function dimension(x){
 if(!x||!x.u)return '';
 if(x.family!=='count')return x.family;
 const u=x.u.replace(/^个\s*/,'');
 if(!u)return '';
 return counts.find(([,re])=>re.test(u))?.[0]||u;
}
// Only an explicit unit on the requested quantity can give meaning to a bare
// choice. Never derive a target from a hardware capacity in the premise.
const unit=String.raw`(?:GiB/s|GB/s|MB/s|TB/s|B/s|KiB|MiB|GiB|KB|kB|MB|GB|B|[Bb]ytes?|字节|毫秒|微秒|纳秒|秒|ms|μs|us|ns|s|bits?|位|线程块|线程束|线程|块|束|通道|元素|像素|页|扇区|倍|路|次乘法|次|行|窗口|输出块|波|blocks?|threads?|warps?|sectors?|elements?|pixels?|pages?|lanes?)`;
const goal=new RegExp('(?:多少|几|[Hh]ow\\s+many\\s+|以|单位(?:为|是|[:=])?)\\s*(?:个\\s*)?('+unit+')(?![A-Za-z0-9/])','g');
const countGoal=/(线程块|线程束|线程|块|束|通道|元素|像素|扇区|warp|block|thread|字节|位)(?:总数|数量|数)(?:为|是|有)?(?:多少|几)/gi;
function requested(t){
 let text=String(t.target||t.prompt||'').normalize('NFKC').split(/[。;?\n]/).filter(Boolean).at(-1)||'';
 // A trailing unit declaration is sometimes split away by the last-comma target parser.
 const tail=String(t.prompt||'').normalize('NFKC').match(/[,?。]\s*((?:请)?(?:单位(?:为|是|[:=])|以)[^,;。?\n]{1,25})[?。]?\s*$/);
 if(tail&&!text.includes(tail[1]))text+=' '+tail[1];
 const found=[];
 for(const m of text.matchAll(goal)){
  if(m[0].startsWith('以')&&!/^\s*(?:为单位|计|表示)/.test(text.slice(m.index+m[0].length)))continue;
  found.push(m[1]);
 }
 for(const m of text.matchAll(countGoal))found.push(m[1]);
 const units=found.map(u=>Units.scalar('1 '+u)||{family:'unsupported',u});
 const labels=new Set(units.map(x=>dimension(x)+'/'+x.factor));
 return labels.size>1?false:units[0];
}
function numericMatch(t,val){
 const value=Units.scalar(val);
 const pairs=t.keys.map(k=>[k,Units.scalar(t.opts[k])]);
 if(!value||pairs.some(([,o])=>!o))return null;
 const target=requested(t);
 if(target===false)return null;
 const dimensions=new Set([value,target,...pairs.map(([,o])=>o)].map(dimension).filter(Boolean));
 if(dimensions.size>1)return null;
 let options=t.opts,converted='';
 if(target&&value.u&&['bytes','time','rate'].includes(target.family)&&pairs.some(([,o])=>!o.u)){
  options=Object.fromEntries(pairs.map(([k,o])=>[k,o.u?t.opts[k]:String(t.opts[k]).trim().replace(/[。.]$/,'')+' '+target.u]));
  if(value.factor!==target.factor)converted=String(+(value.n*value.factor/target.factor).toPrecision(12))+' '+target.u;
 }
 const hit=Units.match(options,val,Units.approximate.test(t.prompt));
 return hit?.key?{...hit,converted}:null;
}
module.exports={check,trivial,numericMatch,orderSensitive};
