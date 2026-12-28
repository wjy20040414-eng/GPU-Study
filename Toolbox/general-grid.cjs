'use strict';
const Paper=require('./paper.cjs');
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\x60]/g,'').replaceAll('≥','>=').replaceAll('≤','<=');
const valid=(a,max=2**31-1)=>a.length&&a.every(t=>Number.isSafeInteger(t)&&t>0&&t<=max);
function one(s,re){
 const vals=[...new Set(Array.from(s.matchAll(re),m=>m[1]))];
 if(vals.length>1)throw Error('conflicting dimensions');
 return vals.length?+vals[0]:undefined;
}
const dim=(s,re)=>{
 const found=Array.from(s.matchAll(re),m=>m.slice(1).map((v,i)=>v===undefined&&i===2?1:Number(v)));
 if(found.length>1)throw Error('repeated dimension');
 return found[0]||[];
};
function predicate(x){
 let m=x.match(/^\(?t\/(\d+)\)?%(\d+)==(\d+)$/);
 if(m&&+m[1]&&+m[2])return t=>Math.floor(t/m[1])%m[2]===+m[3];
 m=x.match(/^(?:\(t\+(\d+)\)|t)\/(\d+)(?:的)?(?:结果)?为(偶|奇)数$/);
 if(m&&+m[2])return t=>Math.floor((t+(+m[1]||0))/m[2])%2===(m[3]==='奇'?1:0);
 m=x.match(/^t%(\d+)(<|==)(\d+)$/);
 if(m&&+m[1])return t=>m[2]==='<'?t%m[1]<+m[3]:t%m[1]===+m[3];
 m=x.match(/^t<(\d+)(或|且)t>=(\d+)$/);
 if(m)return t=>m[2]==='或'?t<+m[1]||t>=+m[3]:t<+m[1]&&t>=+m[3];
}
function compute(q){
 if(typeof q!=='string'||q.length>2700)return null;
 const p=Paper.split(q);
 if(p.broken||p.negative||p.keys.length<2)return null;
 const s=norm(p.prompt);
 if(/不满足|不正确|不成立|分别求|从1开始|从1编号|多个问题|以下错误|不考虑边界|以y最快|按列主序|动态并行|网格步长为|转置/.test(s))return null;
 const opts=p.keys.map(k=>norm(p.opts[k]));
 const send=(kind,val,why,matches,multi=false)=>{
  const chosen=p.keys.filter((k,i)=>matches[i]);
  if(!chosen.length||chosen.length>1&&(!multi||p.mode!=='multi'))return null;
  const choice=chosen.join('');
  return {kind,value:String(val),unit:'',why,choice,reply:choice+'\n'+why};
 };
 const num=(kind,n,why)=>{
  if(!Number.isSafeInteger(n)||n<0||opts.some(v=>!/^\d+$/.test(v)))return null;
  return send(kind,n,why,opts.map(x=>+x===n));
 };
 const b=dim(s,/(?:block(?:dim)?|(?:线程)?块(?:大小|尺寸)?)(?:为|=|是)?\((\d+),(\d+)(?:,(\d+))?\)/g);
 const g=dim(s,/grid(?:dim)?(?:为|=|是)?\((\d+),(\d+)(?:,(\d+))?\)/g);
 const vol=b.reduce((x,y)=>x*y,1);
 if(b.length&&(!valid(b,1024)||vol>1024))return null;
 const [x,y,z]=b;
 const w=one(s,/(?:warp(?:宽度|大小|含有|包含|有|=)|连续(?:的)?(?=\d+个?(?:线程)?(?:划分|构成))|宽度(?=为?\d+的?warp))(?:为|是|=)?(\d+)/g);
 if(w!==undefined&&!valid([w],1024))return null;
 if(b.length&&valid(g)&&w&&/网格/.test(s)&&/共(?:创建|生成|启动)(?:了)?多少个?(?:warp|线程束)/.test(s)&&!/驻留|活跃|有效|发散|完整warp|不计|忽略/.test(s)){
   const n=g.reduce((a,t)=>a*t,1),per=Math.ceil(vol/w);
   return num('三维网格线程束',n*per,'网格有 '+g.join('×')+' = '+n+' 块，块内 '+vol+' 线程分成 ⌈'+vol+'/'+w+'⌉ = '+per+' 束。共 '+n*per+' 束。');
 }
 if(b.length&&w&&/threadidx\.x,threadidx\.y/.test(s)&&/从0/.test(s)){
  const a=one(s,/第(\d+)个?warp/g),l=one(s,/lane(\d+)/g),t=a*w+l;
  if(!Number.isSafeInteger(t)||t>=vol||l>=w)return null;
  const answer=[t%x,Math.floor(t/x)%y,Math.floor(t/(x*y))].slice(0,s.includes('threadidx.z')?3:2);
  const v='('+answer.join(',')+')';
  return send('线程坐标',v,'线性下标 '+a+'×'+w+'+'+l+'='+t+'，依 x、y、z 顺序分解得 '+v+'。',opts.map(k=>k===v));
 }
 if(b.length&&z===1&&/行主序/.test(s)&&/字节偏移/.test(s)&&!/子矩阵|列偏移|行偏移|跨步|额外/.test(s)){
  const a=dim(s,/blockidx=\((\d+),(\d+),(\d+)\)/g);
  const d=dim(s,/threadidx=\((\d+),(\d+),(\d+)\)/g);
  const pitch=one(s,/行距(?:为|是|=)?(\d+)字节/g),size=one(s,/元素(?:大小)?(?:为|是|=)?(\d+)字节/g);
  if(!valid([pitch,size])||a[2]!==0||d[2]!==0||d[0]>=x||d[1]>=y)return null;
  const col=x*a[0]+d[0],row=y*a[1]+d[1],n=row*pitch+col*size;
  if((col+1)*size>pitch)return null;
  return num('带行距的字节偏移',n,'全局坐标为 ('+col+','+row+')，偏移 '+row+'×'+pitch+' + '+col+'×'+size+' = '+n+' 字节。');
 }
 const size=s.match(/(?:使用|采用)\((\d+),(\d+)(?:,1)?\)的?(?:线程)?块/);
 if(size&&/每个?线程对应一个位置/.test(s)&&/最小/.test(s)&&/已启动.*(?:范围之外|越界|无效)/.test(s)){
  const [X,Y]=size.slice(1).filter(Boolean).map(Number),width=one(s,/宽(?:度)?(?:为|=)?(\d+)/g),height=one(s,/高(?:度)?(?:为|=)?(\d+)/g);
  if(!valid([X,Y,width,height])||X*Y>1024)return null;
  const all=Math.ceil(width/X)*Math.ceil(height/Y)*X*Y,n=all-width*height;
  return num('二维无效线程',n,'两轴分别向上取整，共启动 '+all+' 个线程。减去 '+width+'×'+height+' 个有效线程，余 '+n+' 个。');
 }
 const cols=one(s,/网格(?:有|为)?(\d+)列/g),rows=one(s,/(\d+)行线程块/g);
 const t=one(s,/每块(?:有|为)?(\d+)个?线程(?!块)/g);
 if(valid([cols,rows,t,w])&&/全网格warp编号/.test(s)&&/x最快/.test(s)&&/从0/.test(s)){
  const at=s.match(/块\((\d+),(\d+)\)内线性编号(?:为)?(\d+)/);
  if(!at||+at[1]>=cols||+at[2]>=rows||+at[3]>=t||t>1024)return null;
  const n=cols*at[2]+(+at[1]),k=Math.ceil(t/w),i=Math.floor(at[3]/w);
  return num('全局线程束编号',n*k+i,'块编号 '+n+'，每块单独占 '+k+' 束，块内束号 '+i+'，全局编号 '+n+'×'+k+'+'+i+' = '+(n*k+i)+'。');
 }
 if(t&&t<=1024&&/从i=g开始/.test(s)&&/每次加全网格线程数/.test(s)&&/最后一次访问/.test(s)){
   const blocks=one(s,/启动(\d+)个?线程块/g),limit=one(s,/直到i>=(\d+)/g),idx=one(s,/全局编号(?:为)?(\d+)的线程/g),step=t*blocks;
   if(!valid([step,limit])||!(idx<Math.min(limit,step)))return null;
   const n=idx+Math.floor((limit-1-idx)/step)*step;
   return num('网格步长循环',n,'步长 '+step+'，从 '+idx+' 开始，最后一个小于 '+limit+' 的同余下标为 '+n+'。');
 }
 if(w&&/理论占用率/.test(s)&&/网格足够大/.test(s)&&/sm/.test(s)&&!/每个?sm.*(?:异构|保留|额外)|寄存器分配单元/.test(s)){
  const head=s.match(/sm(?:上限为|最多常驻|最多驻留)([^。]+)/)?.[1]||'';
  const maxW=one(head,/(\d+)个?warp/g),maxT=one(head,/(\d+)个?线程(?!块)/g),maxB=one(head,/(\d+)个?(?:线程)?块/g);
  if(!valid([maxW,maxT,maxB])||maxT!==maxW*w)return null;
  const pair=s.match(/每块线程数从(\d+)(?:改为|增加到|降至)(\d+)/);
  const ratios=n=>{
    if(!valid([n],1024)||n%w!==0)return;
    const limits=[maxB,Math.floor(maxT/n)];
    if(/寄存器|共享内存/.test(s)){
     const regs=one(head,/(\d+)个(?:32位)?寄存器/g),cost=one(s,/每线程用(\d+)个寄存器/g);
     const shm=one(head,/(\d+)kib共享内存/g),mem=one(s,/每块用(\d+)kib共享内存/g);
     if(!valid([regs,cost,shm,mem])||!/忽略分配粒度/.test(s))return;
     limits.push(Math.floor(regs/(cost*n)),Math.floor(shm/mem));
    }else if(!/其余资源充足/.test(s))return;
    const L=Math.min(...limits);
    if(!L)return;
    return {val:L*n/maxT,text:'每块 '+n+' 线程时，块数、线程数'+(limits.length>2?'、寄存器、共享内存':'')+'各允许 '+limits.join('、')+' 块，取 '+L+' 块，驻留 '+L*n/w+'/'+maxW+' 束。'};
  };
  const frac=v=>{const a=v.match(/^(\d+(?:\.\d+)?)(?:\/(\d+)|(%))?$/);return a?+a[1]/(a[2]?+a[2]:a[3]?100:1):NaN};
  const equal=(v,n)=>Math.abs(frac(v)-n)<1e-8;
  if(pair&&/变化/.test(s)&&!t){
    const a=ratios(+pair[1]),b=ratios(+pair[2]);if(!a||!b)return null;
    return send('两种配置占用率',[a.val,b.val],a.text+b.text,opts.map(v=>{
      const m=v.match(/^从([\d./%]+)(降到|提高到|变为|升至)([\d./%]+)$/);
      if(m)return equal(m[1],a.val)&&equal(m[3],b.val)&&(m[2]==='变为'||(m[2]==='降到'?a.val>b.val:a.val<b.val));
      return a.val===b.val&&/^两种配置均为/.test(v)&&equal(v.slice(6),a.val);
    }));
  }
  if(t&&!pair&&/理论占用率(?:是|为)?多少/.test(s)){
   const r=ratios(t);if(!r)return null;
   return send('资源占用率',r.val,r.text+'占用率 '+r.val*100+'%。',opts.map(v=>equal(v,r.val)));
  }
 }
 if(!w||!/发散|分支方向一致|真实分支/.test(s)||/提前退出|提前返回|掩码|嵌套/.test(s.replace('没有提前退出','')))return null;
 const N=b.length?vol:one(s,/一维(?:cuda)?(?:线程)?块有(\d+)个?线程/g);
 if(!valid([N],1024))return null;
 const count=f=>{
   const groups=[];
   for(let i=0;i<N;i++){
     const k=Math.floor(i/w);
     const r=groups[k]??={idx:k,yes:0,no:0};
     f(i)?r.yes++:r.no++;
   }
   return {groups,mixed:groups.filter(r=>r.yes&&r.no)};
 };
 if(/重新排列/.test(s)&&/所有warp内的分支方向一致/.test(s)){
   const jobs=one(s,/两边各(\d+)个任务/g),preds=opts.map(predicate);
   if(jobs*2!==N||preds.some(f=>!f))return null;
   const vals=preds.map(f=>count(f));
   return send('任务重排','', '逐线程计算谓词。各项中同时有真、假路径的束数依次为 '+vals.map(v=>v.mixed.length).join('、')+'，还需保持两侧各 '+jobs+' 个任务。',vals.map(v=>!v.mixed.length&&v.groups.reduce((n,t)=>n+t.yes,0)===jobs));
 }
 const test=s.match(/(?:整数条件|真实分支条件为)([^,，。]+?)(?:做一次|做真实|,|。)/)?.[1];
 if(!test)return null;
 const xy=test.match(/^x<(\d+)且y为(奇|偶)数$/);
 let fn=predicate(test);
 if(xy&&b.length&&z===1&&/x最快/.test(s))fn=i=>i%x<+xy[1]&&Math.floor(i/x)%2===(xy[2]==='奇'?1:0);
 if(!fn)return null;
 const {groups,mixed}=count(fn);
 const why='只统计块内实际线程。各束真/假线程数为 '+groups.slice(0,16).map(r=>r.yes+'/'+r.no).join('、')+(groups.length>16?'…':'')+'。两者均非零的束才发散。';
 if(/每个发散warp.*真分支/.test(s)&&mixed.length&&mixed.every(r=>r.yes===mixed[0].yes)){
  return send('二维分支计数',[mixed.length,mixed[0].yes],why,opts.map(v=>{const m=v.match(/^(\d+)个,每个(\d+)线程$/);return m&&+m[1]===mixed.length&&+m[2]===mixed[0].yes}));
 }
 if(/哪些warp发生发散/.test(s)&&mixed.length){
  const ids=mixed.map(t=>t.idx).join(',');
  return send('发散束编号',ids,why,opts.map(v=>/^(?:仅)?编号\d+(?:[、和,]\d+)*$/.test(v)&&v.match(/\d+/g).join(',')===ids));
 }
 if(p.mode==='multi'&&/哪些判断正确/.test(s)){
  const matches=opts.map(v=>{
   const m=v.match(/^(只有)?第(\d+)个warp(出现发散|全部走(真|假)路径|有(\d+)个线程走(真|假)路径)$/);
   if(!m||!groups[+m[2]])return null;
   const r=groups[+m[2]];
   if(m[3]==='出现发散')return (!m[1]||mixed.length===1)&&!!(r.yes&&r.no);
   if(m[1])return null;
   return r[(m[4]||m[6])==='真'?'yes':'no']===(m[4]?r.yes+r.no:+m[5]);
  });
  if(!matches.includes(null))return send('逐束谓词统计','',why,matches,true);
 }
 return null;
}
function solve(q){try{return compute(q)}catch{return null}}
module.exports={solve};
