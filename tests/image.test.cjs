'use strict';
// Offline test. Optionally pass any known single PNG with Latin text as argv[2].
const {strict: assert} = require('node:assert');
const fs = require('node:fs');
const { prepare, clean, close, decode, imageCaption } = require('../Toolbox/ocr/read.cjs');
const { parse } = require('../Toolbox/messages.cjs');
const signal = AbortSignal.timeout(30000);
const u=content=>({role:'user',content}),a=content=>({role:'assistant',content});
const img=url=>({type:'image_url',image_url:{url}});
const meta=[u('<system-reminder>ignore</system-reminder>'),u('workspace'),u('date')];
const data=messages=>({messages, tools:[{type:'function'}]});
async function test() {
  const invalid=img('file:///never-open.png');
  for(const url of ['file:///C:/test.png','http://127.0.0.1/','https://example.org/sample.png','data:image/svg+xml;base64,AAAA']){
    assert.throws(()=>decode(url));
  }
  const bad=await prepare(data([u('old'),a('ok'),u([invalid]),...meta]), signal);
  assert.ok(bad.notice);
  assert.ok((await prepare(data([u([invalid,invalid]),...meta]),signal)).notice);
  const next=await prepare(data([u([invalid]),a('ok'),u('another question'),...meta]),signal);
  assert.equal(parse(next.data).raw,'another question');
  assert.equal(clean('An\nB.v\nC. c\nD. d'),'A. n\nB. v\nC. c\nD. d');
  assert.equal(clean('A. O\nB. 1\nC. 2\nD. 3'),'A. 0\nB. 1\nC. 2\nD. 3');
  assert.equal(clean('A. l\nB. 9\nC. 32\nD. 1,000'),'A. 1\nB. 9\nC. 32\nD. 1,000');
  assert.equal(clean('A. "7*4"\nB. 9*6°\nC. "5+7\nD. 0'),'A. 7*4\nB. 9*6\nC. 5+7\nD. 0');
  for (const s of ['int O = l;','A. l\nB. O\nC. i\nD. x','A. 0\nB. O\nC. 2','A. 30°\nB. 60°\nC. 90°'])
    assert.equal(clean(s),s);
  assert.equal(clean('64 pixels in they or vertical direction'),'64 pixels in the y or vertical direction');
  const metaLine='Image "x.png" (attachment:abc); request #1. Local file: "C:\\test\\.dsh\\sessions\\x" (123, image/png).';
  const caption=text=>({type:'text',text});
  assert.equal(imageCaption([caption(metaLine),caption('Warp size is 16.')]),'Warp size is 16.');
  assert.equal(imageCaption([caption('count threads\n'+metaLine+'\ninclude padding')]),'count threads\ninclude padding');
  assert.equal(imageCaption([caption('Image "X" (width:64); request the total.')]),'Image "X" (width:64); request the total.');
  if(process.argv[2]){
    const b=fs.readFileSync(process.argv[2]);
    const one=img('data:image/png;base64,'+b.toString('base64'));
    const req=data([u([one]),...meta]);
    const r=await prepare(req,signal);
    assert.ok(r.ocr);
    const text=parse(r.data).raw;
    assert.ok(text.length>10&&!text.includes('workspace')&&!text.includes('base64'));
    const withInfo=await prepare(data([u([caption(metaLine),one]),...meta]),signal);
    assert.equal(parse(withInfo.data).raw,text);
    const rr=await prepare(data([...req.messages,a('ok'),u('复核'),...meta]),signal);
    assert.equal(parse(rr.data).raw,text);
    assert.equal(parse(rr.data).review,true);
    console.log('OCR',r.ocr.confidence,text.length);
  }
  console.log('PASS inline images, blocked links, turn separation and review');
}
test().finally(close).catch(e=>{console.error(e);process.exitCode=1;});
