'use strict';
// Utilities for quantitative course problems. Option values are parsed, never executed.
const {Engine}=require('./formulas.cjs');
const normalized=s=>s.normalize('NFKC').toLowerCase().replace(/[×✕]/g,'x')
  .replace(/(?<=\d),(?=\d{3}(?!\d))/g,'').replace(/[−–]/g,'-')
  .replace(/\x60/g,'').replace(/(?<=[\u3400-\u9fff])\s+|\s+(?=[\u3400-\u9fff])/g,'').trim();
function input(x){
 const s=normalized(x.stem);
 const fields=s.replace(/(?:请选择所有|若所列选项).*?。/g,'').split(/[?。]/).filter(Boolean);
 const active=[...s.matchAll(/[^。?]+\?/g)].map(v=>v[0].slice(0,-1)).slice(-2);
 const question=[...new Set([...active,...fields.slice(-2)])].join('。');
 return {...x,s,question,pairs:Object.entries(x.options).map(([k,v])=>[k,normalized(v)])};
}
const num=(s,re)=>{const v=s.match(re);return v?Number(v[1]):undefined};
const positive=(...xs)=>xs.every(x=>Number.isSafeInteger(x)&&x>0);
function result(kind,choice,value,why){
 return {kind,choice,value:String(value),why,unit:'',reply:(choice||String(value))+'\n'+
   (choice&&value!==''?value+'。':'')+why};
}
function select(x,kind,pred,why,multi=x.multi){
 const h=x.pairs.filter(([,v])=>pred(v)).map(([k])=>k);
 if(!h.length||(!multi&&h.length>1)||x.mode==='single'&&h.length>1)return null;
 return result(kind,h.join(''),'',why);
}
function exact(x,kind,value,why){
 if(x.pairs.length&&!/选项.{0,10}(?:不匹配|不符|没有)|无匹配|直接写|直接给出|选项不完整/.test(x.s))return null;
 return result(kind,'',value,why);
}
function scalar(v){
 let t=v.replace(/^(?:原(?:来|用量|流量)?的|每块|每个线程块|原用量的)/,'').replace(/个(?=线程|元素|块)/g,'').replace(/(?:个)?(?:元素|像素|周期|路)$/,'');
 const eq=t.split('=');
 if(eq.length>2)return NaN;
 const n=Engine.numeric(eq[0]);
 if(eq.length===2&&Math.abs(n-Engine.numeric(eq[1]))>1e-7)return NaN;
 return n;
}
function calc(x,kind,n,why,unit='',round=false){
 if(!Number.isFinite(n)||n<0||n>Number.MAX_SAFE_INTEGER)return null;
 const value=String(+n.toFixed(6))+unit;
 if(!x.pairs.length)return exact(x,kind,value,why);
 const matches=[],rounded=[];
 for(const [key,raw] of x.pairs){
   let v=raw;
   const tag=v.match(/(gib\/s|gb\/s|gbyte\/s|gbps|kb|kib|mib|字节|bytes?|b|%)$/);
   const u=tag?.[1]||'';
   if(u){
     if(!unit)return null;
     if((unit==='B'||unit==='KiB')&&/^(?:bytes?|字节|b|kib|mib)$/.test(u)){
       if(u==='kib'||u==='mib')v='('+v.slice(0,-u.length)+')*'+(u==='kib'?1024:1048576);
       if(unit==='KiB')v='('+v.replace(/(?:字节|bytes?|b)$/,'')+')/1024';
     }else if(unit.toLowerCase()!==u)return null;
   }
   let m=scalar(v);
   if(!Number.isFinite(m))return null;
   if(unit==='%'&&!u&&m<=1)m*=100;
   if(Math.abs(m-n)<=1e-8*Math.max(n,1))matches.push(key);
   else if(round&&Number.isInteger(m)&&Math.round(n)===m)rounded.push(key);
 }
 if(!matches.length)matches.push(...rounded);
 if(!matches.length)return exact(x,kind,value,why);
 if(matches.length!==1)return null;
 return result(kind,matches[0],value,why);
}
module.exports={input,normalized,num,positive,result,select,exact,calc,scalar};
