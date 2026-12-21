'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const P=require('../Web/planner'),C=require('../Web/core'),Pocket=require('../Web/pocket');
const day='2031-01-08',prior='2031-01-07';
const books=['运动的描述','匀变速直线运动','相互作用'].map((title,i)=>({
  id:'b'+i,title,subject:'物理',minutes:44,questions:[],
  sections:(i?[title]:['参考系','位移','速度','加速度']).map((title,j)=>({title,id:'s'+j,body:['正文']}))
}));
function sample(){
 const st={...C.fresh(),day:prior,current:'b1',route:'book',planSettings:{subjects:{},core:120,extra:0}};
 const first=C.unit(st,'b0'),preview=C.unit(st,'b1');
 first.confirmedSections={s0:prior,s1:prior};first.positions.book={section:'s2',id:'h-s2',y:500};first.route='book';
 preview.positions.book={section:'s0',atEnd:true};preview.route='book';
 st.days[prior]={readSections:{b0:['s0','s1','s2','s3'],b1:['s0']}};
 C.enter(st,books,day);return st;
}
test('跨天翻过第二章后仍接着学第一章的速度，不把浏览记作完成',()=>{
 const st=sample(),saved=structuredClone(st.units);
 assert.equal(P.next(books,st,day).bookId,'b0');
 assert.deepEqual(st.units,saved);
 assert.equal(P.replan(books,st,day).tasks[0].bookId,'b0');
 st.units.b0.completed=day;assert.equal(P.next(books,st,day).bookId,'b1');
});
test('旧课表和旧撤销记录不再跳章，明确手动调序仍可用',()=>{
 const st=sample(),p=P.ensure(books,st,day);
 p.tasks.sort((a,b)=>b.sequence-a.sequence);
 st.previousPlan=structuredClone(p);
 assert.equal(P.next(books,st,day).bookId,'b0');
 assert.equal(P.undo(st,books),false);
 assert(P.arrange(books,st,day,['L2']));
 assert.equal(P.next(books,st,day).bookId,'b1');
 assert.equal(P.replan(books,st,day).tasks[0].bookId,'b1');
 assert(P.undo(st,books));assert.equal(P.next(books,st,day).bookId,'b1');
 assert.equal(P.next(books,st,'2031-01-09').bookId,'b0');
});
test('预览第三章后勾选加强，自动续学仍先进入未学完的第一章',()=>{
 const st=sample();st.current='b2';C.unit(st,'b2').route='quiz';
 st.days[day]={strengthen:[{bookId:'b2',sections:['s0']},{bookId:'b0',sections:['s2','s3']}]};
 assert.equal(P.next(books,st,day).id,'L1');
 assert(st.plan.tasks.some(t=>t.id==='F1'));
 assert.deepEqual(st.plan.tasks.filter(t=>t.kind==='learn').map(t=>t.id),['L1','L2','L3']);
});
test('临考和短时段不插队，重排不能跨阶段颠倒同一科',()=>{
 for(const minutes of [3,11,55,120]){
   const st=sample();st.planSettings.core=minutes;st.planSettings.subjects.物理={exam:day+'T11:00'};
   const opts={nowMinutes:540},p=P.ensure(books,st,day,opts);
   assert.equal(p.tasks[0].id,'L1');
   if(minutes<22)assert.equal(p.tasks.length,1);
 }
 const st=sample(),p=P.ensure(books,st,day);
 p.tasks.forEach(t=>{t.phase=0;t.fixed=false});
 assert(!P.applyAI(books,st,{order:p.tasks.map(t=>t.id).reverse()}));
});
test('同步到手机的学习任务保留未完成章的小节，预览和加强分别记录',()=>{
 const st=sample();P.ensure(books,st,day);
 const view=Pocket.student(books,st,day,{}, {progress:()=>({streak:0,count:0}),names:[]});
 assert.equal(view.tasks[0].topic,'b0/s2');
 assert.equal(view.resume,'b1/s0');
 assert.deepEqual(view.topics.map(t=>t.macDone),[true,true,false,false,false,false]);
});
test('只浏览、做一部分、跳过、只选未交、待核以及空白题组都不能自动完成',()=>{
 const b=structuredClone(books[0]),u={positions:{book:{atEnd:true,section:'s3'}},answers:{}};
 b.questions=[{id:'a',section:'s0'},{id:'b',section:'s0'},{id:'c',section:'s1',kind:'written'}];
 const done={done:true,first:{pick:0}};
 u.route='quiz';assert.deepEqual(C.resumePath(b,u),['b0','book','s-s0']);
 u.answers.a=done;assert.deepEqual(C.resumePath(b,u),['b0','quiz','q-b']);
 u.route='book';
 for(const answer of [{pick:1},{peeked:true},{first:{pick:1}},{...done,skipped:true},{...done,flagged:true}]){
   u.answers.b=answer;assert.equal(C.nextSection(b,u).id,'s0');
   assert.deepEqual(C.resumePath(b,u),['b0','book','s-s0']);
 }
 u.answers.b={done:true,first:{pick:1}};
 assert.equal(C.nextSection(b,u).id,'s1');
 u.answers.c={done:true,first:{text:'  '}};assert.equal(C.nextSection(b,u).id,'s1');
 u.answers.c.first.text='作答';assert.equal(C.nextSection(b,u).id,'s2');
 u.confirmedSections={s3:prior};assert.equal(C.finishIfReady(b,u,day),false);
 u.confirmedSections.s2=day;assert(C.finishIfReady(b,u,day));assert.equal(u.completed,day);
 assert(!C.finishIfReady(b,u,'2031-01-09'));assert.equal(u.completed,day);
});
test('跨日续学先补漏，再回到未完成节内的原位置，未完成章不按滚到底缩成两分钟',()=>{
 const st=sample(),u=st.units.b0;
 assert.deepEqual(C.resumePath(books[0],u),['b0','book']);
 u.positions.book={section:'s3',atEnd:true};assert.deepEqual(C.resumePath(books[0],u),['b0','book','s-s2']);
 assert.equal(P.remaining(books[0],u,1),22);
 u.confirmedSections.s2=day;assert.deepEqual(C.resumePath(books[0],u),['b0','book','s-s3']);
});

test('旧版全题已提交可沿用，只有首答、跳过、空节、旧章节更新都不能推断学完',()=>{
 const b=structuredClone(books[0]);
 b.questions=b.sections.map((s,i)=>({section:s.id,id:'q'+i,key:0,options:['甲','乙']}));
 for(const mode of ['complete','wrong','skip','incomplete','empty','revision']){
   const st={...C.fresh(),current:b.id,day:prior},u=C.unit(st,b.id);
   const chapter=structuredClone(b);
   for(const q of chapter.questions){
     const a=u.answers[q.id]={firstDay:prior};
     C.answer(a,'choose',q,mode==='wrong'?1:0);
     C.answer(a,mode==='skip'?'skip':'submit',q);
     if(mode==='wrong'){C.answer(a,'choose',q,1);C.answer(a,'submit',q);}
   }
   if(mode==='incomplete')delete u.answers.q1.done;
   if(mode==='empty')chapter.questions.pop();
   if(mode==='revision')u.revision={prior,sections:['s1'],questions:0};
   C.enter(st,[chapter],day);
   if(mode==='complete'||mode==='wrong'){
     assert.equal(u.completed,prior);
     assert.equal(C.difficult(chapter.questions[0],u.answers.q0),mode==='wrong');
   }else assert(!u.completed,mode);
 }
});
test('更新讲义中新增两节，翻到第二节或进入练习均不缩减待学时间，确认后才缩减',()=>{
 const b=structuredClone(books[0]),u={revision:{prior,sections:['s1','s2']},positions:{book:{section:'s3'}}};
 const initial=P.remaining(b,u,1);
 u.positions.book.section='s2';assert.equal(P.remaining(b,u,1),initial);
 u.route='quiz';assert.equal(P.remaining(b,u,1),initial);
 u.confirmedSections={s1:day};assert(P.remaining(b,u,1)<initial);
});
