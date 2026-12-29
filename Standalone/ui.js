'use strict';
const el=id=>document.getElementById(id);
const mac=/Mac/i.test(navigator.userAgentData?.platform||navigator.platform);
if(mac){
  document.querySelector('#drop kbd').textContent='⌘';
  document.querySelector('footer span:last-child').textContent='⌘ + Enter 提交　 /　 Option + N 下一题';
}
const text=el('text'),blind=el('blind'),submit=el('submit'),view=el('result');
const tab=crypto.randomUUID(), suffix='?tab='+tab;
let image='', active=null, first='', latest='', ready=false, closed=false, reading=false;
let pollHandle, imageSeq=0;
function message(s=''){el('msg').textContent=s;el('msg').hidden=!s}
// Only a few text markers from the course tools are styled. Never insert answer HTML.
function render(target,s){
 target.replaceChildren();
 let code=false;
 for(const line of s.split('\n')){
  if(/^\s*\x60{3}/.test(line)){code=!code;continue}
  if(code){const part=document.createElement('code');part.textContent=line+'\n';target.append(part);continue}
  if(line.trim()==='---'){target.append(document.createElement('hr'));continue}
  const parts=line.split(/(\*\*[^*\n]+\*\*)/g);
  for(const part of parts){
   if(part.startsWith('**')&&part.endsWith('**')&&part.length>4){
    const strong=document.createElement('strong');strong.textContent=part.slice(2,-2);target.append(strong);
   }else target.append(part);
  }
  target.append('\n');
 }
}
function controls(){
 const working=!!active;
 for(const id of ['text','drop','remove','file','blind','next'])el(id).disabled=working;
 el('review').disabled=!ready||!latest||working||reading;
 el('copy').disabled=!latest||working;
 submit.disabled=working||!ready||reading||(!image&&!text.value.trim());
 el('count').textContent=text.value.length+' / 7500';
 el('pending').hidden=!working;
 el('empty').hidden=working||!!latest;
 view.hidden=working||!latest;
}
function reset(){
 first=latest='';el('answer').textContent=el('choice').textContent=el('previous').textContent='';
 el('prior').hidden=true;el('prior').open=false;
 message();controls();
}
function setImage(url){
 image=url;
 el('preview').hidden=!image;
 el('drop').hidden=!!image;
 if(image)el('thumb').src=image;
 else{el('thumb').removeAttribute('src');el('full').removeAttribute('src')}
 reset();
}
function readPicture(files){
 if(active||closed)return;
 if(files.length!==1)return message('一次请粘贴一张完整题图。');
 const file=files[0];
 if(!/^image\/(png|jpeg)$/i.test(file.type)||file.size>10*1024*1024)return message('请选择不超过 10 MB 的 PNG 或 JPG 图片。');
 const seq=++imageSeq, reader=new FileReader();
 reading=true;controls();
 function failed(){
   if(seq!==imageSeq)return;
   reading=false;controls();message('图片读取失败或分辨率过大，请裁剪后重试。');
 }
 reader.onerror=failed;
 reader.onload=()=>{
  const im=new Image();
  im.onload=()=>{
   if(seq!==imageSeq)return;
   if(im.width*im.height>13000000||Math.max(im.width,im.height)>7000||Math.min(im.width,im.height)<20)return failed();
   reading=false;setImage(reader.result);
  };
  im.onerror=failed;im.src=reader.result;
 };
 reader.readAsDataURL(file);
}
function showStatus(style,detail){
 el('status').className=style;el('detail').textContent=detail;
 ready=style==='ready';controls();
}
async function poll(){
 clearTimeout(pollHandle);
 if(closed)return;
 try{
  const res=await fetch('/status'+suffix,{cache:'no-store',signal:AbortSignal.timeout(4500)});
  const info=await res.json();
  if(!res.ok||info.id!=='GPU-Study-standalone-v201')throw Error();
  if(closed)return;
  showStatus(info.status,info.status==='ready'?'已就绪　·　'+info.device+'　·　'+info.detail:info.detail);
 }catch{if(!closed)showStatus('error',mac?'本机服务已断开。请重新打开 GPU Study。':'本机服务已断开。请重新双击「独立启动.exe」。')}
 if(!closed)pollHandle=setTimeout(poll,ready?12000:1300);
}
const headers={'Content-Type':'application/json','X-GPU-Study':'1'};
async function ask(review=false){
 if(active||!ready||reading||(!text.value.trim()&&!image))return;
 const current=active=new AbortController(),start=Date.now();
 if(!review)reset();
 message();
 el('phase').textContent=review?'正在复核本题':image?'正在识别题图并作答':'正在处理题目';
 const tick=()=>el('timer').textContent='已用 '+Math.floor((Date.now()-start)/1000)+' 秒　·　单次最多约 105 秒';
 const timer=setInterval(tick,1000);tick();controls();
 if(innerWidth<=820)el('pending').scrollIntoView({block:'nearest'});
 try{
  const res=await fetch('/ask'+suffix,{method:'POST',headers,signal:current.signal,
   body:JSON.stringify({text:text.value,image,review,blind:blind.checked})});
  const d=await res.json();
  if(!res.ok||!d.output)throw Error(d.error||'未得到完整回答。');
  const raw=d.output.trim();
  if(!review)first=raw;
  latest=raw;
  const head=raw.match(/^([A-F](?:[、,， ]?[A-F]){0,5})[.。]?[ \t]*(?:\n|$)/);
  el('choice').textContent=head?head[1]:'';
  render(el('answer'),(head?raw.slice(head[0].length):raw).trim());
  el('meta').textContent=(review?'复核结果':'本机回答')+'　·　'+Number(d.seconds).toFixed(1)+' 秒'+(blind.checked?'　·　盲测':'');
  el('prior').hidden=!review||!first;
  el('prior').open=false;render(el('previous'),review?first:'');
 }catch(err){
  if(!closed)message(current.signal.aborted?'已停止本题。':(err instanceof TypeError?'未连接本机服务，请检查启动状态。':err.message));
 }finally{
  clearInterval(timer);active=null;controls();view.scrollTop=0;
  if(latest&&innerWidth<=820)view.scrollIntoView({block:'start'});
 }
}
function next(){
 if(active||closed)return;
 imageSeq++;reading=false;text.value='';setImage('');text.focus();
}
el('drop').onclick=()=>el('file').click();
el('file').onchange=e=>{if(e.target.files.length)readPicture(e.target.files);e.target.value=''};
el('remove').onclick=()=>{imageSeq++;reading=false;setImage('')};
el('large').onclick=()=>{el('full').src=image;el('zoom').showModal()};
el('closeZoom').onclick=()=>el('zoom').close();
el('zoom').onclick=e=>{if(e.target===el('zoom'))el('zoom').close()};
document.addEventListener('paste',e=>{
 const files=Array.from(e.clipboardData?.files||[]);
 if(!files.length){
  for(const item of e.clipboardData?.items||[]){
   if(item.kind==='file'&&item.type.startsWith('image/')){
    const file=item.getAsFile();if(file)files.push(file);
   }
  }
 }
 if(files.length){e.preventDefault();readPicture(files)}
});
document.ondragover=e=>{e.preventDefault();if(!active)document.body.classList.add('drag')};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')};
document.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');readPicture(Array.from(e.dataTransfer.files))};
text.oninput=reset;blind.onchange=reset;
submit.onclick=()=>ask();el('next').onclick=next;
el('review').onclick=()=>ask(true);
el('cancel').onclick=()=>active?.abort();
document.onkeydown=e=>{
 if(el('zoom').open||e.isComposing)return;
 if((e.ctrlKey||(mac&&e.metaKey))&&e.key==='Enter'){e.preventDefault();ask()}
 if(e.altKey&&e.code==='KeyN'){e.preventDefault();next()}
};
el('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(latest);
  el('copy').lastElementChild.textContent='已复制';
  setTimeout(()=>el('copy').lastElementChild.textContent='复制',1500);
 }catch{message('浏览器未允许剪贴板访问，请选中答案并按 '+(mac?'⌘+C':'Ctrl+C')+'。')}
};
el('quit').onclick=async()=>{
 if(closed||(active&&!confirm('正在答题，确定停止并退出吗？')))return;
 try{
  const response=await fetch('/quit',{method:'POST',headers,body:'{}'});
  if(!response.ok)throw Error();
 }catch{return message('请关闭页面，服务会在空闲后自动退出。')}
 closed=true;active?.abort();clearTimeout(pollHandle);showStatus('closed','助手已退出，可以关闭本页。');
 el('quit').disabled=true;el('quit').textContent='已退出';el('next').disabled=true;
};
window.addEventListener('pagehide',()=>{clearTimeout(pollHandle);if(!closed)navigator.sendBeacon('/leave'+suffix,'')});
window.addEventListener('pageshow',poll);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
controls();
