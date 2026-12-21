'use strict';
globalThis.PaperSession=(()=>{
 const S=StudySchedule,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const id=()=>Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16).padStart(8,'0')).join('');
 const btn=(k,label,style='')=>'<button type="button" class="'+style+'" data-ps="'+k+'">'+esc(label)+'</button>';
 const clock=n=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');
 // The same index is shown in the library, progress and plan. Mount a book's
 // task buttons on first expansion so a closed shelf costs no per-task DOM.
 function shelf(value,{subject='',words=[],state='',expand=false}={}){
   const empty={html:'',count:0,subjects:[],bind(){}};
   if(!value||!S.chain)return empty;
   const index=S.chain.catalog(S.paperState(value));
   const subjects=[...new Set([...index.books,...index.ordinary].map(b=>b.subject))];
   const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
   const match=s=>words.every(w=>norm(s).includes(w));
   const accept=(b,kind)=>(!subject||b.subject===subject)&&(!state||kind===state);
   const visible=new Map();
   const groups=new Map();
   for(const b of index.books){
     if(!accept(b,b.done===b.lines.length?'done':b.started?'reading':'new'))continue;
     const name=b.subject+' '+b.title+' 实体书';
     const lines=match(name)?b.lines:b.lines.filter(l=>match(name+' '+l.label+' '+l.day));
     if(!lines.length)continue;
     visible.set(b.id,lines);
     if(!groups.has(b.series))groups.set(b.series,[]);
     groups.get(b.series).push('<details class="bookEdition" data-book="'+b.id+'"><summary><span>'+esc(b.title)+'</span><small>'+b.done+' / '+b.lines.length+' 项</small></summary><div></div></details>');
   }
   const summaries=Array.from(groups,([name,list])=>name?
     '<details class="bookSeries" '+(words.length?'open':'')+'><summary>'+esc(name)+'</summary>'+list.join('')+'</details>':list.join('')).join('');
   const basic=index.ordinary.filter(b=>accept(b,b.state)&&match(b.subject+' '+b.title+' 实体书 '+b.detail+' '+b.titles.join(' ')));
   const total=index.total;
   const head=summaries?'<div class="bookOverview"><div><strong>英语 · 实体书</strong><small>'+index.done+' / '+total+' 项</small></div>'+
     '<progress aria-label="英语实体书完成进度" value="'+index.done+'" max="'+total+'"></progress>'+
     '<small>已完成 '+index.completedDays+' / '+index.days+' 天　剩余 '+(total-index.done)+' 项</small>'+
     (index.current?'<button class="bookContinue" data-paper-route="chain:'+index.day+'"><span>'+index.day+'　'+esc(index.current)+'</span><span aria-hidden="true">›</span></button>':'')+
     '<details class="bookTitles" '+(expand||subject||words.length||state?'open':'')+'><summary>课程目录 · '+visible.size+' 册</summary>'+summaries+'</details></div>':'';
   const other=basic.map(b=>'<button class="bookOrdinary" data-paper-route="plan:'+b.id+'"><strong>'+esc(S.paperLabel({subject:b.subject,name:b.title}))+'</strong><small>'+esc(b.detail)+'</small></button>').join('');
   function bind(parent,go){
     const root=parent.querySelector('.bookShelf');
     if(!root)return;
     for(const book of root.querySelectorAll('.bookEdition')){
       book.ontoggle=()=>{
         if(!book.open||book.lastElementChild.childElementCount)return;
         book.lastElementChild.innerHTML=visible.get(book.dataset.book).map(l=>
           '<button class="bookUnit" data-paper-route="chain:'+l.day+'" data-task="'+l.id+'"><span>'+esc(l.label)+'</span><small>'+
           l.day+' · '+(l.done?'已完成':l.current?'接着学':l.part?l.part+'/'+l.size+' 段':'未学习')+'</small></button>').join('');
       };
       if(words.length&&visible.size===1)book.open=true;
     }
     root.onclick=e=>{const route=e.target.closest('[data-paper-route]')?.dataset.paperRoute;if(route)go(route)};
   }
   return {subjects,count:visible.size+basic.length,html:head||other?'<div class="bookShelf">'+head+other+'</div>':'',bind};
 }
 function open(h,request=''){
   if(document.querySelector('.paperSession'))return;
   let data=S.paperState(h.value),busy=false,timer,view='',pending=false,focus='',turns=[],draft='',changed=false;
   const d=document.createElement('dialog');
   d.className='practiceRoom paperSession';d.setAttribute('aria-label','实体书陪学');
   d.innerHTML='<header>'+btn('home','计划')+'<b>实体书陪学</b>'+btn('exit','关闭')+'</header><div class="roomNotice" role="alert"></div><section class="roomBody"></section>';
   document.body.append(d);
   const $=s=>d.querySelector(s),body=$('.roomBody');
   const warn=text=>$('.roomNotice').textContent=text;
   const byId=i=>data.plans.find(x=>x.id===i);
   const forecast=()=>S.paperDays(data,S.today(),h.budget,h.limits||{},h.fixed||[],h.used||0,2,h.rules);
   function page(key,title,html){
     const shortcut=$('header [data-ps="seq-directory"]');
     if(shortcut)shortcut.remove();
     view=key;clearInterval(timer);clearInterval(displayTimer);$('header b').textContent=title;$('header button').hidden=key==='home';
     body.innerHTML=html;body.scrollTop=0;
   }
   async function save(edit){
     const next=structuredClone(data);edit(next);
     const clean=S.paperState(next);await h.save(clean,data);data=clean;changed=true;
   }
   const B=S.chain;
   // Use the monotonic clock between checkpoints. A suspended web view must
   // still detect a long wall-clock gap and ask for the actual reading time.
   let origin=Date.now()-performance.now();
   const clockNow=()=>{
     const steady=Math.round(origin+performance.now()),wall=Date.now();
     if(Math.abs(wall-steady)<1500)return steady;
     origin=wall-performance.now();return wall;
   };
   const options=()=>({rules:h.rules,fixed:h.fixed||[],limits:h.limits||{},base:B.today(),now:clockNow()});
   let displayTimer,shift='';
   let chosen=typeof request==='string'&&request.startsWith('chain:')?request.slice(6):'',preview=null,previewBase='',moved='';
   function dateLabel(day){
     const d=new Date(day+'T00:00:00Z');
     return d.getUTCFullYear()+' 年 '+(d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日　星期'+'日一二三四五六'[d.getUTCDay()];
   }
   function chainPage(message='',refocus=false){
     const c=data.chain,{base,fixed,limits}=options(),g=B.next(c);
     if(!S.valid(chosen))chosen=g&&g.date<base?g.date:base;
     if(g?.gap)chosen=g.date;
     const paused=B.suspended(g,h.rules,base);
     if(paused&&!message)message='已暂停排课，恢复后按原顺序继续。';
     const days=B.agenda(c,fixed,limits,null,h.rules,base),entry=days[chosen],group=c.blocks.find(b=>b.id===entry?.block);
     const current=!paused&&g&&g===group&&chosen===base&&g.date===base,live=current&&g.since;
     const task=current&&B.cursor(g),last=c.blocks.slice().reverse().find(b=>b.marks.length)?.marks.at(-1);
     const late=!paused&&g&&!g.waiting&&g.date<base;
     const nextDate=Object.keys(days).sort().find(d=>d>chosen&&!days[d].past);
     const outline=entry?entry.rows.map(r=>{
       const active=task?.id===r.id,undo=r.done&&!group.removed?.includes(r.id)&&last?.id===r.id&&last.day===chosen;
       const disabled=!!g?.gap||!(undo||active&&!entry.clash);
       const row=group.rows.find(x=>x.id===r.id);
       const multi=active&&row.parts.length>1;
       return '<div class="chainRow'+(active?' here':'')+'" data-plan="'+r.id+'"><label>'+
         '<input type="checkbox" data-check="'+r.id+'" '+(disabled?'disabled ':'')+(r.done?'checked ':'')+(active?'aria-current="step" ':'')+'>'+
         '<span>'+esc(r.name)+'</span></label>'+(multi?'<div class="chainPart"><span>当前 · '+esc(task.label)+'</span>'+(!entry.clash?btn('seq-part','完成这段'):'')+'</div>':'')+'</div>';
     }).join(''):'';
     const issue=late?B.schedule(c,base,options()):null;
     const recover=g?.gap?'<div class="chainWarning"><label>计时中断，期间实际学了几分钟？<input type="number" min="0" max="'+Math.min(480,Math.floor((g.gap.end-g.gap.at)/60000))+'" data-minutes></label><div>'+btn('seq-recover','补记时间')+btn('seq-ignore','不补记')+'</div></div>':'';
     const estimate=issue?.unknown?'<div class="chainWarning"><label>'+esc(B.blocked(issue))+'<input type="number" min="1" max="480" data-minutes></label>'+btn('seq-estimate','按剩余分钟重排')+'</div>':'';
     const warning=issue?.groups?B.blocked(issue):late?'还有 '+g.date+' 的英语没有完成。':
       entry?.clash?'与「'+entry.clash+'」冲突，请整段改期。':'';
     const backlog=c.blocks.filter(x=>x.waiting&&x.size).length;
     if(backlog)message+=(message?' ':'')+'原期限内还有 '+backlog+' 个完整时段待排，任务与进度已保留。';
     const empty=g?.waiting?'请调整可用时间后再排课。':!g&&c.blocks.some(b=>b.removed?.length)?'没有待学的英语任务。':nextDate?'下一次英语在 '+dateLabel(nextDate):g?'当天没有安排。':'本期英语已学完。';
     const nextLink=nextDate&&!entry&&!late?btn('seq-date:'+nextDate,'预览'):'';
     page('chain','英语 · 纸书','<div class="chainBody"><div class="chainDate"><h2>'+dateLabel(chosen)+'</h2>'+
       btn('seq-menu','更多')+'</div>'+
       (recover||estimate||(warning?'<div class="chainWarning" role="alert">'+esc(warning)+'<div>'+btn('seq-move','整段改期')+'</div></div>':''))+
       (entry?'<div class="chainRows">'+outline+'</div>':'<div class="chainEmpty">'+esc(empty)+nextLink+'</div>')+
       (current&&!entry.clash&&!g.gap?'<div class="chainControls"><span role="timer" class="chainClock" aria-label="本段已学时间"></span>'+btn(live?'seq-pause':'seq-start',live?'暂停':g.starts.length?'继续':'开始','primary')+'</div>':
        entry&&!entry.past&&!late&&g&&g.date!==chosen?btn('seq-date:'+g.date,'待学 · '+g.date):'')+
       '<div class="chainNotice" role="status" aria-live="polite">'+esc(message||shift)+'</div></div>');
     shift='';
     const tickLabel=()=>{
       const item=B.next(data.chain),timerLabel=$('.chainClock');
       if(!item||!timerLabel)return;
       const live=item.since?Math.max(0,clockNow()-item.since):0;
       timerLabel.textContent=clock(Math.floor((B.measured(item,B.cursor(item))+(live<=30000?live:0))/1000));
     };
     tickLabel();if(live)displayTimer=setInterval(tickLabel,500);
     $('header button').hidden=true;
     $('header b').insertAdjacentHTML('afterend',btn('seq-directory','目录与进度'));
     if(refocus)($('input[aria-current]')||$('[data-ps="seq-menu"]'))?.focus({preventScroll:true});
     if(live)timer=setInterval(()=>run(async()=>{
       const day=B.today();
       await save(x=>B.act(x,'tick',options()));
       if(day!==chosen||!B.next(data.chain)?.since){chosen=day;await refreshDay();chainPage()}
     }),15000);
   }
   async function refreshDay(){
     if(!data.chain)return;
     const r=B.rollover(data,B.today(),h.fixed,h.limits,h.rules);
     if(r?.updated){await save(x=>{x.chain=r.updated.chain});shift='已顺延 '+r.result.moved+' 个时段，可在更多里撤回。'}
   }
   let selection=new Set(),trash=false;
   const available=()=>B.selections(data,trash);
   function selectBooks(recycled=false,keep=false){
     trash=recycled;
     if(!keep)selection.clear();
     const groups=available();
     const controls='<div class="selectFoot">'+btn('seq-directory','取消')+
       '<span aria-live="polite" role="status"></span>'+btn('seq-review',trash?'恢复':'删除',trash?'':'danger')+'</div>';
     const rows=groups.map(({book,rows},i)=>{
       const free=rows.filter(r=>!r.locked);
       return '<article class="bookChoice" data-collection="'+i+'">'+
         '<div><label><input type="checkbox" data-volume="'+i+'" aria-label="整本选择 '+esc(book)+'" '+(free.length?'':'disabled')+'><span>'+esc(book)+'</span></label>'+
         (free.length?'<button type="button" aria-expanded="false" data-unfold="'+i+'" aria-label="展开 '+esc(book)+' 的任务">'+rows.length+' 项　⌄</button>':'<small>请先结束陪学</small>')+
         '</div><section hidden></section></article>';
     }).join('');
     page('select',trash?'恢复任务':'选择书或任务','<div class="selectBooks">'+controls+rows+'</div>');
     const sync=()=>{
       body.querySelectorAll('[data-volume]').forEach(el=>{
         const rows=groups[+el.dataset.volume].rows.filter(r=>!r.locked);
         const count=rows.filter(r=>selection.has(r.id)).length;
         el.checked=!!count&&count===rows.length;
         el.indeterminate=!!count&&!el.checked;
       });
       for(const el of body.querySelectorAll('[data-select-plan]'))el.checked=selection.has(el.dataset.selectPlan);
       body.querySelector('.selectFoot span').textContent='已选 '+selection.size+' 项';
       $('[data-ps="seq-review"]').disabled=!selection.size;
     };
     body.querySelector('.selectBooks').onchange=e=>{
       const el=e.target;
       const set=id=>el.checked?selection.add(id):selection.delete(id);
       if(el.dataset.volume!=null)groups[+el.dataset.volume].rows.filter(r=>!r.locked).forEach(r=>set(r.id));
       if(el.dataset.selectPlan)set(el.dataset.selectPlan);
       sync();
     };
     for(const toggle of body.querySelectorAll('[data-unfold]'))toggle.onclick=()=>{
       const box=toggle.closest('article').querySelector('section'),group=groups[+toggle.dataset.unfold];
       box.hidden=!box.hidden;
       if(!box.hidden&&!box.childElementCount)box.innerHTML=group.rows.map(r=>
         '<label><input type="checkbox" data-select-plan="'+r.id+'" '+(r.locked?'disabled':'')+'><span>'+esc(r.title)+
         '<small>'+r.day+(r.locked?' · 陪学中，暂不可选':'')+(r.done?' · 已完成':r.started?' · 已学一部分':'')+'</small></span></label>').join('');
       toggle.setAttribute('aria-expanded',String(!box.hidden));
       toggle.setAttribute('aria-label',(box.hidden?'展开 ':'收起 ')+group.book+' 的任务');
       toggle.textContent=group.rows.length+' 项　'+(box.hidden?'⌄':'⌃');
       sync();
     };
     sync();
     $('[data-ps="seq-directory"]').focus({preventScroll:true});
   }
   function reviewBooks(){
     if(!selection.size)return;
     const groups=available().map(g=>({...g,rows:g.rows.filter(r=>selection.has(r.id))})).filter(g=>g.rows.length);
     const rows=groups.flatMap(g=>g.rows),dates=rows.map(x=>x.day).sort();
     const pending=rows.filter(r=>!r.done),verb=trash?'恢复':'删除';
     const range=rows.some(r=>r.recurring)?'含每周重复的计划':dates[0]===dates.at(-1)?dates[0]:dates[0]+' 至 '+dates.at(-1);
     page('reviewBooks','核对选择','<div class="bookReview"><h2>'+verb+' '+selection.size+' 项？</h2>'+
       '<p>'+range+' · 其中 '+pending.length+' 项未完成</p>'+
       groups.map(g=>'<div><span>'+esc(g.book)+'</span><small>'+g.rows.length+' 项</small></div>').join('')+
       '<p>'+(trash?'恢复到原位置。若与后续进度冲突，会保留现有安排。':'保留已学记录。可从「已删除」恢复，已学过后续内容时可能无法恢复原顺序。')+'</p>'+
       '<nav>'+btn('seq-revise','返回修改')+btn('seq-directory','取消')+btn('seq-commit','确认'+verb,trash?'primary':'danger')+'</nav></div>');
     $('[data-ps="seq-revise"]').focus({preventScroll:true});
   }
   function directory(message=''){
     const section=shelf(data,{expand:true});
     const removed=B.selections(data,true).reduce((n,g)=>n+g.rows.length,0);
     page('catalog','课程目录与进度','<nav class="bookManage">'+(removed?btn('seq-recycle','已删除 · '+removed):'')+
       (section.count?btn('seq-select','选择'):'')+'</nav>'+(message?'<p role="status">'+esc(message)+'</p>':'')+
       (section.html||'<p>目录里暂时没有实体书。</p>'));
     section.bind(body,route=>run(()=>navigate(route)));
   }
   function navigate(route){
     if(route.startsWith('chain:')){chosen=route.slice(6);return chainPage()}
     if(route.startsWith('plan:')){
       const plan=byId(route.slice(5));
       if(plan?.outline?.length)return outlinePage(plan);
       manage();
       const item=body.querySelector('[data-paper-plan="'+route.slice(5)+'"]');
       item?.focus();item?.scrollIntoView({block:'center'});
     }
   }
   function chainOptions(){
     const c=data.chain,active=B.next(c),seen=c.blocks.find(x=>x.date===chosen&&x.size);
     const dates=Object.keys(B.agenda(c,h.fixed,h.limits,null,h.rules)).sort(),prev=dates.filter(d=>d<chosen).pop(),next=dates.find(d=>d>chosen);
     const used=seen?Math.floor(seen.elapsed/60000):0,win=B.windowFor(chosen,c.weekends,c);
     page('chainOptions','更多','<div class="chainOptions"><h2>查看日期</h2><input aria-label="查看日期" type="date" value="'+chosen+'"><nav>'+
       (prev?btn('seq-date:'+prev,'上一学习日'):'')+btn('seq-date:'+B.today(),'今天')+(next?btn('seq-date:'+next,'下一学习日'):'')+'</nav>'+
       (seen?'<p>'+esc(seen.original)+' 原定 · '+win.at+'–'+win.end+'<br>已用 '+used+' 分钟</p>':'')+
       '<nav>'+(h.pauses?btn('pauses','暂停与恢复'):'')+(active?btn('seq-move','整段改期'):'')+(c.undo.length?btn('seq-back','撤回上次改期'):'')+
       (active&&active.date===chosen&&chosen===B.today()&&!active.gap&&new Set(B.pending(active).map(p=>p.id)).size>1?btn('seq-later','补记后续项'):'')+
       (c.blocks.some(g=>g.marks.length)?btn('seq-undo','撤销上一段'):'')+btn('seq-manage','管理实体书计划')+'</nav></div>');
     $('input').onchange=e=>{if(S.valid(e.target.value)){chosen=e.target.value;chainPage()}};
   }
   function showMove(extra=false){
     const c=data.chain,g=B.next(c),target=c.blocks.find(b=>b.date===chosen&&b.size>b.marks.length)||g;
     if(!target)return chainPage();
     const late=g.date<B.today();
     moved=late?'':target.id;
     preview=B.schedule(c,B.today(),{...options(),move:moved,weekends:extra||c.weekends});
     previewBase=JSON.stringify([c.head,g.head,B.today(),h.fixed,h.limits]);
     const dest=preview.dates[c.blocks.indexOf(late?g:target)];
     page('chainMove','整段改期','<div class="chainOptions"><h2>'+(preview.groups?'还需要连续时段':'确认新日期')+'</h2><p>'+
       (preview.groups?esc(B.blocked(preview)):esc((late?g:target).date+' → '+dest+'，共调整 '+preview.moved+' 段，最后一天是 '+preview.dates.filter((_,i)=>c.blocks[i].size).at(-1)+'。'))+
       '</p>'+(preview.groups?'<details><summary>查看待排任务</summary>'+preview.waiting.map(r=>'<p>'+r.day+' · '+esc(r.book+' · '+r.label)+'</p>').join('')+'</details>':'')+
       (extra&&!c.weekends?(c.windows?'<p>启用 2028 年 1 月 1 日 15:00–19:00。此后不再延期。</p>':'<p>仅在补课需要时启用 2028 年 1 月的周六、周日 15:00–18:00。</p>'):'')+
       '<nav>'+btn('home','取消')+(preview.groups?(!preview.weekends?btn('seq-extra',c.windows?'试排 1 月 1 日':'试排 1 月备用周末'):''):
         btn('seq-apply',extra&&!c.weekends?'确认启用并改期':'确认改期','primary'))+'</nav></div>');
   }
   async function sequence(k,v){
     if(k==='seq-later'){
       const g=B.next(data.chain),current=B.cursor(g);
       const rows=g.rows.filter(r=>r.id!==current.id&&B.pending(g).some(p=>p.id===r.id));
       return page('later','补记后续项','<div class="chainOptions"><p>选一项已在纸上完成的内容。保留当前学习位置，不增加计时。</p>'+
         rows.map(r=>btn('seq-record:'+r.id,B.label(r))).join('')+'</div>');
     }
     if(k==='seq-recover'||k==='seq-ignore'||k==='seq-estimate'){
       const field=$('[data-minutes]');
       if(k!=='seq-ignore'&&(!field.value||!field.reportValidity()))return field.focus();
       const minutes=k==='seq-ignore'?0:field.valueAsNumber;
       await save(n=>B.act(n,k==='seq-estimate'?'estimate':'recover',{...options(),minutes}));
       await refreshDay();chosen='';return chainPage();
     }
     if(k==='seq-directory'){await pause();return directory()}
     if(k==='seq-select'||k==='seq-recycle')return selectBooks(k==='seq-recycle');
     if(k==='seq-revise')return selectBooks(trash,true);
     if(k==='seq-review')return reviewBooks();
     if(k==='seq-commit'&&view==='reviewBooks'&&selection.size){
       const count=selection.size;
       await save(n=>Object.assign(n,B.changeSelection(n,selection,trash)));
       selection.clear();chosen='';
       return directory('已'+(trash?'恢复':'删除')+' '+count+' 项。');
     }
     if(k==='seq-menu'){await pause();return chainOptions()}
     if(k==='seq-date'){chosen=v;return chainPage()}
     if(k==='seq-manage')return manage();
     if(k==='seq-move'||k==='seq-extra'){await pause();return showMove(k==='seq-extra')}
     if(k==='seq-apply'){
       if(!preview||preview.groups||previewBase!==JSON.stringify([data.chain.head,B.next(data.chain)?.head,B.today(),h.fixed,h.limits]))return chainPage('课表已变更，请再核对一次。');
       const day=preview.dates[data.chain.blocks.findIndex(x=>x.id===(moved||B.next(data.chain).id))];
       await save(x=>B.rearrange(x.chain,preview));
       chosen=day;return chainPage('已整段改期。可以在更多里撤回。');
     }
     if(k==='seq-back'){await save(x=>B.rollback(x.chain));chosen='';return chainPage('已撤回改期。')}
     const op=k.slice(4),before=B.next(data.chain),row=v||undefined;
     await save(x=>B.act(x,op,{...options(),row,block:op==='undo'?undefined:before?.id}));
     const after=B.next(data.chain),finished=op!=='undo'&&before?.id!==after?.id;
     if(op==='undo')chosen=after.date;
     chainPage(after?.gap?'':finished?'当天已完成。':op==='record'?'已补记，学习位置未变。':op==='pause'?'已暂停。':op==='undo'?'已撤销。':op==='start'?'':B.cursor(after)?.label||'',op==='row'||op==='part');
   }
   function home(msg=''){
     if(data.chain)return chainPage(msg);
     manage(msg);
   }
   function manage(msg=''){
     const {days,missed}=forecast(),now=S.today();
     const attached=data.chain&&B.ids(data.chain);
     const rows=data.plans.filter(p=>!p.removed&&!attached?.has(p.id)).map(p=>{
       const live=data.active?.plan===p.id,upcoming=Object.keys(days).sort().filter(k=>k>=now&&days[k].some(x=>x.plan===p.id&&!x.past));
       const due=upcoming[0]===now,done=data.logs.some(l=>l.day===now&&l.plan===p.id);
       const held=S.holds(S.paperReady(p,h.rules),now);
       const text=live?'陪学未结束':p.paused||held?'已暂停':done?'今天已完成':due?'请拿出实体书':upcoming.length?'下次 '+upcoming[0]:p.once?(p.start<now?'本次已结束':p.start>now?'将在开始日安排':'今天可用时间不足'):'本周没有空余时段';
       const missing=missed.find(x=>x.plan===p.id);
       const next=upcoming.slice(0,p.days).map(x=>x.slice(5).replace('-','/')).join('、');
       return '<article tabindex="-1" data-paper-plan="'+p.id+'"><strong>'+esc(S.paperLabel(p))+'</strong><small>'+(p.once?'仅 '+p.start:'每周 '+p.days+' 天')+' · 每次 '+p.minutes+' 分钟</small><p>'+text+'</p>'+
         (next?'<small>预计 '+next+'</small>':'')+(missing?'<small>本周还差 '+missing.count+' 天排不下，可改时长或增加可用时间。</small>':'')+
         (p.outline?.length?btn('outline:'+p.id,'课程目录 · '+p.outline.filter(l=>l.done).length+' / '+p.outline.length+' 节'):'')+
         '<nav>'+(live||!done&&!held&&!p.paused&&(!p.once||due)?btn('study:'+p.id,live?'继续陪学':due||p.once?'开始陪学':'提前学','primary'):'')+
         (due&&!live&&!p.once?btn('skip:'+p.id,'今天跳过'):'')+(p.skip.includes(now)?btn('unskip:'+p.id,'撤销跳过'):'')+
         (live?'':btn('edit:'+p.id,'编辑')+(held?'':btn('toggle:'+p.id,p.paused?'恢复排课':'暂停排课')))+btn('erase:'+p.id,'删除','danger')+'</nav></article>';
     }).join('');
     page(data.chain?'manage':'home','实体书计划','<div class="roomRow"><div><h2>我的实体书</h2></div>'+btn('add','添加计划','primary')+'</div>'+
       (msg?'<p role="status">'+esc(msg)+'</p>':'')+(data.plans.length&&h.pauses?btn('pauses','暂停与恢复'):'')+(data.plans.length?btn('seq-directory','课程目录与进度'):'')+(data.chain?btn('home','英语纸书清单'):h.chooseBlocks?btn('seq-link','关联纸书课表'):'')+rows+
       (data.logs.length?'<h3>学习记录</h3>'+data.logs.map(l=>'<div class="roomRow"><div>'+esc(S.paperLabel(l))+'<small>'+l.day+' · '+clock(l.seconds)+'</small><p>'+esc(l.note)+'</p></div>'+(l.block?btn('seq-date:'+l.day,'查看清单'):btn('forget:'+l.id,'删除记录','danger'))+'</div>').join(''):''));
   }
   function outlinePage(plan){
     const done=plan.outline.filter(l=>l.done).length;
     page('outline','课程目录','<div class="chainBody"><h2>'+esc(S.paperLabel(plan))+'</h2><p role="status">已完成 '+done+' / '+plan.outline.length+' 节</p>'+
       '<div class="chainRows">'+S.outlineRows(plan,h.rules).map((row,i)=>'<div class="chainRow"><label><input type="checkbox" data-outline="'+i+'" '+(row.done?'checked':'')+'><span>'+esc(row.title)+(S.holds(row.until,S.today())?' · 已暂停':'')+'</span></label></div>').join('')+'</div>'+
       '<nav>'+btn('manage','管理计划')+'</nav></div>');
     for(const el of body.querySelectorAll('input[data-outline]')){
       el.onchange=()=>{
         const i=Number(el.dataset.outline),state=el.checked;el.checked=!state;
         run(async()=>{
           await save(n=>{n.plans.find(p=>p.id===plan.id).outline[i].done=state});
           el.checked=state;
           const count=byId(plan.id).outline.filter(l=>l.done).length;
           body.querySelector('[role=status]').textContent='已完成 '+count+' / '+plan.outline.length+' 节';
         });
       };
     }
   }
   function editor(item={}){
     const old=item.id,subject=item.subject??item.name??'';
     page('edit',old?'编辑实体书计划':'添加实体书计划','<h2>这次用哪本书？</h2><small>只在日历里安排时间，不创建电子课程。</small><form class="paperForm">'+
       '<label>科目或活动<input required maxlength="50" name="subject" placeholder="自定义，例如 物理、素描" value="'+esc(subject)+'"></label>'+
       '<label>任务名称（选填）<input maxlength="50" name="title" placeholder="例如 习题册、读原著" value="'+esc(subject===item.name?'':item.name)+'"></label>'+
       '<label>频率<select name="repeat"><option value="week">每周重复</option><option value="once" '+(item.once?'selected':'')+'>只学一次</option></select></label>'+
       '<div class="roomFields"><label>每周学几天<input required name="days" type="number" min="1" max="7" value="'+esc(item.days??3)+'"></label>'+
       '<label>每次多少分钟<input required name="minutes" type="number" min="1" max="480" value="'+esc(item.minutes??30)+'"></label></div>'+
       '<label>开始日期<input required name="start" type="date" '+(!old?'min="'+S.today()+'"':'')+' value="'+esc(item.start||S.today())+'"></label>'+
       '<details class="paperOutline" '+(item.outline?'open':'')+'><summary>课程目录（选填）</summary><label>每行一节，可粘贴书目<textarea name="outline" rows="5" maxlength="60500" placeholder="第 1 章　运动的描述">'+esc((item.outline||[]).map(r=>r.title).join('\n'))+'</textarea></label><small>在目录里手动勾选。保留原名的章节会保留进度。</small></details>'+
       '<p class="paperPreview" role="status"></p><nav>'+btn('home','取消')+'<button class="primary" type="submit">保存计划</button></nav></form>');
     const f=$('form'),x=f.elements,uid=old||id();
     const read=()=>({id:uid,subject:x.subject.value.trim(),name:x.title.value.trim()||x.subject.value.trim(),days:x.repeat.value==='once'?1:+x.days.value,minutes:+x.minutes.value,start:x.start.value,once:x.repeat.value==='once',paused:item.paused||false,skip:item.skip||[]});
     const update=()=>{
       const p=read();
       x.days.disabled=p.once;x.days.parentElement.hidden=p.once;
       const msg=$('.paperPreview');msg.textContent='';
       if(!p.subject||!f.checkValidity())return;
       const projected=S.paperDays({...data,plans:[...data.plans.filter(y=>y.id!==uid),p]},S.today(),h.budget,h.limits||{},h.fixed||[],h.used||0,2,h.rules);
       const dates=Object.keys(projected.days).sort().filter(k=>projected.days[k].some(l=>l.plan===uid&&!l.past));
       msg.textContent=(p.once?'本次 ':'每周 ')+p.days*p.minutes+' 分钟。'+(dates.length?'预计 '+dates.slice(0,p.days).map(d=>d.slice(5).replace('-','/')).join('、'):'近期暂无可用时段。')+(projected.missed.some(x=>x.plan===uid)?' 本周排不下全部次数。':'');
     };
     f.oninput=e=>{
       if(e.target===x.outline){f.querySelector('[name=removeDone]')?.closest('label').remove();return}
       update();
     };update();
     f.onsubmit=ev=>{ev.preventDefault();run(async()=>{
       const p=read();
       if(item.savedSeconds)p.savedSeconds=Math.min(p.minutes*60,item.savedSeconds);
       if(!p.subject)return warn('请填写科目或活动。');
       if(data.plans.some(x=>!x.removed&&x.id!==uid&&x.name===p.name&&x.subject===p.subject&&(!x.once&&!p.once||x.start===p.start)))return warn('已有同名计划，可以编辑原计划或换一个任务名。');
       const titles=x.outline.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
       if(titles.length>500||titles.some(t=>t.length>120))return warn('目录最多 500 节，每节标题最多 120 字。');
       const previous=(item.outline||[]).slice();
       if(titles.length)p.outline=titles.map(title=>{
         const i=previous.findIndex(r=>r.title===title);
         return i<0?{title,done:false}:previous.splice(i,1)[0];
       });
       if(previous.some(r=>r.done)&&!f.querySelector('[name=removeDone]:checked')){
         if(!f.querySelector('[name=removeDone]'))f.querySelector('nav').insertAdjacentHTML('beforebegin','<label><input type="checkbox" name="removeDone">确认移除改名或删除章节的勾选记录</label>');
         return warn('修改涉及已完成章节，请先核对目录。');
       }
       await save(n=>{if(old)n.plans[n.plans.findIndex(y=>y.id===uid)]=p;else n.plans.push(p)});
       manage('已保存，日历已更新。');
     })};
   }
   async function pause(){
     if(data.chain&&B.next(data.chain)?.since)await save(n=>B.act(n,'pause',options()));
     if(data.active?.since)await save(n=>{n.active.elapsed=S.paperSeconds(n.active);n.active.since=0});
   }
   function study(p){
     if(!p)return home();
     if(p.paused||S.holds(S.paperReady(p,h.rules),S.today()))return home('这本书已暂停排课。');
     if(data.active&&data.active.plan!==p.id)return home('请先结束「'+S.paperLabel(byId(data.active.plan))+'」的计时。');
     if(h.handoff){clearInterval(timer);d.close();d.remove();return h.handoff(p.id)}
     if(focus!==p.id){focus=p.id;turns=[];draft=''}
     const a=data.active;
     const recent=data.logs.find(x=>x.plan===p.id&&x.note);
     page('study','Lumo 陪学','<div class="paperFocus">'+mascot(Number.isInteger(h.look)&&h.look>=0&&h.look<costumes.length?h.look:5)+'<h2>'+esc(S.paperLabel(p))+'</h2><p class="paperPrompt">请拿出实体书，准备好再开始。</p>'+
        (recent?'<small>上次学到 '+esc(recent.note)+'</small>':'')+
        '<strong class="paperClock" role="timer"></strong><progress max="'+p.minutes*60+'"></progress><nav>'+
        btn('tick',a?.since?'暂停':a?'继续':'开始计时','primary')+btn('finish','结束并记录')+'</nav></div>'+
       '<div class="paperChat" aria-live="polite"></div><form class="paperAsk"><input aria-label="问 Lumo" placeholder="输入书上的问题，问 Lumo" maxlength="1200" required><button type="submit" class="primary">发送</button></form>'+
       '<small>'+esc(h.service?'发送时会把科目、任务名和本次问答交给 '+h.service+'，按已配置的服务计费。':'未开启文字模型。可以先离线计时、记录页码，连接模型后再提问。')+'</small>');
     const input=$('input');input.value=draft;input.oninput=()=>draft=input.value;
     $('form').onsubmit=ev=>{ev.preventDefault();ask(p,input)};
     chat();refresh();timer=setInterval(refresh,500);
   }
   function refresh(){
     const a=data.active,p=byId(focus),left=a?a.goal-S.paperSeconds(a):p.minutes*60;
     $('.paperClock').textContent=clock(left);$('progress').value=p.minutes*60-left;
     $('[data-ps=tick]').disabled=left===0;
     $('.paperPrompt').textContent=!left?'时间到了，记一下读到哪儿吧。':a?.since?'专心看书，遇到问题随时问我。':a?'已暂停，准备好再继续。':'请拿出实体书，准备好再开始。';
   }
   function chat(){
     if(view!=='study')return;
     $('.paperChat').innerHTML=turns.map(t=>'<p><b>'+esc(t.question)+'</b></p><p>'+esc(t.reply)+'</p>').join('')+(pending?'<small>Lumo 正在想…</small>':'');
     $('form button').disabled=pending;
   }
   async function ask(p,input){
     const q=input.value.trim();if(!q||pending)return;
     if(!h.service)return warn('请先在模型设置中开启文字答疑。');
     pending=true;chat();warn('');
     try{
       const reply=await h.ask({subject:p.subject,title:p.name,question:q,history:turns.slice(-3)});
       if(!reply?.trim())throw Error('没有收到回答，请重试。');
       if(focus!==p.id||!d.open)return;
       turns.push({question:q,reply});turns=turns.slice(-10);
       if(draft.trim()===q){draft='';if(view==='study')$('input').value=''}
     }catch{if(focus===p.id)warn('没能完成答疑，问题已保留。请检查网络和文字模型设置。')}
     finally{pending=false;chat();if(view==='study')$('form').scrollIntoView({block:'nearest'})}
   }
   async function press(op){
     const [k,v]=op.split(':'),p=byId(v||focus);
     if(k==='pauses'&&h.pauses){await pause();clearInterval(timer);d.close();d.remove();return h.pauses()}
     if(k==='seq-link'){
       const source=await h.chooseBlocks();if(!source)return;
       await save(n=>Object.assign(n,B.attach(n,source)));await refreshDay();return home();
     }
     if(k.startsWith('seq-'))return sequence(k,v);
     if(k==='home'||k==='exit'){
       await pause();
       if(k==='home')return home();
       clearInterval(timer);d.close();d.remove();h.close(changed);return;
     }
     if(k==='manage')return manage();
     if(k==='outline')return outlinePage(p);
     if(k==='add')return editor();
     if(k==='edit')return editor(p);
     if(k==='study'&&data.chain&&B.ids(data.chain).has(v))return chainPage();
     if(k==='study')return study(p);
     if(k==='tick'){
       if(data.active?.since)await pause();
       else await save(n=>{
         n.active??={plan:p.id,day:S.today(),goal:p.minutes*60,elapsed:p.savedSeconds||0,since:0};
         delete n.plans.find(x=>x.id===p.id).savedSeconds;
         n.active.since=Date.now();
       });
       $('[data-ps=tick]').textContent=data.active.since?'暂停':'继续';refresh();return;
     }
     if(k==='finish'){
       await pause();
       const n=data.active?.elapsed||0;
       page('finish','记录学习','<h2>'+esc(S.paperLabel(p))+'</h2><small>本次计时 '+clock(n)+'。可按实际学习时间修改，保存后计为一次。</small><form class="paperForm"><label>实际分钟<input required name="minutes" type="number" min="1" max="480" value="'+(n?Math.ceil(n/60):'')+'"></label><label>读到哪里了？（选填）<textarea maxlength="500" placeholder="例如 第 32 页，第 4 题"></textarea></label><nav>'+btn('study:'+p.id,'返回陪学')+'<button type="submit" class="primary">保存记录</button></nav></form>');
       $('form').onsubmit=ev=>{ev.preventDefault();run(async()=>{
          const seconds=+$('input').value===Math.ceil(n/60)?n:+$('input').value*60;
          const log={plan:p.id,id:id(),day:data.active?.day||S.today(),name:p.name,subject:p.subject,seconds,note:$('textarea').value.trim()};
          await save(x=>{x.logs.unshift(log);x.active=null});focus='';turns=[];draft='';
          home('已记下本次学习。');
       })};return;
     }
     if(k==='erase'||k==='forget'){
       const plan=k==='erase',l=plan?p:data.logs.find(x=>x.id===v);
       page('confirm',plan?'删除计划？':'删除记录？','<h2>'+esc(S.paperLabel(l))+'</h2><p>'+(plan?'停止今后的排课。保留过去的学习记录，可从「已删除」恢复。'+(data.active?.plan===v?'尚未保存的本次计时也会清除。':''):l.day+' · '+clock(l.seconds)+'。只移除这一次和对应笔记，日历会重新计算。')+'</p><nav>'+btn('home','取消')+btn((plan?'drop:':'unlog:')+v,'确认删除','danger')+'</nav>');return;
     }
     if(k==='log')return home();
     await save(x=>{
       const item=x.plans.find(y=>y.id===v);
       if(k==='drop'){item.removed=true;if(x.active?.plan===v)x.active=null}
       if(k==='unlog')x.logs=x.logs.filter(y=>y.id!==v);
       if(k==='toggle')item.paused=!item.paused;
       if(k==='skip')item.skip.push(S.today());
       if(k==='unskip')item.skip=item.skip.filter(day=>day!==S.today());
     });manage();
   }
   async function run(fn){
     if(busy||!d.open)return;busy=true;warn('');d.setAttribute('aria-busy','true');
     try{await fn()}catch(err){
       if(view==='chain')chainPage();
       warn(err?.message&&/[\u4e00-\u9fa5]/.test(err.message)?err.message:'保存未成功，原记录保留。请检查本机空间后重试。')
     }
     finally{busy=false;d.removeAttribute('aria-busy')}
   }
   d.onkeydown=e=>e.stopPropagation();
   d.oncancel=e=>{e.preventDefault();run(()=>press(view==='home'||view==='chain'?'exit':'home'))};
   d.onchange=e=>{
     const el=e.target;
     if(!el.dataset.check)return;
     const op=el.checked?'row':'undo';el.checked=!el.checked;
     run(()=>sequence('seq-'+op,el.dataset.check));
   };
   const hide=()=>{
     if(!data.chain)return;
     if(document.hidden&&B.next(data.chain)?.since)run(async()=>{await pause();chainPage()});
     else if(!document.hidden&&view==='chain')run(async()=>{
       const prior=B.next(data.chain)?.date;
       await refreshDay();
       if(prior!==B.next(data.chain)?.date||prior<B.today()){chosen='';chainPage()}
     });
   };
   document.addEventListener('visibilitychange',hide);
   d.addEventListener('close',()=>{clearInterval(timer);clearInterval(displayTimer);document.removeEventListener('visibilitychange',hide)},{once:true});
   d.onclick=e=>{e.stopPropagation();const k=e.target.closest('[data-ps]')?.dataset.ps;if(k)run(()=>press(k))};
   d.showModal();
   if(typeof request==='string'&&request.startsWith('plan:'))navigate(request);
   else if(data.chain&&typeof request==='string'&&!['add'].includes(request)&&!request.startsWith('study:')){
     home();
     run(async()=>{await refreshDay();if(!request.startsWith('chain:'))chosen='';if(request==='chain-start'&&!B.next(data.chain)?.waiting&&!B.suspended(B.next(data.chain),h.rules,B.today())&&!B.next(data.chain)?.gap&&B.next(data.chain)?.date===B.today())return sequence('seq-start');chainPage()});
   }
   else if(typeof request==='object')editor(request);
   else if(request.startsWith('study:'))study(byId(request.slice(6)));
   else if(request==='add'||!data.plans.length&&!data.logs.length)editor();
   else home();
 }
 function reminder(value,budget,limits,fixed,used=0,rules){
   if(!value)return '';
   const day=S.today(),data=S.paperState(value);
   if(data.chain){
     const {entry,late,priority}=S.chain.status(data,S.chain.today(),fixed,limits,Date.now(),rules);
     if(late||entry&&!entry.past)return '<button type="button" class="paperDue" data-paper="'+(priority&&!entry?.clash?'chain-start':'chain')+'">'+(late?'英语 · 待补排':entry.clash?'英语 · 时间冲突':(entry.active?'继续':'英语 · 纸书')+' · '+entry.rows.filter(r=>!r.done).map(r=>esc(r.name)).join('、'))+'</button>';
   }
   const a=data.active,p=a&&data.plans.find(p=>p.id===a.plan);
   const row=p?{name:S.paperLabel(p),plan:p.id,minutes:p.minutes}:S.paperDays(data,day,budget,limits||{},S.fixedRows(fixed),used,1,rules).days[day]?.find(x=>!x.past&&!x.block);
   if(!row)return '';
   return '<button type="button" class="paperDue" data-paper="study:'+row.plan+'">'+(p?'继续陪学':'请拿出实体书')+' · '+esc(row.name)+' · '+row.minutes+' 分钟 ›</button>';
 }
 return {open,reminder,shelf};
})();
