'use strict';
const product=a=>a.reduce((u,v)=>u*v,1);
function gcd(a,b){while(b)[a,b]=[b,a%b];return a;}
// Sample indices are i*s + j*d. After dividing by gcd(s,d), equal
// indices lie on the lattice step (d/g,-s/g). Count initial points only.
function touched(n,k,s,d){
 const g=gcd(s,d);
 return n*k-Math.max(0,n-d/g)*Math.max(0,k-s/g);
}
function vector(x){
 if(!['[]','()','{}'].includes(x[0]+x.at(-1))||!/^[-]?\d+(?:\.\d+)?(?:[、,]-?\d+(?:\.\d+)?)*$/.test(x.slice(1,-1)))return null;
 return x.slice(1,-1).split(/[,、]/).map(Number);
}
// 1D direct convolution with an explicit boundary mode. An asymmetric
// coefficient vector requires a stated orientation for any point query.
function explicitSeries({s,q,ask,number}){
 const input=s.match(/(?:输入|信号|数组|序列|N|X)[为是=]?(\[[^\]]+\]|\{[^}]+\})/i);
 const kernel=s.match(/(?:掩码|卷积核|权重|滤波器|M|H|W)[为是=]?(\[[^\]]+\]|\{[^}]+\})/i);
 const mode=q.match(/(?:有效|同尺寸|同长|完全|全|valid|same|full)卷积/ig);
 if(!input||!kernel||mode?.length!==1||/步长(?![为=]?1(?!\d))|空洞率|膨胀率|跳过零系数/.test(s))return null;
 const x=vector(input[1]),w=vector(kernel[1]);
 if(!x||!w||x.length<w.length)return null;
 const n=x.length,k=w.length,same=/同尺寸|同长|same/i.test(mode[0]),full=/全|full/i.test(mode[0]);
 if(same&&k%2===0)return null;
 const pad=full?k-1:same?(k-1)/2:0,len=n+2*pad-k+1;
 const name='一维卷积边界',why='输入 '+n+' 项，核宽 '+k+'，两端各补 '+pad+' 项，输出长度 '+len+'。';
 if(/(?:P|输出|结果)(?:的)?(?:尺寸|长度|大小)(?:是|为)?多少/i.test(ask))return number(len,name,why);
 if(/共.*(?:填充|补).*多少.*(?:halo|晕区|零)/i.test(ask)&&!/每侧|每端/.test(ask))return number(2*pad,name,why);
 if(/多少次乘法/.test(ask)&&!/每个|平均|仅计|只计|实际/.test(ask)){
  const skip=/跳过(?:越界|补零)|越界.*跳过/.test(ask);
  const ops=len*k-(skip?pad*(pad+1):0);
  return number(ops,name,why+(skip?'扣除越界乘法共 ':'按完整窗口计算共 ')+ops+' 次乘法。');
 }
 const at=ask.match(/(?:P|Y|输出)\[(\d+)\](?:等于|为|是)?多少/i);
 if(!at||+at[1]>=len||/从1开始|从1编号|一基/.test(s))return null;
 const plain=/不(?:进行)?翻转|不反转|互相关/.test(s),flip=!plain&&/翻转|反转|数学卷积/.test(s);
 if(!plain&&!flip&&!w.every((z,i)=>z===w[k-1-i]))return null;
 const offset=+at[1]-pad;
 if((offset<0||offset+k>n)&&!/零填充|补零|补0/.test(s))return null;
 if(flip)w.reverse();
 const y=w.reduce((acc,z,i)=>acc+z*(x[offset+i]??0),0);
 return number(y,name,why+'该窗口从下标 '+offset+' 开始，'+(flip?'将核翻转后':'按给定顺序')+'点乘得到 '+y+'。');
}
function shapes(s){
 let mask,out,input;
 const axis=s.match(/(?:卷积核|滤波窗口|核)[为是=]?(\d+)行[、,]?(\d+)列/);
 const width=s.match(/(?:卷积核|滤波窗口|核)宽(\d+)[、,]?高(\d+)/);
 if(axis)mask=axis.slice(1).map(Number);
 if(width)mask=[+width[2],+width[1]];
 let m;
 if((m=s.match(/(\d+)行[、,]?(\d+)列(?:内部)?输出/)))out=m.slice(1).map(Number);
 if((m=s.match(/(\d+)列[、,]?(\d+)行(?:连续)?输入/)))input=[+m[2],+m[1]];
 if((m=s.match(/(\d+)行[、,]?(\d+)列(?:连续)?输入/)))input=m.slice(1).map(Number);
 for(const shape of s.matchAll(/\d+×\d+(?:×\d+)?/g)){
  const a=shape[0].split('×').map(Number),i=shape.index;
  const left=s.slice(0,i),right=s.slice(i+shape[0].length);
  if(/^(?:卷积|核|掩码|滤波器|mask)/i.test(right)||/(?:卷积核|掩码|滤波器|mask)(?:尺寸)?[为是=]?$/i.test(left))mask=a;
  else if(/^(?:个)?(?:相邻|内部)?输出|^outputtile/i.test(right)||/输出(?:块|tile)?(?:尺寸)?[为含是=]?$/i.test(left))out=a;
  else if(/^(?:个)?(?:连续)?输入|^inputtile/i.test(right)||/输入(?:块|tile)?[为含是=]?$/i.test(left))input=a;
 }
 const eng=s.match(/outputtile(?:isa(?:square|cube)with|widthis)(\d+)elements/i),em=s.match(/mask(?:isa(?:square|cube)with|widthis)(\d+)elements/i);
 if(eng&&em){
  const dim=+(s.match(/([123])Dconvolution/i)?.[1]||0);
  if(dim){out=Array(dim).fill(+eng[1]);mask=Array(dim).fill(+em[1]);}
 }
 if(!mask&&(m=s.match(/(?:卷积核|卷积窗口|窗口|掩码)(?:宽|长|大小|宽度|长度)[为是=]?(\d+)/)))mask=[+m[1]];
 if(!out&&(m=s.match(/(?:连续|需要|计算)(\d+)个(?:内部)?输出/)))out=[+m[1]];
 if(!input&&(m=s.match(/(?:序列长|输入长度|序列长度)[为是=]?(\d+)/)))input=[+m[1]];
 return {out,input,mask};
}
module.exports=function convolution(env){
 const {s,q,ask,multi,number,all}=env;
 if(!/卷积|滤波|掩码|邻域|晕区|滑窗|窗口|convolution|(?:×\d+)核|权重.*翻转/i.test(s))return null;
 if(/多通道|[2-9]\d*个?通道|可分离|非对称|转置卷积|池化|环形|镜像|反射|周期边界/.test(s))return null;
 const kind='卷积窗口';
 let m,a,b;
 if(!multi&&/卷积/.test(q)&&/[{[]/.test(s)){
  const value=explicitSeries(env);
  if(value)return value;
 }
 if(/含两侧晕区/.test(s)&&/从0编号/.test(s)&&/共享下标\d+对应.*全局坐标/.test(ask)){
  const start=+s.match(/(?:首项|起点)(?:全局)?坐标[为是=]?(\d+)/)?.[1],r=+s.match(/半径[为是=]?(\d+)/)?.[1],i=+s.match(/共享下标(\d+)/)?.[1];
  return number(start-r+i,'晕区坐标','共享下标 0 对应 '+(start-r)+'，再加 '+i+' 得 '+(start-r+i)+'。');
 }
 if(multi&&/掩码.*翻转前后.*任意输入.*相同/.test(q)){
  return all(v=>{
   const x=vector(v);
   return x?x.every((e,i)=>e===x[x.length-1-i]):null;
  },kind,'对任意输入都保持点积不变，当且仅当掩码的首尾对应系数相等。');
 }
 if(!multi&&/邻域/.test(s)&&/翻转|相关/.test(s)&&/点乘|点积/.test(ask)&&
  (a=s.match(/邻域[^[]*(\[[^\]]+\])/))&&(b=s.match(/掩码[^[]*(\[[^\]]+\])/))){
  const x=vector(a[1]),w=vector(b[1]);
  if(!x||!w||x.length!==w.length)return null;
  const flip=!/不翻转|互相关/.test(s);
  if(flip)w.reverse();
  const sum=x.reduce((p,n,i)=>p+n*w[i],0);
  return number(sum,kind,(flip?'翻转后':'按原顺序')+'权重为 '+w.join('、')+'，与邻域点乘得 '+sum+'。');
 }
 if(/不翻转.*加权和/.test(s)&&/左端越界补0/.test(s)&&/第一项输出/.test(ask)&&
  (a=s.match(/信号前.{1,3}项[为是](-?[\d、.]+),/))&&(b=s.match(/权重(\([^)]+\))/))){
  const x=vector('['+a[1]+']'),w=vector(b[1]);
  if(!x||!w||w.length%2!==1||x.length<=(w.length>>1))return null;
  const c=w.length>>1,sum=x.slice(0,c+1).reduce((p,n,i)=>p+n*w[i+c],0);
  return number(sum,kind,'左侧补零，首项从中心权重开始与右侧样本逐项相乘，和为 '+sum+'。');
 }
 if(/一维滑窗/.test(s)&&/完整窗口集合/.test(s)&&/最(?:左|右)端.*用于几个输出/.test(ask)&&/连续输出/.test(s))
  return number(1,kind,'在一组完整滑动窗口中，最外端的输入只被端点窗口覆盖。');
 if(/(?:步幅|步长|空洞率|膨胀率)(?!均?[为是=:]?\d)/.test(s)||/(?:步幅|步长|空洞率|膨胀率)[^,。]{0,4}\d+(?:×|、|和|与|\.)\d/.test(s))return null;
 const stride=+(s.match(/(?:步幅|步长|stride)均?[为是=:]?(\d+)/i)?.[1]||1);
 const dilation=+(s.match(/(?:膨胀率|空洞率|dilation)[为是=:]?(\d+)/i)?.[1]||1);
 if(!stride||!dilation)return null;
 if(!multi&&/居中/.test(s)&&stride===1&&dilation===1){
  const n=+(s.match(/(?:长度|长)[为是]?(\d+)的?(?:向量|序列|输入)/)?.[1]);
  const k=+(s.match(/(?:用|使用)(?:长度|宽)[为是]?(\d+)的?居中/)?.[1]||s.match(/居中(?:宽度?|长度?)[为是]?(\d+)/)?.[1]);
  if(n&&k&&k%2===1&&(/同长|同尺寸/.test(s)||+s.match(/保留(\d+)个输出/)?.[1]===n)){
   const r=(k-1)/2,e=Math.min(n,r),outside=2*e*(r-(e-1)/2);
   const why='半径为 '+r+'，两端越界位置合计 '+outside+' 次。';
   if(!/乘法/.test(ask)&&/(?:序列外|越界|外部).*位置.*(?:多少|几个)/.test(ask))return number(outside,kind,why);
   if(/越界.*跳过|跳过.*越界/.test(s)&&/多少次乘法/.test(ask))
    return number(n*k-outside,kind,why+'乘法数为 '+n+'×'+k+'−'+outside+'='+(n*k-outside)+'。');
  }
 }
 if(/均值滤波/.test(s)&&/图内样本|有效样本/.test(s)&&!multi&&(m=s.match(/(\d+)×(\d+)均值滤波/))){
  const h=+m[1],w=+m[2];
  if(!h||!w||h%2===0||w%2===0)return null;
  const corner=/[左右][上下]角|[上下][左右]角/.test(s);
  const top=/[上下]边缘非角点/.test(s)&&w<=3,side=/[左右]边缘非角点/.test(s)&&h<=3;
  if(!(corner||top||side))return null;
  const count=(corner||top?(h+1)/2:h)*(corner||side?(w+1)/2:w);
  const why='去掉图像边界外的样本后，有效样本共 '+count+' 个。';
  if(/除数|有效样本数.*多少/.test(ask))return number(count,kind,why);
  if(/输出(?:是|为)?多少/.test(ask)&&(m=s.match(/(?:像素|样本)(?:的)?和[为是=](-?\d+(?:\.\d+)?)/)))
   return number(+m[1]/count,kind,why+'像素和 '+m[1]+' 除以 '+count+' 得 '+(+m[1]/count)+'。');
 }
 const {out,input,mask}=shapes(s);
 if(!mask||[...mask,...out||[],...input||[]].some(v=>!v||v>1e7))return null;
 if(!out&&input&&input.length===mask.length&&/完整窗口|窗口完整|无填充|有效卷积/.test(s)&&/完整窗口数量|产出多少项|输出(?:个数|总数|有多少)/.test(ask)){
  const shape=input.map((n,i)=>Math.max(0,Math.floor((n-1-(mask[i]-1)*dilation)/stride)+1));
  return number(product(shape),kind,'每轴按 ⌊(输入长度−有效核宽)/步长⌋+1 取完整窗口，得到 '+shape.join('×')+' 个。');
 }
 if(!out||input||out.length!==mask.length)return null;
 const span=out.map((n,i)=>(n-1)*stride+(mask[i]-1)*dilation+1);
 const cells=product(span),used=product(out.map((n,i)=>touched(n,mask[i],stride,dilation)));
 const ops=product(out)*product(mask),extra=cells-product(out);
 if(![cells,ops,used].every(Number.isSafeInteger))return null;
 const why='每轴跨度为 (输出长度−1)×步长+(核长−1)×膨胀率+1，输入覆盖 '+span.join('×')+'，共 '+cells+' 个位置。';
 if(multi){
  if(stride!==1||dilation!==1)return null;
  const corner=/左上角|右上角|左下角|右下角/.test(s)&&/同尺寸零填充/.test(s)&&/足够大/.test(s);
  if(corner&&mask.some(k=>k%2===0))return null;
  const real=corner?product(span.map((n,i)=>n-(mask[i]-1)/2)):cells;
  return all(v=>{
   let c;
   if((c=v.match(/^输入块边长为(\d+)$/)))return span.every(n=>n===+c[1]);
   if((c=v.match(/^输入块比输出块多(\d+)个位置$/)))return extra===+c[1];
   if((c=v.match(/^(?:不跳过任何乘法时)?(?:要做|需|共)(\d+)次乘法$/)))return ops===+c[1];
   if((c=v.match(/^(?:每个|每一)(?:不同)?输入(?:元素|位置)(?:都|均)?(?:恰好|正好)?(?:参与|用于)(\d+)次乘法$/))&&!corner)return +c[1]===1&&ops===cells;
   if(!corner)return null;
   if((c=v.match(/^(?:只需)?从原图读取(\d+)个不同元素$/)))return +c[1]===real;
   if((c=v.match(/^(?:包?含|计入)补零(?:位置|项)的(?:完整)?(?:矩形)?输入(?:区域|块)[是为](\d+)×(\d+)$/)))return span.join('×')===c[1]+'×'+c[2];
   if((c=v.match(/^(?:若(?:显式)?填满完整输入(?:区域|块),)?(?:其中)?(?:有|需要)?(\d+)个(?:位置|元素)(?:应|需)?(?:填零|补零)$/)))return +c[1]===cells-real;
   if((c=v.match(/^(?:(?:去掉|跳过)原图外(?:部)?的输入(?:位置|元素)后,)?(?:有效)?输出(?:也)?(?:应|需)?(缩小为|为|保持为)(\d+)×(\d+)$/)))
    return c[1]!=='缩小为'&&out.join('×')===c[2]+'×'+c[3];
  },kind,why+(corner?'图内 '+real+' 个，需补零 '+(cells-real)+' 个。':'总乘法 '+ops+' 次，输入比输出多 '+extra+' 个位置，最外角只用一次。'));
 }
 if(/边界|边缘|[上下]角|有填充|零填充|越界/.test(s)&&!/内部|内区/.test(s))return null;
 if(/平均.*(?:乘法|使用|复用)|averagenumberoftimes.*inputelement/i.test(ask)){
  const count=/完整输入|整个输入|entireinput/i.test(s)?cells:used;
  return number(ops/count,'卷积输入复用',why+'共 '+ops+' 次乘法，平均每个加载元素使用 '+ops+'/'+count+' 次。');
 }
 if(/多少次.*乘法|乘法(?:总数|次数)/.test(ask)&&!/跳过|稀疏/.test(s))
  return number(ops,kind,product(out)+' 个输出各做 '+product(mask)+' 次乘法，总计 '+ops+' 次。');
 if(/比输出.*多多少|多出多少|晕区.*多少个/.test(ask))return number(extra,kind,why+'减去输出 '+product(out)+' 个位置还余 '+extra+' 个。');
 if(/不同输入|实际用到|不同的输入/.test(s)&&/多少个输入元素|几个不同输入|输入元素.*多少/.test(ask))
  return number(used,kind,why+'按步长与膨胀率去除重复及未访问的位置后，共需 '+used+' 个不同输入。');
 if(/连续输入.*(?:几个|多少)|完整.*输入.*(?:多少|几个)|inputtilewidth|howmanyelementsareineachinputtile/i.test(ask))
  return number(cells,kind,why);
 return null;
};
