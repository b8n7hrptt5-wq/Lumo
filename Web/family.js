'use strict';
// No serialisation of the student profile or course objects. Export only a fixed allowlist.
const FamilyReport=(()=>{
 function make(books,state,today,lookup,longHistory=false){
   const records=typeof Records==='undefined'?require('./records.js'):Records;
   const data=records.collect(books,state,today,lookup);
   const source=new Map(data.history.map(d=>[d.day,d]));
   const span=longHistory?93:7;
   const dates=Array.from({length:span},(_,i)=>{
     const day=new Date(Date.parse(today)-(span-1-i)*86400000).toISOString().slice(0,10);
     return source.get(day)||{day,active:0,completed:[]};
   });
   const days=dates.map(d=>({date:d.day,seconds:Math.max(0,Math.min(86400,Math.round(d.active||0))),
     lessons:[],finished:d.completed.map(b=>b.subject+' · '+b.title),exams:[]}));
   const byDate=new Map(days.map(d=>[d.date,d]));
   const grouped=new Map();
   function row(date,b,section){
     const day=byDate.get(date);
     if(!day)return;
     const key=JSON.stringify([date,b.id,section?.id]);
     if(!grouped.has(key)){
       const item={subject:b.subject,unit:b.title,title:section?.title||b.title,read:false,correct:0,wrong:0,helped:0,recovered:0,retry:0,written:0};
       grouped.set(key,item);day.lessons.push(item);
     }
     return grouped.get(key);
   }
   for(const b of books){
     const u=state.units?.[b.id];
     for(const d of days){
       const seen=state.days?.[d.date]?.readSections?.[b.id];
       if(Array.isArray(seen))for(const s of b.sections)if(seen.includes(s.id))row(d.date,b,s).read=true;
     }
     for(const q of b.questions){
       const a=u?.answers?.[q.id],r=u?.reviews?.[q.id];
       if(!a?.first||!a.done||a.flagged||q.flagged||q.quarantine||q.sealed)continue;
       const target=lookup?.(b,q),unit=target?.unit||b,s=target?.section||b.sections.find(x=>x.id===q.section);
       if(q.kind==='written'){
         if(byDate.has(a.firstDay))row(a.firstDay,unit,s).written++;
         continue;
       }
       if(!Array.isArray(q.options)||!Number.isInteger(q.key)||q.key<0||q.key>=q.options.length)continue;
       const result=records.firstResult(q,a);
       if(result&&byDate.has(a.firstDay)){
         const item=row(a.firstDay,unit,s);
         if(result==='独立答对'&&!a.first.peeked&&!a.guess)item.correct++;
         else if(result==='首次答错'||result==='不会')item.wrong++;
         else item.helped++;
       }
       const last=records.lastResult(r,a.firstDay,today);
       if(last&&byDate.has(r.day)){
         const item=row(r.day,unit,s);
         if(last==='重练独立答对')item.recovered++;else item.retry++;
       }
     }
   }
   for(const a of state.exams?.attempts||[]){
     if(a?.status!=='submitted'||!Number.isFinite(a.ended))continue;
     const d=new Date(a.ended),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
     byDate.get(date)?.exams.push(a.subject+' · '+a.title);
   }
   const evidence=data.mastery.subjects.flatMap(s=>s.topics.map(t=>({subject:s.name,title:t.name,days:t.days.length,verified:t.status==='mastered'})));
   return {format:'luma-family',version:1,days:days.slice(-7),evidence,...(longHistory?{earlier:days.slice(0,-7)}:{})};
 }
 return {make};
})();
if(typeof module!=='undefined')module.exports=FamilyReport;
