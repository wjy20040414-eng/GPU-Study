'use strict';
// Dense, non-transposed M×K and K×N matrix tiles.
module.exports=function matrix({s,q,ask,powers,multi,number,pair,all}){
 if(!/矩阵乘|矩阵块|矩阵指令|GEMM|K分块|K有\d+段|分块.*乘加|matmul/i.test(s)||
    /稀疏|转置|重计算|split-?K|非紧密|分组卷积|混合精度/i.test(s))return null;
 let a,b,m;
 const kind='矩阵乘分块';
 const dtype=/FP32|float(?!16|64)|单精度/i.test(s)?4:/FP16|half|半精度/i.test(s)?2:/FP64|double|双精度/i.test(s)?8:0;
 if((a=s.match(/A[为是=](\d+)×(\d+),B[为是=](\d+)×(\d+)/i))&&/C的?(?:形状|尺寸)/.test(ask)&&/A[×*]B/.test(s)){
  if(a[2]!==a[3])return null;
  return pair(+a[1],+a[4],kind,'内维 '+a[2]+' 相同，结果为 '+a[1]+' 行 '+a[4]+' 列。',true);
 }
 if((a=s.match(/K方向步幅[为是=]?(\d+)个元素/))&&(b=s.match(/K分块(?:大小)?[为是=]?(\d+)/))&&/下一相邻K块.*指针.*增加多少个元素/.test(ask))
  return number(+a[1]*+b[1],kind,'每块前进 '+b[1]+' 项，每项跨度 '+a[1]+'，偏移为 '+(+a[1]*+b[1])+' 个元素。');
 const K=+(s.match(/(?:完整)?K(?:长度)?[为是=](\d+)/i)?.[1]||s.match(/公共维[为是=]?(\d+)/)?.[1]);
 const step=+s.match(/(?:每轮取|每段覆盖|块宽|TK|block_K)[为是=]?(\d+)/i)?.[1];
 if(K&&step&&(multi||/最后一(?:轮|段)|尾(?:块|段)|共需几轮/.test(ask))){
  const stages=Math.ceil(K/step),start=(stages-1)*step,last=K-start;
  const why='⌈'+K+'/'+step+'⌉='+stages+' 段，末段从 '+start+' 开始，真实项 '+last+' 个，补齐需 '+(step-last)+' 个。';
  if(multi)return all(v=>{
   let c;
   if((c=v.match(/^最后一轮(?:仅)?有(\d+)个真实k值$/i)))return +c[1]===last;
   if((c=v.match(/^最后一轮有(\d+)个补齐位置$/)))return +c[1]===step-last;
   if((c=v.match(/^最后一轮从k=(\d+)开始$/i)))return +c[1]===start;
   if((c=v.match(/^第([一二三四五六七八九]|\d+)轮已覆盖全部真实k值$/i)))return stages<=(+c[1]||'零一二三四五六七八九'.indexOf(c[1]));
  },kind,why);
  if(/补零|补齐|无效/.test(ask))return number(step-last,kind,why);
  if(/真实|有效/.test(ask)&&/项数|多少项|几项|几个/.test(ask))return number(last,kind,why);
  if(/共需几轮/.test(ask))return number(stages,kind,why,'round');
 }
 if(multi)return null;
 if((a=s.match(/计算(\d+)个输出块/))&&(b=s.match(/K有(\d+)段/))&&/不同.*输入块.*(?:一|1)次/.test(s)&&/加载多少个输入块/.test(ask)){
  const points=[...s.matchAll(/\((\d+),(\d+)\)/g)];
  if(!points.length||points.length!==+a[1]||!+b[1])return null;
  const rows=new Set(points.map(v=>+v[1])).size,cols=new Set(points.map(v=>+v[2])).size;
  return number((rows+cols)*b[1],kind,'每段用 '+rows+' 个不同行的 A 块和 '+cols+' 个不同列的 B 块，共 ('+rows+'+'+cols+')×'+b[1]+' 个输入块。','block');
 }
 if((a=s.match(/(?:指令|MMA)(?:完成|计算|为)?(\d+)×(\d+)×(\d+)/i))&&(b=s.match(/计算(\d+)×(\d+)输出/))&&K&&/几次.*指令|多少.*指令/.test(ask)){
  const shape=[+b[1],+b[2],K],parts=shape.map((n,i)=>n/+a[i+1]);
  if(parts.some(n=>!Number.isSafeInteger(n)||n<=0))return null;
  const times=parts.reduce((x,y)=>x*y);
  return number(times,kind,'沿 M、N、K 分别需要 '+parts.join('、')+' 块，合计 '+times+' 次指令。');
 }
 if((a=s.match(/输出(?:矩阵)?[为是=](\d+)×(\d+)/))&&(b=s.match(/每个(?:program|线程块|block)计算(\d+)×(\d+)/i))&&/几个(?:program|线程块|block)|多少个(?:program|线程块|block)/i.test(ask)){
  const r=Math.ceil(a[1]/b[1]),c=Math.ceil(a[2]/b[2]);
  return number(r*c,kind,'行列块数分别向上取整为 '+r+' 和 '+c+'，共 '+r*c+' 个程序实例。','program');
 }
 const tiles=s.match(/(?:同时存|加载)(两|二|\d+)(?:块|个)(\d+)×(\d+)/);
 if(tiles&&dtype){
  const count=+tiles[1]||2, bytes=count*tiles[2]*tiles[3]*dtype;
  if(/每块.*多少共享内存/.test(ask)&&/无填充|无.*对齐/.test(s)&&/无.*双缓冲/.test(s))
   return number(bytes,kind,count+' 个 '+tiles[2]+'×'+tiles[3]+' 块各元素 '+dtype+' B，共 '+bytes+' B。','bytes');
  const power=(powers||s).match(/计算(\d+)\^([23])次乘加/);
  const mac=s.match(/计算(\d+)次乘加/),factor=s.match(/乘加(?:计|按)(\d+)FLOP/i);
  if(/强度/.test(ask)&&/忽略输出/.test(s)&&factor&&(mac||power)){
   const ops=(power?(+power[1])**Number(power[2]):+mac[1])*factor[1];
   return number(ops/bytes,kind,ops+' FLOP 除以 '+bytes+' B 得 '+ops/bytes+' FLOP/B。','intensity');
  }
 }
 if(!dtype||!/各读一次|一次输入读取|输入各读取一次|输入仅读一次/.test(s))return null;
 if((a=s.match(/输出块(?:固定)?(?:有|为)(\d+)(行|列)/))&&(b=s.match(/强度(?:恰|正好)?[为是=](\d+(?:\.\d+)?)FLOP\/B/i))&&/输出块.*多少[行列]/.test(ask)&&/只计.*输入/.test(s)){
  const op=+s.match(/乘加(?:计|按)(\d+)FLOP/i)?.[1];
  if(!op||ask.endsWith(a[2]))return null;
  const fixed=+a[1],I=+b[1],other=I*dtype*fixed/(op*fixed-I*dtype);
  if(!Number.isSafeInteger(other)||other<1)return null;
  return number(other,kind,'只计输入时强度为 '+op+'MN/['+dtype+'(M+N)]。已知 '+fixed+a[2]+'，另一维为 '+other+'。');
 }
 if((m=s.match(/(?:产生|输出块为)(\d+)×(\d+)(?:个)?(?:FP\d+|float|half|double)?输出/i))&&K&&/全局读写总量|全局.*共多少字节/.test(ask)&&/每个输出(?:仅|只)?写(?:一|1)次/.test(s)&&/C初值为零|不读C/.test(s)){
  const rows=+m[1],cols=+m[2],read=(rows+cols)*K,write=rows*cols;
  return number((read+write)*dtype,kind,'完整 K 上 A、B 合计读 '+read+' 项，C 写 '+write+' 项，共 '+(read+write)*dtype+' B。','bytes');
 }
 return null;
};
