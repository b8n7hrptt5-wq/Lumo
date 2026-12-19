'use strict';
// A follow-up stays inside the checked worksheet. It cannot unlock a new
// question, move to another unit or certify an answer as an independent first.
const Relearn=(()=>{
 const recall=()=>typeof module==='undefined'?Recall:require('./recall.js');
 const mastery=()=>typeof module==='undefined'?Mastery:require('./mastery.js');
 const failed=key=>['wrong','guessWrong','selfWrong'].includes(key);
 const eligible=(q,a)=>a?.done===true&&!a.removedFromReview&&!!a.first&&!a.flagged&&!q.flagged&&!q.simulation&&!q.sealed&&!q.quarantine;
 const picked=(q,n)=>Number.isInteger(n)&&n>=0&&n<q.options?.length;
 function first(state,b,q){
   const a=state.units?.[b.id]?.answers?.[q.id];
   return !!(eligible(q,a)&&q.kind!=='written'&&!a.skipped&&picked(q,a.first.pick)&&picked(q,a.pick)&&
     a.first.pick!==q.key&&a.pick!==q.key);
 }
 function priorFailure(q,a){
   if(a.skipped)return false;
   if(q.kind==='written')return recall().writtenStatus(q,a)==='wrong';
   const pick=a.pick??a.first.pick;
   return picked(q,pick)&&pick!==q.key;
 }
 // A body paragraph may itself be a worked example in an imported course.
 // Stop at the first question, answer cue or match to a known solution. Never
 // include the page image, a table of keys, or a paragraph cut mid-sentence.
 const cue=/(?:例题|例\s*[0-9一二三]|【(?:例|练|解|答)|题目解析|本题|题干|练习题|试题|真题|随堂练|习题|参考解|解答|答案|解析|故选|应选|正确项|选项|选择题|解题过程|选[择取]?[A-I](?:项|[。．.，,]|$)|[A-I](?:项)?(?:正确|错误)|^\s*(?:#{1,6}\s|[A-I][.、．]|\d+[、.)）]|(?:解|答|讲解)[：:]))/iu;
 const leaks=/(?:答案|故选|解析|应选|选项|选择)[:：为是]*[A-I](?![a-z])|[（(]\s*[A-I]\s*[）)]\s*[。.]?$/iu;
 const squash=x=>String(x??'').replace(/[\s*_`#]/g,'');
 function excerpt(b,s,full=true){
   if(!s||!Array.isArray(s.body)||s.originalPage||cue.test(squash(s.title)))return [];
   const forbidden=b.questions.flatMap(q=>[q.stem,q.reason,q.detail,q.reference]).filter(Boolean).map(squash).filter(Boolean);
   const lines=[];
   let size=0;
   for(const part of s.body){
     if(typeof part!=='string'||!part.trim())continue;
     const line=squash(part);
     if(!line||/^\s*#{1,6}\s/u.test(part)||cue.test(line)||cue.test(part)||
       /【需对照原件】|图片待补|^\s*\|/u.test(part)||forbidden.some(v=>line===v||v.length>=6&&line.includes(v)))break;
     size+=part.length;
     if(size>1250)break;
     lines.push(part);
     if(lines.length>=(full?8:3))break;
   }
   return lines;
 }
 function read(b,s,full=false,extra=''){
   const lines=excerpt(b,s,full);
   if(!lines.length)return '';
   return '<details class="reread'+(full?' relearn':'')+'"><summary>'+
     (full?'回看这一节 · ':'回看 · ')+safe(s.title)+'</summary>'+
     '<small>'+safe(b.subject+'　/　'+b.title)+'</small>'+
     lines.map(x=>'<p>'+rich(x)+'</p>').join('')+extra+'</details>';
 }
 // Day-granularity history cannot order conflicting results from the same
 // day. Require all records at the preceding boundary to agree in that case.
 function preceding(q,u,versions,today){
   let last='',hits=[];
   for(const other of versions){
     const a=u.answers[other.id];
     const h=recall().history(u.reviews?.[other.id]);
     if(other===q)h.pop();
     const date=h.at(-1)?.[0]||a.firstDay;
     if(!recall().validDay(date)||date>today)return false;
     if(date<last)continue;
     if(date>last){last=date;hits=[];}
     hits.push({other,wrong:h.length?failed(h.at(-1)[1]):priorFailure(other,a)});
   }
   return hits.length>0&&hits.every(x=>x.wrong)&&hits.some(x=>x.other!==q);
 }
 function analyze(b,state,q,today,exclude=[],origins){
   const u=state.units?.[b.id],a=u?.answers?.[q.id],r=u?.reviews?.[q.id];
   if(!eligible(q,a)||r?.day!==today||r.correct!==false||r.skipped||!!r.written!==(q.kind==='written'))return null;
   if(q.kind==='written'&&!['right','partial','wrong','skipped'].includes(recall().writtenStatus(q,a)))return null;
   const h=recall().history(r);
   if(!failed(h.at(-1)?.[1]))return null;
   const same=h.length>1?failed(h.at(-2)[1]):priorFailure(q,a);
   const ids=origins||mastery().identities(b,state,today),origin=ids.get(q.id);
   const topic=origin?[...new Set(ids.values())].filter(o=>o.topic===origin.topic):[];
   if(!same){
     if(!origin||origin.versions.length!==1)return null;
     const relevant=topic.filter(o=>o.versions.length===1).map(o=>o.versions[0]);
     if(!preceding(q,u,relevant,today))return null;
   }
   const section=recall().localSection(b,q);
   const result={section,other:null};
   if(!section||!origin||!u.completed||!b.questions.every(x=>u.answers[x.id]?.done||u.answers[x.id]?.flagged||x.flagged))return result;
   const seen=state.days?.[today]?.relearned?.[b.id];
   if(Array.isArray(seen)&&topic.some(o=>o.versions.some(x=>seen.includes(x.id))))return result;
   const excluded=new Set(exclude);
   if(state.plan?.day===today&&Array.isArray(state.plan.tasks)){
     for(const task of state.plan.tasks)if(task?.bookId===b.id&&!task.done&&Array.isArray(task.questionIds)){
       for(const id of task.questionIds)excluded.add(id);
     }
   }
   for(const o of topic){
     if(o===origin||o.versions.length!==1)continue;
     const other=o.versions[0],given=u.answers[other.id];
     if(excluded.has(other.id)||!eligible(other,given)||!picked(other,given.first.pick)||
       !recall().validDay(given.firstDay)||given.firstDay>today||u.reviews?.[other.id]?.day>=today||
       recall().draftKey(state,today,b.id,other.id))continue;
     if([other.stem,other.source,other.material?.caption,other.material?.text].some(x=>leaks.test(squash(x))))continue;
     result.other=other;break;
   }
   return result;
 }
 // Scheduled items already checked are filtered out when reopening the daily
 // plan. Keep an unfinished optional question accessible as a single retry.
 function retain(session,state,today){
   if(!session?.drafts?.['@checked']||session.standalone||session.day!==today)return false;
   const group=session.drafts,bid=session.t.bookId;
   let kept=false;
   for(const q of session.qs){
     const field='@relearn:'+q.id,extra=group[field],guess='@guess:'+q.id;
     if(!extra?.id||extra.done||!Number.isInteger(group[q.id]))continue;
     const key=today+'/'+bid+'/manual-'+q.id;
     if(state.recallDrafts[key]&&Object.keys(state.recallDrafts[key]).length)continue;
     state.recallDrafts[key]={[q.id]:group[q.id],[field]:extra,'@checked':true};
     if(group[guess])state.recallDrafts[key][guess]=true;
     delete group[field];delete group[q.id];delete group[guess];
     kept=true;
   }
   if(kept&&!Object.keys(group).some(k=>k!=='@checked'))delete state.recallDrafts[session.key];
   return kept;
 }
 function question(q,draft,slot){
   const m=q.material;
   const figure=m?'<figure><figcaption>'+safe(m.caption)+'</figcaption><img src="data:image/png;base64,'+
     safe(m.png)+'" alt="'+safe(m.alt)+'">'+(m.text&&m.text!==q.stem?'<p>'+rich(m.text)+'</p>':'')+'</figure>':'';
   const option=(x,i)=>'<label><input type="radio" name="relearn'+slot+'" value="'+i+'"'+(draft.pick===i?' checked':'')+
     '><span>'+(i<0?'不会':letter(i)+'.　'+rich(x))+'</span></label>';
   return '<fieldset class="relearnTask"><legend>再练一题</legend><small>做过的真题 · '+safe(q.source)+'</small>'+
     '<p>'+rich(q.stem)+'</p>'+figure+q.options.map(option).join('')+option('',-1)+
     '<label><input type="checkbox" data-relearn-guess'+(draft.guess?' checked':'')+'>蒙的</label>'+
     '<button class="link" data-relearn-check'+(Number.isInteger(draft.pick)?'':' disabled')+'>核对这一题</button></fieldset>';
 }
 function result(q,r){
   return '<div class="relearnResult" role="status"><strong>'+
     (r.correct&&!r.guess?'答对了，接着往下学。':'今天先到这里，明天可再复习。')+'</strong>'+
     '<p>参考答案　'+letter(q.key)+'　'+rich(q.options[q.key])+'</p><p>'+rich(q.reason)+'</p>'+
     '<small>'+safe(q.evidence)+'</small></div>';
 }
 // No navigation or second review session. Everything is scoped to one
 // checked result. A stale view can never commit into a replaced worksheet.
 function attach(out,session,b,state,today,index,live,commit,save){
   const q=session.qs[index],field='@relearn:'+q.id;
   out.querySelector('[data-relearn]')?.remove();
   const exclude=session.qs.map(x=>x.id);
   session.origins??=mastery().identities(b,state,today);
   const plan=analyze(b,state,q,today,exclude,session.origins);
   if(!plan)return;
   out.querySelector('.reread')?.remove();
   const temp=session.drafts[field];
   const resumed=temp?.done&&b.questions.find(x=>x.id===temp.id);
   const r=resumed&&state.units[b.id]?.reviews?.[resumed.id];
   const source=session.origins.get(q.id),target=resumed&&session.origins.get(resumed.id);
   const confirmed=r?.day===today&&source&&target&&target!==source&&source.topic===target.topic;
   session.offered??=new Map();
   if(plan.other&&session.offered.has(source.topic)&&session.offered.get(source.topic)!==q.id)plan.other=null;
   const extra=confirmed?result(resumed,r):plan.other?
     '<div class="relearnExtra"><button class="link" data-relearn-start>再练一题</button><small>同考点 · 只加这一题</small></div>':
     '<small>暂无可追加的同考点真题。明天可再复习。</small>';
   const text=read(b,plan.section,true,extra);
   out.insertAdjacentHTML('beforeend','<div data-relearn>'+(text||'<small>找不到可单独回读的正文。明天可再复习。</small>')+'</div>');
   if(!text||confirmed||!plan.other)return;
   session.offered.set(source.topic,q.id);
   const holder=out.querySelector('.relearnExtra'),other=plan.other;
   function start(){
     if(!live())return;
     if(analyze(b,state,q,today,exclude)?.other!==other){
       holder.innerHTML='<small>这道题的复习状态已变化，今天先到这里。</small>';return;
     }
     const draft=temp?.id===other.id&&!temp.done?temp:{id:other.id};
     session.drafts[field]=draft;
     if(draft!==temp)save(true);
     holder.innerHTML=question(other,draft,index);
     const check=holder.querySelector('[data-relearn-check]');
     holder.onchange=e=>{
       if(!live()||draft.done)return;
       const el=e.target;
       if(el.matches('[type=radio]'))draft.pick=Number(el.value);
       else if(el.matches('[data-relearn-guess]'))draft.guess=el.checked;
       check.disabled=!picked(other,draft.pick)&&draft.pick!==-1;
       save(true);
     };
     check.onclick=()=>{
       if(!live()||draft.done||!picked(other,draft.pick)&&draft.pick!==-1)return;
       const next=analyze(b,state,q,today,exclude);
       if(next?.other!==other){
         holder.innerHTML='<small>这道题的复习状态已变化，今天先到这里。</small>';return;
       }
       draft.done=true;
       const submitted=commit(q,other,draft);
       holder.innerHTML=result(other,submitted);
     };
   }
   holder.querySelector('[data-relearn-start]').onclick=start;
   if(temp?.id===other.id&&!temp.done)start();
 }
 return {first,excerpt,read,analyze,attach,question,retain};
})();
if(typeof module!=='undefined')module.exports=Relearn;
