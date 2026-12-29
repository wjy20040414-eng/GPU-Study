'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const mpath=path.join(__dirname,'../Toolbox/calc-mlp.cjs');
const q='【单选】一个 SM 有 48 KiB 容量，每块 8 KiB，可放多少块？\nA. 16\nB. 6\nC. 8\nD. 12';
test('classifier features ignore option positions and the explicit choice marker',()=>{
 const {features}=require(mpath);
 const a=features(q),b=features(q.replace('【单选】','').replace('A. 16','A. 8').replace('C. 8','C. 16'));
 assert.deepEqual(a,b);
 assert.ok(a.text.endsWith('多少块?'));assert.equal(a.extra.length,16);
 assert.ok(a.extra.every(Number.isFinite));
});
test('long inputs keep the question and omit option text',()=>{
 const {features}=require(mpath);
 const v=features(q.replace('一个', ' '.repeat(4)+'SM '.repeat(105)+'一个'));
 assert.ok(v.text.endsWith('多少块?')&&v.text.length<=218);
 assert.equal(v.text.includes('C. 8'),false);
});
test('refuses invalid vectors and missing parameters',()=>{
 const {score,load}=require(mpath);
 assert.equal(load(path.join(__dirname,'missing')),null);
 for(const x of [[],null,Array(512).fill(NaN),Array(512).fill(0)])assert.equal(score(q,x),null);
});