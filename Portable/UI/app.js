'use strict';
const el = s=>document.querySelector(s);
const stage=el('main'), modal=el('dialog');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rich=Formula.render;
const paths={...marks,generate:'M5 3H16L20 7V11M16 3V8H20M5 3V23H13M9 10H13M9 14H12M19 14V23M14.5 18.5H23.5',atlas:'M8 8L18 7M7 10L12 18M19 9L15 18M8 7A3 3 0 1 1 2 7A3 3 0 1 1 8 7M24 6A3 3 0 1 1 18 6A3 3 0 1 1 24 6M17 21A3 3 0 1 1 11 21A3 3 0 1 1 17 21',home:marks.calendar,deadlines:marks.home,stars:'M6 3h14v20l-7-5-7 5Z',transfer:'M3 8h19l-5-5M23 18H4l5 5',arrow:'M4 13h17m-6-6 6 6-6 6',back:'M21 13H5m6 6-6-6 6-6',add:'M5 13h16M13 5v16'};
function icon(k){return '<svg class="icon" aria-hidden="true" viewBox="0 0 26 26"><path d="'+paths[k]+'"/></svg>'}
const btn=(go,label,cls='')=>'<button data-go="'+go+'" class="'+cls+'">'+label+'</button>';
const nav={home:'日历',catalog:'讲义',review:'复习',report:'学情',chat:'Lumo'};
const deskNav={home:'日历',catalog:'课程目录',deadlines:'备考倒计时',report:'学习进度',atlas:'知识图谱',exams:'试卷中心',generate:'生成试卷',review:'复习与错题',cards:'课后闪卡',stars:'我的收藏',settings:'设置'};
let retrying=false,db,route='home',level='sections',notice,staging,writing=false,question=0,fromReview=false;
const current=()=>db.books[db.current];
function touchEnabled(){
  try{return localStorage.getItem('lumo.touch')!=='off'}catch{return false}
}
function touch(event){
  if(touchEnabled())window.RelayAndroid?.feedback?.(event);
}
function tip(s){el('aside').textContent=s;clearTimeout(notice);notice=setTimeout(()=>el('aside').textContent='',2900)}
function alertBox(s){el('#error').hidden=false;el('#error').textContent=s;}
async function update(change,backup=false){
  const next=structuredClone(db);change(next,next.books[next.current]);
  await Relay.save(next,backup?db:null);
  if(backup||next.current!==db.current||next.books[next.current]?.page!==current()?.page)LessonCoach.clear();
  db=next;
}
function show(content){
  modal.innerHTML=content;modal.showModal();
}
function rows(predicate){
  return db.books.flatMap((b,i)=>b.course.questions.flatMap((q,j)=>predicate(b,q,j)?[{b,i,q,j}]:[]));
}
const wrong=(b,q,j)=>!b.omitted?.includes(j)&&q.kind!=='written' && Object.hasOwn(b.answers,j) && b.answers[j]!==q.key;
function list(items){
  return '<div class="list">'+items.join('')+'</div>';
}
function entry(go,title,info,end=''){
  return btn(go,'<span><small>'+esc(info)+'</small><strong>'+esc(title)+'</strong></span><em>'+esc(end)+'</em>'+icon('arrow'),'entry');
}
function home(){
  const first=!db.books.length?'<div class="firstCourse"><button class="face" data-go="look" aria-label="给 Lumo 换装">'+mascot(db.look)+'</button><div><strong>从第一节课开始</strong><div>'+btn('import','导入讲义','primary')+btn('sample','试试示例课','link')+'</div></div></div>':'';
  return '<div class="sub"><h1>日历</h1>'+btn('settings',icon('settings')+'设置','link pocketBack')+'</div>'+first+PocketCalendar.page();
}
function filterCatalog(mode){
  for(const btn of stage.querySelectorAll('[data-go^="filter:"]'))btn.setAttribute('aria-pressed',String(btn.dataset.go==='filter:'+mode));
  let count=0;
  for(const [i,node] of stage.querySelectorAll('.chapter').entries()){
    const b=db.books[i];
    const visible=Array.from(node.querySelectorAll('button')).filter((el,j)=>{
      el.hidden=mode==='stars'?!b.stars.includes(j):mode==='notes'?!b.notes[j]:false;
      return !el.hidden;
    });
    node.hidden=!visible.length;
    if(!node.hidden)count++;
    node.open=mode!=='all'||i===db.current;
  }
  el('#noMatches').hidden=!!count;
}
function catalogRows(){
 return db.books.map((b,i)=>'<details class="chapter" '+(i===db.current?'open':'')+'><summary class="entry"><span><small>'+esc(b.course.subject)+' · 已学 '+b.done.length+'/'+b.course.sections.length+' 节</small><strong>'+esc(b.course.title)+'</strong></span>'+icon('arrow')+'</summary><div>'+b.course.sections.map((s,j)=>btn('jump:'+i+':'+j,esc(s.title)+'<small>'+(b.done.includes(j)?'已读':j===b.page?'接着读':'')+'</small>')).join('')+'</div></details>');
}
function empty(text,go='catalog',label='打开课程'){
  return '<div class="empty">'+mascot(3)+'<p>'+esc(text)+'</p>'+btn(go,label,'link')+'</div>';
}
function catalog(){
 const b=current();
 return '<div class="sub catalogHeading"><h1>讲义</h1>'+actionIcon('room:find','搜索课程','find')+btn('guide','AI 制课','link')+btn('import',icon('import')+'导入','pill')+'</div>'+
 (b?btn('read','<span><small>接着读 · '+esc(b.course.subject)+'</small><strong>'+esc(b.course.sections[b.page].title)+'</strong>打开讲义</span>'+readingFace(db.look),'lastBook'):'')+
 '<div class="courseLinks">'+btn('deadlines',icon('deadlines')+'备考倒计时','pocketBack')+'<button data-paper="home">'+icon('catalog')+'实体书计划</button>'+btn('stars',icon('stars')+'我的收藏','pocketBack')+btn('transfer',icon('transfer')+'传送讲义','pocketBack')+'</div>'+
 (b?'<div class="segments" role="group" aria-label="筛选讲义"><button data-go="filter:all" aria-pressed="true">全部</button><button data-go="filter:stars" aria-pressed="false">收藏</button><button data-go="filter:notes" aria-pressed="false">笔记</button></div><p class="muted" hidden id="noMatches">暂无符合条件的讲义。</p>'+list(catalogRows())+btn('manage','移除课程','link'):empty('还没有讲义。可以先试一节物理课。','sample','添加四节示例课'))+
 (b?btn('sample','添加示例课','link'):'');
}
function review(){
  const questions=rows(wrong);
  const bin=rows((b,q,j)=>b.omitted?.includes(j));
  const draw=({b,i,q,j},removed)=>'<div class="reviewLine">'+(removed?'<p>'+esc(q.stem)+'</p>':entry('retry:'+i+':'+j,q.stem,b.course.subject+' · '+b.course.title))+
    btn((removed?'restoreWrong:':'removeWrong:')+i+':'+j,removed?'恢复':'移出','link')+'</div>';
  return '<h1>错题重练</h1>'+(questions.length?questions.map(r=>draw(r,false)).join(''):empty('答错的选择题会留在这里。重练答对后就收起来。'))+
    (bin.length?'<details class="paper"><summary>已移出 · '+bin.length+'</summary>'+bin.map(r=>draw(r,true)).join('')+'</details>':'');
}
function stars(){
  const saved=db.books.flatMap((b,i)=>b.stars.map(j=>entry('jump:'+i+':'+j,b.course.sections[j].title,b.course.title)));
  const notes=db.books.flatMap((b,i)=>Object.entries(b.notes).filter(([j,n])=>n.trim()).map(([j,n])=>entry('jump:'+i+':'+j,n,b.course.subject+' · '+b.course.sections[j].title)));
  return '<h1>我的收藏</h1>'+btn('room:find','搜索正文与笔记','link')+(notes.length?'<h2>本机笔记</h2>'+list(notes):'')+'<h2>收藏小节</h2>'+(saved.length?list(saved):empty('读到想留住的地方，点一下小节右上角的书签。'));
}
function transfer(){
 const options=db.books.map(({course:c},i)=>'<option value="'+i+'" '+(i===db.current?'selected':'')+'>'+esc([c.subject,c.volume,c.title].filter(Boolean).join(' · '))+'</option>');
 return '<h1>传送讲义</h1><section class="paper"><h2>发到另一台设备</h2>'+
   (options?'<label>章节<select id="sendBook">'+options+'</select></label><p class="muted" id="sendPosition"></p>'+btn('oneChapter','导出文件','primary'):'添加讲义后就可以发送。')+
   '</section><section class="paper"><h2>接收文件</h2>'+btn('import',icon('import')+'选择传课文件','link')+'</section>'+
   '<p class="muted">单章包含正文、表格、阅读位置和收藏。文件未加密，请只发给自己的设备。</p>'+
   '<details class="paper"><summary>整库备份与恢复</summary><p>整库文件还包含笔记、考试日期、专题卷作答、疑问、实体书计划与记录、摘录和闪卡记录。用整库文件恢复时会先请你确认。</p>'+
   btn('export','导出整库','link')+btn('undo','找回上次移除或替换前的课程库','link')+'</details>';
}
function material(s){
  const data=s.table?'<div class="table"><table>'+s.table.map((r,i)=>'<tr>'+r.map(v=>i?'<td>'+rich(v)+'</td>':'<th>'+rich(v)+'</th>').join('')+'</tr>').join('')+'</table></div>':'';
  const paras=arr=>(arr||[]).map(v=>'<p>'+rich(v)+'</p>').join('');
  return (s.originalPage?'<img alt="资料原页" src="data:image/jpeg;base64,'+esc(s.originalPage.jpeg)+'">':'')+
    paras(s.body)+data+paras(s.after);
}
function read(){
  const b=current(),c=b.course,sections=c[level]||c.sections,s=sections[b.page];
  const last=b.page===sections.length-1;
  return '<div class="sub">'+btn('catalog',icon('back')+'讲义')+'<small>'+(b.page+1)+' / '+sections.length+'</small>'+
    '<button data-go="star" aria-label="收藏本节" aria-pressed="'+b.stars.includes(b.page)+'">'+icon('stars')+'</button></div>'+
    '<progress value="'+b.done.length+'" max="'+sections.length+'" aria-label="已读小节"></progress>'+
    '<div class="sub"><small>'+esc(c.subject)+' · '+esc(c.title)+'</small>'+(c.advancedSections?btn('level',level==='sections'?'看拔高版':'看基础版','link'):'')+'</div>'+
    '<article><h1>'+esc(s.title)+'</h1>'+material(s)+'</article><small>'+esc(s.references?.join(' · ')||c.source)+'</small>'+
    '<div class="note">'+btn('note',b.notes[b.page]?'编辑笔记':'记一笔','link')+'<p>'+esc(b.notes[b.page])+'</p></div>'+
    '<div class="sub">'+(b.page?btn('prev','上一节'):'<span></span>')+
    btn('next',(last?b.done.length===sections.length?c.questions.length?'单元练习':'返回目录':'完成本章':'下一节')+icon('arrow'),'primary')+'</div>';
}
function quiz(){
  const b=current(),q=b.course.questions[question],done=!retrying&&Object.hasOwn(b.answers,question),pick=done?b.answers[question]:undefined;
  const written=q.kind==='written',m=q.material;
  const figure=questionMedia(m);
  let body='<div class="sub">'+btn(fromReview?'review':'read',icon('back')+(fromReview?'错题':'讲义'))+'<small>第 '+(question+1)+' 题 / '+b.course.questions.length+'</small></div>'+
    '<small>'+esc(q.source)+'</small>'+figure+'<h2>'+rich(q.stem)+'</h2>';
  if(written)body+=done?'<p>'+esc(pick)+'</p>':'<textarea maxlength="5000" aria-label="书面答案" placeholder="写下你的答案"></textarea>'+btn('answer','提交','primary');
  else body+='<div class="choices">'+q.options.map((v,i)=>'<button data-go="answer:'+i+'" '+(done?'disabled':'')+' class="'+(done&&i===q.key?'right':i===pick?'miss':'')+'"><b>'+String.fromCharCode(65+i)+'</b><span>'+rich(v)+'</span></button>').join('')+'</div>';
  if(done){
    const win=!written&&pick===q.key;
    const attempts=b.history.filter(x=>x.j===question);
    if(attempts.length>1){
      const before=attempts.at(-2).answer;
      let diff='';
      if(written){
        const lines=x=>x.split(/[。；\\n]+/).map(s=>s.trim()).filter(Boolean);
        const a=lines(before),z=lines(pick);
        const i=Array.from({length:Math.max(a.length,z.length)},(_,i)=>i).find(i=>a[i]!==z[i]);
        if(i!=null)diff='第 '+(i+1)+' 句变化　'+(a[i]||'空白')+' → '+(z[i]||'空白');
      }else if(before!==pick)diff='选项变化　'+String.fromCharCode(65+before)+' → '+String.fromCharCode(65+pick);
      body+='<p class="paper">'+esc(diff||'与上次作答相同')+'</p>';
    }
    const reason=written?(q.reference&&q.evidence?q.reference:'资料中没有可核对的参考答案，已保存作答。'):q.detail;
    body+='<div class="feedback '+(win?'yay':'')+'">'+mascot(win?5:2)+'<div><strong>'+(written?'对照原文':win?'答对了！':'正确选项是 '+String.fromCharCode(65+q.key))+'</strong><p>'+rich(reason)+'</p><small>'+esc(q.evidence)+'</small></div></div>'+
      '<div class="sub">'+btn('redo','再做一次','link')+btn('advance',fromReview?'回到错题':question+1===b.course.questions.length?'完成练习':'下一题','primary')+'</div>';
  }else if(q.hint)body+='<details><summary>给我一点提示</summary><p>'+rich(q.hint)+'</p></details>';
  return body;
}
function render(to=route){
  if(['read','quiz'].includes(to)&&!current())to='catalog';
  StudyReports.leave();route=to;if(to!=='quiz')retrying=false;
  ReadingLab.clear();
  el('nav').innerHTML=Object.entries(compact.matches?nav:deskNav).map(([key,val])=>btn(key,icon(key)+val,key===(compact.matches&&['deadlines','stars','transfer'].includes(route)?'catalog':route)?'active':'')).join('');
  el('#exchange').innerHTML=icon('transfer')+'传课';
  el('#brand').innerHTML=icon('chat')+'Lumo';
  stage.innerHTML=({home,deadlines:PocketCalendar.deadlines,catalog,review:practice,stars,transfer,read,quiz,report:insights,chat,settings,closet,poses:poseGallery,cards:flash,
    plan:()=>'<h1>今日安排</h1>'+plan(),exams:()=>'<h1>试卷中心</h1>'+btn('room:build','生成试卷','primary')+btn('room','试卷记录','link')+'<h2>单元练习</h2>'+(db.books.some(r=>r.course.questions.length)?list(db.books.flatMap((r,i)=>r.course.questions.length?[entry('practice:'+i,r.course.title,r.course.subject,r.course.questions.length+' 题')]:[])):empty('还没有含练习的讲义。'))})[route]();
  const parent={settings:['home','日历'],closet:['settings','设置'],transfer:['catalog','讲义'],stars:['catalog','讲义'],plan:['chat','Lumo']}[route];
  if(parent)stage.insertAdjacentHTML('afterbegin',btn(parent[0],icon('back')+parent[1],'link pocketBack'));
  if(route==='catalog')stage.insertAdjacentHTML('afterbegin',actionIcon('settings','设置'));
  document.body.dataset.route=route;
  if(route==='poses')LumoPoses.mount(stage.querySelector('.portraitShow'),db.look);
  if(route==='home')PocketCalendar.attach();
  if(route==='read')attachLab();
  if(route==='chat'){
    LessonCoach.attach();
    const input=el('.search input');
    input.addEventListener('focus',()=>el('.companion')?.classList.add('listening'));
    input.addEventListener('blur',()=>el('.companion')?.classList.remove('listening'));
  }
  if(route==='transfer'&&el('#sendBook')){
    const picker=el('#sendBook');
    picker.onchange=()=>{
      const row=db.books[+picker.value];
      el('#sendPosition').textContent='第 '+(row.page+1)+' 节 · '+row.course.sections[row.page].title;
    };
    picker.onchange();
  }
  stage.scrollTop=0;window.scrollTo(0,0);stage.focus({preventScroll:true});
}
function confirmFile(result){
  if(result.restore){
    result.next.practiceRoom=StudyExchange.restore(db.practiceRoom,result.next.practiceRoom);
  }
  staging=result;
  const n=result.next.books;
  show('<h2>'+(result.chapter?'接收这一章？':result.restore?'切换到这份课程库？':'添加课程？')+'</h2><p>'+esc(n[result.next.current]?.course.title||'空课程库')+'</p><p>'+
    (result.chapter?'接收阅读位置和收藏，保留本机笔记和答题记录。':result.restore?'共 '+n.length+' 个单元。替换现有课程库，只保留最近一次替换前的副本。本机已删除的专题交卷不会恢复。需要长期保留请先导出。':'新增 '+(n.length-db.books.length)+' 个单元，原来的记录不变。')+'</p>'+
    '<div class="sub">'+btn('cancel','取消')+btn('accept',result.restore?'确认切换':'添加','primary')+'</div>');
}
function download(json=JSON.stringify({...db,summaryScope:undefined,privatePreferences:undefined})){
  if(window.chrome?.webview)return window.chrome.webview.postMessage(json);
  if(window.RelayAndroid)return RelayAndroid.save(json);
  if(window.webkit?.messageHandlers?.relay)return window.webkit.messageHandlers.relay.postMessage(json);
  const a=document.createElement('a');
  a.download='Lumo-'+new Date().toISOString().slice(0,10)+'.json';
  a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function openRoom(mode,options){
  const topics=db.books.flatMap(({course:c,notes,answers},i)=>c.sections.map((s,j)=>({
    id:JSON.stringify([c.subject,c.volume,c.title,s.id]),subject:c.subject,unit:c.title,title:s.title,source:c.source,
    text:[...s.body,...(s.table||[]).map(r=>r.join(' ')),...(s.after||[])].join('\n'),note:notes[j],jump:'jump:'+i+':'+j,
    items:c.questions.map((q,k)=>({...q,weak:wrong(db.books[i],q,k)})).filter(q=>q.section===s.id)
  })));
  PracticeRoom.open({topics,dates:db.subjectDates,sendFile:download,canSearch:!!(window.RelayAndroid?.wiki||window.chrome?.webview),fillPaper:LessonCoach.active()?LessonCoach.fillPaper:undefined,
    saveDates:async patch=>{
      await update(d=>d.subjectDates={...d.subjectDates,...patch});
      PocketCalendar.reset();
    },feedback:touch,data:db.practiceRoom,save:json=>update(d=>d.practiceRoom=json),
    read:i=>run(()=>act(topics[i].jump))},mode,options);
}
async function act(target){
  const [action,a,v]=target.split(':');
  const b=current();
  if(action==='home')PocketCalendar.open();
  if(Object.hasOwn(nav,action)||['deadlines','stars','exams','settings','closet','poses','cards','plan','transfer','read'].includes(action))return render(action);
  switch(action){
    case 'digest':return StudyReports.act(a,v);
    case 'reportPage':
      if(a==='1')StudyReports.refresh();else StudyReports.leave();
      for(const tab of stage.querySelectorAll('[data-go^="reportPage:"]'))tab.setAttribute('aria-pressed',String(tab.dataset.go===target));
      for(const body of stage.querySelectorAll('[data-report-page]'))body.hidden=body.dataset.reportPage!==a;
      return;
    case 'greet':return respondToTouch();
    case 'guide':return showCourseGuide();
    case 'generate':return openRoom('build');
    case 'atlas':return openRoom('overview');
    case 'room':return openRoom(a);
    case 'available':{
      const date=PocketCalendar.selected();
      show('<h2>'+date+' · 可用分钟</h2><input type="number" min="0" max="480" required value="'+(db.studyLimits[date]??db.dailyMinutes)+'"><div class="sub">'+btn('cancel','取消')+btn('resetLimit','恢复日常')+btn('saveLimit','保存','primary')+'</div>');return;
    }
    case 'resetLimit':case 'saveLimit':{
      const input=modal.querySelector('input'),date=PocketCalendar.selected();
      if(action==='saveLimit'&&!input.reportValidity())return;
      await update(d=>{if(action==='resetLimit')delete d.studyLimits[date];else d.studyLimits[date]=input.valueAsNumber});
      modal.close();return render();
    }
    case 'daily':show('<h2>每天可用时间</h2><label>分钟<input type="number" required min="1" max="480" value="'+db.dailyMinutes+'"></label><div class="sub">'+btn('cancel','取消')+btn('setDaily','保存','primary')+'</div>');return;
    case 'setDaily':{
      const input=modal.querySelector('input');if(!input.reportValidity())return;
      await update(d=>d.dailyMinutes=Number(input.value));modal.close();return render();
    }
    case 'editDates':return PocketCalendar.edit(+a);
    case 'saveDates':return PocketCalendar.saveDates(+a);
    case 'clearDates':modal.querySelectorAll('input').forEach(input=>input.value='');return;
    case 'eraseCard':show('<h2>删除这张闪卡？</h2><p>保留原题、作答和课程。</p>'+btn('cancel','取消')+btn('dropCard:'+a+':'+v,'确认删除','link'));return;
    case 'dropCard':await update(d=>{const r=d.books[+a];delete r.cards[v];(r.removedCards??=[]).push(+v)},true);modal.close();return render();
    case 'dropNote':await update((_,r)=>{delete r.notes[r.page];delete r.noteTimes[r.page]},true);modal.close();return render();
    case 'eraseNote':show('<h2>删除本节笔记？</h2>'+btn('cancel','取消')+btn('dropNote','确认删除','link'));return;
    case 'touch':{
      localStorage.setItem('lumo.touch',touchEnabled()?'off':'on');touch('select');return render();
    }
    case 'memory':{
      const m=db.privatePreferences;
      show('<h2>偏好与记忆</h2><p>仅保存在本机，传课和导出不包含这些文字。开启后会随提问发给文字模型，请勿填写私人信息。</p>'+
        '<label><input type="checkbox" id="useMemory" '+(m?.enabled?'checked':'')+'> 回答时参考这些偏好</label><textarea id="myMemory" maxlength="600" placeholder="例如 先给结论，再举一个例子">'+esc(m?.text)+'</textarea>'+
        '<div class="sub">'+btn('cancel','取消')+(m?btn('forgetMemory','删除记忆','link'):'')+btn('storeMemory','保存','primary')+'</div>');return;
    }
    case 'storeMemory':{
      const text=el('#myMemory').value.trim(),enabled=el('#useMemory').checked;
      if(!text&&db.privatePreferences)return act('forgetMemory');
      if(!text||/(?:密钥|密码|身份证|银行卡|sk-|https?:|[0-9]{7})/i.test(text))return tip('请填写不含敏感信息的学习偏好。');
      await update(d=>d.privatePreferences={text,enabled});
      modal.close();return tip(enabled?'已开启偏好':'已保存，当前暂停使用');
    }
    case 'forgetMemory':show('<h2>删除本机偏好？</h2><p>以后提问不再附带这些文字。不会删除课程或笔记。</p>'+btn('memory','取消')+btn('dropMemory','确认删除','primary'));return;
    case 'dropMemory':await update(d=>d.privatePreferences=null);modal.close();return tip('已删除本机偏好');
    case 'modelSettings':return LessonCoach.setup();
    case 'connect':case 'disconnect':return LessonCoach.configure(action==='connect');
    case 'clearChat':show('<h2>清空本次对话？</h2><p>只移除当前对话，笔记和作答不变。</p>'+btn('cancel','取消')+btn('clearTurns','确认清空','primary'));return;
    case 'clearTurns':LessonCoach.clear();modal.close();return render();
    case 'calendar':show('<h2>考试日期</h2><input type="date" aria-label="考试日期" value="'+db.exam+'"><div class="sub">'+btn('cancel','取消')+btn('setDate','保存','primary')+'</div>');return;
    case 'setDate':await update(d=>d.exam=modal.querySelector('input').value);modal.close();return render();
    case 'wear':await update(d=>d.look=+a);el('.fitting').innerHTML=readingFace(db.look);document.querySelectorAll('.looks button').forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===+a)));return;
    case 'removeWrong':show('<h2>移出这道错题？</h2><p>'+esc(db.books[a].course.questions[v].stem)+'</p><p>保留原题、首答和重练记录。可以在已移出列表恢复。</p><div class="sub">'+btn('cancel','取消')+btn('omit:'+a+':'+v,'确认移出','primary')+'</div>');return;
    case 'omit':case 'restoreWrong':
      await update(d=>{const x=d.books[a];x.omitted=action==='omit'?[...new Set([...x.omitted,+v])]:x.omitted.filter(i=>i!==+v)});
      modal.close();return render();
    case 'wrong':{
      const first=rows(wrong)[0];
      if(!first)return tip('没有待重练的错题');
      return act('retry:'+first.i+':'+first.j);
    }
    case 'flip':el('.answer').hidden=false;el('[data-go=flip]').hidden=true;el('.answer').scrollIntoView({block:'nearest'});return;
    case 'rate':case 'known':
      await update(d=>{
        const state=d.books[+a].cards;
        const days=action==='rate'?0:Math.min(180,Math.max(1,(state[v]?.days||0)*2));
        state[v]={days,due:Date.now()+(days?days*86400000:600000)};
      });
      return render();
    case 'practice':await update(d=>d.current=+a);question=0;fromReview=retrying=false;level='sections';return render('quiz');
    case 'manage':
      show('<h2>移除哪门课程？</h2>'+list(db.books.map((r,i)=>entry('remove:'+i,r.course.title,r.course.subject)))+btn('cancel','取消'));return;
    case 'remove':
      show('<h2>移除「'+esc(db.books[Number(a)].course.title)+'」？</h2><p>这门课的笔记和作答也会移除。可从「传课」找回移除前的记录，直到下一次移除或替换。</p><div class="sub">'+btn('cancel','取消')+btn('delete:'+a,'确认移除','primary')+'</div>');return;
    case 'delete':
      StudyReports.resetSession();LessonCoach.clear();await update(next=>{next.books.splice(Number(a),1);next.current=Math.max(0,Math.min(next.books.length-1,next.current-(next.current>Number(a)?1:0)))},true);
      modal.close();return render();
    case 'cancel':modal.close();return;
    case 'sample':
      await update(next=>{Object.assign(next,Relay.add(next,examples));next.current=next.books.findIndex(x=>x.course.title===examples[1].title);});
      return render('read');
    case 'look':
      await update(next=>next.look=(next.look+1)%costumes.length);
      el('.firstCourse .face').innerHTML=mascot(db.look);return;
    case 'open':case 'jump':case 'retry':
      await update(next=>{next.current=Number(a);if(action!=='retry')next.books[next.current].readAt=Date.now();if(action==='jump')next.books[next.current].page=Number(v)});
      level='sections';fromReview=action==='retry';
      if(fromReview){retrying=true;question=Number(v);return render('quiz')}
      return render('read');
    case 'filter':return filterCatalog(a);
    case 'level':LessonCoach.clear();level=level==='sections'?'advancedSections':'sections';return render();
    case 'star':
      await update((_,r)=>{r.stars=r.stars.includes(r.page)?r.stars.filter(i=>i!==r.page):r.stars.concat(r.page)});
      el('[data-go=star]').setAttribute('aria-pressed',String(current().stars.includes(b.page)));
      return tip(current().stars.includes(b.page)?'已收藏':'已取消收藏');
    case 'note':
      show('<h2>本节笔记</h2><textarea aria-label="笔记" maxlength="5000">'+esc(b.notes[b.page])+'</textarea>'+(b.notes[b.page]?btn('eraseNote','删除笔记','link'):'')+'<div class="sub">'+btn('cancel','取消')+btn('saveNote','保存','primary')+'</div>');
      return modal.querySelector('textarea').focus();
    case 'saveNote':
      await update((_,r)=>{r.notes[r.page]=modal.querySelector('textarea').value;r.noteTimes[r.page]=Date.now()});
      modal.close();el('.note p').textContent=current().notes[b.page];el('.note button').textContent=current().notes[b.page]?'编辑笔记':'记一笔';return;
    case 'prev':await update((_,r)=>r.page--);return render();
    case 'next':{
      const last=b.page===b.course.sections.length-1;
      await update((_,r)=>{if(last){r.done=r.course.sections.map((_,j)=>j);for(const j of r.done)r.finished[j]??=Date.now()}else r.page++});
      if(last&&b.done.length<b.course.sections.length)StudyReports.completed();
      question=0;fromReview=false;
      return render(last?b.course.questions.length?'quiz':'catalog':'read');
    }
    case 'answer':{
      const value=a===undefined?el('textarea').value.trim():Number(a);
      if(value==='')return tip('先写下答案');
      await update((_,r)=>{
        if(!r.history.some(x=>x.j===question)&&Object.hasOwn(r.answers,question))r.history.push({j:question,answer:r.answers[question],at:1});
        r.history.push({j:question,answer:value,at:Date.now()});r.answers[question]=value;
      });retrying=false;touch('success');
      return render();
    }
    case 'redo':retrying=true;return render();
    case 'advance':return render(fromReview?'review':++question===b.course.questions.length?'catalog':'quiz');
    case 'oneChapter':{
      const {course,page,stars}=db.books[+el('#sendBook').value];
      const text=CourseTransfer.pack(course,{positions:{book:{section:course.sections[page].id}},stars:stars.map(i=>course.sections[i].id)});
      if(new Blob([text]).size>8388608)return tip('这一章超过 8 MiB，请先拆分。');
      return download(text);
    }
    case 'export':return download();
    case 'import':el('#files').value='';el('#files').click();return;
    case 'undo':{
      const old=await Relay.get('previous');
      if(!old)return tip('没有可恢复的副本');
      return confirmFile({restore:true,next:Relay.snapshot(old,true)});
    }
    case 'accept':{
      const {next,restore}=staging;
      StudyReports.resetSession();
      await Relay.save(next,restore?db:null);LessonCoach.clear();PocketCalendar.reset();db=next;modal.close();level='sections';render('catalog');await StudyReports.load();return;
    }
  }
}
async function run(task){
  if(writing||!db)return;
  writing=true;
  try{await task();el('#error').hidden=true}
  catch(e){const message=e instanceof SyntaxError?'文件格式有误，未导入。':e.message||'操作未保存，请检查存储空间。';
    if(modal.open)modal.close();touch('warning');alertBox(message)}
  finally{writing=false}
}
document.addEventListener('click',event=>{
  const paper=event.target.closest('[data-paper]')?.dataset.paper;
  if(paper)return PocketCalendar.paperOpen(paper);
  const op=event.target.closest('[data-cal]')?.dataset.cal;
  if(op)return run(()=>PocketCalendar.change(op));
  const key=event.target.closest('button')?.dataset.go;
  if(key)run(()=>act(key));
});
el('#files').onchange=e=>run(async()=>confirmFile(await Relay.prepare(db,Array.from(e.target.files))));
stage.onsubmit=e=>{
  if(!e.target.matches('form.search'))return;
  e.preventDefault();LessonCoach.submit(e.target.querySelector('input').value);
};
compact.addEventListener('change',()=>{
 if(!db)return;
 el('nav').innerHTML=Object.entries(compact.matches?nav:deskNav).map(([key,val])=>btn(key,icon(key)+val,key===(compact.matches&&['deadlines','stars','transfer'].includes(route)?'catalog':route)?'active':'')).join('');
});
stage.onpointermove=e=>{
  const face=stage.querySelector('.face #gaze');
  if(face&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
    face.setAttribute('transform','translate('+((e.clientX/innerWidth-.5)*19)+' '+((e.clientY/innerHeight-.5)*14)+')');
};
window.goBack=()=>{
  if(el('.pinEdit')){el('.pinEdit').close();return true}
  if(el('.paperSession')){el('.paperSession [data-ps=exit]').click();return true}
  if(el('.practiceRoom')){el('.practiceRoom header button').click();return true}
  if(modal.open){modal.close();return true}
  if(el('.labDock')){ReadingLab.close();return true}
  if(route==='home')return false;
  const parent={cards:'review',deadlines:'catalog',stars:'catalog',transfer:'catalog',closet:'settings',poses:'closet',plan:'chat'}[route];
  if(parent){render(parent);return true}
  render(route==='quiz'?(fromReview?'review':'read'):route==='read'?'catalog':'home');return true;
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!modal.open)window.goBack()});
Relay.open().then(async data=>{db=data;await StudyReports.load();render()}).catch(()=>alertBox('无法打开本机课程库，未覆盖原数据。请退出隐私模式或检查设备存储。'));
