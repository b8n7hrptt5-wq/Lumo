'use strict';
// The same portable file is validated on every device. Course content never becomes code.
const Relay = (() => {
  const limit = 10 * 1024 * 1024;
  function fail(message) { throw Error(message); }
  function cleanCourse(course) {
    const book = Core.parse({id:'unit',ext:'json',raw:JSON.stringify(course)});
    if (book.advancedSections || book.originalSections) Editions.unpack(book);
    if (book.questions.length>2000 || book.volume!=null && typeof book.volume!=='string') fail('请检查单元信息和题量。');
    delete book.id; delete book.slot;
    return book;
  }
  function record(course, p={}) {
    if(!p || typeof p!=='object') fail('无法读取学习记录。');
    const sections=course.sections, questions=course.questions;
    const valid=(n,rows)=>Number.isInteger(n)&&n>=0&&n<rows.length;
    const list=arr=>{
      if(arr===undefined)return [];
      if(!Array.isArray(arr)||!arr.every(n=>valid(n,sections)))fail('小节记录与课程不符。');
      return [...new Set(arr)];
    };
    const answers={};
    for(const [key,val] of Object.entries(p.answers??{})){
      const i=Number(key),q=questions[i];
      if(!valid(i,questions)||String(i)!==key||!q)fail('练习编号无效。');
      if(q.kind==='written' ? typeof val!=='string'||!val.trim()||val.length>5000 : !valid(val,q.options))fail('作答内容无效。');
      answers[i]=val;
    }
    const notes={};
    for(const [index,note] of Object.entries(p.notes??{})){
      if(!valid(Number(index),sections)||String(Number(index))!==index||typeof note!=='string'||note.length>5000)fail('笔记格式不正确。');
      notes[index]=note;
    }
    if(!valid(p.page??0,sections))fail('阅读位置无效。');
    const cards={},finished={},noteTimes={};
    for(const [index,time] of Object.entries(p.noteTimes||{})){
      if(notes[index]&&Number.isSafeInteger(time)&&time>0&&time<=Date.now())noteTimes[index]=time;
    }
    for(const [key,value] of Object.entries(p.cards||{})){
      if(valid(Number(key),questions)&&String(+key)===key&&Number.isSafeInteger(value?.due)&&value.due>=0&&value.due<8640000000000000&&Number.isInteger(value.days)&&value.days>=0&&value.days<=180)cards[key]={days:value.days,due:value.due};
    }
    for(const [key,time] of Object.entries(p.finished||{})){
      if(valid(+key,sections)&&String(+key)===key&&Number.isSafeInteger(time)&&time>0&&time<=Date.now()+86400000)finished[key]=time;
    }
    const history=(Array.isArray(p.history)?p.history:[]).filter(x=>{
      if(!valid(x?.j,questions)||!Number.isSafeInteger(x.at)||x.at<1||x.at>8640000000000000)return false;
      const q=questions[x.j];return q.kind==='written'?typeof x.answer==='string'&&x.answer.length<=5000:valid(x.answer,q.options);
    }).map(({j,at,answer})=>({j,at,answer}));
    const omitted=Array.isArray(p.omitted)?p.omitted.filter(n=>valid(n,questions)):[];
    const readAt=Number.isSafeInteger(p.readAt)&&p.readAt>0&&p.readAt<=Date.now()+86400000?p.readAt:0;
    return {noteTimes,history,omitted,readAt,removedCards:Array.isArray(p.removedCards)?p.removedCards.filter(n=>valid(n,questions)):[],course,page:p.page??0,done:list(p.done),stars:list(p.stars),answers,notes,cards,finished};
  }
  function snapshot(obj,local=false) {
    if(obj?.format!=='lumo-relay'||obj.version!==1||!Array.isArray(obj.books)||obj.books.length>500||
      !Number.isInteger(obj.current)||obj.current<0||obj.current>=Math.max(1,obj.books.length))
      fail('不支持这份接力文件，原有课程未改变。');
    if(obj.practiceRoom!=null){
      if(typeof obj.practiceRoom!=='string'||obj.practiceRoom.length>4000000)fail('专题记录格式或大小不符。');
      if(!local)PracticeRoom.parse(obj.practiceRoom);
    }
    return {format:'lumo-relay',version:1,current:obj.current,books:obj.books.map(row=>record(cleanCourse(row.course),row)),
      summaryScope:local&&/^[0-9a-f-]{36}$/.test(obj.summaryScope)?obj.summaryScope:crypto.randomUUID(),
      privatePreferences:local&&typeof obj.privatePreferences?.text==='string'?{text:obj.privatePreferences.text.slice(0,600),enabled:obj.privatePreferences.enabled===true}:null,
      paperStudy:StudySchedule.paperState(obj.paperStudy),
      fixedStudy:StudySchedule.fixedRows(obj.fixedStudy),
      studyLimits:Object.fromEntries(Object.entries(obj.studyLimits||{}).filter(([d,m])=>StudySchedule.valid(d)&&Number.isInteger(m)&&m>=0&&m<=480)),
      practiceRoom:typeof obj.practiceRoom==='string'&&obj.practiceRoom.length<=4000000?obj.practiceRoom:'',
      calendarView:StudySchedule.views.includes(obj.calendarView)?obj.calendarView:'今天',
      dailyMinutes:Number.isInteger(obj.dailyMinutes)&&obj.dailyMinutes>=1&&obj.dailyMinutes<=480?obj.dailyMinutes:60,
      subjectDates:Object.fromEntries(Object.entries(obj.subjectDates||{}).filter(([name])=>obj.books.some(b=>b.course.subject===name)).map(([name,x])=>{
        const valid=StudySchedule.valid,exam=String(x?.exam||'');
        return [name,{learn:valid(x?.learn)?x.learn:'',review:valid(x?.review)?x.review:'',
          exam:valid(exam)||valid(exam.slice(0,10))&&/^T([01]\d|2[0-3]):[0-5]\d$/.test(exam.slice(10))?exam:''}];
      })),
      exam:/^\d{4}-\d\d-\d\d$/.test(obj.exam)&&Number.isFinite(Date.parse(obj.exam))?obj.exam:'',
      look:Number.isInteger(obj.look)&&obj.look>=0&&obj.look<costumes.length?obj.look:3};
  }
  const empty=()=>snapshot({format:'lumo-relay',version:1,current:0,books:[]});
  function checkSize(state){
    if(new Blob([JSON.stringify(state)]).size>limit)fail('接力库总大小上限为 10 MiB，请先导出，再整理课程。');
    return state;
  }
  function add(state,courses){
    const known=new Set(state.books.map(row=>JSON.stringify(row.course)));
    const next={...state,books:[...state.books]};
    for(const b of courses){
      const book=cleanCourse(b),key=JSON.stringify(book);
      if(known.has(key))continue;
      known.add(key);next.books.push(record(book));
    }
    if(next.books.length===state.books.length)fail('这些课程已经在目录里了。');
    if(next.books.length>500)fail('接力库最多收录 500 个单元。');
    next.current=state.books.length;
    return checkSize(next);
  }
  async function prepare(state,files){
    if(!files.length||files.length>100||files.reduce((n,f)=>n+f.size,0)>limit)fail('每次最多 100 份文件，合计 10 MiB。');
    const units=[];
    for(const file of files){
      const ext=file.name.split('.').pop().toLowerCase();
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(ext==='jsonl'){
        for(const line of raw.split(/\r?\n/))if(line.trim())units.push(JSON.parse(line));
      }else if(ext==='json'){
        const data=JSON.parse(raw);
        if(data?.format==='lumo-relay'){
          if(files.length!==1)fail('接力文件需要单独导入。');
          const incoming=snapshot(data);
          if(data.chapterOnly===true&&incoming.books.length===1){
            const row=incoming.books[0],b=row.course;
            const same=state.books.findIndex(({course:c})=>c.subject===b.subject&&c.title===b.title&&(c.volume||'')===(b.volume||''));
            const next={...state,books:state.books.slice()};
            if(same<0){
              if(next.books.length>=500)fail('最多可保存 500 个单元。');
              next.current=next.books.push(row)-1;
            }else{
              const old=state.books[same];
              const shape=c=>JSON.stringify(c.sections.map(s=>[s.id,s.title,s.body,s.table,s.after]));
              if(shape(old.course)!==shape(b))fail('有不同内容的同名章节，本机讲义未更改。');
              next.current=same;
              next.books[same]={...old,page:row.page,stars:[...new Set([...old.stars,...row.stars])]};
            }
            return {restore:false,chapter:true,next:checkSize(next)};
          }
          return {restore:true,next:checkSize(incoming)};
        }
        units.push(data);
      }else if(ext==='md'||ext==='txt')units.push(Core.parse({name:file.name,id:'new',raw,ext}));
      else fail('请选择 JSON、JSONL、Markdown 或 TXT 文件。');
    }
    return {restore:false,next:add(state,units)};
  }
  let db;
  async function open(){
    db=await new Promise((ok,no)=>{
      const req=indexedDB.open('LumoRelay',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('library');
      req.onerror=()=>no(req.error);
      req.onsuccess=()=>ok(req.result);
    });
    const saved=await get('current');
    const current=saved?snapshot(saved,true):empty();
    if(saved&&!saved.summaryScope)await save(current);
    return current;
  }
  function get(key){
    return new Promise((ok,no)=>{
      const req=db.transaction('library').objectStore('library').get(key);
      req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
    });
  }
  function save(state,previous){
    return new Promise((ok,no)=>{
      checkSize(state);
      const tx=db.transaction('library','readwrite');
      tx.oncomplete=()=>ok();tx.onabort=()=>no(tx.error||Error('保存失败'));
      const store=tx.objectStore('library');
      if(previous)store.put({...previous,privatePreferences:null},'previous');
      store.put(state,'current');
    });
  }
  // Separate local snapshots keep model responses out of course transfers and backups.
  function saveReports(scope,reports){
    return new Promise((ok,no)=>{
      const tx=db.transaction('library','readwrite');
      tx.oncomplete=()=>ok();tx.onabort=()=>no(Error('报告保存失败，请检查本机存储。'));
      tx.objectStore('library').put(reports,'summaries/'+scope);
    });
  }
  return {empty,open,get,save,saveReports,snapshot,add,prepare};
})();
