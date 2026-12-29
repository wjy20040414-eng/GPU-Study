'use strict';
const path = require('node:path');
const Vision = require('../vision.cjs');

const main={queue:Promise.resolve()},alternate={queue:Promise.resolve()};
async function start(alt) {
  const { createWorker, PSM } = require('tesseract.js');
  // The bundled WASM loader can truncate the last language with the short
  // Chinese-first specification. The repeated language is deduplicated by Tesseract.
  const chineseFirst=process.platform==='darwin'?'chi_sim+eng+chi_sim':['chi_sim','eng'];
  const w = await createWorker(alt?chineseFirst:['eng','chi_sim'], 1, {
    langPath: path.join(__dirname,'data'), cacheMethod: 'none',
    legacyCore: false, legacyLang: false, errorHandler: () => {},
  });
  await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: '150' });
  return w;
}
async function close(slot) {
  if(!slot)return Promise.all([close(main),close(alternate)]);
  clearTimeout(slot.idle);
  const old = slot.worker;
  slot.worker = null;
  if (old) await old.terminate();
}
function clean(s) {
  const rows = s.replace(/\r/g,'').replace(/[“”]/g,'"').replace(/[’‘]/g,"'")
    .replace(/(?<=[\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g,'')
    .replace(/\b(block|thread)ldx\b/g,'$1Idx').replace(/\b([a-zA-Z_]+)Kerne1\b/g,'$1Kernel')
    .split('\n').map(x=>x.trim()).filter(Boolean);
  for(let i=0;i<rows.length;i++){
    const a=rows[i].match(/^([A-F])(?:[.。:、)]\s*|\s+)(.+)$/);
    if(a && (i>0 || !/^A\s/.test(rows[i])) && !/^A [a-z]/.test(rows[i])) rows[i]=a[1]+'. '+a[2];
    const t=rows[i].match(/^([A-F])([a-zA-Z0-9])$/);
    if(t && (rows[i+1]?.startsWith(String.fromCharCode(t[1].charCodeAt(0)+1)+'.') ||
      rows[i-1]?.startsWith(String.fromCharCode(t[1].charCodeAt(0)-1)+'.'))) rows[i]=t[1]+'. '+t[2];
  }
  // Apply glyph repairs only to a complete set of numeric choices. Never
  // perform global O/0 or l/1 replacement in prose, formulas with variables or code.
  const choices = rows.slice(-6).map(row=>/^([A-F])\. (.+)$/.exec(row));
  const pos = choices.findLastIndex(m=>m?.[1]==='A');
  const tail = pos >= 0 ? choices.slice(pos) : [];
  if(tail.length>=3 && tail.every((m,j)=>m?.[1]==='ABCDEF'[j])){
    const values = tail.map(m=>m[2]);
    const number = v=>/^\d+(?:,\d{3})*(?:\.\d+)?$/.test(v);
    const arithmetic = v=>/^[\d.,()+*x×÷\/ \-]+$/.test(v)&&/\d/.test(v);
    const marks = /["'\x60]/;
    const quoteNoise = values.filter(v=>marks.test(v)).length>=2;
    const fixed = values.map(v=>{
      if(quoteNoise && /[+*×÷\/]/.test(v))
        return v.replace(/^["'\x60]\s*|\s*["'\x60°]$/g,'');
      if(values.filter(number).length>=2 && /^[OlI]$/.test(v))return v==='O'?'0':'1';
      return v;
    });
    if(fixed.every(arithmetic) && new Set(fixed).size===fixed.length)
      fixed.forEach((v,j)=>rows[rows.length-fixed.length+j]=tail[j][1]+'. '+v);
  }
  return rows.join('\n').replace(/\bpixels? (?:in|along) the([xy])\b/gi, m=>m.slice(0,-1)+' '+m.slice(-1));
}
function decode(url) {
  // Never follow a link, open a path, or pass a model-supplied string to the OCR library.
  if(typeof url!=='string'||url.length>14*1024*1024||!/^data:image\/(?:png|jpe?g);base64,/i.test(url))
    throw Error('inline PNG/JPEG required');
  const b=Buffer.from(url.slice(url.indexOf(',')+1),'base64');
  if(b.length<32||b.length>10*1024*1024) throw Error('bad image size');
  let w=0,h=0;
  if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'){
    w=b.readUInt32BE(16);h=b.readUInt32BE(20);
  } else if(b.readUInt16BE(0)===0xffd8) {
    for(let o=2;o+9<b.length&&b[o]===255;){
      const m=b[o+1],len=b.readUInt16BE(o+2);
      if(len<2||m===218)break;
      if([192,193,194,195].includes(m)){h=b.readUInt16BE(o+5);w=b.readUInt16BE(o+7);break;}
      o+=len+2;
    }
  }
  if(w<20||h<20||w*h>13000000||Math.max(w,h)>7000) throw Error('bad dimensions');
  return b;
}
function recognize(url,signal,slot=main) {
  const b=decode(url);
  const task=slot.queue.then(async()=>{
    signal.throwIfAborted();
    clearTimeout(slot.idle);
    try {
      if(!slot.worker)slot.worker=await start(slot===alternate);
      const {data}=await slot.worker.recognize(b);
      signal.throwIfAborted();
      const text=clean(data.text);
      if(!text || text.length<4)throw Error('empty');
      return {text,confidence:data.confidence};
    }catch(e){if(!signal.aborted)await close(slot);throw e;}
    finally{slot.idle=setTimeout(()=>close(slot).catch(()=>{}),90000);slot.idle.unref();}
  });
  slot.queue=task.catch(()=>{});
  return task;
}
function imageTurn(data) {
  // Only inspect the current submission, except for an explicit request to review it.
  const groups=[[]];
  for(const m of data.messages){
    if(m.role==='assistant'){ if(groups.at(-1).length)groups.push([]); }
    else if(m.role==='user')groups.at(-1).push(m);
  }
  for(let i=groups.length-1;i>=0;i--){
    const turn=groups[i];
    for(const m of turn){
      if(!Array.isArray(m.content))continue;
      const imgs=m.content.filter(v=>['input_image','image_url','image'].includes(v?.type));
      if(imgs.length)return {m,imgs};
    }
    const c=turn[0]?.content;
    const t=typeof c==='string'?c:c?.find?.(v=>v?.type==='text')?.text;
    if(!/^\s*(复核|【复核】)\s*$/.test(t||''))break;
  }
}
function imageCaption(parts) {
  // The NEXT adapter adds a file descriptor to the same message as the
  // inline image. Its UUIDs, byte count and path can look like operands.
  // Strip that generated line only. Preserve any caption supplied by the user.
  return parts.filter(x=>x.type==='text'||x.type==='input_text')
    .flatMap(x=>String(x.text || '').split(/\r?\n/))
    .filter(line=>!(/^\s*image\s+"[^"]+"\s+\([^)]+:[^)]+\);\s+request\b/i.test(line)
      && /\bimage\/(?:png|jpeg|jpg|webp)\b/i.test(line)
      && /[\\/]\.dsh[\\/]/i.test(line)))
    .join('\n').trim();
}
function singleTurn(data,caption){
  return !data.tools?.length&&data.messages.filter(m=>m.role==='user').length===1&&
    !data.messages.some(m=>m.role==='assistant')&&/^(?:【盲测】)?$/.test(caption);
}
async function prepare(data,signal,until=Date.now()+105000,check) {
  const hit=imageTurn(data);
  if(!hit)return {data};
  if(hit.imgs.length!==1)return {notice:'请把同一道题的题干、代码和选项放在一张图片中，每次发送一张。'};
  const img=hit.imgs[0],url=img.image_url?.url??img.image_url??img.url;
  const startTime=Date.now();
  try{
    const content=imageCaption(hit.m.content);
    let text,ocr,photo;
    if(Vision.enabled){
      // Validate locally and re-encode the bytes. The backend receives no file path or external link.
      const b=decode(url);
      const inline='data:image/'+(b[0]===137?'png':'jpeg')+';base64,'+b.toString('base64');
      let extra;
      if(check&&singleTurn(data,content)&&process.env?.GPU_STUDY_IMAGE_PROOF!=='0'){
        const os=require('node:os');
        const parallel=os.freemem()>=1536*1024*1024&&(os.availableParallelism?.()??1)>=4;
        const serial=process.platform==='darwin'&&process.argv.includes('--mac-cpu');
        extra={check,serial,other:parallel||serial?(url,s)=>recognize(url,s,alternate):null};
      }
      ({text,ocr,photo}=await Vision.read(inline,recognize,signal,until,extra));
    }else{
      const rec=await recognize(url,signal);
      text=Vision.protect(rec.text);
      ocr={ms:Date.now()-startTime,confidence:rec.confidence};
    }
    const replacement={role:'user',content:(content?content+'\n':'')+text};
    return {data:{...data,messages:data.messages.map(m=>m===hit.m?replacement:m)},ocr,photo};
  }catch{
    signal.throwIfAborted();
    return {notice:'未能在本机识别题图。请直接粘贴一张清晰的 PNG 或 JPG，保留完整题干和选项。'};
  }
}
module.exports={prepare,recognize,decode,clean,close,imageCaption,singleTurn};
