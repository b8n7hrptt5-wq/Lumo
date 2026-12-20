'use strict';
const PocketCalendar=(()=>{
 const S=StudySchedule;
 let view,date;
 const subjects=()=>[...new Set(db.books.map(b=>b.course.subject))];
 const fields={learn:'学完新课',review:'复习完',exam:'考试日期'};
 const dates=name=>Object.hasOwn(db.subjectDates,name)?db.subjectDates[name]:{};
 function model(){
   const groups=subjects().map(name=>({name,...dates(name),tasks:[],total:0,done:0}));
   const past=new Map();
   db.books.forEach((b,id)=>{
     const g=groups.find(g=>g.name===b.course.subject);
     g.total++;
     if(b.done.length===b.course.sections.length)g.done++;
     b.course.sections.forEach((s,j)=>{
       const title=g.name+' · '+s.title;
       if(b.done.includes(j)){
         if(!b.finished[j])return;
         const d=new Date(b.finished[j]);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());
         const day=d.toISOString().slice(0,10);
         if(!past.has(day))past.set(day,[]);
         past.get(day).push({title,past:true});return;
       }
       const minutes=Math.max(3,Math.ceil((b.course.minutes||12)/b.course.sections.length));
       g.tasks.push({title,id:id+'-'+j,minutes,order:id===db.current&&b.page===j?-1:id});
     });
   });
   const data=S.project(groups,S.today(),db.dailyMinutes,0,db.studyLimits,new Date(),db.fixedStudy,db.paperStudy);
   for(const [d,items] of past)data.calendar.set(d,[...(data.calendar.get(d)||[]),...items]);
   return data;
 }
 function open(){view=db.calendarView;date=S.today()}
 function page(){
   if(!view)open();
   const m=model();
   return '<div class="schedule">'+S.render(m,view,date,db.calendarView,esc)+
      (view!=='年'&&date>=S.today()?'<div class="scheduleTools"><button data-add-fixed>＋ 固定安排</button>'+btn('available','当天可用 '+(db.studyLimits[date]??db.dailyMinutes)+' 分钟')+'</div>':'')+'</div>';
 }
 function deadlines(){
   const {stats,urgent}=model(),first=urgent?.tasks[0];
   const jump=t=>'jump:'+t.id.replace('-',':');
   const mark=(label,v)=>'<span><small>'+label+'</small>'+(v?esc(v.slice(5,10).replace('-',' / ')):'—')+'</span>';
   const card=s=>{
     const date=s.exam||s.review||s.learn,what=s.exam?'考试':s.review?'复习完成':'学完';
     return '<section class="dueTile'+(s.gap?' urgent':'')+'">'+btn('editDates:'+s.idx,
       '<span class="dueTitle">'+S.face(s.rank)+'<b>'+esc(s.name)+'</b><small>'+esc(s.label)+'</small></span>'+
       '<span class="dueClock">'+(date?'<small>'+what+'</small><strong>'+esc(S.countdown(date))+'</strong>':'<strong>设置日期</strong>')+'<span aria-hidden="true">›</span></span>'+
       (date?'<span class="dueMarks">'+mark('学完',s.learn)+mark('复习完',s.review)+mark('考试',s.exam)+'</span>':'')+
       '<small>'+(s.exam?.includes('T')?esc(s.exam.replace('T',' '))+' 开考 · ':'')+'已读完 '+s.done+' / '+s.total+' 单元</small>','dueLine')+
       (s.need?'<details><summary>预计还需 '+S.time(s.need)+'</summary>'+
       s.tasks.map(t=>btn(jump(t),esc(t.title)+' · '+S.time(t.minutes),'link')).join('')+'</details>':'')+'</section>';
   };
   return btn('catalog',icon('back')+'讲义','link pocketBack')+'<h1>备考倒计时</h1>'+
    '<div id="deadlineDesk" class="examDates"><div class="scheduleTools">'+btn('daily','每天共 '+db.dailyMinutes+' 分钟','link')+btn('calendar',examLabel(),'link')+'</div>'+
    (first?'<aside class="nextDue"><div><small>优先学习</small><b>'+esc(first.title)+'</b></div>'+btn(jump(first),'开始学习','primary')+'</aside>':'')+
    (stats.length?'<div class="dueTiles">'+stats.map(card).join('')+'</div><details class="dueNote"><summary>如何估算时间？</summary>各科共享每天的学习时间，按本机单元时长和未读小节估算。总考试日期仅作提醒，各科按自己的目标排课。</details>':empty('添加课程后，就能分别设置各科的日期。','catalog','打开讲义'))+'</div>';
 }
 function edit(i){
   const name=subjects()[i],row=dates(name);
   show('<h2>'+esc(name)+'</h2>'+Object.entries(fields).map(([key,label])=>'<label>'+label+'<input name="'+key+'" type="date" value="'+esc(row[key]?.slice(0,10))+'"></label>').join('')+
    '<label>开考时间（选填）<input name="clock" type="time" value="'+esc(row.exam?.slice(11))+'"></label><p role="alert"></p>'+
    '<div class="sub">'+btn('cancel','取消')+btn('clearDates','清空日期','link')+btn('saveDates:'+i,'保存','primary')+'</div>');
 }
 async function saveDates(i){
   const get=k=>modal.querySelector('[name='+k+']').value;
   const learn=get('learn'),review=get('review'),exam=get('exam'),clock=get('clock');
   const name=subjects()[i];
   if(clock&&!exam||learn&&review&&learn>review||exam&&(review>exam||learn>exam)){
     modal.querySelector('p').textContent='请按学完、复习完、考试的顺序填写，并为开考时间选择日期。';return;
   }
   await update(d=>{
     if(!learn&&!review&&!exam)delete d.subjectDates[name];
     else d.subjectDates={...d.subjectDates,[name]:{learn,review,exam:exam+(clock?'T'+clock:'')}};
   });modal.close();render();
 }
 async function change(op){
   if(op.startsWith('item'))return act('jump:'+op.slice(4).replace('-',':'));
   if(op==='pin')await update(d=>d.calendarView=view);
   else [view,date]=S.navigate(op,view,date);
   render();
 }
 let last;
 const fingerprint=d=>JSON.stringify([d.books.map(x=>[x.course.subject,x.course.title]),d.calendarView,d.dailyMinutes,d.studyLimits,d.subjectDates]);
 function paperOpen(request){
   PaperSession.open({value:db.paperStudy,budget:db.dailyMinutes,limits:db.studyLimits,fixed:db.fixedStudy,look:db.look,
     service:LessonCoach.active()?LessonCoach.label():'',ask:LessonCoach.askPaper,
     save:value=>update(next=>next.paperStudy=value),
     close:dirty=>{if(dirty&&route==='home')render()}
   },request);
 }
 async function command(c){
   if(c.paper){paperOpen(c.paper);return '请确认科目、学习天数和时长。'}
   if(c.error)return c.error;
   if(c.askDaily)return '每天安排 '+db.dailyMinutes+' 分钟。';
   if(c.browse){date=c.browse;view='日';render('home');return '已打开 '+date+'，没有改变默认视图。'}
   if(c.undo){
     if(!last||last.day!==S.today()||last.after!==fingerprint(db))return '没有可撤销的日历调整。';
     await update(d=>d[last.key]=last.before);last=null;view=null;
     return '已撤销刚才的日历调整。';
   }
   if(c.correction&&!(last?.key==='dailyMinutes'&&last.day===S.today()&&last.after===fingerprint(db)))return '请说明每天学多少分钟，原安排未变。';
   let key,value,result;
   if(c.view){key='calendarView';value=c.view;result='默认显示「'+value+'」。'}
   else if(c.daily){key='dailyMinutes';value=c.daily;result='每天安排 '+value+' 分钟。'}
   else if(c.date){key='studyLimits';value={...db.studyLimits,[c.date]:c.minutes};result=c.date+' 可用 '+c.minutes+' 分钟。'}
   else {
     const name=c.subject,x={...dates(name)};
     x[c.key]=c.value+(c.key==='exam'&&c.value.length===10&&x.exam?.length===16?x.exam.slice(10):'');
     const end=x.exam?.slice(0,10);
     if(x.learn&&x.review&&x.learn>x.review||end&&(x.learn>end||x.review>end))return '日期冲突，原安排未变。请按学完、复习完、考试的顺序设置。';
     key='subjectDates';value={...db.subjectDates,[name]:x};
     result=name+fields[c.key]+'已设为 '+x[c.key].replace('T',' ')+'。';
   }
   const before=db[key];await update(d=>d[key]=value);
   last={key,before,after:fingerprint(db),day:S.today()};
   if(c.date){
     const rows=(model().calendar.get(c.date)||[]).filter(x=>x.id!=null);
     if(rows.length)result+='先做「'+rows[0].title+'」，约 '+rows[0].minutes+' 分钟。'+(rows.length>1?'接着做'+rows.slice(1).map(x=>x.title).join('、')+'。':'');
   }
   return result;
 }
 function attach(){
   if(!el('.schedule'))return;
   S.pinnedEditor(stage,date,db.fixedStudy,async rows=>{
     if(writing)throw Error('请等待当前更改保存。');
     writing=true;
     try{await update(d=>d.fixedStudy=rows);render()}finally{writing=false}
   });
 }
 return {paperOpen,open,page,deadlines,edit,saveDates,change,command,subjects,attach,selected:()=>date,reset:()=>{last=null;view=null}};
})();
