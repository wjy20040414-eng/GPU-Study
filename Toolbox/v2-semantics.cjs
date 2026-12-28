'use strict';
// Independent option evaluation. Keep case in code, even when normalizing prose.
const domains = ['./v2-semantics-ascend.cjs','./v2-semantics-cuda.cjs','./v2-semantics-parallel.cjs'].map(s=>require(s));
const clean = s=>String(s).normalize('NFKC').replace(/[−–]/g,'-').replace(/\s+/gu,'').replace(/[;。.]$/u,'');
function solve(t){
  if(!t||t.broken||!t.keys||t.keys.length<2||t.family==='number'||t.family==='mask')return null;
  const q=clean(t.prompt||t.stem).replace(/^【[^】]*选[^】]*】/,'');
  if(!q||/不正确的?除外|平方|立方|不可确定|均不成立|哪项.*除外|不错误/.test(q))return null;
  const neg=/不正确|错误(?:的?是|的?[?。]|$)|不符合|不属于|不适合|不匹配|不成立|不合理|不恰当|不支持|不应选|哪[^?]{0,6}(?:不是|不能|不可以|无法)/.test(q.split(/[。;]/).at(-1)||q)
    ||/\b(?:incorrect|false|except|not\s+(?:a\s+)?(?:valid|true|correct|appropriate))\b/i.test(t.prompt||t.stem);
  if(t.negative&&!neg&&/哪.*不|非以下|并非|不恰当|不建议|不需要|不利于|不能|未能|不包括|\bnot\b/i.test(q))return null;
  const options=t.keys.map(k=>clean(t.opts[k]));
  if(options.some(s=>!s||/以上|上述|都不|全选|均正确|都正确/.test(s)))return null;
  // Partial evidence is permitted only for a positive single-choice role lookup.
  function rule(kind,reason,judge,unique=false) {
    const results=options.map(s=>judge(s));
    if(results.some(r=>typeof r!=='boolean')&&(!unique||neg||t.mode!=='single'))return null;
    const choice=t.keys.filter((_,i)=>results[i]===!neg).join('');
    if(!choice||(t.mode==='single'&&choice.length!==1))return null;
    return {kind,choice,explanation:reason+(neg?' 题目要求选择不符合该条件的项。':'')};
  }
  const facts=(kind,reason,yes,no,unique=false)=>rule(kind,reason,s=>{
    const a=yes.test(s),b=no.test(s);
    return a===b?null:a;
  },unique);
  // A named entity is decisive only if no other option embeds the same
  // entity in an unchecked qualifier or call.
  function name(kind,reason,target){
    const names=Array.isArray(target)?target:[target];
    if(options.some(o=>!names.includes(o)&&!names.includes(o.replace(/\(\)$/,''))&&
        names.some(s=>o.includes(s)&&!/^[\w:]+(?:\(\))?$/.test(o))))return null;
    return rule(kind,reason,s=>names.includes(s)||names.includes(s.replace(/\(\)$/,''))?true:
        /^[\w:/#-]+(?:\(\))?$/.test(s)?false:null,true);
  }
  function call(kind,reason,fn,args,commute=false){
    return rule(kind,reason,s=>{
      const m=s.match(/^([\w.<>:-]+)\(([^()]*)\)$/);
      if(!m)return null;
      if(m[1]!==fn)return false;
      const values=m[2]?m[2].split(','):[];
      if(values.length!==args.length)return false;
      const matches=a=>a.every((v,i)=>v==null||v===values[i]);
      return matches(args)||(commute&&matches([args[0],args[2],args[1],...args.slice(3)]));
    });
  }
  const context={q,prompt:t.prompt||t.stem,options,rule,name,call,facts};
  const answers=domains.map(d=>d(context)).filter(Boolean);
  return answers.length&&answers.every(v=>v.choice===answers[0].choice)?answers[0]:null;
}
module.exports={solve};
