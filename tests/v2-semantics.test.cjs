'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {build}=require('../Toolbox/question.cjs');
const {solve}=require('../Toolbox/v2-semantics.cjs');
function check(stem,opts,want,multi=false) {
  const keys=opts.map((_,i)=>String.fromCharCode(65+i));
  for(let j=0;j<opts.length;j++){
    const rotated=opts.slice(j).concat(opts.slice(0,j));
    const t=build((multi?'【多选】':'【单选】')+stem+'\n'+rotated.map((o,i)=>keys[i]+'. '+o).join('\n'));
    assert.equal(t.keys.length,keys.length);
    const r=solve(t);
    if(want===null)assert.equal(r,null,stem);
    else {
      assert.equal(r?.choice,keys.filter((_,i)=>want.includes(opts.indexOf(rotated[i]))).join(''),stem);
      assert.ok(r.explanation&&r.kind);
    }
  }
}
test('P2P direction follows accessor, not order of mentions',()=>{
  check('设备 5 的内核需直接读取设备 3 的显存，如何设置 cudaDeviceEnablePeerAccess？',['当前 3，peer 5','当前 5，peer 3','当前 5，peer 5'],[1]);
  check('设备 5 分配的显存由设备 3 的内核直接读取，如何设置 cudaDeviceEnablePeerAccess？',['当前 3，peer 5','当前 5，peer 3','当前 5，peer 5'],[0]);
});
test('copy direction and transfer size',()=>{
  check('h 为主机缓冲，d 为设备缓冲，n 为字节数，哪些 cudaMemcpy 方向正确？',['cudaMemcpy(d,h,n,cudaMemcpyHostToDevice)','cudaMemcpy(h,d,n,cudaMemcpyHostToDevice)','cudaMemcpy(h,d,n,cudaMemcpyDeviceToHost)'],[0,2],true);
  check('设备指针 src 和 dst，复制 src 的前 77 字节到 dst，调用什么？',['cudaMemcpy(dst,src,77,cudaMemcpyDeviceToDevice)','cudaMemcpy(src,dst,77,cudaMemcpyDeviceToDevice)','cudaMemcpy(dst,src,88,cudaMemcpyDeviceToDevice)'],[0]);
});
test('API role, receiver, signature, and single-choice distractors',()=>{
  check('cuBLAS 将句柄 handle 关联到流 queue 的调用？',['cublasSetStream(queue,handle)','cublasSetStream(handle,queue)','cublasGetStream(handle,&queue)'],[1]);
  check('Ascend C，TBuf<TPosition::VECCALC> cache 取得 half 临时张量？',['cache.DeQue<half>()','cache.Get<half>()','cache.Get<float>()'],[1]);
  check('流 s 已不再使用，如何销毁该流？',['aclrtDestroyStream(t)','aclrtDestroyStream(s)','aclrtFree(s)'],[1]);
});
test('ordered arithmetic and distinct vector/scalar operators',()=>{
  check('Ascend C 局部张量 out[i] = b[i] - a[i]，处理 len 项。',['Sub(out,a,b,len)','Sub(out,b,a,len)','Sub(out,b,a,2)'],[1]);
  check('局部张量 u 和 v，逐元素乘积，输出仍是向量。选哪个 API？',['Muls','Mul','Matmul'],[1]);
});
test('OpenCL/OpenACC role checks and negation',()=>{
  const m=['thread 对应 work-item','block 对应 work-group','warp 对应整个 context'];
  check('CUDA 与 OpenCL 中哪些概念对应正确？',m,[0,1],true);
  check('CUDA 与 OpenCL 中哪些概念对应错误？',m,[2],true);
  check('OpenACC 并行层次有哪些？',['gang','warpIdx','worker','vector'],[0,2,3],true);
});
test('ambiguity, unknown extra statements, unrelated topics',()=>{
  check('CUDA 与 OpenCL 中哪些概念对应正确？',['thread 对应 work-item','block 对应 work-group','未说明的外部概念'],null,true);
  check('比较 cuBLAS 中不同流的执行速度。',['cublasSetStream(h,s)','cublasCreate(&h)'],null);
  check('Ascend C，哪个调用计算逻辑块数的平方？',['GetBlockIdx()','GetBlockNum()'],null);
  check('哪个库提供快速傅里叶变换？',['cuFFT','cuFFT 以及其他工具','cuBLAS'],null);
});
test('error as noun and selection polarity',()=>{
  check('将 cudaError_t 转为可读错误说明字符串的 API？',['cudaGetLastError','cudaGetErrorString','cudaGetErrorName'],[1],true);
  check('OpenACC 哪些不是并行执行层级？',['gang','warpIdx','worker'],[1],true);
  check('Which API enables peer memory access?',['cudaDeviceEnablePeerAccess','cudaSetDevice','cudaDeviceCanAccessPeer'],[0]);
  check('In CUDA and OpenCL which comparison is not valid?',['get_local_id(2) in OpenCL is like threadIdx.z in CUDA','get_local_size(1) in OpenCL is like gridDim.y in CUDA','get_num_groups(1) in OpenCL is like gridDim.y in CUDA'],[1]);
});
test('event edges follow recorded names',()=>{
  check('两个非默认流。a依次提交P、记录u、Q。b依次提交X、等待u、Y。哪些顺序必然成立？',['P完成后Y才能开始','Q完成后Y才能开始','P完成后X才能开始'],[0],true);
  check('同一流依次提交A、记录事件ev、B。主机等待ev成功返回，没有错误。哪些正确？',['A已完成','B已完成','B可能尚未完成'],[0,2],true);
});
