'use strict';
// Keep the original course, answer sheet and reading position intact during a short review.
const Today=(()=>{
 const now=()=>{const n=new Date();return {nowMinutes:window.checkClock??(n.getHours()*60+n.getMinutes())};};
 const clock=n=>{n=Math.ceil(n||0);return n>=60?Math.floor(n/60)+' 小时'+(n%60?' '+n%60+' 分钟':''):n+' 分钟';};
 const find=id=>books.find(b=>b.id===id);
 const ensure=()=>Planner.ensure(books,st,day(),now());
 const agenda=()=>Planner.agenda(books,st,day(),now());
 const upcoming=(extra=false)=>Planner.next(books,st,day(),extra,now());
 const name=t=>(t.kind==='focus'?'加强 · ':t.kind==='review'?'回顾 · ':st.units[t.bookId]?.revision?'补学更新 · ':'')+t.subject+'　'+t.title;
 const stats=(d=day())=>st.days[d]??={id:run?.t.bookId||st.current,submits:0};
 let tickAt,wallAt,blurAt=null,paused=false,continuous=0,breakDue=false,request=0,err='',waiting=false,run=null;
 let pendingMorning=null;
 const add=(v,n)=>Math.round(((Number.isFinite(v)&&v>=0?v:0)+n)*1000)/1000;
 const dateAt=t=>{
   const d=new Date(t);
   return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 };
 function credit(d,seconds){
   // Never create a study day because a paused window was left open overnight.
   if(seconds<=0||(paused&&!(st.days[d]?.seconds>0)))return;
   const rec=stats(d);
   rec.stay=add(rec.stay,seconds);
   // Older versions incremented stay and seconds together. Keep a paired
   // observation window separate so their unobserved pauses are never inferred.
   rec.trackedActive=add(rec.trackedActive,paused?0:seconds);
   rec.trackedStay=add(rec.trackedStay,seconds);
   if(paused)return;
   rec.id=run?.t.bookId||st.current;
   rec.seconds=add(rec.seconds,seconds);
   rec.lastStudy=Date.now();
   if(!run&&st.route==='book'&&typeof visibleBlock==='function'){
     const view=page.getBoundingClientRect();
     const section=visibleBlock(view.top+Math.min(160,view.height*.32))?.closest?.('section.sc')?.id.slice(2);
     if(section&&book.sections.some(s=>s.id===section)){
       const seen=rec.readSections??={};
       const ids=seen[book.id]??=[];
       if(!ids.includes(section))ids.push(section);
       rec.lastSection=section;
     }
   }
 }
 function record(){
   const time=Date.now(),from=tickAt;
   tickAt=time;

   if(document.querySelector('.paperSession')||globalThis.StudyDesk?.blockStatus?.().due?.since||globalThis.MeetLuma?.active()||Exam.visible()||!st||!book||(paused&&blurAt!==null)||(!run&&(!reader()||panel.open)))return;
   // A sleeping WebView can deliver the five-second native pause much later.
   const until=blurAt===null?time:Math.min(time,blurAt+5000);
   const delta=(until-from)/1000;
   if(!Number.isFinite(delta)||delta<=0||delta>15)return;
   // The last five credited seconds may be days before the actual wake time.
   const midnight=new Date(until).setHours(0,0,0,0);
   const prior=Math.max(0,Math.min(until,midnight)-from)/1000;
   if(prior)credit(dateAt(from),prior);
   credit(dateAt(until),delta-prior);
   if(!paused){
     continuous+=delta;
     if(!run)u.seconds=add(u.seconds,delta);
     if(continuous>=2400)breakDue=true;
   }
   if(time-wallAt>30000){wallAt=time;save();}
 }
 function blur(){
   globalThis.CheckIn?.away(true);
   record();
   if(blurAt===null)blurAt=tickAt;
 }
 function active(){
   globalThis.CheckIn?.away(false);
   const away=blurAt===null?0:Date.now()-blurAt;
   record();blurAt=null;
   if(autoPaused)resume();
   if(away>=300000){continuous=0;breakDue=false;$('#breakHint')?.remove();}
   rollover();
 }
 let autoPaused=false,restingNow=false;
 function resume(){
   if(paused)record();
   paused=false;autoPaused=false;restingNow=false;tickAt=Date.now();
 }
 function pause(){
   if(!reader()&&!run)return;
   if(!paused)autoPaused=blurAt!==null;
   record();paused=true;host('stop');
   save(true);
 }
 function rest(){
   pause();restingNow=true;autoPaused=false;continuous=0;breakDue=false;
   if(globalThis.Companion)return Companion.rest();
   show('<h2>休息一下</h2>'+act('restDone','继续学习','primary'));
 }
 function suggest(){
   if(!breakDue||panel.open||$('#breakHint'))return;
   const el=document.createElement('div');el.id='breakHint';
   el.innerHTML=`已经连续学习约 ${Math.round(continuous/60)} 分钟 ${act('rest','休息一下','link')}${act('later','稍后')}`;
   document.body.append(el);
 }
 let section='';
 function onScroll(){
   if(st.route!=='book')return;
   const id=$$('.sc').find(n=>n.getBoundingClientRect().bottom>70)?.id;
   if(breakDue&&section&&section!==id)suggest();
   section=id;
 }
 function clearRun(){
   if(typeof Relearn!=='undefined'&&Relearn.retain(run,st,day()))save(true);
   record();run=null;
 }
 function rollover(){
   if(globalThis.MeetLuma?.active()||!st||!books.length||!st.plan||st.plan.day===day()||blurAt!==null||panel.open||Exam.visible())return;
   // Never replace an open lesson, draft or review while the user is working.
   if(reader())return;
   cancelPending();Tutor.leave();st.route='start';st.day=day();st.resume=u?.route||'book';
   ensure();save(true);opening();void propose();
 }
 function begin(){
   tickAt=wallAt=Date.now();
   setInterval(()=>{record();void globalThis.StudyDesk?.checkBlocks?.().catch(failure);if(document.querySelector('.paperSession')||globalThis.StudyDesk?.blockStatus?.().due?.since)return;rollover();morningIdle();},5000);
   page.addEventListener('scroll',onScroll,{passive:true});
   panel.addEventListener('close',()=>{
     if(panel.open)return;
     const reviewed=run?.drafts?.['@checked']&&run.day===day();
     if(run)record();
     if(reviewed&&typeof Relearn!=='undefined'&&Relearn.retain(run,st,day()))save(true);
     tickAt=Date.now();run=null;if(restingNow)resume();rollover();
     // Esc may close the explanation without pressing the continuation button.
     if(reviewed&&book&&!reader()&&!Exam.visible())opening();
   });
   document.addEventListener('close',e=>{
     if(e.target.id==='examRoom'){
       tickAt=Date.now();rollover();
       const offer=$('#paperOffer');
       if(offer){const {p,next}=agenda();offer.innerHTML=dueLink()||(next?'':reserveLink(paperSlot(p)));}
     }
   },true);
   if(!books.length)return;
   const previous=st.previousPlan,plan=st.plan,fresh=plan?.day!==day();
   // Replacing a built-in on the same day can invalidate both cached plans.
   // Save the local replacement without sending a second planning request.
   if(ensure()!==plan||previous!==st.previousPlan)save(true);
   if(fresh&&st.route==='start'&&!(Array.isArray(st.exams?.attempts)&&st.exams.attempts.some(a=>a&&a.status==='running')))void propose();
 }
 function summary(){
   const yesterday=day(-1),y=st.days[yesterday],b=find(y?.id);
   const studied=books.filter(c=>st.units[c.id]?.completed===yesterday);
   const revised=books.filter(c=>!st.units[c.id]?.completed&&st.units[c.id]?.revision?.prior===yesterday);
   const weak=new Set();
   let reviewed=0,submitted=0,recovered=0;
   for(const c of books)for(const q of c.questions){
     const rec=st.units[c.id],a=rec?.answers?.[q.id],r=rec?.reviews?.[q.id];
     if(a?.flagged||q.flagged)continue;
     const first=a?.first&&a.firstDay===yesterday,replay=r?.day===yesterday;
     if(first)submitted++;
     if(replay)reviewed++;
     if(replay&&a?.done&&q.kind!=='written'&&!a.written&&Core.difficult(q,a)&&
        r.correct===true&&r.guess===false&&r.limited===false&&r.streak>0)recovered++;
     if(replay?(!r.correct||r.limited||r.guess):first&&Core.difficult(q,a)){
       const section=(typeof Recall!=='undefined'&&Recall.lookup?.(c,q)?.section)||c.sections.find(s=>s.id===q.section);
       if(section?.title)weak.add(section.title);
     }
   }
   const submits=y?.submits||submitted;
   reviewed=y?.reviewed||reviewed;
   const progress=studied.length||revised.length?'昨天读完了 '+(studied.length+revised.length)+' 个单元'+
     (revised.length?'，其中 '+revised.length+' 个有更新待补。':'。'):
     b&&!reviewed&&(y?.seconds>0||submits)?'昨天读到《'+b.title+'》。':
     !submits&&!reviewed&&y?.seconds>=60?'昨天学习了 '+clock(Math.floor(y.seconds/60))+'。':'';
   return {progress,submits,reviewed,recovered,weak:[...weak],has:!!(progress||submits||reviewed)};
 }
 function brief(y=summary()){
   return y.has?(y.progress||'昨天')+(y.submits?'提交了 '+y.submits+' 道题。':'')+
     (y.reviewed?'重练了 '+y.reviewed+' 道题。':'')+
     (y.recovered?'其中 '+y.recovered+' 道之前卡住的题，这次独立答对了。':'')+
     (y.weak.length?'其中涉及「'+y.weak[0]+'」。':''):'';
 }
 function dueLink(){
   return typeof examDueLinks==='function'&&st.earlyEnd!==day()?examDueLinks():'';
 }
 function paperSlot(current){
   if(typeof reservedPapers==='undefined'||!Vaults.personal()||!books.length||st.earlyEnd===day())return;
   const plan=current||ensure(),cfg=plan.settings;
   // The full paper is an alternative to optional practice. Never displace a core task.
   const needed=plan.tasks.reduce((n,t)=>n+(t.done||t.optional?0:t.minutes),0);
   const room=Math.min(cfg.extra,plan.remainingTotal-needed);
   if(room<=0||needed>plan.remainingCore)return;
   return Exam.suggestion(reservedPapers,st.exams,cfg,day(),new Set(books.filter(b=>!Planner.held(st,'subject:'+b.subject,day())).map(b=>b.subject)),plan.tasks,room,
     new Date(day()+'T00:00:00').getTime(),now().nowMinutes);
 }
 function reserveLink(slot){
   if(!slot)return '';
   const label=slot.subject+(slot.subject==='信息技术'?' · 读题练习':' · 整卷练习');
   return row('reserve:'+slot.id,label,(slot.later?'稍后做':'可选巩固')+'　'+clock(slot.minutes)+' · 查看准备事项','read');
 }
 function nextLine(t){
   return t?'接下来　'+name(t)+' · '+(t.partial?'先学 ':'约 ')+clock(t.minutes):'';
 }
 function elapsedLine(){
   const seconds=st.days[day()]?.seconds;
   return seconds>=60?'已学 '+clock(Math.floor(seconds/60)):seconds>0?'已学不到 1 分钟':'';
 }
 function resting(p){
   if(st.deferredStudy?.from===p.day&&st.studyLimits?.[p.day]===0)return "今天未完成的任务已顺延";
   const settings=p.settings;
   const choices=[...new Set(books.map(b=>b.subject))].map(subject=>
     Planner.subjectPlan(settings,subject,p.day,now())).filter(x=>x.enabled);
   if(!choices.length)return '尚未选择排课科目';
   if(choices.every(x=>x.finished))return '已选科目的考试都已结束';
   const core=p.tasks.filter(t=>!t.optional);
   if(core.length&&core.every(t=>t.done))return '核心任务已完成';
   if(p.limitReached){
     if(p.remainingCore>0)return '剩余时间不够做一组复习';
     return p.exhausted?'学习时间已结束':'核心学习时间已用完';
   }
   return '没有待学的任务';
 }
 function statusLine(ended=false,morning=false){
   if(ended)return '';
   if(waiting)return morning?'正在排课，你可以先开始学习。':'正在排课，随时可以按本机计划开始。';
   if(err)return st.plan.change?'沿用本机计划。'+st.plan.change:err;
   if(st.plan.change)return st.plan.change;
   return morning&&st.plan.source==='ai'?'计划已排好。想继续聊也可以。':'';
 }
 function changeControls(){
   if(!st.plan.change)return '';
   return act('planChanges','查看调整','link')+(st.previousPlan?act('undoPlan','撤销调整','link'):'');
 }
 function startButton(t,done,add,morning){
   if(t)return act('begin',done?'继续学习':!morning&&t.kind==='review'?'开始复习':'开始学习','primary');
   if(add)return act('extra',add.kind==='review'?'再练一组':'再学一节','primary');
   return act('today','查看今日安排','primary');
 }
 function opening(){
   if(globalThis.MeetLuma?.active())return;
   pendingMorning=null;
   
   if(!book)return start();
   // Rollover and returning from a sheet can bypass reader.render().
   if(!reader()&&typeof floating!=='undefined'&&floating.firstElementChild){
     globalThis.PenGlass?.detach();floating.replaceChildren();
   }
   if(globalThis.CheckIn?.active())return CheckIn.mount({...agenda(),waiting,err});
   const {p,next:t,extra:add}=agenda();
   const finished=st.route==='end',ended=st.earlyEnd===day(),idle=ended||!t;
   const manual=finished&&!p.tasks.some(t=>t.bookId===book.id);
   const follow=manual?Courses.next(book,books,st.units):null;
   // Finishing a unit used to rescan every question in the library for
   // yesterday's recap, even though the recap is never shown on this screen.
   const y=!idle&&!finished?summary():null;
   const morning=!!y?.has,returning=morning&&p.morningSeen===true;
   const first=st.route==='start'&&!morning&&!st.days[day()]?.submits;
   const title=idle?'今天先到这里':finished?'这个单元读完了':returning?'继续今天的学习':
     morning?'接着聊聊吧':first?t.title:'继续今天的学习';
   const recap=morning&&globalThis.CheckIn?.opening?.(CheckIn.yesterday());
   const line=morning?(recap?[recap.reply,recap.check].filter(Boolean).join('\n'):brief(y)):'';
   const sub=idle?[ended?'已保存学习进度':resting(p),elapsedLine()].filter(Boolean).join(' · '):
     finished?nextLine(t):morning?line:
     (first?(t.kind==='review'?'回顾 · ':'')+t.subject:name(t))+' · '+(t.partial?'先学 ':'约 ')+clock(t.minutes);
   const showToday=!ended&&(t||add),slot=idle&&!ended&&paperSlot(p);
   const alternate=follow&&follow.subject===book.subject&&follow.id!==(t||add)?.bookId?
     act('switch:'+follow.id,'同科下一单元 · '+safe(follow.title),'link'):'';
   const more=finished||idle?'<button class="link dayMore" popovertarget="dayOptions">更多</button><div id="dayOptions" popover="auto" role="group" aria-label="更多操作">'+
     (finished?act('book','回看本单元','link'):'')+alternate+act('books','课程目录','link')+
     '</div>':act('books','课程目录','link');
   page.innerHTML=`<div class="welcome"><div class="intro daily${finished||idle?' settled':''}${idle?' idle':''}${morning?' conversation':' readingStart'}">${mascot()}
     <small>${new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}</small>
     <h1>${safe(title)}</h1>${returning?'<details class="yesterdaySummary"><summary>昨天的学习情况</summary><p>'+safe(sub)+'</p></details>':'<p>'+safe(sub)+'</p>'}
     ${morning?'<div id="morning"></div><p class="nextCourse" id="nextLine">'+(waiting?'':safe(nextLine(t)))+'</p>':''}
     <small id="statusPlan" role="status">${safe(statusLine(ended,morning))}</small>
     ${globalThis.Keepsakes?.badge()||''}
     <div id="changePlan" ${p.change&&!ended?'':'hidden'}>${changeControls()}</div>
     <div id="dayStart">${startButton(ended?null:t,finished,ended?null:add,morning)}</div>
     <div id="paperOffer">${dueLink()||reserveLink(slot)}</div>
     <div class="dayLinks">${showToday?act('today','今日安排','link'):''}${more}</div>
     </div></div>`;
   const options=$('#dayOptions');
   if(options?.addEventListener){
     const button=$('.dayMore');
     const place=()=>{
       if(!options.matches(':popover-open'))return;
       const r=button.getBoundingClientRect();
       const below=innerHeight-r.bottom-14,above=r.top-14;
       const up=below<options.scrollHeight+2&&above>below;
       const side=up&&innerWidth-r.right>options.offsetWidth+16;
       options.style.transformOrigin=side?'left center':up?'center bottom':'center top';
       options.style.maxHeight=Math.max(0,side?innerHeight-16:up?above:below)+'px';
       if(side){
         options.style.left=(r.right+8)+'px';
         options.style.top=Math.max(8,Math.min(innerHeight-options.offsetHeight-8,r.top+(r.height-options.offsetHeight)/2))+'px';
         return;
       }
       options.style.left=Math.max(8,Math.min(innerWidth-options.offsetWidth-8,r.left+(r.width-options.offsetWidth)/2))+'px';
       options.style.top=(up?r.top-options.offsetHeight-6:r.bottom+6)+'px';
     };
     options.addEventListener('beforetoggle',e=>{
       if(e.newState==='open')requestAnimationFrame(place);
     });
     options.addEventListener('toggle',place);
     options.addEventListener('click',()=>options.hidePopover());
   }
   if(morning){
     if(!returning){p.morningSeen=true;save(true);}
     Tutor.morning(line);
     $('#morning')?.addEventListener?.('input',morningIdle);
   }
   if(finished&&!idle)suggest();
 }
 // A plan can arrive during recording, while a transcript is being edited,
 // while waiting for an answer or while an answer is still being spoken.
 // Update the adjacent controls in place only after this turn is over.
 function morningIdle(){
   if(!pendingMorning)return;
   if(pendingMorning!==$('#morning')||reader()||run||Exam.visible()||st.plan?.day!==day()){
     pendingMorning=null;return;
   }
   refreshBanner();
 }
 function refreshBanner(){
   const area=$('#morning'),field=$('#morning input');
   if(area&&(Tutor.morningBusy?.()||field?.disabled||field?.value?.trim()||$('#micInfo')||
     typeof Guide!=='undefined'&&Guide.active?.())){
     pendingMorning=area;return;
   }
   pendingMorning=null;
   if(!$('#statusPlan'))return;
   if(globalThis.CheckIn?.active())return CheckIn.update({...agenda(),waiting,err});
   const {p,next:t,extra:add}=agenda(),changed=$('#changePlan');
   $('#statusPlan').textContent=statusLine(st.earlyEnd===day(),!!area);
   if($('#nextLine'))$('#nextLine').textContent=waiting?'':nextLine(t)||resting(p);
   if(changed){
     changed.hidden=!st.plan.change;
     changed.innerHTML=changeControls();
   }
   const start=$('#dayStart');
   if(start){
     const key=t?'begin':add?'extra':'today';
     if(!start.querySelector('[data-act="'+key+'"]'))start.innerHTML=startButton(t,false,add,!!area);
   }
   if($('#paperOffer'))$('#paperOffer').innerHTML=dueLink()||(!t?reserveLink(paperSlot(p)):'');
 }
 function refreshOpening(){
   if(reader()||Exam.visible()||run||!book)return;
   if($('#morning'))refreshBanner();else opening();
 }
 async function propose(){
   if(globalThis.MeetLuma?.active()||globalThis.CheckIn?.pending?.()||waiting||!Tutor.enabled('plan')||!books.length)return;
   const token=++request;
   const date=day(),route=st.route,current=st.current;
   const x=Planner.summary(books,st,date,now()),stamp=JSON.stringify(x.tasks);
   const original=st.plan;
   if(original.exhausted||original.userOrder?.length||!x.tasks?.length)return;
   waiting=true;err='';refreshBanner();
   try{
     const result=await Tutor.ask('plan',x);
     if(token!==request||day()!==date||route!==st.route||current!==st.current||run||original!==st.plan||
        JSON.stringify(Planner.summary(books,st,date,now()).tasks)!==stamp||original.exhausted)return;
     if(!Planner.applyAI(books,st,result,now()))err='建议与学习进度不符，沿用本机计划';
     else save(true);
   }catch(e){if(token===request)err='本次未能取得排课建议，沿用本机计划。';}
   finally{if(token===request){
     waiting=false;
     if(day()!==date)rollover();
     else{
       refreshOpening();
       if($('#todaySheet'))sheet();
     }
   }}
 }
 function cancelPending(){request++;waiting=false;err='';pendingMorning=null;}
 function arrange(ids){
   record();
   const ok=ids?Planner.arrange(books,st,day(),ids,now()):st.plan?.day===day()&&st.plan?.changeReason==='按你说的顺序调整'&&Planner.undo(st,books,now());
   if(!ok)return false;
   cancelPending();st.earlyEnd=null;save(true);refreshBanner();return true;
 }
 function replan(manual=true,online=true){
   cancelPending();Planner.replan(books,st,day(),now());
   if(manual)st.earlyEnd=null;
   const saved=save(true);if(online)void propose();
   if(!waiting&&$('#morning')&&!run)refreshBanner();
   return saved;
 }
 function boundary(){
   record();
   if(!books.length)return;
   const fresh=st.plan?.day!==day();
   if(fresh){cancelPending();ensure();save(true);void propose();return;}
   if(Planner.needsReplan(books,st,day(),now())&&Date.now()-(st.lastReplan||0)>1800000){
     st.lastReplan=Date.now();replan(false);return true;
   }
 }
 function launch(extra=false,selected=null){
   if(!selected&&globalThis.StudyDesk?.startBlock?.())return;
   record();cancelPending();resume();
   Tutor.leave();
   st.earlyEnd=null;
   const task=selected||upcoming(extra);
   if(panel.open)panel.close();
   const welcome=globalThis.CheckIn?.active?.();
   globalThis.CheckIn?.close();
   if(welcome&&task?.kind!=='learn')opening();
   if(task?.kind==='focus'){
     const b=find(task.bookId);
     if(!b)return sheet();
     const parts=b.sections.filter(s=>task.sections.includes(s.id));
     const content=parts.map(s=>'<h3>'+safe(s.title)+'</h3>'+s.body.slice(0,s.body.findIndex(p=>p.startsWith('###'))<0?undefined:s.body.findIndex(p=>p.startsWith('###'))).map(p=>'<p>'+rich(p)+'</p>').join('')+table(s.table,s.id)).join('');
     show('<h2>'+safe(task.subject)+' · 加强复习</h2><div class="focusReading">'+content+'</div><div class="foot">'+act('finishFocus','回顾完了','primary')+'</div>');
     run={t:task,day:day(),plan:st.plan};
     return;
   }
   if(task?.kind==='review')return practice(task);
   const lesson=task&&find(task.bookId);
   if(lesson)return switchTo(...Core.resumePath(lesson,st.units[lesson.id],s=>Planner.allowed(st,lesson,s,day())));
   sheet();
 }
 function sheet(expandChanges=false){
   const status=globalThis.StudyDesk?.blockStatus?.(),slot=status?.entry;
   const listBlock=status?.late?'<button class="todayBooks" data-act="paperPlans">英语 · '+safe(status.g.date)+' 待补排</button>':slot?'<button class="todayBooks" data-act="paperPlans"><b>英语 · 纸书</b>'+slot.rows.map(r=>'<span data-plan="'+r.id+'">'+(r.done?'✓ ':'')+safe(r.name)+'</span>').join('')+'</button>':'';
   if(!books.length)return show('<h2>今日安排</h2>'+listBlock+row('import','打开资料'));
   const {p,next,extra}=agenda();
   const list=p.tasks, pending=list.filter(t=>!t.done&&!t.optional);
   const amount=Math.min(p.remainingCore,pending.reduce((s,t)=>s+t.minutes,0));
   const cfg=p.settings,selected=$('#planDetail')?.open;
   const keepPosition=$('#todaySheet')?panel.scrollTop:0;
   const expanded=expandChanges||$('#planChanges')?.open;
   const changes=p.change?Planner.changes(st.previousPlan,p):[];
   const change=p.change?'<div class="planChange">'+
     (changes.length?'<details id="planChanges" '+(expanded?'open':'')+'><summary>'+safe(p.change)+'</summary><ul>'+
       changes.map(x=>'<li>'+safe(x.detail)+'</li>').join('')+'</ul></details>':'<p>'+safe(p.change)+'</p>')+
     (st.previousPlan?act('undoPlan','撤销调整','link'):'')+'</div>':'';
   const timeline=Subjects.deadlines(cfg,day(),now());

   const taskList=optional=>list.filter(t=>!!t.optional===optional).map(t=>{
     const current=t.id===(next||extra)?.id;
     const item=current?(next||extra):t;
     const note=item.partial?'先学 ':item.focus?'重点 ': '';
     return `<li class="${t.done?'finished':current?'current':''}"><span>${safe(name(t))}</span><small>${t.done?'已完成':note+clock(item.minutes)}</small></li>`;
   }).join('');
   const active=next||extra;
   const left=next&&amount>0?'核心任务还需约 '+clock(amount):extra?'可选 · '+name(extra)+' · '+clock(extra.minutes):'';
   const description=[elapsedLine(),left].filter(Boolean).join('　·　');
   const cta=next?act('begin','继续学习','primary'):extra?
     act('extra',extra.kind==='review'?'再练一组':'再学一节','primary'):act('planPrefs','调整排课设置','primary');
   const risks=p.risks.filter(x=>!x.startsWith('今天的核心时间已用完'));
   risks.sort((a,b)=>Number(b.includes('还差至少'))-Number(a.includes('还差至少')));
   const revealRisk=risks.length>0&&(!!active||!!cfg.subjects||!!st.days[day()]?.strengthen);
   const rest=act('short','我现在学不进去','link')+act('rest','休息一下','link')+
     (st.earlyEnd===day()?'':act('endDay','今天先到这里','link'));
   show(`<div id="todaySheet" class="${active?'studying':'atRest'}"><h2>今日安排</h2>
     ${listBlock}
     <p class="lead">${safe(next?name(next):resting(p))}</p>
     ${description?'<small class="dayEstimate">'+safe(description)+'</small>':''}
     <div class="dayAction">${cta}</div>
     ${globalThis.Keepsakes?.badge()||''}
     ${dueLink()||reserveLink(paperSlot(p))}
     ${change}
     ${err||waiting?'<small role="status">'+safe(err||statusLine())+'</small>':''}
     ${revealRisk?'<p class="dim">'+safe(risks[0])+'</p>':''}
     <details id="planDetail" ${selected?'open':''}><summary>查看安排和截止日期</summary>
       <p class="dim">${safe(waiting?'排课中…':err||(p.source==='user'?'按你的顺序':p.source==='ai'?'AI 排课 · 已在本机核对':'本机排课'))}</p>
       ${list.some(t=>!t.optional)?'<ol class="tasklist">'+taskList(false)+'</ol>':''}
       ${list.some(t=>t.optional)?'<h3>可选巩固</h3><ol class="tasklist">'+taskList(true)+'</ol>':''}
       <h3>考试时间</h3><ol class="tasklist">${timeline}</ol>
       ${risks.slice(revealRisk?1:0).map(s=>'<p class="dim">'+safe(s)+'</p>').join('')}
       <div class="dayTools">${active?act('planPrefs','排课设置','link'):''}${act('replan','重新安排','link')}${!active?act('books','课程目录','link'):''}</div>
       ${!active?'<div class="dayTools">'+rest+'</div>':''}
     </details>
     ${active?'<div class="dayTools">'+rest+'</div>':''}</div>`);
   if(keepPosition)panel.scrollTop=keepPosition;
 }
 function prefs(highlight=[]){
   const previous=$('#deadlineDesk')?'deadlines':$('#calendarDesk')?'calendar':'';
   Subjects.edit(async settings=>{
     const form=$('#planPrefs');
     if(!await StudyDesk.persist('planSettings',settings))return toast('设置未保存，请重试');
     if(!form?.isConnected)return;
     if(books.length){refreshOpening();if(previous)StudyDesk.open(previous);else if(!Panels.returnToPrefs())sheet();}
     else Panels.dismiss();
   },highlight);
 }
 function practice(t,standalone=false){
   const b=find(t.bookId);
   if(!b)return sheet();
   const rec=Core.unit(st,b.id);
   const key=day()+'/'+b.id+'/'+t.id;
   // A replan can assign a different subset of the same unit. Never apply the
   // previous subset's "checked" state to still-unanswered questions.
   if(!standalone&&st.recallDrafts?.[key]?.['@checked'])delete st.recallDrafts[key]['@checked'];
   const byId=new Map(b.questions.map(q=>[q.id,q]));
   const qs=(t.questionIds||[]).map(id=>byId.get(id)).filter(q=>q&&!q.flagged&&(q.kind!=='written'||Written.available(q))&&
     rec.answers[q.id]?.done&&!rec.answers[q.id].removedFromReview&&!rec.answers[q.id].flagged&&(standalone||rec.reviews?.[q.id]?.day!==day()));
   if(!qs.length||t.kind==='warmup'){
     const section=b.sections.find(s=>s.id===t.sectionId)||b.sections[0];
     // Never include the solution of a worked example in a brief recall prompt.
     const intro=s=>{
       const cut=s.body.findIndex(x=>/^### |^【例|^(?:\*\*)?(?:本机资料)?(?:例题|答案|讲解|解析)/.test(x));
       return s.body.slice(0,cut<0?3:Math.min(cut,3));
     };
     const s=intro(section).length?section:b.sections.find(x=>intro(x).length);
     if(!s)return show('<h2>先歇一会儿</h2><p>这一单元没有可单独回顾的正文。</p>'+act('rest','休息一下','link'));
     const text=intro(s);
     const includeTable=!s.body.some(x=>/^### .*例题|^【例|^(?:\*\*)?(?:本机资料)?(?:例题|答案|讲解|解析)/.test(x));
     show(`<h2>${t.kind==='warmup'?'三分钟回顾':'回顾课文'}</h2><small>${safe(b.subject+'　/　'+b.title)}</small>
       <h3>${safe(s.title)}</h3>${text.map(x=>'<p>'+rich(x)+'</p>').join('')}${includeTable?table(s.table,s.id):''}
       <div class="foot">${act('rest','休息一下','link')}${act('finishReview',standalone?'回到原处':'读完了','primary')}</div>`);
     run={t,standalone,qs:[],rec,day:day(),plan:st.plan};return;
   }
   st.recallDrafts??={};
   for(const k of Object.keys(st.recallDrafts))if(!k.startsWith(day()+'/'))delete st.recallDrafts[k];
   if(!st.recallDrafts[key]||typeof st.recallDrafts[key]!=='object')st.recallDrafts[key]={};
   const drafts=st.recallDrafts[key];
   show(`<h2>${safe(b.title)}</h2><small>做过的资料题 · 首次作答不会改动，本次只作复习</small>
     ${qs.map((q,i)=>`<section class="retry" data-retry="${i}"><h3>${i+1}.　${rich(q.stem)}</h3>
     ${q.material?`<figure><figcaption>${safe(q.material.caption||'')}</figcaption><img alt="${safe(q.material.alt||'题图')}" src="data:image/png;base64,${q.material.png}">
       ${q.material.text&&q.material.text!==q.stem?'<p>'+rich(q.material.text)+'</p>':''}${q.material.note?'<small>'+safe(q.material.note)+'</small>':''}</figure>`:''}
     ${q.kind==='written'?Written.entry(drafts[q.id],i,true):`${q.options.map((o,j)=>`<label><input type="radio" name="retry${i}" value="${j}" ${drafts[q.id]===j?'checked':''}><span>${letter(j)}.　${rich(o)}</span></label>`).join('')}
     <label><input type="radio" name="retry${i}" value="-1" ${drafts[q.id]===-1?'checked':''}>不会</label>
     <label class="replayGuess"><input type="checkbox" ${drafts['@guess:'+q.id]?'checked':''}>蒙的</label>`}
     <div class="reviewAnswer" hidden></div></section>`).join('')}
     <p class="bad" role="alert"></p><div class="foot">${act('close','暂时退出','link')}${act('finishReview','核对答案','primary')}</div>`);
   panel.classList.add('recall');
   run={t,standalone,qs,rec,drafts,key,day:day(),plan:st.plan};
   for(const node of $$('.retry .writtenEntry')){
     const q=qs[Number(node.closest('.retry').dataset.retry)];
     const a=drafts[q.id]??={};
     node.oninput=e=>{Written.edit(node,e.target,a);save(!e.target.matches('textarea'));};
   }
   for(const el of $$('.retry input:not(.onPaper):not(.dontKnow)'))el.onchange=()=>{
     const id=qs[Number(el.closest('.retry').dataset.retry)].id;
     if(el.type==='checkbox')drafts['@guess:'+id]=el.checked;
     else drafts[id]=Number(el.value);
     save(true);
   };
   if(typeof Variant!=='undefined')Variant.prepare(b,run);
   if(drafts['@checked']===true)checkReview(false);
 }
 function offerRecall(session,out,i){
   if(typeof Relearn==='undefined'||!out.querySelector)return;
   const b=find(session.t.bookId),date=day();
   if(!b)return;
   const live=()=>run===session&&panel.open&&date===day();
   Relearn.attach(out,session,b,st,date,i,live,(source,other,draft)=>{
     const d=stats(),reviews=session.rec.reviews;
     d.id=b.id;d.reviewed=(d.reviewed||0)+1;
     d.relearned??={};
     (d.relearned[b.id]??=[]).push(source.id);
     const result=reviews[other.id]=Recall.review(reviews[other.id],date,draft.pick===other.key,
       !!draft.guess,draft.pick===-1);
     save(true);
     return result;
   },save);
 }
 function checkReview(commit){
   const {qs,drafts,rec}=run;
   const missing=qs.findIndex(q=>q.kind==='written'?!Written.ready(drafts[q.id]):!Number.isInteger(drafts[q.id])||drafts[q.id]<-1||drafts[q.id]>=q.options.length);
   if(missing!==-1){
     $('#panel .bad').textContent='还有未作答的题，可以先退出，已写的内容会保留。';
     $('.retry[data-retry="'+missing+'"] :is(textarea,input)').focus();return;
   }
   $('#panel .bad').textContent='';
   rec.reviews??={};
   qs.forEach((q,i)=>{
     const el=$('.retry[data-retry="'+i+'"]'),out=el.querySelector('.reviewAnswer');
     if(q.kind==='written'){
       const a=drafts[q.id],session=run;
       if(!a.done)Written.submit(q,a,!!a.skip);
       const entry=el.querySelector('.writtenEntry');
       if(entry)entry.outerHTML=Written.entry(a,i,true);
       out.innerHTML='<small class="writtenStatus" role="status">'+(a.skipped?'不会，先看参考答案':Written.summary(q,a))+'</small>'+Written.changeSummary(rec.answers[q.id]?.first,a.first)+Written.tools(q,a)+Written.reference(q,a);
       out.hidden=false;
       const commitWritten=()=>{
         if(run!==session||!panel.open||a.selfCheck==='pending')return;
         // Changing a self-assessment replaces this attempt. Persist its
         // baseline because the learner may close and reopen before finishing.
         const prev=Object.hasOwn(a,'originalReview')?a.originalReview:rec.reviews[q.id];
         if(!a.reviewed){
           a.originalReview=prev??null;
           const d=stats();d.id=session.t.bookId;d.reviewed=(d.reviewed||0)+1;
           a.reviewed=true;
         }
         rec.reviews[q.id]=Recall.writtenReview(prev,day(),a.selfCheck,a.skipped);
         offerRecall(session,out,i);
         save(true);
       };
       if(a.skipped&&!a.reviewed)commitWritten();
       else if(a.reviewed)offerRecall(session,out,i);
       out.onclick=e=>{
         if(run!==session)return;
         if(e.target.matches('[data-compare]'))return void Written.compare(e.target,q,a,commitWritten);
         if(!e.target.matches('[data-rating]'))return;
         if(a.reviewed&&a.selfCheck===e.target.dataset.rating)return;
         if(Written.changeAssessment(el,e.target,q,a))commitWritten();
       };
       out.onchange=e=>{if(run===session&&Written.changeAssessment(el,e.target,q,a))save(true);};
       return;
     }
     const correct=drafts[q.id]===q.key,guess=!!drafts['@guess:'+q.id]&&drafts[q.id]!==-1;
     out.innerHTML=`<strong>${correct?(guess?'蒙对了，还需再练':'答对了'):'参考答案　'+letter(q.key)}</strong><p>${rich(q.reason)}</p><p>${rich(q.detail)}</p>${q.evidence?'<details class="retryOrigin"><summary>出处</summary><small>'+safe(q.evidence)+'</small></details>':''}${!correct||guess?Recall.recap(find(run.t.bookId),q,true):''}`;
     const first=rec.answers[q.id]?.first?.pick;
     const choice=n=>Number.isInteger(n)&&n>=0&&n<q.options.length?letter(n):'未选';
     out.insertAdjacentHTML('afterbegin','<small>首答 '+choice(first)+' → 本次 '+choice(drafts[q.id])+' · 仅对照选项</small>');
     if(!correct||guess)ImportGuide.review(out,q,drafts[q.id],guess);
     out.hidden=false;el.querySelectorAll('input').forEach(x=>x.disabled=true);
     if(commit){
       const prev=rec.reviews[q.id];
       rec.reviews[q.id]=Recall.review(prev,day(),correct,guess,drafts[q.id]===-1);
       const d=stats();d.id=run.t.bookId;d.reviewed=(d.reviewed||0)+1;
     }
   });
   qs.forEach((q,i)=>{
     if(q.kind!=='written'&&drafts[q.id]!==q.key&&drafts[q.id]!==-1&&typeof Relearn!=='undefined'){
       const out=$('.retry[data-retry="'+i+'"]').querySelector('.reviewAnswer');
       offerRecall(run,out,i);
     }
   });
   drafts['@checked']=true;run.showVariant?.();
   if(commit){
     const i=qs.findIndex(q=>q.kind!=='written'&&drafts[q.id]===q.key&&!drafts['@guess:'+q.id]);
     if(i>=0)globalThis.LumaMotion?.celebrate?.($('.retry[data-retry="'+i+'"] .reviewAnswer strong'));
   }
   $('#panel [data-act="finishReview"]').textContent=run.standalone?'返回':'继续学习　→';
   panel.scrollTop=0;save(true);
 }
 function finish(){
   if(!run)return;
   record();
   if(run.qs.length&&!run.drafts['@checked'])return checkReview(true);
   const r=run;
   const missing=r.qs.findIndex(q=>q.kind==='written'&&r.drafts[q.id]?.selfCheck==='pending');
   if(missing>=0){
     $('#panel .bad').textContent='第 '+(missing+1)+' 题还没核对。可以先退出，稍后再核对。';
     $('.retry[data-retry="'+missing+'"] [data-rating]')?.focus();return;
   }
   if(r.key){
     // A shorter replan may have omitted some selections made before pausing.
     for(const q of r.qs){delete r.drafts[q.id];delete r.drafts['@guess:'+q.id];delete r.drafts['@relearn:'+q.id];}
     delete r.drafts['@checked'];
     if(!Object.keys(r.drafts).length)delete st.recallDrafts[r.key];
   }
   const crossed=r.day!==day();
   if(!r.standalone&&!crossed&&r.plan===st.plan&&Planner.finish(st,r.t.id))
     globalThis.Keepsakes?.earn(st,day(),Planner.completed);
   run=null;panel.close();save(true);
   if(r.standalone)return;
   if(crossed){
     if(reader()){snapshot();Drawing.end();$$('[data-model]').forEach(m=>m.stop());}
     st.resume=u?.route||'book';st.route='start';st.day=day();
     boundary();render();save(true);return;
   }
   // A late review may have just started a new proposal. Launching a lesson
   // here would immediately cancel it and hide the reason for the change.
   if(boundary()){sheet();return;}
   const next=upcoming();
   if(next)launch(false,next);
   else {if(reader()){snapshot();Drawing.end();}st.route='end';st.resume='end';render();save(true);}
 }
 function retry(bid,qid){
   const b=find(bid),a=st.units[bid]?.answers?.[qid];
   if(!a?.done||a.removedFromReview)return switchTo(bid,'quiz','q-'+qid);
   if(Recall.moveDraft(st,day(),bid,qid))save(true);
   return practice({bookId:bid,id:'manual-'+qid,kind:'review',questionIds:[qid]},true);
 }
 function history(period){
   record();
   Records.open(books,st,day(),Recall.lookup,period);
 }
 function dispatch(op,id,anchor){
   switch(op){
    case 'today':sheet();break;
    case 'planChanges':sheet(true);break;
    case 'replan':if(waiting){toast('正在排课，稍后再试');break;}replan();sheet();break;
    case 'undoPlan':
      ensure();
      if(!Planner.undo(st,books,now())){toast('之前的安排已失效，保留当前计划');sheet();break;}
      cancelPending();save(true);refreshOpening();if($('#todaySheet'))sheet();break;
    case 'extra':launch(true);break;
    case 'planPrefs':prefs();break;
    case 'history':history(id);break;
    case 'resumeFocus':CheckIn.back();break;
    case 'resumeHere':CheckIn.command('开始课程');break;
    case 'chatLonger':CheckIn.more(false);break;
    case 'begin':launch();break;
    case 'rest':$('#breakHint')?.remove();rest();break;
    case 'later':continuous=1800;breakDue=false;$('#breakHint')?.remove();break;
    case 'restDone':panel.close();resume();if(globalThis.CheckIn?.active())CheckIn.startCourse();break;
    case 'endDay':
      cancelPending();if(reader()){Drawing.end();snapshot();$$('[data-model]').forEach(m=>m.stop());}
      globalThis.CheckIn?.close();
      st.earlyEnd=day();st.route='start';panel.close();host('stop');save(true);render();break;
    case 'short':{
      const task=Planner.warmup(books,st,day(),now());
      if(task)practice(task,true);else show('<h2>先歇一会儿</h2><p>暂时没有学过的内容可回顾。</p>'+act('rest','休息一下','link'));
      break;
    }
    case 'makePlan':CheckIn.makePlan();break;
    case 'finishFocus':{
      if(run?.t.kind!=='focus'||run.day!==day()||run.plan!==st.plan)break;
      record();const {t}=run;
      (stats().reinforced??={})[t.bookId]=JSON.stringify(t.sections);
      if(Planner.finish(st,t.id))globalThis.Keepsakes?.earn(st,day(),Planner.completed);
      run=null;panel.close();save(true);refreshOpening();sheet();break;
    }
    case 'finishReview':finish();break;
    case 'retry':retry(id,anchor);break;
    default:return false;
   }
   return true;
 }
 return {launch,arrange,currentAgenda:()=>({...agenda(),waiting,err}),prefs,paperSlot,clearRun,begin,record,blur,active,pause,resume,opening,dispatch,boundary,replan,sheet,brief,propose,cancelPending,ensure,morningIdle};
})();
