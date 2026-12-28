'use strict';
const a=require('node:assert/strict'),{test}=require('node:test');
const router=require('../Toolbox/router.cjs');
const mc=(s,arr=[])=>s+arr.map((v,i)=>'\n'+'ABCDEF'[i]+'. '+v).join('');
const pre='图像 x 方向有 41 个像素，y 方向有 21 个像素，使用 16×8 线程块组成最小覆盖网格。';
const gridOpts=[4,13,36,45];
function check(label,s,want,arr=gridOpts){
 test(label,()=>{
    const z=router.solve(mc(s,arr));
    if(want===null)return a.equal(z,null);
    a.equal(z?.choice,want,z?.reply);
 });
}
check('语境中的发散不能覆盖最后的提问',pre+'暂不考虑发散。总共会生成多少个 warp？','C');
check('分母是所有线程束',pre+'在发生发散的 warp 比例中，分母即总共生成的 warp 数是多少？','C');
check('单个线程块的局部范围',pre+'每个线程块总共会生成多少个 warp？','A');
check('否定发散与排除背景不同',pre+'有多少个 warp 不发生发散？','B',[13,23,36,4]);
check('分母按整个网格计算发散占比',pre+'发散 warp 占总数的比例是多少？','A',['13/36','23/36','13/32']);
check('识别同束中真假同时成立',pre+'所有块中，warp 内针对边界有的线程通过、有的线程不通过，这样的 warp 有几个？','B');
check('末块的有效 lane',pre+'右下角 block 里有几个线程对应有效像素？','D');
check('有效反义词不能覆盖新问',pre+'最后一个块有无效线程。末块有多少个线程并未越界？','D');
check('末块的无效 lane',pre+'右下角 block 里有几个线程越界？','D',[13,36,45,83]);
check('单位不同不偷换',pre+'总共会生成多少个 warp？',null,['36 B','4 B']);
check('题干未提供长度时不从选项补条件','使用 16×8 线程块组成最小覆盖网格。总共生成多少个 warp？',null,['图像 41×21，36','图像 33×22，45']);
check('线程块数与线程数的维度',pre+'整次 launch 需要多少个 block？','A',[9,36,4]);
check('网格越界总量',pre+'各块合起来无效线程总数是多少？','C',[45,83,291]);
check('长度不足的一维尾块','向量长度为 103，块大小为 48，每线程处理一个元素，采用最少的块。最后一个 block 里有多少个有效线程？','B',[39,7,9,41]);
check('一维单块线程束要独立向上取整','向量长度为 103，块大小为 48，每线程处理一个元素，最少块覆盖。整个网格有多少个 warp？','C',[3,4,6,7]);
check('小 warp 的宽度不能默认为 32',pre+'warp 大小为 8。每个 block 内分几束？','B',[4,16,144]);
check('公共材料和局部覆盖条件','【公共条件】\n'+pre+'\n【本题】\n将线程块改为 32×8，其他条件不变。全网格总共生成多少个 warp？','B',[18,48,72]);
check('不同说法在无明确覆盖时暂停',pre+'又给出线程块大小为 8×8。总共生成多少个 warp？',null);
check('多问不强行输出一个数',pre+'分别求发散线程束数和网格线程束总数。',null);
check('非单位步幅不能套用普通图像','图像 x 方向有 41 个像素，y 方向有 21 个像素，使用 16×8 线程块组成最小覆盖网格。每个线程处理两个相邻像素。总共生成多少个 warp？',null);
check('未指明最小覆盖时不能脑补额外块','一幅图像宽 59 高 42，线程块为 16×16，网格可能额外启动一些块。共生成多少个 warp？',null);
check('选择错误项时不正向求解',pre+'以下错误的是哪一项？每个线程块总共生成多少个 warp？',null);
check('多个选项数值等价时不自动选',pre+'总共会生成多少个 warp？',null,[36,'9*4',13]);
check('每束有效载荷不等于突发大小','warp 大小为 16，每个线程读取一个 4 字节元素。DRAM 突发传输大小为 128 字节。一个 warp 请求多少有效字节？','B',[128,64]);
check('并发资源不能误作累计分配','Bx=8，By=8，每线程在共享内存存放一个 4 字节元素。64 个线程块中同时驻留 7 块，问同时驻留的共享内存总字节数。','B',[16384,1792]);
check('累计分配要用所有块的数量','Bx=8，By=8，每线程在共享内存存放一个 4 字节元素。64 个线程块中同时驻留 7 块，问所有块累计共享内存多少字节？','A',[16384,1792]);
check('输入矩阵的字节数独立于线程块','输入矩阵有 9 行 17 列，每个元素占 4 字节，使用 8×4 线程块。输入数组共占多少字节？','C',[32,128,612]);
check('共享内存 bank 由步长和逻辑槽数共同决定','共享内存有 16 个 bank，每个 bank 宽 4 字节。warp 大小为 16，连续 lane 按步长 6 访问 float 元素。几路 bank 冲突？','B',[1,2,4,8]);
test('来源标记包含语义角色和原文区间，选项不能补操作数',()=>{
 const t=mc(pre+'共有几个 warp？',[4,13,36,45]);
 const p=router.plan(t);
 a.equal(p.intent,'grid_warps');
 for(const [k,n] of Object.entries({w:41,h:21,bx:16,by:8})){
   const item=p.facts[k];a.equal(item.n,n);a.ok(item.end<=t.indexOf('\nA. '));
   a.equal(t.normalize('NFKC').slice(item.start,item.end),String(n));
 }
 a.equal(p.facts.warp.source,'cuda-default');
});
test('不同公式命中不同选项必须报告分歧',()=>{
 const x=router.arbitrate([{kind:'容量',choice:'B',value:'256'},{kind:'有效负载',choice:'A',value:'128'}]);
 a.equal(x.answer,null);a.ok(x.conflict);
});
test('同一数值的不同选项不应被当作一致',()=>{
 a.equal(router.arbitrate([{choice:'A',value:'16'},{choice:'B',value:'16'}]).answer,null);
});
