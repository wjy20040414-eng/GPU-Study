'use strict';
const { maxQuestion } = require('./settings.cjs');

function text(value) {
  if (Array.isArray(value))
    return value
      .filter((v) => v?.type === 'text' || v?.type === 'input_text')
      .map((v) => v.text || '')
      .join('\n')
      .trim();
  return typeof value === 'string' ? value.trim() : '';
}
function normalize(q) {
  return String(q).replace(/[\u200B-\u200D\uFEFF]/g,'').trim();
}
// Only explicitly labelled material may be reused. No state across requests.
function splitTurns(messages) {
  const turns = [];
  let group = [];
  for (const m of messages) {
    if (m?.role === 'assistant') {
      if (group.length) turns.push(group);
      group = [];
    } else if (m?.role === 'user') {
      // Keep an empty slot for image-only input so we cannot answer the previous question again.
      group.push(text(m.content));
    }
  }
  if (group.length) turns.push(group);
  return turns;
}
function stripNotes(group, injected) {
  if (!group?.length || (injected && !group[0])) return '';
  const real = group.filter(
    (t) =>
      !/^<(?:system[-_]reminder|system[-_]instruction|environment[-_]context|environment|ide[-_]context|workspace[-_]context|user[-_]instructions|app[-_]context|dsh[-_]context)(?:\s|>)/i.test(
        t,
      ),
  );
  if (!real.length) return '';
  // DSH attaches metadata *after* the real question for tool-enabled requests.
  const msg = injected && group.length >= 3 ? real[0] : real.at(-1);
  const envelope = msg.match(/^GPUT?\d+｜GPU架构与编程\s*\n([\s\S]*?)\n【作答要求】/);
  return (envelope ? envelope[1] : msg).trim();
}
function parse(data) {
  if (!Array.isArray(data?.messages)) throw Error('missing messages');
  const turns = splitTurns(data.messages),
    injected = !!data.tools?.length;
  let q = stripNotes(turns.at(-1), injected);
  // Background title requests must not trigger inference or execute a calculation.
  if (
    !injected && !data.currentPhoto &&
    /(?:generate|write|create|provide|summarize).{0,65}\b(?:session |chat |conversation )?title\b|(?:为|给|生成|概括).{0,28}(?:标题|会话命名)/i.test(
      q.slice(0, 340),
    )
  )
    return { title: 'GPU 课件问答' };
  const reviewPrefix = /^(?:【复核】|复核(?:[：:\s]|$))/;
  const clear = /^(?:清空材料|清除材料|【清空材料】)[。!！]?$/;
  const material = /^(?:【材料】|【公共题干】|公共题干[：:]|材料[：:])/;
  const search = /^(?:【检索】|检索(?:[：:\s]|$))/;
  let review=false,fast=false,expanded=false,blind=require('./settings.cjs').blind;
  function controls(line) {
    return line.replace(/^(?:【(?:盲测|真题参考|快答)】\s*)+/,flags=>{
      blind ||= flags.includes('【盲测】');
      expanded ||= flags.includes('【真题参考】');
      fast ||= flags.includes('【快答】');
      return '';
    }).trim();
  }
  q=controls(q);
  let idx = turns.length - 1;
  if (reviewPrefix.test(q)) {
    review=true;
    while (idx>=0 && reviewPrefix.test(q)) {
      q=controls(q.replace(reviewPrefix,'').trim());
      if (q || --idx<0) break;
      q=controls(stripNotes(turns[idx],injected));
    }
  }
  if(blind)expanded=false;
  if(review)fast=false;
  if (!q) return { notice:'请提交完整题干和选项。复核截图时请在原会话内直接发送“复核”。' };
  if (clear.test(q)) return { notice:'公共材料已清空。后续题目将独立处理。' };
  const past=/^(?:【查题】|查题(?:[：:\s]|$))/;
  if (past.test(q)) return blind ? {notice:'盲测已关闭查题。'} : {papers:q.replace(past,'').trim().slice(0,500)};
  if (/^(?:使用帮助|答题帮助|帮助|\/help)$/i.test(q)) return {notice:[
    '**GPU 离线助手**',
    blind?'当前已关闭查题和历年题参考。':'每题先独立作答，有相似历年题时在下方列出处。“【真题参考】”加题目放宽查找范围。“【盲测】”加题目关闭该题的查题与参考。',
    '直接粘贴文字或一张完整截图。选项尽量每行一个，保留原题的单选、多选或否定词。',
    '【材料】加公共题干或代码。收到确认后在同一会话逐题提问。“清空材料”结束，“【独立】”只跳过一次。',
    '多选题默认逐项复查，首行保留初选，分歧另列。赶时间可加【快答】。发送“复核”可重审上一题，“检索 TQue”只看课件和模板。',
    '控制流图可随题图发送，箭头不清时可补充 S→A、S→B、A→E、B→E。掩码题请写明束宽、初始活跃线程和 lane 0 在左还是在右，代码中的 PC 可以写成 B: op;。',
    '数组题请写明下标起点。卷积还要写明填充模式和是否翻转卷积核。',
    '“查题 关键词”找历年题和练习。“查题 f25-29”看指定题及讲评。S001 到 S100 为简单卷，T001 到 T300 为困难卷。'
  ].join('\n\n')};
  if (search.test(q)) {
    const term = q.replace(search,'').trim();
    return term ? { search:term.slice(0,500) } : { notice:'输入“检索 关键词”，例如“检索 TQue 双缓冲”。' };
  }
  // Old images arrive as binary attachments on the next turn. Require a text
  // copy for shared material. A photo and its question can still be submitted together.
  const hasImage = (i) => {
    let turn = 0, inGroup = false;
    for (const m of data.messages) {
      if (m?.role==='assistant' && inGroup) { turn++; inGroup=false; }
      if (m?.role!=='user') continue;
      inGroup=true;
      if (turn===i && Array.isArray(m.content) &&
        m.content.some(p=>['input_image','image_url','image'].includes(p?.type))) return true;
    }
    return false;
  };
  const solo = /^(?:【独立】|独立题[：:])/;
  const independent = solo.test(q);
  q=controls(q.replace(solo,'').trim());
  let base='', linked=false;
  if (material.test(q)) {
    const content = q.replace(material,'').trim();
    const split = content.indexOf('【本题】');
    base = (split<0 ? content : content.slice(0,split)).trim();
    if (!base || base.length>5500) return { notice:'请在【材料】后提供 1 到 5500 个字符的公共代码或条件。' };
    if (split<0) return { notice:data.currentPhoto ?
      '截图可与本题一起识别。跨题复用时请复制下方识别结果，修正后作为一条纯文字材料重新发送。\n\n【材料】\n'+base :
      '已收到公共材料（'+base.length+' 字）。请在同一会话逐题发送，看到“已引用材料”才表示本题用了这段内容。发送“清空材料”结束。' };
    q=controls(content.slice(split+'【本题】'.length).trim());
  } else if (!independent) {
    for (let i=idx-1;i>=0;--i) {
      const prev=stripNotes(turns[i],injected);
      if (clear.test(prev)) break;
      if (!material.test(prev)) continue;
      if (hasImage(i)) return {notice:'上一段材料含图片。请重发纯文本【材料】，或用【独立】加完整题目跳过该材料。'};
      base=prev.replace(material,'').split('【本题】')[0].trim();
      if (!base || base.length>5500) return {notice:'公共材料缺失或过长。请重新发送【材料】或先清空材料。'};
      linked=true;
      break;
    }
  }
  if (!q) return { notice:'请写出本题要问的内容。' };
  if(blind)expanded=false;
  if(review)fast=false;
  const raw=base ? '【公共条件】\n'+base+'\n【本题】\n'+q.replace(/^【本题】/,'') : q;
  if (raw.length>maxQuestion) return {notice:'材料和本题合计超过 '+maxQuestion+' 字符。请删去无关代码或发送“清空材料”。'};
  return {query:normalize(raw),raw,review,linked,shared:!!base,blind,expanded,fast};
}
function present(reply, capped) {
  const raw = String(reply || '').trim();
  if (!raw || /^(?:<tool_call>|<function=)/i.test(raw))
    return '本机模型未给出有效结论。请核对条件，重新发送完整题目。';
  const s = raw.replace(/\*|\x60/g, '');
  const head = s.match(/^\s*([A-F])(?:$|[.\s。:：])/);
  const last = [
    ...s.matchAll(
      /(?:^|\n)\s*(?:(?:修正|最终(?:答案|结论)|更正|正确答案|答案)\s*[:：]\s*)?([A-F])(?=\s*$|[.。:：]\s+|\s*\n)/gm,
    ),
  ].at(-1);
  const notes = [];
  if (head && last && last.index > 0 && last[1] !== head[1])
    notes.push('首行选 ' + head[1] + '，后文另列了 ' + last[1] + '。请核对两处依据。');
  if (capped) notes.push('本次生成达到上限，回复可能不完整。');
  return notes.length ? '**注意**　' + notes.join(' ') + '\n\n' + raw : raw;
}
module.exports = { parse, normalize, present };
