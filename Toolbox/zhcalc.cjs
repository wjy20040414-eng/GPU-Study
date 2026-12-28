'use strict';
// Additional closed-form questions. Parse only literal positive integers, never run student code.
const {result}=require('./calculator.cjs');
const positive=xs=>xs.every(n=>Number.isSafeInteger(n)&&n>0&&n<=1e7);
function one(s,pattern) {
  const hits=[...s.matchAll(new RegExp(pattern.source,'g'))];
  return hits.length===1?Number(hits[0][1]):NaN;
}
function solve(x) {
  const s=x.stem.replace(/\s+/g,'');
  if(x.multi||x.negative||s.length>420||/【公共条件】|改为|替换|假如|若将|如果将|分别|反而|代码|不考虑边界|给出所有|假设改|[{};]|\d\.\d/.test(s))return null;
  const q=s.slice(-62);
  if(/行(主|优先|连续)|按行存储/.test(s)&&/字节偏移/.test(q)&&/从零|从0|零起|0起/.test(s)&&!/填充|对齐|pitch|子矩阵|转置|列主/.test(s)) {
    const shape=s.match(/(\d+)行[、,]?(\d+)列/);
    const loc=s.match(/第(\d+)行第(\d+)列/);
    const size=one(s,/每(?:个)?(?:元素|项|数)(?:占用|为|占)?(\d+)字节/);
    if(shape&&loc) {
      const [h,w]=shape.slice(1).map(Number),[r,c]=loc.slice(1).map(Number);
      if(positive([h,w,size])&&r<h&&c<w)
        return result(x,'行主序字节偏移',(r*w+c)*size,'行号乘行宽再加列号，最后换算字节。('+r+'×'+w+'+'+c+')×'+size+'。','B');
    }
  }
  if(/一维/.test(s)&&/全局(?:线性)?线程(?:索引|编号|下标)/.test(q)&&!/跨步|步长|二维|三维|blockidx\.[yz]|threadidx\.[yz]/.test(s)) {
    const i=one(s,/(?:blockidx\.x|线程块索引)(?:=|为)(\d+)/);
    const b=one(s,/(?:blockdim\.x(?:=|为)|(?:每块|块内)(?:有|为)?)(\d+)(?:个?线程|(?=[,。]))/);
    const t=one(s,/threadidx\.x(?:=|为)(\d+)/);
    if(positive([i+1,b,t+1])&&t<b&&b<=1024)
      return result(x,'一维全局线程编号',i*b+t,'blockIdx.x × blockDim.x + threadIdx.x = '+i+' × '+b+' + '+t+'。');
  }
  if(/一维/.test(s)&&/卷积/.test(s)&&/输出(?:的)?长度/.test(q)&&/无填充|不填充|有效卷积/.test(s)&&!/转置|池化|因果|same|补零|膨胀(?:系数|率)?(?:为|=)?(?:[2-9]|1\d)/.test(s)) {
    const n=one(s,/输入长度(?:为|=)?(\d+)/);
    const k=one(s,/(?:卷积)?核(?:宽度?|长度|大小)(?:为|=)?(\d+)/);
    const step=one(s,/步(?:长|幅)(?:为|=)?(\d+)/);
    if(positive([n,k,step])&&n>=k)
      return result(x,'一维有效卷积',Math.floor((n-k)/step)+1,'有效卷积按单位膨胀率计算，floor(('+n+'−'+k+')/'+step+')+1。');
  }
  if(/roofline|屋顶线/.test(s)&&/性能上限|可达性能|性能峰值/.test(q)&&!/实际|利用率|效率|百分|多级|缓存/.test(s)) {
    const bw=one(s,/(\d+)gb\/s/), intensity=one(s,/(\d+)flops?\/(?:byte|b)(?![a-z])/);
    const peak=one(s,/(\d+)gflops?(?:\/s)?(?![a-z/])/);
    if(positive([bw,intensity,peak])){
      const top=bw*intensity;
      return result(x,'Roofline',Math.min(peak,top),'min('+peak+', '+bw+'×'+intensity+') GFLOP/s。'+(top===peak?'位于转折点。':top<peak?'受带宽限制。':'受计算峰值限制。'));
    }
  }
  if(/每(?:个)?线程(?:最多|至多)?(?:负责|处理|计算)/.test(s)&&/至少|最少|最小/.test(s)&&/(?:多少|几个|数量|块数).{0,6}(?:线程块|block|块)|块数/.test(q)&&!/图像|二维|三维|步长|重叠|循环|驻留|warp|并发|分批|共享内存/.test(s)) {
    const n=one(s,/(?:长度(?:为|=)?|共有?|总计)(\d+)(?:个?(?:元素|数据|项|数)|的向量)/);
    const b=one(s,/每(?:个)?(?:线程块|块|block)(?:有|为|配置|使用)?(\d+)个?线程/);
    const k=one(s,/每(?:个)?线程(?:最多|至多)?(?:负责|处理|计算)(\d+)个?(?:元素|数据|项|数)/);
    if(positive([n,b,k])&&b<=1024)
      return result(x,'一维向量覆盖',Math.ceil(n/(b*k)),'每块至多覆盖 '+b+'×'+k+' 项，需要 ceil('+n+'/'+(b*k)+') 块。');
  }
  if(/(?:32个?bank|bank数为32)/.test(s)&&/宽(?:为)?4字节/.test(s)&&/步长/.test(s)&&/32个(?:活跃)?线程|完整warp/.test(s)&&/冲突度|几路冲突/.test(q)&&!/广播|写入|非连续|64位|双端口|字节步长|不同步长|%/.test(s)){
    const step=one(s,/步长(?:为|=)?(\d+)(?:个)?(?:32位字|float|字(?!节))/);
    if(positive([step])) {
      let a=32,b=step;
      while(b){[a,b]=[b,a%b];}
      return result(x,'共享内存冲突度',a,'按单端口、每线程一个不同字计算，每个访问到的 bank 需服务 gcd(32, '+step+') = '+a+' 个地址。');
    }
  }
  return null;
}
module.exports={solve};
