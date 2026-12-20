'use strict';
globalThis.StudyDesk=(()=>{
  const cal=StudySchedule;
  function plan(){
    const today=day(),cfg=Planner.settings(st),raw=Subjects.asMap(cfg,Subjects.names()),pace=Planner.calibration(books,st,today);
    const groups=new Map(),current=st.plan?.day===today?st.plan.tasks||[]:[];
    books.forEach((b,id)=>{
      const n=b.subject,u=st.units?.[b.id]||{};
      if(!groups.has(n))groups.set(n,{name:n,...Planner.subjectPlan({subjects:raw},n,today),finished:cfg.finished.includes(n),count:0,left:0,tasks:[]});
      const g=groups.get(n);g.count++;
      const saved=Object.hasOwn(raw,n)?raw[n]:{};
      g.derivedLearn=!!g.learn&&!saved.learn;
      g.derivedReview=!!g.review&&!saved.review;
      const add=(review,minutes)=>{
        const i=current.findIndex(t=>!t.done&&t.bookId===b.id&&(t.kind==='review')===review);
        g.tasks.push({id:id*2+Number(review),order:i<0?current.length+id:i,review,minutes,title:n+' · '+(review?'复习 ':'')+b.title});
      };
      if(!u.completed){g.left++;add(false,Planner.remaining(b,u,pace))}
      const due=Planner.histories(b,u,today).filter(x=>x.due||x.weak);
      if(due.length)add(true,2*due.length+1);
    });
    const model=cal.project([...groups.values()],today,cfg.core,Math.floor((st.days?.[today]?.seconds||0)/60),st.studyLimits,new Date(),st.fixedStudy,st.paperStudy);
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
        '<small>'+(s.exam?.includes('T')?safe(s.exam.replace('T',' '))+' 开考 · ':'')+'剩 '+s.left+' / '+s.count+' 单元</small></button>'+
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
        const x=Number(op.slice(4)),b=books[Math.floor(x/2)];
        const task=st.plan?.tasks?.find(t=>!t.done&&t.bookId===b.id&&(t.kind==='review')===!!(x%2));
        if(task&&d===day()&&st.plan?.day===d)Today.launch(false,task);
        else switchTo(b.id,x%2?'quiz':'book');
      }else calendar(...cal.navigate(op,view,d));
    };
    cal.pinnedEditor(desk,d,st.fixedStudy,async rows=>{
      if(!await persist('fixedStudy',rows,d===day()))throw Error('未保存，已保留原安排。');
      if(desk.isConnected)calendar(view,d);
    });
    const form=$('#dayLimit');
    if(form){
      async function set(n){
        const before=m.calendar.get(d)?.filter(t=>t.id!=null).reduce((a,t)=>a+t.minutes,0)||0;
        const limits={...st.studyLimits};if(n==null)delete limits[d];else limits[d]=n;
        if(!await persist('studyLimits',limits,d===day()))return toast('调整没有保存，已恢复原安排');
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
  async function persist(key,value,replan=true){
    if(saving)return false;
    const owner=st,old=owner[key],plan=owner.plan,prior=owner.previousPlan;
    saving=true;
    try{
      owner[key]=value;
      await (replan&&books.length?Today.replan(false,false):save(true));
      if(st!==owner)return false;
      return true;
    }catch{
      if(owner[key]===value){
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
  async function undo(){
    const edit=lastEdit;
    if(!edit||edit.owner!==st||edit.day!==day()||st[edit.key]!==edit.value)return '没有可撤销的日历调整，已保留当前设置。';
    if(!await persist(edit.key,edit.previous,edit.replan))return '撤销没有保存，仍按原计划。';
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
  function paperOpen(request,changed){
    const session=vaultSession;
    PaperSession.open({value:st.paperStudy,budget:Planner.settings(st).core,limits:st.studyLimits,fixed:st.fixedStudy,
      used:Math.floor((st.days?.[day()]?.seconds||0)/60),look:outfit(),
      service:Tutor.enabled('chat')?Tutor.provider():'',
      ask:async x=>{
        if(vaultSession!==session)throw Error();
        const r=await Tutor.ask('ask',{lesson:{subject:x.subject,title:x.title},question:x.question,history:x.history,summary:'正在用实体书学习。看不到书页，不猜测原文。'});
        return r.reply;
      },
      save:async value=>{if(vaultSession!==session||!await persist('paperStudy',value,!value.active))throw Error()},
      close:dirty=>{if(dirty&&vaultSession===session)changed?.()}
    },request);
  }
  function command(text){
    if(Exam.visible()||document.querySelector('.practiceRoom'))return null;
    const paper=globalThis.PracticeRoom?.request(text);
    if(paper){room('build',paper);return Promise.resolve('请核对选题范围和时长，预览不计时。')}
    if(/^撤销(?:刚才的?|上次的?)?(?:日历调整|考试设置|时间设置|日历设置)[。！]?$/.test(text.trim()))return undo();
    const cmd=cal.parseCommand(text,Subjects.names(),day());
    if(!cmd)return null;
    if(cmd.paper){paperOpen(cmd.paper);return Promise.resolve('请确认科目、学习天数和时长，保存后会排进日历。')}
    return applyCommand(cmd);
  }
  async function applyCommand(c){
    const failed='没有保存，请稍后重试。';
    if(c.error)return c.error;
    if(c.undo)return undo();
    if(c.askDaily)return '每天安排 '+Planner.settings(st).core+' 分钟。';
    if(c.daily){
      if(c.correction&&!(lastEdit?.owner===st&&lastEdit.key==='planSettings'&&lastEdit.value===st.planSettings&&lastEdit.daily&&lastEdit.day===day()))return '请明确说每天学多少分钟，原安排未变。';
      if(!await changeByRequest('planSettings',{...Planner.settings(st),core:c.daily}))return failed;
      lastEdit.daily=true;return '已改为每天学习 '+c.daily+' 分钟，单独调整过的日期保持原样。';
    }
    if(c.browse){calendar('日',c.browse);return '已打开 '+c.browse+'，默认视图保持不变。'}
    if(c.view)return await changeByRequest('calendarView',c.view,false)?'日历默认显示「'+c.view+'」。':failed;
    if(c.date){
      const used=c.date===day()?Math.floor((st.days?.[day()]?.seconds||0)/60):0;
      if(c.minutes+used>480)return '当天可排时间最多 480 分钟，原计划已保留。';
      if(!await changeByRequest('studyLimits',{...st.studyLimits,[c.date]:c.minutes+used},c.date===day()))return failed;
      const rows=(plan().calendar.get(c.date)||[]).filter(t=>t.id!=null);
      const first=rows[0];
      return c.date+' 还可学 '+c.minutes+' 分钟。'+(first?'先做「'+first.title+'」，约 '+first.minutes+' 分钟。'+(rows.length>1?'接下来还有 '+rows.slice(1).map(t=>t.title).join('、')+'。':''):'这天没有排入新任务。');
    }
    const cfg=Planner.settings(st),map=Subjects.asMap(cfg,Subjects.names());
    const current=Object.hasOwn(map,c.subject)?map[c.subject]:{};
    if(c.key==='exam'&&c.value.length===10&&current.exam?.length===16)c.value+=current.exam.slice(10);
    const item={...current,[c.key]:c.value};
    const end=item.exam?.slice(0,10);
    if(item.learn&&item.review&&item.learn>item.review||end&&(item.learn>end||item.review>end))return '日期冲突。请按学完、复习完、开考的顺序设置，原日期已保留。';
    if(!await changeByRequest('planSettings',{...cfg,subjects:{...map,[c.subject]:item}}))return failed;
    return c.subject+({exam:'考试',learn:'学完目标',review:'复习目标'})[c.key]+'已设为 '+c.value.replace('T',' ')+'。';
  }
  function open(op,id){
    switch(op){
      case 'calendar':calendar();break;
      case 'deadlines':deadlines();break;
      case 'dueEdit':Today.prefs([Subjects.names()[Number(id)]]);break;
      case 'labDoubts':room('notes');break;
      case 'generatePaper':room('build');break;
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
  return {paperOpen,room,open,calendar,summary,plan,signal,deadlines,persist,command};
})();
