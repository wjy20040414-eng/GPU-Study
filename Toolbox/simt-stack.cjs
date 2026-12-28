'use strict';
// A bounded interpreter for teaching examples. Inputs are tokens, never JavaScript.
// A mask is a set of lane IDs, not a 32-bit integer. Each statement runs once per
// active path. Block completion merges only lanes still eligible to continue.
const invalid=()=>{throw new Error('Unsupported SIMT notation');};
const guard=v=>{if(!v)invalid();};
const prec={'||':1,'&&':2,'|':3,'^':4,'&':5,'==':6,'!=':6,'<':7,'<=':7,'>':7,'>=':7,'<<':8,'>>':8,'+':9,'-':9,'*':10,'/':10,'%':10};
const operations={
 '+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>Math.trunc(a/b),'%':(a,b)=>a%b,
 '<':(a,b)=>+(a<b),'<=':(a,b)=>+(a<=b),'>':(a,b)=>+(a>b),'>=':(a,b)=>+(a>=b),
 '==':(a,b)=>+(a===b),'!=':(a,b)=>+(a!==b),'&':(a,b)=>a&b,'|':(a,b)=>a|b,'^':(a,b)=>a^b,
 '<<':(a,b)=>{guard(a>=0&&b>=0&&b<=30);return a*2**b;},
 '>>':(a,b)=>{guard(a>=0&&b>=0&&b<=30);return a>>b;}
};
function safe(n){guard(Number.isSafeInteger(n)&&Math.abs(n)<=2147483647);return n;}
function tokens(text){
  const source=text.replace(/threadIdx\.x/g,'tid').replaceAll('≤','<=').replaceAll('≥','>=').replaceAll('≠','!=')
    .replace(/且|并且/g,'&&').replaceAll('或','||');
  const rx=/\s+|0x[\da-f]+|\d+|[a-zA-Z_]\w*|==|!=|<=|>=|<<|>>|&&|\|\||\+\+|--|\+=|-=|[(){};:+\-*/%!<>=&|^]/iy;
  let at=0,out=[];
  while(at<source.length){
    const m=rx.exec(source);guard(m&&out.length<650);
    if(m[0].trim())out.push(m[0]);at=rx.lastIndex;
  }
  return out;
}
function compile(source,names){
  const ts=tokens(source),defined=new Set(['lane','tid',...names]),labels=new Set();
  let pos=0;
  const peek=()=>ts[pos],take=()=>ts[pos++],eat=t=>peek()===t&&(pos++,true);
  const expect=t=>guard(eat(t));
  const identifier=t=>/^[a-z_]\w{0,24}$/i.test(t||'');
  function expr(level=1,depth=0){
    guard(depth<=22);
    const term=take();
    let fn;
    if(term==='('){fn=expr(1,depth+1);expect(')');}
    else if(['!','-','+'].includes(term)){
      const sub=expr(11,depth+1);
      fn=env=>term==='!'?+(!sub(env)):term==='-'?-sub(env):sub(env);
    }else if(/^(?:0x[0-9a-f]+|\d+)$/i.test(term)){
      const n=safe(Number(term));fn=()=>n;
    }else{
      guard(defined.has(term));fn=env=>safe(env[term]);
    }
    while(Object.hasOwn(prec,peek())&&prec[peek()]>=level){
      const op=take(),lhs=fn,rhs=expr(prec[op]+1,depth+1);
      fn=env=>op==='&&'?+(!!lhs(env)&&!!rhs(env)):op==='||'?+(!!lhs(env)||!!rhs(env)):safe(operations[op](lhs(env),rhs(env)));
    }
    return fn;
  }
  function block(depth,loop){
    guard(depth<13);
    const result=[];
    while(pos<ts.length&&peek()!=='}'){
      const pc=ts[pos+1]===':'?take():null;
      if(pc){guard(!labels.has(pc)&&/^\w+$/.test(pc));labels.add(pc);expect(':');}
      const op=take();
      if(op==='if'){
        expect('(');const test=expr();expect(')');expect('{');const yes=block(depth+1,loop);expect('}');
        let no=[];
        if(eat('else')){expect('{');no=block(depth+1,loop);expect('}');}
        result.push({pc,op,test,yes,no});
      }else if(op==='for'){
        expect('(');eat('int');const name=take();
        guard(identifier(name)&&!defined.has(name));expect('=');const init=expr();expect(';');
        defined.add(name);const test=expr();expect(';');
        let step;
        if(eat('++')){expect(name);step=1;}
        else if(eat('--')){expect(name);step=-1;}
        else{expect(name);const operator=take();
          if(operator==='++'||operator==='--')step=operator==='++'?1:-1;
          else{guard(operator==='+='||operator==='-=');step=(operator==='+='?1:-1)*Number(take());guard(Number.isInteger(step)&&step!==0);}
        }
        expect(')');expect('{');const body=block(depth+1,true);expect('}');defined.delete(name);
        result.push({pc,op,test,init,step,name,body});
      }else{
        guard(['op','nop','work','return','continue','break'].includes(op));
        if(op==='continue'||op==='break')guard(loop);
        if(['op','work','nop'].includes(op)&&eat('('))expect(')');
        expect(';');result.push({pc,op});
      }
    }
    return result;
  }
  const ast=block(0,false);guard(pos===ts.length&&ast.length);
  return ast;
}
function simulate(source,lanes,constants={},offset=0){
  guard(lanes.length>0&&lanes.length<=128&&source.length<=3500);
  const ast=compile(source,Object.keys(constants)),env=new Map(lanes.map(l=>[l,{...constants,lane:l,tid:l+offset}]));
  const events=[],split=new Set();let fuel=60000,maxStack=0,divergences=0;
  function event(node,active,depth){
    guard(events.length<2048&&(fuel-=active.length+1)>0);
    const e={pc:node.pc,op:node.op,active:active.slice(),depth};
    maxStack=Math.max(maxStack,depth);events.push(e);return e;
  }
  function partition(node,active,e){
    const yes=[],no=[];
    for(const l of active)(node.test(env.get(l))?yes:no).push(l);
    Object.assign(e,{yes,no});
    if(yes.length&&no.length){split.add(node);divergences++;}
    return [yes,no];
  }
  // The continuation has a reconvergence marker. While the true branch runs,
  // a divergent false branch is also pending. All child results are unioned.
  function run(code,initial,depth){
    let active=initial;const br=[],cont=[];
    for(const n of code){
      if(!active.length)break;
      if(n.op==='for'){
        for(const l of active)env.get(l)[n.name]=n.init(env.get(l));
        let running=active,exited=[],iter=0;
        while(running.length){
          guard(++iter<=256);
          const d=depth+Number(exited.length>0),e=event(n,running,d);
          const [yes,no]=partition(n,running,e);exited.push(...no);
          if(!yes.length)break;
          const rr=run(n.body,yes,depth+Number(exited.length>0));
          exited.push(...rr.br);running=rr.active.concat(rr.cont);
          for(const l of running)env.get(l)[n.name]=safe(env.get(l)[n.name]+n.step);
        }
        active=exited;
        continue;
      }
      const e=event(n,active,depth);
      if(n.op==='if'){
        const [yes,no]=partition(n,active,e);
        const extra=yes.length&&no.length?1:0;
        maxStack=Math.max(maxStack,depth+2*extra);
        const t=run(n.yes,yes,depth+2*extra),f=run(n.no,no,depth+extra);
        active=t.active.concat(f.active);br.push(...t.br,...f.br);cont.push(...t.cont,...f.cont);
      }else if(n.op==='return')active=[];
      else if(n.op==='continue'){cont.push(...active);active=[];}
      else if(n.op==='break'){br.push(...active);active=[];}
    }
    return {active,br,cont};
  }
  run(ast,lanes,0);
  return {events,maxStack,divergences,splitPCs:split.size};
}
module.exports={simulate};
