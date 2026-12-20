const test=require('node:test'),assert=require('node:assert/strict');
require('../Web/practice-room.js');
const {standing,evidence,collect,remaining}=globalThis.PracticeRoom;
const q={stem:'A',options:['a','b'],key:0,verified:true,source:'本地试卷 1',evidence:'原卷第 1 页'};
const attempt=(day,stem,extras={})=>({status:'done',finished:new Date(2026,11,day,10).getTime(),items:[{...q,stem,topic:'t'}],answers:[0],issues:[],...extras});
const rank=rows=>standing(evidence(rows).get('t'));
test('两天两道不同题才标绿，删除一条立即降级',()=>{
 const a=attempt(1,'A'),b=attempt(2,'B');
 assert.equal(rank([a,b]),3);assert.equal(rank([a]),2);
 assert.equal(rank([a,attempt(1,'B')]),2);
 assert.equal(rank([a,attempt(2,'A')]),2);
 assert.equal(rank([a,attempt(2,'B',{prior:'old'})]),2);
 assert.equal(rank([a,attempt(2,'B',{issues:[0]})]),2);
 assert.equal(rank([b,attempt(1,'A',{answers:[1]}),a]),2);
 assert.equal(rank([attempt(1,'A',{answers:[1]})]),1);
 assert.equal(rank([attempt(1,'A',{status:'paused'})]),0);
});
test('缺题源、争议、AI 建议答案、缺证据不能作为核验题',()=>{
 const items=[q,...[{source:''},{disputed:true},{aiSuggested:true},{evidence:''},{verified:false}].map(p=>({...q,...p})),{stem:1},null];
 assert.deepEqual(collect([{items}]).map(q=>q.verified),[true,false,false,false,false,false]);
});
test('计时不回涨，暂停不继续扣时',()=>{
 assert.equal(remaining({status:'running',end:120,left:100},0),100);
 assert.equal(remaining({status:'running',end:120,left:100},130),0);
 assert.equal(remaining({status:'paused',end:120,left:100},130),100);
});
