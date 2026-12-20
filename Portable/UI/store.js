'use strict';
// The same portable file is validated on every device. Course content never becomes code.
const Relay = (() => {
  const limit = 10 * 1024 * 1024;
  function fail(message) { throw Error(message); }
  function cleanCourse(course) {
    const book = Core.parse({id:'unit',ext:'json',raw:JSON.stringify(course)});
    if (book.advancedSections || book.originalSections) Editions.unpack(book);
    if (book.questions.length>2000 || book.volume!=null && typeof book.volume!=='string') fail('请检查单元信息和题量。');
    for(const group of [book.sections,book.advancedSections,book.originalSections]) {
      if (!group) continue;
      if(group.some(s=>s.demo || (s.model && s.model!=='motion')))
        fail('这节课含有接力版暂不支持的模型，请在 Mac 完整版中打开。');
    }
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
    return {course,page:p.page??0,done:list(p.done),stars:list(p.stars),answers,notes};
  }
  function snapshot(obj) {
    if(obj?.format!=='lumo-relay'||obj.version!==1||!Array.isArray(obj.books)||obj.books.length>500||
      !Number.isInteger(obj.current)||obj.current<0||obj.current>=Math.max(1,obj.books.length))
      fail('不支持这份接力文件，原有课程未改变。');
    return {format:'lumo-relay',version:1,current:obj.current,books:obj.books.map(row=>record(cleanCourse(row.course),row)),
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
          return {restore:true,next:checkSize(snapshot(data))};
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
    return saved?snapshot(saved):empty();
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
      if(previous)store.put(previous,'previous');
      store.put(state,'current');
    });
  }
  return {empty,open,get,save,snapshot,add,prepare};
})();
