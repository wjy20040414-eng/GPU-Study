'use strict';
function width(a){
 const {s,one,requireFact}=a;
 const types=[[/float(?!\d)|float32|fp32|int32|单精度/,4],[/half|fp16|float16|半精度/,2],[/double|fp64|float64|双精度/,8],[/uint8|int8/,1]];
 const explicit=one(/每(?:个|项|元素)(?:元素)?(?:为|占|=)?(\d+)(?:b|字节)/);
 const xs=new Set(types.filter(([p])=>p.test(s)).map(t=>t[1]));
 if(explicit!=null)xs.add(explicit);
 requireFact(xs.size<=1);
 return [...xs][0];
}
module.exports=function layout(a){
 const {s,ask,q,one,many,nat,pos,emit,requireFact:check}=a;
 if(/广播|无效|越界|跨行读取|对角线|填充后转置|矩阵乘|转置两次|负索引|向量化|逆序|倒序|多个视图|子视图|再偏移|起始下标为1/.test(s))return;
 const bytes=width(a);
 const unit=/字节|多少b/.test(ask);
 const output=(n,why)=>{
  if(!nat(n)||unit&&!pos(bytes))return;
  return emit('元素地址换算',unit?n*bytes:n,unit?'bytes':'elements',why+(unit?'每元素 '+bytes+' B，字节偏移为 '+n*bytes+' B。':'元素下标为 '+n+'。'));
 };
 if(/转置/.test(s)){
  if(!/行主序/.test(s)||!/紧密|连续/.test(s)||/列主序|额外填充|视图|步长|行距|带填充/.test(s)||!/下标|偏移/.test(ask))return;
  const [h,w]=many(/(\d+)\*(\d+)(?:的)?行主序/,/矩阵a(?:的?尺寸)?(?:为|是|=)(\d+)\*(\d+)/);
  const n=one(/(?:一维|线性)下标(?:为|是|=)?(\d+)/);
  if(!pos(h,w)||!nat(n)||n>=h*w||!/在b中|转置后/.test(ask))return;
  const row=Math.floor(n/w),col=n%w;
  return output(col*h+row,'原矩阵中坐标为 ('+row+','+col+')，交换行列并按新行距 '+h+' 计算，'+col+'×'+h+'+'+row+'='+ (col*h+row)+'。');
 }
 if(/行步长/.test(s)&&/列步长/.test(s)&&/视图/.test(s)&&/下标|偏移/.test(ask)){
  if(/(?:行|列)步长(?:为|是|=)?\d+(?:b|字节)/.test(s)||!/元素计|个元素/.test(s))return;
  const r=one(/行步长(?:为|是|=)?(\d+)/),c=one(/列步长(?:为|是|=)?(\d+)/);
  const base=one(/(?:偏移|偏移量|起点相距)(?:为|=)?(\d+)个?元素/,/移到原数组第(\d+)个?元素/);
  const [i,j]=many(/(?:视图|[a-z])[\[(](\d+),(\d+)[\])]/);
  if(!pos(r,c)||!nat(base,i,j)||!/原数组|原缓冲/.test(ask))return;
  const index=base+i*r+j*c;
  return output(index,'基址偏移加行列分别乘各自步长，'+base+'+'+i+'×'+r+'+'+j+'×'+c+'='+index+'。');
 }
 if(/列主序/.test(s)&&/字节偏移|元素下标/.test(ask)){
  const lda=one(/(?:lda|列首间距|列跨度)(?:为|是|=)?(\d+)个?元素/);
  const [i,j]=many(/行(\d+),列(\d+)/,/第(\d+)行第(\d+)列/);
  const [h,w]=many(/(\d+)行,?(\d+)列/);
  if(!pos(lda)||!nat(i,j)||i>=lda||h&&i>=h||w&&j>=w||h>lda||/子矩阵|基址移动|头部填充/.test(s))return;
  return output(j*lda+i,'列主序先按列首间距跨 '+j+' 列，再加行号，'+j+'×'+lda+'+'+i+'='+(j*lda+i)+'。');
 }
 if(/行主序/.test(s)&&/全局元素下标|像素的?元素偏移|全局线性(?:编号|下标)|字节偏移/.test(ask)){
  const [bx,by,bz=1]=many(/blockdim=\((\d+),(\d+)(?:,(\d+))?\)/,/(?:线程)?块(?:为|是|=)?(\d+)\*(\d+)/);
  const [gx,gy,gz=0]=many(/(?:blockidx|块号|块坐标)(?:为|=)?\((\d+),(\d+)(?:,(\d+))?\)/);
  const [tx,ty,tz=0]=many(/(?:threadidx|线程号|线程坐标)(?:为|=)?\((\d+),(\d+)(?:,(\d+))?\)/);
  const pitch=one(/实际按(\d+)个元素存储/,/(?:行跨度|行步长|行距)(?:为|=)?(\d+)个元素/);
  const w=one(/行主序(?:矩阵)?宽(?:度)?(?:为|=)?(\d+)/,/每行有效像素(\d+)个/);
  const stride=pitch??w;
  if(!pos(stride,bx,by)||!nat(gx,gy,tx,ty)||bz!==1||gz||tz||bx*by>1024||tx>=bx||ty>=by||/x对应行|y对应列|子矩阵|非零原点|起点偏移/.test(s))return;
  if(!pitch&&/填充|对齐|行跨度|行步长|行距/.test(s))return;
  const x=gx*bx+tx,y=gy*by+ty;
  if(x>=(w??stride)||stride<w)return;
  return output(y*stride+x,'全局坐标 ('+x+','+y+')，行主序按物理行跨度计算 '+y+'×'+stride+'+'+x+'='+(y*stride+x)+'。');
 }
 if(/行跨度|行距|pitch/.test(s)&&/字节偏移/.test(q)&&!/列主序|偏移量|相对起点/.test(s)){
  const pitch=one(/(?:行跨度|行距|pitch)(?:为|是|=)?(\d+)(?:b|字节)/);
  const [i,j]=many(/第(\d+)行第(\d+)列/);
  if(pos(pitch,bytes)&&nat(i,j)&&pitch>=bytes*(j+1)&&/零基|从0/.test(s))
   return emit('字节行距',i*pitch+j*bytes,'bytes','按字节计算行基址，再加列偏移 '+i+'×'+pitch+'+'+j+'×'+bytes+'='+(i*pitch+j*bytes)+' B。');
 }
 if(/末行|最后一行/.test(s)&&/最少分配|至少分配/.test(ask)&&unit&&/无需|不保留|不需要/.test(s)){
  const h=one(/(?:有|共|高)(\d+)行/),w=one(/每行(\d+)个?(?:float|double|half|元素)/);
  const pitch=one(/行首相(?:距|隔)(\d+)个?(?:float|double|half|元素)/);
  if(pos(h,w,pitch,bytes)&&pitch>=w){
   const n=((h-1)*pitch+w)*bytes;
   return emit('带行距的最小容量',n,'bytes','前 '+(h-1)+' 行按行距存放，末行只算有效元素，合计 (('+h+'−1)×'+pitch+'+'+w+')×'+bytes+'='+n+' B。');
  }
 }
 if(/紧密rgb交错字节/.test(s)&&/字节/.test(ask)&&/零基|从0/.test(s)){
  const w=one(/图(?:像)?宽(?:度)?(?:为|是|=)?(\d+)/);
  const [i,j]=many(/第(\d+)行第(\d+)列/);
  const channel=s.match(/列的?([rgb])/)?.[1];
  if(!channel||!pos(w)||!nat(i,j)||j>=w)return;
  const k='rgb'.indexOf(channel),n=(i*w+j)*3+k;
  return emit('交错通道地址',n,'bytes','每像素连续 3 个字节，通道偏移 '+k+'，总偏移 ('+i+'×'+w+'+'+j+')×3+'+k+'='+n+' B。');
 }
 if(/整幅r,整幅g,整幅b/.test(s)&&/分平面连续/.test(s)&&/元素位置/.test(ask)){
  const pixels=one(/(\d+)个像素/),i=one(/像素索引(\d+)/),channel=s.match(/索引\d+的([rgb])/)?.[1];
  if(pos(pixels)&&nat(i)&&i<pixels&&channel)return output('rgb'.indexOf(channel)*pixels+i,'每个平面有 '+pixels+' 个元素，先跳过 '+ 'rgb'.indexOf(channel)+' 个平面，再加像素号 '+i+'。');
 }
 const [lead,jump]=many(/addr\([a-z]\)=(\d+)\+(\d+)\*[a-z]/);
 if(nat(lead,jump)&&/按字节|字节地址/.test(s)&&/相邻线程.*元素下标之差/.test(ask)&&pos(bytes)&&!(jump%bytes))
  return emit('字节步幅换算',jump/bytes,'elements','相邻地址差 '+jump+' B，除以元素宽度 '+bytes+' B，得到下标差 '+jump/bytes+'。');
 if(/紧密行主序/.test(s)&&/列号|同一列/.test(s)&&/行号依次增加/.test(s)&&/相邻lane.*地址差/.test(ask)){
  const n=one(/每行(\d+)个?(?:float|double|half|元素)/),step=one(/行号依次增加(\d+)/);
  if(pos(n,step,bytes)&&!/额外|步幅|行距/.test(s))
   return emit('跨行地址差',n*step*bytes,'bytes','相邻 lane 跨 '+step+' 行，每行 '+n+' 个元素，每元素 '+bytes+' B，地址差 '+n*step*bytes+' B。');
 }
 if(/网格大小x=/.test(s)&&/x最快/.test(s)&&/相邻z层.*下标差/.test(ask)){
  const [w,h,d]=many(/网格大小x=(\d+),y=(\d+),z=(\d+)/);
  if(pos(w,h,d)&&d>1&& !/行距|填充/.test(s))return emit('平面步长',w*h,'elements','相邻两层间隔一整个平面，含 '+w+'×'+h+'='+w*h+' 个元素。');
 }
 if(/\.setglobalbuffer\(/.test(s)&&/字节偏移/.test(ask)){
  const v=s.match(/([a-z_]\w*)\.setglobalbuffer\(([a-z_]\w*)\+(\d+),(\d+)\)/);
  const idx=s.match(/([a-z_]\w*)\[(\d+)\]对应相对([a-z_]\w*)/);
  if(v&&idx&&v[1]===idx[1]&&v[2]===idx[3]&&pos(bytes)&&+idx[2]<+v[4]&&nat(+v[3],+idx[2]))
   return output(+v[3]+ +idx[2],'绑定起点 '+v[3]+' 再加局部下标 '+idx[2]+'，长度参数仅限制可访问范围。');
 }
 if(/gm_addr|设备指针/.test(s)&&/未偏移/.test(s)&&/距原地址多少字节/.test(ask)&&/转成.*\*/.test(s)){
  const n=one(/再加(\d+)/);
  if(nat(n)&&pos(bytes))return output(n,'按指针元素类型计算，前进 '+n+' 个元素。');
 }
 if(/逻辑块/.test(s)&&/起始下标/.test(ask)&&/均匀分块/.test(s)){
  const i=one(/getblockidx\(\)(?:为|是|=)(\d+)/),n=one(/每个?逻辑块处理(\d+)项/);
  if(nat(i)&&pos(n))return output(i*n,'块号乘每块项数 '+i+'×'+n+'='+i*n+'。');
 }
 if(/绑定到全局下标/.test(s)&&/连续片/.test(s)&&/第一个元素.*下标/.test(ask)){
  const base=one(/绑定到全局下标(\d+)/),n=one(/每片含(\d+)个元素/),i=one(/片号(\d+)/);
  if(nat(base,i)&&pos(n))return output(base+i*n,'起始下标加片号乘每片长度，'+base+'+'+i+'×'+n+'='+(base+i*n)+'。');
 }
 if(/k方向步幅/.test(s)&&/下一相邻k块/.test(s)&&/指针.*增加多少个元素/.test(ask)){
  const stride=one(/k方向步幅(?:为|是|=)(\d+)个元素/),size=one(/k分块大小(?:为|是|=)(\d+)/);
  if(pos(stride,size))return emit('分块指针增量',stride*size,'elements','逻辑步数乘步幅 '+size+'×'+stride+'='+size*stride+' 个元素。');
 }
 if(/cudamalloc/.test(s)&&/线性.*缓冲/.test(s)&&/大小参数.*字节/.test(ask)){
  const [rows,cols]=many(/(\d+)\*(\d+)个?(?:double|float|half|元素)/);
  if(pos(rows,cols,bytes)&&!/行距|额外|填充|偏移/.test(s))return emit('二维紧密容量',rows*cols*bytes,'bytes','元素总数乘单元素字节数 '+rows+'×'+cols+'×'+bytes+'='+rows*cols*bytes+' B。');
 }
};
