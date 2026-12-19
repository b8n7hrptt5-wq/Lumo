'use strict';
// File provenance comes from Library.load, never the body of an imported lesson.
const Recall=(()=>{
 function target(b,q,all,guides){
   const source=guides&&b.slot&&Object.hasOwn(guides,b.slot)?guides[b.slot]:null;
   const item=source&&Object.hasOwn(source,q.id)?source[q.id]:null;
   if(item){
     const unit=item.file?all.find(x=>x.slot===item.file):b;
     const section=unit?.sections.find(s=>s.id===item.section);
     if(section)return {unit,section,hint:item.hint};
   }
   return {unit:b,section:b.sections.find(s=>s.id===q.section),hint:q.hint};
 }
 const guides=()=>typeof ITReview!=='undefined'&&typeof Vaults!=='undefined'&&Vaults.personal()?ITReview:null;
 const lookup=(b,q)=>target(b,q,books,guides());
 function localSection(b,q){
   const guide=guides()?.[b.slot]?.[q.id];
   if(guide?.file&&guide.file!==b.slot)return null;
   return b.sections.find(s=>s.id===(guide?guide.section:q.section))||null;
 }
 // Keep the worksheet in place, including on a cross-unit lookup. No examples/keys.
 function recap(b,q,reviewing=false){
   if(typeof Relearn==='undefined'||typeof st==='undefined')return '';
   const a=st.units?.[b.id]?.answers?.[q.id];
   if(!a?.done||a.flagged||q.flagged||q.quarantine||q.simulation||q.sealed)return '';
   if(!reviewing&&Relearn.first(st,b,q))return Relearn.read(b,localSection(b,q),true);
   const {unit,section}=lookup(b,q);
   return Relearn.read(unit,section,false);
 }
 // A compact log alongside the latest result. Old versions retained just
 // that result, so only carry forward what was actually recorded.
 const statuses=new Set(['right','wrong','guess','guessWrong','limited','skip','selfRight','selfPartial','selfWrong','selfSkip']);
 function validDay(s){
   return typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
     new Date(s).toISOString().slice(0,10)===s;
 }
 function outcome(r){
   if(!r||typeof r.correct!=='boolean')return null;
   if(r.written){
     if(r.skipped)return 'selfSkip';
     if(r.selfCheck==='right')return 'selfRight';
     if(r.selfCheck==='partial')return 'selfPartial';
     return r.selfCheck==='wrong'?'selfWrong':null;
   }
   if(r.skipped)return 'skip';
   if(r.guess)return r.correct?'guess':'guessWrong';
   return r.correct?(r.limited?'limited':'right'):'wrong';
 }
 function history(r){
   if(!validDay(r?.day))return [];
   const result=outcome(r);
   if(!result)return [];
   const list=Array.isArray(r.trail)?r.trail.slice(-32).filter(t=>Array.isArray(t)&&t.length===2&&
     validDay(t[0])&&t[0]<=r.day&&statuses.has(t[1])):[];
   if(list.at(-1)?.[0]!==r.day||list.at(-1)?.[1]!==result)list.push([r.day,result]);
   return list.slice(-32);
 }
 function append(prev,value){
   const prior=history(prev);
   // A later success changes the interval but cannot turn a shaky response
   // into evidence of mastery once the 32 most recent entries roll over.
   if(!value.written)value.everUnsteady=!!(prev?.everUnsteady||prior.some(([,result])=>result!=='right')||
     prev&&(!prev.correct||prev.guess||prev.skipped||prev.limited)||outcome(value)!=='right');
   value.trail=prior.slice(-31);
   if(validDay(value.day))value.trail.push([value.day,outcome(value)]);
   return value;
 }
 function interval(prev,date,correct,guess){
   // A failed or guessed attempt cannot be erased by repeating the same item today.
   const independent=correct&&!guess;
   const limited=!independent||prev?.day===date&&(prev.limited||!prev.correct||prev.guess);
   const streak=limited?0:prev?.day===date?(prev.streak||0):(prev?.streak||0)+1;
   return {day:date,correct,guess,limited:!!limited,streak};
 }
 function review(prev,date,correct,guess,skipped=false){
   const value=interval(prev,date,skipped?false:correct,skipped?false:guess);
   if(skipped)value.skipped=true;
   return append(prev,value);
 }
 // A written answer has no option key. Self-assessment is usable only with
 // both the supplied reference and its location, never as an objective score.
 function writtenStatus(q,a){
   if(q?.kind!=='written'||q.flagged||a?.flagged||!a?.done||!a.first)return null;
   if(![q.reference,q.evidence].every(v=>typeof v==='string'&&v.trim())||
      !['right','partial','wrong'].includes(a.selfCheck))return 'pending';
   return a.skipped?'skipped':a.selfCheck;
 }
 function writtenReview(prev,date,selfCheck,skipped=false){
   if(!['right','partial','wrong','skip','skipped'].includes(selfCheck))return prev;
   const skip=!!skipped||selfCheck==='skip'||selfCheck==='skipped';
   const result=skip?'wrong':selfCheck;
   return append(prev,{...interval(prev,date,result==='right',false),written:true,selfCheck:result,skipped:skip});
 }
 // Review drafts are grouped by task. If a learner continues one item in
 // isolation, move only that item's work. The other questions stay intact.
 function draftKey(state,date,bid,qid){
   const prefix=date+'/'+bid+'/',manual=prefix+'manual-'+qid;
   const drafts=state.recallDrafts;
   if(!drafts)return null;
   const active=k=>{
     const d=drafts[k],v=d?.[qid];
     return Number.isInteger(v)||!!(d?.['@guess:'+qid]||v?.first||v?.text||v?.paper||v?.skip);
   };
   if(active(manual))return manual;
   if(state.units?.[bid]?.reviews?.[qid]?.day===date)return null;
   return Object.keys(drafts).find(k=>k.startsWith(prefix)&&/^R\d+$/.test(k.slice(prefix.length))&&active(k))||null;
 }
 function moveDraft(state,date,bid,qid){
   const key=draftKey(state,date,bid,qid),manual=date+'/'+bid+'/manual-'+qid;
   if(!key||key===manual)return false;
   const draft=state.recallDrafts[key],moved={};
   for(const field of [qid,'@guess:'+qid,'@relearn:'+qid]){
     if(!Object.hasOwn(draft,field))continue;
     moved[field]=draft[field];delete draft[field];
   }
   if(draft['@checked']&&moved[qid]?.first)moved['@checked']=true;
   state.recallDrafts[manual]=moved;
   if(!Object.keys(draft).some(f=>f!=='@checked'))delete state.recallDrafts[key];
   return true;
 }
 function evidence(items,units,all,guides){
   const groups=new Map();
   for(const b of items)for(const q of b.questions){
     const a=units[b.id]?.answers?.[q.id];
     if(q.kind==='written'||a?.written||!a?.first||a.flagged||q.flagged)continue;
     const {unit,section:s}=target(b,q,all,guides);
     if(!s)continue;
     const id=unit.id+':'+s.id;
     if(!groups.has(id))groups.set(id,{title:s.title,id:unit.id,section:s.id,n:0,clean:0,dates:new Set(),weak:0});
     const g=groups.get(id);g.n++;
     if(a.done&&a.first.pick===q.key&&!a.peeked&&a.first.guess===false&&!a.skipped){
       g.clean++;
       if(/^\d{4}-\d\d-\d\d$/.test(a.firstDay))g.dates.add(a.firstDay);
     }else g.weak++;
   }
   return [...groups.values()].sort((a,b)=>b.weak-a.weak);
 }
 function record(items){
   const list=evidence(items,st.units,books,guides());
   if(!list.length)return '';
   return '<details class="evidence"><summary>按小节看首次作答</summary>'+
     list.map(g=>row('starGo:'+g.id+':'+g.section,g.title,'独立答对 '+g.clean+' / '+g.n+'　·　'+
       (g.dates.size>=2?'跨日答对不同题，题源待核':g.clean?'还需另一天用不同题验证':'建议回看'))).join('')+
     '<small>同一小节可能有多个考点。这里按资料题统计，不据此认定已掌握。</small></details>';
 }
 return {lookup,localSection,target,recap,review,writtenStatus,writtenReview,evidence,record,history,validDay,draftKey,moveDraft};
})();
if(typeof module!=='undefined')module.exports=Recall;
