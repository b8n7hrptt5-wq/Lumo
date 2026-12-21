'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const S=require('../Web/schedule'),Stroke=require('../Web/stroke'),Planner=require('../Web/planner');
test('weekly grid and month navigation preserve calendar dates',()=>{
 assert.equal(S.shift('2028-02-29','年',1),'2029-02-28');
 assert.equal(S.shift('2026-01-31','月',1),'2026-02-28');
 assert.equal(S.span('周','2027-01-01')[0],'2026-12-28');
 assert.equal(S.countdown('2027-01-01T14:00',new Date(2027,0,1,9)),'还有 5 小时');
 assert.equal(Planner.settings({planSettings:{subjects:{a:{exam:'2027-01-03'}}}}).subjects.a.exam,'2027-01-03');
});
test('two subjects share one hour, partial work and exam cutoff do not double book',()=>{
 const group=(name,minutes,exam)=>({name,tasks:[{title:name,minutes,order:0}],exam});
 const input=[group('物理',75,'2027-01-02'),group('化学',25,'2027-01-02')],before=JSON.stringify(input);
 const p=S.project(input,'2027-01-01',60,0,{},new Date(2027,0,1,8));
 assert.equal(p.calendar.get('2027-01-01').reduce((n,t)=>n+t.minutes,0),60);
 assert.equal(p.stats.reduce((n,s)=>n+s.gap,0),40);
 assert.equal(JSON.stringify(input),before);
 assert.equal(S.project([group('x',90,'2027-01-01T09:00')],'2027-01-01',100,0,{},new Date(2027,0,1,8)).stats[0].gap,30);
});
test('same deadline, different expressions based on workload',()=>{
 const evaluate=(n,d)=>S.project([{name:'x',learn:S.add('2027-01-01',d),tasks:[{minutes:n}]}],'2027-01-01',60,60).stats[0];
 assert.equal(evaluate(600,5).gap,300);
 assert.equal(evaluate(20,5).rank,2);
 assert.equal(evaluate(40,100).rank,1);
});
test('holding a corner or a loop does not make a straight line',()=>{
 assert.equal(Stroke.lineLike([[0,0],[.3,0],[.3,.2]],200,200),false);
 assert.equal(Stroke.lineLike([[0,0],[.3,0],[.1,0]],200,200),false);
 assert.equal(Stroke.lineLike([[0,0],[.3,.01],[.5,0]],200,200),true);
});
test('explicit commands keep scope, reject questions and impossible dates',()=>{
 const parse=q=>S.parseCommand(q,['物理'],'2027-01-04');
 assert.deepEqual(parse('物理周五下午两点考，复习截止日别动'),{subject:'物理',key:'exam',value:'2027-01-08T14:00'});
 assert.deepEqual(parse('以后默认看周历'),{view:'周'});
 assert.deepEqual(parse('给我看下周三'),{browse:'2027-01-13'});
 assert.equal(parse('今天只剩十分钟').minutes,10);
 assert.equal(parse('物理明天考试吗？'),null);
 assert.ok(parse('物理2027-02-29考').error);
 assert.equal(Planner.subjectPlan({subjects:{物理:{exam:'2027-01-04'}}},'物理','2027-01-04',{nowMinutes:360}).finished,false);
});
test('show only an observed change in two written responses',()=>{
 const W=require('../Web/written');
 assert.deepEqual(W.firstChange({text:'选取正方向。代入 x=2'},{text:'选取正方向。代入 x=3'}),{line:2,before:'代入 x=2',after:'代入 x=3'});
 assert.equal(W.firstChange({paper:true},{text:'另解'}),null);
 assert.equal(W.firstChange({text:'相同'},{text:'相同。'}),null);
});

test('view, query, daily update, correction and undo stay distinct',()=>{
 const parse=s=>S.parseCommand(s,['物理'],'2027-01-04');
 assert.deepEqual(parse('以后打开日历先看月历'),{view:'月'});
 assert.deepEqual(parse('我现在每天排了多久？'),{askDaily:true});
 assert.deepEqual(parse('每天改成学 90 分钟'),{daily:90,correction:false});
 assert.deepEqual(parse('刚才说错了，是 60 分钟'),{daily:60,correction:true});
 assert.deepEqual(parse('撤销刚才那次'),{undo:true});
 assert.ok(parse('今天能学999分钟').error);
 assert.equal(parse('每天学习90分钟好吗？'),null);
});
require('../Web/practice-room');
test('compose from course bank without inventing grades or losing required illustrations',()=>{
 const R=globalThis.PracticeRoom;
 assert.deepEqual(R.request('帮我出一份45分钟的物理卷'),{minutes:45,query:'物理'});
 assert.equal(R.request('物理满分45分试卷'),null);
 assert.equal(R.request('不要帮我出卷'),null);
 const q={stem:'文字题',key:1,options:['甲','乙']};
 const items=R.collect([{items:[q,{...q,material:{}},{...q,verified:true,source:'本地测试卷第 1 题',evidence:'独立核验记录'}]}]);
 assert.equal(items.length,2);
 assert.match(R.score({items,answers:[1,1],issues:[]}),/1 \/ 1.*1 题待核/);
 assert.match(R.score({items,answers:[1,1],issues:[1]}),/不计分/);
 assert.throws(()=>R.parse('{"attempts":[{}]}'));
});

test('reserved time is deducted exactly once and survives replanning',()=>{
 const day='2027-02-01',pin={id:'0123456789abcdef01234567',day,title:'固定时间',at:'18:00',minutes:40};
 const g=[{name:'物理',learn:day,tasks:[{id:0,minutes:60,order:0}]}];
 const s=S.project(g,day,60,0,{},new Date(2027,1,1,8),[pin,pin]);
 assert.equal(s.calendar.get(day).filter(t=>t.pin).length,1);
 assert.equal(s.calendar.get(day).find(t=>t.id===0).minutes,20);
 assert.equal(s.stats[0].gap,40);
 assert.equal(S.project(g,day,60,0,{},new Date(2027,1,1,8)).stats[0].gap,0);
});

test('oral dates, follow-up, correction and safety checks',()=>{
 const base='2026-12-21',names=['物理','化学'];
 const parse=(q,draft)=>S.conversation(q,names,base,draft);
 const first=parse('帮我加个考试时间');
 assert.match(first.error,/哪门/);
 const second=parse('物理',first.draft);
 assert.match(second.error,/哪天/);
 const expected={subject:'物理',key:'exam',value:'2027-01-12T14:30'};
 assert.deepEqual(parse('一月十二号下午两点半',second.draft),expected);
 assert.deepEqual(parse('给我把物理考试加到明年1月12号下午两点半，重新排课'),expected);
 assert.equal(parse('物理明年十二月二十八号开考').value,'2027-12-28');
 assert.equal(parse('物理周五下午两点考，复习日期先别动').value,'2026-12-25T14:00');
 assert.equal(parse('物理下周三下午三点考').value,'2026-12-30T15:00');
 const prior={recent:true,subject:'物理',date:'2027-01-12',clock:'14:30'};
 assert.equal(parse('刚才说错了，三点',prior).value,'2027-01-12T15:00');
 assert.equal(parse('改到早上九点',prior).value,'2027-01-12T09:00');
 assert.equal(parse('化学考试改到1月15日',prior).value,'2027-01-15');
 assert.match(parse('改为三点',{...prior,clock:null}).error,/上午/);
 for(const q of ['物理考试哪天','不要给我重新排课','物理明天考吗','别改考试时间','如果物理明天考怎么办','刚才说错了，三点','能讲讲物理吗'])assert.equal(parse(q),null,q);
 for(const q of ['物理考试2月30号','物理考试明天25:10','物理和化学明天考试','物理考试2026年1月2日'])assert.ok(parse(q)?.error,q);
 assert.deepEqual(parse('帮我重新排课'),{replan:true});
 const tool={name:'examDate',subject:'物理',date:expected.value};
 assert.deepEqual(S.modelCalendar(tool,names,base),expected);
 for(const change of [{subject:'未知'},{date:'2026-02-29'},{date:'2027-01-12T25:00'},{extra:true}])assert.equal(S.modelCalendar({...tool,...change},names,base),null);
});
test('voice corrections preserve user intent and choose a teaching move per turn',()=>{
 const D=require('../Web/dialogue.js'),names=['物理','化学'];
 assert.equal(D.speech('录梦，给我把无理烤试改到1月12号下午三点',names),'给我把物理考试改到1月12号下午三点');
 assert.equal(D.speech('为什么有无理数',names),'为什么有无理数');
 assert.equal(D.speech('不要重新拍课',names),'不要重新排课');
 assert.equal(D.speech('罗梦，位移是负十五米',names),'位移是负十五米');
 assert.match(D.cue('还是不懂',['不会']),/不同的生活例子/);
 assert.match(D.cue('直接讲，不要问我',['不会']),/不追问/);
 assert.match(D.cue('我懂了'),/用自己的话/);
 assert.match(D.cue('考考我'),/主动回忆/);
 assert.match(D.cue('再练一次',[],'本节答错'),/错误步骤/);
 assert.match(D.cue('做实验'),/预测/);
 assert.match(D.cue('喂移呢',[],'',true),/同音/);
 assert.equal(D.cue('打开课表'),'');
});
