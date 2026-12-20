'use strict';
// Removing a mistake changes review eligibility, never the submitted answer or grade.
const Mistakes=(()=>{
 const recall=()=>typeof module==='undefined'?Recall:require('./recall.js');
 const causes=['概念','审题','计算','单位','前置知识','记忆','读图','步骤','其他'];
 const labels={right:'答对',wrong:'答错',guess:'蒙对',guessWrong:'蒙错',skip:'不会',limited:'答对，当天仍需巩固',
   selfRight:'核对正确',selfPartial:'核对漏点',selfWrong:'核对错误',selfSkip:'不会'};
 const states={doing:'正在复习',due:'已到期',planned:'今日安排',waiting:'未到期',stable:'间隔复习已完成',
   incomplete:'首次未完成',pending:'待核对',missing:'缺参考依据',flagged:'待核',unknown:'日期不详'};
 const batch=18;
 const owns=(obj,key)=>obj&&Object.hasOwn(obj,key);
 const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().trim();
 const tags=a=>causes.filter(c=>Array.isArray(a?.causes)&&a.causes.includes(c));
 function toggle(a,label){
   if(!causes.includes(label)||!a||typeof a!=='object')return false;
   const list=tags(a);
   if(list.includes(label))list.splice(list.indexOf(label),1);else list.push(label);
   if(list.length)a.causes=list;else delete a.causes;
   return list.includes(label);
 }
 function firstLabel(q,a,self){
   if(a?.flagged||q.flagged)return '待核，不计对错';
   if(q.kind==='written')return {right:'核对正确',partial:'核对漏点',wrong:'核对错误',skipped:'不会',pending:'尚未评定'}[self]||'未提交';
   if(!a?.first)return '未提交';
   if(a.first.pick===null&&a.skipped)return '不会';
   const correct=a.first.pick===q.key;
   return (a.peeked?'看过答案 · ':'')+(a.first.guess?(correct?'蒙对':'蒙错'):correct?'答对':'答错');
 }
 // Use the same 1/2/4 day intervals as Planner.histories. The due day is an
 // interval, not a promise of a slot on a busy day or an excluded subject.
 function timing(first,completed,r,today){
   const valid=d=>recall().validDay(d)&&d<=today;
   const start=valid(first)?first:valid(completed)?completed:'';
   const recent=valid(r?.day)&&(!valid(first)||r.day>=first);
   const base=recent?r.day:start;
   if(!base)return {status:'unknown'};
   const solid=recent&&r.correct===true&&!r.guess&&!r.limited&&(!r.written||r.selfCheck==='right'&&!r.skipped);
   const streak=solid?Math.max(1,Number.isInteger(r.streak)?r.streak:1):0;
   if(streak>=3)return {status:'stable'};
   const due=new Date(Date.parse(base)+[1,2,4][streak]*86400000).toISOString().slice(0,10);
   return {status:due<=today?'due':'waiting',due};
 }
 // Trim unfinished tasks only. Keeping an empty task would award completion
 // for a deletion. The next plan picks restored questions up by their real dates.
 function setRemoved(state,x,removed){
   const {b,q,a}=x;
   if(!a||state.units?.[b.id]?.answers?.[q.id]!==a||!!a.removedFromReview===removed)return;
   const changes=[];
   if(removed){
     a.removedFromReview=true;
     for(const plan of [state.plan,state.previousPlan]){
       if(!Array.isArray(plan?.tasks))continue;
       const before=plan.tasks;
       if(!before.some(t=>t.bookId===b.id&&t.kind==='review'&&!t.done&&t.questionIds?.includes(q.id)))continue;
       const after=before.flatMap(t=>{
         if(t.bookId!==b.id||t.kind!=='review'||t.done||!t.questionIds?.includes(q.id))return [t];
         const ids=t.questionIds.filter(id=>id!==q.id);
         return ids.length?[{...t,questionIds:ids,weak:Math.min(t.weak||0,ids.length),minutes:Math.min(t.minutes,2*ids.length+1)}]:[];
       });
       changes.push({plan,before,after});plan.tasks=after;
     }
   }else delete a.removedFromReview;
   return ()=>{
     if(removed)delete a.removedFromReview;else a.removedFromReview=true;
     for(const {plan,before,after} of changes)if(plan.tasks===after)plan.tasks=before;
   };
 }
 function collect(list,state,today,lookup,includeRemoved=false){
   const api=recall(),rows=[],scheduled=new Map();
   if(state.plan?.day===today&&Array.isArray(state.plan.tasks)){
     for(const t of state.plan.tasks)if(t?.kind==='review'&&!t.done&&Array.isArray(t.questionIds)){
       scheduled.set(t.bookId,new Set(t.questionIds));
     }
   }
   for(const b of list){
     const u=state.units?.[b.id];
     if(!u?.answers)continue;
     for(const q of b.questions){
       const a=u.answers[q.id];
       if(!a||(!includeRemoved&&a.removedFromReview))continue;
       const written=q.kind==='written',self=written?api.writtenStatus(q,a):null;
       const first=api.validDay(a.firstDay)&&a.firstDay<=today?a.firstDay:'';
       const prev=u.reviews?.[q.id];
       const r=prev?.day>=first&&prev.day<=today&&api.validDay(prev.day)&&!!prev.written===written?prev:null;
       const trail=api.history(r).filter(([d,k])=>d>=first&&k.startsWith('self')===written);
       const flagged=!!(a.flagged||q.flagged),pending=written&&a.done&&(self==='pending'||a.selfCheck==='pending');
       const weak=written?['skipped','partial','wrong'].includes(self):
         a.first&&(a.peeked||a.skipped||a.first.guess||a.first.pick!==q.key);
       // An initially correct choice can still fail during a later repetition.
       const later=!written&&trail.some(([,outcome])=>outcome!=='right');
       if(!flagged&&!pending&&!weak&&!later)continue;
       const locked=flagged||pending;
       const missing=pending&&![q.reference,q.evidence].every(x=>typeof x==='string'&&x.trim());
       const active=!locked&&a.done&&!!api.draftKey(state,today,b.id,q.id);
       const planned=!locked&&a.done&&r?.day!==today&&!!scheduled.get(b.id)?.has(q.id);
       const dueInfo=locked||!a.done?{}:timing(first,u.completed||u.revision?.prior,r,today);
       const status=flagged?'flagged':missing?'missing':pending?'pending':!a.done?'incomplete':dueInfo.status;
       const target=lookup?.(b,q)||{unit:b,section:b.sections.find(s=>s.id===q.section)};
       const search=normalize([b.subject,b.title,target?.section?.title,q.stem,q.source,a.done?q.evidence:'',q.material?.caption].join(' '));
       rows.push({b,q,a,first,initial:firstLabel(q,a,self),trail,status,locked,active,planned,due:dueInfo.due,target,search,
         rank:active?0:planned?1:status==='due'?2:status==='incomplete'?3:locked?4:status==='stable'?6:5});
     }
   }
   return rows.sort((x,y)=>x.rank-y.rank||(x.due||'').localeCompare(y.due||''));
 }
 function filter(rows,f={}){
   const words=normalize(f.query).split(/\s+/).filter(Boolean);
   return rows.filter(x=>{
     if(f.subject&&f.subject!==x.b.subject)return false;
     if(f.status==='doing'?!x.active:f.status==='planned'?!x.planned:f.status&&x.status!==f.status)return false;
     if(f.cause==='none'?tags(x.a).length!==0:f.cause&&!tags(x.a).includes(f.cause))return false;
     return !words.length||words.every(w=>x.search.includes(w)||tags(x.a).some(t=>t.includes(w)));
   });
 }
 function sources(x){
   const {b,q,first,initial,trail,target}=x;
   const logs=trail.slice().reverse().map(([date,key])=>'<li><time>'+date+'</time>重练 · '+labels[key]+'</li>').join('');
   const origin=[q.source,x.a.done?q.evidence:''].filter((s,i,arr)=>s&&arr.indexOf(s)===i).map(s=>'<p>'+safe(s)+'</p>').join('');
   const jump=target?.section?act('starGo:'+target.unit.id+':'+target.section.id,'回读 · '+safe(target.section.title),'link'):'';
   return '<div class="mistakeInfo"><small>材料出处</small>'+(origin||'<p>资料未注明出处</p>')+
     '<div class="mistakeLinks">'+act('wrong:'+b.id+':'+q.id,'查看原题','link')+jump+'</div>'+
     (trail.length&&x.a.first?'<p>首次 '+safe(initial)+' → 最近重练 '+safe(labels[trail.at(-1)[1]])+'</p>':'')+
     '<small>作答记录</small><ol>'+logs+(x.a.first?'<li><time>'+(first||'日期不详')+'</time>首次 · '+initial+'</li>':'')+'</ol>'+
     (trail.length?'<small>最多显示最近 32 次重练，旧版仅有最后一次。</small>':'')+'</div>';
 }
 function detail(x){
   const chosen=tags(x.a);
   return '<div class="mistakeDetail"><div role="group" aria-label="标记错因，可多选">'+
     causes.map((c,n)=>'<button data-cause="'+n+'" aria-pressed="'+chosen.includes(c)+'">'+c+'</button>').join('')+
     '</div>'+sources(x)+'</div>';
 }
 function item(x,i,lazy=false){
   const {b,q,a,locked,active,planned,status,due}=x;
   const parts=[b.subject,b.title,a.removedFromReview?'已删除':due?(status==='due'?due+' 到期':due+' 再练'):states[status]];
   if(!a.removedFromReview){if(active)parts.push('正在复习');else if(planned)parts.push('今日安排');}
   const key=(locked?'wrong:':'retry:')+b.id+':'+q.id;
   const text=locked?(status==='pending'?'去核对':'查看原题'):!a.done?'接着作答':active?'继续重练':'单独重练';
   const chosen=tags(a);
   return '<div class="mistakeRow" data-mistake="'+i+'"><div class="mistakePrompt">'+
     '<div><small><span class="mistakeTopic" translate="no">'+safe(b.subject)+'</span> '+safe(b.title)+' · '+safe(parts.slice(2).join(' · '))+'</small><strong translate="no">'+safe(q.stem)+'</strong></div>'+
     '<div class="mistakeActions">'+(a.removedFromReview?'<button type="button" class="link" data-remove="restore">还原</button>':
       act(key,text,'link')+'<button type="button" class="link" data-remove="ask">删除</button>')+'</div></div>'+
     '<div class="mistakeConfirm" hidden><span>从错题本删除后不再安排重练。原题和作答记录会保留。</span>'+
     '<button type="button" class="link" data-remove="cancel">取消</button><button type="button" class="link" data-remove="confirm">删除错题</button></div><details><summary>错因与记录<span>'+(chosen.join('、')||x.initial)+'</span></summary>'+
     (lazy===true?'':detail(x))+'</details></div>';
 }
 function overview(){
   const face=typeof mascot==='function'?mascot(2).replace('id="gaze"',''):'';
   const image=path=>'<svg viewBox="0 0 40 40" width="36" height="36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
   const clock=image('<circle cx="20" cy="22" r="13" fill="currentColor" fill-opacity=".09"/><path d="M20 14v8l5 3M6 10l5-5M29 5l5 5M11 32l-2 3M29 32l2 3"/>');
   const pen=image('<path d="M20 7H9a3 3 0 0 0-3 3v21a3 3 0 0 0 3 3h21a3 3 0 0 0 3-3V20M12 27h8"/><path fill="currentColor" fill-opacity=".13" d="m16 23 2-7L30 4q2-2 5 1t0 5L23 22Zm12-17 5 5"/>');
   return '<div class="mistakeOverview">'+[['','全部错题',face],['due','已到期',clock],['doing','正在复习',pen]].map(([key,name,art])=>
     '<button type="button" data-bucket="'+key+'"><span class="reviewArt">'+art+'</span><span>'+name+'</span><b></b></button>').join('')+'</div>';
 }
 function exams(state){
   if(!Array.isArray(state.exams?.attempts))return '';
   const reports=state.exams.attempts.flatMap((a,i)=>a?.status==='submitted'?
     ['<div class="reportActions">'+row('examReview:'+i,a.title,new Date(a.ended||a.started).toLocaleString('zh-CN')+' · 查看原卷和重练','read')+act('eraseReview:'+i,'删除','link dangerLink')+'</div>']:[]);
   if(!reports.length)return '';
   return '<div class="mistakeExams"><h3>模考复习</h3>'+examDueLinks(Infinity)+
     '<details open><summary>查看已交试卷　'+reports.length+'</summary>'+reports.join('')+'</details></div>';
 }
 function page(rows,reports){
   const subjects=[...new Set(rows.map(x=>x.b.subject))];
   const options=list=>list.map(([v,t])=>'<option value="'+safe(v)+'">'+safe(t)+'</option>').join('');
   return '<div class="mistakePage"><h2>复习与错题</h2>'+reports+
     (rows.length?(reports?'<h3>单元练习</h3>':'')+
      overview()+'<div class="mistakeTools"><input id="mistakeQuery" type="search" aria-label="搜索单元错题" placeholder="搜索题干、单元或出处" autocomplete="off">'+
      '<select id="mistakeSubject" aria-label="科目"><option value="">全部科目</option>'+options(subjects.map(s=>[s,s]))+'</select>'+
      '<select id="mistakeStatus" aria-label="复习状态"><option value="">全部状态</option>'+options(Object.entries(states))+'</select>'+
      '<select id="mistakeCause" aria-label="错因"><option value="">全部错因</option><option value="none">未标记</option>'+options(causes.map(c=>[c,c]))+'</select></div>'+
      '<div class="mistakeCounts"><small role="status"></small><button type="button" class="link" data-removed hidden>已删除</button><button class="link" data-reset hidden>清除筛选</button></div>'+
      '<div class="mistakeItems"></div><button class="link" data-more hidden>显示更多</button>':
      '<div class="noMistakes">'+(typeof mascot==='function'?mascot(2).replace('id="gaze"',''):'')+'<p>暂时没有错题或待核的单元题。</p></div>')+
     '<div class="foot">'+act('topics','专题练习与交卷记录','link')+act('labDoubts','演示疑问','link')+act('close','返回学习','link')+'</div></div>';
 }
 function open(list,state,today,lookup){
   let rows=collect(list,state,today,lookup,true);
   show(page(rows,exams(state)));
   const el=panel.querySelector('.mistakePage');
   if(!el)return;
   panel.classList.add('mistakes');
   if(!rows.length)return;
   const query=el.querySelector('#mistakeQuery'),subject=el.querySelector('#mistakeSubject');
   const status=el.querySelector('#mistakeStatus'),cause=el.querySelector('#mistakeCause');
   const results=el.querySelector('.mistakeItems'),more=el.querySelector('[data-more]'),reset=el.querySelector('[data-reset]');
   const count=el.querySelector('[role=status]');
   const bin=el.querySelector('[data-removed]');
   const summary=el.querySelector('.mistakeOverview');
   const buckets=Array.from(el.querySelectorAll?.('[data-bucket]')||[]);
   for(const btn of buckets)btn.onclick=()=>{status.value=btn.dataset.bucket;redraw();};
   let found=[],shown=0,deleted=false,saving=false;
   results.addEventListener?.('toggle',e=>{
     const details=e.target;
     if(!details.open||details.querySelector('.mistakeDetail'))return;
     const index=details.closest('[data-mistake]')?.dataset.mistake;
     if(found[index])details.insertAdjacentHTML('beforeend',detail(found[index]));
   },true);
   function append(focus=false){
     const next=found.slice(shown,shown+batch);
     results.insertAdjacentHTML('beforeend',next.map((x,i)=>item(x,i+shown,true)).join(''));
     if(focus)results.children[shown]?.querySelector('button')?.focus();
     shown+=next.length;
     more.hidden=shown>=found.length;
   }
   function redraw(){
     const f={query:query.value,subject:subject.value,status:status.value,cause:cause.value};
     const hasDeleted=rows.some(x=>x.a.removedFromReview);
     if(!hasDeleted)deleted=false;
     bin.hidden=!hasDeleted;
     bin.textContent=deleted?'返回错题本':'已删除';
     status.hidden=deleted;
     if(deleted)f.status='';
     const matched=filter(rows.filter(x=>!!x.a.removedFromReview===deleted),{...f,status:''});
     summary.hidden=deleted;
     for(const btn of buckets){
       const key=btn.dataset.bucket;
       btn.setAttribute('aria-pressed',String(key===f.status));
       btn.querySelector('b').textContent=key?filter(matched,{status:key}).length:matched.length;
     }
     found=f.status?filter(matched,{status:f.status}):matched;
     shown=0;
     count.textContent=deleted?'已删除 · '+found.length:found.length+' 题';
     reset.hidden=!Object.values(f).some(Boolean);
     results.innerHTML=found.length?'':!deleted&&rows.every(x=>x.a.removedFromReview)?'<p>暂时没有错题或待核的单元题。</p>':'<p>没有符合条件的题。试试更短的关键词，或清除筛选。</p>';
     append();
   }
   bin.onclick=()=>{
     deleted=!deleted;
     for(const field of [query,subject,status,cause])field.value='';
     redraw();
   };
   query.oninput=redraw;
   query.onkeydown=e=>{
     if(e.key==='Escape'&&query.value&&!e.isComposing){e.preventDefault();query.value='';redraw();}
   };
   for(const field of [subject,status,cause])field.onchange=redraw;
   reset.onclick=()=>{for(const field of [query,subject,status,cause])field.value='';redraw();query.focus();};
   more.onclick=()=>append(true);
   results.onclick=async e=>{
     const button=e.target.closest('[data-cause],[data-remove]');
     if(!button)return;
     const parent=button.closest('[data-mistake]'),index=Number(parent.dataset.mistake);
     const x=found[index];
     if(!x||state.units[x.b.id]?.answers?.[x.q.id]!==x.a)return;
     const op=button.dataset.remove;
     if(op){
       const box=parent.querySelector('.mistakeConfirm');
       if(op==='ask'||op==='cancel'){
         box.hidden=op==='cancel';
         parent.querySelector(box.hidden?'[data-remove=ask]':'[data-remove=cancel]').focus();
         return;
       }
       if(saving||!['confirm','restore'].includes(op))return;
       const undo=setRemoved(state,x,op==='confirm');
       if(!undo)return;
       saving=true;button.disabled=true;
       let failed=false;
       try{await save(true);}catch{undo();failed=true;}
       saving=false;
       if(!el.isConnected)return;
       rows=collect(list,state,today,lookup,true);
       const offset=panel.scrollTop;
       redraw();
       while(shown<=index&&shown<found.length)append();
       panel.scrollTop=offset;
       (results.children[Math.min(index,shown-1)]?.querySelector('[data-remove]')||(!bin.hidden?bin:query)).focus();
       if(failed)count.textContent='未能保存，请重试。';
       return;
     }
     const active=toggle(x.a,causes[Number(button.dataset.cause)]);
     save(true);
     button.setAttribute('aria-pressed',String(active));
     parent.querySelector('summary span').textContent=tags(x.a).join('、')||x.initial;
     if(cause.value||query.value){
       const f={query:query.value,cause:cause.value};
       if(!filter([x],f).length){
         redraw();
         while(shown<=index&&shown<found.length)append();
         (results.children[Math.min(index,shown-1)]?.querySelector('summary')||cause).focus();
       }
     }
   };
   redraw();
 }
 return {open,collect,setRemoved,filter,toggle,tags,timing,item,page,causes};
})();
if(typeof module!=='undefined')module.exports=Mistakes;
