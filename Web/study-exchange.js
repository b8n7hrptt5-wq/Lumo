'use strict';
// A manual exchange is either a set of dates or a set of finished papers. Never replace a library here.
globalThis.StudyExchange=(()=>{
 const fields=['learn','review','exam'],token=/^[a-f0-9]{32}$/;
 function check(ok){if(!ok)throw Error('接力文件格式或内容有误，原记录未改动。')}
 function dateRow(x){
   check(x&&typeof x==='object'&&!Array.isArray(x));
   const result={};
   for(const k of fields){
     const v=x[k]??'';
     check(typeof v==='string');
     if(v){
       const day=v.slice(0,10);
       check(/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day);
       check(v===day||k==='exam'&&/^T([01]\d|2[0-3]):[0-5]\d$/.test(v.slice(10)));
     }
     result[k]=v;
   }
   const days=Object.values(result).filter(Boolean).map(s=>s.slice(0,10));
   check(days.every((d,i)=>!i||d>=days[i-1]));
   return result;
 }
 function dates(map,names){
   return [...new Set(names)].map(name=>({name,...dateRow(Object.hasOwn(map,name)?map[name]:{})}));
 }
 function examRow(a,topics){
   const safeInt=n=>Number.isSafeInteger(n)&&n>0&&n<8640000000000000;
   check(a&&token.test(a.id)&&a.status==='done'&&safeInt(a.started)&&safeInt(a.finished)&&
     typeof a.title==='string'&&Number.isInteger(a.minutes)&&a.minutes>0&&a.minutes<=480&&
     Array.isArray(a.items)&&a.items.length>0&&a.items.length<=100&&Array.isArray(a.answers)&&a.answers.length<=a.items.length);
   check(a.prior==null||token.test(a.prior));
   const indexes=xs=>{check(Array.isArray(xs)&&xs.length<=a.items.length&&xs.every(i=>Number.isInteger(i)&&i>=0&&i<a.items.length));return [...new Set(xs)]};
   const items=a.items.map((q,j)=>{
     check(q&&['title','unit','subject','stem','detail','source'].every(k=>typeof q[k]==='string')&&
       q.stem.trim()&&Array.isArray(q.options)&&q.options.every(o=>typeof o==='string'));
     const option=n=>Number.isInteger(n)&&n>=0&&n<q.options.length;
     check(q.key==null||option(q.key));
     const ans=a.answers[j];
     check(ans==null||(q.options.length?option(ans):typeof ans==='string'));
     const {subject,unit,title,stem,options,key,detail,source}=q;
     // Older exports omit the subtype and flags. Do not upgrade an adaptation or
     // generated exercise to an original, even if its text happens to match.
     const metadata={};
     if(q.subtype!==undefined){
       check(options.length?q.subtype==='choice':['blank','short','experiment'].includes(q.subtype));
       metadata.subtype=q.subtype;
     }
     for(const flag of ['adapted','aiSuggested']){
       if(q[flag]!==undefined){check(typeof q[flag]==='boolean');metadata[flag]=q[flag]}
     }
     if(metadata.adapted)check(!options.length&&(!metadata.subtype||metadata.subtype==='blank'));
     const match=(metadata.adapted||metadata.aiSuggested)?[]:topics?.filter(t=>t.subject===subject&&t.unit===unit&&t.title===title&&
       (t.items||[]).some(x=>x.stem===stem&&JSON.stringify(x.options||[])===JSON.stringify(options)&&
         (x.source||t.source||'未标明出处')===source));
     // Never propagate verification from another library. Only link unambiguous local originals.
     const topic=match?.length===1?match[0].id:'foreign:'+a.id+':'+j;
     return {subject,unit,title,stem,options,key:key??null,detail,source,...metadata,...(topics?{topic,verified:false}:{})};
   });
   return {id:a.id,prior:a.prior??null,title:a.title,status:'done',minutes:a.minutes,started:a.started,finished:a.finished,
     answers:a.answers,flags:indexes(a.flags),issues:indexes(a.issues),items,left:0,end:a.finished,at:0};
 }
 function pack(kind,state,rows){
   const content=kind==='dates'?{rows:rows.map(x=>({name:x.name,...dateRow(x)}))}:
     {attempts:state.attempts.filter(a=>a.status==='done').map(a=>examRow(a)),erased:state.erased||[]};
   const text=JSON.stringify({format:'lumo-study',version:1,kind,...content});
   if(new TextEncoder().encode(text).length>8388608)throw Error('文件超过 8 MiB，请先整理交卷记录。');
   return text;
 }
 function preview(text,state,topics,localDates){
   let f;
   try{f=JSON.parse(text)}catch{check(false)}
   check(f?.format==='lumo-study'&&f.version===1&&['dates','papers'].includes(f.kind));
   if(f.kind==='dates'){
     check(Array.isArray(f.rows)&&f.rows.length<=500);
     const seen=new Set(),changes=[];let skipped=0;
     for(const row of f.rows){
       check(typeof row?.name==='string'&&row.name.trim()&&!seen.has(row.name));
       seen.add(row.name);
       const next=dateRow(row),old=localDates.find(x=>x.name===row.name);
       if(!old){skipped++;continue}
       if(fields.some(k=>old[k]!==next[k]))changes.push({old,next});
     }
     return {kind:f.kind,changes,skipped};
   }
   check(Array.isArray(f.attempts)&&Array.isArray(f.erased)&&f.erased.every(x=>typeof x==='string'&&token.test(x)));
   const erased=new Set([...(state.erased||[]),...f.erased]);
   const ids=new Set(),existing=new Set(state.attempts.map(a=>a.id));
   const add=[],remove=state.attempts.filter(a=>a.status==='done'&&erased.has(a.id));
   for(const row of f.attempts){
     check(typeof row?.id==='string'&&!ids.has(row.id));
     ids.add(row.id);
     const copy=examRow(row,topics);
     if(!erased.has(row.id)&&!existing.has(row.id))add.push(copy);
   }
   const drafts=new Set(state.attempts.filter(a=>a.status!=='done').map(a=>a.id));
   const saved=[...erased].filter(id=>!drafts.has(id));
   return {kind:f.kind,remove,add,skipped:ids.size-add.length,erased:saved,
     fresh:saved.length-(state.erased||[]).length};
 }
 function apply(next,plan){
   const dead=new Set(plan.erased);
   next.erased=plan.erased;
   next.attempts=[...next.attempts.filter(a=>a.status!=='done'||!dead.has(a.id)),...plan.add].sort((a,b)=>b.started-a.started);
 }
 function restore(oldRaw,newRaw){
   const old=PracticeRoom.parse(oldRaw),incoming=PracticeRoom.parse(newRaw);
   const erased=new Set([...(old.erased||[]),...(incoming.erased||[])]);
   if(!erased.size)return newRaw;
   incoming.erased=[...erased];
   incoming.attempts=incoming.attempts.filter(a=>!erased.has(a.id));
   const result=JSON.stringify(incoming);
   if(result.length>4000000)throw Error('接力记录超出本机容量，原记录未改动。');
   return result;
 }
 return {dates,pack,preview,apply,restore};
})();
