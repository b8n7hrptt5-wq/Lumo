'use strict';
// A read-only view of day totals and the current course catalogue. Never merge
// an exam result, a hidden version of a unit, or an undated answer into a day.
const Records=(()=>{
 const masteryAPI=()=>typeof Mastery!=='undefined'?Mastery:typeof module!=='undefined'?require('./mastery.js'):null;
 const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const seconds=x=>Number.isFinite(x)&&x>=0?x:null;
 const valid=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&
    Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const ago=(today,n)=>new Date(Date.parse(today)-86400000*n).toISOString().slice(0,10);
 const writtenStats=()=>({total:0,right:0,partial:0,wrong:0,skipped:0,pending:0,reviewed:0,reviewRight:0});
 const firstStats=()=>({total:0,clean:0,written:writtenStats()});
 const labels={right:'核对正确',partial:'部分正确',wrong:'核对错误',skipped:'不会',pending:'待评'};
 const writtenState=(q,a)=>(typeof module==='undefined'?Recall:require('./recall.js')).writtenStatus(q,a);
 function writtenLine(x){
   const w=x.written;
   if(!w.total)return '';
   const groups=Object.entries(labels).flatMap(([k,v])=>w[k]?[v+' '+w[k]]:[]);
   return '书面题 '+w.total+' 道 · '+groups.join('、');
 }

 const resultStats=()=>({...firstStats(),pending:0,unknown:0,retried:0,recovered:0,again:0,undated:0});
 function firstResult(q,a){
   if(a?.written||!a?.first||!Array.isArray(q.options))return null;
   const {pick,guess}=a.first;
   if(pick===null&&a.skipped)return '不会';
   if(count(pick)===null||pick>=q.options.length)return null;
   if(pick!==q.key)return '首次答错';
   if(a.peeked)return '看过答案';
   if(guess===true)return '蒙对';
   if(guess!==false||!a.done||a.skipped)return null;
   return '独立答对';
 }
 function lastResult(r,firstDate,today){
   if(!valid(r?.day)||r.day>today||firstDate&&r.day<firstDate||typeof r.correct!=='boolean')return null;
   if(r.skipped)return '重练时不会';
   if(!r.correct&&r.guess)return '重练蒙错';
   if(!r.correct)return '重练答错';
   if(r.guess===true)return '重练蒙对';
   if(r.limited===true)return '当天重试后答对';
   if(r.guess!==false||r.limited!==false||!(count(r.streak)>0))return null;
   return '重练独立答对';
 }
 function collect(list,state,today,lookup){
   const days=new Map(),subjects=new Map(),index=new Map(list.map(b=>[b.id,b]));
   function date(d){
     if(!days.has(d)){
       const y=state.days?.[d]||{};
       const active=seconds(y.seconds),pair=seconds(y.trackedActive),stay=seconds(y.trackedStay);
       const known=active!==null&&pair!==null&&stay!==null&&stay>=pair&&pair<=active+.001;
       days.set(d,{day:d,active,stay:known?stay:null,paired:known?pair:null,
         submits:count(y.submits),reviews:count(y.reviewed),last:index.get(y.id),moved:!!y.id&&!index.has(y.id),
         completed:[],...firstStats()});
     }
     return days.get(d);
   }
   for(const k of Object.keys(state.days||{}))if(valid(k))date(k);
   if(state.paperStudy?.chain){
     const engine=typeof BookBlocks==='undefined'?require('./book-blocks.js'):BookBlocks;
     for(const row of engine.studyDays(state.paperStudy)){
       if(!valid(row.day)||row.day>today)continue;
       const d=date(row.day);d.paper=row.seconds;
       d.active=(d.active||0)+row.seconds;
     }
   }
   const all=resultStats();
   for(const b of list){
     if(!subjects.has(b.subject))subjects.set(b.subject,{name:b.subject,units:[],sections:new Map(),done:0,...resultStats()});
     const subject=subjects.get(b.subject),u=state.units?.[b.id]||{};
     const item={b,done:!!u.completed,...firstStats()};
     subject.units.push(item);
     if(item.done){
       subject.done++;
       if(valid(u.completed))date(u.completed).completed.push(b);
     }
     for(const q of b.questions){
       const a=u.answers?.[q.id];
       if(a?.flagged||q.flagged){subject.pending++;all.pending++;continue;}
       if(!a?.first)continue;
       const written=q.kind==='written',initial=written?writtenState(q,a):firstResult(q,a);
       if(!initial){subject.unknown++;all.unknown++;continue;}
       const first=valid(a.firstDay)&&a.firstDay<=today?a.firstDay:null;
       if(!first){subject.undated++;all.undated++;}
       const found=lookup?.(b,q);
       const unit=found?.section?found.unit:b,s=found?.section||b.sections.find(s=>s.id===q.section);
       const k=unit.id+':'+(s?.id||'');
       if(!subject.sections.has(k))subject.sections.set(k,{unit,s,weak:[],improved:[],writtenItems:[],dates:new Set(),...firstStats()});
       const group=subject.sections.get(k);
       const dated=first?date(first):null;
       const targets=[item,subject,all,group,...(dated?[dated]:[])];
       if(written){
         const r=u.reviews?.[q.id];
         // A later self-check remains a self-check. Never promote it to a
         // multiple-choice success or look for an absent option index.
         const last=initial!=='pending'&&r?.written&&valid(r.day)&&r.day<=today&&(!first||r.day>=first)&&
           ['right','wrong','partial'].includes(r.selfCheck)?(r.skipped?'skipped':r.selfCheck):null;
         for(const t of targets){
           const w=t.written;
           w.total++;w[initial]++;
           if(last&&t!==dated){w.reviewed++;if(last==='right')w.reviewRight++;}
         }
         group.writtenItems.push({b,q,removed:a.removedFromReview,initial:labels[initial],latest:last?labels[last]:null,
           day:last?r.day:null,retry:['partial','wrong','skipped'].includes(initial)});
         continue;
       }
       const clean=initial==='独立答对',r=u.reviews?.[q.id];
       const latest=a.done?lastResult(r,first,today):null;
       const recovered=latest==='重练独立答对';
       // A later mistake on a previously correct question is evidence of
       // difficulty, not proof that the whole section has been forgotten.
       const again=!!(clean&&latest&&!recovered&&first&&r.day>first);
       for(const target of [subject,all]){
         if(!clean&&latest){target.retried++;if(recovered)target.recovered++;}
         if(again)target.again++;
       }
       for(const t of targets){
         t.total++;if(clean)t.clean++;
       }
       if(clean&&first)group.dates.add(first);
       if(!clean||again){
         const target=recovered?group.improved:group.weak;
         target.push({b,q,removed:a.removedFromReview,done:!!a.done,initial,latest,day:latest?r.day:null});
       }
     }
   }
   const history=[...days.values()].sort((a,b)=>b.day.localeCompare(a.day));
   const week=Array.from({length:7},(_,i)=>date(ago(today,6-i)));
   const mastery=masteryAPI()?.collect(list,state,today,lookup);
   return {today,all,history,week,subjects:[...subjects.values()],mastery};
 }
 const sum=(list,key)=>list.every(x=>x[key]===null)?null:list.reduce((n,x)=>n+(x[key]??0),0);
 function duration(time){
   if(time===null)return '未记录';
   if(time<60)return time===0?'0 分钟':time<1?'不足 1 秒':Math.floor(time)+' 秒';
   const mins=Math.floor(time/60);
   return (mins>=60?Math.floor(mins/60)+' 小时':'')+(mins%60?(mins>=60?' ':'')+mins%60+' 分钟':'');
 }
 const ratio=(n,t)=>t?n+' / '+t:'—';
 const accuracy=x=>x.total?(x.written.total?'选择题独立答对 ':'独立答对 ')+ratio(x.clean,x.total):
   x.written.total?'书面题 '+x.written.total+' 道':'暂无首答';
 function dayLine(d){
   const bits=[];
   if(d.active!==null)bits.push('学习 '+duration(d.active));
   if(d.paper)bits.push('其中纸书 '+duration(d.paper));
   if(d.stay!==null)bits.push((d.paired<d.active?'部分时段停留 ':'停留 ')+duration(d.stay));
   if(d.submits!==null)bits.push('首答 '+d.submits+' 题');
   if(d.reviews!==null)bits.push('重练 '+d.reviews+' 次');
   if(d.completed.length)bits.push('完成 '+d.completed.length+' 单元');
   return bits.join(' · ')||(d.total||d.written.total?'未记录用时':'没有计时或提交记录');
 }
 function dayDetail(d){
   return '<strong>'+d.day+'</strong>　'+dayLine(d)+
     (d.total?'<small>当前目录有日期的首答中，'+accuracy(d)+'</small>':'')+
     (d.written.total?'<small>'+writtenLine(d)+'</small>':'')+
     (d.completed.length?'<div class="recordDone">'+d.completed.map(b=>act('switch:'+b.id,safe(b.title),'link')).join('')+'</div>':'')+
     (d.last?act('switch:'+d.last.id,'接着看《'+safe(d.last.title)+'》','link recordLast'):d.moved?'<small>最后打开的版本不在当前目录</small>':'');
 }
 function topic(g,more){
   const title=g.s?g.s.title:g.unit.title;
   const caption=g.weak.length?'还有 '+g.weak.length+' 题值得回看':g.improved.length?'重练答对 '+g.improved.length+' 题':'';
   // A section can include multiple topics and copies of a question.
   // Cross-day mastery is established separately using verified sources.
   const evidence=accuracy(g)+(g.dates.size>=2?' · 跨日答对过不同题号':'');
   const back=g.s?'starGo:'+g.unit.id+':'+g.s.id:'switch:'+g.unit.id;
   const items=[...g.weak,...g.writtenItems.filter(x=>x.retry),...g.improved,...g.writtenItems.filter(x=>!x.retry)];
   if(!items.length)return row(back,title,evidence+' · '+g.unit.title);
   function action({b,q,done,initial,latest,day,retry,removed}){
     const title=q.stem.length>130?Array.from(q.stem.slice(0,260)).slice(0,128).join('')+'…':q.stem;
     if(removed)return row('wrong:'+b.id+':'+q.id,title,initial+' · 查看作答');
     if(q.kind==='written')return row((retry?'retry:':'wrong:')+b.id+':'+q.id,title,'书面题 · '+initial+
       (latest?' · '+day+' 重练'+latest:'')+'　·　'+(retry?'单独重练':'查看作答'));
     return row('retry:'+b.id+':'+q.id,title,initial+(latest?' · '+day+' '+latest:'')+'　·　'+(done?'单独重练':'接着作答'));
   }
   return '<details class="recordTopic"><summary>'+safe(title)+'<small>'+(caption?caption+'　·　':'')+evidence+'</small></summary>'+
     row(back,'回看正文',g.unit.title)+more(items,action,'题')+'</details>';
 }
 function subjectTile(name,done,count,unit,current,attr){
   const pct=done>0&&done*100<count?'&lt;1':count?Math.min(done===count?100:99,Math.round(100*done/count)):0;
   const face=typeof StudySchedule==='undefined'?'':StudySchedule.face(done===count?1:2);
   return '<button type="button" class="progressTile" '+attr+'>'+
     '<span class="progressTop">'+face+'<b>'+safe(name)+'</b><span>'+pct+'%</span></span>'+
     '<span class="progressCount"><strong>'+done+'</strong> / '+count+' '+unit+'</span>'+
     '<span class="progressChapter">'+safe(current)+'</span></button>';
 }
 function location(s,state){
   const unit=s.units.find(x=>!x.done)||s.units.find(x=>x.b.id===globalThis.studyResume?.(s.name))||s.units.at(-1);
   const b=unit.b,rec=state?.units?.[b.id];
   const part=typeof Core==='undefined'?null:Core.nextSection(b,rec)||b.sections.find(x=>x.id===rec?.positions?.book?.section);
   return {b,title:b.title+(part?' · '+part.title:'')};
 }
 function track(s,index,state){
   return subjectTile(s.name,s.done,s.units.length,'单元',location(s,state).title,'data-subject="'+index+'"');
 }
 function subjectPage(s,state,more){
   const sections=[...s.sections.values()].sort((a,b)=>b.weak.length-a.weak.length||b.improved.length-a.improved.length);
   const {b,title}=location(s,state),left=s.units.length-s.done;
   function entry(u){
     const rec=state.units?.[u.b.id]||{},rows=Core.sections(u.b,rec);
     const done=rows.filter(r=>r.done).length;
     const summary=u.done?'已完成':done||rec.positions?.book||u.total||u.written.total?'学习中':'未学习';
     const label='<span>'+safe(u.b.title)+'</span><small>'+summary+(rows.length?' · '+done+' / '+rows.length+' 节':'')+'</small>';
     if(!rows.length)return act('switch:'+u.b.id,label,'bookUnit');
     return '<details class="bookEdition"><summary>'+label+'</summary>'+
       rows.map(({s,done})=>act('starGo:'+u.b.id+':'+s.id,'<span>'+safe(s.title)+'</span><small>'+(done?'已完成':'未完成')+'</small>','bookUnit')).join('')+
       (u.total||u.written.total?'<small class="unitScore">'+accuracy(u)+(u.total&&u.written.total?' · 书面题 '+u.written.total+' 道':'')+'</small>':'')+'</details>';
   }
   return '<div class="bookShelf"><div class="bookOverview"><div><strong>'+safe(s.name)+'</strong><small>'+s.done+' / '+s.units.length+' 单元</small></div>'+
     '<progress aria-label="单元完成进度" value="'+s.done+'" max="'+s.units.length+'"></progress>'+
     '<small>'+(left?'还剩 '+left+' 个单元':'全部单元已完成')+'</small>'+
     act('continueUnit:'+b.id,'<span>'+(left?'继续学习':'回看')+'　'+safe(title)+'</span><span aria-hidden="true">›</span>','bookContinue')+
     '<details class="bookTitles" open><summary>课程目录 · '+s.units.length+' 个单元</summary>'+more(s.units,entry,'单元')+'</details></div></div>'+
     (s.total||s.written.total||s.pending||s.unknown?'<details class="subjectResults"><summary>练习记录</summary>'+
     (s.total?'<small>'+accuracy(s)+'</small>':'')+
     (s.total||s.written.total?'<div class="evidence">'+
       (s.total?'<small>选择题首答独立答对率 '+(100*s.clean/s.total).toFixed(1)+'%'+
       (s.retried?'　·　首次未独立做对的题，最近重练独立答对 '+ratio(s.recovered,s.retried):'')+
       (s.again?'　·　另有 '+s.again+' 题首答正确，后来跨日重练不稳':'')+'</small>':'')+
       (s.written.total?'<small>'+writtenLine(s)+(s.written.reviewed?' · 最近重练核对正确 '+
         ratio(s.written.reviewRight,s.written.reviewed):'')+'</small>':'')+
       more(sections,g=>topic(g,more),'小节')+'</div>':'')+
     (s.pending||s.unknown?'<small>另有 '+s.pending+' 题待核，'+s.unknown+' 题首答记录不完整，均未判分。</small>':'')+
     '</details>':'');
 }
 function bars(week,selected){
   const max=Math.max(1,...week.map(d=>d.active||0));
   return week.map((d,i)=>{
     const label=i===6?'今天':d.day.slice(5).replace('-','/');
     const amount=d.active===null?'—':d.active>0&&d.active<60?'&lt;1':Math.floor(d.active/60);
     return '<button data-record-day="'+i+'" aria-pressed="'+(i===selected)+'" aria-label="'+d.day+'，'+dayLine(d)+'">'+
       '<span>'+amount+'</span><span class="recordBar"><i style="height:'+Math.min(100,(d.active||0)*100/max)+'%"></i></span><span>'+label+'</span></button>';
   }).join('');
 }
 // Keep a large imported workbook from turning the first paint into
 // thousands of hidden buttons. Further groups are built only on request.
 function render(m,pages=[],state){
   function more(list,rowFor,noun,from=0,step=20){
     const end=Math.min(list.length,from+step);
     let text=list.slice(from,end).map(rowFor).join('');
     if(end<list.length){
       const id=pages.push(()=>more(list,rowFor,noun,end,step))-1;
       text+='<button class="link" data-record-more="'+id+'">再看 '+Math.min(step,list.length-end)+' '+noun+'</button>';
     }
     return text;
   }
   m.more=more;
   const {week,history,subjects,all}=m;
   const active=sum(week,'active'),paired=sum(week,'paired'),stay=sum(week,'stay');
   const total=sum(history,'active'),done=subjects.reduce((a,s)=>a+s.done,0),units=subjects.reduce((a,s)=>a+s.units.length,0);
   const old=history.some(d=>d.active===null||d.stay===null||d.paired<d.active);
   return '<h2>学习进度</h2><div class="recordPage">'+
     '<section aria-label="近七日学习趋势"><div class="recordLead"><div><small>近七日有效学习</small><strong>'+duration(active)+'</strong></div>'+
     '<div><small>'+(paired!==active?'已记录停留':'页面停留')+'</small><strong>'+duration(stay)+'</strong></div></div>'+
     (stay!==null&&paired!==active?'<small>停留只覆盖其中 '+duration(paired)+' 的学习时段。</small>':'')+
     '<div class="recordAxis"><small>每日有效学习 · 分钟</small><small>— 未记录</small></div>'+
     '<div class="recordChart">'+bars(week,6)+'</div>'+
     '<div id="recordDate" aria-live="polite">'+dayDetail(week[6])+'</div></section>'+
     '<details class="recordNote"><summary>时间是怎么算的？</summary><small>有效学习按读书、练习、复习和纸书实际计时统计，无法判断注意力。停留另计当天已开始学习后，页面在前台暂停的时间。切走最多续计 5 秒，菜单、模考和休眠不计。'+
     (old?'旧版缺失的计时和暂停记录无法补算。':'')+'</small></details>'+
     (m.mastery&&masteryAPI()?masteryAPI().render(m.mastery,more):'')+
     '<div data-record-start></div>'+(units?'<p>完成 '+ratio(done,units)+' 个单元'+(all.total?'　·　选择题首次独立答对 '+ratio(all.clean,all.total):'')+'</p>':'')+
     (all.written.total?'<p>'+writtenLine(all)+'</p><small>书面题按核对结果单列，不计入选择题正确率或掌握情况。</small>':'')+
     (all.retried?'<p>首次没独立做对的选择题里，有 '+all.retried+' 题重练过，最近一次独立答对 '+all.recovered+' 题。</p>':'')+
     (all.again?'<p>还有 '+all.again+' 题首次独立答对，跨日重练时没再独立做对。</p>':'')+
     (all.total>all.clean||all.again||all.written.total>all.written.right||all.pending?
       act('review','查看错因与重练记录','link recordReview'):'')+
     '<div class="progressTiles">'+subjects.map((s,i)=>track(s,i,state)).join('')+'</div>'+
     (units?'':'<div class="progressEmpty"><p>当前目录没有单元。</p>'+act('studio','添加或恢复课程','link')+'</div>')+
     '<details class="recordNote"><summary>哪些题算独立答对？</summary><small>只看当前目录的单元选择题。第一次提交就答对、未看答案、没标蒙才算。选「不会」也算一次首答。待核和首答不完整的题不判分。重练按每题最近一次有完整记录的结果统计，当天先错或蒙过再答对不算独立。重练不会改写首答，也不代表已掌握。'+
     (all.undated?'有 '+all.undated+' 道首答缺少可用日期，只计入累计结果。':'')+'整卷模考另计。</small></details>'+
     '<details class="recordArchive"><summary>全部历史　<small>累计学习 '+duration(total)+'</small></summary>'+
     '<small>保留当天的提交和重练次数，包括后来移出目录或设为待核的题。</small>'+
     (more(history,d=>d.last?row('switch:'+d.last.id,d.day+'　'+dayLine(d),'最后打开 · '+d.last.title):
       '<p>'+d.day+'　'+dayLine(d)+(d.moved?'<small>最后打开的版本不在当前目录</small>':'')+'</p>','天')||'<p>还没有学习记录。</p>')+'</details>'+
     '<div class="foot">'+act('close','返回学习','link')+'</div></div>';
 }
 function open(list,state,today,lookup,period){
   const model=collect(list,state,today,lookup),pages=[];
   show(render(model,pages,state));panel.classList.add('records');
   const body=panel.querySelector('.recordPage');
   const tiles=body.querySelector('.progressTiles');
   const paper=state.paperStudy&&StudySchedule.chain.catalog(StudySchedule.paperState(state.paperStudy));
   const paperNames=paper?[...new Set([...paper.books,...paper.ordinary].map(b=>b.subject))]:[];
   for(const [i,name] of paperNames.entries()){
     const books=paper.books.filter(b=>b.subject===name),plans=paper.ordinary.filter(b=>b.subject===name);
     const count=books.length?paper.total:plans.length,done=books.length?paper.done:plans.filter(p=>p.state==='done').length;
     const current=books.length?paper.current:plans.find(p=>p.state!=='done')?.title;
     tiles.insertAdjacentHTML('beforeend',subjectTile(name+' · 实体书',done,count,books.length?'项':'本',current||'已完成','data-paper-subject="'+i+'"'));
   }
   if(paperNames.length)body.querySelector('.progressEmpty')?.remove();
   const detail=document.createElement('section');
   detail.className='subjectPage';detail.hidden=true;
   const switches=document.createElement('nav');switches.className='recordTabs';switches.setAttribute('aria-label','记录范围');
   const areas=[['近七日',body.firstElementChild],['各科进度',body.querySelector('[data-record-start]')],['考点',body.querySelector('.mastery')],['历史',body.querySelector('.recordArchive')]].filter(([,node])=>node);
   if(typeof ClassReport!=='undefined'){
     const letter=document.createElement('section');letter.className='classLetter';
     body.prepend(letter);areas.unshift(['课后小结',letter]);
     ClassReport.mount(letter,list,state,today,lookup,period);
   }
   const sections=Array.from(body.children);
   const assignments=new Map();
   let group=0;
   for(const section of sections){
     const found=areas.findIndex(([,el])=>el===section);
     if(found>=0)group=found;
     assignments.set(section,group);
   }
   const pageCount=pages.length;
   body.append(detail);
   const select=index=>{
     detail.hidden=true;detail.replaceChildren();pages.length=pageCount;
     for(const [section,tab] of assignments){
       section.hidden=index!==tab||section.classList.contains('foot');
       if(tab===index&&section.classList.contains('recordArchive'))section.open=true;
     }
     [...switches.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(index===order[i])));
     body.scrollTop=0;
   };
   const progressIndex=areas.findIndex(([title])=>title==='各科进度');
   const order=areas.map((_,i)=>i).sort((a,b)=>Number(b===progressIndex)-Number(a===progressIndex));
   order.forEach(i=>{const title=areas[i][0];
     const button=document.createElement('button');button.textContent=title;
     button.onclick=()=>select(i);switches.append(button);
   });
   body.before(switches);select(['日报','周报','月报'].includes(period)?0:Math.max(0,progressIndex));
   const drill=tile=>{
     const offset=panel.scrollTop;
     for(const section of sections)section.hidden=true;
     const name=paperNames[tile.dataset.paperSubject];
     const shelf=name&&PaperSession.shelf(state.paperStudy,{subject:name});
     detail.innerHTML='<button class="link backToSubjects">‹　各科进度</button>'+
       (shelf?shelf.html:subjectPage(model.subjects[tile.dataset.subject],state,model.more));
     detail.hidden=false;
     if(shelf)shelf.bind(detail,route=>StudyDesk.paperOpen(route,()=>open(list,state,today,lookup,period)));
     const back=detail.querySelector('.backToSubjects');
     back.onclick=()=>{select(progressIndex);panel.scrollTop=offset;tile.focus({preventScroll:true})};
     panel.scrollTop=0;back.focus({preventScroll:true});
   };
   body.onclick=e=>{
     const tile=e.target.closest('.progressTile');
     if(tile)return drill(tile);
     const trigger=e.target.closest('[data-record-more]');
     if(!trigger)return;
     const page=pages[Number(trigger.dataset.recordMore)];
     if(!page)return;
     trigger.insertAdjacentHTML('afterend',page());
     const first=trigger.nextElementSibling;
     trigger.remove();
     (first?.querySelector('summary')||first)?.focus({preventScroll:true});
   };
   const buttons=panel.querySelectorAll('[data-record-day]');
   for(const b of buttons)b.onclick=()=>{
     for(const el of buttons)el.setAttribute('aria-pressed',String(el===b));
     panel.querySelector('#recordDate').innerHTML=dayDetail(model.week[Number(b.dataset.recordDay)]);
   };
 }
 return {collect,render,open,duration,firstResult,lastResult};
})();
if(typeof module!=='undefined')module.exports=Records;
