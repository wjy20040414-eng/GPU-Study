'use strict';
const {split} = require('./paper.cjs');

const clean = s => s.replace(/[\s\x60]/g,'').replace(/[−–]/g,'-').replace(/[、]/g,',');
const numbers = s => (s.match(/-?\d+/g)||[]).map(Number);
const safe = x => x.every(Number.isSafeInteger);
const positive = x => safe(x) && x.every(v => v > 0);
const equal = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i]);
// Require every numeric parameter to be accounted for, including repeated declarations.
function covered(s, ...fields) {
  const sort = a => a.sort((x,y)=>x-y);
  return equal(sort(numbers(s)),sort(fields.flat()));
}
function tuple(s) {
  if (/^\(.*\)$|^\[.*\]$/.test(s)) s=s.slice(1,-1);
  if (!/^-?\d+(?:(?:,|与|和|及)-?\d+)*$/.test(s)) return null;
  return numbers(s);
}
function result(kind,value,why,parse=tuple) {
  return safe(value) ? {kind,value,why,parse} : null;
}

function matrixIndex(s) {
  const layout=s.match(/行主序|列主序/g);
  const a=s.match(/A(?:的)?(?:尺寸|大小|形状)?(?:为|是|=)?(\d+)[×x*](\d+)/);
  const b=s.match(/B(?:的)?(?:尺寸|大小|形状)?(?:为|是|=)?(\d+)[×x*](\d+)/);
  const c=s.match(/C\[(\d+),(\d+)\]/);
  const k=s.match(/k=(\d+)/);
  if(layout?.length!==1||!a||!b||!c||!k||!(/C=A[×*]?B(?![a-zA-Z0-9'^+*/×-])/.test(s)&&/从0开始/.test(s))) return;
  if(!/A(?:,|和|与|及)B[^。?]*(?:一维|线性)(?:下标|索引|偏移)/.test(s) ||
     /转置|字节|稀疏|填充|补齐|对齐|步长|pitch|stride|偏移量为|逆序/i.test(s)) return;
  const [m,l,r,n,i,j,t]=[a[1],a[2],b[1],b[2],c[1],c[2],k[1]].map(Number);
  if (!positive([m,n,l]) || l!==r || i>=m || j>=n || t>=l || !covered(s,m,l,r,n,0,i,j,t)) return;
  const row = layout[0]==='行主序';
  const left=row?i*l+t:t*m+i, right=row?t*n+j:j*r+t;
  return result('matrix-index',[left,right],
    '按'+layout[0]+'从零编号，A['+i+','+t+'] 的下标为 '+left+'，B['+t+','+j+'] 的下标为 '+right+'。');
}

function fma(s) {
  const shape=s.match(/(?:输出|结果)(?:有|为)?(\d+)行,?(\d+)列/);
  const len=s.match(/(?:内积|点积)长度(?:为|是|=)?(\d+)/);
  const weight=s.match(/每条(?:标量)?(?:融合乘加|FMA)(?:指令)?(?:计|算|按)(\d+)次浮点运算/i);
  if (!shape||!len||!weight||!/矩阵乘/.test(s)||
      !/每(?:个)?(?:内积|点积)?项(?:都|均)?执行一条标量(?:融合乘加|FMA)/i.test(s)||
      !/(?:全部|总共|总计|共需|共计)[^。?]*多少条(?:标量)?(?:融合乘加|FMA)(?:指令)?[,和与]多少次浮点运算/i.test(s)||
      /跳过|除外|稀疏|省略|不计|忽略|另加|额外/.test(s)) return;
  const m=+shape[1],n=+shape[2],k=+len[1],w=+weight[1];
  if (!positive([m,n,k,w]) || !covered(s.replace(/初值为0/g,''),m,n,k,w)) return;
  const count=m*n*k;
  return result('matrix-fma',[count,count*w],
    '每个输出执行 '+k+' 条标量融合乘加，共 '+m+'×'+n+'×'+k+'='+count+' 条。按每条 '+w+' 次计，共 '+count*w+' 次浮点运算。',
    text => /^\d+条[,和与]\d+次$/.test(text)?numbers(text):tuple(text));
}

function contiguous(s) {
  const threads=s.match(/每(?:个)?(?:线程)?块(?:有|含|为)?(\d+)个?线程/);
  const chunk=s.match(/(?:每个?)?线程[^,。;?]{0,18}?(?:连续处理|处理连续)(?:的)?(\d+)个(?:位置|元素)/);
  const goal=s.match(/(?:位置|元素)(\d+)(?:所?对应)?的块号,线程号[,和与及][^。?]*偏移/);
  const block=s.match(/覆盖[^,。;?\d]{0,12}(\d+)个(?:位置|元素)/);
  if (!threads||!chunk||!goal||!/从0开始/.test(s)||!/按编号连续/.test(s)||
      /交错|跨步|逆序|跳过|反向|循环|不连续|从后|二维|三维|warp/i.test(s)) return;
  const t=+threads[1],n=+chunk[1],x=+goal[1];
  if(!positive([t,n,t*n])||!Number.isSafeInteger(x)||(block&&+block[1]!==t*n)||
      !covered(s,t,n,x,0,block?[t*n]:[])) return;
  const b=Math.floor(x/(t*n)),local=x%(t*n),thread=Math.floor(local/n);
  return result('contiguous-index',[b,thread,local%n],
    '每块覆盖 '+(t*n)+' 个元素，位置 '+x+' 在第 '+b+' 号块内的偏移为 '+local+'。除以 '+n+' 得线程号 '+thread+'，余数 '+local%n+' 是线程内偏移。');
}

function reduction(s) {
  const a=s.match(/数组(?:a)?(?:为|=)?(\[-?\d+(?:,-?\d+)+\])/);
  const steps=s.match(/步长s?(?:依次为|分别为|=)(\d+(?:,\d+)*)/);
  const stop=s.match(/步长(?:s=)?(\d+)(?:的)?(?:一轮|这轮)?结束/);
  const next=s.match(/步长(?:s=)?(\d+)(?:尚未|还未|未)开始/);
  const query=s.match(/a\[(\d+)\][,和与及]a\[(\d+)\]/);
  const size=s.match(/(\d+)个?线程(?:块)?/);
  if(!a||!steps||!stop||!query||!/求和(?:归约|规约)/.test(s)||
     !/t<s(?:的)?(?:线程)?执行a\[t\]\+=a\[t\+s\]/.test(s)||
     !/(?:轮间|每轮后)(?:全块|线程块)?同步/.test(s)||/不同步|异步|跳过|额外|取模|溢出/.test(s)) return;
  const xs=numbers(a[1]),seq=numbers(steps[1]),target=+stop[1],i=+query[1],j=+query[2];
  if(!safe(xs)||i>=xs.length||j>=xs.length||!seq.includes(target)||
     seq.some((d,r)=>d!==xs.length/2**(r+1)||d<1)||
     (size&&+size[1]!==xs.length)||(next&&seq[seq.indexOf(target)+1]!==+next[1])||
     !covered(s,xs,seq,target,i,j,size?[+size[1]]:[],next?[+next[1]]:[])) return;
  for (const d of seq) {
    for(let t=0;t<d;t++) {
      xs[t]+=xs[t+d];
      if(!Number.isSafeInteger(xs[t])) return;
    }
    if (d===target) break;
  }
  return result('sum-reduction',[xs[i],xs[j]],
    '逐轮把后半段加到前半段。完成步长 '+target+' 的更新后，a['+i+']='+xs[i]+'，a['+j+']='+xs[j]+'。');
}

function im2col(s) {
  const channels=s.match(/(\d+)个?通道/);
  const shapes=[...s.matchAll(/高(?:为)?(\d+),?宽(?:为)?(\d+)/g)];
  const stride=s.match(/步(?:幅|长)(?:均)?(?:为|=)?(\d+)/);
  const pad=s.match(/(?:四边|四周)(?:各|均)?补(\d+)个?零/);
  const dil=s.match(/膨胀率(?:为|=)?(\d+)/);
  if(!channels||shapes.length!==2||!stride||!pad||!dil||!/输入/.test(s)||
     !/im2col[^。?]*(?:占|为)一列/i.test(s)||!/行[×x*]列/.test(s)||
     /分组|逐通道|每个通道|向上取整|非对称|批量|转置/.test(s))return;
  const [im,k]=shapes;
  if (!/(?:窗口|卷积核)/.test(s.slice(im.index+im[0].length,k.index+k[0].length+4))) return;
  const [c,h,w,r,t,u,p,d]=[channels[1],im[1],im[2],k[1],k[2],stride[1],pad[1],dil[1]].map(Number);
  if(!positive([c,h,w,r,t,u,d])||!covered(s.replace(/im2col/ig,''),c,h,w,r,t,u,p,d))return;
  const roomH=h+2*p-d*(r-1)-1,roomW=w+2*p-d*(t-1)-1;
  const oh=Math.floor(roomH/u)+1,ow=Math.floor(roomW/u)+1;
  if(!positive([oh,ow,h+2*p,w+2*p]))return;
  return result('im2col-shape',[c*r*t,oh*ow],
    '每列展开 '+c+'×'+r+'×'+t+'='+c*r*t+' 个值。按有效核大小和步幅计算，输出高宽为 '+oh+'×'+ow+'，共 '+oh*ow+' 列。',
    text => /^\d+[×x]\d+$/i.test(text)?numbers(text):tuple(text));
}

function convolution(s) {
  const signal=s.match(/输入(?:x)?(?:为|是|=)?(\[-?\d+(?:,-?\d+)*\])/);
  const kernel=s.match(/卷积核(?:h)?(?:为|是|=)?(\[-?\d+(?:,-?\d+)*\])/);
  const expr=s.match(/y\[i\]=[Σ∑]\(k=0\.\.(\d+)\)h\[(?:(\d+)-)?k\][*×]?x\[i\+k\]/);
  if(!signal||!kernel||!expr||!/步(?:长|幅)(?:为|=)?1(?!\d)/.test(s)||
      !/(?:不补零|无填充|不填充)/.test(s)||!/输出(?:向量|序列|数组)/.test(s)||
      /膨胀|反向输出|循环|周期|截断|取模|偏置|激活/.test(s))return;
  const x=numbers(signal[1]),h=numbers(kernel[1]),last=h.length-1,flip=expr[2]!==undefined;
  if(!safe(x)||!safe(h)||x.length<h.length||+expr[1]!==last||(flip&&+expr[2]!==last)||
     !covered(s,x,h,0,last,flip?[last]:[],1))return;
  if(flip) h.reverse();
  const out=[];
  for(let i=0;i<x.length-last;i++){
    let sum=0;
    for(let k=0;k<h.length;k++){
      const term=x[i+k]*h[k];
      sum+=term;
      if(!Number.isSafeInteger(term)||!Number.isSafeInteger(sum))return;
    }
    out.push(sum);
  }
  return result('convolution-vector',out,
    '按公式'+(flip?'反转卷积核':'保持核的原顺序')+'，用 ['+h+'] 对每个完整窗口做点积，得 ['+out+']。');
}

function solve(q) {
  if(typeof q!=='string'||q.length>5000)return null;
  const p=split(q);
  if(p.broken||p.negative||p.mode==='multi'||p.keys.length<2||
      [p.prompt,...Object.values(p.opts)].some(x=>/\d\s+\d/.test(x)))return null;
  const s=clean(p.prompt);
  if(/多选|错误|不正确|不符合|不成立|不等于|不相等|不应|不能|不对|不满足|不从|并非|不是|最接近|分别判断|除非/.test(s))return null;
  const matches=[matrixIndex,fma,contiguous,reduction,im2col,convolution].map(fn=>fn(s)).filter(Boolean);
  if(matches.length!==1)return null;
  const {kind,value,why,parse}=matches[0];
  const values=p.keys.map(k=>parse(clean(p.opts[k])));
  if(values.some(v=>!v||v.length!==value.length||!safe(v)))return null;
  const choices=p.keys.filter((_,i)=>equal(values[i],value));
  if(choices.length!==1)return null;
  const choice=choices[0];
  return {kind,value,unit:'',choice,why,reply:choice+'\n'+why};
}

module.exports={solve};
