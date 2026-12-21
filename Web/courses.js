'use strict';
const Courses=(()=>{
  const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/\s/g,'');
  const number=n=>String(n).padStart(2,'0');
  function grouped(list){
    const groups=new Map();
    for(const b of list){
      if(!groups.has(b.subject))groups.set(b.subject,[]);
      groups.get(b.subject).push(b);
    }
    return groups;
  }
  function makeup(b,rec){
    if(!rec?.completed)return;
    return b.questions.find(q=>{
      const a=rec.answers?.[q.id];
      return a?.makeup===true&&!a.done&&!a.flagged&&!q.flagged;
    });
  }
  function status(rec){
    if(rec?.completed)return 'done';
    return rec?.route||rec?.positions?.book||rec?.positions?.quiz||Object.keys(rec?.answers||{}).length?'reading':'new';
  }
  function resume(b,rec,fallback){
    return b.questions.length&&(rec?.route||fallback)==='quiz'&&!rec?.completed?'quiz':'book';
  }
  function next(current,list,units){
    const groups=grouped(list);
    const same=groups.get(current?.subject)||[];
    const pending=b=>b!==current&&!units[b.id]?.completed;
    const subjects=[...groups.keys()];
    const pivot=subjects.indexOf(current?.subject);
    const others=subjects.slice(pivot+1).concat(subjects.slice(0,Math.max(pivot,0)));
    return same.find(pending)||
      others.flatMap(subject=>groups.get(subject)).find(pending);
  }
  function note(b,rec){
    const section=b.sections.findIndex(s=>s.id===rec?.positions?.book?.section);
    const current=section>=0&&!rec?.completed?'读至 '+(section+1)+' / ':'';
    const parts=[current+b.sections.length+' 节'];
    if(b.minutes)parts.push('约 '+b.minutes+' 分钟');
    if(b.questions.length){
      const count=b.questions.filter(q=>rec?.answers?.[q.id]?.done&&!rec.answers[q.id].flagged).length;
      parts.push(status(rec)==='new'?b.questions.length+' 道练习':'练习 '+count+' / '+b.questions.length);
    }else parts.push('仅阅读');
    return parts.join(' · ');
  }
  function label(b,rec){
    if(makeup(b,rec))return '去补答';
    if(rec?.completed)return '已读完';
    if(rec?.revision)return '有更新';
    if(status(rec)==='new')return '未读';
    return resume(b,rec)==='quiz'?'继续练习':'继续阅读';
  }
  // Keep search and scroll in memory while inspecting a unit's outline.
  const views=new WeakMap(),parents=new WeakMap();
  function info(b){
    const label=safe(b.title)+'的单元详情、来源和记录';
    return `<button class="link courseInfo" aria-label="${label}" title="单元详情与来源" data-act="outline:${b.id}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="10" cy="10" r="8"/><path d="M9 9h1v5m-1 0h2m-1-8v.25"/></svg></button>`;
  }
  function open(back=false){
    if(reader())snapshot();
    const paper=options=>globalThis.PaperSession?.shelf?.(st.paperStudy,options);
    const groups=grouped(books),names=[...new Set([...groups.keys(),...(paper()?.subjects||[])])];
    const selected=back?views.get(books):null;
    const currentBook=books.find(b=>b.id===st.current);
    // Most visits have no search. Index a unit only on its first search.
    const terms=new Map();
    function searchTerms(b){
      if(terms.has(b))return terms.get(b);
      const basic=normalize([b.subject,b.volume,b.title].join(' '));
      const value={basic,all:basic+normalize(b.sections.map(s=>s.title).join(' '))};
      terms.set(b,value);return value;
    }
    const subjects=['',...names];
    show(`<div class="catalogHead"><h2>课程目录</h2><button data-act="studyPauses">暂停与恢复</button><button data-act="paperPlans">实体书计划</button>
      ${currentBook?`<button id="courseLocate" title="定位到 ${safe(currentBook.title)}">${icon('book')}当前单元</button>`:''}
      </div>
      <div class="catalogBody">
        <nav class="courseSubjects" aria-label="按学科浏览">${subjects.map((s,i)=>`<button data-subject="${i}" title="${safe(s||'全部学科')}">${i?'':icon('library')}<span>${safe(s||'全部学科')}</span></button>`).join('')}</nav>
        <div class="courseContent">
          <div class="courseFilters">${act("findAll","全库搜索","link")}
            <input type="search" id="courseQuery" placeholder="搜索单元或小节" aria-label="搜索单元或小节标题" autocomplete="off">
            <select id="courseSubject" aria-label="按学科筛选">${subjects.map(s=>`<option value="${safe(s)}">${safe(s||'全部学科')}</option>`).join('')}</select>
            <select id="courseState" aria-label="按进度筛选"><option value="">全部进度</option><option value="new">未读</option><option value="reading">学习中</option><option value="done">已读完</option><option value="makeup">有待补答</option></select>
            <button id="courseClear">重置</button>
          </div>
          <div id="courseList" aria-label="课程单元"></div>
        </div>
      </div>
      <div class="courseSummary"><small role="status"></small>${act('agentHelp','用 AI 智能体制作课程')}${act('studio',icon('settings')+'课程设置')}${act('import','打开资料…')}</div>`);
    panel.classList.add('courses');
    const query=$('#courseQuery'),subject=$('#courseSubject'),state=$('#courseState'),list=$('#courseList');
    const side=$('.courseSubjects'),buttons=Array.from(side.querySelectorAll('button'));
    const positions=new Map(selected?.positions);
    let key;
    function remember(){
      if(!list.isConnected)return;
      positions.set(key,list.scrollTop);
      views.set(books,{query:query.value,subject:subject.value,state:state.value,positions,left:side.scrollTop});
    }
    function positionCurrent(focus=false){
      const current=list.querySelector('[aria-current]');
      if(!current)return;
      const box=current.getBoundingClientRect(),viewport=list.getBoundingClientRect();
      if(focus||box.bottom>viewport.bottom||box.top<viewport.top+30)
        list.scrollTop+=box.top-viewport.top-(viewport.height-box.height)/2;
      if(focus)current.querySelector('.row').focus({preventScroll:true});
    }
    const schedule=globalThis.StudyDesk?.plan();
    function draw(){
      if(key!==undefined)positions.set(key,list.scrollTop);
      const words=query.value.trim().split(/\s+/).map(normalize).filter(Boolean);
      key=JSON.stringify([subject.value,state.value,words]);
      buttons.forEach((button,i)=>button.setAttribute('aria-pressed',subjects[i]===subject.value));
      const physical=paper({subject:subject.value,words,state:state.value});
      let html=physical?.html||'',count=0;
      for(const [name,items] of groups){
        if(subject.value&&name!==subject.value)continue;
        const rows=items.map((b,i)=>{
          const rec=st.units[b.id],kind=status(rec),due=makeup(b,rec),search=words.length?searchTerms(b):null;
          if((state.value==='makeup'?!due:state.value&&kind!==state.value)||!words.every(w=>search.all.includes(w)))return '';
          count++;
          const specific=words.filter(w=>!search.basic.includes(w));
          const matched=specific.length&&state.value!=='makeup'?b.sections.find(s=>specific.every(w=>normalize(s.title).includes(w))):null;
          const here=st.current===b.id;
          const action=matched?'starGo:'+b.id+':'+matched.id:due?'wrong:'+b.id+':'+due.id:'switch:'+b.id;
          const progress=matched?'前往小节':here&&!due&&!rec?.revision?'当前单元':kind==='new'&&!rec?.revision?'':label(b,rec);
          return `<div class="courseItem" data-state="${kind}" ${here?'aria-current="true"':''}>
            <button class="row" data-act="${action}"><small>${number(i+1)}</small>
            <span>${safe(b.title)}<small>${safe(matched?'小节 · '+matched.title:note(b,rec))}</small></span>
            ${progress?'<small>'+progress+'</small>':''}</button>${info(b)}${globalThis.document&&typeof Studio!=='undefined'&&Studio.canDelete(b.id)?act('deleteCourse:'+b.id,'删除','link dangerLink'):''}</div>`;
        }).join('');
        if(rows)html+=`<section><h3>${safe(name)}</h3>${schedule?StudyDesk.summary(schedule.stats.find(g=>g.name===name)):''}${rows}</section>`;
      }
      list.innerHTML=html||`<p class="dim">${books.length?'没有匹配的单元。':'打开资料后，课程会显示在这里。'}</p>`;
      if(subject.value&&globalThis.StudyDesk?.pauseDesk){
        const name=subject.value,rule=st.studyPauses?.['subject:'+name];
        const hold=document.createElement('button');
        hold.className='subjectPause';
        hold.textContent=StudySchedule.holds(rule,day())?'整科已暂停 · '+(rule==='manual'?'手动恢复':rule+' 恢复'):'暂停整科';
        hold.setAttribute('aria-label',name+' · '+hold.textContent);
        hold.onclick=()=>StudyDesk.pauseDesk('学科','','','subject:'+name);
        list.prepend(hold);
      }
      physical?.bind(list,route=>StudyDesk.paperOpen(route,draw));
      const totals=[count?count+' 个电子单元':'',physical?.count?physical.count+' 本实体书':''].filter(Boolean);
      $('.courseSummary small').textContent=totals.join(' · ')||'0 个匹配单元';
      $('#courseClear').disabled=!query.value&&!subject.value&&!state.value;
      if(positions.has(key))list.scrollTop=positions.get(key);
      else {list.scrollTop=0;if(!words.length&&!state.value)positionCurrent();}
      remember();
    }
    if(selected){
      query.value=selected.query;
      subject.value=subjects.includes(selected.subject)?selected.subject:'';
      state.value=selected.state;
      side.scrollTop=selected.left;
    }
    query.oninput=subject.onchange=state.onchange=draw;
    buttons.forEach((btn,i)=>btn.onclick=()=>{subject.value=subjects[i];draw();});
    list.onscroll=side.onscroll=remember;
    list.addEventListener('click',remember,true);
    $('#courseClear').onclick=()=>{query.value=subject.value=state.value='';draw();query.focus();};
    if(currentBook)$('#courseLocate').onclick=()=>{
      query.value=state.value='';subject.value=currentBook.subject;draw();
      positionCurrent(true);remember();
      buttons[subjects.indexOf(subject.value)]?.scrollIntoView({block:'nearest'});
    };
    draw();
    query.focus({preventScroll:true});
  }
  function outline(id){
    const b=books.find(item=>item.id===id);
    if(!b)return;
    if(reader()&&st.current===id)snapshot();
    const rec=st.units[id],due=makeup(b,rec);
    const unitList=panel.open&&$('#sourceUnits:not([hidden]) .sourceList');
    let origin=parents.get(books);
    const returning=panel.open&&panel.querySelector('[data-act^="archiveView:"]')&&origin?.id===id;
    if(!returning){
      origin={id,back:unitList?'sourceUnitsBack:'+unitList.scrollTop:panel.open&&$('#courseList')?'coursesBack':'books'};
      parents.set(books,origin);
    }
    const back=act(origin.back,origin.back.startsWith('sourceUnitsBack:')?'‹　学习单元':'‹　课程目录','outlineBack');
    const history=typeof Archives!=='undefined'&&Archives.has(id);
    show(`${back}
      <h2>${safe(b.title)}</h2>
      <small>${safe([b.subject,b.volume,note(b,rec)].filter(Boolean).join('　/　'))}</small>
      <div class="outlineSections">${b.sections.map((s,i)=>row('starGo:'+id+':'+s.id,number(i+1)+'　'+s.title)).join('')}</div>
      <details class="outlineSource"><summary>本单元依据</summary><p class="courseSource">${safe(b.source)}</p>
        ${Vaults.personal()?act('originals:'+id,'在资料库中查看原件','outlineOriginals'):''}</details>
      ${b.sections.filter(s=>Array.isArray(s.references)&&s.references.length).map(s=>`<details class="outlineSource"><summary>${safe(s.title)} · 本节依据</summary>${s.references.map(r=>'<p class="courseSource">'+safe(r)+'</p>').join('')}</details>`).join('')}
      <div class="courseActions">${history?act('archives:'+id,'旧版学习记录','outlineHistory'):''}
      ${due?act('wrong:'+id+':'+due.id,'去补答'):b.questions.length&&resume(b,rec)!=='quiz'?act('practice:'+id,'单元练习'):''}
      ${act('switch:'+id,rec?.completed?'回看单元':status(rec)==='new'?'开始学习':label(b,rec),'primary')}</div>`);
    panel.classList.add('outlineDialog');
  }
  return {grouped,status,resume,next,open,outline,makeup};
})();
if(typeof module!=='undefined')module.exports=Courses;
