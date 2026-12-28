'use strict';
// Each rule yields [domain, evidence, predicate]. A missing verdict anywhere vetoes the rule.
const id=/^[A-Za-z_]\w*$/;
const simplify=s=>s.replace(/\s/g,'').replace(/;$/,'');
const name=s=>simplify(s).replace(/\(\)$/,'');
const pinned=/pinned|page[- ]?locked|locked page|锁页|页锁定|固定页/i;
const allocated={
  cudaMalloc:'device',cudaMallocPitch:'device',cudaMalloc3D:'device',
  cudaMallocManaged:'managed',cudaMallocAsync:'stream',cudaMallocFromPoolAsync:'stream',
  cudaMallocHost:'host',cudaHostAlloc:'host',cudaMallocArray:'array',cudaMalloc3DArray:'array'
};
const apiNames=new Set([...Object.keys(allocated),...
  ('cudaDeviceSynchronize cudaStreamSynchronize cudaEventSynchronize cudaFreeHost cudaFreeArray cudaFree '+
   'cudaMemPrefetchAsync cudaMalloc cudaHostRegister cudaHostUnregister cudaDeviceCanAccessPeer cudaDeviceEnablePeerAccess '+
   'cudaDeviceDisablePeerAccess cudaSetDevice cudaGetDevice cudaMemcpy cudaMemcpyAsync cudaMemcpy2D cudaMemcpy3D '+
   'cudaMemcpy2DAsync cudaMemcpy3DAsync cudaMemcpyPeer cudaMemcpyPeerAsync cudaMemset cudaMemsetAsync __syncthreads __barrier free none').split(' ')]);
function names(reason,expected,other=/^$/){
  const valid=new Set(expected.split(' '));
  return ['CUDA API',reason,v=>{
    const n=name(v);
    if(valid.has(n))return true;
    if(other.test(n)||apiNames.has(n))return false;
    // A permutation of the words in an API name is not a CUDA entry point.
    const words=x=>x.split(/(?=[A-Z])/).sort().join(' ');
    if([...valid].some(x=>words(n)===words(x)))return false;
    return null;
  }];
}
function call(s){
  const m=simplify(s).match(/^([a-zA-Z_]\w*)\(([^,;]+(?:,[^,;]+)*)\)$/);
  if(!m)return null;
  const a=m[2].split(',');
  if(a.some(x=>!x||!/^[-*+&\w()]+$/.test(x)))return null;
  return {fn:m[1],a};
}
function address(s,ptr){
  const m=s.match(/^(?:\(void\*\*\))?&([a-zA-Z_]\w*)$/);
  if(m)return !ptr||ptr===m[1];
  return /^(?:\(void\*{1,2}\))?\*?[a-zA-Z_]\w*$/.test(s)?false:null;
}
function sizeInfo(q){
  const num=q.match(/\b(\d+)\s*[- ]?\s*bytes?\b|(\d+)\s*字节/i);
  if(num)return {label:(num[1]||num[2])+' B',accept:x=>/^\d+$/.test(x)?Number(x)===Number(num[1]||num[2]):null};
  const m=q.match(/(?:array of\s+|分配\s*)(\w+?)\s*(?:个\s*)?(?:elements?\s+of\s+type\s+)?(integer|int|float|double|char|short|整型|整数|单精度|双精度)(?![a-zA-Z_])/i);
  if(!m)return null;
  const count=m[1],type=({integer:'int',整型:'int',整数:'int',单精度:'float',双精度:'double'})[m[2].toLowerCase()]||m[2].toLowerCase();
  const size='sizeof('+type+')';
  return {label:count+' × '+size,accept:x=>{
    const terms=x.split('*');
    if(terms.length>2||terms.some(t=>!/^(?:\w+|sizeof\(\w+\))$/.test(t)))return null;
    return terms.length===2&&terms.includes(count)&&terms.includes(size);
  }};
}
function memory(q){
  const ptr=q.match(/(?:pointer(?: variable)?|指针)\s+([a-zA-Z_]\w*)/i)?.[1]||
    q.match(/\bmemory for\s+([a-zA-Z_]\w*)\s*[?.]?\s*$/i)?.[1];
  const size=sizeInfo(q);
  if(/\bcudaMalloc\b/.test(q)&&/argument|参数|实参/i.test(q)){
    if(/first|第[1一]/i.test(q)&&ptr)
      return ['CUDA 指针','分配函数必须回写设备指针，传入指针变量 '+ptr+' 的地址。',s=>address(simplify(s),ptr)];
    if(/second|第[2二]/i.test(q)&&size)
      return ['CUDA 字节量','第二个实参按字节计算，应为 '+size.label+'。',s=>size.accept(simplify(s))];
    return null;
  }
  const mapped=/zero[- ]copy|零拷贝|cudaHostGetDevicePointer/i.test(q);
  const host=pinned.test(q)||/host[- ]side|host memory|主机内存/i.test(q);
  const managed=/unified memory|managed memory|统一内存|托管内存/i.test(q);
  if(!mapped&&!host&&!managed)return null;
  if(!mapped&&!size)return null;
  const mapPtr=q.match(/cudaHostGetDevicePointer\s*\(\s*[^,]+,\s*(\w+)/)?.[1];
  const tag=mapped?'映射锁页内存':managed?'统一内存':'锁页主机内存';
  return ['CUDA 分配',tag+'需用'+(mapped?' cudaHostAlloc 并指定 cudaHostAllocMapped':managed?' cudaMallocManaged':' cudaMallocHost 或带 flags 的 cudaHostAlloc')+
    '，首参传指针变量地址'+(size?'，容量为 '+size.label:'')+'。',s=>{
    const c=call(s);
    if(!c)return null;
    const {fn,a}=c;
    if(mapped||!managed){
      if(!['cudaHostAlloc','cudaMallocHost'].includes(fn))return false;
      if(fn==='cudaHostAlloc'){
        if(a.length!==3)return false;
        if(!/^(?:0|cudaHostAlloc(?:Default|Mapped|Portable|WriteCombined))$/.test(a[2]))return null;
        if(mapped&&a[2]!=='cudaHostAllocMapped')return false;
      }else if(mapped||a.length!==2)return false;
    }else{
      if(fn!=='cudaMallocManaged'||a.length<2||a.length>3)return false;
      if(a.length===3&&!/^cudaMemAttach(?:Global|Host)$/.test(a[2]))return null;
    }
    const good=address(a[0],mapPtr||ptr);
    if(good!==true)return good;
    return size?size.accept(a[1]):id.test(a[1])?true:null;
  }];
}
function copy(q){
  const m=q.match(/\bfrom\s+(?:the\s+)?(host|device)(?:\s+array)?\s+(\w+).*?\bto\s+(?:the\s+)?(host|device)(?:\s+array)?\s+(\w+)/i);
  const n=q.match(/(\d+)\s*bytes?\b/i);
  if(m&&n){
    const direction='cudaMemcpy'+[m[1],m[3]].map(v=>v[0].toUpperCase()+v.slice(1).toLowerCase()).join('To');
    return ['CUDA 拷贝','参数顺序是目标 '+m[4]+'、源 '+m[2]+'、字节数 '+n[1]+'、方向 '+direction+'。',s=>{
      const c=call(s);
      if(!c)return null;
      if(!['cudaMemcpy','cudaMemcpyAsync'].includes(c.fn))return false;
      if(c.a.length!==4)return null;
      return c.a.join(',')===[m[4],m[2],n[1],direction].join(',');
    }];
  }
  if(/concurrent|overlap|并发|重叠/i.test(q)&&/cudaStreamCreate/.test(q)&&/copy|传输|拷贝/i.test(q)){
    const streams=[...q.matchAll(/cudaStreamCreate\s*\(\s*&(\w+)/g)].map(m=>m[1]);
    const launch=q.match(/<{1,3}\s*<*\s*<*\s*[^,<>]+,[^,]+,[^,]+,\s*(\w+)\s*>/);
    if(!launch||!streams.includes(launch[1]))return null;
    return ['CUDA 流','拷贝与核函数并发需要不同流。主机端拷贝还需满足锁页及硬件条件。',s=>{
      const c=call(s);
      if(!c)return null;
      if(c.fn!=='cudaMemcpyAsync'||c.a.length!==5)return false;
      return streams.includes(c.a[4])&&launch[1]!==c.a[4]&&/^cudaMemcpy(?:HostToDevice|DeviceToHost|DeviceToDevice)$/.test(c.a[3]);
    }];
  }
}
function runtime(t){
  const q=t.prompt,context=t.stem;
  if(/cudaFree\b/.test(q)&&/allocat|分配/i.test(q))
    return ['CUDA 释放','cudaFree 对应设备线性、托管和流有序分配。释放流有序分配前，调用者需确保相关操作已完成。',s=>{
      const n=name(s);
      return Object.hasOwn(allocated,n)?['device','managed','stream'].includes(allocated[n]):null;
    }];
  if(/cudaMemcpyAsync/.test(q)&&/types?|directions?|方向|类型/i.test(q)&&!/overlap|重叠|同步返回/i.test(q))
    return ['CUDA 传输方向','cudaMemcpyAsync 支持主机和设备之间的四种拷贝方向。接口可用性与是否真正异步返回需分开判断。',s=>{
      const v=s.toLowerCase().replace(/\s+/g,'').replace(/^from|^cudamemcpy|^从/g,'');
      if(/^(?:diskto\w+|\w+todisk)$/.test(v))return false;
      return /^(host|device|主机端?|设备端?|h|d)(to|到|至|2|->)(host|device|主机端?|设备端?|h|d)$/.test(v)?true:null;
    }];
  if(/cudaMalloc\b/.test(q)&&/before|之前/i.test(q)&&/specific|select|指定|选择/i.test(q))
    return names('cudaSetDevice 为当前主机线程选择后续分配所用的设备。','cudaSetDevice');
  if(/peer|对等/i.test(q)&&/enable|开启|启用/i.test(q)&&!/disable|check|query|判断|查询/i.test(q))
    return names('cudaDeviceEnablePeerAccess 为当前设备开启到对端的访问权限。','cudaDeviceEnablePeerAccess',/^(?:none.*(?:always|default).*|cudaMemCopy)$/i);
  if(/cuda/i.test(q)&&/return(ed)? (?:type|value)|返回值|错误码/i.test(q)&&/variable|declare|变量|声明/i.test(q)){
    const target=q.match(/variable\s+(\w+)/i)?.[1];
    return ['CUDA 状态码','CUDA Runtime 的错误状态类型是 cudaError_t。',s=>{
      const m=s.match(/^(\w+)\s+(\w+)\s*;?$/);
      return m?m[1]==='cudaError_t'&&(!target||target===m[2]):null;
    }];
  }
  if(/(?:host.*device|device.*host|主机.*设备)/i.test(q)&&/function|函数/i.test(q)&&/both|同时/.test(q))
    return ['CUDA 执行空间','同一函数定义同时标注 __host__ 和 __device__，分别生成主机及设备版本。',s=>{
      const attrs=s.match(/__\w+?__/g);
      if(!attrs||/\b(?:or|not|without)\b|或者|去掉/i.test(s))return null;
      return attrs.length===2&&attrs.includes('__device__')&&attrs.includes('__host__');
    }];
  if(/release|free\b|释放/i.test(q)&&pinned.test(q)&&!/register|注册/i.test(q))
    return names('cudaFreeHost 释放由 CUDA 分配的锁页主机缓冲区。','cudaFreeHost');
  if(/unified memory|统一内存/i.test(q)&&/local|prefetch|迁移|预取/i.test(q))
    return names('cudaMemPrefetchAsync 向指定位置预取统一内存页面。','cudaMemPrefetchAsync');
  if(/device|设备/i.test(q)&&/all|全部|所有/i.test(q)&&/kernel|核函数/i.test(q)&&/complet|synchroniz|完成|同步/i.test(q)&&!/specific stream|指定流/i.test(q))
    return names('cudaDeviceSynchronize 等待当前设备此前提交的工作完成。','cudaDeviceSynchronize');
  if(/allocat|分配|cudaMalloc\b/i.test(q)){
    const out=memory(q);if(out)return out;
  }
  if(/copy|拷贝|复制|传输/i.test(q)){
    const out=copy(context);if(out)return out;
  }
  if(/asynchronous|异步/.test(q)&&/transfer|copy|拷贝|传输/i.test(q)&&/cuda/i.test(q))
    return names('cudaMemcpyAsync 可将复制操作提交到流中。','cudaMemcpyAsync cudaMemcpy2DAsync cudaMemcpy3DAsync cudaMemcpyPeerAsync');
  return null;
}
module.exports={runtime};
