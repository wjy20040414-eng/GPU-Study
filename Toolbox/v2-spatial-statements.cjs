'use strict';
// Parse propositions in a closed grammar. A single unknown option disqualifies the whole set.
function small(s){
 const n=Number(s);
 return Number.isInteger(n)?n:'零一二三四五六七八九十'.indexOf(s.replace('两','二'));
}
function masks(a){
 const {s,choose,options,one,many,pos,nat}=a;
 if(!options.every(v=>/^[01]+$/.test(v)&&v.length===options[0].length)||options[0].length>128)return;
 const width=options[0].length;
 const prior=s.match(/a掩码(?:为|是|=)([01]+)/);
 if(prior&&/填满所有空位/.test(s)&&/不重叠/.test(s)&&/b掩码/.test(s)&&prior[1].length===width){
  const bits=prior[1].replace(/[01]/g,v=>v==='1'?'0':'1');
  return choose('补掩码',options.map(v=>v===bits),'同时满足不重叠和填满空位，需要将每一位取反，得到 '+bits+'。');
 }
 const active=s.match(/(?:当前|初始)?活跃lane(?:为|是|=)(\d+(?:,\d+)+)(?:。|;|$)/);
 if(!active||!/真分支|假分支/.test(s)||/取反|异或|或者|且|退出|移位|&&|\|\|/.test(s))return;
 const n=one(/(\d+)个lane/),[m,r]=many(/lane%(\d+)==(\d+)/);
 const [left,right]=many(/从左到右(?:为|是)?lane(\d+)(?:至|到)lane(\d+)/);
 const indices=active[1].split(',').map(Number);
 if(n!==width||!pos(m)||!nat(r)||r>=m||!nat(left,right)||
    Math.min(left,right)!==0||Math.max(left,right)!==width-1||indices.some(i=>i>=width))return;
 const truth=/真分支/.test(s);
 if(truth===/假分支/.test(s))return;
 const kept=indices.filter(i=>(i%m===r)===truth);
 const bits=Array.from({length:width},(_,i)=>kept.includes(left===0?i:width-1-i)?'1':'0').join('');
 return choose('分支掩码',options.map(v=>v===bits),'只检查原活跃集合，按模 '+m+' 余 '+r+' 的条件筛出所求分支，按题面位序写为 '+bits+'。');
}
function statements(a){
 const {s,options,choose,pos,nat,many,one}=a;
 if(/转置视图/.test(s)&&/行主序/.test(s)&&/只交换行列步长/.test(s)){
  const [h,w]=many(/行主序(\d+)\*(\d+)/),pitch=one(/每行(?:实际)?占(\d+)个元素/);
  if(!pos(h,w,pitch)||pitch<w||!nat(h*pitch)||/基址偏移|子矩阵|子视图/.test(s))return;
  const flags=options.map(v=>{
   let m=v.match(/^视图有(\d+)行,(\d+)列$/);
   if(m)return +m[1]===w&&+m[2]===h;
   m=v.match(/^视图(行|列)步长为(\d+)$/);
   if(m)return +m[2]===(m[1]==='行'?1:pitch);
   m=v.match(/^视图\((\d+),(\d+)\)对应原数组偏移(\d+)$/);
   if(m&&+m[1]<w&&+m[2]<h)return +m[1]+pitch*(+m[2])===+m[3];
  });
  return choose('转置视图',flags,'转置后尺寸 '+w+'×'+h+'，行步长为 1，列步长为 '+pitch+'，坐标 (i,j) 的元素偏移为 i+'+pitch+'×j。');
 }
 if(/if\(tid<\d+\)work\(\)/.test(s)&&/实际存在线程/.test(s)&&!/else|退出|线程重组/.test(s)){
  const count=one(/块内有(\d+)个?线程/),threshold=one(/if\(tid<(\d+)\)/);
  const width=one(/(?:warp|线程束)(?:宽度|大小|宽)(?:为|=|是)?(\d+)/,/每束(\d+)/)??32;
  if(!pos(count,width)||!nat(threshold)||count>1024||width>128)return;
  const total=Math.ceil(count/width);
  const active=Array.from({length:total},(_,i)=>Math.max(0,Math.min(threshold-i*width,count-i*width,width)));
  const full=active.filter((n,i)=>n===Math.min(width,count-i*width)).length;
  const mixed=active.at(-1)>0&&active.at(-1)<count-(total-1)*width;
  const flags=options.map(v=>{
   let m=v.match(/^编号(\d+)的warp中没有线程执行work$/);
   if(m&&+m[1]<total)return !active[+m[1]];
   m=v.match(/^(\d+)个warp的所有线程执行work$/);
   if(m)return +m[1]===full;
   m=v.match(/^共分配(\d+)个warp$/);
   if(m)return +m[1]===total;
   if(/^最后一个warp的实际线程中有真有假$/.test(v))return mixed;
  });
  return choose('束内条件分布',flags,'按每束 '+width+' 个线程分组，各束执行条件体的线程数为 '+active.join('、')+'。尾束只统计实际存在线程。');
 }
 if(/依次处理t,t\+\d+,t\+\d+/.test(s)&&/小于\d+的位置/.test(s)){
  const total=one(/启动(\d+)个线程/),limit=one(/小于(\d+)的位置/);
  const [a,b]=many(/依次处理t,t\+(\d+),t\+(\d+)/);
  if(!pos(total,limit)||total!==a||b!==a*2)return;
  const flags=options.map(v=>{
   const m=v.match(/^线程(\d+)处理(的最后一项为)?([一二两三四五六七八九十]|\d+)(项)?$/);
   if(m&&+m[1]<total){
    const start=+m[1],n=Math.max(0,Math.ceil((limit-start)/total));
    if(m[2]&&n&&!m[4])return start+(n-1)*total===small(m[3]);
    if(m[4]&&!m[2])return n===small(m[3]);
   }
   if(/^(?:存在|有)(?:两个|不同的两个)不同线程(?:访问|处理)同一(?:下标|位置|元素)$/.test(v))
    return total>a&&limit>a;
  });
  return choose('网格步长工作分配',flags,'线程 t 从 t 起按步长 '+total+' 前进，到 '+limit+' 前停止。不同线程访问的下标对 '+total+' 的余数不同。');
 }
}
function ranges(a){
 const {s,ask,one,many,tuple,pos,nat,emit}=a;
 if(/triton/.test(s)&&/tl\.program_id\(0\)\*block/.test(s)&&/最小网格.*最后一个program.*有效位置/.test(ask)){
  const block=one(/block=(\d+)/),n=one(/n=(\d+)/);
  if(!pos(block,n)||/偏移|加上|额外|\*block[+*/-]/.test(s))return;
  const rem=n%block||block;
  return emit('一维尾块有效项',rem,'elements','最小覆盖需要 '+Math.ceil(n/block)+' 个程序，最后一个程序有效 '+rem+' 项。');
 }
 if(/每轮相邻线程读相邻元素/.test(s)&&/读哪个下标/.test(ask)){
  const count=one(/每块(?:含|有)?(\d+)个?线程/),chunk=one(/连续处理(\d+)个?元素/);
  const [block,thread]=many(/块(\d+)中线程(\d+)/);
  const round=s.match(/第(\d+|[一二两三四五六七八九十])轮/),rounds=s.match(/分(\d+|[一二两三四五六七八九十])轮/);
  if(!round||!rounds||!pos(count,chunk)||!nat(block,thread)||thread>=count||/逆向|反向|倒序|偏移|每轮.*两个元素/.test(s))return;
  const r=small(round[1]),k=small(rounds[1]);
  if(!pos(r,k)||r>k||k*count!==chunk)return;
  const n=block*chunk+(r-1)*count+thread;
  return emit('块内分轮加载',n,'elements','块起点加前 '+(r-1)+' 轮跨度，再加线程号，得到 '+block+'×'+chunk+'+'+(r-1)+'×'+count+'+'+thread+'='+n+'。');
 }
 if(/块号b.*线程t/.test(s)&&/越界写被屏蔽/.test(s)&&/实际写哪些下标/.test(ask)){
  const [chunk,step]=many(/写(\d+)\*b\+t\+(\d+)\*j,/);
  const [block,thread]=many(/块(\d+)的线程(\d+)/);
  const list=s.match(/j取(\d+(?:,\d+)+)[。;]/);
  const total=one(/数组长度(?:为|=)?(\d+)/),count=one(/每块(\d+)个?线程/);
  if(!pos(total,count,chunk,step)||!nat(block,thread)||thread>=count||!list)return;
  const start=chunk*block+thread;
  const indices=list[1].split(',').map(j=>start+(+j)*step).filter(i=>i<total);
  if(indices.length)return tuple('屏蔽越界下标',indices,'起始下标 '+start+'，按 j 增加 '+step+'×j，仅保留小于 '+total+' 的下标 '+indices.join('、')+'。');
 }
 if(/右端不含/.test(s)&&/处理哪几行/.test(ask)){
  const [n,k]=many(/(\d+)行数据分给(\d+)个?逻辑块/,/floor\((\d+)\*?b\/(\d+)\)/,/floor\((\d+)\*?\(b\+1\)\/(\d+)\)/);
  const b=one(/块(\d+)处理/);
  if(!pos(n,k)||!nat(b)||b>=k||!nat(n*k)||!/floor\(\d+\*?b\/\d+\)/.test(s)||!/floor\(\d+\*?\(b\+1\)\/\d+\)/.test(s))return;
  const lo=Math.floor(n*b/k),hi=Math.floor(n*(b+1)/k);
  if(hi>lo)return tuple('整数比例分段',[lo,hi-1],'对起点和右端分别向下取整，得到 ['+lo+','+hi+')，最后一行为 '+(hi-1)+'。',/^(\d+)(?:至|到|-)(\d+)$/);
 }
}
module.exports=a=>/掩码/.test(a.s)&&a.t.mode!=='multi'?masks(a):a.t.mode==='multi'?statements(a):ranges(a);
