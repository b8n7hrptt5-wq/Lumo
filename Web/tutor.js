'use strict';
const Tutor=(()=>{
 let status={enabled:false},room=null,dAt=0,turns=[],morningRound=0;
 const enabled=group=>status.enabled&&status[group]>0&&(group!=='chat'||status.chatEnabled!==false);
 const provider=()=>status.provider==='silicon'?'硅基流动':status.provider==='openai'?'OpenAI':'DeepSeek';
 const init=async()=>{status=await host('aiStatus');};
 const yuan=n=>(n/1e6).toFixed(2);
 async function ask(type,context){
   const mode=type==='plan'?'plan':'chat';
   if(!enabled(mode))throw Error('未开启对应的月预算');
   const personal=['ask','morning','explain'].includes(type)&&globalThis.StyleMemory;
   const learned=personal&&StyleMemory.learn(context.question);
   const library=personal&&st,revision=personal&&st.styleMemory;
   if(personal)context={...context,...StyleMemory.context()};
   const done=mode==='chat' &&type!=='summary'?globalThis.LumaMotion?.think():null;
   try{
     const result=await host('aiCall',{type,content:JSON.stringify(context)});
     if(personal&&!learned&&st===library&&revision===st.styleMemory&&result.preference)StyleMemory.learn(context.question,result.preference);
     return result;
   }
   finally{
     done?.();
     try{await init();}catch{}
     if(status[mode+'Used']>=.85*status[mode])toast((mode==='plan'?'排课':'答疑')+'预算已使用 85% 以上');
   }
 }
 function recent(pairs){
   // Keep a bounded, chronological window, including short follow-up questions.
   let left=5400;
   const result=[];
   for(const pair of pairs.slice(-8).reverse()){
     if(left<120)break;
     const question=pair.question.slice(0,Math.min(600,left-80));
     const reply=pair.reply.slice(0,Math.min(900,left-question.length));
     result.unshift({question,reply});left-=question.length+reply.length;
   }
   return result;
 }
 // Each user message has one owner. Once a model has answered, never
 // reinterpret its reply or retry the same command with the offline parser.
 async function modelTurn(type,payload,offer,live){
   const assistant=globalThis.LumoAssistant,library=st,route=st.route,date=day(),sent=Date.now();
   const spoken=payload.input==='speech',history=payload.history||[];
   const q=spoken&&typeof StudyDialogue!=='undefined'?StudyDialogue.speech(payload.question,typeof Subjects==='undefined'?[]:Subjects.names(),/哪门课加考试|哪天考试/.test(history.at(-1)?.reply)):payload.question;
   const local=live(true)&&globalThis.StudyDesk?.command(q,true,history);
   if(local){const reply=await local;return {operation:true,reply,handled:!reply}}
   const dialog=typeof StudyDialogue!=='undefined'?StudyDialogue:null;
   if(dialog&&assistant&&live(true)&&!dialog.informational(q)){
     const hit=assistant.direct?.(q);
     if(hit)return {operation:true,reply:hit.line,handled:hit.handled,offer:hit.offer};
   }
   if(dialog?.start(q)&&live(true)&&assistant){
     const openLesson=/课件|讲义/.test(q)&&typeof book!=='undefined'&&book;
     const hit=assistant.tool(openLesson?{name:'open',page:'resume'}:{name:'study'},q);
     if(hit)return {operation:true,reply:hit.line,handled:hit.handled,offer:hit.offer};
   }
   const field=type==='morning'?'brief':'summary';
   const hint=typeof StudyDialogue!=='undefined'?StudyDialogue.cue(payload.question,history.map(x=>x.question),payload[field],spoken):'';
   const meta=[payload[field],globalThis.StudyDesk?.paperContext?.(),hint];
   if(assistant){
     // Keep the existing privacy boundary for sharing the current timetable.
     if(type==='morning'||/(学习|上课|复习|今天|明天|课表|先.*再|安排|错题|考试)/.test(payload.question))meta.push(assistant.context());
     meta.push('Lumo 当前状态（数据） '+assistant.toolContext(offer));
   }
   const goal=typeof StudySchedule!=='undefined'&&StudySchedule.goalRequest(q);
   const replan=typeof StudySchedule!=='undefined'&&StudySchedule.replanRequest(q)&&!dialog?.informational(q);
   let result;
   try{result=await ask(type,{...payload,[field]:meta.filter(Boolean).join('\n')})}
   catch(error){
     if(!goal&&!replan)throw error;
     result={tool:{name:'fallback'}};
   }
   if(!live(!!(result.program||result.tool||result.intent))||library!==st||route!==st.route||day()!==date||Exam.visible())return null;
   if(dialog?.informational(q)&&(result.program||result.tool||result.intent))return {operation:true,reply:'没有执行操作。你可以继续问我具体步骤。'};
   if((goal||replan)&&!result.tool&&!result.program)result={tool:{name:'fallback'}};
   if(result.program||result.tool){
     if(Date.now()-sent>=90000)return {operation:true,reply:'这条请求等得太久，操作已取消。'};
     const steps=result.program;
     const call=result.tool||(steps?.length===1||steps?.length===2&&steps[0]?.name==='examDate'&&steps[1]?.name==='replan'?steps[0]:null);
     if(globalThis.StudyDesk?.calendarTool&&['goalDate','fallback','examDate','replan','deferToday','dailyTime'].includes(call?.name)){
       return {operation:true,reply:await StudyDesk.calendarTool(call,q,history)};
     }
     const hit=result.program?assistant?.program(result.program,payload.question):assistant?.tool(result.tool,payload.question,Date.now()-sent<90000?offer:null);
     if(hit?.offer?.order&&globalThis.StudyDesk?.confirmChange){
       const job=StudyDesk.confirmChange('调整今天的顺序？',hit.line).then(yes=>yes?assistant.confirm(hit.offer).line:'已保留原顺序。');
       return {operation:true,reply:await StudyDesk.present(job)};
     }
     return {operation:true,reply:hit?.handled?'':hit?.line||'这次没有执行操作。',handled:hit?.handled,offer:hit?.offer};
   }
   if(!result.intent&&dialog?.claims(result.reply||'')&&!dialog.informational(q)){
     return {operation:true,reply:'没有执行操作。你可以说出要打开的页面，或说明想改哪项设置。'};
   }
   if(!result.intent&&/考试|考期|排课|课表|开考/.test(payload.question)&&/(?:已|会|将|请).{0,18}(?:调整|登记|修改|排课|确认|保存)|确认吗/.test(result.reply||'')){
     return {operation:true,reply:'还没收到可执行的安排。请说出科目和开考时间，或直接说“重新排课”。'};
   }
   if(result.intent&&assistant){
     const hit=assistant.query(result.intent,payload.question,result);
     if(hit)return {operation:true,reply:hit.line,offer:hit.offer};
   }
   return result;
 }
 let sessionId=0,micMode='',speechDraft='',holdTimer,holdField=null,voiceReady=false;
 let heldSpeech=false,morningAudio=0,transcribing=0;
 const morningBusy=()=>!!(holdTimer||holdField||micMode==='morning'||transcribing);
 function signalReady(){
   if(typeof Today!=='undefined'&&!morningBusy())Today.morningIdle?.();
 }
 const microphone=()=>$('#micInfo');
 // Answer dictation never routes to the chat or sends audio to a model.
 let recording=null;
 function disconnectAnswer(){
   const r=recording;if(!r)return;
   recording=null;r.watch.disconnect();clearTimeout(r.idle);
   r.button.setAttribute('aria-pressed','false');r.button.textContent='口述';
   r.field.readOnly=false;r.note.textContent=r.field.value?'可改字或继续口述':'';
 }
 function resetIdle(r){
   clearTimeout(r.idle);
   r.idle=setTimeout(()=>{if(recording===r)shutdownMic();},30000);
 }
 const voiceInputs=new WeakMap(),voiceSubmit=new WeakMap();
 let recognizing=false;
 async function recognize(button){
   const status=button.closest('.answerSpeech')?.querySelector('[role=status]');
   const report=message=>{if(status)status.textContent=message;else toast(message)};
   if(recognizing||micMode||morningBusy())return report('请先完成当前输入');
   const field=button.closest('.answerSpeech')?.previousElementSibling||button.closest('.talkBox')?.querySelector('input')||button.closest('.materialIntake')?.querySelector('textarea');
   const mode=button.dataset.recognize;
   const paper=mode==='phone' && field?.hidden && field.closest('.writtenEntry')?.querySelector('.onPaper:checked');
   if(!field||(field.hidden&&!paper)||field.disabled||field.readOnly)return report('当前题目无法填入，请先回到可作答的题目。');
   recognizing=true;button.disabled=true;button.setAttribute('aria-busy','true');
   const original=button.textContent;
   button.textContent=mode==='phone'?'正在连接 iPhone…':'…';
   if(status)status.textContent='';
   try{
     const label=mode==='phone'?(field.getAttribute('aria-label')||'书面题').slice(0,40):'';
     const text=await host('recognize',{mode,label});
     if(!text||!field.isConnected||field.disabled||field.readOnly)return;
     // Only leave paper-only mode once the user has accepted OCR and we have text.
     if(field.hidden && paper?.checked && !paper.disabled)paper.click();
     if(field.hidden||!field.isConnected)return;
     const next=field.value+(field.value?(field.matches('textarea')?'\n':' '):'')+text;
     if(field.maxLength>0&&next.length>field.maxLength){
       const result=document.createElement('textarea');
       result.readOnly=true;result.rows=4;result.value=text;result.setAttribute('aria-label','完整识别结果');
       field.parentNode.append(result);result.focus();result.select();toast('超出输入框长度，完整结果可复制');return;
     }
     field.value=next;
     if(mode==='speech')voiceInputs.set(field,next.trim());
     field.dispatchEvent(new Event('input',{bubbles:true}));
     field.focus();toast('请核对识别结果，确认后再提交');
   }catch(error){report(String(error.message||error));}
   finally{recognizing=false;button.disabled=false;button.removeAttribute('aria-busy');button.textContent=original;}
 }
 if(typeof document!=='undefined')document.addEventListener('click',e=>{
   const button=e.target.closest?.('[data-recognize]');
   if(button){e.preventDefault();e.stopImmediatePropagation();void recognize(button);}
 },true);
 function vocabulary(ref={}){
   const lesson=typeof book==='object' && book ? book:{};
   const topics=Array.isArray(lesson.sections)?lesson.sections:[];
   const focus=topics.find(x=>x.title===ref.section);
   const text=[...(ref.paragraphs||[]),...(focus?.body||[])].join(' ').slice(0,6000);
   const terms=text.match(/\b[A-Za-z][A-Za-z0-9+-]{1,18}\b/g)||[];
   const keywords=Array.from(text.matchAll(/\*\*([^*]{2,20})\*\*/g),m=>m[1]);
   const names=typeof books!=='undefined'&&Array.isArray(books)?books.slice(0,60).map(b=>b.subject):[];
   const values=['Lumo',ref.subject,ref.unit,ref.section,lesson.subject,lesson.title,
     ...terms.slice(0,8),...keywords.slice(0,8),...(focus?.table||[]).slice(1,9).map(row=>row[0]),
     '开始学习','今日安排','计时','错题','开考时间','重新排课','实体书','学完了','下一课','位移','参考系',...names,...topics.map(s=>s.title)];
   return [...new Set(values.filter(v=>typeof v==='string'&&v.trim()&&v.length<=40))].slice(0,32);
 }
 async function dictate(button){
   if(recording){
     const r=recording;if(r.finishing)return;
     r.finishing=true;r.note.textContent='正在听完最后一句…';
     const text=await host('micStop',{finish:true}).catch(()=>'');
     if(r===recording){
       if(text&&r.field.isConnected){
         r.field.value=(r.base+text).slice(0,r.field.maxLength);
         r.field.dispatchEvent(new Event('input',{bubbles:true}));
       }
       shutdownMic();
     }
     return;
   }
   if(recognizing||micMode||room||morningBusy())return toast('请先结束当前语音');
   const field=button.parentElement.previousElementSibling;
   if(!field?.matches('textarea')||field.disabled||field.hidden||field.readOnly)return;
   const note=button.nextElementSibling;
   const watch=new MutationObserver(()=>{
     if(recording?.field===field&&(!field.isConnected||field.hidden||field.closest('dialog:not([open]),[hidden]')))shutdownMic();
   });
   const r=recording={button,field,note,watch,base:field.value};
   watch.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden']});
   field.readOnly=true;button.setAttribute('aria-pressed','true');button.textContent='停止';
   note.textContent='正在开启本机识别…';
   micMode='answer';++sessionId;Guide.end();resetIdle(r);
   try{
     await host('stop');
     if(r!==recording)return;
     const ok=await host('micStart',{continuous:true,hints:vocabulary()});
     if(r!==recording)return;
     if(!ok)throw Error('麦克风未开启，可直接打字');
     note.textContent='正在听，停顿后可以接着说';
   }catch(e){if(r===recording){shutdownMic();note.textContent=String(e.message||e);}}
 }
 if(typeof document!=='undefined'){
   document.addEventListener('click',e=>{
     const b=e.target.closest?.('[data-dictate]');
     if(b){e.preventDefault();e.stopImmediatePropagation();void dictate(b);}
     else if(recording&&e.target.closest?.('button,input,summary,a'))shutdownMic();
   },true);
   document.addEventListener('keydown',e=>{
     if(recording&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();shutdownMic();}
   },true);
 }
 function shutdownMic(){
   disconnectAnswer();
   ++sessionId;clearTimeout(holdTimer);holdTimer=undefined;
   const was=!!micMode,wasMorning=morningBusy();
   transcribing=0;speechDraft='';
   micMode='';voiceReady=false;globalThis.LumaMotion?.mood('listening',false);holdField=null;heldSpeech=false;
   microphone()?.remove();$('#arrivalMic')?.setAttribute('aria-pressed','false');$('#breakCommands button')?.setAttribute('aria-pressed','false');
   if(was)void host('micStop').catch(()=>{});
   if(wasMorning)Promise.resolve().then(signalReady);
 }
 function say(area,text,finished){
   if(!CloudVoice.ready()||!area.isConnected||panel.open||room||micMode||Exam.visible())return;
   const redo=$('#retrySpeech');if(redo)redo.hidden=true;
   // A tracked ID allows Escape to resume only an actual interrupted reply.
   return Guide.start({el:area,finished,speechFailed:()=>{const redo=$('#retrySpeech');if(redo&&area.isConnected){redo.hidden=false;redo.onclick=()=>{redo.hidden=true;void say(area,text)}}},
     playState:value=>{area.closest?.('.audioArrival')?.classList.toggle('voicing',!!value);if(!value)signalReady();}},{reply:text});
 }
 function textMode(keep=false){
   const s=room;
   if(!s)return;
   s.interrupted=true;shutdownMic();Guide.end(false);host('stop');
   s.observer?.disconnect();
   s.el.classList.remove('spoken','lecture','writtenReply');
   $('#luma')?.classList.add('asking');
   const log=s.el.querySelector('.chatLog');
   log.style.display='';log.scrollTop=log.scrollHeight;
   s.el.classList.remove('micPaused');s.voice=false;s.recentSpeech=null;s.queued=null;
   s.el.querySelector('.chatState').textContent='输入问题后按回车发送。';
   const field=s.el.querySelector('input[type=text]');if(!keep)field?.focus();
 }
 const plain=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
   .replace(/(?:欧|哦|o)(?:西|希|c)(?:阿尔|啊尔|儿|啊|阿|r)/g,'ocr');
 // Match a noisy transcript anywhere in the audible text. A recognition
 // request can start mid-sentence and continue over several audio chunks.
 function resemblesSpeech(heard,spoken){
   if(spoken.includes(heard))return true;
   const errors=Math.floor(heard.length/6);
   if(!errors||heard.length-errors>spoken.length||/[吗呢么]|为啥|怎么|哪里|多少|区别|再讲|没懂|换个/.test(heard))return false;
   const row=new Uint16Array(spoken.length+1);
   for(let i=1;i<=heard.length;i++){
     let diagonal=row[0];row[0]=i;
     for(let j=1;j<=spoken.length;j++){
       const old=row[j];
       row[j]=Math.min(old+1,row[j-1]+1,diagonal+(heard[i-1]===spoken[j-1]?0:1));
       diagonal=old;
     }
   }
   return row.some(distance=>distance<=errors);
 }
 function feedback(s,v){
   const text=plain(v.text);
   if(!text||s.busy&&(text===s.pendingQuestion||
     v.type==='partial'&&s.pendingQuestion.startsWith(text)))return true;
   if(/^(?:停|停下|等等|等一下|换个例子|没听懂|再说一遍)$/.test(text))return false;
   const playing=s.audible,tail=s.recentSpeech;
   if(!playing&&!(tail&&Date.now()<tail.until))return false;
   // Very short interim guesses are unstable. Wait for the complete word
   // before cutting off the speaker, but allow a short genuine final.
   if(v.type==='partial'&&text.length<3)return true;
   return !!(playing&&resemblesSpeech(text,playing)||
     tail&&Date.now()<tail.until&&resemblesSpeech(text,tail.text));
 }
 function voiceAction(text){
   const phrase=text.replace(/[\p{P}\s]/gu,'');
   return /^(?:请|麻烦你|帮我|给我|请你|请帮我|你能|能不能)*(?:讲讲|讲一下|讲解一下|讲解|讲|解释一下|说说)(?:整页|这一页|这页|这一节|这节)(?:的内容|吧|吗)?$/.test(phrase)?'explain':'ask';
 }
 function heard(v){
   if(!micMode)return;
   if(micMode==='answer'){
     const r=recording;if(!r)return;
     if(v.type==='error'){shutdownMic();r.note.textContent=v.text||'语音中断，已保留文字';return;}
     if(v.type==='suspended'||v.type==='resumed'){r.note.textContent=v.type==='suspended'?'等待外放结束…':'正在听';return;}
     if(v.text?.trim()&&r.field.isConnected){
       resetIdle(r);
       const combined=r.base+v.text;
       r.field.value=combined.slice(0,r.field.maxLength);
       r.field.scrollTop=r.field.scrollHeight;
       r.field.dispatchEvent(new Event('input',{bubbles:true}));
       if(v.type==='final')r.base=r.field.value;
       if(combined.length>=r.field.maxLength){shutdownMic();r.note.textContent='字数已满，请分段作答。';}
     }
     return;
   }
   const s=room;
   if(v.type==='error'||Exam.visible()){
     if(s?.voice)close();else shutdownMic();
     toast(v.text||'语音输入已关闭');return;
   }
   if(micMode==='lesson'&&s?.voice&&(v.type==='suspended'||v.type==='resumed')){
     s.blocked=v.type==='suspended';
     s.el.classList.toggle('micPaused',s.blocked);
     voiceReady=!s.blocked;
     globalThis.LumaMotion?.mood('listening',voiceReady);
     s.el.querySelector('.chatState').textContent=s.blocked?'空格提问':'正在听';
     return;
   }
   if(!v.text?.trim())return;
   if(micMode==='morning'){
     speechDraft=v.text;
     if(v.type==='final')releaseSpace(false);
     return;
   }
   if(!s?.voice||!voiceReady||feedback(s,v))return;
   s.interrupted=true;
   if(Guide.active())Guide.end();
   if(v.type==='partial'){
     s.el.querySelector('.chatState').textContent='正在听';
   }else if(v.type==='final'){
     if(s.busy)s.queued=v.text;
     else void s.send(voiceAction(v.text),v.text,true);
   }
 }
 function placeVoice(){
   const el=room?.el,bear=$('#luma');
   if(!room?.voice||!bear||!el?.isConnected)return;
   const p=Quick.position(bear.getBoundingClientRect(),el.offsetWidth,el.offsetHeight,innerWidth,innerHeight);
   el.style.setProperty('--voiceX',p.x+'px');el.style.setProperty('--voiceY',p.y+'px');
   el.style.setProperty('--voiceOrigin',p.ox+'px '+p.oy+'px');
 }
 async function listen(s){
   if(!enabled('chat')||s!==room)return;
   shutdownMic();Guide.end(false);host('stop');s.recentSpeech=null;s.interrupted=true;
   micMode='lesson';s.voice=true;s.blocked=false;const expected=sessionId;
   const info=s.el.querySelector('.chatState');s.el.classList.add('spoken');
   s.el.querySelector('.chatLog').style.display='';
   info.textContent='正在开麦…';
   s.el.classList.remove('full');
   const wide=s.el.querySelector('.wide');
   wide.title='展开';wide.setAttribute('aria-label','展开');wide.innerHTML=icon('expand');
   $('#luma')?.classList.remove('asking');
   if(typeof ResizeObserver!=='undefined'){
     s.observer?.disconnect();s.observer=new ResizeObserver(placeVoice);s.observer.observe(s.el);
   }
   placeVoice();
   try{
     const ref=s.ref||{};
     const hints=vocabulary(ref);
     const ok=await host('micStart',{continuous:true,hints});
     if(sessionId!==expected||s!==room)return;
     if(!ok)throw Error('麦克风未开启。');
     if(!s.blocked){voiceReady=true;globalThis.LumaMotion?.mood('listening',true);info.textContent='正在听';}
   }catch(e){
     if(sessionId!==expected)return;
     close();toast(String(e.message||e));
   }
 }
 function hold(click=false){
   const rest=panel.open?$('#breakCommands'):null;
   const field=rest?.querySelector('input')||$('#morning input');
   if(!field||field.disabled||micMode||morningBusy()||room)return;
   const home=field.closest('.audioArrival');
   if(home){
     if(home.classList.contains('typing'))home.classList.remove('typing','showWords');
     const redo=$('#retrySpeech');if(redo)redo.hidden=true;
     field.blur();
   }
   holdField=field;speechDraft='';
   const dock=rest?.querySelector('button')||$('#arrivalMic');
   if(dock){dock.setAttribute('aria-pressed','true');Guide.end();++morningAudio;}
   holdTimer=setTimeout(async()=>{
     holdTimer=undefined;
     if(holdField!==field)return;
     if(!field.isConnected||field.disabled||(panel.open&&!rest)){shutdownMic();return;}
     heldSpeech=!!Guide.playing();
     if(heldSpeech)Guide.toggle();else host('stop');
     micMode='morning';const expected=++sessionId;
     const hint=document.createElement('small');hint.id='micInfo';hint.textContent='正在开启本机识别…';
     (rest||$('#morning')).append(hint);
     try{
       const ok=await host('micStart',{continuous:click,hints:vocabulary()});
       if(expected!==sessionId)return;
       if(!ok)throw Error('麦克风未开启。');
       hint.textContent=home?'正在听':'在听 · 松开后检查文字，回车发送';voiceReady=true;globalThis.LumaMotion?.mood('listening',true);
     }catch(e){if(expected===sessionId){shutdownMic();toast(String(e.message||e));}}
   },click?30:240);
 }
 async function releaseSpace(cancel){
   const field=holdField;
   if(!field)return;
   $('#arrivalMic')?.setAttribute('aria-pressed','false');$('#breakCommands button')?.setAttribute('aria-pressed','false');
   clearTimeout(holdTimer);holdTimer=undefined;holdField=null;
   if(micMode!=='morning'){signalReady();return;}
   const resume=heldSpeech;heldSpeech=false;
   const expected=++sessionId;micMode='';microphone()?.remove();voiceReady=false;globalThis.LumaMotion?.mood('listening',false);
   transcribing=expected;
   try{
     const result=await host('micStop',{finish:!cancel}).catch(()=>'');
     if(sessionId!==expected||!field.isConnected)return;
     if(cancel){
       if(resume&&st.speakMorning!==false&&Guide.active()&&!Guide.playing())Guide.toggle();
       return;
     }
     if(resume)Guide.end(false);
     const text=(result||speechDraft).trim();
     // Never borrow the keyboard field for a voice turn, even when a draft exists.
     const submit=voiceSubmit.get(field);
     if(submit){
       if(!text){toast('没有听清，请再试一次。');return;}
       transcribing=0;speechDraft='';
       void submit(text.slice(0,1200),true);
       return;
     }
     if(text){field.value=(field.value+text).slice(0,1200);voiceInputs.set(field,field.value.trim());}else toast('没有听清，请再试一次。');
     if(text&&field.closest?.('#breakCommands')){
       queueMicrotask(()=>{if(field.isConnected&&!field.disabled&&sessionId===expected)field.form.requestSubmit();});
       return;
     }
     field.focus();
   }finally{
     if(transcribing===expected){transcribing=0;speechDraft='';signalReady();}
   }
 }
 let interruptHeld=false;
 document.addEventListener('keydown',e=>{
    if(panel.open&&$('#breakCommands')&&e.code==='Space'&&!e.isComposing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.target.closest?.('input,button,textarea')){
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)hold();return;
    }
    if(e.isComposing||e.metaKey||e.ctrlKey||e.altKey||panel.open||Exam.visible())return;
    if(e.code==='Space'&&!e.shiftKey&&st.route==='book'&&
       !e.target.closest?.('input,textarea,select,summary,a,[contenteditable],[role="textbox"]')&&
       !e.target.closest?.('button:not(.explainVoice,.explainPage,.again,.original)')){
      const reading=typeof Aloud!=='undefined'&&Aloud.readingSection?.();
      const speaking=room?.sid&&Guide.playing();
      if(interruptHeld||((speaking||reading)&&enabled('chat'))){
        e.preventDefault();e.stopImmediatePropagation();
        if(e.repeat||interruptHeld)return;
        interruptHeld=true;
        if(reading){
          void Aloud.stop();
          if(room&&room.sid!==reading)close();
          if(!room)open(reading);
        }
        if(!room)return;
        room.interrupted=true;Guide.end();
        // A deliberate interruption can repeat the last word as a question.
        room.recentSpeech=null;
        if(!room.voice)void listen(room);
        return;
      }
    }
    if(e.key==='Escape'&&holdField){e.preventDefault();e.stopImmediatePropagation();void releaseSpace(true);return;}
    if(e.code==='Space'&&$('#morning input')&&!e.target.closest?.('input,textarea,select,button,[contenteditable]')){
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)hold();
    }
 });
 document.addEventListener('keyup',e=>{if(e.code==='Space'){interruptHeld=false;if(holdField)void releaseSpace(false);}});
 function blur(){
    interruptHeld=false;
    Quick.hide();
    morningAudio++;
    shutdownMic();
    if(room?.voice)close();
    else if(room?.busy)room.interrupted=true;
 }
 function tap(keyboard=false){
   if(room)return close();
   if(st.route!=='book'||Exam.visible()||panel.open)return;
   function choose(op){
     if(op==='read'){void Aloud.toggle();return;}
     open(undefined,undefined,op);
     if(!room)return;
     if(op==='voice')void listen(room);
     if(op==='explain')room.el.querySelector('.explainPage')?.click();
   }
   if(st.autoMic===true&&enabled('chat'))return choose('voice');
   Quick.toggle($('#luma'),choose,keyboard);
 }

 function settings(){
   const batch=()=>typeof Drafts!=='undefined'&&!!Drafts.status?.();
   const group=(k,name)=>`<label>${name}（元/月）<input type="number" step="0.01" min="0" max="1000" required name="${k}" value="${yuan(status[k]||0)}"></label>
    <small data-spent="${k}">本月预估已用 ¥${((status[k+'Used']||0)/1e6).toFixed(4)}</small>`;
   show(`<h2>文字模型与预算</h2><p>${status.enabled?safe(provider()+' · '+status.model):'当前课程库未启用文字模型'}</p>
    ${status.provider==='openai'?'':status.provider==='silicon'?act('providerPortal:siliconflow','硅基流动官网充值 ↗','link'):act('providerPortal:deepseek','DeepSeek 官网充值 ↗','link')}
    <form class="pref" id="aiPrefs">${group('chat','聊天、出题与批改')}${group('plan','自动排课')}
    ${status.chat>0&&status.chatEnabled===false?'<p class="dim">已设共用预算，文字答疑尚未开启。授权时保留这笔预算会同时开启文字答疑。</p>':''}
    <p class="dim">填 0 可停用单项。MiniMax 和 IndexTTS 分别按字符设限。${batch()?'已有讲义批次，只能更新当前服务的预算和密钥。请先结束这批，再切换服务。':'下一步在 Mac 窗口选择 DeepSeek、硅基流动或 OpenAI，填写对应 API 密钥。'}ChatGPT 订阅和 API 分开计费。</p>
    <details><summary>会发送哪些资料？</summary><p class="dim">使用 AI 排课时会发送进度摘要。批改只发送本题文字、参考要点与作答。复盘和答疑会发送相关文字、问题、便签和本轮对话。对话附带可用页面、小人和配饰名称、当前装扮、计时和待确认状态。复盘和询问日程时还会发送课表摘要和考试时间。开启记忆后会附上本库偏好，自动记忆从本轮回答中提取，不额外请求模型。不向文字模型发送音频。重新授权会清空本轮对话。</p></details>
    <details><summary>用量如何估算？</summary><p class="dim">文字服务共用月预算，切换不重置。每百万输入和输出分别按 DeepSeek 2 元和 8 元、OpenAI 1 元和 4 元预留。硅基流动的 DeepSeek V4.1 Flash 按 2 元和 8 元预留，其他型号按 12 元和 48 元粗估，实际可能更高。OpenAI 按 1 美元折 8 元和缓存写入价估算。成功后按返回用量更新。连接中断或缺少用量时保留预留额，不自动重试。未计入汇率、价格变动或其他客户端的用量，以服务商账单为准。</p></details>
    <p role="alert" class="bad"></p><div class="foot"><button class="primary">${batch()?'更新当前服务':status.enabled?'切换服务或更新预算':'选择服务并授权'}</button></div></form>
    ${status.enabled?act('disableAI','停用文字模型','link'):''}${act('forgetAI','移除本机密钥','link')}`);
   const f=$('#aiPrefs'),button=f.querySelector('button'),error=f.querySelector('.bad');
   // Cloud narration can update the shared ledger while the tutor is closed.
   const before=status;
   host('aiStatus').then(value=>{
     if(!f.isConnected||button.disabled||status!==before||!value)return;
     status=value;
     for(const key of ['plan','chat']){
       const el=f.elements[key];
       if(el.value===yuan(before[key]||0))el.value=yuan(value[key]||0);
       f.querySelector('[data-spent="'+key+'"]').textContent='本月预估已用 ¥'+((value[key+'Used']||0)/1e6).toFixed(4);
     }
   }).catch(()=>{});
   f.onsubmit=async e=>{
    e.preventDefault();
    if(button.disabled)return;
    if(typeof Drafts!=='undefined'&&Drafts.status?.()?.running){
      error.textContent='讲义正在生成。请等这批完成，或先在菜单里停止后续生成。';return;
    }
    const micro=k=>Math.round(Number(f.elements[k].value)*1e6);
    const plan=micro('plan'),chat=micro('chat');
    if(!plan&&!chat){error.textContent='至少填写一项月预算。两项都不用时，可停用文字模型。';return;}
    button.disabled=true;error.textContent='';
    try{
      const value=await host('aiSet',{plan,chat,lockProvider:batch()});
      if(value){
        Today.cancelPending();leave();status=value;
        settings();if(!reader())Today.opening();if(enabled('plan'))void Today.propose();
      }
    }catch(err){error.textContent=String(err);}
    finally{button.disabled=false;}
   };
 }
 function close(){
   Quick.hide();
   if(!room)return;
   globalThis.StudyDesk?.clearPaper?.();
   const s=room;room=null;s.observer?.disconnect();shutdownMic();Guide.end(false);
   host('stop');
   if(!globalThis.Surfaces?.fold(s.el))s.el.remove();
   $('#luma')?.classList.remove('asking');
   s.history.length=0;
   if(s.changed&&s.rec){
     s.rec.notes??={};
     const [first,...related]=[...s.pins.values()];
     s.rec.notes[s.sid]=related.length?{...first,related}:first;
     save(true);markers();
   }
 }
 function notesFor(id,record=u){
   const root=record?.notes?.[id],result=new Map();
   if(root)for(const n of [root,...(Array.isArray(root.related)?root.related:[])]){
     if(typeof n?.text!=='string'||!n.text.trim())continue;
     const anchor=n.anchor||'h-'+id;
     result.set(anchor,{text:n.text,anchor,day:n.day});
   }
   return result;
 }
 function remember(s,result){
   if(!s.rec)return;
   const rows=Guide.blocks(s.sid);
   const put=(anchor,text)=>{
     if(!anchor||typeof text!=='string'||!text.trim())return;
     s.pins.set(anchor,{anchor,day:day(),text:text.slice(0,900)});
     s.changed=true;s.anchor=anchor;
   };
   if(result.notes?.length){
     for(const item of result.notes)put(rows[item.paragraph-1]?.dataset.block,item.text);
   }else if(result.note)put(s.anchor||'h-'+s.sid,result.note);
 }
 function summary(s){
   if(!s.sid)return;
   const rows=Guide.blocks(s.sid),lines=[];
   const at=rows.findIndex(n=>n.dataset.block===s.anchor);
   if(at>=0)lines.push('当前阅读位置 · 第 '+(at+1)+' 段');
   if(typeof Records!=='undefined'&&s.rec?.answers&&typeof book!=='undefined'){
     const history=[];
     for(const q of book?.questions||[]){
       const a=s.rec.answers[q.id];
       if(q.section!==s.sid||!a?.first||!a.done||a.flagged||a.removedFromReview||q.kind==='written'||q.flagged||q.quarantine||q.sealed||q.simulation)continue;
       const first=Records.firstResult(q,a);
       if(!first)continue;
       const last=Records.lastResult(s.rec.reviews?.[q.id],a.firstDay,day());
       const result=last;
       history.push((first==='独立答对'&&(a.first.peeked||a.guess)?'借助提示或猜中':first)+(result?'，'+result:''));
       if(history.length===5)break;
     }
     if(history.length)lines.push('本节已交练习表现（最多五道） '+history.join(' / '));
   }
   for(const n of s.pins.values()){
     const index=rows.findIndex(p=>p.dataset.block===n.anchor);
     if(index>=0||n.anchor===s.anchor)lines.push((n.anchor===s.anchor?'本次追问 · ':'')+(index<0?'本节':'段落 '+(index+1))+'　'+n.text);
   }
   return lines.length?lines.join('\n').slice(0,3600):undefined;
 }
 document.addEventListener('click',e=>{
   if(room||e.defaultPrevented||!Drawing.reading()||!getSelection().isCollapsed||e.target.closest('button,input,textarea,summary,a'))return;
   e.target.closest('.prose,.sub')?.querySelector(':scope > .notePin')?.click();
 });
 function markers(){
   Memo.close();
   $$('.notePin').forEach(el=>el.remove());
   if(st.route!=='book')return;
   for(const s of book.sections){
     for(const note of notesFor(s.id).values()){
     const target=$$('#s-'+s.id+' [data-block]').find(el=>el.dataset.block===note.anchor&&!el.closest('.explanation'))||$('#s-'+s.id+' .heading');
     const pin=document.createElement('button');pin.className='notePin';pin.title='展开讲解便签';
     pin.setAttribute('aria-label',s.title+'的讲解便签');pin.innerHTML=icon('book');
     pin.dataset.anchor=note.anchor;
     pin.setAttribute('aria-expanded','false');
     pin.onclick=()=>{
       if(room)close();
       const active=pin.isConnected?pin:$$('#s-'+s.id+' .notePin').find(el=>el.dataset.anchor===note.anchor);
       if(active)Memo.open(s,active,notesFor(s.id).get(note.anchor)||note,()=>open(s.id,note.anchor));
     };
     target.append(pin);
     }
   }
 }
 function visibleSection(){
   const el=$$('.sc').find(e=>e.getBoundingClientRect().bottom>100)||$('.sc');
   return book.sections.find(s=>'s-'+s.id===el?.id);
 }
 function context(s){
   return {subject:book.subject,unit:book.title,section:s.title,
     paragraphs:Guide.blocks(s.id).map(n=>n.textContent),
     table:s.table||[],model:s.originalPage?'只有提取文字可用，你无法直接看到 PDF 原图。':s.model?'本页有互动演示，不能直接读取其当前画面':undefined};
 }
 const controls=(placeholder)=>`<form class="talkBox"><input type="text" aria-label="${placeholder}" placeholder="${placeholder}" maxlength="1200" autocomplete="off"><button type="submit" aria-label="发送">↑</button><button class="link aiSpeech" type="button" title="AI 听写 · 确认后上传" aria-label="AI 听写" data-recognize="speech"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" aria-hidden="true"><path d="M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4"/></svg></button></form>`;
 // Preserve the entire response. Fold only at sentence / phrase boundaries.
 function answerParts(text){
   const parts=[];
   for(const para of text.split(/\n+/u)){
     let line='';
     for(const sentence of para.match(/[^。！？；]+[。！？；]*|[。！？；]+/gu)||[]){
       if(line&&line.length+sentence.length>78){parts.push(line);line='';}
       line+=sentence;
       while(line.length>100){
         const at=Math.max(...['，','、','：',', ',' '].map(c=>line.lastIndexOf(c,85)));
         if(at<28)break;
         parts.push(line.slice(0,at+1));line=line.slice(at+1);
       }
     }
     if(line.trim())parts.push(line);
   }
   return parts;
 }
 function message(el,q,a,steps){

   const wrap=document.createElement('div');wrap.className='bubble';
   const parts=answerParts(a),lead=parts.shift()||a;
   const rest=parts.length?'<details><summary>展开讲解</summary>'+parts.map(t=>'<p>'+safe(t)+'</p>').join('')+'</details>':'';
   wrap.innerHTML='<small>'+safe(steps?'讲整页':q)+'</small><p>'+safe(lead)+'</p>'+rest;
   if(rest){
     const details=wrap.querySelector('details');
     details.ontoggle=()=>{details.querySelector('summary').textContent=details.open?'收起讲解':'展开讲解';};
   }
   el.append(wrap);
   el.scrollTop=el.scrollHeight;
 }
 function open(sid,chosenAnchor,mode){
   Quick.hide();
   if(st.route==='quiz')return toast('请先退出独立作答。');
   if(room){close();return;}
   if(panel.open)panel.close();
   morningAudio++;Guide.end(false);host('stop');Memo.close();
   shutdownMic();
   const s=st.route==='book'?(sid?book.sections.find(x=>x.id===sid):visibleSection()):null;
   const el=document.createElement('aside');globalThis.Surfaces?.stop('tutor');el.id='tutor';el.setAttribute('aria-label','Lumo 答疑');
   const local=enabled('chat'), ref=s?context(s):null;
   const pins=s?notesFor(s.id):new Map();
   const selected=s?$$('#s-'+s.id+' .prose').find(n=>!n.closest('.explain')&&n.getBoundingClientRect().bottom>35):null;
   const session=room={el,history:[],voice:false,interrupted:false,rec:s?u:null,sid:s?.id,anchor:chosenAnchor||selected?.dataset.block||pins.keys().next().value,pins,ref};
   el.innerHTML=`<header><strong>${s?safe(s.title):'问 Lumo'}</strong>${mascot().replace('id="gaze"','')}<button class="wide" aria-label="展开" title="展开">${icon("expand")}</button><button class="fold" aria-label="关闭答疑" title="关闭答疑">${icon("close")}</button></header>
     ${s?'<div class="readingOps" role="group" aria-label="阅读与讲解"><button class="link original" aria-label="朗读原文" title="朗读原文">'+icon("speaker")+'</button><button class="link stop" aria-label="停止" title="停止">'+icon("stop")+'</button><button class="link explainPage" aria-label="讲整页" title="讲整页">'+icon("book")+'</button></div>':''}
     ${local&&s?'<div class="listenOps"><button class="explainVoice" type="button">讲整页</button><button class="talk link">开麦提问</button><button class="quiet link">打字</button><button class="mute">关麦</button></div>':''}
     <div class="chatLog" aria-live="polite"></div>
     <p class="chatState dim" role="status">${local?(s?'基于当前小节回答':'关闭即清空本次对话。'):'可以查课表、计时和换装。启用文字模型后可讲题。'}</p>
     ${local?controls('想问什么？')+'<label class="dim"><input type="checkbox" class="listen"> 读出回答</label>':controls('查课表、计时或休息')+act('aiSettings','设置模型服务','link')}`;
   if(!CloudVoice.ready()&&el.querySelector('.listen')){
     const label=el.querySelector('.listen').parentElement;
     label.textContent='语音未开启，回答将显示为文字。';
   }
   document.body.append(el);
   const origin=$('#luma')?.getBoundingClientRect();
   if(origin){
     $('#luma').classList.add('asking');
     el.style.setProperty('--ox',origin.x+origin.width/2+'px');
     el.style.setProperty('--oy',origin.y+origin.height/2+'px');
     if(origin.x<innerWidth*.5)el.classList.add('left');
   }
   el.querySelector('.fold').onclick=close;
   el.querySelector('.wide').onclick=({currentTarget:b})=>{
     const full=el.classList.toggle('full');
     b.title=full?'还原':'展开';b.setAttribute('aria-label',b.title);b.innerHTML=icon(full?'shrink':'expand');
   };
   const log=el.querySelector('.chatLog'),info=el.querySelector('.chatState');
   if(local&&s){
     const talk=el.querySelector('.talk'),tools=el.querySelector('.readingOps');
     tools.append(talk);
   }
   session.spoken=text=>{
     if(session.voice)session.audible=((session.audible||'')+plain(text)).slice(-1024);
   };
   session.soundEnded=()=>{
     // Dictation finalizes after 1.05 s of silence, often after playback ends.
     if(session.audible)session.recentSpeech={text:session.audible,until:Date.now()+2400};
     session.audible='';
   };
   session.playState=state=>{
     if(room!==session)return;
     el.querySelector('.stop').hidden=!state;
     if(session.voice)el.querySelector('.explainVoice').textContent=state?'停止播放':'讲整页';
     if(session.voice)info.textContent=state||(session.blocked?'正在恢复麦克风…':'正在听');
   };
   el.querySelector('.stop').hidden=true;
   const send=async(type,q,fromMic=false)=>{
     if(!local&&type!=='ask'){close();settings();return;}
     if(!q||session.busy)return;
     if(type==='explain'&&s?.originalPage?.hasText===false&&ref.paragraphs.every(t=>t.startsWith('【需对照原件】'))){
       info.textContent='这页只有图片。Lumo 看不到图像，请先在课程设置中补写正文。';return;
     }
     Guide.end();session.pendingQuestion=plain(q);session.busy=true;session.interrupted=false;info.textContent=session.voice?'在想…':'正在整理回答…';
     const form=el.querySelector('form');form.querySelector('button').disabled=true;
     for(const b of el.querySelectorAll('.explainVoice,.explainPage'))b.disabled=true;
     try{
       const payload={lesson:ref,history:recent(session.history),summary:summary(session),question:q};
       if(fromMic&&type==='ask'&&ref)payload.input='speech';
       const offer=Date.now()-session.offerAt<90000?session.offer:null;
       session.offer=null;
       let result;
       if(local){
         result=type==='ask'?await modelTurn(type,payload,offer,operation=>room===session&&(!operation||(!session.interrupted&&!session.queued&&!panel.open))):await ask(type,payload);
       }else{
         const local=globalThis.StudyDesk?.command(q);
         const hit=local?{line:await local}:offer&&/^(好[的呀啊嘞]?|可以|行|嗯|确认|确定)[。！!]*$/.test(q)?LumoAssistant.confirm(offer):globalThis.LumoAssistant?.run(q);
         result=hit?{reply:hit.line,offer:hit.offer,handled:hit.handled}:{reply:'需要聊天或讲题时，请先开启文字模型。'};
       }
       if(room!==session||!result||result.handled)return;
       session.offer=result.offer;session.offerAt=Date.now();
       if(typeof result.reply!=='string'||!result.reply.trim())throw Error('没有收到有效内容。');
       // Spoken mode hides the log, but a switch to typing or synthesis error
       // must reveal the same answer immediately, without another model call.
       const direct=type==='ask'&&CloudVoice.shortAnswers?.();
       if(session.voice&&!CloudVoice.ready())toast('朗读未开启。点「打字」可查看回答。');
       message(log,q,result.reply,result.steps);
       // Keep the full answer for reading and deliberate replay. Give the
       // spoken first turn a complete sentence boundary, never a cut formula.
       let auto=result;
       if(direct&&!/详|完整|全部|逐步|一步一步|展开/.test(q)){
         const first=result.reply.trim().split(/\n+/u)[0];
         const lead=first.match(/^.{1,86}[。？！]/u)?.[0]||first;
         if(lead.length<result.reply.trim().length)auto={reply:lead};
       }
       session.speechFailed=()=>{
         if(room!==session)return;
         el.classList.remove('lecture');
         if(session.voice){info.textContent='播放中断';return;}
         log.scrollTop=log.scrollHeight;
         info.textContent='语音未能播放，可以直接看文字回答。';
       };
       if(CloudVoice.ready()){
         const again=document.createElement('button');again.className='again';
         again.textContent=result.steps?'重新听讲解':auto===result?'播放回答':'播放完整回答';
         again.onclick=()=>{if(session===room&&!session.busy)void Guide.start(session,result);};
         log.lastElementChild.append(again);
       }
       log.scrollTop=log.scrollHeight;
       session.history.push({question:q,reply:result.reply});
       if(local&&!result.operation)remember(session,result);
       info.textContent=s&&session.changed?'收起后保留便签':'';
       if(session.voice){
         info.textContent='正在听';
         if(CloudVoice.ready()&&!session.interrupted&&!session.queued)await Guide.start(session,auto);
       }else if(CloudVoice.ready()&&!session.interrupted&&(el.querySelector('.listen')?.checked||type==='explain'))await Guide.start(session,auto);
     }catch(e){if(room===session){if(session.voice){info.textContent='正在听';toast(String(e.message||e));return;}info.textContent=String(e.message||e);if(!session.voice&&type==='ask'&&!form.querySelector('input').value)form.querySelector('input').value=q;}}
     finally{
       session.busy=false;session.pendingQuestion='';form.querySelector('button').disabled=false;
       for(const b of el.querySelectorAll('.explainVoice,.explainPage'))b.disabled=false;
       if(room===session&&session.queued){const text=session.queued;session.queued=null;void send(voiceAction(text),text,true);}
     }
   };
   if(s){
     session.send=send;
     if(local){
       el.querySelector('.talk').onclick=()=>listen(session);
       el.querySelector('.mute').onclick=close;
       el.querySelector('.explainVoice').onclick=()=>{
         if(Guide.active()){session.interrupted=true;Guide.end();return;}
         el.querySelector('.explainPage').click();
       };
       el.querySelector('.quiet').onclick=()=>textMode();
     }
     if(!CloudVoice.ready())el.querySelector('.original').hidden=true;
     el.querySelector('.original').onclick=()=>{
       session.interrupted=true;Guide.end();if(session.voice)textMode(true);
       void Aloud.toggle(document.getElementById('s-'+s.id));
     };
     el.querySelector('.stop').onclick=()=>{session.interrupted=true;Guide.end(false);void Aloud.stop();};
     el.querySelector('.explainPage').onclick=()=>send('explain','讲清当前这一节，按原文顺序解释，点明适用条件和易错处。');
   }
   if(el.querySelector('form')){
     const f=el.querySelector('form'),field=f.querySelector('input');
     if(mode==='explain'&&CloudVoice.ready()&&s&&local){
       el.classList.add('lecture');
       const write=document.createElement('button');write.className='link';write.textContent='打字';
       write.onclick=()=>{el.classList.remove('lecture');write.remove();field.focus()};
       el.querySelector('.readingOps').append(write);
     }else if(mode!=='voice')field.focus();
     const listenBox=el.querySelector('.listen');
     if(listenBox)listenBox.onchange=()=>{
       if(!listenBox.checked){session.interrupted=true;Guide.end();}
     };
     f.onsubmit=e=>{e.preventDefault();if(session.busy)return;const q=field.value.trim();field.value='';void send('ask',q);};
   }
 }
 function transcript(line,question){
   const log=$('#arrivalPanel .chatLog');
   if(!log)return false;
   const before=log.querySelector('#arrivalPrompt');
   if(!question&&before?.textContent===line)return true;
   before?.removeAttribute('id');
   const reply=document.createElement('div');
   reply.className='bubble';
   if(question){
     const user=document.createElement('small');user.textContent=question;reply.append(user);
   }
   const text=document.createElement('p');text.id='arrivalPrompt';text.textContent=line;
   reply.append(text);log.append(reply);log.scrollTop=log.scrollHeight;
   return true;
 }
 function bindArrival(root,input,options){
   if(!options.voice)return;
   const caption=$('#arrivalCaption'),keys=$('#arrivalKeys'),mic=$('#arrivalMic');
   const glass=$('#arrivalPanel'),close=$('#closeWords'),log=glass.querySelector('.chatLog');
   log.prepend(glass.querySelector('.firstWords'));
   log.tabIndex=0;log.setAttribute('role','log');log.setAttribute('aria-label','对话记录');
   caption.setAttribute('aria-controls',glass.id);keys.setAttribute('aria-controls',glass.id);
   const sync=()=>{
     const visible=root.classList.contains('showWords');
     glass.inert=!visible;
     caption.setAttribute('aria-pressed',String(visible));
     keys.setAttribute('aria-pressed',String(root.classList.contains('typing')));
   };
   new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['class']});
   sync();
   const hide=()=>{
     root.dataset.wordsDismissed='yes';root.classList.remove('showWords','typing');sync();caption.focus({preventScroll:true});
   };
   caption.onclick=()=>{
     if(root.classList.contains('showWords'))return hide();
     delete root.dataset.wordsDismissed;root.classList.add('showWords');sync();log.scrollTop=log.scrollHeight;
   };
   close.onclick=hide;
   glass.addEventListener('keydown',e=>{
     if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();hide();}
   });
   keys.onclick=()=>{
     if(morningBusy())shutdownMic();
     const typing=root.classList.toggle('typing');
     if(typing){
       delete root.dataset.wordsDismissed;root.classList.add('showWords');sync();input.focus({preventScroll:true});log.scrollTop=log.scrollHeight;
     }
     sync();
   };
   mic.onclick=()=>{
     if(holdField){void releaseSpace(false);return;}
     if(input.disabled||morningBusy()){toast('正在处理上一句话，请稍等。');return;}
     hold(true);sync();mic.blur();
   };
   mic.setAttribute('aria-pressed','false');
 }
 function morning(brief,localGuide=false,options={}){
   const area=$('#morning'),round=++morningRound;
   if(!area)return;
   if(localGuide&&!enabled('chat')){
     area.innerHTML='<div class="chatLog" aria-live="polite"></div>'+controls('查进度、计时或打开课程')+'<small class="chatState"></small>';
     const form=area.querySelector('form'),input=form.querySelector('input');
     bindArrival(area.closest?.('.checkIn'),input,options);
     const sendLocal=(q,spoken=false)=>{
       if(!q||morningBusy())return;
       if(!spoken)input.value='';
       const action=spoken&&typeof StudyDialogue!=='undefined'?StudyDialogue.speech(q,typeof Subjects==='undefined'?[]:Subjects.names()):q;
       if(globalThis.CheckIn?.command?.(action))return;
       const learned=globalThis.StyleMemory?.learn(q);
       if(!globalThis.CheckIn?.discuss?.(q)){
         const reply=learned?'记住啦。':'我现在只连接了本机课程。点上方「连接文字模型」就可以自由聊天。';
         message(area.querySelector('.chatLog'),q,reply);
         if(spoken){if(CloudVoice.ready())void say(area,reply);else toast('朗读未开启。点字幕可查看回答。');}
       }
       globalThis.LumaMotion?.respond();if(!spoken)input.focus();signalReady();
     };
     form.onsubmit=e=>{e.preventDefault();sendLocal(input.value.trim())};
     if(options.voice)voiceSubmit.set(input,sendLocal);
     return;
   }
   if(!enabled('chat'))return;
   area.innerHTML='<div class="chatLog" aria-live="polite"></div>'+controls('和 Lumo 聊聊')+'<small class="chatState"></small>';
   if(!options.prompt&&CloudVoice.ready()&&st.speakMorning!==false&&!turns.length&&!(Array.isArray(st.exams?.attempts)&&st.exams.attempts.some(a=>a&&a.status==='running'))&&st.greeted!==day()){
     st.greeted=day();save(true);void say(area,brief);
   }
   const log=area.querySelector('.chatLog'),input=area.querySelector('input'),form=area.querySelector('form'),info=area.querySelector('.chatState');
   const root=area.closest?.('.checkIn');
   bindArrival(root,input,options);
   const lead=options.intro?.check||options.prompt||'';
   if(options.voice&&options.spoken!==false&&options.intro&&!turns.length&&!options.revisit){
     const playback=++morningAudio,{reply,check}=options.intro;
     const live=()=>round===morningRound&&area.isConnected&&playback===morningAudio&&!turns.length&&!morningBusy()&&!input.value.trim()&&!panel.open&&!document.hidden&&!root.classList.contains('typing');
     const follow=()=>{if(check&&live())void say(area,check);};
     if(live())void say(area,reply,()=>setTimeout(follow,340));

   }
   for(const pair of turns)message(log,pair.question,pair.reply);
   form.onsubmit=e=>{
     e.preventDefault();if(morningBusy())return;
     const q=input.value.trim(),dictated=voiceInputs.get(input)===q;voiceInputs.delete(input);
     void submit(q,false,dictated);
   };
   if(options.voice)voiceSubmit.set(input,submit);
   async function submit(q,spoken,dictated=false){
     if(!q||input.disabled)return;
     Guide.end();const playback=++morningAudio;
     const offer=globalThis.CheckIn?.takeOffer?.();
     input.disabled=true;root?.classList.add('preparing');info.textContent=options.voice?'':'正在想你的问题…';
     try{
       const recap=lead?brief+'\n刚才带学生回顾的内容和已经问过的问题\n'+lead:brief;
       const result=await modelTurn('morning',{...(spoken||dictated?{input:'speech'}:{}),brief:recap,history:recent(turns),question:q},
         offer,()=>round===morningRound&&area.isConnected&&!panel.open);
       if(!result||result.handled)return;
       if(typeof result.reply!=='string'||!result.reply.trim())throw Error('没有收到回答。');
       if(result.operation&&globalThis.CheckIn?.respond?.({line:result.reply,offer:result.offer},q)){
         turns.push({question:q,reply:result.reply});if(!spoken)input.value='';info.textContent='';return;
       }
       if(!result.operation&&globalThis.CheckIn?.discuss?.(q,result)){
         if(!spoken)input.value='';info.textContent='';return;
       }
       turns.push({question:q,reply:result.reply});message(log,q,result.reply,result.steps);
       if(!spoken)input.value='';info.textContent=globalThis.CheckIn?.active()?'':'准备好了就开始学习，也可以继续聊。';
       if((spoken||st.speakMorning!==false)&&playback===morningAudio&&CloudVoice.ready())await say(area,result.reply);
       else {if(spoken&&!CloudVoice.ready())toast('朗读未开启。点字幕可查看回答。');globalThis.LumaMotion?.respond?.();}
     }catch(e){
       if(round!==morningRound||!area.isConnected)return;
       info.textContent=String(e.message||e);
       if(spoken){
         root?.classList.add('showWords');
         const retry=document.createElement('button');
         retry.type='button';retry.className='link';retry.textContent='重新提问';
         retry.title=q;retry.onclick=()=>{if(!input.disabled&&round===morningRound)void submit(q,true)};
         info.append(retry);
       }else if(!root?.classList.contains('typing'))toast(info.textContent);
     }
     finally{root?.classList.remove('preparing');input.disabled=false;if(round===morningRound&&area.isConnected&&!room&&!panel.open){if(!options.voice||root.classList.contains('typing'))input.focus();signalReady();}}
   };
 }
 function leave(){
   globalThis.StudyDesk?.clearPaper?.();
   globalThis.LumoAssistant?.clearReferences?.();
   shutdownMic();close();Guide.end();Memo.close();turns=[];morningRound++;morningAudio++;
 }
 document.addEventListener('keydown',e=>{
   if(Exam.visible()||e.isComposing||e.repeat||e.metaKey||e.ctrlKey||e.altKey||panel.open)return;
   if(e.key==='Escape'&&(room||$('#memo'))){
     e.preventDefault();e.stopImmediatePropagation();close();Memo.close(true);return;
   }
   if((!room?.voice&&e.target.closest?.('input,textarea,select,[contenteditable]'))||st?.route!=='book')return;
   if(e.key.toLowerCase()==='d'){dAt=Date.now();return;}
   if(e.key.toLowerCase()==='z'&&Date.now()-dAt<900){e.preventDefault();dAt=0;if(room?.voice||room&&Guide.active())textMode();else if(!room)open();return;}
   dAt=0;
 });
 async function handle(op){
   if(op==='aiSettings'){close();settings();}
   if(op==='askTutor')open();
   if(op==='disableAI'||op==='forgetAI'){
     if(op==='forgetAI'){show('<h2>移除两家服务的本机密钥？</h2><p>将停用文字模型，并移除这台 Mac 上 Lumo 保存的 DeepSeek 和 OpenAI 密钥。硅基流动的共用密钥请单独移除。云朗读授权单独管理。下次启用需重新填写密钥。本月用量记录保留。</p><div class="foot">'+act('close','取消')+act('confirmForget','移除','primary')+'</div>');return;}
     await disable(false);
   }
   if(op==='confirmForget')await disable(true);
 }
 async function disable(remove){
    Today.cancelPending();leave();if(typeof Drafts!=='undefined')Drafts.stop?.();host('stop');
    try{status=await host('aiOff',{remove});settings();}
    finally{status.enabled=false;await init().catch(()=>{});if(!reader())Today.opening();}
 }
 function announce(line){
   const area=$('#morning');
   ++morningAudio;
   if(area)void say(area,line);
 }
 return {visibleSection,modelTurn,transcript,rememberTurn(question,reply){turns.push({question,reply});if(turns.length>12)turns.shift();},restMic(){if(holdField)void releaseSpace(false);else hold(true);},announce,tap,answerParts,placeVoice,blur,heard,init,enabled,provider,ask,open,close,markers,leave,handle,morning,morningBusy,context,notesFor};
})();
