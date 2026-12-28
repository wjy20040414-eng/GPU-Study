'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {solve}=require('../Toolbox/v13-grid.cjs');
const build=(s,xs)=>'【单选题】'+s+'\n'+xs.map((n,i)=>'ABCD'[i]+'. '+n).join('\n');
const vec='向量加法，N = 371，每个 block 内有 64 个线程，一个线程管一个元素，按需启动最少的 block。';
const rect='图像的宽×高为 54×21 像素，blockDim=(16,8)，一线程对应一像素。两个方向都向上取整。';
const orient='输出矩阵有 15 行 31 列，线程块形状为(12,4)，每个元素由一个线程负责，用最小的二维网格覆盖。';
const pad='在共享内存中声明 __shared__ float buf[20][40+2]，每行最后两列用作 padding。';
const stencil='在二维图像内部，一个 block 生成连续的 18×10 个输出，卷积核半径为 2，窗口为正方形，步长为 1。每个不同输入只读一次。';
const bank='共享内存分为 32 个 bank，每个 bank 宽 4 字节。一个完整 warp 的线程 t 同时读 float 数组的 sm[t*8+5]，t 是 lane 编号。';
const cases=[
 ['设 grid=(3,5,2)，block=(4,8,4)。整个网格实际启动了多少个线程？',3840,128,30,1920],
 ['gridDim 为 (10,2)，blockDim 为 (12,4)。该次调用总共会创建几个线程？',960,48,20,240],
 ['采用 dim3 grid(4, 9, 1) 和 dim3 block(32, 4, 1)。请问这次核函数调用共启动了多少线程？',4608,1024,128,36],
 ['采用 dim3 grid(12, 5) 和 dim3 block(8, 8)。网格共包含多少个线程块？',60,64,3840,160],
 [vec+'末尾的线程块里有多少线程会通过边界检查？',51,13,64,6],
 [vec+'有多少个线程因越界而不执行加法？',13,51,371,64],
 [vec+'总共发射了多少条线程？',384,371,6,13],
 [vec+'一共需要多少个线程块？',6,5,51,64],
 ['一维数组包含513项，blockDim.x=256，每条线程只处理一项，块数上取整。最后这个block中有几个线程没有工作？',255,1,3,256],
 ['对1280个元素做加法，block大小为128，一项对应一个线程，刚好覆盖。最后一个block中有效线程数为多少？',128,0,10,127],
 [rect+'最右下方的block里，有几个线程对应真实像素？',30,60,54,98],
 [rect+'最右下方的block里，一共有多少个多余线程？',98,30,21,402],
 [rect+'有多少个已分配的线程超出图像范围？',402,98,1536,1134],
 [rect+'整个grid总共启动多少个线程？',1536,1134,402,12],
 [rect+'一共启动了几个block？',12,16,9,128],
 [orient+'最右下的线程块共有多少合法线程？',21,15,27,48],
 [orient+'请问整个网格的无效线程数量为多少？',111,576,27,465],
 [pad+'该数组共占多少字节？',3360,3200,160,840],
 [pad+'相对于未填充的数组，额外占用多少字节？',160,3360,3200,40],
 ['一个线程块使用共享数组 double v[24][16+1]。含padding在内实际分配的容量是多少字节？',3264,3072,192,408],
 [stencil+'计入halo，整个块需要读取多少个输入像素？',308,180,128,220],
 [stencil+'只计halo区域，需额外读取多少个输入像素？',128,180,308,40],
 [bank+'同一bank出现的最大冲突度为多少？','8路','4路','2路','无冲突'],
 ['一个完整warp按列读取共享数组 float cache[32][36]，lane t 访问 cache[t][1]，有32个bank，bank宽4字节，按行存储。会发生几路bank冲突？',4,1,2,32],
 ['一个完整warp按列读取共享数组 float cache[32][32+1]，lane t 访问 cache[t][5]，有32个bank，bank宽4字节，按行存储。会发生几路bank冲突？','无冲突','32路','2路','4路']
];
for(const [s,...xs] of cases)test(s,()=>{
 for(let i=0;i<4;i++){
  const result=solve(build(s,xs));
  assert.equal(result?.choice,'ABCD'[i]);assert.ok(result.explanation?.length>7);
  xs.unshift(xs.pop());
 }
});
const bad=[
 ['设 grid=(3,5,2)，block=(4,8,4)。只统计第一层，网格实际启动了多少个线程？',[3840,128,30,1920]],
 ['设 grid=(3,5,2)，block=(4,8,4)。该网格中有多少个有效线程？',[3840,128,30,1920]],
 ['设 grid=(3,5,2)，block=(16,8,16)。整个网格实际启动了多少个线程？',[61440,2048,30,7680]],
 ['设 grid=(3,5,2)，block=(4,8,4)。一个线程块里实际启动了多少个线程？',[3840,128,30,1920]],
 [rect+'整个网格有多少线程不越界且位于第一列？',[1134,21,54,402]],
 [rect+'统计所有右下角块以外的无效线程数是多少？',[98,304,402,21]],
 [rect+'每个block中平均有多少个线程越界？',[402,98,21,54]],
 [rect+'只统计最底下一行，有多少线程越界？',[402,98,21,54]],
 [pad+'每行单独分配一次共享空间，会占用多少字节？',[3360,168,160,3200]],
 [pad+'原来数组占用多少字节？',[3360,3200,160,4]],
 [stencil+'不计halo，一共加载多少个输入像素？',[308,180,128,40]],
 [bank+'现在让前一半退出，会产生几路冲突？',[8,4,2,1]],
 [bank+'只有前三十二条中最先活跃的一个线程参与，会产生几路冲突？',[8,4,2,1]],
 [vec.replace('管一个','管两个')+'尾块多少线程越界？',[13,51,64,371]],
 [vec.replace('最少的','最少的两个')+'总共启动了多少线程？',[384,371,128,256]],
 [vec+'最后这个block中有多少线程会通过边界检查？',[51,51,64,371]],
 [vec+'总共启动了多少线程，且多少越界？',[384,371,64,13]],
 [vec+'总共启动了多少个warp？',[384,371,64,13]],
 [rect+'最右一列的block一共多少线程越界？',[402,98,30,1134]],
 [rect.replace('向上','向下')+'网格中共有多少线程无效？',[402,98,30,1134]],
 [rect.replace('16,8','16,8,2')+'网格中共有多少线程无效？',[402,98,30,1134]],
 [orient.replace('一个线程','一组线程')+'最右下的线程块共有多少合法线程？',[21,15,27,48]],
 [orient+'最右下的线程块共有多少合法线程？',[21,'21个块',27,48]],
 [orient.replace('15 行 31 列','15×31')+'最右下的线程块共有多少合法线程？',[21,15,27,48]],
 [pad+'另有一个相同的数组，共占多少字节？',[3360,3200,160,6720]],
 [pad.replace('float','float4')+'该数组共占多少字节？',[3360,3200,160,13440]],
 [stencil.replace('步长为 1','步长为 2')+'计入halo，整个块需要读取多少个输入像素？',[308,180,128,220]],
 [stencil.replace('正方形','十字形')+'计入halo，整个块需要读取多少个输入像素？',[308,180,128,220]],
 [bank.replace('完整warp','半个warp').replace('完整 warp','半个 warp')+'会产生几路冲突？',[8,4,2,1]],
 [bank.replace('4 字节','8 字节')+'会产生几路冲突？',[8,4,2,1]],
 [bank.replace('t*8','t*0')+'会产生几路冲突？',[8,4,2,1]],
 [bank+'仅偶数lane执行，会产生几路冲突？',[8,4,2,1]],
 [bank+'每个bank最多需要读几个字节？',[8,4,2,1]],
];
// Shift the first option through all positions. Expected values are hand derived.
const rectHalo='使用矩形滤波窗口，高5、宽7。步幅等于1。在线程块内处理图像内部连续的6行、13列输出，各输入像素读一次。';
const wide='一条指令访问全局内存，数组B基址64字节对齐。每个元素占4字节，每个对齐的32字节段只读一次。lane取值为0到31，每个线程读B[3*lane+6]。';
const grouped='全局内存以32字节扇区传输，每段只取一次。起始地址对齐到128字节。完整warp中lane从0开始，元素为float，同一指令读取 arr[8*(lane/2)+lane%2]，除法截断。';
const bank2='一个完整线程束，通道号lane从0到31，读取共享数组 float t[64][40]，按行存储，访问 t[lane+2][4]。32个存储体，连续4字节字按字循环分配。';
const padSearch='共享内存有16个bank，按4字节的字循环分配。数组float buf[96][16+p]按行主序，p是非负整数。lane从0到31，按列读取buf[3*lane][2]。';
const serial='共享内存有16个存储体，每个存储体每轮可以服务一个字，连续的4字节字循环编号。相同地址的读取允许广播。完整warp的32个线程读取float数组s[8*(lane/2)]，lane从0开始，整数除法。';
const paddedRows='每行有19个有效元素，按行存储，行尾再补5个元素。元素占8字节。线程读取第 2*lane+1 行、第 4 列。';
const traverse='一维网格共有5个线程块，每块32个线程。线程执行 for(int pos=threadIdx.x+blockDim.x*blockIdx.x;pos<575;pos+=blockDim.x*gridDim.x) sum+=a[pos]; 给定 blockIdx.x=1,threadIdx.x=9。';
const visit='每块16线程，启动4个块，一维网格。所有线程从 i=blockIdx.x*blockDim.x+threadIdx.x 开始，若 i<=202 则处理，之后 i+=gridDim.x*blockDim.x 继续。blockIdx.x=0、threadIdx.x=10 的线程';
const footprint='数组有效下标从0到57，一维网格共启动16个线程，tid为从0开始的全局编号。';
const batch='int id=4*tid; if (id<58) {for(int z=0;z<4;z++) b[id+z]=1;}';
const repeats='为长度为60的一维数组启动5个线程块，每块12个线程，每个线程写入一个元素。目标下标j=blockIdx.x*(blockDim.x-2)+threadIdx.x。';
const grid2='二维数组宽11，高6，按行连续分配66个元素。网格为(3,2)，线程块为(4,4)，全局坐标x和y均从0开始。';
const pitch2='if(y<6&&x<11) b[y*(blockDim.x*gridDim.x)+x] = 1;';
const reduction='一个线程块共60个线程，tid为从0开始的块内编号。共享数组a含60个整数，初值均为2，初始化后已同步。';
const halve='for(int k=30;k>0;k/=2){if(tid<k)a[tid]+=a[tid+k];__syncthreads();}';
const nextCases=[
 [rectHalo+'一共需要读取多少个不同输入像素？',190,78,112,114],
 [rectHalo+'额外需要加载多少个外缘像素？',112,190,78,42],
 [rectHalo.replace('高5、宽7','宽7、高5').replace('步幅等于1','窗口中心每次移动一个像素')+'还需读多少个外缘像素？',112,190,109,78],
 [wide+'共访问几个段？',13,12,14,16], // indices 6..99, step 3
 [wide.replace('3*lane+6','6+3*lane')+'实际传输了多少字节？',416,384,128,448],
 [wide.replace('3*lane+6','lane%4')+'一共涉及多少个段？',1,4,8,32],
 [grouped+'所需字节数占取回字节数的比例为多少？','25%','50%','75%','12.5%'],
 [grouped+'涉及多少个扇区？',16,8,24,32],
 [bank2+'同一个存储体最多同时读取几个不同字？',8,4,16,32],
 [bank2.replace('40','41')+'最大冲突度是多少？',1,2,4,8],
 [bank2.replace('40','41').replace('lane+2','2*lane')+'冲突为几路？',2,1,4,8],
 [padSearch+'能达到的最小冲突度和对应的最小p依次是多少？','2，1','1，0','1，1','2，2'],
 [padSearch.replace('3*lane','4*lane').replace('96','128')+'最小冲突度和最小p依次是多少？','8，1','4，1','8，3','4，3'],
 [padSearch.replace('16个bank','32个bank')+'要使该访问无冲突，最小的p为多少？',1,2,3,4],
 [serial+'所有读请求至少需要几轮？',8,4,16,2],
 [serial.replace('8*(lane/2)','4*(lane/4)+lane%4')+'最少需要多少轮服务？',2,1,4,16],
 [paddedRows+'相邻lane的起始地址之差是多少字节？',384,192,152,304],
 [paddedRows.replace('2*lane+1','1+lane')+'相邻通道读取的地址相差多少字节？',192,152,184,24],
 [traverse+'该线程最后一个处理的下标是多少？',521,561,574,361],
 [traverse+'这个线程一共处理几个元素？',4,3,5,2],
 [visit+'最后一次访问的索引是多少？',202,201,138,10],
 [footprint+'按写操作总次数来统计，越界写入几次？\n'+batch,2,0,6,4],
 [footprint+'共有几次写入越界？\n'+batch.replace('id<58','id<56'),0,2,4,6],
 [footprint+batch+'有多少个线程会执行越界写入？',1,0,2,4],
 [repeats+'被多个线程写到的不同下标有几个？',8,4,10,0],
 [repeats+'有多少个下标被重复写入，又有多少个下标未被写入？','8，8','4，8','4，4','0，0'],
 [repeats.replace('blockDim.x-2','blockDim.x-3')+'遗漏了多少个下标？',12,8,10,0],
 [grid2+pitch2+'有多少个线程会写到已分配区间之外？',5,6,12,30],
 [grid2+pitch2.replace('blockDim.x*gridDim.x','11')+'有多少个线程会越界写入？',0,5,6,11],
 [grid2+pitch2.replace('blockDim.x*gridDim.x','10')+'有多少个不同下标被重复写？',5,1,6,10],
 [reduction+halve+'最终a[0]是多少？',64,60,120,32],
 [reduction.replaceAll('60','48').replace('均为2','均为1')+halve.replace('30','24')+'归约结束后a[0]的值为多少？',32,16,48,24],
];
for(const [s,...xs] of nextCases)test('枚举 '+s,()=>{
 for(let i=0;i<xs.length;i++){
  const result=solve(build(s,xs));
  assert.equal(result?.choice,'ABCD'[i],s);
  assert.ok(result.explanation.length>8);
  xs.unshift(xs.pop());
 }
});
const guard2='要处理宽 W=11，高 H=6 的图像，二维网格(3,2)，线程块(4,4)。全局坐标x、y从0开始。只允许图像范围内的线程写入out[y*W+x]，越界线程不应写入。没有块内同步。哪些判断正确？';
const guards=['当x<W && y<H时写入','若y*W+x<W*H则写入','if (x>=W || y>=H) return; 其余线程写入','仅在x<W || y<H时写入'];
test('按所给网格验证所有写入坐标，不能预先判定线性边界一定有误',()=>{
 const multi=(q,options)=>solve(build(q,options).replace('单选题','多选题'))?.choice;
 assert.equal(multi(guard2,guards),'AC');
 assert.equal(multi(guard2.replace('W=11','W=12'),guards),'ABC');
 assert.equal(multi(guard2,[...guards].reverse()),'BD');
 assert.equal(multi(guard2.replace('没有块内同步','写入后必须参加块内同步'),guards),undefined);
 assert.equal(multi(guard2,guards.concat('若有其它线程写入则跳过')),undefined);
});
const notSupported=[
 [rectHalo.replace('等于1','等于2')+'额外需要加载多少个外缘像素？',[190,112]],
 [rectHalo.replace('内部','边缘')+'额外需要加载多少个外缘像素？',[190,112]],
 [wide.replace('64字节对齐','16字节对齐')+'共访问几个段？',[13,12]],
 [wide.replace('0到31','0到7')+'共访问几个段？',[13,12]],
 [wide.replace('3*lane+6','3*lane+offset')+'共访问几个段？',[13,12]],
 [wide.replace('3*lane+6','3*lane+6]和B[lane')+'共访问几个段？',[13,12]],
 [wide.replace('3*lane+6','3*lane/0')+'共访问几个段？',[13,12]],
 [wide.replace('每个元素占4字节','float数组，每个元素占8字节')+'共访问几个段？',[13,12]],
 [wide.replace('3*lane+6','lane%4')+'所需字节数占取回字节数的比例为多少？',['50%','100%']],
 [bank2.replace('64','32')+'冲突为几路？',[8,4]],
 [bank2.replace('40','2')+'冲突为几路？',[8,4]],
 [bank2.replace('按行存储','按列存储')+'冲突为几路？',[8,4]],
 [bank2.replace('t[lane','v[lane')+'冲突为几路？',[8,4]],
 [bank2.replace('32个存储体','32个存储体，仅偶数通道参与')+'冲突为几路？',[8,4]],
 [serial.replace('允许广播','不允许广播')+'最少需要多少轮服务？',[8,4]],
 [padSearch.replace('非负','负')+'最小冲突度和最小p依次是多少？',['2，1','1，0']],
 [traverse.replace('pos+=','pos+=2*')+'该线程最后一个处理的下标是多少？',[521,361]],
 [traverse.replace('x=9','x=33')+'该线程最后一个处理的下标是多少？',[521,361]],
 [traverse.replace('pos<575','pos<20')+'该线程最后一个处理的下标是多少？',[521,361]],
 [footprint+'越界写入几次？'+batch.replace('b[','if(id+z<58)b['),[2,0]],
 [footprint+'越界写入几次？'+batch.replace('z++','z+=2'),[2,1]],
 [repeats.replace('12个','512个')+'遗漏了多少个下标？',[8,0]],
 [grid2.replace('66个','64个')+pitch2+'有多少个线程会越界写入？',[5,7]],
 [grid2+pitch2.replace('y<6','y<height')+'有多少个线程会越界写入？',[5,7]],
 [reduction+halve.replace('__syncthreads();','')+'最终a[0]是多少？',[64,120]],
 [reduction+halve.replace('tid+k','tid-k')+'最终a[0]是多少？',[64,120]],
];
for(const [s,xs]of notSupported)test('不推断 '+s,()=>assert.equal(solve(build(s,xs)),null,s));
const changedWrites='为长度为72的一维向量启动6个一维线程块，每块12个线程。每个线程向一个元素写入一次。写入下标为k=blockIdx.x*(blockDim.x-3)+threadIdx.x。';
const tailCode='一维网格有7个线程块，每块32个线程，令idx=blockIdx.x*blockDim.x+threadIdx.x。满足idx<205时写入一个元素。';
const tagBank='共享内存有32个存储体，宽度均为4字节。一个完整warp中，线程编号t从0到31，读 float 数组s[5+t*4]。';
const tagSeg='基地址是128字节对齐的float数组。按32字节对齐的内存段计数。一个完整的warp内，lane k 访问 v[k+2]。';
const edgeCases=[
 [changedWrites+'有多少个下标没有线程写入，有多少个不同下标被多个线程写入？','15，15','3，3','18，18','0，15'],
 [changedWrites.replace('72','80')+'遗漏和重复写入的不同下标分别有多少个？','23，15','15，23','23，23','15，15'],
 [changedWrites.replace('3)','8)')+'被多个线程写入的不同下标有多少？',24,40,48,32],
 [tailCode+'最后一个线程块中，有多少个线程执行写入？',13,19,32,205],
 [tailCode+'整个网格共有几个线程不执行写入？',19,205,32,224],
 [tailCode.replace('idx<205','idx<=205')+'最后一个线程块中有效线程数是多少？',14,13,32,19],
 [tailCode.replace('idx<205','idx<12')+'最后一个块的无效线程数是多少？',32,12,20,212],
 [tagBank+'此时冲突度为多少？',4,8,2,1],
 [tagSeg+'一次读取涉及多少个内存段？',5,4,6,32],
];
for(const [s,...xs] of edgeCases)test('边界和映射：'+s,()=>{
 for(let i=0;i<xs.length;i++){
  const out=solve(build(s,xs));
  assert.equal(out?.choice,'ABCD'[i],s);
  xs.unshift(xs.pop());
 }
});
const extraBad=[
 [changedWrites.replace('写入一次','写入两次')+'遗漏了多少个下标？',[15,30]],
 [changedWrites.replace('blockDim.x-3','blockDim.x-3+u')+'遗漏了多少个下标？',[15,30]],
 [changedWrites.replace('一维向量','一维向量，只考虑偶数线程，')+'遗漏了多少个下标？',[15,30]],
 [tailCode.replace('idx<205','idx<205&&idx%2==0')+'最后一个线程块中有多少个线程执行写入？',[13,7]],
 [tailCode.replace('idx<205','idy<205')+'最后一个线程块中有多少个线程执行写入？',[13,19]],
 [tailCode+'最后两个线程块中有多少个线程执行写入？',[13,45]],
 [wide.replace('lane取值为','只考虑lane取值为').replace('0到31','0到15')+'共访问几个段？',[13,7]],
 [wide.replace('3*lane+6','3*lane+6').replace('每个对齐的','只由偶数通道执行，每个对齐的')+'共访问几个段？',[13,7]],
 [wide+'若仅前一半通道激活，共访问几个段？',[13,7]],
 [wide.replace('3*lane+6','3*lane+6').replace('32字节段','30字节段')+'共访问几个段？',[13,7]],
 [bank2.replace('40','40+p')+'会出现几路冲突？',[8,4]],
 [bank2.replace('从0到31','从1到32')+'会出现几路冲突？',[8,4]],
 [bank2.replace('lane+2','lane+2-t')+'会出现几路冲突？',[8,4]],
 [tagBank.replace('线程编号t','线程编号u')+'此时冲突度为多少？',[4,2]],
 [tagSeg.replace('k+2','foo(k)')+'一次读取涉及多少个内存段？',[4,5]],
 [grid2+'if(x<11 && y<6) b[y*(blockDim.x*gridDim.x)+x]=1;有多少个线程会越界写入，多少个被跳过？',[5,6]],
 [grid2.replace('x和y','y和x').replace('全局坐标','全局横纵坐标')+pitch2+'有多少个线程会越界写入？',[5,11]],
 [reduction.replace('已同步','未同步')+halve+'最终a[0]是多少？',[64,120]],
 [traverse.replace('pos<575','pos<575&&pos>100')+'最后一个处理的下标是多少？',[521,361]],
 [traverse.replace('pos<575','pos<575-outer')+'最后一个处理的下标是多少？',[521,361]],
 [traverse.replace('sum+=a[pos];','{sum+=a[pos];pos++;}')+'最后一个处理的下标是多少？',[521,361]]
];
for (const [s,xs] of extraBad)test('语义不充分：'+s,()=>assert.equal(solve(build(s,xs)),null));
for(const [s,xs]of bad)test('回退：'+s,()=>assert.equal(solve(build(s,xs)),null));
