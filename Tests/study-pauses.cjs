'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../Web/schedule'),P=require('../Web/planner'),C=require('../Web/core');
const base='2026-12-21',now=new Date(base+'T09:00:00'),tomorrow='2026-12-22';
const books=['物理','化学','物理'].map((subject,i)=>({
 id:'b'+i,title:'第'+(i+1)+'章',subject,minutes:20,questions:[],
 sections:(i?[i===1?'元素':'摩擦力']:['参考系','速度','加速度']).map((title,j)=>({title,id:'s'+j,body:['正文']}))
}));
const lessons=books.flatMap(b=>b.sections.map(s=>({...s,id:b.id+'/'+s.id,subject:b.subject,unit:b.title})));
const paper='a'.repeat(24),regular={id:paper,subject:'物理',name:'物理课本',days:7,minutes:20,start:base,
 outline:[{title:'力的合成',done:true},{title:'牛顿第二定律',done:false},{title:'力的分解',done:false}]};
const value={plans:[regular],logs:[]};
const proposal=(text,rules={},extra={})=>S.pauseAction({base,lessons,value,rules,...extra},text);
const forecast=(rules,data=value,day=base)=>S.paperDays(data,day,120,{},[],0,2,rules).days;
const subject='subject:物理';
function state(){
 const st={...C.fresh(),day:base,current:'b0',route:'book',planSettings:{subjects:{},core:120,extra:0}};
 const first=C.unit(st,'b0');first.confirmedSections={s0:base};
 first.positions.book={section:'s1',y:450};first.route='book';
 st.days[base]={strengthen:[{bookId:'b0',sections:['s1']}]};
 C.enter(st,books,base);return st;
}
test('整科优先，语音、跨年、周和月末日期',()=>{
 for(const [text,until] of [
   ['物理我最近先不学了，等到下个月一号再给我排课，其他科目正常安排。','2027-01-01'],
   ['把物理这一科先暂停一下','manual'],['暂停物理一星期','2026-12-28'],
   ['暂停物理三天','2026-12-24'],['把物理整科暂停，等我通知','manual'],
   ['暂停整个物理学科','manual'],['物理这门课暂停到下周一','2026-12-28'],
   ['暂停物理直到明年1月20日','2027-01-20'],['物理先停一个月','2027-01-21'],
   ['物理先不排，化学照常','manual'],['暂停物理，下次我说再恢复','manual'],
   ['暂停物理，等我说了再恢复','manual'],['Lumo 暂停物理','manual'],
   ['暂停物理，化学正常上','manual'],['物理先暂停到明年三月','2027-03-01'],
   ['暂停物理到1月','2027-01-01'],['暂停物理三个月','2027-03-21']
 ])assert.deepEqual(proposal(text)?.rules,{[subject]:until},text);
 assert.deepEqual(proposal('暂停物理一个月',{}, {base:'2028-01-31'}).rules,{[subject]:'2028-02-29'});
 for(const text of ['现在恢复物理整科排课','物理恢复','我想恢复物理','把物理恢复吧','物理现在可以继续排课了','恢复物理，其他科别动'])
   assert.deepEqual(proposal(text,{[subject]:'manual','subject:化学':'manual'})?.rules,{'subject:化学':'manual'},text);
});
test('整科暂停清空自动课、加强、纸书和旧缓存，其他科照常，手动恢复仍在原位',()=>{
 const st=state(),prior=structuredClone(st.units);
 assert.ok(P.ensure(books,st,base).tasks.some(t=>t.subject==='物理'));
 st.studyPauses=proposal('暂停物理').rules;
 for(const d of [base,tomorrow,'2027-05-01']){
   assert.deepEqual(P.ensure(books,st,d).tasks.map(t=>t.subject),['化学']);
   assert.equal(P.warmup(books,st,d).subject,'化学');
   assert.deepEqual(forecast(st.studyPauses,value,d),{});
 }
 st.studyPauses=proposal('恢复物理',st.studyPauses).rules;
 assert.ok(P.ensure(books,st,base).tasks.some(t=>t.subject==='物理'));
 assert.deepEqual(st.units,prior);assert.equal(forecast(st.studyPauses)[base].length,1);
});
test('小节独立暂停、到期、恢复和章节完成标记',()=>{
 const st=state(),rec=st.units.b0;
 const lesson=proposal('物理第一章第二节暂停到明天');
 assert.deepEqual(lesson.rules,{'lesson:b0/s1':tomorrow});
 st.studyPauses=lesson.rules;
 assert.deepEqual(C.resumePath(books[0],rec,s=>P.allowed(st,books[0],s,base)),['b0','book','s-s2']);
 assert.ok(!P.ensure(books,st,base).tasks.some(t=>t.kind==='focus'));
 rec.confirmedSections.s2=base;
 assert.equal(C.finishIfReady(books[0],rec,base),false);
 assert.ok(!P.ensure(books,st,base).tasks.some(t=>t.bookId==='b0'));
 assert.ok(P.ensure(books,st,tomorrow).tasks.some(t=>t.bookId==='b0'));
 const both=proposal('暂停物理整科',lesson.rules).rules;
 assert.deepEqual(proposal('恢复物理整科',both).rules,lesson.rules);
 assert.equal(C.nextSection(books[0],rec).id,'s1');
 assert.deepEqual(proposal('把这一节暂停',{}, {current:'b0/s2'}).rules,{'lesson:b0/s2':'manual'});
});
test('日期错误、语义不清、否定与计时命令均不改排课',()=>{
 const rules={[subject]:'manual'};
 for(const text of ['暂停物理到2027年2月30日','暂停物理到昨天','暂停物理到周末','不要暂停物理','暂停物理到2020年1月1日','暂时不排物理和化学','暂停物理第二十节','暂停物理未知课程','恢复物理到下周末','暂停物理和化学','怎么暂停物理','不要把物理恢复了']){
   assert.ok(!proposal(text,rules)?.rules,text);
 }
 for(const text of ['暂停','暂停计时','继续学习','暂停朗读','恢复默认','今天的课顺延到明天','今天先不学了，明天再学'])assert.equal(proposal(text),null,text);
 assert.deepEqual(rules,{[subject]:'manual'});
});
test('排到恢复日，其他学科不被未来任务阻塞',()=>{
 const groups=books.slice(0,2).map((b,i)=>({name:b.subject,tasks:[{id:i,order:i,ready:i?'':tomorrow,title:b.subject,minutes:10}]}));
 const cal=S.project(groups,base,10,0,{},now);
 assert.equal(cal.calendar.get(base)[0].title,'化学');
 assert.equal(cal.calendar.get(tomorrow)[0].title,'物理');
});
test('普通纸书暂停、章节、已勾记录、一次性安排及计时',()=>{
 const request=proposal('暂停物理实体书到明天');
 assert.deepEqual(request.rules,{['paper:'+paper]:tomorrow});
 assert.equal(forecast(request.rules)[base],undefined);assert.equal(forecast(request.rules)[tomorrow][0].plan,paper);
 const part=proposal('暂停物理课本的牛顿第二定律这一节');
 assert.equal(part.key,'outline:'+paper+'/1/牛顿第二定律');
 assert.match(forecast(part.rules)[base][0].name,/力的分解/);
 const all=proposal('暂停物理课本的力的分解这一节',part.rules);
 assert.deepEqual(forecast(all.rules),{});
 const active={...value,active:{plan:paper,day:base,goal:1200,elapsed:180,since:0}};
 const pause=proposal('暂停物理',{}, {value:active});
 const data=JSON.parse(pause.paper);
 assert.deepEqual(data.plans[0].outline,regular.outline);
 assert.equal(data.active,null);assert.equal(active.active.elapsed,180);
 const session=S.paperTurn({value:data,budget:60},{plan:paper},'继续','',base,+now);
 assert.equal(session.save.active.elapsed,180);
 const once={plans:[{...regular,once:true}],logs:[]};
 assert.deepEqual(Object.keys(forecast(request.rules,once)),[tomorrow]);
});
