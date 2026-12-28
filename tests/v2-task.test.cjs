'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {build}=require('../Toolbox/question.cjs');
const units=require('../Toolbox/units.cjs'),engine=require('../Toolbox/v2-numeric.cjs');
const make=(s,n)=>build('【单选】'+s+'\n'+n.map((x,i)=>'ABCD'[i]+'. '+x).join('\n'));
test('分隔符、度和正负号保持数值与量纲',()=>{
 a.equal(units.scalar('65 536 B').n,65536);
 a.equal(units.scalar('1 023 200').n,1023200);
 a.equal(units.scalar('10 23'),null);
 a.equal(units.match({A:'2',B:'12'},'2 度').key,'A');
 a.equal(units.match({A:'2 s',B:'12 s'},'2 度'),null);
 a.equal(units.scalar('12 34 567'),null);
 a.equal(units.scalar('2²⁵'),null);
});
test('条件约束与反选互不污染，问句不取自选项',()=>{
 const t=make('传输不能与计算重叠，传输几次？',['1','2']);
 a.equal(t.negative,false);a.equal(t.family,'number');a.match(t.target,/传输几次/);
 a.ok(make('哪项不能与计算重叠？',['拷贝','同步']).negative);
 a.equal(make('块号应是多少？',['2 048','1 024']).family,'number');
 a.equal(make('以下哪些说法不正确？',['a','b']).family,'single');
});
test('驻留资源反推遵守分配粒度、上下界和换序',()=>{
 const run=(n,o)=>engine.solve(make('每个 SM 有 '+n+' 个寄存器。每块 64 个线程，寄存器按 256 的倍数向上取整。要同时驻留至少 3 块，每线程最多可用几个寄存器？',o));
 a.equal(run('2 048',[10,8,12])?.choice,'B');
 a.equal(run('3 072',[16,20,4])?.choice,'A');
 a.equal(run('3 072',[4,20,16])?.choice,'C');
 a.equal(run('3 072',[4,20,12]),null);
});
test('独立资源流水时间按首批加稳态计算，缺条件放弃',()=>{
 const p='两个独立阶段分别负责传输和计算，每批耗时依次为 2 ms、7 ms。允许批间重叠。连续处理 4 批最短多久？';
 a.equal(engine.solve(make(p,['9 ms','36 ms','30 ms']))?.choice,'C');
 a.equal(engine.solve(make(p.replace('允许','禁止'),['9 ms','36 ms','30 ms'])),null);
});
test('算术回退不覆盖其它类型，不凭相似条件选值',()=>{
 a.equal(engine.solve(build('【多选】4 个块，每块 32 线程，哪些正确？\nA. 128\nB. 32')),null);
 a.equal(engine.solve(build('【大题】列出每片含多少个元素，以及使用何种 API。')),null);
 a.equal(engine.solve(make('实际指数为 4，求正数的有效精度。',[4,12])),null);
});
test('循环上界和零基编号使用离散计数',()=>{
 a.equal(engine.solve(make('执行 for(i=7;i<39;i+=8)，最后一次处理哪个下标？',[39,31,23]))?.choice,'B');
 a.equal(engine.solve(make('执行 for(i=7;i<40;i+=8)，最后一次处理哪个下标？',[39,31,23]))?.choice,'A');
});
test('无选项时仅对单空使用计算结果',()=>{
 const k=engine.fill(build('【填空】gridDim=(2,3,5)，blockDim=(4,2,1)，共启动 ____ 个线程。'));
 a.equal(k.reply.split('\n')[0],'240');
 a.equal(engine.fill(build('【填空】gridDim=(2,3,5)，blockDim=(4,2,1)，总块数____，共启动 ____ 个线程。')),null);
});
test('区分旧值极值与最终值，支持负增量，禁止推断线程先后顺序',()=>{
 const prompt='计数器初值 10，8 个线程各对同一地址执行一次 atomicAdd(p,-3)，无其他访问。';
 const run=q=>engine.solve(make(prompt+q,[10,-11,-14,-8]))?.choice;
 a.equal(run('返回的旧值中最大者是多少？'),'A');
 a.equal(run('返回的旧值中最小者是多少？'),'B');
 a.equal(run('最终计数器值是多少？'),'C');
 a.equal(run('线程 1 的返回值是多少？'),undefined);
});
test('有效位和传输量量纲检查，条件反转后放弃流水',()=>{
 const time=(unit,bw='GB/s')=>engine.fill(build('【填空】单向有效带宽为 20 '+bw+'，传输 100 MB 至少用 ____ '+unit+'。'))?.reply.split('\n')[0];
 a.equal(time('ms'),'5');a.equal(time('us'),'5000');a.equal(time('s'),'0.005');a.equal(time('纳秒'),'5000000');a.equal(time('ms','Gb/s'),undefined);
 const bits=engine.fill(build('【填空】总数据容量 8 KiB、行长 128 B，每行按四个扇区各用一个有效位。仅这些有效位共 ____ 位。'));
 a.equal(bits?.reply.split('\n')[0],'256');
 const run=(u,cond)=>engine.solve(make('2 个独立阶段分别耗时 3'+u+'、6'+u+'。'+cond+'。处理 3 批最短多久？',['21 ms','27 ms']));
 a.equal(run('ms','无任何重叠，全程串行'),null);a.equal(run('','允许重叠'),null);
});
test('复合启动参数不解作简单符号，不将每条序列当成合计',()=>{
 a.equal(engine.solve(make('p=5，foo<<<p+1,nullptr,stream>>>()，最大逻辑块编号是几？',[4,5])),null);
 a.equal(engine.fill(build('【填空】10 个长度 32 的实数序列分别做异地 R2C，按紧密非冗余半谱存储，每条序列需要 ____ 个复数槽。')),null);
});
