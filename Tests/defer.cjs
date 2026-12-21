'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const S=require('../Web/schedule'),D=require('../Web/dialogue'),P=require('../Web/pocket');
const base='2026-12-21',target='2026-12-22',names=['物理','英语','书法'];
const action=(q,call=null,history=[])=>S.route(q,names,base,null,call,history,false);
const paper=(extra={})=>({plans:[{id:'1'.repeat(24),name:'书法',start:base,minutes:30,days:1,once:true,...extra}],logs:[]});
test('顺延可直接操作，支持口误、语序、跨年和明确的追问',()=>{
 for(const q of ['把今天要学的内容延顺到明天','今天剩下的任务都推迟一天','今天的课明天再学','我明天再学，今天剩下的任务帮我挪过去','今天没时间，明天再学','能不能把今天没学完的内容顺延到明天','从明天起再继续今天余下的功课，今晚来不及了']){
   a.deepEqual(action(q),{deferToday:true,target},q);
 }
 a.equal(S.route('把今天的课顺延一天',names,'2026-12-31').target,'2027-01-01');
 a.equal(action('那就顺延到明天吧',null,['今天学什么'])?.target,target);
 a.equal(action('明天再学',null,['今天剩下的课有哪些'])?.target,target);
 a.deepEqual(action('撤销顺延'),{undo:true,deferOnly:true});
});
test('不扩大范围，拒绝把询问、考试、固定事项或单独一科当成整天顺延',()=>{
 for(const q of ['今天别推迟学习，打开课件继续读吧','今天的课可以顺延吗','今天的课顺延到明天会怎样','如果把今天的课推迟一天呢','今天课表明天课表有什么区别','把今天的课挪到后天','今天和明天有什么安排','今天没时间，明天要学什么','把今天的考试推迟一天','把今天的学习提醒推迟到明天','今天的物理顺延到明天','今天书法课推迟到明天','今天的复习任务移到明天','只把今天第一节课往后推一天','今天的课挪到明天下午三点','把今天的固定安排调到明天','今天学什么']){
   for(const call of [null,{name:'deferToday'}])a.ok(!action(q,call)?.deferToday,q);
 }
 a.ok(!action('把今天的课推迟一天',{name:'deferToday',target:'2027-02-02'})?.deferToday);
 for(const q of ['今天物理课还有多少','今天的考试还剩多久','今天的固定安排','今天的第一节课是什么'])a.ok(!action('推迟到明天',null,[q])?.deferToday);
 a.ok(!action('明天',null,['今天的安排'])?.deferToday);
});
test('日程、页面和点名上课互不抢占',()=>{
 a.equal(D.direct('今天学什么',['实体书计划']),null);
 a.deepEqual(D.direct('今天还要做些什么',['今日安排']),{agenda:true});
 a.deepEqual(D.direct('打开第二个',['实体书计划']),{index:2});
 a.deepEqual(D.direct('打开考试设置',['考试设置']),{page:'考试设置'});
 a.deepEqual(D.direct('想练一下之前答错的题目，带我去',['复习与错题']),{page:'复习与错题'});
 a.deepEqual(D.lessonRequest('我想了解物理里面那个位移是怎么回事，直接带我到原文',names),{subject:'物理',keyword:'位移'});
 a.equal(action('明天的课都有些什么，打开给我看').browse,target);
 a.equal(action('我想每天学两个小时').daily,120);
 a.equal(action('我这门物理明年一月中旬考试，具体是十五号上午九点，你帮我登记一下').value,'2027-01-15T09:00');
});
test('单次纸书与电子课程一起预览，不写入今天、明天的上限或固定安排',()=>{
 const input={budget:120,limits:{[base]:50,[target]:90},fixed:[{day:target,minutes:25}],value:paper()};
 const snapshot=structuredClone(input),r=S.deferPlan(input,base,2);
 a.equal(r.capacity,35);a.equal(JSON.parse(r.paper).plans[0].start,target);
 a.equal(JSON.parse(S.undoDefer(r.paper,input.value)).plans[0].start,base);
 a.deepEqual(input,snapshot);
});
test('明天没空、纸书计时中、全周无空位或没有待学内容时不改动原安排',()=>{
 const active={plan:'1'.repeat(24),day:base,goal:1800,elapsed:60,since:0};
 for(const [input,n] of [[{budget:60},0],[{budget:60,limits:{[target]:0}},1],[{budget:60,value:paper(),fixed:[{day:target,minutes:50}]},1],[{budget:60,value:paper({days:7,once:false})},1],[{budget:60,value:{...paper(),active}},1]]){
   const before=structuredClone(input),result=S.deferPlan(input,base,n);
   a.ok(result.error);a.ok(!result.target);a.deepEqual(input,before);
 }
});
test('手机能区分 Mac 主动顺延和无数据的空课表，标记只对当天有效',()=>{
 const state={deferredStudy:{from:base,target,tasks:[]},studyLimits:{[base]:0}};
 const exportDay=d=>P.student([],state,d,{},{names:[],progress:()=>({streak:0,count:0})});
 a.equal(exportDay(base).deferredToday,true);a.equal(exportDay(target).deferredToday,undefined);
 state.studyLimits[base]=120;a.equal(exportDay(base).deferredToday,undefined);
});
