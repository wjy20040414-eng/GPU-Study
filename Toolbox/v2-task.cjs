'use strict';
// Interpret quantities before stripping compatibility typography. Do not change source code or quoted options.
function canonical(s){
 return require('./paper.cjs').notation(s).replace(/[−–]/g,'-')
  .replace(/(?<![\w.])(\d{1,3}(?:[ \u202f]\d{3})+)(?!\d)/g,n=>n.replace(/ /g,''));
}
function profile(p){
 const prose=canonical(p.prompt).replace(/^\s*【(?:单选|多选|不定项|填空|大题|编程)】/,'').trim();
 const sentences=prose.split(/[。；;!?？\n]+/).map(x=>x.trim()).filter(Boolean);
 const query=/哪|什么|多少|几|求|计算|最[少多小大短长]|占比|多久|何时|总时间|_{3,}|how |what |which |compute |find /i;
 const explicit=prose.match(/[^。;!?\n]+(?=\?)/g);
 const sentence=explicit?.at(-1)||sentences.filter(x=>query.test(x)).at(-1)||sentences.at(-1)||'';
 const tail=sentence.split(/[,，]/);
 const target=tail.filter(x=>query.test(x)).at(-1)||tail.at(-1)||'';
 return {target:target.trim().slice(-320),longForm:/^【(?:大题|编程)】|^CANN\s*编程题/.test(p.prompt)||(!p.keys.length&&/分别求|依次给出|并说明|指出.*(?:原因|竞态)|补全.*代码/.test(prose)),
   blank:/^【填空】/.test(p.prompt)&&(prose.match(/_{3,}/g)||[]).length===1};
}
// Keep code-completion obligations separate from arithmetic tool requests.
function codeMode(p,raw=p.raw||p.prompt){
 if(p.keys.length||p.broken||!profile(p).longForm)return '';
 if(/①[\s\S]*②/.test(raw)&&/函数|成员|API|方法名|补全|语法/.test(p.prompt))return 'names';
 if(/(?:补全|编写|完成|实现|写出|给出).{0,22}(?:核函数|kernel|设备端代码|内核)|(?:write|implement|complete).{0,24}kernel/i.test(p.prompt))return 'kernel';
 return '';
}
// A capped response can end in the middle of a repeated declaration.
// Detect multiple copies of the same initialization on a short cycle, preserving all earlier lines.
function repeatedInit(raw){
 const lines=raw.split('\n'),code=lines.map(s=>s.trim());
 for(let i=0;i<lines.length;i++){
  if(!/\.InitBuffer\s*\(/.test(code[i]))continue;
  for(let step=1;step<=12&&i+4*step<=lines.length;step++){
   let j=step;
   while(j<4*step&&code[i+j]===code[i+j%step])j++;
   if(j===4*step)return lines.slice(0,i+step).join('\n');
  }
 }
 return null;
}
module.exports={canonical,profile,codeMode,repeatedInit};
