'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {route,goalRequest,replanRequest,restatement}=require('../Web/schedule.js');
const {decision,start,direct,informational,claims}=require('../Web/dialogue.js');
const today='2026-12-21',subjects=['物理','化学'];
const turn=(q,draft=null,tool=null,history=[])=>route(q,subjects,today,draft,tool,history);
const tool=(subject='',date='',kind='paper')=>({name:'goalDate',subject,date,kind});

test('语音转写夹杂错字，跨年截止日不写到考试字段',()=>{
  const q='帮我心中一个课程倒计时，它是用实体书学的，要在1月20号之前学完他叫英语';
  assert.equal(turn(q).delegate,true);
  const a=turn(q,null,tool('英语','2026-01-20','learn'));
  assert.deepEqual([a.subject,a.key,a.value,a.source],['英语','learn','2027-01-20','paper']);
  const b=turn('新的科目叫做英语需要在1月20号之前学完是实体书',a.draft);
  const c=turn('不用问我你家把他加入倒计时就行',b.draft);
  assert.deepEqual(a,b);assert.deepEqual(b,c);
  assert.ok(restatement('不用问我你家把他加入倒计时就行',subjects,today,a.draft));
  assert.equal(restatement('改到2月8日',subjects,today,a.draft),'');
  assert.equal(decision('帮我加入吧确认了'),'yes');
});
test('日期和科目可分两次给，改动保留学习方式',()=>{
  const a=turn('帮我给一门叫日语的实体书课加个学完目标，日期我再告诉你',null,{name:'fallback'});
  assert.equal(a.draft.subject,'日语');assert.match(a.error,/哪天/);
  const b=turn('明年三月五日',a.draft),c=turn('再提前两天',b.draft);
  assert.equal(b.value,'2027-03-05');assert.equal(c.value,'2027-03-03');assert.equal(c.source,'paper');
  const d=turn('给实体书加一个2月15日的倒计时',null,tool('杜撰科目','2027-02-15'));
  assert.equal(d.draft.subject,undefined);assert.equal(d.draft.date,'2027-02-15');
  const e=turn('西班牙语',d.draft);
  assert.equal(e.subject,'西班牙语');assert.equal(e.value,'2027-02-15');
  const f=turn('化学也加个学完目标',e.draft);
  assert.ok(f.error);assert.equal(f.draft.subject,'化学');assert.equal(f.draft.date,undefined);
});
test('不把报进度、计时、提问、考试或计划当作学完目标',()=>{
  for(const q of ['还剩几天学完？','物理课学完了','设置10分钟倒计时','打开备考倒计时','实体书每周三天每天二十分钟','物理考试时间改为明天','如果明天学完会怎样'])assert.equal(goalRequest(q),false,q);
  assert.equal(turn('物理2031-04-23下午两点考，复习截止日别动').key,'exam');
  assert.equal(turn('物理明天复习完',null,tool('物理','2026-12-22','review')).key,'review');
  assert.equal(turn('物理考试改到明年2月20号下午三点').value,'2027-02-20T15:00');
});
test('拒绝不完整或越权的模型动作，冲突信息只追问',()=>{
  const q='给写作加一个学完目标';
  for(const call of [{...tool(),confirm:true},{...tool(),kind:'exam'},{name:'goalDate'}, {name:'replan',force:true}])assert.equal(turn(q,null,call),null);
  assert.ok(turn('给写作设2月30日学完',null,tool('写作','2027-03-02')).error);
  assert.ok(turn('写作3月5日或者6月7日学完',null,tool('写作','2027-03-05')).error);
  assert.ok(turn('物理和化学加个学完目标',null,tool('物理')).error);
  assert.equal(turn('给上一门加个倒计时',null,tool('德语','2027-03-12'),['我要学德语，三月十二号以前完成']).subject,'德语');
});
test('确认只接收当前操作的明确同意，改口与否定不会放行',()=>{
  for(const q of ['我确认','嗯，确定。','确认加入吧','好，帮我保存吧'])assert.equal(decision(q),'yes',q);
  for(const q of ['取消','算了吧','先不改了','不要保存'])assert.equal(decision(q),'no',q);
  for(const q of ['如果我确认呢','确认了吗','确认改到1月3号','不确定','确认了但是先别保存','可以吗？'])assert.notEqual(decision(q),'yes',q);
  for(const q of ['别帮我打开图谱','我不想修改考试时间','怎么设置考试时间','假如明天考试呢'])assert.ok(informational(q),q);
});
test('应用入口、刚列出的小节、提问、真实动作回执',()=>{
  for(const q of ['学习吧','开始学习吧','嗯学习打开课件学','接着看讲义'])assert.ok(start(q),q);
  for(const q of ['不学习','我学完了','打开课件是什么意思','假如现在上课','学习吗'])assert.ok(!start(q),q);
  for(const name of ['设置','知识图谱','日历','讲义目录','备考倒计时','生成试卷','复习与错题','每周报告'])assert.deepEqual(direct('请帮我打开'+name,[name]),{page:name});
  assert.deepEqual(direct('那就打开第二个',[]),{index:2});
  assert.equal(direct('能教我怎么打开知识图谱吗',['知识图谱']),null);
  assert.ok(claims('正在打开知识图谱。'));
  assert.ok(claims('好的，直接带你去周报页面。'));
  assert.ok(!claims('我帮你看一下这道题。'));
  assert.ok(informational('我现在不想打开设置'));
  assert.equal(direct('昨天打开日历',['日历']),null);
  for(const [q,page] of [['我想看看我今天的学习情况，带我去能看每周报告的地方','周报'],['去看每月学习总结','月报'],['直接跳到有错题本的那页','错题本'],['麻烦带我去能看到每天学情报告的地方','日报']]){
    assert.deepEqual(direct(q,[page]),{page},q);
  }
  for(const q of ['告诉我怎么去看每周报告','我想知道周报在哪','别带我去看每月报告','打开周报还是月报'])assert.equal(direct(q,['周报','月报']),null);
  assert.ok(replanRequest('照现在的考期把没学完的部分从头排一遍好吗'));
  assert.ok(!replanRequest('如果我想重新排课该怎么操作'));
});
