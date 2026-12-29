'use strict';
// Read-only checks on this image. No question numbers, lookup, model prompts or past turns.
const {build}=require('./question.cjs');
const {notation}=require('./paper.cjs');
const {sections}=require('./vision.cjs');
const {maxQuestion}=require('./settings.cjs');
const unsafe=/【(?:不清|图示)】|〔(?:材料|盲测|复核|查题|快答|检索|真题参考|作答要求|独立)〕|看不清|无法辨认|如图|图中|下图|见图|上图|图示|如表|下表|如右图|如左图|如上图|箭头所指|见附图|示意图|如右表|依据图|as shown|figure\s*\d|diagram below|<[/]?(?:tool_call|think|function)\b|题图文字/i;
function canon(s){
 return notation(s).replace(/(\d)\s+(?=\d)/g,'$1¦').replace(/−/g,'-')
  .replace(/(?<=\d)[xX](?=\d)/g,'×').replace(/[–—]/g,'-')
  .replace(/(?<!\d)[，、]/g,',').replace(/\s+/g,'');
}
function view(text){
 if(!text||text.length>maxQuestion-320||unsafe.test(text))return null;
 const q=sections(text),t=build(q);
 if(t.broken||t.negative||t.mode==='unknown'||t.keys.length<3||t.keys.length>6||!t.prompt.trim()||
    /〔(?:公共条件|公共题干|本题)〕/.test(q)||/【(?:公共条件|本题)】/.test(q)&&!t.common)return null;
 const opts=t.keys.map(k=>canon(t.opts[k]));
 if(new Set(opts).size!==opts.length||opts.some(x=>!x))return null;
 return {q,t,opts,common:canon(t.common),prompt:canon(t.prompt)};
}
function evidence(v,preview){
 if(!v)return null;
 const c=preview(v.q),a=c?.answer;
 if(!a?.choice||!a.kind||!a.reply||c.conflict||c.blocked||
   !/^[A-F]+$/.test(a.choice)||![...a.choice].every(k=>v.t.keys.includes(k))||
   (v.t.mode==='single'?a.choice.length!==1:!c.enumerated))return null;
 return a;
}
function compatible(a,b){
 return b&&a.t.keys.join('')===b.t.keys.join('')&&a.t.mode===b.t.mode&&
  !!a.t.common===!!b.t.common;
}
function sameProof(a,b,proof,preview,strict){
 if(!compatible(a,b)||!a.opts.every((x,i)=>x===b.opts[i])||a.prompt!==b.prompt)return false;
 if(a.common!==b.common){
  if(strict||!a.common||!b.common)return false;
  // Limit approximate comparisons to OCR spelling errors in two known
  // technical nouns. Never modify an operand or the input to a solver.
  const spelling=s=>s.replace(/重[笃到释雪私才去](?=的|开始|为止|位置|时|次数)/g,'重叠').replace(/寡存器/g,'寄存器');
  if(spelling(a.common)!==spelling(b.common))return false;
 }
 const other=evidence(b,preview);
 return other&&proof.kind===other.kind&&proof.choice===other.choice&&proof.reply===other.reply;
}
function check(preview,visual,first,second){
 const valid=(o,min)=>o?.text&&Number.isFinite(o.confidence)&&o.confidence>=min&&o.confidence<=100;
 const quick=!visual;
 if(!valid(first,quick?88:80)||quick&&!valid(second,88))return null;
 const a=view(visual||first.text),proof=evidence(a,preview);
 if(!a)return null;
 const peers=quick?[view(second.text)]:[view(first.text),valid(second,80)?view(second.text):null];
 if(!proof){
  // With no proof the model still has to see this exact image. Only skip
  // its verbatim transcription for a complete matching question.
  if(quick&&compatible(a,peers[0])&&/[?？]/.test(a.t.prompt)&&
    canon(a.q)===canon(peers[0].q))return {gate:'ocr-review'};
  return null;
 }
 if(peers.some(b=>sameProof(a,b,proof,preview,quick)))
  return {gate:quick?'ocr-pair':'paired-proof',choice:proof.choice,kind:proof.kind};
 if(quick)return null;
 // An unlabelled question may still have a complete solver. Never use a
 // disputed set of fields until a fresh image-only transcription confirms it.
 if(!peers.some(b=>compatible(a,b)))return null;
 if(a.t.mode==='multi'&&a.t.family!=='multiple')return null;
 // A missing PC annotation can change the graph even when other labels line up.
 if(/(?:后支配|重汇聚|收敛点|reconvergen|post.?dominator)/i.test(a.t.prompt))return null;
 return {gate:'implicit'};
}
module.exports={check};