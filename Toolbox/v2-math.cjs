'use strict';
const {ceil,floor,log2}=Math;
function tiesEven(x){
 const lo=floor(x),r=x-lo;
 return r===0.5?lo+(lo%2!==0):Math.round(x);
}
module.exports=function arithmetic({s,target:q,grab:g,emit,width}){
 let m;
 if(/binary32/i.test(s)&&/指数域/.test(s)&&/无符号/.test(s)&&/规格化/.test(s)){
  const x=g(/(?:binary32数|规格化数)([-+]?\d+(?:\.\d+)?)/i),e=floor(log2(Math.abs(x)));
  if(e>=-126&&e<=127)emit('规格化指数编码',e+127,'取绝对值的二进制阶码 '+e+'，加 binary32 偏置 127。');
 }
 if(/偏置/.test(s)&&/指数/.test(s)){
  const bias=g(/偏置(?:为)?(\d+)/),actual=g(/实际指数(?:为)?([+-]?\d+)/),field=g(/指数域无符号值为(\d+)/);
  if(Number.isFinite(bias)){
   if(Number.isFinite(field)&&/实际指数/.test(q))emit('实际指数',field-bias,'无符号指数域减偏置，即 '+field+' − '+bias+'。','scalar');
   if(Number.isFinite(actual)&&/编码/.test(q))emit('偏置编码',actual+bias,'实际指数 '+actual+' 加偏置 '+bias+'。');
  }
 }
 if(/有效精度|位有效精度/.test(s)&&/间距|相差/.test(q)){
  const p=g(/(\d+)位(?:有效精度|,|。|$)/),lo=g(/区间\[(\d+),/),exp=g(/在2\^([+-]?\d+)处/);
  const e=Number.isFinite(exp)?exp:floor(log2(lo));
  if(p>0&&p<64&&Number.isFinite(e))emit('浮点间距',2**(e+1-p),'有效精度 '+p+' 位含隐含位，阶码 '+e+'，间距为 2^('+e+'−'+(p-1)+')。');
 }
 if(/最近偶数/.test(s)&&/相邻数间距/.test(s)){
  const step=g(/间距为(\d+(?:\.\d+)?)/),x=g(/(\d+\.\d+)存为/);
  m=s.match(/在\[(\d+),(\d+)\)/);
  if(m&&step>0&&x>=+m[1]&&x<+m[2])emit('最近偶数舍入',tiesEven(x/step)*step,'用 '+x+' 除以间距 '+step+'，中点取偶数格点。');
 }
 if(/显式小数/.test(s)&&/binary\d+/.test(s)){
  const n=g(/binary(\d+)/),sign=g(/(\d+)位符号/),e=g(/(\d+)位指数/);
  emit('尾数字段宽度',n-sign-e,'总位数减去符号和指数字段。');
 }
 if(/Softmax/i.test(s)&&/中间|首项|第一|第1|最后/.test(q)){
  m=s.match(/\[([\d.,ln()+-]+)\]/i);
  if(m){
   const xs=m[1].split(',').map(x=>{const f=x.match(/^ln\(?(\d+(\.\d+)?)\)?$/i);return f?Math.log(+f[1]):Number(x)});
   const i=/中间/.test(q)?(xs.length-1)/2:/最后/.test(q)?xs.length-1:0;
   if(xs.length>1&&Number.isInteger(i)&&xs.every(Number.isFinite)){
    const max=Math.max(...xs),weights=xs.map(x=>Math.exp(x-max));
    emit('Softmax 权重',weights[i]/weights.reduce((a,b)=>a+b,0),'所有输入先减去最大值，目标项的指数除以整行指数和。','ratio');
   }
  }
 }
 if(/均方根误差|总体方差/.test(s)){
  m=s.match(/(?:分别为|\[)([+-]?\d+(?:\.\d+)?(?:[,、][+-]?\d+(?:\.\d+)?){1,})/);
  if(m){
   const xs=m[1].split(/[,、]/).map(Number),rms=/均方根误差/.test(s);
   const mean=rms?0:xs.reduce((a,b)=>a+b,0)/xs.length;
   const v=xs.reduce((a,b)=>a+(b-mean)**2,0)/xs.length;
   emit(rms?'均方根误差':'总体方差',rms?Math.sqrt(v):v,(rms?'误差':'中心化值')+'的平方和为 '+Number((v*xs.length).toPrecision(9))+'，除以 '+xs.length+(rms?' 后开平方。':'。'),rms&&/度/.test(q)?'度':'');
  }
 }
 if(/inverted.*dropout/i.test(s)&&/被保留/.test(s)){
  const p=g(/丢弃率(?:为)?(0?\.\d+)/),x=g(/值为([+-]?\d+(\.\d+)?)/);
  if(p>=0&&p<1)emit('保留值补偿',x/(1-p),'对保留的输入使用 '+x+' / (1 − '+p+')。','scalar');
 }
 if(/完整.*注意力.*矩阵/.test(s)&&/几倍/.test(q)){
  m=s.match(/序列长度从(\d+)(?:增至|变为|降至)(\d+)/);
  if(m&&+m[1]>0&&/不变/.test(s))emit('注意力矩阵规模',(+m[2]/+m[1])**2,'其他维度不变时，矩阵行列均随序列长度变化，取长度比的平方。');
 }
 if(/窗口/.test(s)&&/帧/.test(s)&&/完整窗口/.test(s)){
  const n=g(/含(\d+)帧/),l=g(/连续(\d+)帧/),d=g(/前进(\d+)帧/);
  if(d>0&&/第0帧|从0/.test(s))emit('完整窗口数',Math.max(0,floor((n-l)/d)+1),'最后可用起点为 '+(n-l)+'，按步长 '+d+' 计入起点 0。');
 }
 if(/计数器/.test(s)&&/atomicAdd/.test(s)&&/初值/.test(s)&&/每个|各对/.test(s)){
  const start=g(/初值(?:为)?([+-]?\d+)/),n=g(/(\d+)个线程/),delta=g(/atomicAdd\(\w+,([+-]?\d+)\)/);
  if(n>0&&/各对同一地址执行1次|每个线程对同一地址执行1次/.test(s)&&!/溢出|其他写/.test(s)){
   if(/返回|旧值/.test(q)&&/最[大小]/.test(q)){
    const last=start+(n-1)*delta;
    emit('原子更新前的极值',/最大/.test(q)?Math.max(start,last):Math.min(start,last),'各次返回的是旧值。第一项为 '+start+'，最后一项为 '+start+' + '+(n-1)+' × ('+delta+') = '+last+'，按步长方向取极值。','scalar');
   }else if(!/返回|顺序|旧值/.test(q)&&/终值|最后|最终|结束后/.test(q))emit('原子累加',start+n*delta,'初始值 '+start+' 加 '+n+' 次更新，每次增加 '+delta+'。','scalar');
  }
 }
 if(/基值/.test(s)&&/通道步长/.test(s)&&/lane/.test(s)){
  const base=g(/基值为([+-]?\d+)/),d=g(/步长为([+-]?\d+)/),i=g(/lane(\d+)/);
  emit('步长通道值',base+i*d,'基值 '+base+' 加通道号 '+i+' 乘步长 '+d+'。','scalar');
 }
 if(/固定规模/.test(s)&&/效率/.test(q)){
  const t=g(/单卡(\d+)秒/),n=g(/(\d+)卡\d+秒/),v=g(/\d+卡(\d+)秒/);
  if(n&&v)emit('并行效率',t/v/n,'单卡时间除以并行时间再除以卡数。','ratio');
 }
 if(/每行补到|最小2的幂/.test(s)&&/逻辑槽|掩掉|增加/.test(q)){
  const nr=g(/处理(\d+)行/)||1,n=g(/(?:每行|1行|一行)(\d+)个?元素/);
  if(n>0)emit('幂次补齐',nr*(2**ceil(log2(n))-n),'每行补到 '+2**ceil(log2(n))+' 个位置，减去有效长度再乘 '+nr+' 行。');
 }
 if(/可分离/.test(s)&&/两遍|2遍/.test(s)&&/乘法/.test(s)){
  const x=g(/横向(\d+)点/),y=g(/纵向(\d+)点/);
  if(x&&y&&/同样多/.test(s))emit('可分离滤波',x+y,'两遍分别需要 '+x+' 和 '+y+' 次乘法，按输出相加。');
 }
 if(/gridDim=.*blockDim=/.test(s)&&/启动.*线程/.test(q)){
  const dims=[...s.matchAll(/(?:gridDim|blockDim)=\((\d+(?:,\d+){0,2})\)/g)];
  if(dims.length===2){
   const factors=dims.flatMap(x=>x[1].split(',').map(Number));
   emit('网格线程总数',factors.reduce((a,b)=>a*b,1),'将网格和块的各维相乘，'+factors.join(' × ')+'。');
  }
 }
 if(/物理通路/.test(s)&&/每拍/.test(s)){
  const n=g(/warp宽(\d+)/),d=g(/通路宽(\d+)/);
  if(n&&d)emit('物理执行分片',ceil(n/d),'逻辑宽度除以每拍的物理宽度，向上取整。');
 }
 if(/每块聚合/.test(s)&&/全局加法/.test(s)){
  const n=g(/(\d+)个块/),threads=g(/各含(\d+)个线程/);
  if(n&&threads&&/少了|减少|节省/.test(q))emit('块内聚合节省',n*(threads-1),'每块从 '+threads+' 次全局加法降为 1 次，再乘块数。');
 }
 if(/R2C/.test(s)&&/实数序列/.test(s)&&/非冗余/.test(s)&&/异地/.test(s)){
  const n=g(/长度(?:为)?(\d+)/),batch=g(/(\d+)(?:个|条)长度/);
  if(n&&batch&&/合计|总共|总计/.test(q))emit('批量实数频谱',batch*(floor(n/2)+1),'每条长度 '+n+' 的实序列保留 '+(floor(n/2)+1)+' 个复数，共 '+batch+' 条。');
 }
 if(/双缓冲/.test(s)&&/每套含/.test(s)&&/各一块|各1块/.test(s)&&width){
  m=s.match(/([A-Z](?:、[A-Z])+)各[一1]块(\d+)\*(\d+)/);
  if(m)emit('双缓冲存储',2*m[1].split('、').length*m[2]*m[3]*width,'两套输入，按每套的矩阵数、行列数及单元素宽度相乘。','B');
 }
};
