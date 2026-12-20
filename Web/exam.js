'use strict';
// The importer never runs scripts from papers. A stable file digest binds an attempt to its exact source.
const Exam=(()=>{
  const MB=1048576;
  const requireValue=(ok,msg)=>{if(!ok)throw Error(msg);};
  const text=x=>typeof x==='string'&&x.trim().length>0;
  const safeId=s=>text(s)&&/^[A-Za-z0-9_-]{1,128}$/.test(s)&&!Object.hasOwn(Object.prototype,s);
  const points=n=>Number.isFinite(n)&&n>0&&n<=10000&&Math.round(n*100)/100===n;
  const cents=n=>Math.round(n*100);
  function png(data,label){
    const message=label+' 的 PNG 图片不完整或超出尺寸限制。';
    requireValue(text(data)&&data.length>=48&&data.length<=10*MB&&data.startsWith('iVBORw0KGgo')&&
      data.length%4===0&&!/[^A-Za-z0-9+/=]/.test(data),message);
    const {w,h}=dimensions(data);
    requireValue(w&&h&&w<=8192&&h<=8192&&w*h<=24e6,message);
    return w*h;
  }
  function dimensions(data){
    const header=atob(data.slice(0,32));
    const bytes=new DataView(Uint8Array.from(header,c=>c.charCodeAt(0)).buffer);
    const w=bytes.getUint32(16),h=bytes.getUint32(20);
    requireValue(header.slice(12,16)==='IHDR','图片头损坏。');
    return {w,h};
  }
  function parse(file){
    requireValue(file&&safeId(file.id)&&text(file.raw),'没有可读的本地试卷。');
    requireValue(file.raw.length<=48*MB&&new TextEncoder().encode(file.raw).length<=48*MB,'试卷不能超过 48 MB。');
    let p;
    try{p=JSON.parse(file.raw.replace(/^\uFEFF/,''));}catch{throw Error('请检查试卷文件的 JSON 格式。');}
    requireValue(p?.version===1&&[p.subject,p.title,p.source].every(text),'缺少科目、标题、出处或版本号。');
    requireValue(Number.isInteger(p.minutes)&&p.minutes>0&&p.minutes<=480,'考试时长应为 1 至 480 分钟。');
    requireValue(Array.isArray(p.questions)&&p.questions.length>0&&p.questions.length<=500,'每份试卷需要 1 至 500 道题。');
    requireValue(p.pages===undefined||Array.isArray(p.pages),'卷面图应为页码与 PNG 列表。');
    const pages=p.pages||[],pageSet=new Set(),ids=new Set();
    let last=0,pixels=0;
    for(const page of pages){
      requireValue(Number.isInteger(page?.page)&&page.page>last,'请按原卷页码递增排列图片。');
      last=page.page;
      pageSet.add(last);
      pixels+=png(page.png,'第 '+last+' 页');
    }
    requireValue(p.answerPages===undefined||Array.isArray(p.answerPages),'标答图片列表无效。');
    const answerPages=p.answerPages||[];
    last=0;
    for(const page of answerPages){
      requireValue(Number.isInteger(page?.page)&&page.page>last,'请按页码递增排列标答图片。');
      last=page.page;
      pixels+=png(page.png,'标答第 '+last+' 页');
    }
    last=0;
    // Question order is relative to the paper, independent of the final answer page.
    last=0;
    const split=pages.length>0&&p.questions.every(q=>q?.page==null);
    const questions=p.questions.map((q,i)=>{
      const label='第 '+(i+1)+' 题';
      requireValue(safeId(q?.id)&&!ids.has(q.id),label+' 的题号无效或重复。');
      ids.add(q.id);
      requireValue(['single','multi','text'].includes(q.type),label+' 的题型不受支持。');
      if(!split&&(pages.length||q.page!==undefined)){
        requireValue(pageSet.has(q.page)&&q.page>=last,label+' 对应的页码缺失或乱序。');
        last=q.page;
      }
      if(q.png!==undefined)pixels+=png(q.png,label);
      requireValue(split||q.page||q.png||text(q.stem),label+' 缺少题干或题图。');
      if(q.type!=='text'){
        const list=q.options;
        requireValue(Array.isArray(list)&&list.length>=2&&list.length<=26&&list.every(text)&&new Set(list).size===list.length,label+' 的选项不完整或重复。');
        const option=n=>Number.isInteger(n)&&n>=0&&n<list.length;
        if(q.key!=null)requireValue(q.type==='single'?option(q.key):Array.isArray(q.key)&&q.key.length&&
          q.key.every(option)&&q.key.length===new Set(q.key).size,label+' 的参考答案与选项不符。');
      }
      if(q.points!=null)requireValue(points(q.points),label+' 的分值无效。');
      return {...q,label:text(q.label)?q.label:label};
    });
    requireValue(pixels<=120000000,'卷面总像素过多，请适当降低图片尺寸。');
    return {...p,pages,answerPages,questions,id:file.id,split};
  }
  function start(p,now){
    return {attemptID:globalThis.crypto?.randomUUID?.(),paper:p.id,title:p.title,subject:p.subject,started:now,deadline:now+p.minutes*60000,
      interrupted:false,status:'running',position:0,answers:{},flags:{},assessed:{}};
  }
  function remaining(a,now){
    return a.status==='paused'?a.left:a.status==='running'?Math.max(0,a.deadline-now):0;
  }
  function submit(a,now){
    if(a.status!=='running')return false;
    a.timeout=now>=a.deadline;a.ended=Math.min(now,a.deadline);a.status='submitted';
    return true;
  }
  function expire(a,now){
    return !!a&&a.status==='running'&&now>=a.deadline&&submit(a,now);
  }
  function pause(a,now){
    if(a.status!=='running'||expire(a,now))return false;
    a.left=remaining(a,now);a.status='paused';a.interrupted=true;
    return true;
  }
  function resume(a,now){
    if(a.status!=='paused')return false;
    a.deadline=now+a.left;delete a.left;a.status='running';
    return true;
  }
  function validAnswer(q,v){
    const valid=n=>Number.isInteger(n)&&n>=0&&n<q.options.length;
    if(q.type==='single')return valid(v);
    if(q.type==='text')return typeof v==='string'&&v.length<=30000;
    return Array.isArray(v)&&v.every(valid)&&v.length===new Set(v).size;
  }
  function answered(q,v){
    return validAnswer(q,v)&&(q.type==='text'?text(v):q.type==='multi'?v.length>0:true);
  }
  function record(a,q,value,now){
    if(a.status!=='running'||expire(a,now))return false;
    if(!validAnswer(q,value))return false;
    a.answers[q.id]=Array.isArray(value)?[...value]:value;return true;
  }
  function checkList(p,a){
    const missing=[],flags=[];
    p.questions.forEach((q,i)=>{
      if(!answered(q,a.answers[q.id]))missing.push(i);
      if(a.flags?.[q.id])flags.push(i);
    });
    return {missing,flags};
  }
  // Source validation and point values are independent. An unverified answer never yields a score.
  function mark(q,a){
    if(challenged(a,q))return {};
    if(a.status!=='submitted'||!points(q.points)||q.verified!==true||!text(q.evidence))return {};
    const answer=a.answers[q.id],key=q.key;
    if(answer!==undefined&&!validAnswer(q,answer))return {};
    if(q.type==='single'&&key!=null)return {earned:answer===key?q.points:0};
    if(q.type==='multi'&&q.exact===true&&key!=null){
      const correct=Array.isArray(answer)&&key.length===answer.length&&key.every(n=>answer.includes(n));
      return {earned:correct?q.points:0};
    }
    if(!text(q.rubric))return {};
    const earned=a.assessed?.[q.id];
    return {self:true,earned:(earned===0||points(earned))&&earned<=q.points?earned:undefined};
  }
  function assess(a,q,n){
    if(!mark(q,a).self||!(n===0||points(n))||n>q.points)return false;
    (a.assessed??={})[q.id]=n;return true;
  }
  function score(p,a){
    let given=0,pending=0,unknown=0,self=0;
    for(const q of p.questions){
      const m=mark(q,a);
      if(!points(q.points))unknown++;
      else if(m.earned==null)pending+=cents(q.points);
      else if(m.self)self+=cents(m.earned);
      else given+=cents(m.earned);
    }
    return {earned:(given+self)/100,self:self/100,pending:pending/100,unknown};
  }

  let dialog,body,bar,info,view,papers=new Map(),warnings=[],ticker,scrollSave,selected,attempt;
  let scale=100,contrast=false;
  const oldIT=null, revisedIT=null, revisionNote='';
  const paperKey=id=>id===oldIT&&papers.has(revisedIT)?revisedIT:id;
  const visible=()=>!!dialog?.open;
  const state=()=>st.exams??={attempts:[],later:[]};
  const dict=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  // Never repair a broken timer by starting it afresh or by submitting an empty answer sheet.
  function usable(a){
    return dict(a)&&safeId(a.paper)&&dict(a.answers)&&Number.isFinite(a.started)&&Number.isFinite(a.deadline)&&
      (a.status==='submitted'||a.status==='running'||(a.status==='paused'&&Number.isFinite(a.left)&&a.left>=0))&&
      (a.flags==null||dict(a.flags))&&(a.assessed==null||dict(a.assessed));
  }
  // Per-attempt practice. No exercise answer ever writes into the original answer sheet.
  const localDay=ms=>{
    const d=new Date(ms);
    if(!Number.isFinite(d.getTime()))return '';
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  };
  const dayKey=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const laterDay=(d,n=1)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
  const challenged=(a,q)=>a.issues?.[q.id]===true;
  const removed=(a,id)=>Array.isArray(a?.removedDrills)&&a.removedDrills.includes(id);
  function changeDrill(p,a,i){
    const id=p?.questions?.[i]?.id;
    if(!id||a?.status!=='submitted'||paperKey(a.paper)!==p.id)return false;
    const previous=Array.isArray(a.removedDrills)?a.removedDrills:[];
    if(removed(a,id))a.removedDrills=previous.filter(x=>x!==id);
    else if(inspectResult(p,a).practice.includes(i))a.removedDrills=[...previous,id];
    else return false;
    linkDrill(p,a);
    return true;
  }
  function inspectResult(p,a){
    const out={wrong:[],empty:[],marked:[],pending:[],partial:[],practice:[]};
    if(!p||a?.status!=='submitted'||paperKey(a.paper)!==p.id)return out;
    p.questions.forEach((q,i)=>{
      const m=mark(q,a),blank=!answered(q,a.answers[q.id]),flag=!!a.flags?.[q.id];
      if(blank)out.empty.push(i);
      if(flag)out.marked.push(i);
      if(m.earned==null)out.pending.push(i);
      else if(m.self){if(m.earned<q.points)out.partial.push(i);}
      else{
        if(!blank&&m.earned===0)out.wrong.push(i);
        if((blank||m.earned===0||flag)&&!removed(a,q.id))out.practice.push(i);
      }
    });
    return out;
  }
  function linkDrill(p,a){
    const ended=localDay(a.ended);
    if(!dayKey(ended)||a.status!=='submitted'||paperKey(a.paper)!==p.id)return false;
    const ids=inspectResult(p,a).practice.map(i=>p.questions[i].id);
    const old=a.drill;
    if(old&&old.paper!==p.id)return false;
    if(old&&Array.isArray(old.ids)&&old.ids.length===ids.length&&old.ids.every((id,i)=>ids[i]===id))return false;
    if(!ids.length&&!old)return false;
    a.drill={paper:p.id,ids,first:laterDay(ended),entries:dict(old?.entries)?old.entries:{}};
    return true;
  }
  function dueIDs(a,today){
    const d=a?.drill;
    if(!d||a.status!=='submitted'||!dayKey(today)||!dayKey(d.first)||!Array.isArray(d.ids)||
       !safeId(d.paper)||!dict(d.entries)||d.first>today)return [];
    return [...new Set(d.ids)].filter(id=>{
      if(!safeId(id)||a.issues?.[id]||removed(a,id))return false;
      const item=d.entries[id];
      return !item||(!item.done&&(!dayKey(item.next)||item.next<=today));
    });
  }
  function upcomingDrills(store,today,finished=[]){
    const attempts=store?.attempts;
    if(!Array.isArray(attempts)||attempts.some(a=>!usable(a)||a.status==='running'))return [];
    const seen=new Set(),out=[];
    for(const [index,a] of attempts.entries()){
      if(a.status!=='submitted')continue;
      const paper=a.paper===oldIT?revisedIT:a.paper;
      if(seen.has(paper)||finished.includes(a.subject))continue;
      seen.add(paper);
      const n=dueIDs(a,today).length;
      if(n&&a.drill.paper===paper)out.push({index,n,subject:a.subject,title:a.title});
    }
    return out;
  }
  function practiceAnswer(p,a,i,value,today,guess=false){
    if(!dayKey(today)||!inspectResult(p,a).practice.includes(i)||a.drill?.paper!==p.id)return;
    const q=p.questions[i],d=a.drill;
    if(!answered(q,value)||!dict(d.entries)||!dayKey(d.first)||!d.ids.includes(q.id))return;
    const prev=d.entries[q.id],m=mark(q,{status:'submitted',answers:{[q.id]:value}});
    if(m.earned==null)return;
    const correct=m.earned===q.points;
    const eligible=d.first<=today&&(!dayKey(prev?.next)||prev.next<=today)&&!prev?.done;
    const oldCount=Number.isInteger(prev?.count)?Math.min(3,Math.max(0,prev.count)):0;
    const count=!correct||guess?0:eligible?oldCount+1:oldCount;
    const next=count>=3?null:!correct||guess?laterDay(today):eligible?laterDay(today,count===1?2:4):prev?.next||d.first;
    const item={day:today,correct,guess:!!guess,count,next,done:count>=3};
    d.entries[q.id]=item;
    return item;
  }
  function issue(p,a,i){
    if(a?.status!=='submitted'||paperKey(a.paper)!==p.id||!p.questions[i])return false;
    const q=p.questions[i];
    if(a.issues!=null&&!dict(a.issues))return false;
    a.issues??={};
    if(challenged(a,q))delete a.issues[q.id];else a.issues[q.id]=true;
    linkDrill(p,a);
    return true;
  }
  // A paused paper is a saved draft. Only the running timer owns the room.
  const active=()=>Array.isArray(state().attempts)&&state().attempts.find(a=>usable(a)&&a.status==='running');
  const draft=id=>state().attempts.find(a=>a.status==='paused'&&paperKey(a.paper)===id);
  function choosePaper(p){
    if(!p||active())return;
    selected=p;attempt=draft(p.id)??null;
    return attempt?paused():prepare(p);
  }
  const esc=value=>String(value??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
  const button=(op,label,style='')=>'<button type="button" class="'+style+'" data-exam="'+op+'">'+esc(label)+'</button>';
  const clock=ms=>{const seconds=Math.ceil(ms/1000);return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');};
  const date=ms=>new Date(ms).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  const flags=a=>a.interrupted?'　·　有中断':'';
  const format=v=>Array.isArray(v)?v.join('、'):String(v??'');
  function notice(message){info.hidden=!message;info.textContent=message;}
  let writeID=0;
  function persist(){
    clearTimeout(scrollSave);
    const room=dialog,id=++writeID;
    function failed(){
      if(id===writeID&&room===dialog&&visible())notice('本次更改未保存，请检查磁盘空间。');
      return false;
    }
    try{return Promise.resolve(save(true)).then(()=>true,failed);}
    catch{return failed();}
  }
  let pendingImport=null,importing=false;
  function discardBatch(){
    if(!pendingImport)return;
    pendingImport=null;
    void host('examDiscard').catch(()=>{});
  }
  let examSubject='',examQuery='';
  const subjectOf=paper=>text(paper?.subject)?paper.subject.trim():'未分类';
  function filterPapers(items,history,subject,query){
    const subjects=[...new Set([...items,...history].map(subjectOf))].sort((a,b)=>a.localeCompare(b,'zh-Hans'));
    if(!subjects.includes(subject))subject='';
    const needle=query.trim().normalize('NFKC').toLowerCase();
    const matches=p=>(!subject||subjectOf(p)===subject)&&[p.title,p.source,p.subject].some(x=>String(x||'').normalize('NFKC').toLowerCase().includes(needle));
    return {subjects,subject,items:items.filter(matches),history:history.map((a,i)=>({a,i})).filter(({a})=>matches(a))};
  }
  function init(files=[]){
    examSubject='';examQuery='';
    pdfDraft=null;
    discardBatch();
    if(dialog){clearInterval(ticker);clearTimeout(scrollSave);dialog.remove();dialog=null;}
    selected=attempt=null;
    papers=new Map();warnings=[];
    for(const f of files){
      try{const p=parse(f);papers.set(p.id,p);}catch(e){warnings.push((f?.name||'试卷')+' · '+e.message);}
    }
    if(active())open();
  }
  function shell(){
    if(dialog)return;
    dialog=document.createElement('dialog');dialog.id='examRoom';dialog.setAttribute('aria-label','整卷模考');
    dialog.innerHTML='<div class="examBar"></div><div role="alert" hidden></div><div class="examBody" tabindex="-1"></div>';
    document.body.append(dialog);globalThis.Surfaces?.bind(dialog);
    bar=dialog.firstElementChild;info=bar.nextElementSibling;body=dialog.lastElementChild;
    dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'&&dialog.dataset.place){e.preventDefault();if(!e.repeat)close();}
    });
    dialog.addEventListener('cancel',e=>{
      e.preventDefault();
      if(importing)return;
      if(view==='check'||view==='writing'){
        if(expire(attempt,Date.now())){persist();result();return;}
        if(view==='check')paper();
        else notice('点「暂停并离开」可暂时返回学习，会标记中断。按 Esc 不会停表或交卷。');
      }
      else if(view==='invalid'||!active()||active().status==='paused')close();
    });
    dialog.addEventListener('click',e=>{
      const op=e.target.closest('[data-exam]')?.dataset.exam;
      if(op)handle(op).catch(e=>notice('操作未完成 · '+e.message));
    });
    dialog.addEventListener('input',answer);
    body.addEventListener('scroll',()=>{
      if(view!=='writing'||attempt?.status!=='running')return;
      if(selected?.split)return;
      attempt.position=Math.round(body.scrollTop);
      clearTimeout(scrollSave);scrollSave=setTimeout(persist,180);
    },{passive:true});
    dialog.addEventListener('error',e=>{
      if(e.target.tagName==='IMG')notice('卷面图未能显示，请先暂停并核对文件。');
    },true);
  }
  function screen(kind,toolbar,html){
    clearTimeout(scrollSave);
    view=kind;dialog.dataset.view=kind;
    dialog.dataset.split=String(!!selected?.split&&['writing','result','drill','preview'].includes(kind));
    bar.innerHTML=toolbar;body.innerHTML=html;body.scrollTop=0;
    if(globalThis.Workspace)Workspace.exam(dialog,kind);
    else if(!visible())dialog.showModal();
    body.focus({preventScroll:true});
    if(dialog.dataset.split==='true'&&pageOf(0))linkColumns();
  }
  // Preparation must not pre-read any questions or create an attempt.
  function suggestion(catalog,records,cfg,today,subjects,tasks,room,midnight,nowMinutes=0){
    if(!Array.isArray(catalog)||!cfg||!Number.isFinite(room)||room<=0||!Number.isFinite(midnight))return;
    const history=records?.attempts||[],later=records?.later||[];
    if(!Array.isArray(history)||!Array.isArray(later)||
       history.some(a=>!usable(a)||a.status==='running'||(a.status==='submitted'&&(!Number.isFinite(a.ended)||a.ended>=midnight))))return;
    const resolve=id=>id===oldIT&&catalog.some(p=>p.id===revisedIT)?revisedIT:id;
    const tried=new Set(history.map(a=>resolve(a.paper))),saved=new Set(later.map(resolve));
    const due=catalog.filter(p=>{
      if(!p||!safeId(p.id)||!subjects.has(p.subject)||cfg.finished.includes(p.subject)||
         tried.has(p.id)||!Number.isInteger(p.minutes)||p.minutes<1||p.minutes>room)return false;
      if(cfg.subjects){
        const x=Planner.subjectPlan(cfg,p.subject,today,{nowMinutes});
        return x.enabled&&!x.finished&&x.learn&&x.review&&today>x.learn&&today<=x.review&&(!x.exam||x.exam.slice(0,10)>today||
          Number(x.exam.slice(11,13))*60+Number(x.exam.slice(14))-nowMinutes>=p.minutes);
      }
      if(p.subject==='信息技术')return today>cfg.itLearn&&today<=cfg.itReview&&(!cfg.itExam||today<cfg.itExam);
      return today>cfg.learn&&today<=cfg.review;
    });
    const focus=new Set(tasks.filter(t=>t.focus).map(t=>t.subject));
    const weight=p=>Number(saved.has(p.id))*4+Number(!cfg.subjects&&p.subject==='信息技术')*2+Number(focus.has(p.subject));
    const best=due.sort((a,b)=>weight(b)-weight(a))[0];
    if(best)return {...best,later:saved.has(best.id)};
  }
  function open(requested){
    if(!visible()){
      if(typeof Today!=='undefined')Today.record();
      if(typeof Tutor!=='undefined')Tutor.leave();
      if(typeof host!=='undefined')host('stop').catch(()=>{});
      if(typeof panel!=='undefined'&&panel.open)panel.close();
    }
    shell();notice('');attempt=active()??null;
    const records=state();
    if(!dict(records)||!Array.isArray(records.attempts)||!records.attempts.every(usable)||
       (records.later!=null&&!Array.isArray(records.later))){
      screen('invalid',button('back','返回学习','link'),
        '<section class="examIntro"><h1>模考记录不完整</h1><p>已保留原记录。请从备份恢复后再进入模考。</p></section>');
      return;
    }
    records.later??=[];
    if(!attempt){
      if(text(requested?.pdf))return pdfStart(requested);
      if(Number.isInteger(requested?.review)){
        attempt=records.attempts[requested.review];
        if(!attempt||attempt.status!=='submitted'){attempt=null;return list();}
        selected=papers.get(paperKey(attempt.paper));
        if(requested.erase)return askErase();
        if(!selected)return unavailable();
        if(requested.due)return startDrill(true);
        return result();
      }
      if(requested){
        const match=papers.get(paperKey(requested));
        if(match&&(draft(match.id)||!records.attempts.some(a=>paperKey(a.paper)===match.id)))return choosePaper(match);
        list();notice('本卷已做过或版本已变化，请核对试卷列表。');return;
      }
      return list();
    }
    selected=papers.get(paperKey(attempt.paper));
    if(expire(attempt,Date.now()))persist();
    if(!selected)return unavailable();
    if(attempt.status==='submitted')return result();
    if(attempt.status==='paused')return paused();
    return paper();
  }
  function close(){
    if(active()?.status==='running'&&view!=='invalid')return;
    discardBatch();
    pdfDraft=null;
    ++writeID;
    clearInterval(ticker);clearTimeout(scrollSave);
    session=null;dialog.close();attempt=selected=null;
    if(!globalThis.Surfaces)body.innerHTML=bar.innerHTML='';
  }
  async function saveAndLeave(toList=false){
    // A slow save must never close another attempt or a resumed paper.
    const owner=attempt,room=dialog,saved=persist(),id=writeID;
    if(await saved&&id===writeID&&room===dialog&&owner===attempt&&owner.status==='paused'){
      if(toList)list();else close();
    }
  }
  function hasResponse(p,a){
    return p?p.questions.some(q=>answered(q,a.answers[q.id])||mark(q,a).self&&mark(q,a).earned!=null):
      Object.values(a.answers).some(v=>typeof v==='string'?text(v):Array.isArray(v)?v.length:Number.isInteger(v));
  }
  function scorable(p){
    return p.questions.some(q=>points(q.points)&&q.verified===true&&text(q.evidence)&&
      (text(q.rubric)||q.key!=null&&(q.type==='single'||q.type==='multi'&&q.exact===true)));
  }
  function list(){
    clearInterval(ticker);attempt=selected=session=null;
    const records=state(),history=records.attempts,deferred=new Set(records.later.map(paperKey));
    const byPaper=new Map();
    for(const a of history){
      const key=paperKey(a.paper);
      if(!byPaper.has(key))byPaper.set(key,[]);
      byPaper.get(key).push(a);
    }
    const items=[...papers.values()].filter(p=>paperKey(p.id)===p.id)
      .sort((a,b)=>Number(deferred.has(b.id))-Number(deferred.has(a.id)));
    const rows=()=>{
      const result=filterPapers(items,history,examSubject,examQuery);
      examSubject=result.subject;
      const available=result.items.filter(p=>!byPaper.get(p.id)?.some(a=>a.status==='paused')).map(p=>{
        const past=byPaper.get(p.id)||[],later=deferred.has(p.id);
        const parked=past.find(a=>a.status==='paused');
        const status=parked?'继续 · '+clock(parked.left):later?'稍后做':past.some(a=>hasResponse(p,a))?'已做过':past.length?'交过空卷':'未做';
        return '<div class="examPick"><button type="button" class="examItem" data-exam="prep:'+p.id+'"><span><b>'+esc(p.subject)+'</b>　'+esc(p.title)+
          '<small>'+p.minutes+' 分钟 · '+p.questions.length+' 题'+(!scorable(p)?' · 仅核对':'')+'</small></span><small>'+status+' ›</small></button>'+
          '<button class="link previewLink" data-exam="preview:'+p.id+'" aria-label="预览 '+esc(p.title)+'">预览</button></div>';
      }).join('');
      const previous=result.history.filter(({a})=>a.status==='submitted').map(({a,i})=>'<button class="examItem" data-exam="history:'+i+'"><span>'+esc(a.title)+
        '<small>'+esc(date(a.started)+flags(a)+(a.timeout?' · 到时交卷':'')+(hasResponse(papers.get(paperKey(a.paper)),a)?'':' · 未作答'))+'</small></span><small>查看 ›</small></button>').join('');
      const ongoing=result.history.filter(({a})=>a.status==='paused');
      const saved=ongoing.map(({a,i})=>'<div class="examPick"><button class="examItem" data-exam="draft:'+i+'"><span>'+esc(a.subject)+'　'+esc(a.title)+
        '<small>剩余 '+clock(a.left)+' · '+(papers.has(paperKey(a.paper))?'已暂停':'需找回原卷')+'</small></span><small>继续 ›</small></button>'+
        (papers.has(paperKey(a.paper))?button('preview:'+paperKey(a.paper),'预览','link previewLink'):'')+'</div>').join('');
      const count=result.items.length+' 份试卷 · '+ongoing.length+' 份未完成';
      return '<p class="dim" role="status" id="examMatches">'+count+'</p>'+(saved?'<h2>继续作答</h2>'+saved+'<h2>其他试卷</h2>':'')+(available||(saved?'':'<p class="dim">'+(items.length?'没有符合条件的试卷。':'还没有可用的整卷。可选 Word、图片、Markdown、PDF 或文本，由 AI 整理题目和选项。已有试卷文件也能直接导入。')+'</p>'))+
        (previous?'<h2>作答记录</h2>'+previous:'');
    };
    const {subjects,subject}=filterPapers(items,history,examSubject,'');
    const controls='<div class="paperFilters"><label><span>学科</span><select id="paperSubject"><option value="">全部学科</option>'+
      subjects.map((s,i)=>'<option translate="no" value="'+i+'" '+(s===subject?'selected':'')+'>'+esc(s)+'</option>').join('')+
      '</select></label><input type="search" id="paperSearch" aria-label="搜索试卷" placeholder="搜索标题、年份或出处" value="'+esc(examQuery)+'">'+
      '<button class="link" type="button" id="clearPaperFilters">重置</button></div>';
    screen('list',button('back','返回学习','link')+'<strong>试卷中心</strong>'+button('import','导入试卷','link'),
      '<section class="examIntro"><h1>选择试卷</h1><button type="button" id="newPaper" class="primary">生成试卷</button> <button type="button" id="roomPapers" class="link">专题卷记录</button><p class="dim">预览不计时。暂停后可以换卷，答案和剩余时间会分别保留。</p>'+
      controls+'<div id="examResults">'+rows()+'</div>'+
      warnings.map(w=>'<p class="dim">'+esc(w)+'</p>').join('')+'</section>');
    const picker=body.querySelector('#paperSubject'),search=body.querySelector('#paperSearch');
    if(!picker||!search)return;
    const room=body.querySelector('#roomPapers');
    if(room)room.onclick=()=>StudyDesk.room();
    body.querySelector('#newPaper').onclick=()=>StudyDesk.room('build');
    const render=()=>{body.querySelector('#examResults').innerHTML=rows();};
    picker.onchange=()=>{examSubject=picker.value===''?'':subjects[Number(picker.value)];render();};
    search.oninput=()=>{examQuery=search.value;render();};
    body.querySelector('#clearPaperFilters').onclick=()=>{examQuery=examSubject=search.value=picker.value='';render();picker.focus();};
  }
  function prepare(p){
    selected=p;
    screen('prepare',button('list','试卷列表','link')+'<strong>考前准备</strong>'+button('back','关闭'),
      '<section class="examIntro"><small>'+esc(p.subject)+'</small><h1 translate="no">'+esc(p.title)+'</h1>'+
      '<p class="examFacts">'+p.minutes+' 分钟　·　'+p.questions.length+' 题　·　'+esc(p.tools||'草稿纸和笔')+'</p>'+
      '<p>直接点选或输入答案，交卷前可检查漏答和标疑。切换应用或合盖不停表，手动暂停会标记中断。到时自动交卷。</p>'+
      '<p>'+(p.subject==='信息技术'?'本卷只练读题，不评上机操作。':'')+
      (scorable(p)?'只计有核实依据的题目，主观题可稍后自评。':'缺少可靠的评分依据，交卷后仅供核对，不计成绩。')+'</p>'+
      '<details class="examOrigin"><summary>试卷来源</summary><p>'+esc(p.source)+'</p>'+
      (typeof reservedPapers!=='undefined'&&reservedPapers.some(x=>x.id===p.id)?'<p>本机资料卷，原卷身份待核。</p>':'')+'</details>'+
      '<div class="examActions">'+button('later','稍后做','link')+button('preview:'+p.id,'预览试卷','link')+button('start','开始考试','primary')+'</div></section>');
  }
  function preview(p){
    if(!p||active())return;
    selected=p;attempt=null;
    scale=100;contrast=false;
    screen('preview',button('list','试卷列表','link')+'<strong>预览 · '+esc(p.title)+'</strong>'+
      button('prep:'+p.id,draft(p.id)?'回到暂停页':'考前准备','primary')+button('back','关闭'),
      content(false,null,true));
    if(p.split)adjust();
  }
  function unavailable(){
    const a=attempt?.status==='paused'?attempt:active();
    clearInterval(ticker);
    screen('missing','<strong>找不到原卷</strong>'+(a?.status==='running'?'<time id="examClock" role="timer"></time>':'')+button('import','重新导入','link'),
      '<section class="examIntro"><h1>作答记录仍在</h1><p>请重新导入原来的试卷文件。不同版本的题目不会共用答案。</p>'+
      (a?'<p>考试'+(a.status==='paused'?'已暂停':'仍在计时')+'。找回原卷后可以继续作答。</p>'+
        '<div class="examActions">'+(a.status==='paused'?button('list','试卷列表')+button('abandon','放弃本次作答','link')+button('back','返回学习'):button('pause','暂停并返回学习','primary'))+'</div>'+
        '<details class="examMissingEnd"><summary>结束这次考试</summary><p>当前无法检查漏答和标疑。确认交卷后不能继续作答，找回原卷后可查看结果。</p>'+
        button('missingSubmit','确认交卷并保留作答','link')+'</details>':button('list','返回试卷列表','link')+(attempt?.status==='submitted'?button('erase','删除本次记录','link dangerLink'):''))+'</section>');
    if(a?.status==='running'){ticker=setInterval(tick,500);tick();}
  }
  function picture(p,label){
    const {w,h}=dimensions(p.png);
    return '<figure><img width="'+w+'" height="'+h+'" loading="lazy" draggable="false" src="data:image/png;base64,'+p.png+'" alt="'+esc(p.alt||label)+'"><figcaption>'+esc(label)+'</figcaption></figure>';
  }
  function pageOf(i){
    if(!selected?.split||typeof paperPages==='undefined'||!Object.hasOwn(paperPages,selected.id))return;
    return paperPages[selected.id][i];
  }
  function jumpSheet(i){
    const num=pageOf(i);
    if(!num)return;
    const pane=body.querySelector('.examSheets'),target=pane?.querySelector('figure[data-page="'+num+'"]');
    if(!target)return;
    pane.scrollTop+=target.getBoundingClientRect().top-pane.getBoundingClientRect().top-8;
    pane.scrollLeft=0;
  }
  // Follow only the column the reader is manipulating. Restore, zoom and
  // programmatic scroll events must never drag the opposite column back.
  function linkColumns(){
    const sheets=body.querySelector('.examSheets'),inputs=body.querySelector('.examInputs');
    const toggle=body.querySelector('[data-exam=sync]');
    if(!sheets||!inputs||!toggle||!inputs.querySelectorAll)return;
    const rows=[...inputs.querySelectorAll('.examQuestion')];
    const pages=[...sheets.querySelectorAll('figure[data-page]')];
    const num=row=>pageOf(Number(row.id.slice(5)));
    let driving=null,frame=0,linked=true,current=null;
    const visibleRow=(pane,els)=>{
      const top=pane.getBoundingClientRect().top+Math.min(88,pane.clientHeight*.23);
      return els.find(el=>!el.hidden&&el.getBoundingClientRect().bottom>top);
    };
    function highlight(n){
      if(current===n)return;
      current=n;
      for(const row of rows)row.dataset.linked=String(n!=null&&num(row)===n);
    }
    function followQuestion(row){
      if(!linked||!row||row.hidden||sheets.querySelector('.examAnswers[open]'))return;
      const n=num(row);
      if(!n)return;
      highlight(n);
      if(Number(visibleRow(sheets,pages)?.dataset.page)!==n)jumpSheet(Number(row.id.slice(5)));
    }
    function follow(){
      frame=0;
      if(!linked||!inputs.isConnected||!driving||sheets.querySelector('.examAnswers[open]'))return;
      const first=visibleRow(inputs,rows);
      if(driving===inputs)return followQuestion(first);
      const n=Number(visibleRow(sheets,pages)?.dataset.page);
      const row=rows.find(el=>!el.hidden&&num(el)===n);
      if(!row)return highlight(null);
      highlight(n);
      if(!first||num(first)!==n)inputs.scrollTop+=row.getBoundingClientRect().top-inputs.getBoundingClientRect().top-4;
    }
    for(const pane of [sheets,inputs]){
      for(const type of ['wheel','pointerdown','touchstart','keydown']){
        pane.addEventListener(type,()=>{driving=pane;},{passive:true});
      }
      pane.addEventListener('scroll',()=>{
        if(linked&&driving===pane&&!frame)frame=requestAnimationFrame(follow);
      },{passive:true});
    }
    function choose(e){
      if(!inputs.isConnected||e.target.closest('[data-exam^="page:"]'))return;
      driving=inputs;followQuestion(e.target.closest('.examQuestion'));
    }
    inputs.addEventListener('focusin',choose);
    inputs.addEventListener('click',choose);
    toggle.onclick=()=>{
      linked=!linked;
      toggle.setAttribute('aria-pressed',String(linked));
      toggle.textContent=linked?'联动中':'联动';
      if(!linked)return highlight(null);
      driving=sheets;follow();
    };
  }
  const typeset=s=>typeof Formula==='undefined'?esc(s):Formula.render(s);
  const letter=i=>String.fromCharCode(65+i);
  function question(q,i,submitted,drill=false,reading=false){
    const saved=drill?session.draft[q.id]?.value:attempt?.answers[q.id],v=validAnswer(q,saved)?saved:undefined,flag=!!attempt?.flags?.[q.id];
    const heading='<div class="examHeading"><h3>'+esc(q.label)+'</h3>'+ (pageOf(i)?button('page:'+i,'卷面 '+pageOf(i),'link sourcePage'):'')+(q.points?'<small>'+q.points+' 分</small>':'')+
      (drill||reading?'':submitted?flag?'<small>标疑</small>':'':'<button type="button" class="examFlag" aria-pressed="'+flag+'" data-exam="flag:'+i+'">'+(flag?'已标疑':'标疑')+'</button>')+'</div>';
    const prompt=(text(q.stem)?'<p class="examText">'+typeset(q.stem)+'</p>':'')+(q.png?picture(q,q.label):'');
    if(reading){
      const options=q.type==='text'?'':q.options.map((s,j)=>'<p class="examText">'+typeset(s===letter(j)?s:letter(j)+'　'+s)+'</p>').join('');
      return '<section tabindex="-1" id="examQ'+i+'" class="examQuestion">'+heading+prompt+options+'</section>';
    }
    let controls='';
    if(q.type==='text'){
      controls=submitted?'<p class="examText">我的作答　'+esc(text(v)?v:'未作答')+'</p>':
        '<textarea data-response="'+i+'" placeholder="在这里作答" maxlength="30000" rows="3" aria-label="'+esc(q.label)+' 作答">\n'+esc(v)+'</textarea>'+(typeof Written!=='undefined'?Written.speech():'');
      if(submitted)controls+=comparison(q,i);
    }else{
      const multi=q.type==='multi';
      const compact=q.options.every((s,j)=>s===letter(j));
      controls='<div class="examChoices'+(compact?' letters':'')+'" '+(submitted&&selected.split&&compact?'hidden ':'')+'role="group" aria-label="'+esc(q.label)+'">'+
        q.options.map((s,j)=>{
          const checked=multi?v?.includes(j):v===j;
          return '<label><input type="'+(multi?'checkbox':'radio')+'" data-response="'+i+'" name="examanswer'+i+'" value="'+j+'" '+
            (submitted?'disabled ':'')+(checked?'checked ':'')+'><span>'+typeset(compact?s:letter(j)+'　'+s)+'</span></label>';
        }).join('')+'</div>'+(multi&&!submitted?'<small>多选题</small>':'');
    }
    return '<section tabindex="-1" id="examQ'+i+'" class="examQuestion">'+heading+prompt+controls+(submitted?feedback(q,i):'')+'</section>';
  }
  function filterBar(){
    const groups=inspectResult(selected,attempt),count=groups.practice.length,
          due=dueIDs(attempt,localDay(Date.now())).length;
    const filters={all:'全部',wrong:'错题',empty:'未答',marked:'标疑',partial:'自评未满分',pending:'待评或待核'};
    return '<div class="resultTools" aria-label="筛选本卷">'+Object.entries(filters).map(([k,name])=>{
      const n=k==='all'?selected.questions.length:groups[k].length;
      if(!n||k!=='all'&&n===selected.questions.length&&['empty','pending'].includes(k))return '';
      return '<button data-exam="filter:'+k+'" aria-pressed="'+(category===k)+'">'+name+' '+n+'</button>';
    }).join('')+(count?button('redo','重练 '+count+' 题','link'):'')+
      (due?button('due','到期 '+due+' 题','link'):'')+'</div>';
  }
  let category='all',session=null,canGrade=false;
  function filterResult(key='all'){
    if(view!=='result'||!selected||!attempt)return;
    const sets=inspectResult(selected,attempt);
    const ids=Object.hasOwn(sets,key)&&sets[key].length?new Set(sets[key]):null;
    category=ids?key:'all';
    const toolbar=body.querySelector('.resultTools');
    if(toolbar)toolbar.outerHTML=filterBar();
    const questions=body.querySelectorAll('.examQuestion');
    questions.forEach((el,i)=>{el.hidden=!!ids&&!ids.has(i);});
    const pane=body.querySelector('.examInputs')||body;
    pane.scrollTop=0;
    jumpSheet(ids?sets[key][0]:0);
    if(selected.pages.length&&!selected.split){
      for(const img of body.querySelectorAll('.examPaper>figure')){
        img.hidden=!!ids&&!selected.questions.some((q,i)=>ids.has(i)&&q.page===Number(img.dataset.page));
      }
    }
    body.querySelector('.resultTools [aria-pressed=true]')?.focus({preventScroll:true});
  }
  function drillPrompt(i){
    const q=selected.questions[i];
    return question(q,i,false,true)+
      '<div class="retryExam" data-try="'+i+'"><label><input type="checkbox" class="uncertain" '+(session.draft[q.id]?.guess?'checked':'')+'> 蒙的</label>'+
      button('checkOne:'+i,'核对答案','link')+'</div>';
  }
  function startDrill(dueOnly){
    if(!selected||attempt?.status!=='submitted')return;
    if(linkDrill(selected,attempt))persist();
    const due=new Set(dueIDs(attempt,localDay(Date.now())));
    const ids=inspectResult(selected,attempt).practice.filter(i=>!dueOnly||due.has(selected.questions[i].id));
    if(!ids.length||!attempt.drill||attempt.drill.paper!==selected.id){result();notice('本次没有可重练的题。');return;}
    const previous=attempt.drill.draft;
    session={ids:new Set(ids),checked:new Set(),success:0,draft:dict(previous)?previous:{}};
    attempt.drill.draft=session.draft;
    const title=dueOnly?'到期复习':'本卷重练';
    screen('drill',button('report','看原卷结果','link')+'<strong>'+esc(selected.subject)+' · '+title+'</strong>'+
      '<span id="drillProgress" role="status">已核对 0 / '+ids.length+'</span>'+button('back','退出重练','link'),
      '<div class="drillGuide">只重练有核对依据的错题、漏答和标疑选择题。原卷分数保持不变。</div>'+content(false,session.ids));
    adjust();jumpSheet(ids[0]);
  }
  function savePick(el){
    const section=el.closest('.examQuestion,.retryExam');
    if(!section||!session)return;
    const i=Number(section.dataset.try??section.id.slice(5));
    if(!session.ids.has(i)||session.checked.has(i))return;
    const q=selected.questions[i],root=body.querySelector('#examQ'+i);
    const values=[...root.querySelectorAll('[data-response]:checked')].map(input=>Number(input.value));
    const guess=body.querySelector('[data-try="'+i+'"] input').checked;
    session.draft[q.id]={value:q.type==='single'?values[0]:values,guess};
    persist();
  }
  function checkOne(i){
    if(view!=='drill'||!session?.ids.has(i)||session.checked.has(i))return;
    const q=selected.questions[i],entry=session.draft[q.id];
    if(!entry||!answered(q,entry.value)){notice('请先选择答案，也可以先做下一题。');return;}
    const item=practiceAnswer(selected,attempt,i,entry.value,localDay(Date.now()),entry.guess);
    if(!item){notice('这道题暂时无法核对，原作答不变。');return;}
    delete session.draft[q.id];
    session.checked.add(i);
    if(item.correct&&!item.guess)session.success++;
    persist();
    const root=body.querySelector('#examQ'+i),area=body.querySelector('[data-try="'+i+'"]');
    root.querySelectorAll('input').forEach(el=>el.disabled=true);
    const textKey=(Array.isArray(q.key)?q.key:[q.key]).map(letter).join('、');
    const describe=v=>answered(q,v)?(Array.isArray(v)?v:[v]).map(letter).join('、'):'未选';
    const difference='<small>原卷 '+describe(attempt.answers[q.id])+' → 本次 '+describe(entry.value)+' · 仅对照选项</small>';
    const title=item.correct?(item.guess?'蒙对了，明天再试':'本次答对'):'再看一下这题';
    area.innerHTML='<div class="examFeedback" tabindex="-1"><strong>'+title+'　·　参考答案 '+textKey+'</strong>'+difference+
      (text(q.explanation)?'<p class="examText">'+typeset(q.explanation)+'</p>':'')+
      '<small>'+esc(q.evidence)+'</small><small>'+(item.done?'本轮复习结束。做过同一道题不计独立掌握。':'下次复习　'+esc(item.next))+'</small></div>';
    area.firstElementChild.focus({preventScroll:true});
    if(item.correct&&!item.guess)globalThis.LumaMotion?.celebrate?.(area.querySelector('strong'));
    const n=session.checked.size,total=session.ids.size;
    bar.querySelector('#drillProgress').textContent=n===total?'本次答对 '+session.success+' / '+total+'（不含蒙对）':'已核对 '+n+' / '+total;
  }
  function content(submitted,drill=null,reading=false){
    const {questions,pages,split}=selected;
    const questionList=questions.map((q,i)=>drill?(drill.has(i)?drillPrompt(i):''):question(q,i,submitted,false,reading));
    const sheets=pages.map(p=>picture(p,'原卷第 '+p.page+' 页').replace('<figure>','<figure data-page="'+p.page+'">'));
    if(submitted&&selected.answerPages.length){
      const answers='<details class="examAnswers"><summary>查看原卷参考答案 · '+selected.answerPages.length+' 页</summary>'+
        selected.answerPages.map(p=>picture(p,'参考答案第 '+p.page+' 页')).join('')+'</details>';
      if(!pages.length)return '<div class="examPaper">'+answers+questionList.join('')+'</div>';
      sheets[0]=answers+sheets[0];
    }
    if(split)return '<div class="examSplit"><div class="examSource"><div class="examViewControls" aria-label="卷面显示">'+
      '<button data-exam="smaller" aria-label="缩小原卷">−</button><button data-exam="fit" aria-label="适应栏宽"></button>'+
      '<button data-exam="larger" aria-label="放大原卷">＋</button><button data-exam="contrast" aria-pressed="false">高对比</button>'+
      (pageOf(0)?'<button data-exam="sync" aria-label="卷面和作答区按页联动" title="卷面和作答区按页联动" aria-pressed="true">联动中</button>':'')+'</div>'+
      '<div tabindex="0" aria-label="原卷" class="examSheets"><div class="examCanvas">'+sheets.join('')+
      '</div></div></div><div tabindex="0" aria-label="'+(reading?'题目':'作答区')+'" class="examInputs">'+questionList.join('')+'</div></div>';
    const groups=pages.map((page,k)=>drill&&!questions.some((q,i)=>q.page===page.page&&drill.has(i))?'':sheets[k]+questions.map((q,i)=>q.page===page.page?questionList[i]:'').join(''));
    return '<div class="examPaper">'+(groups.length?groups:questionList).join('')+'</div>';
  }
  function adjust(op){
    const pane=body.querySelector('.examSheets');
    if(!pane)return;
    const x=(pane.scrollLeft+pane.clientWidth/2)/pane.scrollWidth;
    const y=(pane.scrollTop+pane.clientHeight/2)/pane.scrollHeight;
    if(op==='contrast')contrast=!contrast;
    if(op==='fit')scale=100;
    if(op==='smaller'||op==='larger')scale=Math.min(300,Math.max(75,scale+(op==='smaller'?-25:25)));
    body.querySelector('[data-exam=contrast]').setAttribute('aria-pressed',String(contrast));
    body.querySelector('[data-exam=smaller]').disabled=scale<=75;
    body.querySelector('[data-exam=larger]').disabled=scale>=300;
    body.querySelector('[data-exam=fit]').textContent=scale+'%';
    pane.classList.toggle('highContrast',contrast);
    pane.querySelector('.examCanvas').style.width=scale+'%';
    pane.scrollLeft=x*pane.scrollWidth-pane.clientWidth/2;
    pane.scrollTop=y*pane.scrollHeight-pane.clientHeight/2;
    if(op&&view==='writing'){
      attempt.scale=scale;attempt.contrast=contrast;
      attempt.horizontal=Math.round(pane.scrollLeft);attempt.position=Math.round(pane.scrollTop);
      persist();
    }
  }
  function restore(){
    if(!selected.split){body.scrollTop=attempt.position||0;return;}
    scale=Number.isFinite(attempt.scale)?Math.max(75,Math.min(300,attempt.scale)):100;
    contrast=attempt.contrast===true;
    adjust();
    for(const [name,position] of [['examSheets','position'],['examInputs','sidePosition']]){
      const el=body.querySelector('.'+name);el.scrollTop=attempt[position]||0;
      if(name==='examSheets')el.scrollLeft=attempt.horizontal||0;
      el.addEventListener('scroll',()=>{
        if(view!=='writing'||attempt?.status!=='running'||!el.isConnected)return;
        attempt[position]=Math.round(el.scrollTop);
        if(name==='examSheets')attempt.horizontal=Math.round(el.scrollLeft);
        clearTimeout(scrollSave);scrollSave=setTimeout(persist,180);
      },{passive:true});
    }
  }
  function clockBar(){
    return '<strong>'+esc(selected.subject)+'</strong><span id="examCount"></span><time id="examClock" role="timer"></time>';
  }
  function tick(){
    if(!attempt)return;
    const now=Date.now();
    if(expire(attempt,now)){persist();clearInterval(ticker);return selected?result():unavailable();}
    const clockEl=bar.querySelector('time');
    if(!clockEl||attempt.status!=='running')return;
    const left=remaining(attempt,now);
    clockEl.textContent=clock(left);clockEl.className=left<=300000?'urgent':'';
    if(!selected)return;
    const done=selected.questions.length-checkList(selected,attempt).missing.length;
    bar.querySelector('#examCount').textContent='已答 '+done+' / '+selected.questions.length;
  }
  function paper(index){
    screen('writing',clockBar()+button('pause','暂停或放弃')+button('switch','换卷','link')+button('leave','暂停并离开','link')+button('check','交卷前检查','primary'),content(false));
    restore();
    if(index!=null){
      jumpSheet(Number(index));
      const el=body.querySelector('#examQ'+index);
      el.focus({preventScroll:true});el.scrollIntoView({block:'start'});
    }
    clearInterval(ticker);ticker=setInterval(tick,400);tick();
  }
  function paused(){
    clearInterval(ticker);
    screen('paused',button('switch','试卷列表','link')+'<strong>'+esc(selected.subject)+' · 已暂停</strong>',
      '<section class="examIntro"><h1>'+esc(selected.title)+'</h1><p>还剩 '+clock(attempt.left)+'　·　已答 '+(selected.questions.length-checkList(selected,attempt).missing.length)+' / '+selected.questions.length+'</p><p class="dim">本次已标记中断。换卷后，从「整卷模考」的「继续作答」找回这份卷子。</p>'+
      '<div class="examActions">'+button('back','返回学习','link')+button('abandon','放弃本次作答','link')+button('preview:'+selected.id,'预览试卷','link')+button('resume','继续考试','primary')+'</div></section>');
  }
  function answer(e){
    if(view==='drill')return savePick(e.target);
    const i=e.target.dataset.response;
    if(i==null||view!=='writing'||attempt?.status!=='running'||e.target.isConnected===false)return;
    const q=selected.questions[i],v=q.type==='text'?e.target.value:q.type==='single'?Number(e.target.value):
      [...body.querySelectorAll('[data-response="'+i+'"]:checked')].map(el=>Number(el.value));
    if(!record(attempt,q,v,Date.now())&&attempt.status==='submitted'){persist();result();return;}
    persist();tick();
  }
  function inspect(){
    const {missing,flags:marked}=checkList(selected,attempt);
    screen('check',clockBar()+button('switch','换卷','link')+button('leave','暂停并离开','link')+button('return','返回试卷','link'),
      '<section class="examIntro"><h1>交卷前检查</h1><p>还有 '+missing.length+' 道未答，'+marked.length+' 道标疑。点题号返回原题，计时继续。</p>'+
      '<div class="examGrid">'+selected.questions.map((q,i)=>{
        const pending=missing.includes(i),flag=marked.includes(i);
        return button('locate:'+i,q.label+(pending?' · 未答':'')+(flag?' · 标疑':''),pending?'missing':flag?'marked':'');
      }).join('')+'</div><div class="examActions">'+button('return','继续作答','link')+button('submit',missing.length===selected.questions.length?'确认交空卷':missing.length?'仍要交卷（'+missing.length+' 题未答）':'确认交卷','primary')+'</div></section>');
    tick();
  }
  function comparable(q){
    return q?.type==='text'&&text(q.rubric)&&text(q.evidence)&&!challenged(attempt,q)&&attempt.status==='submitted';
  }
  function comparison(q,i){
    if(!comparable(q)||typeof Written==='undefined')return '';
    const last=attempt.practiceChecks?.[q.id];
    const prior=last?.reply?'<p class="examText">AI 对照　'+esc(last.reply)+'</p>':'';
    if(!Written.canAsk())return prior+'<small>开启文字答疑后可用 AI 对照要点</small>';
    const current=attempt.answers[q.id];
    const field='<div class="clarifyAnswer" '+(text(current)?'hidden':'')+'><textarea rows="2" maxlength="12000" aria-label="补述纸上答案" placeholder="念出纸上的答案，仅用于对照">'+esc(last?.extra||'')+'</textarea>'+Written.speech()+'</div>';
    return '<div class="examCheck">'+prior+field+'<div class="answerCheck">'+button('compare:'+i,last?'重新核对':'AI 批改','link')+
      '<span role="status"></span></div><small>仅向文字模型发送本题文字、作答与参考要点。'+(q.verified?'':'资料待核，')+'不改卷面分数。</small></div>';
  }
  async function compareExam(i){
    const q=selected.questions[i];
    if(!comparable(q)||!Written.canAsk())return;
    const area=body.querySelector('#examQ'+i+' .examCheck');
    const btn=area?.querySelector('[data-exam]'),field=area?.querySelector('textarea');
    const record=attempt,extra=field.value.trim(),answer=[record.answers[q.id],extra].filter(Boolean).join('\n');
    if(!text(answer)){field?.focus();return notice('请先打字或口述答案。');}
    const stem=q.stem||q.label+'（卷面图片未提供，仅对照给出的参考要点）';
    await Written.grade(btn,{stem,text:answer,reference:q.rubric,rubric:[]},(verdict,reply)=>{
      if(record!==attempt||view!=='result'||!comparable(q)||field.value.trim()!==extra)return false;
      if(verdict==='uncertain'){field.parentElement.hidden=false;field.focus({preventScroll:true});return true;}
      (record.practiceChecks??={})[q.id]={verdict,reply,extra};
      area.querySelector('.examText')?.remove();persist();
      field.parentElement.hidden=true;
      return true;
    });
  }
  function feedback(q,i){
    const grade=mark(q,attempt);
    const verified=!challenged(attempt,q)&&q.verified===true&&text(q.evidence);
    const key=q.key==null?'':q.type==='multi'?q.key.map(letter).join('、'):q.type==='single'?letter(q.key):format(q.key);
    const answer=attempt.answers[q.id],blank=!answered(q,answer);
    const choice=!blank&&q.type!=='text'?(Array.isArray(answer)?answer.map(letter).join('、'):letter(answer)):'';
    const grading=grade.self?(blank?'<p>未录入作答。纸上作答可对照给分点自评。</p>':'')+
      '<div class="examAssess"><label>自评 <input type="number" step="0.01" min="0" max="'+q.points+'" aria-label="'+esc(q.label)+' 自评分数" value="'+
      (grade.earned??'')+'"> / '+q.points+' 分</label>'+button('grade:'+i,'保存自评','link')+'</div>':'';
    const pending=!q.points?'分值待核':grade.self?'待自评':'待核';
    let reason='';
    if(!verified)reason=canGrade||challenged(attempt,q)?'评分依据待核，本题暂不计分。':'';
    else if(!q.points)reason='原资料未标明本题分值。';
    else if(grade.earned==null&&!grade.self)reason=attempt.answers[q.id]!==undefined&&!validAnswer(q,attempt.answers[q.id])?
      '作答记录格式异常，暂不计分。':'缺少可核对的给分规则，本题暂不计分。';
    const label=challenged(attempt,q)?'已标疑问':grade.self&&grade.earned!=null?'自评 '+grade.earned+' 分':
      !canGrade?'':grade.earned==null?pending:blank?'':'已得 '+grade.earned+' 分';
    const brief=key&&q.type!=='text'&&key.length<=30;
    return '<details class="examFeedback"'+(grade.self&&!blank&&grade.earned==null?' open':'')+'><summary>'+
      '<span>'+(blank?'未答':choice?'作答 '+esc(choice):'已作答')+'</span>'+
      (brief?'<span>'+(q.aiSuggested?'AI 建议 ':verified?'参考 ':'资料标注 ')+esc(key)+'</span>':'')+
      '<strong data-mark="'+i+'">'+label+'</strong></summary>'+
      (reason?'<p>'+reason+'</p>':'')+
      (key&&!brief?'<p class="examText">'+(q.aiSuggested?'AI 建议答案':verified?'参考答案':'原资料标注 · 待核')+'　'+esc(key)+'</p>':'')+
      (text(q.rubric)?'<p class="examText">'+(q.aiSuggested?'AI 建议答案':q.verified?'给分点':'参考答案')+'　'+typeset(q.rubric)+'</p>':'')+
      (text(q.explanation)?'<p class="examText">'+typeset(q.explanation)+'</p>':'')+
      (text(q.evidence)?'<small>'+esc(q.evidence)+'</small>':'')+grading+
      (removed(attempt,q.id)||(!grade.self&&grade.earned!=null&&(blank||grade.earned===0||attempt.flags?.[q.id]))?
        button('toggleDrill:'+i,removed(attempt,q.id)?'恢复重练':'移出重练','link examIssue'):'')+
      button('issue:'+i,challenged(attempt,q)?'已标为待核 · 撤销标记':'这题有问题','link examIssue')+'</details>';
  }
  function scoreLine(){
    const {earned,pending,unknown,self}=score(selected,attempt);
    if(!hasResponse(selected,attempt))return '未作答 · 不计成绩';
    if(!canGrade)return '已答 '+(selected.questions.length-checkList(selected,attempt).missing.length)+' / '+selected.questions.length+' · 仅供核对';
    const hasGrade=selected.questions.some(q=>mark(q,attempt).earned!=null&&(answered(q,attempt.answers[q.id])||mark(q,attempt).self));
    const hasSelf=selected.questions.some(q=>{const m=mark(q,attempt);return m.self&&m.earned!=null;});
    const known=hasGrade?'已得 '+earned+' 分'+(hasSelf?'（含自评 '+self+' 分）':''):'尚无已核分';
    return known+(pending?' · 待评 '+pending+' 分':'')+(unknown?' · '+unknown+' 题分值待核':'');
  }
  function askErase(){
    if(attempt?.status!=='submitted'||!state().attempts.includes(attempt))return;
    canGrade=!!selected&&scorable(selected);
    screen('erase','<strong>删除交卷记录</strong>',
      '<section class="examIntro"><h1>删除这一次交卷？</h1><p>'+esc(attempt.title)+'</p><p>'+
      esc(new Date(attempt.ended||attempt.started).toLocaleString('zh-CN')+(selected?' · '+scoreLine():''))+
      '</p><p class="dim">会删除这次的作答、成绩和随附的重练记录。原卷、其他交卷、暂停的草稿和独立收藏都会保留。</p>'+
      '<div class="examActions">'+button('keepAttempt','保留记录')+button('eraseAttempt','确认删除','link dangerLink')+'</div></section>');
  }
  function result(){
    clearInterval(ticker);scale=100;contrast=false;session=null;category='all';canGrade=scorable(selected);
    if(linkDrill(selected,attempt))persist();
    screen('result',button('list','试卷列表','link')+'<strong id="examScore">'+esc(scoreLine())+'</strong>'+button('back','返回学习','link'),
      '<div class="examResultTitle"><details class="examOrigin"><summary>'+esc(selected.subject)+' · 试卷信息</summary><div><h2>'+esc(selected.title)+'</h2><small>'+
      esc(date(attempt.started)+flags(attempt)+(attempt.timeout?' · 到时交卷':' · 已交卷'))+'</small><p>'+esc(selected.source)+'</p>'+
      (!canGrade?'<p>本卷缺少可靠的评分依据。资料标注只供核对，展开各题可查看出处。</p>':'')+'</div></details>'+
      (!canGrade?'<small class="examNote">资料标注仅供核对</small>':'') +button('erase','删除本次记录','link dangerLink')+filterBar()+
      (attempt.paper===oldIT&&selected.id===revisedIT?revisionNote:'')+'</div>'+content(true));
    adjust();
  }
  let pdfDraft;
  const answerTag=/^(?:[【\[]?(?:参考答案|正确答案|答案|答|解析|解答|解题思路|详解)[】\]]\s*[:：]?|(?:参考答案|正确答案|答案|解析|详解|解答|答)\s*[:：])/;
  function splitPaper(source){
    const rows=[];let page=1;
    for(const raw of source.split(/\r?\n/)){
      const line=raw.trim(),pos=line.match(/^## 第 (\d+) 页/);
      if(pos){page=Number(pos[1]);continue;}
      if(!line||/^(?:# (?!\d|第.{1,6}题)|原件 · |【需对照原件】)/.test(line))continue;
      const separated=line.replace(/^#{1,6}\s+/, '').replace(/(【(?:参考答案|答案|解析|详解|解答)】|(?:参考答案|正确答案|答案|解析)\s*[:：])/g,'\n$1')
        .replace(/(\s+|^)([A-HＡ-Ｈ][.．、）)])/g,'\n$2');
      for(const s of separated.split('\n').map(t=>t.trim()).filter(Boolean))rows.push({page,s});
    }
    return rows;
  }
  function layout(rows,marks){
    const tags=new Map(marks),qs=[],unassigned=[],keyLines=[];let q,field,shared='',mode='header';
    for(let i=0;i<rows.length;i++){
      const {page,s}=rows[i],kind=tags.get(i);
      if(kind==='keys'||mode==='keys'){mode='keys';keyLines.push(s);unassigned.push(s);continue;}
      if(kind==='material'){shared='';mode='material';}
      if(kind==='header')shared='';
      if(kind==='header')mode='header';
      if(['single','multi','text'].includes(kind)){
        q={page,number:s.match(/^第?\s*(\d{1,3})\s*[.、．题)]/)?.[1],stem:shared,opts:[],answer:'',why:'',kind};qs.push(q);mode='question';field='stem';
      }
      if(mode==='material'){shared+=(shared?'\n':'')+s;continue;}
      if(mode!=='question'){unassigned.push(s);continue;}
      if(kind==='answer'||kind==='why'||answerTag.test(s)){
        field=kind==='why'||/^(?:【)?(?:解析|详解)/.test(s)?'why':'answer';
        q[field]+=(q[field]?'\n':'')+s.replace(answerTag,'').trim();continue;
      }
      if(/^[A-Z]$/.test(kind||'')&&!['answer','why'].includes(field)){
        field='option';q.opts.push(s.replace(/^[A-ZＡ-Ｚ][.．、）)]\s*/,''));continue;
      }
      if(field==='option')q.opts[q.opts.length-1]+='\n'+s;
      else q[field]+=(q[field]?'\n':'')+s;
    }
    // A number and letter(s) on a separate key sheet can be paired only when both are unique.
    if(mode==='keys'){
      const keys=new Map();
      for(const line of keyLines){
        const value=line.normalize('NFKC').replace(/^(?:参考)?答案\s*[:：]?\s*/,'');
        if(!/^(?:\d{1,3}\s*[.、:)]?\s*[A-H]{1,8}(?:[\s,;、]+|$))+$/i.test(value))continue;
        for(const match of value.matchAll(/(\d{1,3})\s*[.、:)]?\s*([A-H]{1,8})/gi)){
          const n=Number(match[1]);keys.set(n,keys.has(n)?null:match[2].toUpperCase());
        }
      }
      for(const [n,k] of keys){
        const candidates=qs.filter(q=>Number(q.number)===n);
        if(k&&candidates.length===1){
          const q=candidates[0];
          if(!q.answer&&q.kind!=='text'&&(q.kind==='multi'||k.length===1)&&[...k].every(c=>c.charCodeAt(0)-65<q.opts.length))q.answer=k;
        }
      }
    }
    return {qs,unassigned};
  }
  function paperQuestion(q,i){
    const question={id:'q'+(i+1),type:q.kind,stem:q.stem.trim(),verified:false};
    requireValue(text(question.stem),'第 '+(i+1)+' 题缺少题干。');
    requireValue(![question.stem,...q.opts].some(t=>/【(?:答案|参考答案|解析|详解)】|(?:正确答案|答案|解析)\s*[:：]/.test(t)),'第 '+(i+1)+' 题还有答案或解析混在卷面中，请移到下方。');
    if(q.kind!=='text'){
      question.options=q.opts;
      if(q.answer){
        const key=q.answer.normalize('NFKC').toUpperCase().replace(/[\s,，、。.;；]/g,'');
        requireValue(/^[A-Z]+$/.test(key)&&(q.kind==='multi'||key.length===1),'第 '+(i+1)+' 题的答案请只保留选项字母，理由填在解析里。');
        const indices=[...key].map(c=>c.charCodeAt(0)-65);
        question.key=q.kind==='single'?indices[0]:indices;
      }
    }else{
      requireValue(!q.opts.length,'第 '+(i+1)+' 题有选项，请改为选择题或把材料移到题干。');
      if(q.answer)question.rubric=q.answer;
    }
    if(q.why)question.explanation=q.why;
    question.evidence='原卷第 '+q.page+' 页起 · '+(q.ai?'AI 建议答案，不计分':q.answer?'整理稿参考答案，未核分':'原卷未定位答案');
    question.aiSuggested=!!q.ai;
    return question;
  }
  function pdfStart(file){
    pdfDraft={...file,subject:['信息技术','物理','化学','生物','政治','历史','地理','数学','英语','语文'].find(s=>file.title.includes(s))||'',minutes:'',marks:[],at:0};
    screen('pdf',button('pdfCancel','取消','link')+'<strong>整理试卷</strong>'+button('pdfPlan','检查费用','primary'),
      '<section class="examIntro pdfEdit"><h2>'+esc(file.title)+'</h2><p>先核对本机读到的文字。扫描识别可能漏掉符号，图形不会传给模型。含图的题请补齐材料再导入。</p><p>AI 只划分题干、选项和答案，不会在这一步作答。下一步确认费用后才会发送文字。</p><textarea id="pageSource" rows="18" aria-label="试卷原文">'+esc(file.pdf)+'</textarea></section>');
  }
  function pdfReview(){
    const d=pdfDraft;
    screen('pdf',button('pdfCancel','取消','link')+'<strong>核对试卷 · '+d.qs.length+' 题</strong>'+button('pdfSave','保存试卷','primary'),
      '<section class="examIntro pdfEdit"><label>试卷名称<input id="pdfTitle" value="'+esc(d.title)+'"></label><div class="pdfPair"><label>科目<input id="pdfSubject" value="'+esc(d.subject)+'"></label><label>时长（分钟）<input id="pdfMinutes" type="number" min="1" max="480" value="'+esc(d.minutes)+'"></label></div>'+
      '<details><summary>查看提取原文和未分配内容</summary><p class="examText">'+esc(d.unassigned.join('\n'))+'</p><hr><p class="examText">'+esc(d.pdf)+'</p></details>'+
      '<p>请对照原卷检查题号、图表、选项和答案。整理稿用于练习和交卷后核对，不自动计分。</p><div id="pdfGaps"></div>'+
      d.qs.map((q,i)=>'<article><b>第 '+(i+1)+' 题 · 原卷第 '+q.page+' 页起</b><select aria-label="第 '+(i+1)+' 题题型">'+['单选题','多选题','书面题'].map((v,k)=>'<option '+(['single','multi','text'][k]===q.kind?'selected':'')+'>'+v+'</option>').join('')+'</select>'+
      ['题干和材料','选项，每行一个，按原顺序','参考答案，选择题填字母','解析'].map((v,k)=>'<label>'+v+(k===2&&q.ai?' · AI 建议':'')+'<textarea rows="'+[4,4,2,2][k]+'">'+esc([q.stem,q.opts.map(t=>t.replace(/\n/g,' ')).join('\n'),q.answer,q.why][k])+'</textarea></label>').join('')+
      (!q.answer?'<label><input type="checkbox" class="needKey" checked> 缺答案时允许选择此题补答</label>':'')+'</article>').join('')+
      '<label><input id="pdfChecked" type="checkbox"> 已对照原卷核对题目完整，题干和选项中没有答案</label></section>');
    function refresh(){
      const missing=[];
      body.querySelectorAll('article').forEach((row,i)=>{if(!row.querySelectorAll('textarea')[2].value.trim())missing.push(i+1);});
      body.querySelector('#pdfGaps').innerHTML=missing.length?'<p>第 '+missing.join('、')+' 题没有定位到答案。要用 AI 试答吗？也可以留空保存。</p>'+button('pdfQuote','查看补答费用','link'):'<p>每道题都有参考答案，请核对来源。</p>';
    }
    body.querySelector('.pdfEdit').oninput=()=>{const ok=body.querySelector('#pdfChecked');if(document.activeElement!==ok)ok.checked=false;refresh();};
    refresh();
  }
  function readPDF(){
    const d=pdfDraft;d.subject=body.querySelector('#pdfSubject').value.trim();d.title=body.querySelector('#pdfTitle').value.trim();d.minutes=body.querySelector('#pdfMinutes').value;
    body.querySelectorAll('article').forEach((row,i)=>{
      const [stem,options,answer,why]=Array.from(row.querySelectorAll('textarea'),a=>a.value.trim());
      Object.assign(d.qs[i],{stem,opts:options.split('\n').map(t=>t.trim()).filter(Boolean),answer,why,kind:['single','multi','text'][row.querySelector('select').selectedIndex],need:!answer&&row.querySelector('.needKey')?.checked!==false});
    });
  }
  async function pdfAction(op){
    const d=pdfDraft;
    if(op==='pdfCancel'){pdfDraft=null;return list();}
    if(op==='pdfBack')return pdfReview();
    if(op==='pdfSave'){
      readPDF();requireValue(body.querySelector('#pdfChecked').checked,'请先核对完整性，在末尾确认。');
      const raw=JSON.stringify({version:1,title:d.title,subject:d.subject,minutes:Number(d.minutes),source:d.source,questions:d.qs.map(paperQuestion)});
      const p=parse({raw,id:'preview'});bar.querySelectorAll('button').forEach(el=>el.disabled=true);let id;try{id=await host('examPDFSave',{raw});}finally{bar.querySelectorAll('button').forEach(el=>el.disabled=false);}
      if(pdfDraft!==d)return;
      p.id=id;papers.set(id,p);pdfDraft=null;return prepare(p);
    }
    if(op==='pdfPlan'||op==='pdfQuote'){
      const controls=body.querySelectorAll('textarea,select,input');
      requireValue(Tutor.enabled('chat'),'请先在设置中开启文字模型，并设置答疑预算。');
      if(op==='pdfPlan'){
        d.source=d.origin||d.title;d.pdf=body.querySelector('#pageSource').value;d.rows=splitPaper(d.pdf);
        d.queue=[];d.type='paperLayout';
        for(let i=0;i<d.rows.length;){
          const start=i,lines=[];let n=0;
          while(i<d.rows.length&&lines.length<150&&n<6200){
            const s=d.rows[i].s;n+=s.length;lines.push((lines.length+1)+' '+s);i++;
          }
          d.queue.push({start,payload:{lines}});
        }
      }else{
        readPDF();d.type='paperAnswer';d.queue=d.qs.filter(q=>q.need).map(q=>{paperQuestion(q,d.qs.indexOf(q));return {q,payload:{stem:q.stem,options:q.opts,kind:q.kind}};});
      }
      requireValue(d.queue.length&&d.queue.length<=500,'没有可处理的文字或题目，请检查选择。');
      let cost=0;
      controls.forEach(el=>el.disabled=true);
      try{
        for(const item of d.queue){
          if(d!==pdfDraft)return;
          cost+=await host('examEstimate',{type:d.type,content:JSON.stringify(item.payload)});
        }
      }finally{controls.forEach(el=>el.disabled=false);}
      if(pdfDraft!==d)return;
      const title=d.type==='paperLayout'?'分区整理':'AI 补答';
      screen('pdf',button('pdfCancel','取消','link')+'<strong>'+title+'</strong>', '<section class="examIntro"><h2>'+d.queue.length+(d.type==='paperLayout'?' 段原卷文字':' 道缺答题')+'</h2><p>发送给 '+esc(Tutor.provider())+'，共预留 ¥'+(cost/1e6).toFixed(6)+'。AI 建议答案会单独标注，不参与计分。</p>'+button('pdfRun','确认付费'+title,'primary')+button(d.type==='paperLayout'?'pdfEdit':'pdfBack','返回核对','link')+'</section>');
      return;
    }
    if(op==='pdfEdit')return pdfStart({title:d.title,pdf:d.pdf,origin:d.origin});
    if(op!=='pdfRun'||!d?.queue?.length)return;
    const run=body.querySelector('[data-exam="pdfRun"]');run.disabled=true;
    try{
      while(d.queue.length&&pdfDraft===d&&visible()){
        const item=d.queue[0];notice('正在处理，还剩 '+d.queue.length+' 项');
        const result=await Tutor.ask(d.type,item.payload);
        if(pdfDraft!==d||!visible())return;
        if(item.q){
          if(result.answer)Object.assign(item.q,{answer:result.answer,ai:true});
          item.q.why=[item.q.why,result.why?'AI 建议 · '+result.why:''].filter(Boolean).join('\n');
        }else{
          let last=0;
          for(const [i,k] of result.marks){
            requireValue(Number.isInteger(i)&&i>last&&i<=item.payload.lines.length&&/^(?:header|single|multi|text|answer|why|material|keys|[A-Z])$/.test(k),'AI 返回的分区不完整，请重试当前段。');last=i;
          }
          d.marks.push(...result.marks.map(([i,k])=>[i-1+item.start,k]));
        }
        d.queue.shift();
      }
      if(pdfDraft!==d||!visible())return;
      notice('');
      if(d.type==='paperLayout'){
        Object.assign(d,layout(d.rows,d.marks));
        if(!d.qs.length){pdfStart(d);throw Error('没有辨认出题号，请检查原文和分页。');}
      }
      pdfReview();
    }catch(e){run.disabled=false;run.textContent='付费重试剩余部分';if(d.type==='paperAnswer'&&d.queue.length)pdfReview();throw e;}
  }

  async function importFile(){
    const requested=view==='missing'?attempt:null,room=dialog;
    const raw=await host('examImport',{restore:!!requested});
    if(!raw)return;
    if(room!==dialog||!visible()||requested!==attempt){await host('examDiscard');return;}
    if(raw.pdf&&!requested)return pdfStart(raw);
    if(Array.isArray(raw)){
      if(requested||view!=='list')throw Error('请单独选择原来的试卷。');
      const batch=new Map();
      try{
        for(const file of raw){
          if(papers.has(file.id)||batch.has(file.id))continue;
          try{const paper=parse(file);batch.set(paper.id,paper);}
          catch(e){throw Error((file.name||'试卷')+' · '+e.message+' 本批未导入。');}
        }
      }catch(e){await host('examDiscard');throw e;}
      if(!batch.size){await host('examDiscard');notice('所选试卷都已在库中。');return;}
      pendingImport=batch;
      const skipped=raw.length-batch.size;
      screen('batch',button('list','取消','link')+'<strong>导入试卷</strong>'+button('saveBatch','导入 '+batch.size+' 份','primary'),
        '<section class="examIntro"><h1>确认试卷</h1><p class="dim">共 '+batch.size+' 份'+
        (skipped?' · 已跳过 '+skipped+' 份重复试卷':'')+'。导入后不会开始计时。</p>'+
        [...batch.values()].map(p=>'<p>'+esc(p.title)+'<br><small class="dim">'+esc(p.subject)+' · '+p.questions.length+' 题 · '+p.minutes+' 分钟</small></p>').join('')+'</section>');
      return;
    }
    let p;
    try{p=parse(raw);}catch(e){await host('examDiscard');throw e;}
    if(requested&&p.id!==requested.paper&&!(requested.paper===oldIT&&p.id===revisedIT))
      throw Error('请选择本次考试所用的原文件。');
    await host('examCommit',{id:p.id});
    if(room!==dialog)return;
    papers.set(p.id,p);
    if(!visible()||requested!==attempt)return;
    if(requested){
      if(requested.status!=='submitted')return open(requested.paper);
      selected=papers.get(paperKey(requested.paper));
      return result();
    }
    if(view==='list')choosePaper(papers.get(paperKey(p.id)));
  }
  async function handle(op){
    const [name,id]=op.split(':');
    const now=Date.now();
    if(expire(attempt,now)){persist();return selected?result():unavailable();}
    notice('');
    const store=state();
    // A mouse click or keyboard shortcut can arrive before WebKit dispatches the last scroll.
    if(view==='writing'&&(name==='pause'||name==='check'||name==='leave'||name==='switch')){
      if(selected.split){
        const sheets=body.querySelector('.examSheets'),inputs=body.querySelector('.examInputs');
        attempt.position=Math.round(sheets.scrollTop);
        attempt.horizontal=Math.round(sheets.scrollLeft);
        attempt.sidePosition=Math.round(inputs.scrollTop);
      }else attempt.position=Math.round(body.scrollTop);
      if(name==='check')persist();
    }
    if(name==='page'&&['writing','drill','result','preview'].includes(view))return jumpSheet(Number(id));
    if(['smaller','larger','fit','contrast'].includes(name))return adjust(name);
    if(view==='pdf'&&name==='pdfCancel'&&importing){pdfDraft=null;list();notice('已停止后续请求，已发送的部分可能计费。');return;}
    if(importing)return;
    if(view==='pdf'&&name.startsWith('pdf')){
      importing=true;try{await pdfAction(name);}finally{importing=false;}return;
    }
    if(name==='import'){
      importing=true;
      try{await importFile();}finally{importing=false;}
      return;
    }
    if(name==='saveBatch'&&view==='batch'&&pendingImport){
      const batch=pendingImport,room=dialog,collection=papers;
      importing=true;
      let saved=0;
      try{
        for(const p of batch.values()){
          if(batch!==pendingImport||room!==dialog||!visible())return;
          notice('正在导入 '+(saved+1)+' / '+batch.size);
          await host('examCommit',{id:p.id});
          collection.set(p.id,p);saved++;
        }
        if(batch===pendingImport){discardBatch();list();notice('已导入 '+saved+' 份试卷。');}
      }catch(e){
        if(batch===pendingImport){discardBatch();list();notice('已导入 '+saved+' 份。'+e.message+' 请重新选择，已有试卷会跳过。');}
      }finally{importing=false;}
      return;
    }
    if(view==='batch'&&name==='list')discardBatch();
    if(name==='back')return close();
    if(name==='erase'&&['missing','result'].includes(view))return askErase();
    if(view==='erase'){
      if(name==='keepAttempt')return list();
      const owner=attempt,index=store.attempts.indexOf(owner);
      if(name!=='eraseAttempt'||index<0||owner.status!=='submitted'||importing)return;
      importing=true;
      try{
        const previous=store.erased;
        const key=owner.attemptID||[owner.paper,owner.started,owner.ended??0].join(':');
        store.attempts.splice(index,1);
        store.erased=[...new Set([...(previous||[]),key])];
        let saved=false;
        try{saved=await persist()}finally{
          if(!saved){
            if(previous===undefined)delete store.erased;else store.erased=previous;
            store.attempts.splice(index,0,owner);notice('未能保存，已保留这次交卷。');
          }
        }
        if(saved){attempt=null;list();notice('已删除这次交卷记录，原卷仍可使用。');}
      }finally{importing=false;}
      return;
    }
    if(name==='abandon'&&['paused','missing'].includes(view)&&attempt?.status==='paused'){
      return screen('discard','<strong>已暂停</strong>',
        '<section class="examIntro"><h1>放弃本次作答？</h1><p>只清除这次的答案和计时，不交卷、不计分。试卷和往次成绩都会保留。</p>'+
        '<div class="examActions">'+button('cancelDiscard','保留作答')+button('confirmDiscard','确认放弃','link')+'</div></section>');
    }
    if(view==='discard'&&attempt?.status==='paused'){
      if(name==='cancelDiscard')return selected?paused():unavailable();
      const owner=attempt,index=store.attempts.indexOf(owner);
      if(name!=='confirmDiscard'||index<0)return;
      importing=true;
      try{
        store.attempts.splice(index,1);
        if(await persist()){list();notice('已放弃本次作答。');}
        else{
          store.attempts.splice(index,0,owner);
          selected?paused():unavailable();
          notice('未能保存更改，已保留本次作答。');
        }
      }finally{importing=false;}
      return;
    }
    if(name==='missingSubmit'&&view==='missing'&&attempt&&attempt.status!=='submitted'){
      if(attempt.status==='paused')resume(attempt,now);
      submit(attempt,now);clearInterval(ticker);persist();attempt=null;return list();
    }
    if(!active()){
      if(name==='list'){attempt=selected=null;return list();}
      if(name==='switch'&&view==='paused')return saveAndLeave(true);
      if(name==='draft'&&view==='list'){
        const a=store.attempts[Number(id)];
        if(a?.status!=='paused')return;
        attempt=a;selected=papers.get(paperKey(a.paper));
        return selected?paused():unavailable();
      }
      if(name==='preview'&&['list','prepare','paused'].includes(view))return preview(papers.get(id));
      if(name==='prep')return choosePaper(papers.get(id));
      if(name==='later'&&view==='prepare'){
        if(!store.later.some(x=>paperKey(x)===selected.id))store.later.push(selected.id);
        persist();close();return;
      }
      if(name==='start'&&view==='prepare'){
        if(draft(selected.id))return choosePaper(selected);
        attempt=start(selected,now);store.attempts.unshift(attempt);
        store.later=store.later.filter(x=>paperKey(x)!==selected.id);persist();return paper();
      }
      if(name==='history'&&store.attempts[Number(id)]?.status==='submitted'){
        attempt=store.attempts[Number(id)];selected=papers.get(paperKey(attempt.paper));
        return selected?result():unavailable();
      }
      if(view==='drill'){
        if(name==='report')return result();
        if(name==='checkOne')return checkOne(Number(id));
      }
      if(view==='result'){
        if(name==='compare')return compareExam(Number(id));
        if(name==='filter')return filterResult(id);
        if(name==='redo'||name==='due')return startDrill(name==='due');
        if(name==='toggleDrill'&&changeDrill(selected,attempt,Number(id))){
          const q=selected.questions[id],node=body.querySelector('#examQ'+id+' .examFeedback');
          node.outerHTML=feedback(q,id);
          const fresh=body.querySelector('#examQ'+id+' .examFeedback');
          fresh.open=true;
          fresh.querySelector('[data-exam^=toggleDrill]')?.focus({preventScroll:true});
          body.querySelector('.resultTools').outerHTML=filterBar();
          notice(removed(attempt,q.id)?'已移出本卷重练，原卷成绩保留。':'已恢复重练。');
          await persist();return;
        }
        if(name==='issue'&&issue(selected,attempt,Number(id))){
          const q=selected.questions[id];
          const question=body.querySelector('#examQ'+id);
          question.querySelector('.examCheck')?.remove();
          question.querySelector('.examFeedback').outerHTML=(q.type==='text'?comparison(q,Number(id)):'')+feedback(q,id);
          bar.querySelector('#examScore').textContent=scoreLine();persist();
          if(category!=='all')filterResult(category);else body.querySelector('.resultTools').outerHTML=filterBar();
          notice(challenged(attempt,q)?'已标为待核，暂不计分或安排重练。':'已撤销标记，按原作答重新核对。');return;
        }
      }
      if(name==='grade'&&view==='result'){
        const q=selected.questions[id],el=body.querySelector('#examQ'+id+' input[type=number]');
        if(!assess(attempt,q,el.valueAsNumber))return notice('请输入 0 到 '+q.points+' 之间的分值，最多两位小数。');
        body.querySelector('[data-mark="'+id+'"]').textContent='自评 '+el.valueAsNumber+' 分';
        bar.querySelector('#examScore').textContent=scoreLine();persist();
        if(category!=='all')filterResult(category);else body.querySelector('.resultTools').outerHTML=filterBar();
        return;
      }
    }
    const leaving=(name==='leave'||name==='switch')&&(view==='writing'||view==='check');
    const pausing=name==='pause'&&(view==='writing'||view==='missing');
    if((leaving||pausing)&&pause(attempt,now)){
      if(view==='missing'){unavailable();return saveAndLeave();}
      paused();
      if(leaving)return saveAndLeave(name==='switch');
      persist();return;
    }
    if(name==='resume'&&view==='paused'&&!active()&&resume(attempt,now)){persist();return paper();}
    if(name==='flag'&&view==='writing'){
      const qid=selected.questions[id].id;
      attempt.flags??={};
      const flag=attempt.flags[qid]=!attempt.flags[qid];
      const el=body.querySelector('#examQ'+id+' .examFlag');
      el.setAttribute('aria-pressed',String(flag));el.textContent=flag?'已标疑':'标疑';
      persist();return;
    }
    if(name==='check'&&view==='writing')return inspect();
    if(view==='check'){
      if(name==='locate'||name==='return')return paper(id);
      if(name==='submit'){submit(attempt,now);persist();return result();}
    }
  }
  return {changeDrill,filterPapers,splitPaper,layout,paperQuestion,init,open,visible,leaveList:()=>{if(visible()&&dialog.dataset.place)close();},suggestion,inspectResult,issue,linkDrill,upcomingDrills,practiceAnswer,dueIDs,parse,start,remaining,submit,expire,pause,resume,record,checkList,assess,score};
})();
if(typeof module!=='undefined')module.exports=Exam;
