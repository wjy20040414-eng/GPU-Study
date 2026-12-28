'use strict';
// Scalar-operation counting, with explicit accumulation and FLOP conventions.
// Fail closed if another quantity, an omitted unit or a second target changes the answer.
const {split}=require('./paper.cjs');
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\x60]/g,'').replace(/×|(?<=\d)x(?=\d)/g,'*').replace(/、/g,',').replace(/−/g,'-');
const positive=(...a)=>a.length>0&&a.every(n=>Number.isSafeInteger(n)&&n>0&&n<=0x7fffffff);
function only(s,re){
 const items=[...s.matchAll(re)];
 if(items.length!==1)return [];
 return items[0].slice(1).filter(x=>x!==undefined).map(Number);
}
function equalCount(s,expected){
 // A new dimension or an unexplained numeric modifier invalidates the parse.
 const found=(s.match(/\d+/g)||[]).map(Number);
 const want=expected.filter(v=>v!==undefined);
 if(found.length!==want.length)return false;
 found.sort((a,b)=>a-b);want.sort((a,b)=>a-b);
 return found.every((n,i)=>n===want[i]);
}
function result(q,kind,matches,explanation){
 const keys=q.p.keys.filter((k,i)=>matches[i]);
 return keys.length===1?{choice:keys[0],kind,explanation}:null;
}
function numeric(q,kind,n,explanation,unit){
 if(!Number.isSafeInteger(n)||n<=0)return null;
 const rx=new RegExp('^(\\d+)(?:'+unit+')?$');
 const values=q.opts.map(s=>+s.match(rx)?.[1]);
 if(!values.every(Number.isSafeInteger))return null;
 return result(q,kind,values.map(v=>v===n),explanation);
}
function shape(q,kx,ky){
 const {s,opts}=q;
 const [x,y]=only(s,/(?:输入(?:的)?(?:特征图|图像|矩阵|图片|张量)?(?:的)?(?:尺寸|大小|空间尺寸|形状)?(?:是|为|=|:)?(\d+)\*(\d+)|(\d+)\*(\d+)的?输入(?:图像|特征图|矩阵))/g);
 const [step]=only(s,/(?:步长|步幅|stride)(?:均|都)?(?:是|为|取|=|:)?(\d+)/g);
 if(!positive(x,y,step)||/横向|纵向|水平|竖直|上下|左右|非对称|不对称|向上取整|ceil|额外|总共补|一共补|宽度步长|高度步长|先补|每侧共/.test(s))return null;
 const [pad]=only(s,/(?:padding|pad|填充量)(?:均|都)?(?:是|为|取|=|:)?(\d+)|(?:每(?:一)?(?:侧|边)|四周|四边|两侧|各边)(?:各|都|均|分别)?(?:补|填充|补零|零填充)(?:为|=)?(\d+)(?:个零|层零|个0|层0|像素|圈|层)?/g);
 const noPad=/无填充|不填充|不做填充|不补零|不进行填充|valid/.test(s);
 if((pad===undefined)!==noPad||/same|边缘复制|循环填充|池化|输出通道|批量|个通道|在内核|分块|输入总数|元素总数|补齐/.test(s))return null;
 const padding=pad??0;
 if(!Number.isSafeInteger(padding)||padding>0x7fffffff||!equalCount(s,[x,y,kx,ky,step,pad]))return null;
 const a=Math.floor((x+2*padding-kx)/step)+1,b=Math.floor((y+2*padding-ky)/step)+1;
 if(!positive(a,b))return null;
 const explanation='沿两轴分别计算 ⌊(输入+2×'+padding+'−核长)/'+step+'⌋+1，得到 '+a+'×'+b+'。';
 if(/输出(?:的)?(?:特征图|图像|矩阵)?(?:的)?(?:空间)?(?:尺寸|大小|形状|分辨率)/.test(s)){
  const pairs=opts.map(o=>o.match(/^(\d+)\*(\d+)$/));
  if(pairs.some(m=>!m))return null;
  return result(q,'conv-shape',pairs.map(m=>+m[1]===a&&+m[2]===b),explanation);
 }
 if(/输出(?:特征图|图像)?(?:中)?(?:一共|总共|共)?有(?:几|多少)个空间位置/.test(s))
  return numeric(q,'conv-area',a*b,explanation+'共 '+a*b+' 个空间位置。','个(?:空间位置)?');
 return null;
}
function channels(q,kx,ky){
 const {s}=q;
 const [cin]=only(s,/(\d+)个?输入通道|输入通道(?:数量|数)?(?:有|为|=|是|:)(\d+)|输入(?:特征图)?(?:有|含|包含)(\d+)个?通道/g);
 const [cout]=only(s,/(\d+)个?输出通道|输出通道(?:数量|数)?(?:有|为|=|是|:)(\d+)|输出(?:特征图)?(?:有|含|包含)(\d+)个?通道/g);
 const [target]=only(s,/(?:全部|所有|共计)(\d+)个?(?:输出值|输出元素|输出标量)/g);
 if(!positive(cin)||!/(?:标准|普通|常规|稠密)(?:的)?(?:二维)?卷积|不分组|无分组|(?:连接|使用|覆盖)(?:全部|所有)(?:的)?输入通道/.test(s)||
    !equalCount(s,[kx,ky,cin,cout,target])||/边界|边缘|填充|补零|省略|忽略零|空白|重复|共享|仅用|位置数|全图|输出图像|完整输出|总输出/.test(s))return null;
 if(!/(?:多少|几)次(?:标量|浮点)?乘法|乘法(?:次数|数)(?:为|是)?多少/.test(s))return null;
 const all=/(?:一个|每个?|某个?)(?:内部)?(?:空间|输出)?(?:位置|像素|点)(?:上|的|处)?(?:全部|所有|共计)/.test(s);
 const single=/(?:一个|单个|每个?|每一)(?:内部)?输出(?:标量|元素|值)|(?:一个|单个|每个?|每一)输出通道(?:上|的)?(?:一个|每个?|单个)(?:内部)?(?:空间)?(?:位置|像素|点)/.test(s);
 if(single===all||all&&(!positive(cout)||target!==undefined&&target!==cout)||single&&(target!==undefined||/所有输出|全部输出/.test(s)))return null;
 const num=kx*ky*cin,answer=num*(all?cout:1);
 const why='每个输出标量需要 '+kx+'×'+ky+'×'+cin+'='+num+' 次乘法。'+(all?'同一位置所有 '+cout+' 个输出通道共 '+answer+' 次。':'');
 return numeric(q,'conv-mul',answer,why,'次(?:标量乘法|乘法)?');
}
function convolution(q){
 const s=q.s.replace(/无空洞|不使用空洞|不使用膨胀|无膨胀|不分组|无分组|无偏置|忽略偏置|不计偏置/g,'');
 if(/分组|组卷积|分离|逐通道|深度卷积|稀疏|深度可|dilation|空洞|膨胀|depthwise|偏置|步距|转置|反卷积|上采样|反向|向上取整|非零|反褶积|傅里叶|fft|winograd|后续|第一层|第二层|连续两层/.test(s))return null;
 const [kx,ky]=only(s,/(?:卷积核|滤波器|卷积窗口|核)(?:的)?(?:空间)?(?:大小|尺寸|形状)?(?:是|为|=|:)?(\d+)\*(\d+)|(\d+)\*(\d+)的?(?:卷积核|滤波器|卷积窗口)/g);
 if(!positive(kx,ky))return null;
 return /乘法/.test(s)?channels(q,kx,ky):shape(q,kx,ky);
}
function workload(q){
 const s=q.s.replace(/不做额外填充|无填充|不填充|不补零|无偏置|不计偏置|不考虑偏置/g,'');
 if(/填充|补零|分块|掩码|稀疏|转置|偏置|分批|跳过|矩阵链|矩阵向量|求和树|非零|非方阵扩展|批量|忽略|额外|优化|乘加以外|每个?线程|向量化|首项|第一项|单独|特殊|初值非|最多|至少|约为|排除|效率|只计|只考虑|首行|首列|最后一列|最后一行|两批|除.*外|部分|仅|剩余|奇数|偶数|舍去|对角|除去|一半|两次|两条|两轮|提前|第几个|边界|开销|指令数/.test(s))return null;
 const clauses=s.split(/[。,;?]/).filter(Boolean);
 const ask=clauses.at(-1)||'';
 const total=/共|合计|总|完整输出|所有输出|整个|全部|一共/.test(ask);
 const per=/(?:每个?|单个|一个)输出(?:元素|标量|值)/.test(ask);
 if(total===per||/(?:和|及|并|与|还需|再加|且)/.test(ask))return null;
 const mul=/(?:多少|几)次(?:标量)?乘法|乘法次数(?:为|是)?多少/.test(ask);
 const fused=/(?:多少|几)(?:条|次)(?:标量)?(?:fmaf?|融合乘加)|(?:fmaf?|融合乘加)(?:调用|执行)?次数(?:为|是)?多少/.test(ask);
 const flop=/(?:多少|几)(?:次|个)?(?:浮点操作|浮点运算|flops?)|浮点(?:运算|操作)(?:次数|数)(?:为|是)?多少/.test(ask);
 if([mul,fused,flop].filter(Boolean).length!==1)return null;
 const [weight]=only(s,/每(?:次|条|个)(?:标量)?(?:fmaf?|融合乘加)(?:指令)?(?:按|计|计作|计为|算|算作)(\d+)(?:次|个)?(?:浮点运算|浮点操作|flops?)/g);
 if(flop?weight!==2:weight!==undefined)return null;
 const [start]=only(s,/(?:从|初始化为|初值为|初始值为|初值是|初值=|初始为)(\d+)/g);
 const instruction=s.match(/(?:每(?:一|个)?(?:项|元素|轮|步|内层迭代|内积项|循环迭代)|内层每(?:轮|次|步))(?:都|均)?(?:执行|调用|使用|做|采用)(一|1)(?:次|条)(?:[a-z]\[[a-z]\]=|[a-z]+=)?(?:标量)?(?:fmaf?|融合乘加)/);
 const used=[start,weight,instruction?.[1]==='1'?1:undefined];
 let count,why;
 if(/矩阵|c=a\*b/.test(s)){
  if(!/矩阵乘|矩阵的?乘积|c=a\*b/.test(s))return null;
  const dims=[...s.matchAll(/(\d+)\*(\d+)/g)];
  if(dims.length!==2||/b\*a/.test(s))return null;
  const [[m,k],[kk,n]]=dims.map(t=>t.slice(1).map(Number));
  if(!positive(m,k,kk,n)||k!==kk||!equalCount(s,[...used,m,k,kk,n]))return null;
  if(mul){
   if(instruction||/fmaf?|融合乘加|张量|tensor/.test(s)||!/朴素|普通|常规|标准|直接计算|三重循环|经典/.test(s))return null;
  }else if(!instruction||start!==0)return null;
  count=per?k:m*n*k;
  why='输出 '+m+'×'+n+'，每个元素对应长度为 '+k+' 的内积。'+(per?'只计一个输出，':'完整输出共 ');
 }else{
  const [len]=only(s,/(?:向量)?长度(?:为|是|=|:)?(\d+)/g);
  if(!positive(len)||!/向量/.test(s)||!equalCount(s,[...used,len])||!total)return null;
  if(/点积|内积/.test(s)){
   if(!mul&&(!instruction||start!==0))return null;
   if(mul&&/fmaf?|融合乘加/.test(s))return null;
   why='两个等长向量按下标配对，内积有 '+len+' 项，';
  }else if(/每个?元素/.test(s)&&instruction&&!mul){
   why='共 '+len+' 个向量元素，每项执行一次融合乘加，';
  }else return null;
  count=len;
 }
 if(!Number.isSafeInteger(count))return null;
 return numeric(q,mul?'scalar-mul':flop?'scalar-flop':'scalar-fma',flop?count*weight:count,
   why+count+' 次'+(mul?'乘法。':'融合乘加。')+(flop?'每次计 2 个 FLOP，共 '+count*weight+' 个。':''),
   mul?'次(?:标量乘法|乘法)?':flop?'(?:个|次)?(?:flops?|浮点运算|浮点操作)|次':'(?:次|条)(?:fmaf?|融合乘加)?');
}
function solve(question){
 if(typeof question!=='string'||question.length>1800)return null;
 const p=split(question);
 if(p.negative||p.broken||p.mode==='multi'||p.keys.length<2||/【材料】/.test(p.stem))return null;
 const s=norm(p.prompt);
 if(!/卷积|矩阵|向量|c=a\*b/.test(s)||/如下图|如图|图示|图中|不清|未知|不成立|错误|不正确|不符合|换成|改为|变为|分别是|分别为|分别求|不同情况|增加|减少|(?:\?.*){2}|(?:多少|几次|几个|几条).*(?:多少|几次|几个|几条)|-\d|\d+\.\d+|[<>÷%/]|gflop|tflop|kflop|mflop/.test(s))return null;
 const opts=p.keys.map(k=>norm(p.opts[k]).replace(/[。.]$/,''));
 if(opts.length!==new Set(opts).size)return null;
 const q={s,p,opts};
 return /卷积/.test(s)?convolution(q):workload(q);
}
module.exports={solve};
