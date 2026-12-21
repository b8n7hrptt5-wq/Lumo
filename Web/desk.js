'use strict';
globalThis.StudyDesk=(()=>{
  const cal=StudySchedule;
  function plan(){
    const today=day(),cfg=Planner.settings(st),raw=Subjects.asMap(cfg,Subjects.names()),pace=Planner.calibration(books,st,today);
    const move=st.deferredStudy;
    const shifted=move?.from===today&&st.studyLimits?.[today]===0&&Array.isArray(move.tasks);
    const groups=new Map(),current=shifted?move.tasks:st.plan?.day===today?st.plan.tasks||[]:[];
    books.forEach((b,id)=>{
      const n=b.subject,u=st.units?.[b.id]||{};
      if(!groups.has(n))groups.set(n,{name:n,...Planner.subjectPlan({subjects:raw},n,today),finished:cfg.finished.includes(n),count:0,left:0,tasks:[]});
      const g=groups.get(n);g.count++;
      const saved=Object.hasOwn(raw,n)?raw[n]:{};
      g.derivedLearn=!!g.learn&&!saved.learn;
      g.derivedReview=!!g.review&&!saved.review;
      const rule=st.studyPauses?.['subject:'+n];
      const add=(review,minutes,ready=rule,title=b.title,section='')=>{
        if(ready==='manual')return;
        const i=current.findIndex(t=>!t.done&&t.bookId===b.id&&t.kind===(review?'review':'learn'));
        g.tasks.push({id:id*2+Number(review),order:i<0?current.length+id:i,review,minutes,ready,section,title:n+' · '+(review?'复习 ':'')+title});
      };
      if(!u.completed){
        g.left++;
        const open=st.studyPauses?Core.sections(b,u).filter(r=>!r.done):[];
        if(open.some(r=>Planner.held(st,'lesson:'+b.id+'/'+r.s.id,today))){
          g.paused=true;
          const each=Math.ceil(Planner.remaining(b,u,pace)/open.length);
          for(const {s} of open){
            const dates=[rule,st.studyPauses['lesson:'+b.id+'/'+s.id]];
            if(!dates.includes('manual'))add(false,each,dates.filter(cal.valid).sort().at(-1),s.title,s.id);
          }
        }else add(false,Planner.remaining(b,u,pace));
      }
      const due=Planner.histories(b,u,today,st).filter(x=>x.due||x.weak);
      if(due.length)add(true,2*due.length+1);
    });
    for(const name of Subjects.names()){
      const item=Object.hasOwn(raw,name)?raw[name]:{};
      if(!groups.has(name))groups.set(name,{name,...item,finished:cfg.finished.includes(name),tasks:[],count:0,left:0});
      if(item.source==='paper')groups.get(name).source='paper';
    }
    const model=cal.project([...groups.values()],today,cfg.core,Math.floor((st.days?.[today]?.seconds||0)/60),st.studyLimits,new Date(),st.fixedStudy,st.paperStudy,st.studyPauses);
    for(const s of model.stats)if(!s.count&&!s.over&&!Planner.held(st,'subject:'+s.name,today))s.label=s.source==='paper'?'实体书':'自主学习';
    for(const [d,h] of Object.entries(st.days||{})){
      if(!cal.valid(d)||d>today)continue;
      const b=books.find(b=>b.id===h.id);
      const list=model.calendar.get(d)||[];
      if(h.seconds||h.submits||b)list.push({past:true,title:(b?'最近打开 · '+b.title:'学习记录')+' · '+cal.time(Math.round((h.seconds||0)/60))});
      if(list.length)model.calendar.set(d,list);
    }
    return model;
  }
  function signal(){
    if(!st||!books.length)return '';
    const s=plan().urgent;
    return s?s.name+' · '+s.label:'';
  }
  function dates(s){
    return [[s.derivedLearn?'建议学完':'学完',s.learn],[s.derivedReview?'建议复习完':'复习完',s.review],['考试',s.exam]].filter(([,v])=>v).map(([name,v])=>
      name+' '+v.replace('T',' ')+' · '+cal.countdown(v)).join('　')||'设置目标与考试日期';
  }
  function summary(s){
    return '<button data-act="dueEdit:'+s.idx+'" class="dueLine">'+cal.face(s.rank)+'<span>剩 '+s.left+' / '+s.count+' 单元 · '+safe(s.label)+'<small>'+safe(dates(s))+'</small></span></button>';
  }
  function deadlines(){
    const m=plan(), first=m.urgent;
    const mark=(label,v)=>'<span><small>'+label+'</small>'+ (v?safe(v.slice(5,10).replace('-',' / ')):'—')+'</span>';
    const card=s=>{
      const date=s.exam||s.review||s.learn,what=s.exam?'考试':s.review?'复习完成':'学完';
      return '<section class="dueTile'+(s.gap?' urgent':'')+'"><button data-act="dueEdit:'+s.idx+'" class="dueLine">'+
        '<span class="dueTitle">'+cal.face(s.rank)+'<b>'+safe(s.name)+'</b><small>'+safe(s.label)+'</small></span>'+
        '<span class="dueClock">'+(date?'<small>'+what+'</small><strong>'+safe(cal.countdown(date))+'</strong>':'<strong>设置日期</strong>')+'<span aria-hidden="true">›</span></span>'+
        (date?'<span class="dueMarks">'+mark(s.derivedLearn?'建议学完':'学完',s.learn)+mark(s.derivedReview?'建议复习完':'复习完',s.review)+mark('考试',s.exam)+'</span>':'')+
        '<small>'+(s.exam?.includes('T')?safe(s.exam.replace('T',' '))+' 开考 · ':'')+(s.count?'剩 '+s.left+' / '+s.count+' 单元':'目标日 '+safe(date?.slice(0,10)||'未设置'))+'</small></button>'+
        (s.need?'<details><summary>预计还需 '+cal.time(s.need)+'</summary>'+
        s.tasks.map(t=>act('switch:'+books[Math.floor(t.id/2)].id,safe(t.title)+' · '+cal.time(t.minutes),'link')).join('')+'</details>':'')+'</section>';
    };
    show('<h2>备考倒计时</h2><div id="deadlineDesk" class="examDates"><div class="scheduleTools"><span>每天共 '+Planner.settings(st).core+' 分钟</span>'+act('planPrefs','编辑时间','link')+'</div>'+
      (first?.tasks.length?'<aside class="nextDue"><div><small>优先学习 · '+safe(first.name)+'</small><b>'+safe(first.tasks[0].title)+'</b></div>'+act('switch:'+books[Math.floor(first.tasks[0].id/2)].id,'开始学习','primary')+'</aside>':'')+
      (m.stats.length?'<div class="dueTiles">'+m.stats.map(card).join('')+'</div><details class="dueNote"><summary>时间是怎么算的？</summary>根据章节长度、已读位置、练习与到期复习估算。各科共享每天的学习时间，优先安排临近目标的任务。点击科目可以修改日期。</details>':row('books','导入课程后设置考试日期'))+'</div>');
  }
  function calendar(view=st.calendarView||'今天',d=day()){
    const m=plan();
    show('<h2>日历</h2><div id="calendarDesk" class="schedule">'+
      cal.render(m,view,d,st.calendarView||'今天',safe,day())+
      (d>=day()&&view!=='年'?'<button class="link" data-add-fixed>＋ 固定安排</button>':'')+
      (d>=day()&&view!=='年'?'<form id="dayLimit"><label>当天可学 <input aria-label="当天可学分钟" min="0" max="480" required type="number" value="'+(st.studyLimits?.[d]??Planner.settings(st).core)+'"> 分钟</label><button>调整</button><button type="button" data-reset>恢复日常</button></form>':'')+'</div>');
    const desk=$('#calendarDesk');
    desk.onclick=async e=>{
      const paper=e.target.closest('[data-paper]')?.dataset.paper;
      if(paper)return paperOpen(paper,()=>{if(desk.isConnected)calendar(view,d)});
      const op=e.target.closest('[data-cal]')?.dataset.cal;
      if(!op)return;
      if(op==='pin'){
        if(await persist('calendarView',view,false)){if(desk.isConnected)calendar(view,d)}
        else toast('未能保存默认视图')
      }else if(op.startsWith('item')){
        const [num,key]=op.slice(4).split(':'),x=Number(num),b=books[Math.floor(x/2)];
        if(key)return switchTo(b.id,'book','s-'+decodeURIComponent(key));
        const task=st.plan?.tasks?.find(t=>!t.done&&t.bookId===b.id&&t.kind===(x%2?'review':'learn'));
        if(task&&d===day()&&st.plan?.day===d)Today.launch(false,task);
        else switchTo(b.id,x%2?'quiz':'book');
      }else calendar(...cal.navigate(op,view,d));
    };
    cal.pinnedEditor(desk,d,st.fixedStudy,async rows=>{
      if(!await persist('fixedStudy',rows,d===day()))throw Error('未保存，已保留原安排。');
      if(st.paperStudy?.chain){blockDay='';await checkBlocks()}
      if(desk.isConnected)calendar(view,d);
    });
    const form=$('#dayLimit');
    if(form){
      async function set(n){
        const before=m.calendar.get(d)?.filter(t=>t.id!=null).reduce((a,t)=>a+t.minutes,0)||0;
        const limits={...st.studyLimits};if(n==null)delete limits[d];else limits[d]=n;
        if(!await persist('studyLimits',limits,d===day()))return toast('调整没有保存，已恢复原安排');
        if(st.paperStudy?.chain){blockDay='';await checkBlocks()}
        if(!desk.isConnected)return;
        calendar(view,d);
        const next=plan(),moves=[];
        for(const t of m.calendar.get(d)||[]){
          if(t.id==null)continue;
          const to=[...next.calendar].filter(([date,list])=>date>d&&list.some(x=>x.id===t.id)).map(([date])=>date).sort()[0];
          const amount=(next.calendar.get(d)||[]).find(x=>x.id===t.id)?.minutes||0;
          if(t.minutes>amount)moves.push(safe(t.title)+' · '+(t.minutes-amount)+' 分钟'+(to?' 改到 '+to+' 起':' 暂无可用时段'));
        }
        if(moves.length)$('#dayLimit').insertAdjacentHTML('afterend','<div role="status"><b>可用时间已调整</b><p>'+moves.join('<br>')+'</p></div>');
        const after=next.calendar.get(d)?.filter(t=>t.id!=null).reduce((a,t)=>a+t.minutes,0)||0;
        toast('已按可用时间调整，'+d+' 从 '+before+' 分钟改为 '+after+' 分钟');
      }
      form.onsubmit=e=>{e.preventDefault();set(form.querySelector('input').valueAsNumber)};
      form.querySelector('[data-reset]').onclick=()=>set(null);
    }
  }
  let saving=false,lastEdit=null;
  async function persist(key,value,replan=true,patch={}){
    if(saving)return false;
    const owner=st,old=owner[key],plan=owner.plan,prior=owner.previousPlan;
    const priorValues=Object.fromEntries(Object.keys(patch).map(k=>[k,owner[k]]));
    saving=true;
    try{
      Object.assign(owner,patch);
      owner[key]=value;
      await (replan&&books.length?Today.replan(false,false):save(true));
      if(st!==owner)return false;
      return true;
    }catch{
      if(owner[key]===value){
        for(const k of Object.keys(patch))if(owner[k]===patch[k])owner[k]=priorValues[k];
        if(old===undefined)delete owner[key];else owner[key]=old;
        if(replan){owner.plan=plan;owner.previousPlan=prior}
      }
      return false;
    }finally{saving=false;if(st===owner)Sidebar.sync()}
  }
  async function changeByRequest(key,value,replan=true){
    const owner=st,previous=st[key];
    if(!await persist(key,value,replan))return false;
    lastEdit={owner,key,value,previous,replan,day:day()};
    return true;
  }
  // Compare the actual unfinished list, not the ticking elapsed-time counter.
  function pendingLessons(){
    if(!books.length)return [];
    return Today.ensure().tasks.filter(t=>!t.done).map(t=>({
      kind:t.kind,bookId:t.bookId,subject:t.subject,optional:t.optional,sections:t.sections,questionIds:t.questionIds
    }));
  }
  async function postpone(target){
    const base=day(),cfg=Planner.settings(st),tasks=pendingLessons();
    if(cal.add(base,1)!==target)return '日期已经变化，请重新安排。';
    if(tasks.some(t=>{
      const exam=Planner.subjectPlan(cfg,t.subject,base).exam;
      return exam&&exam.slice(0,10)<=target;
    }))return '有课将在今天或明天开考，无法整批顺延。原安排未改。';
    let result;
    try{
      result=cal.deferPlan({value:st.paperStudy,rules:st.studyPauses,budget:cfg.core,limits:st.studyLimits,
        fixed:cal.fixedRows(st.fixedStudy),used:Math.floor((st.days?.[base]?.seconds||0)/60)},base,tasks.length);
    }catch{return '无法核对实体书安排，原课表未改。'}
    if(result.error)return result.error;
    if(!await confirmChange('顺延今天的学习？',result.detail))return '没有更改，仍按原来的安排。';
    if(day()!==base||JSON.stringify(tasks)!==JSON.stringify(pendingLessons()))return '待学内容已变化，请重新安排。';
    const value={...st.studyLimits,[base]:0},deferredStudy={from:base,target,tasks};
    const previous=st.studyLimits,oldMove=st.deferredStudy,oldPaper=st.paperStudy;
    const patch={deferredStudy};
    if(result.paper)patch.paperStudy=JSON.parse(result.paper);
    if(!await persist('studyLimits',value,true,patch))return '顺延没有保存，仍按原来的安排。';
    reading=null;
    lastEdit={owner:st,key:'studyLimits',value,previous,replan:true,day:base,move:deferredStudy,oldMove,
      oldPaper,paper:st.paperStudy,fixed:st.fixedStudy,settings:JSON.stringify(st.planSettings)};
    return result.reply;
  }
  async function undo(){
    const edit=lastEdit;
    if(!edit||edit.owner!==st||edit.day!==day()||st[edit.key]!==edit.value)return '没有可撤销的日历调整，已保留当前设置。';
    const patch={};
    if(edit.move){
      if(edit.move!==st.deferredStudy||edit.paper!==st.paperStudy||edit.fixed!==st.fixedStudy||edit.settings!==JSON.stringify(st.planSettings))return '课表已变化，不能撤销这次顺延。';
      patch.deferredStudy=edit.oldMove;
      if(edit.paper!==edit.oldPaper){
        try{patch.paperStudy=JSON.parse(cal.undoDefer(edit.paper,edit.oldPaper))}
        catch{return '实体书已有新的进度，不能撤销顺延。'}
      }
    }
    if(!await persist(edit.key,edit.previous,edit.replan,patch))return '撤销没有保存，仍按原计划。';
    lastEdit=null;
    return '已撤销上一次日历调整，学习记录保持原样。';
  }
  function room(mode='list',options){
    if(Exam.visible()&&!document.querySelector('#roomPapers'))return;
    const session=vaultSession;
    const topics=books.flatMap(b=>b.sections.map(s=>({
      id:JSON.stringify([b.id,s.id]),unit:b.title,subject:b.subject,title:s.title,
      text:[...s.body,...(s.table||[]).map(r=>r.join(' ')),...(s.after||[])].join('\n'),source:b.source,
      note:[...Tutor.notesFor(s.id,st.units?.[b.id]||{}).values()].map(n=>n.text).join('\n'),
      items:b.questions.filter(q=>q.section===s.id).map(q=>({...q,weak:!!st.units?.[b.id]?.answers?.[q.id]?.first&&st.units[b.id].answers[q.id].first.pick!==q.key}))
    })));
    try{
      PracticeRoom.open({topics,canSearch:true,fillPaper:async (params,canContinue)=>{
        if(!Tutor.enabled('chat'))throw Error('请在设置中开启文字模型和答疑预算。');
        const page=params.mode==='web'?await host('paperLookup',{term:params.query||params.subject}):null;
        if(vaultSession!==session)throw Error('已切换课程库。');
        if(!canContinue())return;
        const result=await Tutor.ask('paperFill',{...params,context:page?.excerpt||params.context});
        if(vaultSession!==session)throw Error('已切换课程库。');
        return {items:result.items.map(q=>({...q,url:page?.url}))};
      },dates:Subjects.asMap(Planner.settings(st),Subjects.names()),
        pickFile:()=>host('transferIn'),sendFile:raw=>host('transferOut',{raw,study:true}),
        saveDates:async patch=>{
          const cfg=Planner.settings(st),map=Subjects.asMap(cfg,Subjects.names());
          const subjects=Object.fromEntries(Object.entries(patch).map(([name,row])=>[name,{...map[name],...row}]));
          if(vaultSession!==session||!await changeByRequest('planSettings',{...cfg,subjects:{...map,...subjects}}))throw Error('未修改日期，请回到原课程库重试。');
        },feedback:kind=>host('feedback',{kind}).catch(()=>{}),data:st.practiceRoom,save:async json=>{
        if(vaultSession!==session||!await StudyTools.change(st,'practiceRoom',json))throw Error('请回到原课程库后重试。');
      },read:i=>{
        if(vaultSession!==session)return;
        if(Exam.visible())Exam.leaveList();
        const [id,s]=JSON.parse(topics[i].id);switchTo(id,'book','s-'+s);
      }},mode,options);
    }catch(err){toast(err.message)}
  }
  let reading=null;
  const B=cal.chain;
  function blockStatus(){
    return st?.paperStudy?.chain?B.status(st.paperStudy,B.today(),st.fixedStudy,st.studyLimits,Date.now(),st.studyPauses):{};
  }
  function startBlock(){
    const {priority,entry}=blockStatus();
    if(!priority)return false;
    paperOpen(entry.clash?'chain':'chain-start');return true;
  }
  async function stopBlocks(){
    if(!st?.paperStudy?.chain||!B.next(st.paperStudy.chain)?.since)return;
    const next=structuredClone(st.paperStudy);
    B.act(next,'pause');
    if(!await persist('paperStudy',next,false))throw Error('英语进度未保存。');
  }
  let blockDay='';
  async function checkBlocks(){
    if(!st?.paperStudy?.chain||saving||document.querySelector('.paperSession'))return;
    const d=B.today(),g=B.next(st.paperStudy.chain);
    if(blockDay!==d){
      blockDay=d;
      const r=B.rollover(st.paperStudy,d,st.fixedStudy,st.studyLimits,st.studyPauses);
      if(r?.error)toast(r.error);
      if(r?.updated){
        if(!await persist('paperStudy',r.updated)){blockDay='';return}
        toast('已调整 '+r.result.moved+' 个纸书时段。'+(r.result.groups?'还有 '+r.result.groups+' 个完整时段待排。':'可在更多里撤回。'));
        return;
      }
    }
    if(g?.since&&Date.now()-g.since>=14000){
      const next=structuredClone(st.paperStudy);B.act(next,'tick');
      if(!await persist('paperStudy',next,false))toast('英语进度没有保存，请重试。');
    }
  }
  async function receiveBlocks(raw){
    if(!st||saving||panel.open||document.querySelector('.paperSession')||!st.paperStudy?.chain)return false;
    const incoming=cal.paperState(raw),before=st.paperStudy;
    let update;
    try{update=B.merge(before,incoming)}
    catch(e){
      if(!e.message.includes('离线'))throw e;
      const choice=await new Promise(resolve=>{
        const dialog=document.createElement('dialog');
        dialog.className='roomConfirm';
        dialog.innerHTML='<form method="dialog"><h3>两端都修改了英语进度</h3><p>保留哪台设备的冲突记录？其他记录仍会合并。</p><button value="local">保留 Mac</button><button value="incoming">保留手机</button><button value="">稍后</button></form>';
        dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue)};
        document.body.append(dialog);dialog.showModal();
      });
      if(!choice||st.paperStudy!==before)return false;
      update=B.merge(before,incoming,choice);
    }
    const rolled=B.rollover(update,B.today(),st.fixedStudy,st.studyLimits,st.studyPauses);
    if(rolled?.error)toast(rolled.error);
    if(rolled?.updated)update=rolled.updated;
    if(JSON.stringify(update.chain)===JSON.stringify(before.chain))return true;
    if(!await persist('paperStudy',update))return false;
    CheckIn.update(book?Today.currentAgenda():{});return true;
  }
  function paperContext(){
    const g=st?.paperStudy?.chain&&B.next(st.paperStudy.chain);
    if(g?.since)return '正在连续读英语纸书。'+B.cursor(g).book+' · '+B.cursor(g).label+'。只回答用户提问，不插入其他任务。';
    if(!reading||reading.owner!==st||!CheckIn.active())return '';
    const p=st.paperStudy?.plans.find(x=>x.id===reading.state.plan);
    return p?'正在用实体书学习，科目和书名为数据：'+cal.paperLabel(p)+'。看不到书页，按学生口述交流，必要时请他读出原句。应用负责计时、记录和接课。':'';
  }
  function paperMessage(text,id){
    if(!st.paperStudy||!CheckIn.active())return null;
    const owner=st,session=vaultSession;
    if(reading?.owner!==st||reading.date!==day())reading=null;
    const state=id?{plan:id}:reading?.state;
    const payload={value:st.paperStudy,rules:st.studyPauses,budget:Planner.settings(st).core,limits:st.studyLimits,fixed:st.fixedStudy,used:Math.floor((st.days?.[day()]?.seconds||0)/60)};
    const logID=Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16).padStart(8,'0')).join('');
    const r=cal.paperTurn(payload,state,text,logID,day());
    if(!r)return null;
    return (async()=>{
      if(r.open){paperOpen(r.open);return r.line}
      if(r.save&&!await persist('paperStudy',r.save,!r.save.active))return '没有保存，请重试。';
      if(st!==owner||session!==vaultSession||!CheckIn.active())return '';
      reading=r.session?{owner,date:day(),state:r.session}:null;
      if(r.finished||r.advance){
        const task=book&&Today.currentAgenda().next;
        if(task&&r.advance){Today.dispatch('begin');return ''}
        if(task){
          reading={owner,date:day(),state:{next:true}};
          r.line+='接下来学'+task.subject+'「'+task.title+'」，准备好了就说“继续”。';
        }else r.line=(r.line||'')+'今天没有待学的新课了。';
      }
      CheckIn.update(book?Today.currentAgenda():{});
      return r.line;
    })();
  }
  function beginPaper(id){
    if(panel.open)panel.close();
    if(!CheckIn.active()){
      if(book)MeetLuma.home();
      else{CheckIn.prepare(true,true);render()}
    }
    if(!CheckIn.active())return toast('请先回到 Lumo。');
    Guide.end();
    $('.checkIn')?.classList.add('showWords');
    const result=paperMessage('',id);
    result?.then(line=>{if(line)CheckIn.respond({line})}).catch(failure);
  }
  function paperOpen(request,changed){
    if(typeof request==='string'&&request.startsWith('study:')){
      if(!st.paperStudy?.chain||!B.ids(st.paperStudy.chain).has(request.slice(6)))return beginPaper(request.slice(6));
      request='chain-start';
    }
    const session=vaultSession;
    PaperSession.open({pauses:()=>{if(vaultSession===session)pauseDesk('实体书')},handoff:id=>{if(vaultSession===session)beginPaper(id)},value:st.paperStudy,rules:st.studyPauses,budget:Planner.settings(st).core,limits:st.studyLimits,fixed:st.fixedStudy,
      used:Math.floor((st.days?.[day()]?.seconds||0)/60),look:outfit(),
      service:Tutor.enabled('chat')?Tutor.provider():'',
      ask:async x=>{
        if(vaultSession!==session)throw Error();
        const r=await Tutor.ask('ask',{lesson:{subject:x.subject,title:x.title},question:x.question,history:x.history,summary:'正在用实体书学习。看不到书页，不猜测原文。'});
        return r.reply;
      },
      chooseBlocks:async()=>{const raw=await host('linkPaperBlocks');return raw?JSON.parse(raw):null},
      save:async (value,old)=>{
        if(vaultSession!==session||JSON.stringify(st.paperStudy?.chain)!==JSON.stringify(old.chain))throw Error('课表已变更，请重新打开。');
        const replan=!value.active&&(!value.chain||value.chain.head!==old.chain?.head||
          JSON.stringify(value.plans)!==JSON.stringify(old.plans)||value.logs.length!==old.logs.length);
        if(!await persist('paperStudy',value,replan))throw Error();
      },
      close:dirty=>{if(dirty&&vaultSession===session){changed?.();CheckIn.update(book?Today.currentAgenda():{})}}
    },request);
  }
  let draft=null,approval=null;
  function previous(){
    if(draft?.owner!==st||draft.session!==vaultSession||draft.day!==day()||Date.now()-draft.at>=120000)return null;
    return draft.value.recent&&lastEdit?.value!==st.planSettings?null:draft.value;
  }
  function remember(value){
    draft=value?{owner:st,session:vaultSession,day:day(),at:Date.now(),value}:null;
  }
  function confirmChange(title,detail){
    if(approval)return Promise.resolve(false);
    const owner=st,date=day(),session=vaultSession,opened=Date.now(),route=st.route;
    const snapshot=()=>JSON.stringify([st.planSettings,st.studyLimits,st.fixedStudy,st.paperStudy,st.calendarView,st.studyPauses]);
    const initial=snapshot();
    return new Promise(resolve=>{
      const d=document.createElement('dialog');
      d.className='lumoChange';d.setAttribute('aria-labelledby','changeTitle');d.setAttribute('aria-describedby','changeDetail');
      d.innerHTML='<form><h3 id="changeTitle"></h3><p id="changeDetail"></p><footer><button value="cancel">取消</button><button value="confirm" class="primary">确认</button></footer></form>';
      d.querySelector('h3').textContent=title;d.querySelector('p').textContent=detail;
      const composer=CheckIn.active()&&!panel.open&&document.querySelector('#morning .talkBox');
      if(composer){
        document.querySelector('.checkIn').classList.add('showWords');
        composer.before(d);
      }else document.body.append(d);
      const timer=setTimeout(()=>answer('expired'),90000);
      const item=approval={title,detail,finish};
      function finish(reason){
        if(approval!==item)return;
        clearTimeout(timer);approval=null;d.close();d.remove();remember(null);
        resolve(reason==='yes'&&Date.now()-opened<90000&&st===owner&&session===vaultSession&&st.route===route&&date===day()&&snapshot()===initial);
      }
      async function answer(reason){
        if(approval!==item)return;
        finish(reason);
        if(!item.job)return;
        const line=await item.job;
        if(st!==owner||session!==vaultSession||route!==st.route)return;
        if(!CheckIn.respond({line}))toast(line);
      }
      d.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();void answer('no')}};
      d.querySelector('form').onsubmit=e=>{e.preventDefault();void answer(e.submitter?.value==='confirm'?'yes':'no')};
      if(panel.open)d.showModal();
      else{const focus=document.activeElement;d.classList.add('proposal');d.show();focus?.focus({preventScroll:true})}
    });
  }
  function present(job,chat=true){
    if(!approval||!chat)return job;
    approval.job=job;
    const first=approval.detail.split('\n')[0];
    return Promise.resolve((/^\d{4}-/.test(first)?approval.title+' · '+first+'。':first.replace(/。?$/,'。'))+'可以说“确认”或“取消”。');
  }
  function pauseInput(history=[]){
    const selected=book&&(st.route==='book'&&Tutor.visibleSection?.()?.id||st.units?.[book.id]?.positions?.book?.section);
    const lessons=books.flatMap(b=>b.sections.map(s=>({id:b.id+'/'+s.id,subject:b.subject,unit:b.title,title:s.title})));
    return {base:day(),lessons,fixed:st.fixedStudy,limits:st.studyLimits,rules:st.studyPauses||{},value:st.paperStudy,
      history:history.map(x=>x.question),current:selected?book.id+'/'+selected:''};
  }
  async function applyPause(change){
    if(change.error)return change.error;
    if(!await confirmChange(change.until?'暂停排课？':'恢复排课？',change.detail))return '没有更改，仍按原来的安排。';
    if(!await persist('studyPauses',change.rules,true,change.paper?{paperStudy:JSON.parse(change.paper)}:{}))
      return '未能保存，原安排已保留。';
    lastEdit=null;reading=null;blockDay='';
    if(st.paperStudy?.chain)await checkBlocks();
    if(CheckIn.active())CheckIn.update(book?Today.currentAgenda():{});
    return change.reply;
  }
  function pauseDesk(scope='学科',query='',focusKey='',select=''){
    const input=pauseInput(),all=cal.pauseTargets(input);
    const states=['学科','小节','实体书','已暂停'];
    const when=x=>x.until==='manual'?'手动恢复':x.until?x.until+' 恢复':'';
    const context=x=>[x.title===x.subject?'':x.subject,x.unit].filter(Boolean).join(' · ');
    const source=st,session=vaultSession;
    const back='<button class="link" data-act="books">‹ 课程目录</button>';
    show('<section id="pauseDesk">'+back+'<h2>暂停与恢复</h2><div class="pauseTools"><div role="group" aria-label="范围">'+states.map(x=>'<button aria-pressed="'+(scope===x)+'">'+x+'</button>').join('')+'</div><input type="search" placeholder="搜索学科、书名或小节" aria-label="搜索学科、书名或小节"></div><div class="pauseRows"></div></section>');
    const root=$('#pauseDesk'),field=root.querySelector('input'),rows=root.querySelector('.pauseRows');
    let matches;
    function renderRows(){
      const q=field.value.trim().toLocaleLowerCase();
      matches=all.filter(x=>(scope==='已暂停'?x.until:scope==='实体书'?x.kind.includes('书'):x.kind===scope)&&
        (x.subject+x.unit+x.title).toLocaleLowerCase().includes(q));
      rows.replaceChildren();appendRows(0);
      if(!matches.length)rows.textContent=q?'没有匹配的课程':scope==='已暂停'?'没有暂停的课程':'暂无可选课程';
    }
    function appendRows(start){
      const end=Math.min(matches.length,start+60);
      for(let i=start;i<end;i++){
        const x=matches[i],label=context(x);
        const button=document.createElement('button');
        button.innerHTML='<span>'+(label?'<small>'+safe(label)+'</small>':'')+'<b>'+safe(x.title)+'</b></span><span>'+(when(x)||'设置')+' ›</span>';
        button.onclick=()=>options(x);
        rows.append(button);
        if(x.key===focusKey)button.focus();
      }
      if(end<matches.length){
        const more=document.createElement('button');more.textContent='显示更多';
        more.onclick=()=>{more.remove();appendRows(end);rows.children[end]?.focus()};
        rows.append(more);
      }
    }
    function options(x){
      const previous=field.value;
      show('<section id="pauseDesk"><button class="link" id="pauseBack">‹ 暂停与恢复</button><h2>'+safe(x.title)+(x.kind==='学科'?' · 整科':'')+'</h2><p>'+safe(x.kind==='学科'?'同时调整本科目的讲义和实体书。':context(x))+'</p><div class="pauseCard">'+
        (x.until?'<div><strong>'+when(x)+'</strong><button class="primary" data-until="">立即恢复</button></div>':'')+
        '<h3>暂停后自动恢复</h3><div><button data-until="'+cal.add(input.base,1)+'">明天</button><button data-until="'+cal.add(input.base,7)+'">一周后</button><button data-until="'+cal.shift(input.base,'月',1)+'">一个月后</button></div>'+
        '<form><label>恢复日期 <input type="date" required min="'+cal.add(input.base,1)+'"></label><button>按所选日期恢复</button></form>'+
        '<button class="link" data-until="manual">暂停，等我说再恢复</button></div><p>保留学习进度。恢复整科后，单独暂停的小节仍按自己的设置执行。</p></section>');
      const pane=$('#pauseDesk'),form=pane.querySelector('form');
      const back=()=>pauseDesk(scope,previous,x.key);
      $('#pauseBack').onclick=back;
      async function choose(until){
        if(source!==st||session!==vaultSession||day()!==input.base)return toast('课程库或日期已变化，请重新打开。');
        const change=cal.pauseAction(pauseInput(),'',{key:x.key,until});
        const reply=await applyPause(change);
        if(pane.isConnected){if(!change.error)back();toast(reply)}
      }
      form.onsubmit=e=>{e.preventDefault();choose(form.querySelector('input').value).catch(failure)};
      for(const b of pane.querySelectorAll('[data-until]'))b.onclick=()=>choose(b.dataset.until).catch(failure);
      $('#pauseBack').focus();
    }
    field.value=query;field.oninput=renderRows;
    for(const b of root.querySelectorAll('[aria-pressed]'))b.onclick=()=>{
      scope=b.textContent;focusKey='';field.value='';
      for(const other of root.querySelectorAll('[aria-pressed]'))other.setAttribute('aria-pressed',String(other===b));
      renderRows();
    };
    renderRows();
    const chosen=all.find(x=>x.key===select);
    if(chosen)options(chosen);
  }
  function command(text,chat=false,history=[]){
    const prev=previous(),decision=StudyDialogue.decision(text);
    if(approval){
      const item=approval;
      const repeated=!decision&&cal.restatement(text,Subjects.names(),day(),prev);
      if(repeated)return Promise.resolve(repeated);
      item.finish(decision||'replace');
      if(decision)return item.job||Promise.resolve('');
    }
    if(Exam.visible()||document.querySelector('.practiceRoom'))return null;
    if(cal.pauseIntent(text)){
      remember(null);
      const change=cal.pauseAction(pauseInput(history),text);
      if(change)return present(applyPause(change),chat);
    }
    if(decision==='no'&&prev){remember(null);return Promise.resolve('已取消，安排保持原样。')}
    if(decision==='yes'&&/确认|确定|加入|保存|提交/.test(text)){
      if(prev&&!prev.recent&&(!prev.subject||!prev.date))return Promise.resolve(!prev.subject?'还需要科目名称。':'还需要一个日期。');
      return Promise.resolve('目前没有待确认的修改。');
    }
    if(StudyDialogue.direct(text,['实体书计划'])?.page==='实体书计划'){remember(null);paperOpen('home');return Promise.resolve('')}
    const paper=globalThis.PracticeRoom?.request(text);
    if(paper){remember(null);room('build',paper);return Promise.resolve('请核对选题范围和时长，预览不计时。')}
    const cmd=StudyDialogue.informational(text)?null:cal.route(text,Subjects.names(),day(),prev,null,history.map(x=>x.question),chat&&Tutor.enabled('chat'));
    remember(cmd?.draft);
    if(cmd?.delegate)return null;
    if(!cmd)return paperMessage(text);
    if(cmd.paper){paperOpen(cmd.paper);return Promise.resolve('请确认科目、学习天数和时长，保存后会排进日历。')}
    return present(applyCommand(cmd),chat);
  }
  async function applyCommand(c){
    const failed='没有保存，请稍后重试。';
    if(c.error)return c.error;
    const cancelled='没有更改，仍按原来的安排。';
    if(c.deferToday)return postpone(c.target);
    if(c.deferOnly&&(!lastEdit?.move||lastEdit.owner!==st||lastEdit.day!==day()))return '没有可撤销的顺延。';
    if(c.undo)return await confirmChange('撤销上次调整？','学习记录会保留。')?undo():cancelled;
    if(c.replan){
      if(!books.length&&!st.paperStudy?.plans?.some(p=>!p.removed))return '还没有可排的课，请先添加课程或实体书计划。';
      if(!await confirmChange('重新排课？','按考试时间、每天可用时长和剩余进度重排未完成的课。固定安排和已学记录会保留。'))return cancelled;
      if(!await persist('planSettings',Planner.settings(st)))return failed;
      return '已重新排课。'+nextLabel();
    }
    if(c.askDaily)return '每天安排 '+Planner.settings(st).core+' 分钟。';
    if(c.daily){
      if(c.daily+Planner.settings(st).extra>480)return '学习和可选时间合计不能超过 480 分钟，原安排未变。';
      if(c.correction&&!(lastEdit?.owner===st&&lastEdit.key==='planSettings'&&lastEdit.value===st.planSettings&&lastEdit.daily&&lastEdit.day===day()))return '请明确说每天学多少分钟，原安排未变。';
      if(!await confirmChange('调整每天的学习时间？','每天学习 '+c.daily+' 分钟，并重新排课。'))return cancelled;
      if(!await changeByRequest('planSettings',{...Planner.settings(st),core:c.daily}))return failed;
      lastEdit.daily=true;return '已改为每天学习 '+c.daily+' 分钟，单独调整过的日期保持原样。';
    }
    if(c.browse){calendar('日',c.browse);return '已打开 '+c.browse+'，默认视图保持不变。'}
    if(c.view&&!await confirmChange('更改默认视图？','打开日历时显示「'+c.view+'」。'))return cancelled;
    if(c.view)return await changeByRequest('calendarView',c.view,false)?'日历默认显示「'+c.view+'」。':failed;
    if(c.date){
      const used=c.date===day()?Math.floor((st.days?.[day()]?.seconds||0)/60):0;
      if(c.minutes+used>480)return '当天可排时间最多 480 分钟，原计划已保留。';
      if(!await confirmChange('调整当天时间？',c.date+' 还可以学习 '+c.minutes+' 分钟。'))return cancelled;
      if(!await changeByRequest('studyLimits',{...st.studyLimits,[c.date]:c.minutes+used},c.date===day()))return failed;
      const rows=(plan().calendar.get(c.date)||[]).filter(t=>t.id!=null);
      const first=rows[0];
      return c.date+' 还可学 '+c.minutes+' 分钟。'+(first?'先做「'+first.title+'」，约 '+first.minutes+' 分钟。'+(rows.length>1?'接下来还有 '+rows.slice(1).map(t=>t.title).join('、')+'。':''):'这天没有排入新任务。');
    }
    const cfg=Planner.settings(st),map=Subjects.asMap(cfg,Subjects.names());
    const current=Object.hasOwn(map,c.subject)?map[c.subject]:{};
    if(c.key==='exam'&&c.value.length===10&&current.exam?.length===16)c.value+=current.exam.slice(10);
    const label=c.subject+(c.source==='paper'?' · 实体书 · ':'')+({exam:'考试',learn:'学完目标',review:'复习目标'})[c.key];
    const expired=()=>c.value.length===16&&Date.parse(c.value)<=Date.now();
    if(expired())return '开考时间已经过去，请重新告诉我日期和时间。';
    const item={...current,[c.key]:c.value,...(c.source?{source:c.source}:{})};
    if(c.key!=='exam'&&current[c.key]===c.value&&current.source===item.source)return label+'已经是 '+c.value.replace('T',' ')+'。';
    const end=item.exam?.slice(0,10);
    if(item.learn&&item.review&&item.learn>item.review||end&&(item.learn>end||item.review>end))return '日期冲突。请按学完、复习完、开考的顺序设置，原日期已保留。';
    const scheduled=books.some(b=>b.subject===c.subject);
    if(!await confirmChange(label,c.value.replace('T',' ')+'\n'+(scheduled?'保存后重排未完成课程，保留学习记录。':'加入备考倒计时，不改变现有课程安排。'))||expired())return cancelled;
    if(!await changeByRequest('planSettings',{...cfg,subjects:{...map,[c.subject]:item}},scheduled))return failed;
    remember(c.key==='exam'?{subject:c.subject,date:c.value.slice(0,10),clock:c.value.slice(11)||null,recent:true}:{...c.draft,recent:true});
    return label+'已设为 '+c.value.replace('T',' ')+(scheduled?'，已重新排课。'+nextLabel():'，已加入备考倒计时。');
  }
  function nextLabel(){
    const t=books.length&&Today.currentAgenda().next,b=t&&books.find(x=>x.id===t.bookId);
    return b?'接下来是'+b.subject+'「'+b.title+'」。':'';
  }
  async function calendarTool(call,text='',history=[]){
    const c=cal.route(text,Subjects.names(),day(),previous(),call,history.map(x=>x.question));
    if(!c)return '没有更改。请核对科目和目标日期。';
    remember(c.draft);
    return present(applyCommand(c));
  }
  function open(op,id){
    switch(op){
      case 'calendar':calendar();break;
      case 'deadlines':deadlines();break;
      case 'dueEdit':Today.prefs([Subjects.names()[Number(id)]]);break;
      case 'labDoubts':room('notes');break;
      case 'generatePaper':room('build');break;
      case 'studyPauses':pauseDesk();break;
      case 'paperPlans':paperOpen('home');break;
      case 'sheets':room('sheets');break;
      case 'topics':room();break;
      case 'cards':StudyTools.cards();break;
      case 'graph':StudyTools.graph(id);break;
      case 'findAll':StudyTools.search();break;
      case 'unsure':StudyTools.flag(id);break;
      default:return false;
    }
    return true;
  }
  return {pauseDesk,blockStatus,startBlock,stopBlocks,checkBlocks,receiveBlocks,paperMessage,paperContext,present,awaiting:()=>!!approval,clearPaper(){reading=null;draft=null;approval?.finish('leave')},calendarTool,confirmChange,paperOpen,room,open,calendar,summary,plan,signal,deadlines,persist,command};
})();
