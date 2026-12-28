'use strict';
// Closed literal grammar. Matrix and convolution data never enter an interpreter.
const Core=require('./calculator.cjs');
const Units=require('./units.cjs');
function array(src){
  const s=src.trim().replaceAll('{','[').replaceAll('}',']').replaceAll('−','-');
  if(!s.startsWith('[')||!s.endsWith(']')||s.length>5600)return null;
  let body=s.slice(1,-1).trim(),rows;
  if(body.startsWith('[')&&body.endsWith(']'))rows=body.slice(1,-1).split(/\]\s*[,;]\s*\[/);
  else rows=body.split(';');
  const a=rows.map(r=>r.trim().split(/(?:\s*[,、]\s*|\s+)/).map(t=>/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)?Number(t):NaN));
  if(a.length>128||a[0].length>1024||a.some(r=>r.length!==a[0].length||r.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6)))return null;
  return a;
}
function readArrays(s){
  const out=[];
  for(const m of s.matchAll(/(?:^|[^a-z_0-9])([a-z])\s*(?:=|为|是)\s*(?=[\[{])/gi)){
    const start=m.index+m[0].length;
    const stack=[];let i=start;
    for(;i<s.length;i++){
      const c=s[i];
      if(c==='['||c==='{')stack.push(c==='['?']':'}');
      else if(c===']'||c==='}'){if(stack.pop()!==c)return null;if(!stack.length)break;}
      if(stack.length>2)return null;
    }
    if(stack.length||i>=s.length)return null;
    const data=array(s.slice(start,i+1));
    if(!data)return null;
    out.push([m[1].toUpperCase(),data]);
  }
  return out.length===2&&out[0][0]!==out[1][0]?Object.fromEntries(out):null;
}
const compact=s=>s.replace(/\s+/g,'').replaceAll('−','-');
function answer(x,kind,a,why,fields){
  if(x.multi||!a.flat().every(v=>Number.isFinite(v)&&Math.abs(v)<Number.MAX_SAFE_INTEGER/2))return null;
  const trace={source:'stem',fields};
  if(a.length===1&&a[0].length===1){
    const value=Number(a[0][0].toFixed(8));
    if(Object.values(x.options).some(v=>!Units.scalar(v)))return null;
    return Core.result(x,kind,value,why,'',trace)||
      Core.result({...x,options:{}},kind,value,why+' 选项未能唯一匹配，请核对。','',trace);
  }
  const equal=b=>b&&b.length===a.length&&a.every((r,i)=>r.length===b[i].length&&r.every((v,j)=>Math.abs(v-b[i][j])<1e-8));
  const entries=Object.entries(x.options).map(([k,v])=>[k,array(v)]);
  if(entries.some(([,b])=>!b))return null;
  const hits=entries.filter(([,b])=>equal(b)),choice=hits.length===1?hits[0][0]:'';
  const value=JSON.stringify((kind.includes('一维')?a[0]:a).map(r=>Array.isArray(r)?r.map(v=>+v.toFixed(8)):+r.toFixed(8)));
  if(!choice&&entries.length)why+=' 选项未能唯一匹配。';
  return {kind,choice,value,unit:'',why,trace,reply:(choice?choice+'\n':'')+value+'\n'+why};
}
function subscript(s,letter,oneBased){
  const hits=[...s.matchAll(new RegExp('(?:^|[^a-z_0-9])'+letter+'(?:\\[(\\d+)(?:,(\\d+))?\\](?:\\[(\\d+)\\])?|\\((\\d+)(?:,(\\d+))?\\))','gi'))];
  if(!hits.length)return [];
  if(hits.length!==1)return null;
  const m=hits[0],idx=m.slice(1).filter(v=>v!==undefined).map(v=>Number(v)-oneBased);
  if(idx.some(v=>v<0||!Number.isSafeInteger(v))||/^[+\-*/%[×]/.test(s.slice(m.index+m[0].length)))return null;
  return idx;
}
function dotText(terms){
  return terms.length<=12?terms.map(([a,b])=>'('+a+')×('+b+')').join(' + '):terms.length+' 项相乘后相加';
}
function convolution(x,s,raw,base) {
  const inputs=readArrays(raw);
  if(!inputs)return null;
  const data=inputs.N||inputs.X||inputs.A,filter=inputs.M||inputs.K||inputs.W||inputs.H;
  if(!data||!filter)return null;
  const unflip=/不(?:进行|做|用|需要)?(?:翻转|反转|翻核)|不将卷积核翻转|保持原序|互相关|不翻核|without(?:flipping|reversing)|cross.?correlation/gi;
  const simple=unflip.test(s),flip=/翻转|反转|翻核|数学卷积|flip(?:ping)?(?:the)?(?:mask|kernel)/i.test(s.replace(unflip,''));
  if(simple===flip)return null;
  const valid=/有效卷积|valid|无填充|不填充|不补零|无补零|不进行补零/i.test(s);
  const same=/同尺寸|等长卷积|同长|居中补零|same/i.test(s);
  const full=/完全卷积|全卷积|full/i.test(s);
  if(Number(valid)+Number(same)+Number(full)!==1||/反射|周期填充|复制填充|非零填充|因果|padding[=:为]\d+|多通道|转置|池化|不同步长|越界.*(?:忽略输出|跳过输出)/.test(s))return null;
  if(valid&&/补零|零填充/.test(s.replace(/不(?:进行)?补零|无补零/g,'')))return null;
  const param=(re,word)=>{
    const ms=[...s.matchAll(re)];
    if(ms.length!==1)return !ms.length&&!word.test(s)?1:NaN;
    return +ms[0][1];
  };
  const stride=param(/(?:步[长幅]|stride)(?:是|为|=|:|is)?(\d+)(?![\dx×.])/gi,/步[长幅]|stride/i);
  const dil=param(/(?:膨胀(?:率|系数)?|空洞率|dilation)(?:是|为|=|:|is)?(\d+)(?![\dx×.])/gi,/膨胀|空洞|dilation/i);
  if(!(stride>=1&&dil>=1&&stride<=1024&&dil<=1024)||same&&stride!==1)return null;
  const outName=/[yY][[(]/.test(s)?'Y':'P';
  const idx=subscript(s,outName,base);
  const two=data.length>1||filter.length>1||/二维|2D/i.test(s);
  if(!idx||idx.length&&idx.length!==(two?2:1)||!idx.length&&!/(?:完整|整个)?输出(?:序列|数组|矩阵|向量|结果)|卷积结果|求[PY][。?]?$/i.test(s))return null;
  if(/次数|访问量|宽度是多少|下标是多少|元素数|乘法|差值|求和|最大值|最小值|增量/.test(s))return null;
  const kh=filter.length,kw=filter[0].length;
  const dim=(n,k,step)=>{
    const span=(k-1)*dil,pad=full?span:same?span/2:0;
    return [Math.floor((n+2*pad-span-1)/step)+1,pad];
  };
  const [h,py]=dim(data.length,kh,two?stride:1),[w,px]=dim(data[0].length,kw,stride);
  if(!Number.isInteger(px)||!Number.isInteger(py)||w<=0||h<=0)return null;
  const only=idx.length>0,row=two?idx[0]||0:0,col=idx.at(-1)||0;
  if(row>=h||col>=w||(!only&&(h*w>256||h*w*kh*kw>150000)))return null;
  let terms=[];
  function point(i,j){
    let v=0;
    for(let y=0;y<kh;y++)for(let t=0;t<kw;t++){
      const a=data[i*stride-py+y*dil]?.[j*stride-px+t*dil]??0;
      const b=flip?filter[kh-y-1][kw-t-1]:filter[y][t];
      if(only)terms.push([a,b]);
      v+=a*b;
    }
    return v;
  }
  const a=only?[[point(row,col)]]:Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>point(i,j)));
  const mode=valid?'有效卷积（不补零）':same?'同尺寸卷积（居中补零）':'完全卷积（两端补零）';
  const why=mode+'，'+(flip?'翻转卷积核':'按给定顺序不翻转')+'，步长 '+stride+'，膨胀率 '+dil+'。'+
    (only?'按 0 基计窗口起点 '+(two?'('+(row*stride-py)+', '+(col*stride-px)+')':col*stride-px)+'。'+dotText(terms)+'。':
      '逐个窗口计算，输出尺寸 '+(two?h+'×':'')+w+'。');
  return answer(x,(two?'二维':'一维')+'卷积'+(only?'单点':'结果'),a,why,{mode,flip,stride,dil,idx,py,px});
}
function product(x,s,raw,base){
  if(/B(?:[*×·x]|乘以?|点乘)A|C=BA|C=(?!A(?:[*×·x]?B))/i.test(s))return null;
  if(!/矩阵乘(?:法|积)?|[Cc]=[Aa][*x×·][Bb]|[Aa][×*][Bb]/.test(s)||/转置|逐元素|按元素|Hadamard|批量|取模|偏置|累加|残差|[Cc]=[Aa][×*x][Bb][+\-*/]|次数|多少次|[Ff][Ll][Oo][Pp]/.test(s))return null;
  const idx=subscript(s,'C',base);
  if(!idx||idx.length===1||idx.length>2)return null;
  const given=s.match(/A(?:的)?第(\d+)行(?:为|是|=)(\[[^\]]+\])/i);
  const col=s.match(/B(?:的)?第(\d+)列(?:为|是|=)(\[[^\]]+\])/i);
  const [r,c]=idx;
  let A,B,ar=r,bc=c;
  if(given&&col){
    if(r!==+given[1]-base||c!==+col[1]-base)return null;
    A=array(given[2]);const b=array(col[2]);
    if(!A||!b||A.length!==1||b.length!==1)return null;
    B=b[0].map(v=>[v]);ar=bc=0;
  }else{
    const data=readArrays(raw);
    A=data?.A;B=data?.B;
    if(!A||!B)return null;
  }
  const m=A.length,k=A[0].length,n=B[0].length;
  if(k!==B.length||r!==undefined&&(ar>=m||bc>=n))return null;
  const point=(i,j)=>A[i].reduce((t,v,l)=>t+v*B[l][j],0);
  if(idx.length){
    const terms=A[ar].map((v,i)=>[v,B[i][bc]]);
    const why='按 '+base+' 基索引，取 A 行与 B 列的点积。'+dotText(terms)+'。';
    return answer(x,'矩阵乘法单点',[[point(ar,bc)]],why,{r,c,k});
  }
  if(m*n>256||m*n*k>150000||!/求|结果|等于/.test(s)||/大小|维数|维度|形状|多少|尺寸/.test(s))return null;
  return answer(x,'矩阵乘法结果',Array.from({length:m},(_,i)=>Array.from({length:n},(_,j)=>point(i,j))),
    '按行列点积，每项由 '+k+' 项乘积求和，输出 '+m+'×'+n+'。',{m,n,k});
}
function relevant(s){
  return /卷积|互相关|convol|cross.?correlation|矩阵乘|[Aa]\s*[×*x·]\s*[Bb]/i.test(s)&&
    /(?:[a-zA-Z]\s*(?:[=为是])|(?:行|列)(?:为|是|=))\s*[\[{]\s*[\[{\d+\-−]/.test(s);
}
function solve(p,x){
  if(!relevant(p.stem))return;
  const s=compact(p.stem);
  if(p.negative||x.multi||/未知|改为|改成|换成|之后再|无法确定|重新赋值|[?].+[?]|[+*/-]=/.test(s))return null;
  const base1=/从[1一](?:开始|编|起)|[1一]基|one-based|1-based/i.test(s);
  if(base1&&/从[0零]|[0零]基|zero-based/i.test(s))return null;
  return (/卷积|互相关|convol|cross.?correlation/i.test(s)?convolution:product)(x,s,p.stem,Number(base1));
}
module.exports={solve,relevant};
