'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {solve} = require('../Toolbox/concept-engine.cjs');

// Component tests pass fragments straight to the classifier. No exam or answer files.
function classify(prompt, values, overrides={}) {
  const keys = [...'ABCDEF'].slice(0,values.length);
  const opts = Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
  const common = overrides.common || '';
  return solve({prompt,common,stem:common+'\n'+prompt,keys,opts,mode:'unknown',...overrides});
}
function check(prompt, yes, no, overrides={}) {
  const all = [...no,...yes];
  for (let n=0;n<all.length;n++) {
    const values=all.slice(n).concat(all.slice(0,n));
    const ans=classify(prompt,values,overrides);
    assert.ok(ans && ans.kind && ans.explanation,prompt);
    assert.deepEqual([...ans.choice].map(k=>values[k.charCodeAt(0)-65]).sort(),[...yes].sort());
  }
}
test('allocation arguments bind to the stated variable, element type and pointer depth',()=>{
  check('cudaMalloc second argument for an array of len double elements',
    ['sizeof(double) * len'],['len','n * sizeof(double)','len * sizeof(float)']);
  check('cudaMalloc first argument, pointer variable out',
    ['(void **)&out'],['out','(void *)out','(void **)&other']);
  check('allocate unified memory for an array of count elements of type float, pointer variable dst',
    ['cudaMallocManaged((void **)&dst, count*sizeof(float))'],
    ['cudaMalloc((void **)&dst,count*sizeof(float))','cudaMallocManaged(dst,count)']);
});
test('DMA argument order, count and direction are independent',()=>{
  check('copy 64 bytes from device array src to host array dst',
    ['cudaMemcpy(dst, src, 64, cudaMemcpyDeviceToHost)'],
    ['cudaMemcpy(src, dst, 64, cudaMemcpyDeviceToHost)','cudaMemcpy(dst,src,64,cudaMemcpyHostToDevice)']);
  check('allocate 512 bytes of pinned memory for ptr',
    ['cudaHostAlloc(&ptr,512,cudaHostAllocDefault)'],
    ['cudaHostAlloc((void **)ptr,512,cudaHostAllocDefault)','cudaMallocHost(&ptr,32)']);
});
test('function categories, context and aliases',()=>{
  check('CUDA API for asynchronous data transfer',['cudaMemcpyAsync()'],['cudaMemcpy()','cudaDeviceSynchronize()']);
  check('release page-locked host memory',['cudaFreeHost'],['cudaFree','free']);
  check('highest bandwidth transfer between host and device',
    ['page-locked transfer','pinned host memory'],['pageable memory','device transfer']);
  check('enable peer memory access',['cudaDeviceEnablePeerAccess'],['cudaSetDevice','cudaDeviceCanAccessPeer']);
  check('cudaFree releases memory allocated by', ['cudaMallocPitch','cudaMallocManaged'],['cudaMallocHost']);
});
test('OpenCL maps the hierarchy and the axis, not just symbol names',()=>{
  check('OpenCL and CUDA comparison',['get_local_id(2) in OpenCL is like threadIdx.z in CUDA'],
    ['get_local_id(2) in OpenCL is like threadIdx.x in CUDA','get_global_size(2) in OpenCL is like gridDim.z in CUDA']);
  check('OpenCL and CUDA comparison',['compute unit in OpenCL is like a streaming processor in CUDA'],
    ['work-group in OpenCL is like a thread block in CUDA'],{negative:true});
  check('OpenCL and CUDA comparison',['clEnqueueReadBuffer() in OpenCL is like cudaMemcpy() in CUDA'],
    ['clEnqueueWriteBuffer() in OpenCL is like cudaMemset() in CUDA']);
});
test('transfer, library and SIMT concepts',()=>{
  check('CUDA-aware MPI implementations',['Open MPI','MVAPICH2'],['OpenCL']);
  check('cuBLAS level 3',['matrix-matrix operations'],['matrix-vector operations','vector-vector operations']);
  check('DWF 动态重组的启动条件',['部分线程条件为 true','部分线程条件为 false'],['所有线程条件为 false']);
  check('SM 占用率需要考虑的资源因素',['每个 SM 的寄存器总数','每个 SM 的线程块上限'],['显存带宽']);
  check('T.copy(u[i], tmp) 的数据流向',['全局内存到共享内存'],['寄存器到共享内存'],
    {common:'u: T.Tensor((N,), dtype)\ntmp = T.alloc_shared((K,), dtype)'});
});
test('an unknown or contradictory alternative cancels the entire classification',()=>{
  assert.equal(classify('OpenCL and CUDA comparison',['get_local_id(3) in OpenCL is like threadIdx.z in CUDA','unseen']),null);
  const prompt='highest bandwidth transfer between host and device';
  assert.equal(classify(prompt,['pinned memory','page-locked memory'],{mode:'single'}),null);
  assert.equal(classify(prompt,['pinned memory','unknown buffer']),null);
  assert.equal(classify(prompt,['pinned memory','device memory'],{broken:true}),null);
  assert.equal(classify('cudaMalloc second argument',['v','v*sizeof(int)']),null);
  assert.equal(classify('cudaMalloc first argument, pointer variable z',['&a','&b']),null);
  assert.equal(classify('cudaMalloc second argument for an array of n integer elements',['n','n*sizeof(int)','sizeof(int)+n']),null);
  assert.equal(classify('T.copy(u[i], tmp) 的数据流向',['全局内存到共享内存','寄存器到共享内存']),null);
});
test('exclusive language sets and OpenACC directives',()=>{
  check('OpenACC languages',['Fortran','C++'],['C only','C, C++ and Java']);
  check('OpenACC and CUDA comparison',['gangs in OpenACC are like thread blocks in CUDA'],
    ['#barrier in OpenACC is like __syncthreads() in CUDA']);
  check('supported CUDA memory types for cudaMemcpyAsync',['host to device','device to host'],['disk to device']);
});
test('uniform and mixed paths, architecture tools and profiling',()=>{
  check('SIMD 利用率最大时的条件',['全部线程条件均为真','所有线程条件都为假'],['部分线程条件为真']);
  check('CUDA 性能分析工具',['Nsight Compute','cuobjdump'],['nvcc','nvlink']);
  check('CUDA best practices for kernel performance',
    ['threads per block should be a multiple of warp size','reduce host and device communication'],
    ['maximize occupancy without measuring runtime']);
  check('operand collector components',['register file banks','collector units'],['L2 cache']);
});
test('tensor APIs are classified only with supporting structure',()=>{
  check('Triton 默认 num_warps',['4'],['2','8']);
  check('Ascend C 中 __aicore__ 的作用',['指定在 NPU 上执行'],['指定在 CPU 上执行']);
  check('减少共享内存占用',['减小 block_K'],['增大 block_M','增加 threads 至 64'],
    {common:'A = T.alloc_shared((block_M, block_K), dtype)\nB = T.alloc_shared((block_K, block_N), dtype)'});
  assert.equal(classify('减少共享内存占用',['增大 block_M','减小 block_K']),null);
});
test('do not answer questions with insufficient or contradictory evidence',()=>{
  assert.equal(classify('CUDA API for asynchronous data transfer',['cudaMemcpyAsync','cudaCustomUpload']),null);
  assert.equal(classify('OpenCL and CUDA comparison',['work-group in OpenCL is like a thread block in CUDA',
    'get_local_id(4) in OpenCL is like threadIdx.z in CUDA']),null);
  assert.equal(classify('Triton num_warps in a custom configuration',['4','8']),null);
  assert.equal(classify('cudaMalloc first argument, pointer variable x',['&x','&x']),null);
  assert.equal(classify('cudaMalloc first argument, pointer variable x',['&x','&y'],{keys:['A','C']}),null);
});
