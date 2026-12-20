'use strict';
// PocketMark uses a 26 point pen grid. Keep both sets of tabs in the same order.
const marks={
 find:'M18 11A7.5 7.5 0 1 1 3 11A7.5 7.5 0 1 1 18 11M16 16L23 23',
 guide:'M3 22L5 15L17 3L23 9L11 21ZM5 15L11 21M14 6L20 12',
 play:'M8 4L22 13L8 22Z',
 home:'M2 18h22M8 22h10M5.5 18C5 7 21 7 20.5 18M13 3v3M3 8l2 2M23 8l-2 2',
 catalog:'M2 5C6 4 10 5 13 7C16 5 21 4 24 5V20C20 19 16 20 13 22C9 20 6 19 2 20ZM13 7V22M18 5V11',
 review:'M5 8C10 0 23 3 23 13C23 25 4 26 3 14M5 3V8H10M9 14L12 17L17 11',
 report:'M3 3V22H23M7 16L12 11L16 14L22 6M17 6H22V11',
 chat:'M6 19C0 16 1 4 12 4C26 3 28 22 11 20L5 23ZM10 10L9 12M17 10L16 12M11 15Q13 17 15 15',
 closet:'M8 4 2 7 4 13 7 12V22H19V12L22 13 24 7 18 4Q13 11 8 4Z',
 cards:'M5 7H21Q23 7 23 9V21H3V9Q3 7 5 7ZM6 4H20',
 calendar:'M4 6H22V22H4ZM4 11H22M9 3V8M17 3V8M9 16L12 19L17 14',
 settings:'M3 7H10M15 7H23M3 19H15M20 19H23M10 4H15V10H10ZM15 16H20V22H15Z',
 import:'M3 7H11L13 10H23V22H3ZM13 12V20M9 16H17',
 exams:'M5 2H16L21 7V24H5ZM16 2V8H21M9 13H17M9 18H14'
};
const compact=matchMedia('(max-width: 760px), (pointer:coarse) and (hover:none)'), quiet=matchMedia('(prefers-reduced-motion: reduce)');
const safe=v=>esc(v);
const actionIcon=(key,title,name=key)=>'<button data-go="'+key+'" title="'+title+'" aria-label="'+title+'">'+icon(name)+'</button>';
function readingFace(look){
 return mascot(look).replace('</svg>','<g fill="white" stroke="#1c2d49" stroke-width="6" stroke-linejoin="round"><path d="M-170 146H171M-125 128V63Q-62 57 0 93Q62 57 125 63V128L0 157ZM0 93V157"/><path d="M-100 86Q-54 86-24 106M-100 105Q-54 105-24 124M25 106Q61 84 101 86M25 123Q61 104 101 105" stroke="#638df5" stroke-width="4"/><ellipse cx="-120" cy="102" rx="19" ry="16"/><ellipse cx="120" cy="102" rx="19" ry="16"/></g></svg>');
}
function total(){
 const all=db.books.reduce((n,b)=>n+b.course.sections.length,0),done=db.books.reduce((n,b)=>n+b.done.length,0);
 return {all,done};
}
function timeline(){
 const {all,done}=total();
 return '<div class="sub"><strong>学习进度</strong><small>已学完 '+done+' / '+all+' 节</small></div><progress aria-label="已学完小节" value="'+done+'" max="'+(all||1)+'"></progress>';
}
function examLabel(){
 if(!db.exam)return '设置考试日期';
 const d=new Date(),diff=(Date.parse(db.exam)-Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()))/86400000;
 return diff>0?'考试 · 还有 '+diff+' 天':diff===0?'今天考试':'考试已结束 · 修改日期';
}
function plan(){
 const items=db.books.map((b,i)=>({b,i})).filter(({b})=>b.done.length<b.course.sections.length);
 const first=items.findIndex(x=>x.i===db.current);
 if(first>0)items.unshift(...items.splice(first,1));
 return items.length?list(items.slice(0,3).map(({b,i})=>entry('open:'+i,b.course.title,b.course.subject+' · 阅读',b.done.length+' / '+b.course.sections.length))):empty(db.books.length?'这一轮已经读完了。':'可以先试一节物理课。',db.books.length?'review':'sample',db.books.length?'去复习':'试试「路程与位移」');
}
function closet(){
 return '<div class="sub"><h1>我的衣橱</h1>'+btn('poses',icon('play')+'动作与表情','pill')+'</div><div class="fitting">'+readingFace(db.look)+'</div><div class="looks">'+costumes.map(([name],i)=>'<button data-go="wear:'+i+'" aria-pressed="'+(db.look===i)+'">'+mascot(i)+esc(name)+'</button>').join('')+'</div>';
}
function poseGallery(){
 return btn('closet',icon('back')+'我的衣橱','link poseBack')+'<div class="sub"><h1>动作与表情</h1><small>共 '+LumoPoses.count+' 种</small></div><section class="portraitShow"></section>';
}
function showCourseGuide(){
 const choices=[
   ['看过资料再和 AI 商量',''],
   ['从看懂到会做','已选「从看懂到会做」整套四个环节。互动和练习单独决定。'],
   ['自选其中几项','部分采用「从看懂到会做」。先让我多选环节，未选的不要套用。'],
   ['自定写法','我不使用「从看懂到会做」。按我的目标或样稿设计，不再推荐这个方案。']
 ];
 show('<div class="courseGuide"><h2>AI 制课指令</h2><p>把指令和资料发给能制作文件的 AI。它会先问你想怎么学，等你确认再制课。</p>'+
   '<label>这次怎么讲<select>'+choices.map(([label],i)=>'<option value="'+i+'">'+label+'</option>').join('')+'</select></label>'+
   '<small>整套方案包括先看问题、拆开关键一步、对照条件和独立检验。支持弹窗的 AI 可分轮提问。</small>'+
   '<details><summary>查看指令</summary><textarea readonly aria-label="制课指令"></textarea></details>'+
   '<p role="status">完成后，回到讲义导入 JSON 或 JSONL 文件。</p><div class="sub">'+btn('cancel','关闭')+'<button class="primary">复制指令</button></div></div>');
 const pick=modal.querySelector('select'),text=modal.querySelector('textarea'),info=modal.querySelector('[role=status]');
 const start=info.textContent;
 pick.onchange=()=>{text.value=choices[pick.selectedIndex][1]+'\n'+portableGuide;info.textContent=start};
 pick.onchange();
 modal.querySelector('.primary').onclick=async()=>{
   const chosen=text.value;
   try{
     await navigator.clipboard.writeText(chosen);
     if(text.value===chosen)info.textContent='已复制，可以粘贴给 AI 了。';
   }catch{
     text.parentElement.open=true;text.focus();text.select();
     info.textContent=document.execCommand('copy')?'已复制，可以粘贴给 AI 了。':'请复制上方已选中的指令。';
   }
 };
}
function settings(){
 return '<h1>设置</h1>'+list([...(LessonCoach.native()?[entry('modelSettings','文字模型',LessonCoach.label())]:[]),...(window.RelayAndroid?.feedback?[entry('touch','触觉反馈',touchEnabled()?'已开启 · 跟随系统':'已关闭')]:[]),entry('memory','偏好与记忆',db.privatePreferences?.enabled?'已开启':'未启用'),entry('closet','衣橱',costumes[db.look][0]),entry('transfer','传送讲义与阅读进度','导入或导出'),entry('stars','我的收藏','已保存的小节')])+(db.books.length?btn('manage','移除课程','link'):'');
}
function insights(){
 const groups=new Map(),events=new Map();
 const record=(at,b,i,name,detail,section)=>{
   if(!at||at===1)return;
   const d=new Date(at);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());
   const day=d.toISOString().slice(0,10);
   if(!events.has(day))events.set(day,[]);
   events.get(day).push({day,at,b,i,name,detail,section});
 };
 db.books.forEach((b,i)=>{
   const c=b.course;
   if(!groups.has(c.subject))groups.set(c.subject,{units:new Map(),resume:null});
   const g=groups.get(c.subject),id=JSON.stringify([c.volume,c.title]);
   const done=b.done.length===c.sections.length;
   g.units.set(id,g.units.get(id)||done);
   if(!done&&(!g.resume||b.readAt>g.resume.b.readAt))g.resume={i,b};
   record(b.readAt,b,i,'打开',c.sections[b.page].title,b.page);
   for(const [j,t] of Object.entries(b.noteTimes||{}))if(b.notes[j]?.trim())record(t,b,i,'笔记',b.notes[j],+j);
   for(const [j,t] of Object.entries(b.finished))record(t,b,i,'读完',c.sections[j].title,+j);
   const first=new Set();
   for(const x of b.history){
     const q=c.questions[x.j],kind=first.has(x.j)?'重练':'首答';
     const answer=q.kind==='written'?x.answer:String.fromCharCode(65+x.answer);
     record(x.at,b,i,kind,q.stem+' · 作答 '+answer,c.sections.findIndex(t=>t.id===q.section));
     first.add(x.j);
   }
 });
 const meters=Array.from(groups,([name,g])=>{
   const done=[...g.units.values()].filter(Boolean).length,count=g.units.size;
   const x=g.resume,percent=Math.round(done*100/count);
   const action=x?btn('open:'+x.i,'<span>'+esc(x.b.course.sections[x.b.page].title)+'</span><b>'+(x.b.readAt?'接着读':'开始学习')+icon('arrow')+'</b>','readUnit'):
     '<div class="readUnit"><span>已读完全部单元</span></div>';
   return '<section class="subjectTile"><div class="tileName">'+StudySchedule.face(done===count?1:0)+'<strong>'+esc(name)+'</strong></div>'+
     '<div class="tileCount"><b>'+percent+'%</b><span>已学 '+done+' / '+count+' 单元</span></div>'+action+'</section>';
 }).join('');
 const today=StudySchedule.today();
 const history=[...events.keys()].sort().reverse().map(d=>'<details class="paper"><summary>'+d+'　'+events.get(d).length+' 条</summary>'+
   events.get(d).sort((a,b)=>b.at-a.at).map(x=>entry('jump:'+x.i+':'+Math.max(x.section,0),x.detail,x.b.course.subject+' · '+x.name)).join('')+'</details>').join('');
 const periods=[['今天',today],['近七日',StudySchedule.add(today,-6)],['本月',today.slice(0,8)+'01']];
 const notebook=db.books.flatMap((b,i)=>Object.entries(b.notes).flatMap(([j,n])=>n.trim()?[entry('jump:'+i+':'+j,n,b.course.subject+' · '+b.course.sections[j].title+' · '+(b.noteTimes?.[j]?new Date(b.noteTimes[j]).toLocaleDateString('zh-CN'):'日期未记录'))]:[]));
 const overview=periods.map(([title,start])=>{
   const items=[...events.values()].flat().filter(x=>x.day>=start&&x.day<=today);
   return '<details class="paper"><summary>'+title+' · '+items.length+' 条</summary>'+[...groups.keys()].map(subject=>{
     const rows=items.filter(x=>x.b.course.subject===subject);
     const total=s=>rows.filter(x=>x.name===s).length;
     return rows.length?'<p>'+esc(subject)+'　最近打开 '+total('打开')+' 章 · 笔记 '+total('笔记')+' 条 · 读完 '+total('读完')+' 节 · 首答 '+total('首答')+' 次 · 重练 '+total('重练')+' 次</p>':'';
   }).join('')+(items.length?'':'<p>这段时间没有可核对的记录。</p>')+'</details>';
 }).join('');
 return '<div class="sub"><h1>学习进度</h1>'+btn('room:overview',icon('atlas')+'知识图谱','link pocketBack')+'</div>'+
   '<div class="segments" role="group" aria-label="学习进度视图">'+['各科进度','学习小结','历史记录'].map((name,i)=>
     '<button data-go="reportPage:'+i+'" aria-pressed="'+(i===0)+'">'+name+'</button>').join('')+'</div>'+
   '<div class="progressGrid" data-report-page="0">'+(meters||btn('catalog','导入课程','link'))+'</div>'+
   '<div data-report-page="1" hidden><div class="digests"></div><h2>本机统计</h2>'+overview+
   (notebook.length?'<details class="paper"><summary>全部笔记 · '+notebook.length+'</summary>'+list(notebook)+'</details>':'')+'</div><div data-report-page="2" hidden>'+(history||'<p>读完一章或提交练习后可在这里回看。</p>')+'</div>';
}
function cardQueue(){
 return rows((b,q,j)=>b.done.length===b.course.sections.length&&(q.kind!=='written'||q.reference&&q.evidence)&&!b.removedCards?.includes(j)&&(!b.cards[j]||b.cards[j].due<=Date.now()));
}
function flash(){
 const item=cardQueue()[0];
 if(!item)return '<h1>课后闪卡</h1>'+empty('本轮没有到期的卡片。读完带参考答案的章节后，就能用原题复习。','review','返回复习');
 const {b,i,q,j}=item;
 return '<div class="sub">'+btn('review','结束','link')+'<strong>课后闪卡</strong><small>剩余 '+cardQueue().length+' 张</small></div><section class="paper"><small>'+esc(b.course.title)+'</small>'+questionMedia(q.material)+'<h2>'+rich(q.stem)+'</h2>'+
 (q.options||[]).map((v,k)=>'<p>'+String.fromCharCode(k+65)+'　'+rich(v)+'</p>').join('')+btn('flip','显示答案','primary')+btn('eraseCard:'+i+':'+j,'删除闪卡','link')+
 '<div class="answer" hidden><strong>'+rich(q.kind==='written'?q.reference:q.options[q.key])+'</strong><p>'+rich(q.reason||q.detail||'')+'</p><div class="sub">'+btn('rate:'+i+':'+j,'再想想','link')+btn('known:'+i+':'+j,'记住了','primary')+'</div></div></section>';
}
function questionMedia(m){
 return m?'<figure>'+rich(m.text||'')+(m.png?'<img alt="'+esc(m.alt)+'" src="data:image/png;base64,'+esc(m.png)+'">':'')+(m.caption?'<figcaption>'+esc(m.caption)+'</figcaption>':'')+'</figure>':'';
}
function practice(){
 const wrongItems=rows(wrong),n=cardQueue().length;
 return '<div class="sub"><h1>复习</h1>'+btn('room:build',icon('generate')+'生成试卷','primary pocketBack')+'</div>'+
  '<div class="pair">'+btn('wrong',icon('review')+'<strong>错题重练</strong><small>'+wrongItems.length+' 道待练</small>')+
  btn('cards',icon('cards')+'<strong>课后闪卡</strong><small>'+n+' 张到期</small>')+'</div>'+
  '<div class="reviewLinks">'+btn('room','试卷记录')+btn('room:notes','待解疑问')+btn('room:sheets','背诵摘录')+'</div>'+
  '<h2>错题集</h2>'+review().replace('<h1>错题重练</h1>','');
}
function chat(){
 const b=current(),online=LessonCoach.active();
 return '<div class="sub coachTop"><h1>Lumo</h1>'+btn('memory','偏好与记忆','link')+(LessonCoach.native()?btn('modelSettings',LessonCoach.label(),'link'):'<small>本机讲义查找</small>')+'</div>'+
  '<div class="meet"><button data-go="greet" class="face companion" aria-label="和 Lumo 打招呼">'+mascot(db.look)+'</button>'+
  (online?'<div class="sub"><small>'+esc(b?.course.sections[b.page]?.title||'自由对话')+'</small>'+btn('clearChat','清空对话','link')+'</div>':'<h2>今天想学什么？</h2><div class="prompts">'+btn(b?'read':'catalog',b?'接着读「'+esc(b.course.sections[b.page].title)+'」':'打开讲义')+btn('home','查看日历')+btn('review','复习错题')+'</div>')+'</div>'+
  '<div id="hits" aria-live="polite"></div><form class="search"><input aria-label="查找讲义" maxlength="80" placeholder="查讲义，或说「以后默认看周历」" required><button type="submit" aria-label="查找">'+icon('arrow')+'</button></form>';
}
function respondToTouch(){
 const svg=el('.companion .bear');
 if(!svg)return;
 expression=different(LumoPoses.count,expression);
 LumoPoses.play(svg,expression);
}
function searchNotes(q){
 const hits=[],query=q.trim().toLocaleLowerCase();
 if(!query)return;
 outer:for(const [i,b] of db.books.entries())for(const [j,s] of b.course.sections.entries()){
   const text=[s.title,...s.body,...(s.after||[]),...(s.table||[]).flat(),b.notes[j]||''].find(v=>v.toLocaleLowerCase().includes(query));
   if(text){
     const at=Math.max(0,text.toLocaleLowerCase().indexOf(query)-24);
     hits.push(entry('jump:'+i+':'+j,text.slice(at,at+100).replaceAll('**',''),b.course.subject+' · '+s.title));
     if(hits.length>=12)break outer;
   }
 }
 el('#hits').innerHTML=hits.length?list(hits):'<p>讲义里没找到「'+esc(q)+'」，可以换个词试试。</p>';
}
function attachLab(){
 const b=current(),s=(b.course[level]||b.course.sections)[b.page],article=el('article');
 const lines=[...s.body,...s.after||[]];
 const text=Array.from(article.querySelectorAll(':scope > p'),(node,i)=>({raw:lines[i],block:'p-'+i,el:node}));
 const tab=article.querySelector('.table');
 ReadingLab.mount(stage,[{id:s.id,subject:b.course.subject,rows:text,inline:true,edition:level,title:s.title,
  sheet:tab?{el:tab,raw:s.table.flat().join(' ')}:null,end:{el:article.lastElementChild},native:s.model,demo:s.demo}],{
    list:()=>({items:[]}),
    doubt:(c,snap)=>{
      if(writing)throw Error('正在保存');
      const course=b.course;
      return update(d=>d.practiceRoom=PracticeRoom.appendDoubt(d.practiceRoom,
        JSON.stringify([course.subject,course.volume,course.title,s.id]),course.subject+' · '+course.title+' / '+s.title,snap));
    }
  });
}
