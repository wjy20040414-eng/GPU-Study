'use strict';
const {split}=require('./paper.cjs');
const matches=(s,re)=>Array.from(s.matchAll(re),m=>m[1]);
function one(s,re){
  const values=matches(s,re);
  return values.length===1?values[0]:null;
}
function width(s){
  const sizes=[...matches(s,/(\d+)个?线程(?:的)?(?:simt|warp|simd|线程束)/g),
    ...matches(s,/(?:warp|simt组|simd|组|线程束)宽(?:度)?(?:为|是|=)?(\d+)/g),
    ...matches(s,/(?:warp|simt组|线程束)(?:有|包含|共|含)(\d+)个?线程/g)].map(Number);
  if(!sizes.length||new Set(sizes).size!==1||sizes[0]<1||sizes[0]>1024)return null;
  return sizes[0];
}
function rangeOK(s,w){
  const ranges=Array.from(s.matchAll(/(?:从|为|=)(\d+)(?:到|至|~|-)(\d+)/g));
  return ranges.every(m=>+m[1]===0&&+m[2]===w-1);
}
function result(kind,value,unit,why){return {kind,value,unit,why};}
const threads=(kind,n,why)=>result(kind,n,'线程',why);
const hex=n=>'0x'+n.toString(16).toUpperCase();

function masks(s,w){
  if(!w||w>32||!/掩码/.test(s)||/退出|返回|反转/.test(s))return null;
  const active=one(s,/(?:活跃|活动|执行)掩码(?:为|是|=|:)(0x[\da-f]+|0b[01]+)(?!\w)/g);
  const predicate=one(s,/(?:谓词(?:为真)?|真值|条件为真)(?:的)?掩码(?:为|是|=|:)(0x[\da-f]+|0b[01]+)(?!\w)/g);
  const branch=one(s,/(真|假)(?:分支|路径)(?:上|中)?(?:的)?(?:活动|活跃|执行)?掩码(?:是|为)?(?:多少|哪|什么|几|\?)/g);
  if(!active||!predicate||!branch||matches(s,/(0x[\da-f]+|0b[01]+)/g).length!==2)return null;
  const a=Number(active),b=Number(predicate);
  if(Math.max(a,b)>=2**w)return null;
  const value=(a&(branch==='真'?b:~b))>>>0;
  return result('simt-mask',value,'掩码','只保留原活跃线程。'+branch+'路径掩码 = '+hex(a)+' & '+(branch==='真'?'':'~')+hex(b)+' = '+hex(value)+'。');
}
function ballot(s,w){
  if(!w||w>32||!/__popc(?:\(|[^\w]|$)/.test(s)||!/满|全部|所有/.test(s)||/退出|屏蔽|异或|左移|右移|只有lane|未满|不满|部分线程/.test(s))return null;
  const ops=Array.from(s.matchAll(/__ballot_sync\((0x[\da-f]+|0b[01]+|\d+)u?,\(?lane(?:%(\d+))?\)?(==|!=|<=|>=|<|>)(\d+)\)/g));
  if(ops.length!==1||!rangeOK(s,w)||!/__popc.*(?:多少|几|结果|返回值)/.test(s))return null;
  const [,bits,mod,cmp,target]=ops[0];
  if(+bits!==2**w-1||mod==='0'||(mod&&!(+mod>0))||!Number.isSafeInteger(+target))return null;
  const ids=matches(s,/lane(\d+)(?!\d)/g).map(Number);
  if(ids.some(i=>i>=w))return null;
  const yes=[];
  for(let i=0;i<w;i++){
    const x=mod?i%(+mod):i, y=+target;
    if(({'==':x===y,'!=':x!==y,'<':x<y,'>':x>y,'<=':x<=y,'>=':x>=y})[cmp])yes.push(i);
  }
  const examples=yes.length?'满足谓词的 lane 为 '+yes.join('、')+'。':'没有 lane 满足谓词。';
  return result('warp-ballot-popcount',yes.length,'位',examples+'同一参与组共享投票掩码，__popc 统计其中的 1，共 '+yes.length+' 位。');
}
function loop(s,w){
  if(!w||!/循环体/.test(s)||!/(?:每轮|每次迭代)(?:仅|只)?发射(?:一|1)次/.test(s)||!/(?:仅|只)统计循环体/.test(s)||
    !/平均.*(?:活跃|活动)线程/.test(s)||!rangeOK(s,w)||/提前退出|break|continue|发射次数不定/.test(s))return null;
  const m=s.match(/lane([a-z])(?:恰好|分别|各)?执行\(?(\d+)?\*?\1([+-]\d+)?\)?次循环体/);
  if(!m||!s.includes(m[1]+'从0')||!/从0(?:至|到|~|-)\d+/.test(s)||matches(s,/(执行)[^,。]{0,20}次循环体/g).length!==1)return null;
  const slope=+(m[2]??1),base=+(m[3]??0);
  const rounds=base+slope*(w-1),total=(base+rounds)*w/2;
  if(base<0||rounds<=0||!Number.isSafeInteger(total))return null;
  return threads('simt-loop-mean',total/rounds,'各线程执行次数从 '+base+' 到 '+rounds+'，合计 '+total+' 次。循环体发射 '+rounds+' 轮，平均活跃线程数为 '+total+'/'+rounds+' = '+total/rounds+'。');
}
function nested(s,w){
  if(!w||!/外层真(?:路径|分支)/.test(s)||!/内层[^,。]{0,10}(?:汇合|重汇聚)/.test(s)||
    !/(?:尚未|还没|尚未到达)[^,。]{0,8}外层[^,。]{0,8}(?:汇合|重汇聚)/.test(s)||
    !/(?:无人|没有线程|没有人|无线程)(?:提前)?退出/.test(s)||!/(?:活跃|活动)线程/.test(s)||
    !rangeOK(s,w)||/或|并且|且编号|部分线程退出|返回|提前结束/.test(s))return null;
  const k=+one(s,/外层真(?:路径|分支)[^,。]{0,10}编号(?:为|是)(\d+)的倍数/g);
  if(!k||!Number.isSafeInteger(k)||!/编号从0(?:到|至|~|-)\d+/.test(s))return null;
  const count=1+Math.floor((w-1)/k);
  return threads('simt-nested-join',count,'内层汇合且无人退出，恢复外层真路径的活跃集合。编号 0 到 '+(w-1)+' 中，'+k+' 的倍数有 ⌊'+(w-1)+'/'+k+'⌋ + 1 = '+count+' 个，包含 0。');
}
function groups(s,w){
  if(!w||!/(?:编组|重组|形成)/.test(s)||!/(?:pc|程序计数器)[^,。]{0,4}(?:相同|相等|一致)/.test(s)||!/(?:最少|至少).*(?:执行组|编组|warp|线程束)/.test(s)||
    /不能|不允许|禁止|不满|未满|部分满|不完全|还需|跨块|额外|不同线程块/.test(s))return null;
  const names='零一二三四五六七八九十';
  const label=one(s,/(\d+|[一二两三四五六七八九十])个(?:原始|原)?(?:warp|线程束)/g);
  const n=label==='两'?2:/^\d+$/.test(label)?+label:names.indexOf(label);
  const paths=s.match(/(?:各有|分别有|分别为)(\d+(?:[、,和与]\d+)*)个?线程(?:去|走|进入|前往|转向)([a-z]\w*),?(?:其余|剩余)(?:的)?线程(?:去|走|进入|前往|转向)([a-z]\w*)/);
  if(n<1||!paths||paths[2]===paths[3])return null;
  const targetPair=new RegExp('(?:'+paths[2]+'[、和与,]'+paths[3]+'|'+paths[3]+'[、和与,]'+paths[2]+')(?:的?pc)?(?:相同|相等|一致|相同地址)');
  if(targetPair.test(s)||/(?:目标|两路|路径)(?:的?pc)?(?:相同|相等|一致)/.test(s))return null;
  const counts=paths[1].split(/[、,和与]/).map(Number);
  if(counts.length!==n||counts.some(v=>v>w))return null;
  const left=counts.reduce((a,b)=>a+b,0),right=n*w-left;
  const a=Math.ceil(left/w),b=Math.ceil(right/w);
  return result('dynamic-warp-groups',a+b,'组','按目标 PC 分组，两路分别有 '+left+' 和 '+right+' 个线程。每组最多 '+w+' 个线程，分别向上取整得 '+a+' 和 '+b+' 组，共 '+(a+b)+' 组。');
}
function utilization(s,w){
  if(!w||!/(?:simd|线程槽|通道|lane)利用率/.test(s)||!/串行/.test(s)||!/忽略分支|不计分支/.test(s)||
    /并行|并发|重叠|退出|不满|未满|若干|未知|不定|分支指令计入/.test(s))return null;
  const common=matches(s,/(\d+)条(?:所有线程|全体线程|全部线程)?(?:公共|共用|共同|共享)(?:的)?指令/g).map(Number);
  const branches=Array.from(s.matchAll(/(\d+)个线程(?:走|执行|进入|运行)(?:含有?|包含|执行)?(\d+)条指令/g));
  if(common.length>1||branches.length<2||matches(s,/(\d+)条/g).length!==branches.length+common.length)return null;
  const c=common[0]??0;
  let slots=c*w,issued=c,lanes=0;
  const parts=c?[w+'×'+c]:[];
  for(const [,n,len] of branches){
    if(!(+n>0))return null;
    lanes+=+n;issued+=+len;slots+=n*len;parts.push(n+'×'+len);
  }
  const capacity=w*issued;
  if(lanes!==w||!Number.isSafeInteger(capacity)||!capacity||!Number.isSafeInteger(slots))return null;
  return result('simd-utilization',slots/capacity,'比例','有效线程指令数为 '+parts.join(' + ')+' = '+slots+'。共发射 '+issued+' 条指令，提供 '+capacity+' 个线程槽，利用率为 '+slots+'/'+capacity+'。');
}
function stack(s){
  if(!/simt栈/.test(s)||!/(?:栈初始为空|空栈开始|初始栈为空)/.test(s)||
    !/压入汇合项[^。]{0,10}暂缓(?:路径)?项/.test(s)||!/当前[^。]{0,10}路径不占栈/.test(s)||
    !/先弹出暂缓(?:路径)?项/.test(s)||!/两路[^。]{0,10}完成后(?:才|再)?弹出汇合项/.test(s)||
    !/栈中.*(?:几|多少)项/.test(s)||/最大|峰值|溢出/.test(s))return null;
  const repeated=matches(s,/(?:连续|嵌套)分叉(\d+)次/g);
  const nestedPair=/外层先执行的路径[^。]{0,6}分叉(?:一|1)次/.test(s);
  if(repeated.length+Number(nestedPair)!==1||nestedPair&&/第三层|三层/.test(s))return null;
  const depth=nestedPair?2:+repeated[0];
  if(depth<1||depth>1024)return null;
  const sw=/内层第(?:一|1)条路径[^。]{0,24}切换(?:到|至)(?:最)?内层暂缓路径/.test(s);
  const done=/内层两路[^。]{0,12}弹出内层汇合项后/.test(s);
  if(sw===done)return null;
  const push=depth*2,pops=done?2:1;
  return result('simt-stack-depth',push-pops,'项',depth+' 次分叉各压入一个汇合项和一个暂缓项，共 '+push+' 项。'+(done?'内层已弹出暂缓项与汇合项':'切换时只弹出内层暂缓项')+'，还剩 '+(push-pops)+' 项。');
}
function readOption(raw,unit){
  let t=raw.replace(/\s/g,'').replace(/[。.]$/,'');
  if(unit==='掩码'){
    if(/^0x[\da-f]+$|^0b[01]+$/i.test(t))return Number(t);
    if(/^[01]{2,}$/.test(t))return parseInt(t,2);
    return null;
  }
  const endings={'组':/(?:个?(?:执行)?组|个)$/,'线程':/(?:个?(?:活跃)?线程|个)$/,'位':/(?:位|个)$/,'项':/项$/};
  if(endings[unit])t=t.replace(endings[unit],'');
  const m=t.match(/^(\d+(?:\.\d+)?)(?:\/(\d+)|(%))?$/);
  if(!m||(m[3]&&unit!=='比例'))return null;
  const v=+m[1]/(m[3]?100:+(m[2]??1));
  return Number.isFinite(v)?v:null;
}
function solve(q){
  const p=split(q);
  if(p.keys.length<2||p.broken||p.mode==='multi'||p.negative||p.prompt.length>3500)return null;
  const s=p.prompt.replace(/\s|[\x60]/g,'').toLowerCase().replaceAll('−','-');
  if(/改为|更正|改成|换成|变为|除此之外|分别是多少|以上|以下均|约为/.test(s))return null;
  const w=width(s);
  const answers=[masks,ballot,loop,nested,groups,utilization,stack].map(fn=>fn(s,w)).filter(Boolean);
  if(answers.length!==1)return null;
  const a=answers[0],values=p.keys.map(k=>readOption(p.opts[k],a.unit));
  if(values.includes(null))return null;
  const hits=p.keys.filter((_,i)=>Math.abs(values[i]-a.value)<=Number.EPSILON*4*Math.max(1,a.value));
  if(hits.length!==1)return null;
  const choice=hits[0];
  return {...a,choice,reply:choice+'\n'+a.why};
}
module.exports={solve};

