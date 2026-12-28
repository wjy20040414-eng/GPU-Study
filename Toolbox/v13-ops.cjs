'use strict';
const Paper=require('./paper.cjs');
const Units=require('./units.cjs');
const norm=x=>x.normalize('NFKC').toLowerCase().replace(/[\s\x60]/g,'').replace(/×|(?<=\d)x(?=\d)/g,'*').replace(/[、，]/g,',').replace(/−/g,'-');
function unique(s,re){
 const hits=[...s.matchAll(new RegExp(re.source,'g'))];
 return hits.length===1?hits[0].slice(1).map(Number):[];
}
const pos=(...a)=>a.every(x=>Number.isSafeInteger(x)&&x>0&&x<=2147483647);
const nat=(...a)=>a.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647);
function scalar(p,kind,n,explanation,unit=''){
 if(!Number.isSafeInteger(n))return null;
 const v=p.keys.map(k=>Units.scalar(p.opts[k]));
 if(v.some(x=>!x||x.family&&x.family!==(unit==='B'?'bytes':'count')))return null;
 const match=Units.match(p.opts,n+unit);
 return match?.key?{kind,choice:match.key,explanation}:null;
}
function transpose(p,s){
 if(!/转置/.test(s)||!/b按行(?:连续)?存储/.test(s)||!/从0开始/.test(s)||!/字节(?:偏移|的位置|\?|。|$)/.test(s)||
  /列主序|按列|b转置|b的转置|交换两次|原矩阵.*偏移|负步长/.test(s))return null;
 const [h,w]=unique(s,/(\d+)行(\d+)列/);
 const [x,y]=unique(s,/a\[(\d+)\]\[(\d+)\]/);
 const [step]=unique(s,/行(?:首间距|跨度|间距|步长|距)(?:为|是|=)?(\d+)个(?:元素|float|double|数)/);
 const [b]=unique(s,/每个(?:float|double|元素|数)(?:占|为|占用)(\d+)字节/);
 if(!pos(h,w,step,b)||!nat(x,y)||x>=h||y>=w||step<h)return null;
 const bytes=(y*step+x)*b;
 return scalar(p,'transpose-offset',bytes,'A['+x+']['+y+'] 对应 B['+y+']['+x+']。按目标行跨度计算，('+y+'×'+step+'+'+x+')×'+b+' = '+bytes+' 字节。','B');
}
function conv(p,s){
 if(!/卷积/.test(s)||!/输出(?:的)?(?:高和宽|高度和宽度|尺寸\(高\*宽\)|形状\(高\*宽\))/.test(s)||
  /向上取整|反卷积|转置|横向和纵向|宽和高|先宽|左右上下|ceil|池化|裁去|same/.test(s))return null;
 const [h,w]=unique(s,/输入(?:图像|特征图)?高(?:为|度为|=)?(\d+),?宽(?:为|度为|=)?(\d+)/);
 const [kh,kw]=unique(s,/卷积核高(?:为|度为|=)?(\d+),?宽(?:为|度为|=)?(\d+)/);
 const [dh,dw=dh]=/空洞|膨胀/.test(s)?unique(s,/(?:空洞率|膨胀率)(?:分别|均)?(?:为|=|是)?(\d+)(?:[,和*](\d+))?/):[1,1];
 const [sh,sw0]=unique(s,/步[长幅](?:分别|均)?(?:为|=|是)?(\d+)(?:[,和*](\d+))?/);
 const sw=Number.isNaN(sw0)?sh:sw0;
 const dw1=Number.isNaN(dw)?dh:dw;
 let pads=unique(s,/上,?下,?左,?右(?:依次|分别)?(?:填充|补零)(?:为|=)?(\d+),(\d+),(\d+),(\d+)/);
 if(!pads.length){
   const [all]=unique(s,/(?:四周|各边|每侧)(?:各|均)?(?:填充|补零)(?:为|=)?(\d+)/);
   pads=Array(4).fill(/无填充|不填充/.test(s)?0:all);
 }
 if(!pos(h,w,kh,kw,dh,dw1,sh,sw)||!nat(...pads))return null;
 const [t,b,l,r]=pads;
 const eh=1+(kh-1)*dh,ew=1+(kw-1)*dw1;
 const oh=Math.floor((h+t+b-eh)/sh)+1,ow=Math.floor((w+l+r-ew)/sw)+1;
 if(!pos(oh,ow))return null;
 const keys=p.keys.filter(k=>{
   const a=norm(p.opts[k]).match(/^(?:\((\d+)[,*](\d+)\)|(\d+)[,*](\d+))$/);
   return a&&+(a[1]||a[3])===oh&&+(a[2]||a[4])===ow;
 });
 return keys.length===1?{choice:keys[0],kind:'conv-output-pair',explanation:'有效核大小为 '+eh+'×'+ew+'。输出高 ⌊('+h+'+'+t+'+'+b+'−'+eh+')/'+sh+'⌋+1 = '+oh+'，宽 ⌊('+w+'+'+l+'+'+r+'−'+ew+')/'+sw+'⌋+1 = '+ow+'。'}:null;
}
function shared(p,s){
 if(!/共享内存/.test(s)||!/(?:每块|每个?线程块).{0,14}(?:共需|多少|总计|合计)/.test(s)||
    /(?:填充|对齐|padding)/.test(s.replace(/不计(?:对齐和填充|对齐|填充)/g,''))||
    /其他|其它|另一个|(?:另|额外).{0,6}字节|三缓冲|全网格|总网格/.test(s))return null;
 const [m,k]=unique(s,/a的?(\d+)\*(\d+)(?:子块|分块|块|tile)/);
 const [k2,n]=unique(s,/b的?(\d+)\*(\d+)(?:子块|分块|块|tile)/);
 const [width]=unique(s,/每个?元素(?:占|为|占用)?(\d+)字节/);
 if(!pos(m,k,k2,n,width)||k!==k2||!/各(?:保留|分配|使用)?(?:2|两)份缓冲|(?:采用|使用|均用|均采用)双缓冲/.test(s))return null;
 const [tmp]=unique(s,/(\d+)kib(?:的)?(?:临时|辅助)/);
 if(/临时|辅助|另外|额外/.test(s)&&!nat(tmp))return null;
 if((s.match(/\d+/g)||[]).length!==5+(tmp!=null?1:0)+(/各(?:保留|分配|使用)?2份/.test(s)?1:0))return null;
 const bytes=2*width*(m*k+k*n)+(tmp||0)*1024;
 return scalar(p,'tile-buffer-bytes',bytes,'A、B 子块均使用双缓冲，2×('+m+'×'+k+'+'+k+'×'+n+')×'+width+' + '+(tmp||0)+'×1024 = '+bytes+' B。','B');
}
function regroup(p,s){
 if(!/动态(?:warp|线程束)形成/.test(s)||!/允许[^,。]{0,38}(?:重组|重新组合)/.test(s)||!/不能混编|不得混编|分别重组/.test(s)||
    /不允许|禁止跨|不可跨|不正确|错误|不能够|不能跨|多次|最多要|最多需要/.test(s)||!/(?:最少|至少).{0,16}(?:发射|执行)/.test(s)||!/首条|第一条/.test(s))return null;
 const [n,w]=unique(s,/(\d+)个完整的?(\d+)(?:个)?线程束/);
 const list=s.match(/分别有?(\d+(?:,\d+)+)个?线程(?:走|进入|选择)真(?:分支|路径)/)?.[1].split(',').map(Number);
 const [cap]=unique(s,/(?:每个?|各)新线程束最多(?:容纳)?(\d+)/);
 if(!list||!pos(n,w)||!nat(...list)||w>128||list.length!==n||list.some(x=>x>w)||cap!=null&&cap!==w)return null;
 const a=list.reduce((u,v)=>u+v,0),b=n*w-a;
 const out=Math.ceil(a/w)+Math.ceil(b/w);
 return scalar(p,'regroup-paths',out,'真路径共有 '+a+' 个线程，假路径有 '+n+'×'+w+'−'+a+' = '+b+' 个线程。路径分开组束，⌈'+a+'/'+w+'⌉ + ⌈'+b+'/'+w+'⌉ = '+out+' 次发射。');
}
function flops(p,s){
 if(!/(?:α|alpha)\*?a\*?b\+(?:β|beta)\*?c/.test(s)||!/每个输出元素/.test(s)||!/从[零0]开始/.test(s)||
  !/(?:一次|1次)(?:浮点)?乘法/.test(s)||!/最后.{0,6}一次(?:浮点)?(?:融合乘加|fma)/.test(s)||
  !/(?:一次|每次)(?:融合乘加|fma)按2次浮点运算/.test(s)||!/(?:整个|总共|共计).{0,16}浮点运算/.test(s)||
  /偏置|开方|激活函数|减法|跳过|分组|稀疏/.test(s))return null;
 const [m,k]=unique(s,/a(?:为|是|=)(\d+)\*(\d+)/);
 const [k2,n]=unique(s,/b(?:为|是|=)(\d+)\*(\d+)/);
 const [terms]=unique(s,/执行(\d+)次(?:浮点)?(?:融合乘加|fma)/);
 if(!pos(m,k,k2,n)||k2!==k||terms!==k)return null;
 const value=m*n*(2*k+1+2);
 return scalar(p,'gemm-epilogue',value,'共 '+m+'×'+n+' 个输出，每个点积含 '+k+' 次融合乘加，另有一次乘法和一次融合乘加，合计 '+m+'×'+n+'×(2×'+k+'+1+2) = '+value+' 次浮点运算。');
}
function reuse(p,s){
 if(!/矩阵乘/.test(s)||!/朴素.{0,18}每个输出.{0,10}独立读/.test(s)||
  !/分块.{0,30}(?:读入|加载到)共享内存一次/.test(s)||!/朴素.{0,16}是分块.{0,16}多少倍/.test(s)||/边界|不满|不完整/.test(s))return null;
 const [m,n]=unique(s,/(\d+)\*(\d+)的?输出(?:子块|分块|块)/);
 const [k]=unique(s,/(?:点积|内积)长度(?:为|是|=)?(\d+)/);
 if(!pos(m,n,k))return null;
 const original=2*m*n*k,tiled=(m+n)*k;
 if(!Number.isSafeInteger(original)||!Number.isSafeInteger(tiled))return null;
 const hits=Units.match(p.opts,String(original/tiled)+'倍');
 return hits?.key?{choice:hits.key,kind:'tile-read-ratio',explanation:'朴素读取 2×'+m+'×'+n+'×'+k+' = '+original+' 个元素，分块一次读取 ('+m+'+'+n+')×'+k+' = '+tiled+' 个元素，二者相除为 '+(original/tiled)+' 倍。'}:null;
}
function correlation(p,s){
 if(!/互相关|不翻转/.test(s)||!/无偏置|不加偏置|没有偏置/.test(s)||!/输出/.test(s)||
   /多通道|激活|带偏置|再加|空洞|膨胀|旋转/.test(s))return null;
 const block=s.match(/输入窗口[:=]?((?:\([-+\d,]+\),?)+)卷积核[:=]?((?:\([-+\d,]+\),?)+)[。.]?$/);
 if(!block)return null;
 const [a,b]=block.slice(1).map(t=>[...t.matchAll(/\(([+-]?\d+(?:,[+-]?\d+)*)\)/g)].map(m=>m[1].split(',').map(Number)));
 if(!a.length||a.length!==b.length||[...a,...b].some(row=>row.length!==a[0].length))return null;
 const y=b.flat(),values=a.flat().map((v,i)=>v*y[i]);
 if(!values.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=1e10))return null;
 const out=values.reduce((v,w)=>v+w,0);
 return scalar(p,'window-correlation',out,'按互相关逐位置相乘，不翻转卷积核。各项乘积为 '+values.join('、')+'，相加得 '+out+'。');
}
function reorder(p,s){
 if(!/连续/.test(s)||!/从0开始/.test(s)||!/线性/.test(s)||!/新布局|重排后|转换后/.test(s)||/填充|跨步|切片|列主序|字节/.test(s))return null;
 const layouts=s.match(/n[chw]{3}/g);
 if(layouts?.length!==2||layouts.some(t=>new Set(t).size!==4)||layouts[0]===layouts[1])return null;
 const dim={},index={};
 for(const k of 'nchw'){
  const [val]=unique(s,new RegExp(k+'[=:](\\d+)'));
  if(!pos(val))return null;
  dim[k]=val;
 }
 const match=s.match(/\(([nchw](?:,[nchw]){3})\)[=:]\((\d+(?:,\d+){3})\)/);
 if(!match)return null;
 const coord=match[2].split(',').map(Number);
 match[1].split(',').forEach((k,i)=>index[k]=coord[i]);
 let value=0,expr='';
 for(const k of layouts[1]){
  if(!nat(index[k])||index[k]>=dim[k])return null;
  value=value*dim[k]+index[k];
  expr=expr?'('+expr+'×'+dim[k]+'+'+index[k]+')':String(index[k]);
 }
 return scalar(p,'layout-reorder',value,'按 '+layouts[1].toUpperCase()+' 次序折叠维度，最后一维连续。元素下标为 '+expr+' = '+value+'。');
}
function solve(question){
 if(typeof question!=='string'||question.length>2500)return null;
 const p=Paper.split(question);
 if(p.broken||p.mode!=='single'||p.keys.length<3||/【公共条件】|【图示】|【不清】/.test(p.stem)||
    Paper.reverse(p.prompt.replace(/不能混编/g,'禁止混编')))return null;
 const s=norm(p.prompt);
 if(/下列|不符合|不等于|不匹配|不可能|选出错误|并求|同时求|除此|改为|改成|以上|以下说法|分别判断/.test(s))return null;
 const results=[transpose,conv,shared,regroup,flops,reuse,correlation,reorder].map(f=>f(p,s)).filter(Boolean);
 return results.length===1?results[0]:null;
}
module.exports={solve};
