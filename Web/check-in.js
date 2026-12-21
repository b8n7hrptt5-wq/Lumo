'use strict';
// One check-in per application launch. This is separate from switching collections
// or reloading the reader. Only the date and the return route survive a relaunch.
globalThis.CheckIn=(()=>{
 let session=null;
 function prepare(quiet=false,standalone=false){
   if((!book&&!standalone)||(Array.isArray(st.exams?.attempts)&&st.exams.attempts.some(a=>a&&a.status==='running')))return;
   close();
   const date=day(),record=st.days[date]??={id:st.current,submits:0};
   const short=standalone||!!(record.opened||record.seconds||record.submits||record.reviewed);
   const route=st.route==='start'?(record.checkInUnit===book?.id?record.checkInReturn:null):st.route;
   const first=book&&books.find(b=>b.subject===book.subject&&!st.units[b.id]?.completed&&(!st.studyPauses||Planner.schedulable(b,st,date)));
   const back=short&&book&&(!st.studyPauses||book.sections.every(s=>Planner.allowed(st,book,s,date)))&&(!first||first===book)&&['book','quiz'].includes(route)?Core.resumePath(book,st.units[book.id])[1]:null;
   record.opened=true;record.checkInReturn=back;record.checkInUnit=book?.id;
   if(back)st.resume=back;
   st.route='start';
   session={date,short,back,shown:quiet===true,id:book?.id,minutes:2,elapsed:0,last:performance.now() };
 }
 function active(){
   if(session&&(session.date!==day()||session.id!==book?.id||st.route!=='start'))close();
   return !!session;
 }
 function close(){
   if(!session)return;
   clearInterval(session.timer);session=null;globalThis.StudyDesk?.clearPaper?.();
 }
 // A complete example and the sentence explaining it are more useful than a heading.
 function excerpt(section){
   const lines=(section.body||[]).filter(p=>!/^###|^(?:\*\*)?(?:例题|解析|答案)/.test(p));
   const text=lines.join(' ').replace(/\*\*/g,'').replace(/^[•-]\s*/,'');
   const sentences=text.split(/(?<=[。！？])\s*/).filter(x=>x&&!/[?？]/.test(x));
   const lead=sentences.slice(0,3).join('');
   const rule=lines.find(p=>p.includes('**'))?.replace(/\*\*/g,'').split(/[？?]/).at(-1).trim()||'';
   const key=Array.from(lines.join(' ').matchAll(/\*\*([^*，。？！：；]{2,12})\*\*/g),m=>m[1]).find(k=>!/^(随文观察|先认符号|例题|解析|练一练|易错点|小结|提示)$/.test(k));
   const example=lead.length<=165?lead:sentences[0]||'';
   const detail=(example+(rule&&!example.includes(rule)?' '+rule:'')).trim();
   return {detail:detail.length>360?example:detail,key};
 }
 function yesterday(date=day(-1)){
   const rec=st.days[date]||{},rows=[];
   for(const b of books){
     const data=st.units[b.id]||{},seen=new Set(Array.isArray(rec.readSections?.[b.id])?rec.readSections[b.id]:[]);
     try{
       const reinforced=JSON.parse(rec.reinforced?.[b.id]||'[]');
       if(Array.isArray(reinforced))reinforced.forEach(id=>seen.add(id));
     }catch{}
     for(const q of b.questions){
       const a=data.answers?.[q.id],r=data.reviews?.[q.id];
       if(!a?.flagged&&!q.flagged&&(a?.firstDay===date||r?.day===date))seen.add(q.section);
     }
     if(!seen.size&&rec.id===b.id&&rec.seconds>0)seen.add(data.positions?.book?.section);
     for(const s of b.sections){
       if(data.completed!==date&&!seen.has(s.id)||st.studyPauses&&!Planner.allowed(st,b,s,day()))continue;
       rows.push({bookId:b.id,id:s.id,subject:b.subject,title:s.title,unit:b.title,...excerpt(s)});
     }
   }
   const recent=rows.findIndex(r=>r.bookId===rec.id&&r.id===rec.lastSection);
   if(recent>0)rows.unshift(...rows.splice(recent,1));
   return rows;
 }
 function pending(){return !!session&&!session.short&&!session.planned;}
 function storePicks(s){
   const groups=new Map();
   for(const r of st.days[s.date].strengthen||[])groups.set(r.bookId,new Set(r.sections));
   s.rows.forEach((r,i)=>{
     if(s.picks.has(i)){
       if(!groups.has(r.bookId))groups.set(r.bookId,new Set());
       groups.get(r.bookId).add(r.id);
     }else groups.get(r.bookId)?.delete(r.id);
   });
   st.days[s.date].strengthen=[...groups].filter(([,v])=>v.size).map(([bookId,v])=>({bookId,sections:[...v]}));
 }
 function discuss(text,answer={}){
   if(!active()||session.generating)return;
   const s=session,weak=/没懂|不太懂|不懂|不会|忘记|忘了|记不清|不记得|想不起|不熟|没掌握|搞混|分不清|再练|要复习|再复习|加强一下|没搞明白/.test(text);
   const skip=/不用复习|不想复习|别加|不要复习|去掉.*复习|已经掌握/.test(text);
   const picks=Array.isArray(answer.focus)&&!skip?answer.focus.filter(Number.isInteger):[];
   let matches=s.rows.map((r,i)=>[r,i]).filter(([r])=>text.includes(r.title)||r.key&&text.includes(r.key)||text.includes(topic(r).replace(/[《》]/g,''))).map(([,i])=>i);
   if(!matches.length&&(weak||skip)&&!picks.length){
     const same=s.rows.flatMap((r,i)=>text.includes(r.subject)?[i]:[]);
     if(same.length===1)matches=same;
     else if(!same.length&&s.rows.length&&/^(?:我|这个|这节|这块|这个知识点|刚才这节|刚才那个|有点|还是|有点儿|这部分|好像|完全|都)*(?:不记得|想不起|记不清|忘了|不会|没懂|不熟|不太懂|不用复习)[了的啊啦。！]*$/.test(text)){
       matches=text.includes('都')?s.rows.map((_,i)=>i):s.current!=null?[s.current]:[];
     }
   }
   if(matches.length===1)s.current=matches[0];
   const changed=[];
   s.rows.forEach((item,i)=>{
     if(skip&&matches.includes(i)){if(s.picks.delete(i))changed.push(i);}
     else if((picks.includes(i+1)||weak&&matches.includes(i))&&!s.picks.has(i)){
       changed.push(i);s.picks.add(i);
     }
   });
   if(changed.length){
     storePicks(s);Today.replan(false,false);s.offer=null;s.invited=false;
     const state=Today.currentAgenda();
     const placed=changed.every(i=>state.p?.tasks?.some(t=>t.kind==='focus'&&!t.done&&t.bookId===s.rows[i].bookId&&t.sections.includes(s.rows[i].id)));
     const line=skip?'已从今天的加强复习中移除。':placed?'今天加练'+changed.map(i=>topic(s.rows[i])).join('、')+'。':'已记下要复习的内容，当前课表暂时排不下。';
     if(answer.reply)answer.reply+=' '+line;else announce(line);
     update(state);
   }
   for(const box of page.querySelectorAll?.('[data-recap]')||[])box.checked=s.picks.has(Number(box.dataset.recap));
   if(pending()&&(answer.ready===true||/^(开始排课|生成课表|就这些|没了)[。！]?$/.test(text.trim()))){makePlan(true);return true;}
   return !!changed.length&&!answer.reply;
 }
 function makePlan(fromReply=false,direct=false){
   if(!active()||!pending())return;
   const field=$('#morning input');
   if(!fromReply&&(Tutor.morningBusy()||field?.disabled||field?.value?.trim())){field?.focus();return;}
   const s=session;
   storePicks(s);s.offer=null;
   s.planned=true;s.generating=true;s.invited=false;s.done=true;
   s.planAt=performance.now();
   $('.checkIn')?.classList?.add('planning');
   if(!direct)announce(({en:'I’ll put together today’s plan.',ja:'今日の予定を組みますね。','zh-Hant':'我來安排今天的課。'})[globalThis.LumaLanguage?.code]||(s.rows.length&&s.spoken?'好，我大致知道你掌握得怎么样了。现在给你排今天的课。':'好，我来安排今天的课。'));
   Today.replan(false,!direct);
   update(Today.currentAgenda());
 }
 function topic(r){
   if(!r)return '';
   if(r.detail?.includes('分散系'))return '分散系';
   if(r.key&&r.key.length<=9&&!/[。！：]/.test(r.key))return r.key;
   return '《'+r.title+'》';
 }
 function opening(rows,back,short=false,renew=false){
   const reply=globalThis.MeetLuma?.greeting({short,renew})||'你好呀！',first=rows[0];
   const lang=globalThis.LumaLanguage?.code,what=first?topic(first):'';
   if(lang==='en')return {reply,check:first?'Do you remember '+what+' from '+(short?'earlier today':'yesterday')+'?':short?'How are you feeling?':'Want to chat or start a lesson?'};
   if(lang==='ja')return {reply,check:first?(short?'今日':'昨日')+'学んだ「'+what+'」、覚えていますか？':short?'調子はどうですか？':'少し話しますか？ それとも始めますか？'};
   if(lang==='zh-Hant')return {reply,check:first?(short?'今天':'昨天')+'我們聊到'+what+'，還記得嗎？':short?'現在感覺怎麼樣？':'想聊聊，還是直接開始上課？'};
   if(first){
     const last=st.days[day()]?.lastStudy;
     const minutes=Math.floor((Date.now()-last)/60000);
     const when=!short?'昨天':!(minutes>=0&&minutes<1440)?'今天':minutes<2?'刚才':
       minutes<60?minutes+' 分钟前':Math.floor(minutes/60)+' 小时前';
     return {reply,check:when+'我们学了'+what+'，还记得吗？'};
   }
   if(short)return {reply,check:back==='quiz'?'刚才做题还顺利吗？':'这会儿感觉怎么样？'};
   return {reply,check:'今天想先聊点什么？也可以直接说“开始课程”。'};
 }
 function announce(line,question){
   const s=session;if(!s)return;
   s.lastLine=line;
   const prompt=$('#arrivalPrompt');
   if(!Tutor.transcript?.(line,question)&&prompt)prompt.textContent=line;
   if($('.checkIn')?.classList?.contains('typing'))$('.checkIn').classList.add('showWords');
   if((s.canSpeak||question&&CloudVoice.ready()&&!$('.checkIn')?.classList.contains('typing'))&&s.away!==true)Tutor.announce?.(line);
   else {if(question&&!$('.checkIn')?.classList.contains('showWords'))toast('点字幕可查看回答。');globalThis.LumaMotion?.respond?.();}
 }
 function respond(result,question){
   if(!result||!active())return false;
   if(result.handled)return true;
   if(result.offer?.bookId){session.back=null;session.planned=true;update(Today.currentAgenda());}
   session.offer=result.offer||null;session.offerAt=performance.now();
   session.invited=false;
   announce(result.line,question);return true;
 }
 function startCourse(){
     if(globalThis.StudyDesk?.startBlock?.())return {handled:true};
     if(!active())return {line:'首页已切换，请重新选择课程。'};
     const s=session;
     s.offer=null;s.invited=false;
     if(pending())makePlan(true,true);
     const {next,extra}=Today.currentAgenda();
     if(s.back&&(!st.studyPauses||book&&book.sections.every(x=>Planner.allowed(st,book,x,day())))){back();return {handled:true};}
     if(next||extra)Today.dispatch(next?'begin':'extra');
     else if(book){
       const available=books.filter(b=>(!st.studyPauses||Planner.schedulable(b,st,day()))&&!st.units[b.id]?.completed);
       const choice=available.find(b=>b.subject===book.subject)||available[0];
       if(!choice&&st.studyPauses&&!Planner.schedulable(book,st,day()))return {line:'暂时没有可接着学的课。可以在课程目录恢复排课。'};
       resumeLesson(choice||book);
     }
     else return {line:'这里还没有课程。要打开资料库吗？',offer:'library'};
     return {handled:true};
 }
 function pendingOffer(){
   if(!active())return null;
   if(session.offer&&performance.now()-session.offerAt<90000)return session.offer;
   return session.invited?{suggestion:'study'}:null;
 }
 function takeOffer(){
   const offer=pendingOffer();
   if(active()){session.spoken=true;session.offer=null;session.invited=false;}
   return offer;
 }
 function command(text){
   if(!active())return false;
   const s=session;
   if(globalThis.StudyDesk?.awaiting?.()||globalThis.StudyDesk&&StudySchedule.pauseIntent(text)){
     const action=StudyDesk.command(text,true);
     if(action){action.then(line=>{if(session===s&&line)respond({line},text)}).catch(failure);return true}
   }
   const paper=globalThis.StudyDesk?.paperMessage?.(text);
   if(paper){paper.then(line=>{if(session===s&&line)respond({line},text)}).catch(failure);return true}
   const t=text.replace(/[。！？!?,，、\s~～吧呀啦啊]/g,'');
   const yes=/^(yes|sure|ok|はい|好啊|可以)$/i.test(t)||/^(好|好的|行|可以|好呀|嗯|要|好嘞|没问题|确认|确定|嗯嗯|可以的|好的好的)$/.test(t);
   const start=/^(?:start|start(?:my|the)?(?:lesson|class|course|learning)|letsstart|resume|continue|始めよう|開始|始めて|授業を始めて|勉強を始める|続ける|開始(?:課程|上課|學習)?|繼續學習)$/i.test(t)||/^(?:嗯|好的?|那|行|可以|现在|请|帮我|我们|直接|马上|就|那就|我要|想|我想|快点|先|不用聊了)*(?:开始(?:今天的?|今日的?)?(?:上课|学习|课程|学|上课了|下一课|练习|听课)?|上课|继续学习|接着学|进入课程|开课|学起来)(?:了|咯)?$/.test(t);
   if(s.offer&&!s.offer.bookId&&performance.now()-s.offerAt>90000)s.offer=null;
   if((yes||start||t==='学习')&&s.offer){
     const offer=s.offer;s.offer=null;
     if(yes||offer?.bookId||offer?.topic){respond(LumoAssistant.confirm(offer));return true;}
   }
   if(start||/^(?:学习|学吧|开学|我要学习|去学习|开始吧|走起|咱们开始|来吧开始)$/.test(t)||(s.invited&&yes)){
     const result=startCourse();if(result?.line)respond(result);
     return true;
   }
   if(/^(?:好|好的|帮我|那就|现在|可以)*(?:开始排课|排课|生成(?:今天的|今日)?课表|安排今天的课|聊完了|就这些)$/.test(t)&&pending()){
     makePlan(true);return true;
   }
   if(s.offer&&!s.offer.bookId&&/^(不|算了|取消|不用了|不改了|先不|不要|先不要)$/.test(t)){
     s.offer=null;announce('好，保持原样。');return true;
   }
   if((s.invited||s.offer)&&/^(?:再聊.*|等会.*|先不.*|不|暂时不.*)$/.test(t)){
     more(false);announce('好，那就再聊会儿。你想聊什么？');return true;
   }
   s.spoken=true;s.offer=null;s.invited=false;
   const local=globalThis.StudyDesk?.command(text,true);
   if(local){local.then(line=>{if(session===s)respond({line},text)}).catch(failure);return true}
   const result=globalThis.LumoAssistant?.direct?.(text)||globalThis.LumoAssistant?.run(text);
   if(result?.handled)return true;
   if(result?.line)Tutor.rememberTurn?.(text,result.line);
   return respond(result,text);
 }
 function invite(s){
   s.generating=false;s.done=true;s.invited=true;
   $('.checkIn')?.classList?.remove('planning');
   const state=s.state||{},task=state.next||state.extra;
   s.offer=!s.back&&task?.id?{id:task.id,bookId:task.bookId,date:s.date}:null;
   const line=s.back?'要接着上次的'+(s.back==='quiz'?'练习':'课')+'吗？':
     !task?'今天没有待办了。想继续看书吗？':
     (s.short?'':state.err?'先用本机排好的课表。':'今天的课表排好了。')+'先'+(task.kind==='review'?'复习':'学')+task.subject+'，现在开始吗？';
   announce(({en:s.back?'Ready to pick up where you left off?':task?'Shall we start with '+task.subject+'?':'All done. Want to keep reading?',ja:s.back?'続きから始めますか？':task?task.subject+'から始めますか？':'今日はここまでです。もう少し読みますか？','zh-Hant':s.back?'要接著上次的進度嗎？':task?'先學'+task.subject+'，現在開始嗎？':'今天的課都完成了，想繼續看書嗎？'})[globalThis.LumaLanguage?.code]||line);
 }
 function tick(){
   const s=session;
   if(!s||!active()||!book||globalThis.StudyDesk?.paperContext?.()||globalThis.StudyDesk?.awaiting?.())return;
   const now=performance.now(),delta=now-s.last;s.last=now;
   if(document.querySelector?.('.paperSession[open]'))return;
   if(!document.hidden&&!s.away&&!panel.open&&!Exam.visible()&&delta>=0&&delta<5000)s.elapsed+=delta;
   if(document.hidden||s.away||panel.open||Exam.visible())return;
   const field=$('#morning input');
   if(Guide.active()||Tutor.morningBusy()||field?.disabled||field?.value?.trim()&&$('.checkIn')?.classList.contains('typing'))return;
   if(s.generating){
     if(s.state?.waiting&&now-s.planAt>6500){Today.cancelPending();update(Today.currentAgenda());}
     if(!s.state?.waiting&&now-s.planAt>=1500)invite(s);
     return;
   }
   if(s.elapsed>=s.minutes*60000&&!s.done&&(!s.offer||now-s.offerAt>30000)){
     s.done=true;
     if(pending())makePlan();else invite(s);
     const el=$('#arrivalTime');
     if(el)el.textContent='准备好了就开始，也可以接着聊';
   }
 }
 function mount(state){
   const s=session;
   s.rows??=!book?[]:s.short?yesterday(day()):yesterday();
   s.current??=0;
   s.picks??=new Set(s.rows.flatMap((r,i)=>st.days[s.date]?.strengthen?.some(x=>x.bookId===r.bookId&&x.sections.includes(r.id))?[i]:[]));
   s.planned??=s.short;
   if(s.short&&!s.rows.length&&s.back){
     const sec=book.sections.find(x=>x.id===u.positions?.book?.section);
     if(sec&&st.days[s.date]?.seconds)s.rows.push({bookId:book.id,id:sec.id,title:sec.title,unit:book.title,subject:book.subject,...excerpt(sec)});
   }
   s.intro??=opening(s.rows,s.back,s.short,true);
   s.prompt=s.intro.reply;
   const spoken=typeof CloudVoice!=='undefined'&&CloudVoice.ready()&&st.speakMorning!==false&&Tutor.enabled('chat');
   const summary=!s.short&&s.rows.length?'<details class="recapTopics"><summary>昨天的内容 · '+s.rows.length+' 节</summary>'+s.rows.map((r,i)=>
     '<label><input type="checkbox" data-recap="'+i+'" '+(s.picks.has(i)?'checked':'')+'><span>'+safe(r.subject+' · '+r.title)+'<small>'+safe(r.detail)+'</small></span></label>').join('')+'</details>':'';
   const symbol=(key,desc,path)=>'<button type="button" id="'+key+'" aria-label="'+desc+'" data-tip="'+desc+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg></button>';
   s.voice=true;s.canSpeak=spoken;
   const bars=[3,6,11,7,16,21,11,17,9,6,3].map((h,i)=>'<i style="--peak:'+h+'px;animation-delay:-'+(i*157)+'ms"></i>').join('');
   const dock='<div class="soundLines" aria-hidden="true">'+bars+'</div><div class="arrivalDock">'+symbol('arrivalCaption','显示或隐藏文字','M3 5h18v14H3z M6 11h4m4 0h4M6 15h12')+
     symbol('arrivalMic','点一下说话，也可以按住空格','M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10a7 7 0 0 0 14 0M12 17v5M9 22h6')+
     symbol('arrivalKeys','切换打字','M2 6h20v12H2z M6 10h.5m3.4 0h.5m3.4 0h.5m3.4 0h.5M8 14h8')+'</div>';
   const headings=s.rows.map((r,i)=>(i+1)+' '+r.subject+'《'+r.unit+'》'+r.title).join('\n');
   const context=(headings+'\n'+s.rows.map((r,i)=>(i+1)+' '+r.detail).join('\n')).trim().slice(0,5500);
   const title=safe(s.intro.reply);
   const local=!Tutor.enabled('chat');
   page.innerHTML=`<div class="welcome arrivalStage"><div class="intro daily conversation checkIn audioArrival">
     ${mascot()}${dock}<button hidden type="button" id="retrySpeech" class="link">重新播放回答</button>
     <div class="studyActions"><div id="paperToday"></div><div id="dayStart"></div><div class="dayLinks">${act('calendar','日历','link')}${act('deadlines',safe(globalThis.StudyDesk?.signal()||'备考倒计时'),'link')}</div></div>
     ${globalThis.Keepsakes?.badge()||''}
     <aside class="wordGlass" id="arrivalPanel" aria-label="与 Lumo 对话" inert>
       <header><strong>Lumo</strong><small id="arrivalTime">${local?'仅本机':safe(Tutor.provider())}</small>
       <button id="closeWords" aria-label="收起对话" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
       <div class="firstWords"><h1>${title}</h1><p id="arrivalPrompt">${safe(s.lastLine||s.intro.check)}</p>${local?'<button class="enableChat" data-act="aiSettings">连接文字模型，和我聊聊 ↗</button>':''}${summary}</div>
       <div id="morning"></div>
       <small id="statusPlan" role="status"></small>
     </aside>
   </div></div>`;
   globalThis.LumoPortrait?.bind(page.querySelector?.('.checkIn>.bear'));
   for(const box of page.querySelectorAll?.('[data-recap]')||[])box.onchange=()=>{
     if(box.checked)s.picks.add(+box.dataset.recap);else s.picks.delete(+box.dataset.recap);
     storePicks(s);Today.replan(false,false);s.offer=null;update(Today.currentAgenda());
   };
   const brief=(s.short?'同日再次打开，轻松聊天，应用约两分钟后邀请开始。':'今天第一次打开，约两分钟。')+
     (context?(s.short?'\n今天刚看过的内容\n':'\n昨日小节编号和课文摘句\n')+context:'\n没有可用的近期记录，不要假设学过什么。');
   Tutor.morning(brief,local,{voice:true,spoken,short:s.short,prompt:s.prompt,intro:s.intro,rows:s.rows,revisit:s.shown});
   s.shown=true;
   $('#morning').addEventListener('input',Today.morningIdle);
   clearInterval(s.timer);s.last=performance.now();s.timer=setInterval(tick,1000);
   update(state);
 }
 function control(key,label,kind){
   if(!session.voice)return act(key,label,kind);
   const paths={
     import:'M2 8V6q0-2 2-2h5l2 2h8q2 0 2 2v10q0 2-2 2H4q-2 0-2-2Zm0 1h19m-9.5 2.5v6m-3-3h6',
     makePlan:'M13 4H5Q3 4 3 6v13q0 2 2 2h13q2 0 2-2v-7M7 8h4M7 12h2m2 4 1-4 8-9 3 3-8 9Z',
     today:'M3 7q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2Zm0 2h18M8 3v4m8-4v4M8 15l3 3 5-6',
     chatLonger:'M15 13q-2 2-6 2l-5 3 1-4C-1 10 2 3 9 3c7 0 10 6 6 10ZM18 9c5 1 6 7 2 9l1 3-5-2q-3 0-5-2M6 9h.1M9 9h.1M12 9h.1'
   };
   const art=paths[key]?'<path d="'+paths[key]+'"/>':'<path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5Q16 3 12 6v14"/><path d="M15 9l4 3-4 3Z" fill="currentColor" stroke-width="1"/>';
   return '<button data-act="'+key+'" class="'+kind+' arrivalAction" aria-label="'+label+'" data-tip="'+label+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+art+'</svg><span>'+label+'</span></button>';
 }
 function update({next,extra,waiting,err,p}){
   if(!active()||!$('#arrivalTime'))return;
   const paperToday=$('#paperToday');
   const block=globalThis.StudyDesk?.blockStatus?.();
   const studying=globalThis.StudyDesk?.paperContext?.();
   if(paperToday&&globalThis.PaperSession){
     paperToday.innerHTML=studying&&!block?.due?'':PaperSession.reminder(st.paperStudy,Planner.settings(st).core,st.studyLimits,st.fixedStudy,Math.floor((st.days?.[day()]?.seconds||0)/60),st.studyPauses);
     paperToday.onclick=e=>{if(e.target.dataset.paper)StudyDesk.paperOpen(e.target.dataset.paper)};
   }
   $('#dayStart').hidden=!!studying||!book||!!block?.priority;
   if(block?.priority){$('#statusPlan').textContent='';$('.checkIn .dayLinks').innerHTML=control('today','今日安排','link');return}
   if(!book||studying){$('#statusPlan').textContent='';return}
   const s=session,ended=st.earlyEnd===day(),task=ended?null:next||extra;
   s.state={next,extra,waiting,err,p};
   const root=$('.checkIn');
   const risk=p?.risks?.find(x=>x.includes('还差至少')||x.includes('加强复习还需'));
   root?.classList?.toggle('hasRisk',!!risk);
   if(pending()){
     $('#dayStart').dataset.key='';
     $('#statusPlan').textContent=risk||'';
     $('#dayStart').innerHTML=control('makePlan','生成今日课表','primary');
     $('.checkIn .dayLinks').innerHTML=(task?control(next?'begin':'extra','直接开始','link'):'')+control('import','打开资料','link');
     return;
   }
   const resume=s.back&&!ended&&(!st.studyPauses||book.sections.every(x=>Planner.allowed(st,book,x,day())));
   $('#statusPlan').textContent=waiting?'正在安排今天的学习…':err?err:
     resume?'接着学 · '+book.title:task?(s.short?'下一步':'计划已排好')+' · '+task.subject+' · '+task.title:
     ended?'今天的学习已结束':'今天没有待学的任务';
   if(st.deferredStudy?.from===day()&&st.studyLimits?.[day()]===0)$('#statusPlan').textContent='今天未完成的任务已顺延，仍可自由阅读';
   else if(risk)$('#statusPlan').textContent=risk;
   const key=resume?'resumeFocus':task?(next?'begin':'extra'):'resumeHere';
   const label=resume?(s.back==='quiz'?'继续练习':'继续学习'):task?(waiting?'先按本机计划开始':'开始学习'):'继续阅读';
   const start=$('#dayStart');
   if(start.dataset.key!==key||start.querySelector('.primary')?.textContent!==label){
     start.dataset.key=key;
     start.innerHTML=control(key,label,'primary');
   }
   const links=$('.checkIn .dayLinks');
   links.innerHTML=(!waiting?control('chatLonger','再聊一会儿','link'):'')+control('today','今日安排','link')+control('import','打开资料','link');
 }
 function more(mic=true){
   if(!active())return;
   const input=$('#morning input');
   if(!input)return;
   session.offer=null;session.nudged=false;session.done=false;session.invited=false;session.elapsed=0;session.minutes=2;
   $('#arrivalTime').textContent='慢慢来，准备好了再开始';
   if(!input.value&&!input.disabled&&!Tutor.morningBusy()){
     const note=$('#morning .chatState');
     if(note)note.textContent='还有哪一步想再想一想？';
   }
   if(mic&&session.voice&&!$('.checkIn')?.classList?.contains('typing')){
     if(!Tutor.morningBusy()&&!input.disabled)$('#arrivalMic')?.click?.();
   }else if(!session.voice||$('.checkIn')?.classList?.contains('typing'))input.focus({preventScroll:true});
 }
 function back(){
   if(!active()||!session.back)return;
   if(st.studyPauses&&!Planner.schedulable(book,st,day())){session.back=null;startCourse();return}
   close();Today.cancelPending();Today.resume();resumeLesson(book);
 }
 function away(value){if(session){session.away=value;session.last=performance.now();}}
 return {startCourse,takeOffer,respond,notice:announce,pending,makePlan,discuss,yesterday,opening,command,short:()=>!!session?.short,prepare,active,mount,update,more,back,close,away};
})();
