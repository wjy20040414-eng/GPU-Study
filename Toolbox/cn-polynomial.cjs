'use strict';
// Tiny, bounded rational-polynomial grammar for symbolic choices. No code execution.
const unit=new Map([['',1]]);
function add(a,b,scale=1) {
 const z=new Map(a);
 for(const [key,n] of b){
   const k=(z.get(key)||0)+scale*n;
   if(!Number.isSafeInteger(k))throw RangeError();
   if(k)z.set(key,k);else z.delete(key);
 }
 if(z.size>64)throw RangeError();
 return z;
}
function mul(a,b){
 let z=new Map();
 for(const [x,n] of a)for(const [y,m] of b){
   const vars=(x+' '+y).trim().split(/\s+/).sort();
   if(vars.length>10)throw RangeError();
   z=add(z,new Map([[vars.join(' '),n*m]]));
 }
 return z;
}
function parse(raw){
 const s=raw.replace(/\s+/g,'').replace(/(?:×|÷)/g,c=>c==='×'?'*':'/');
 if(!s||s.length>110)return null;
 const ts=s.match(/\d+|[a-z_][\w.]*|[()+*/-]/g)||[];
 if(ts.join('')!==s||ts.length>64)return null;
 let i=0;
 function atom(){
   const t=ts[i++];
   if(t==='('){const a=sum();if(ts[i++]!==')')throw SyntaxError();return a}
   if(!t||!(/^[a-z_\d]/.test(t)))throw SyntaxError();
   if(/^\d/.test(t))return [+t?new Map([['',+t]]):new Map(),unit];
   return [new Map([[t,1]]),unit];
 }
 function product(){
   let [n,d]=atom();
   while(['*','/'].includes(ts[i])){
     const div=ts[i++]==='/';
     let [a,b]=atom();
     if(div)[a,b]=[b,a];
     if(!b.size)throw RangeError();
     n=mul(n,a);d=mul(d,b);
   }
   return [n,d];
 }
 function sum(){
   let [n,d]=product();
   while(['+','-'].includes(ts[i])){
     const sign=ts[i++]==='+'?1:-1;
     const [a,b]=product();
     n=add(mul(n,b),mul(a,d),sign);d=mul(d,b);
   }
   return [n,d];
 }
 const value=sum();
 return i===ts.length?value:null;
}
function same(s,t){
 try{
   const a=parse(s),b=parse(t);
   if(!a||!b)return false;
   return !add(mul(a[0],b[1]),mul(a[1],b[0]),-1).size;
 }catch{return false}
}
module.exports={same};
