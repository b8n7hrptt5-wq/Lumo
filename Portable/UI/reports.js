'use strict';
// Facts are computed locally. The model may suggest a next step, never supply a score or a citation.
const StudyReports=(()=>{
 const {today,add,valid}=StudySchedule;
 const names=['日报','周报','月报'];
 const text=(x,n=100)=>{const s=String(x??'').trim();return s.length>n?s.slice(0,n)+'…':s};
 const localDay=t=>{
   const d=new Date(t);
   return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 };
 function periods(kind,end){
   const start=kind===0?end:kind===1?add(end,-((new Date(end+'T12:00:00').getDay()+6)%7)):end.slice(0,8)+'01';
   const previous=kind===2?add(start,-1).slice(0,8)+'01':add(start,kind===1?-7:-1);
   const same=add(previous,StudySchedule.diff(end,start));
   return {start,end,previous,until:same<start?same:add(start,-1)};
 }
 function collect(kind,end){
   const period=periods(kind,end),subjects=new Map(),topics=new Map();
   const counter=()=>({打开:0,读完:0,首答:0,重练:0,试卷作答:0,笔记:0,疑问:0,可核对选择题:0,其中答对:0});
   function record(at,info,type,detail={},priority=0){
     if(!Number.isSafeInteger(at)||at<2||at>Date.now())return;
     const day=localDay(at),previous=day<period.start;
     if(day<period.previous||day>end||previous&&day>period.until)return;
     if(!subjects.has(info.subject))subjects.set(info.subject,{subject:info.subject,本期:counter(),对照期:counter(),rows:[]});
     const group=subjects.get(info.subject),stats=previous?group.对照期:group.本期;
     stats[type]++;
     if(detail.result==='答对'||detail.result==='答错'){
       stats.可核对选择题++;stats.其中答对+=Number(detail.result==='答对');
     }
     if(!previous)group.rows.push({at,priority,row:{day,...info,type,...detail}});
   }
   function answer(q,x,verified){
     const choice=Number.isInteger(x)&&q.options?.[x]!=null;
     const pick=k=>String.fromCharCode(65+k)+' '+text(q.options[k],110);
     const detail={stem:text(q.stem,240),answer:choice?pick(x):text(x,240),source:text(q.source,110)};
     if(choice&&verified&&Number.isInteger(q.key)&&q.options[q.key]!=null){
       detail.expected=pick(q.key);detail.result=x===q.key?'答对':'答错';
     }else{
       detail.result='待核对，不评分';
       if(q.reference&&q.evidence)detail.reference=text(q.reference,120);
     }
     if(q.evidence)detail.evidence=text(q.evidence,90);
     return detail;
   }
   db.books.forEach(b=>{
     const c=b.course,info=j=>({subject:text(c.subject,60),unit:text(c.title,80),section:text(c.sections[j]?.title,80)});
     c.sections.forEach((s,j)=>topics.set(JSON.stringify([c.subject,c.volume,c.title,s.id]),info(j)));
     record(b.readAt,info(b.page),'打开');
     for(const [j,t] of Object.entries(b.finished))record(t,info(j),'读完',{},1);
     for(const [j,t] of Object.entries(b.noteTimes||{}))if(b.notes[j]?.trim())record(t,info(j),'笔记',{excerpt:text(b.notes[j],160)},4);
     const first=new Map();
     for(const a of b.history){
       const q=c.questions[a.j],row=answer(q,a.answer,!b.omitted?.includes(a.j)&&q.source&&q.source!=='未标明出处'),prior=first.get(a.j);
       if(prior&&prior.at>1&&localDay(prior.at)>=period.start&&prior.at<a.at)row.first=answer(q,prior.answer,true).answer;
       record(a.at,info(c.sections.findIndex(s=>s.id===q.section)),prior?'重练':'首答',row,prior?7:row.result==='答错'?6:5);
       if(!prior)first.set(a.j,a);
     }
   });
   const room=PracticeRoom.parse(db.practiceRoom);
   for(const x of room.doubts){
     if(topics.has(x.topic))record(x.time,topics.get(x.topic),'疑问',{excerpt:text(x.text,160)},4);
   }
   for(const a of room.attempts){
     if(a.status!=='done')continue;
     a.items.forEach((q,j)=>{
       if(!String(a.answers[j]??'').trim()||a.issues.includes(j))return;
       const info=topics.get(q.topic)||{subject:text(q.subject,60)||'未分科',unit:text(q.unit,80),section:text(q.title,80)};
       const detail=answer(q,a.answers[j],q.verified&&q.source&&q.source!=='未标明出处');
       record(a.finished,info,a.prior?'重练':'试卷作答',detail,5);
     });
   }
   const groups=[...subjects.values()].filter(g=>g.rows.length);
   for(const g of groups)g.rows.sort((a,b)=>b.priority-a.priority||b.at-a.at);
   groups.sort((a,b)=>b.rows[0].at-a.rows[0].at);
   const data={period,stats:groups.slice(0,8).map(({rows,...rest})=>rest),records:[]};
   // Round-robin prevents one long course from crowding out all the other subjects.
   outer:for(let i=0;i<30;i++){
     let added=false;
     for(const group of groups.slice(0,8)){
       if(!group.rows[i])continue;
       data.records.push({id:data.records.length+1,...group.rows[i].row});
       if(JSON.stringify(data).length>20900){data.records.pop();break outer}
       added=true;
       if(data.records.length===30)break outer;
     }
     if(!added)break;
   }
   return data;
 }
 const interval=(a,b)=>a===b?a:a+' 至 '+b;
 const label=p=>interval(p.start,p.end);
 const counts=s=>['打开','读完','首答','重练','试卷作答','笔记','疑问'].filter(k=>s[k]).map(k=>k+' '+s[k]).join(' · ')||'没有记录';
 function proof(r){
   const heading=[r.day,r.subject,r.unit,r.section].filter(Boolean).map(esc).join(' · ');
   const values=[['题目',r.stem],['本期首答',r.first],['作答',r.answer],['正确选项',r.expected],['参考',r.reference],['依据',r.evidence],['出处',r.source],['摘录',r.excerpt]];
   return '<div class="reportFact"><small>'+heading+'</small><p>'+esc(r.type)+(r.result?' · '+esc(r.result):'')+'</p>'+
     values.filter(x=>x[1]).map(([key,v])=>'<div><b>'+key+'</b>　'+esc(v)+'</div>').join('')+'</div>';
 }
 function comparison(data){
   const p=data.period;
   return '<details><summary>逐科记录与同期对照</summary><small>本期 '+label(p)+'<br>对照 '+interval(p.previous,p.until)+'</small>'+
     data.stats.map(s=>'<p><b>'+esc(s.subject)+'</b><br>'+counts(s.本期)+'<br>对照期　'+counts(s.对照期)+'</p>').join('')+
     '<small>打开只统计每章最近一次。读完由完成本章记录，重练单独统计。'+(data.stats.length===8?'最多展示 8 科。':'')+'</small></details>';
 }
 let kind=0,day='',auto=false,job=null,queued=null,preview=null,error='',reports=[],speaking=null,saving=false;
 const key=(k,p)=>k+'-'+p.start;
 const selection=()=>day||today();
 const savedKey=r=>key(r.kind,r.data.period);
 const action=(name,title,style='link')=>btn('digest:'+name,title,style);
 function panel(){
   const data=collect(kind,selection()),model=LessonCoach.active();
   const enable=model?'' : action('setup','设置文字模型');
   return '<div class="digestHead"><h2>AI 学情分析</h2></div>'+
     '<div class="digestOptions"><div>'+names.map((n,i)=>'<button data-go="digest:kind:'+i+'" aria-pressed="'+(kind===i)+'">'+n+'</button>').join('')+
     '</div><input aria-label="报告截止日期" type="date" min="1900-01-01" max="'+today()+'" value="'+selection()+'"></div>'+
     '<div class="digestHead"><small>'+label(data.period)+'</small>'+
     (job?action('cancel','取消生成'):!model?enable:data.records.length?action('preview','生成'+names[kind],'primary'):'')+'</div>'+
     '<div role="status">'+(job?'正在生成'+names[job.kind]+'…':error?esc(error):!data.records.length?'这段时间没有可用记录。':'')+'</div>'+
     (data.records.length?comparison(data):'')+
     (reports.length?'<h2>已保存</h2>'+list(reports.map((r,i)=>entry('digest:open:'+r.id,names[r.kind]+' · '+label(r.data.period),new Date(r.time).toLocaleString('zh-CN')+' · '+r.items.length+' 条建议'))):'')+
     '<div class="digestHead digestAuto"><span>课后自动总结</span><button type="button" role="switch" aria-label="课后自动总结" aria-checked="'+auto+'" data-go="digest:'+(auto?'off':'auto')+'"><span></span></button></div>';
 }
 function refresh(){
   const target=el('.digests');if(!target)return;
   target.innerHTML=panel();
   const field=target.querySelector('input');
   field.onchange=()=>{
     if(!field.checkValidity()||!valid(field.value)){field.value=selection();return}
     day=field.value;error='';refresh();
   };
 }
 function consent(automatic){
   if(!LessonCoach.active())return LessonCoach.setup();
   preview=automatic?null:collect(kind,selection());
   if(!automatic&&!preview.records.length)return tip('没有可发送的记录。');
   const p=preview?.period;
   show('<h2>'+(automatic?'开启自动日报？':'生成'+names[kind]+'？')+'</h2><p>'+
     (automatic?'仅本次会话、当前课程库和当前模型有效。每首次完成一章，会用当天记录生成或更新一份日报。可随时在学习小结关闭。':
      '本期 '+label(p)+'，对照 '+interval(p.previous,p.until)+'。本期选取 '+preview.records.length+' 条依据。相同周期会更新已有报告。')+'</p>'+
     '<p>发送给 DeepSeek（'+esc(LessonCoach.model())+'），每次按账户用量计费。取消后已发出的请求仍可能计费。</p>'+
     '<p>发送本期与对照期'+(automatic?'（前一天）':'')+'分科计数，以及本期最多 8 科、30 条记录的日期、章节、最近打开、读完、题目、作答与重练、答案依据、笔记和疑问摘录。聊天、个人偏好和图片不发送。</p>'+
     '<small>报告和依据保存在本机，导出课程不包含报告。删除原记录后如需清除摘录，请一并删除报告。</small>'+
     (automatic?'':'<details><summary>查看将发送的记录</summary>'+comparison(preview)+preview.records.map(proof).join('')+'</details>')+
     '<div class="sub">'+btn('cancel','取消')+action(automatic?'allow':'send',automatic?'同意并开启':'确认生成','primary')+'</div>');
 }
 function stop(){
   if(!speaking)return;
   speaking=null;
   if(window.RelayAndroid?.stopReport)RelayAndroid.stopReport();else window.speechSynthesis?.cancel();
   const b=modal.querySelector('[data-go^="digest:speak"]');if(b)b.textContent='朗读';
 }
 function leave(){stop();preview=null}
 function resetSession(){
   saving=false;leave();auto=false;queued=null;job=null;error='';day='';kind=0;
 }
 async function load(){
   resetSession();reports=[];
   const scope=db.summaryScope;
   const saved=await Relay.get('summaries/'+scope);
   if(scope===db.summaryScope&&Array.isArray(saved))reports=saved;
 }
 function parse(raw,data){
   const result=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
   if(!Array.isArray(result?.items))throw Error();
   const used=new Set(),items=[];
   for(const x of result.items){
     const r=data.records.find(row=>row.id===x?.id);
     if(!r||used.has(r.id)||typeof x.advice!=='string'||!x.advice.trim()||x.advice.length>350||/掌握|精通|学会了|已经懂|完全理解|不及格|能力[强弱]|\d+\s*[%分]/.test(x.advice))continue;
     used.add(r.id);items.push({id:r.id,advice:x.advice.trim()});
     if(items.length===8)break;
   }
   if(!items.length)throw Error();
   return items;
 }
 async function launch(k,data,automatic){
   if(job||!LessonCoach.active()||!data.records.length)return;
   const task=job={kind:k,scope:db.summaryScope,model:LessonCoach.model(),automatic};
   const active=()=>job===task&&db.summaryScope===task.scope&&LessonCoach.active()&&task.model===LessonCoach.model()&&(!automatic||auto);
   error='';refresh();
   try{
     const raw=await LessonCoach.summarize(data);
     if(!active())return;
     const items=parse(raw,data);
     const r={id:crypto.randomUUID(),kind:k,data,items,time:Date.now(),model:task.model};
     const next=[r,...reports.filter(x=>savedKey(x)!==savedKey(r))];
     saving=true;
     await Relay.saveReports(task.scope,next);
     if(job===task&&db.summaryScope===task.scope){reports=next;tip(names[k]+'已保存到学习小结')}
   }catch(e){
     if(!active())return;
     error=(e.message?.startsWith('文字模型')?e.message:'没有收到可核对的完整报告或未能保存。请检查模型配置和存储，稍后手动重试。');
     tip(names[k]+'生成失败，可在学习小结重试');
   }finally{
     if(job===task){job=null;saving=false;refresh()}
     drain();
   }
 }
 let timer;
 function drain(){
   clearTimeout(timer);
   if(!queued||!auto||job||!LessonCoach.active())return;
   if(LessonCoach.busy()){timer=setTimeout(drain,600);return}
   const data=queued;queued=null;launch(0,data,true);
 }
 function completed(){
   if(!auto||!LessonCoach.active())return;
   try{queued=collect(0,today());drain()}catch{tip('记录读取失败，请在学习小结重试')}
 }
 function detail(i){
   const r=reports.find(x=>x.id===i);
   if(!r)return;
   const speech=window.RelayAndroid?.speakReport||window.speechSynthesis;
   show('<div class="digestDetail"><div class="sub"><h2>'+names[r.kind]+'</h2>'+btn('cancel','关闭','link')+'</div><b>'+label(r.data.period)+'</b>'+
     '<p><small>DeepSeek · '+esc(r.model)+' · '+new Date(r.time).toLocaleString('zh-CN')+'</small></p>'+
     '<p>阅读和重练不足以证明掌握。书面作答未评分，建议请结合原题核对。</p>'+
     comparison(r.data)+r.items.map(item=>{
       const row=r.data.records.find(v=>v.id===item.id);
       return '<section><b>'+esc(row.subject)+' · '+esc(row.section||row.unit)+'</b><p>'+esc(item.advice)+'</p><details><summary>查看依据 · '+esc(row.type)+'</summary>'+proof(row)+'</details></section>';
     }).join('')+'<div class="sub">'+(speech?action('speak:'+i,'朗读','pill'):'')+action('remove:'+i,'删除')+'</div></div>');
   modal.addEventListener('close',stop,{once:true});
 }
 function speak(i){
   if(speaking)return stop();
   const r=reports.find(x=>x.id===i);
   if(!r){modal.close();return tip('报告已更新，请重新打开')}
   const message=names[r.kind]+'。'+r.items.map(x=>r.data.records.find(row=>row.id===x.id).subject+'。'+x.advice).join('。');
   const token=speaking=crypto.randomUUID();
   const done=()=>{if(speaking===token)stop()};
   modal.querySelector('[data-go^="digest:speak"]').textContent='停止朗读';
   if(window.RelayAndroid?.speakReport)return RelayAndroid.speakReport(token,message);
   const u=new SpeechSynthesisUtterance(message);u.lang='zh-CN';
   const voices=speechSynthesis.getVoices(),local=voices.find(v=>v.localService&&/^zh/i.test(v.lang));
   if(local)u.voice=local;
   else if(voices.length){done();return tip('请先在系统中安装本机中文语音')}
   u.onend=done;u.onerror=()=>{if(speaking===token){tip('系统没有可用的中文语音');done()}};
   speechSynthesis.speak(u);
 }
 window.reportSpoken=id=>{if(speaking===id)stop()};
 async function act(a,v){
   switch(a){
     case 'setup':return LessonCoach.setup();
     case 'kind':kind=+v;error='';return refresh();
     case 'auto':return consent(true);
     case 'allow':modal.close();auto=LessonCoach.active();return refresh();
     case 'off':auto=false;queued=null;if(job?.automatic&&!saving)job=null;return refresh();
     case 'preview':return consent(false);
     case 'send':{
       if(!preview||job)return;
       const data=preview;preview=null;modal.close();launch(kind,data,false);return;
     }
     case 'cancel':
       if(saving)return tip('报告正在写入本机');
       queued=null;job=null;error='已取消。已发出的请求仍可能计费。';return refresh();
     case 'open':return detail(v);
     case 'speak':return speak(v);
     case 'remove':stop();return show('<h2>删除这份报告？</h2><p>一并删除报告里的依据摘录。原来的练习和笔记会保留。</p><div class="sub">'+btn('cancel','取消')+action('delete:'+v,'确认删除','primary')+'</div>');
     case 'delete':{
       if(saving||job)return tip('请等待报告生成完成');
       const next=reports.filter(r=>r.id!==v);
       if(next.length===reports.length){modal.close();return tip('报告已更新，请重新打开')}
       await Relay.saveReports(db.summaryScope,next);reports=next;modal.close();return refresh();
     }
   }
 }
 return {act,load,refresh,completed,leave,resetSession};
})();
