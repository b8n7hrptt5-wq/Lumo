'use strict';
// Construct the student copy independently from the parent report. No state object crosses the boundary.
const Pocket=(()=>{
 function student(books,state,date,records=Records,closet=Keepsakes){
   const topics=[], drills=[],pending=new Map();
   const core=typeof module==='undefined'?Core:require('./core.js');
   for(const b of books){
     const u=state.units?.[b.id]||{};
     for(const {s,done,total} of core.sections(b,u)){
       if(!done&&!pending.has(b.id)&&(!state.studyPauses||(typeof module==='undefined'?Planner:require('./planner.js')).allowed(state,b,s,date)))pending.set(b.id,b.id+'/'+s.id);
       topics.push({edition:b.editionLevel||"基础",id:b.id+'/'+s.id,subject:b.subject,unit:b.title,title:s.title,body:s.body,table:s.table,after:s.after,volume:b.volume,model:s.model,demo:s.demo,
         localQuestions:b.questions.filter(q=>q.section===s.id&&q.kind==='written'&&!q.material&&!q.sealed&&!q.flagged&&!q.simulation&&!q.quarantine),
         macDone:done,sectionQuestionCount:total,starred:!!u.stars?.includes(s.id),pageOnly:!!s.originalPage,interactive:!!(s.model||s.demo)});
     }
     for(const q of b.questions){
       const a=u.answers?.[q.id];
       if(!a?.done||a.removedFromReview||a.flagged||q.flagged||q.quarantine||q.sealed||q.simulation||q.material||q.kind==='written')continue;
       const result=records.firstResult(q,a);
       if(!result||result==='独立答对')continue;
       drills.push({id:b.id+'/'+q.id,topic:b.id+'/'+q.section,stem:q.stem,options:q.options,key:q.key,reason:q.reason,detail:q.detail,source:q.source});
     }
   }
   const tasks=(state.plan?.day===date?state.plan.tasks||[]:[]).flatMap(t=>{
     const wanted=t.kind==='learn'?pending.get(t.bookId):null;
     const begin=topics.find(s=>wanted?s.id===wanted:s.id.startsWith(t.bookId+'/')&&(!t.sections?.length||t.sections.includes(s.id.slice(t.bookId.length+1))))||topics.find(s=>s.id.startsWith(t.bookId+'/'));
     return begin?[{topic:begin.id,kind:t.kind,minutes:Math.max(0,Math.round(t.minutes||0)),done:!!t.done,optional:!!t.optional}]:[];
   });
   const here=state.current, section=state.units?.[here]?.positions?.book?.section;
   const resume=topics.find(s=>s.id===here+'/'+section)||topics.find(s=>s.id.startsWith(here+'/'));
   const reward=closet.progress(state.days,date);
   const settings=state.planSettings?.subjects||{};
   const exams=[...new Set(books.map(b=>b.subject))].flatMap(subject=>{
     const info=Object.hasOwn(settings,subject)&&settings[subject];
     return info&&info.enabled!==false&&/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?$/.test(info.exam)?[{subject,date:info.exam.slice(0,10),clock:info.exam.slice(11),learn:info.learn,review:info.review}]:[];
   }).sort((a,b)=>a.date.localeCompare(b.date));
   const sequence=state.paperStudy?.chain?StudySchedule.chain.packet(state.paperStudy):null;
   const deferred=state.deferredStudy?.from===date&&state.studyLimits?.[date]===0;
   return {date,exams,topics,drills,tasks,...(state.studyPauses?{studyPauses:state.studyPauses}:{}),...(deferred?{deferredToday:true}:{}),...(sequence?{bookBlocks:JSON.stringify(sequence)}:{}),...(state.plan?.userOrder?.length?{manualOrder:true}:{}),resume:resume?.id,streak:reward.streak,unlocked:closet.names.slice(0,reward.count)};
 }
 function build(role,books,state,date,lookup,longHistory=false,includeClassroom=false){
   const report=FamilyReport.make(books,state,date,lookup,longHistory);
   // Each directory has its own explicit opt-in. Never expose a question or key to a read-only folder.
   if(includeClassroom===true){
     const classroom=typeof ClassReport==='undefined'?require('./class-report.js'):ClassReport;
     const first=report.earlier?.[0]?.date||report.days[0].date;
     const enc=new TextEncoder();
     let available=Math.min(640000,1900000-enc.encode(JSON.stringify(report)).length);
     report.classroom=[];
     for(const r of classroom.collect(books,state,date,lookup)){
       if(r.date<first||r.rank===4||role==='parent'&&r.rank!==1)continue;
       const item={date:r.date,topic:r.topic,fact:r.fact};
       available-=enc.encode(JSON.stringify(item)).length+2;
       if(available<0||report.classroom.length>=1200){report.partialClassroom=true;break}
       report.classroom.push(item);
     }
   }
   if(role==='parent')return {report};
   if(role!=='student')throw Error('身份错误');
   return {report,student:student(books,state,date)};
 }
 function resume(id){
   if(Exam.visible()||panel.open||st.route==='quiz'||window.prepareDraftExit?.())return false;
   const [b,s]=id.split('/');
   if(!books.some(x=>x.id===b&&x.sections.some(y=>y.id===s)))return false;
   switchTo(b,'book','s-'+s);return true;
 }
 return {build,student,resume};
})();
if(typeof module!=='undefined')module.exports=Pocket;
