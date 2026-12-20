'use strict';
// Exchange one selected chapter with the portable reader, without opening another library.
globalThis.CourseTransfer=(()=>{
 function course(b){
   const {subject,title,volume,source}=b;
   if(b.sections.some(s=>s.originalPage?.hasText===false))throw Error('这一章含扫描原页，文件传课仅支持有正文的章节。');
   const sections=b.sections.map(({id,title,body,table,after,model})=>({id,title,body,table,after:after?.length?after:undefined,model:model==='motion'?model:undefined}));
   const result={version:1,subject,title,volume:volume||undefined,source,sections,questions:[]};
   Core.parse({raw:JSON.stringify(result),id:'transfer',ext:'json'});
   return result;
 }
 function pack(b,progress){
   const page=Math.max(0,b.sections.findIndex(s=>s.id===progress?.positions?.book?.section));
   const stars=b.sections.flatMap((s,i)=>progress?.stars?.includes(s.id)?[i]:[]);
   return JSON.stringify({format:'lumo-relay',version:1,chapterOnly:true,current:0,books:[{course:course(b),page,stars}]});
 }
 function decode(raw){
   const d=JSON.parse(raw);
   if(d?.format!=='lumo-relay'||d.version!==1||!Array.isArray(d.books)||!d.books.length||d.books.length>500||!d.books[d.current]||!Number.isInteger(d.current))throw Error('请选择从 Lumo 导出的传课文件。');
   return {current:d.current,rows:d.books.map(r=>{
     const b=course(r.course),ok=i=>Number.isInteger(i)&&i>=0&&i<b.sections.length;
     if(!ok(r.page)||!Array.isArray(r.stars)||!r.stars.every(ok))throw Error('文件里的位置或收藏与讲义不一致。');
     return {b,page:r.page,stars:r.stars};
   })};
 }
 function open(){
   if(Exam.visible())return toast('请先暂停模考。');
   snapshot();
   show('<div class="chapterTransfer"><h2>传送讲义</h2><p class="transferIntro">将这一章存成文件，用隔空投送或云盘传给另一台设备。</p><div class="transferRow"><h3>发到另一台设备</h3><select aria-label="选择要发送的章节"></select><p class="transferPosition"></p><button class="primary">导出文件</button></div><div class="transferRow"><h3>从另一台设备接收</h3><button class="link">选择文件…</button><div class="incoming"></div></div><small class="dim">包含正文、表格、阅读位置和收藏。练习、批注和外部模型留在原设备。文件未加密，请只发给自己的设备。</small><p role="status"></p></div>');
   const root=panel.querySelector('.chapterTransfer');if(!root)return;
   const [send,pick]=root.querySelectorAll('button'),sel=root.querySelector('select'),note=root.querySelector('[role=status]'),incoming=root.querySelector('.incoming');
   for(const b of books)sel.add(new Option([b.subject,b.volume,b.title].filter(Boolean).join(' · '),b.id,false,b===book));
   if(!books.length){sel.add(new Option('还没有讲义'));send.disabled=sel.disabled=true}
   sel.onchange=()=>{
     const b=books.find(b=>b.id===sel.value);if(!b)return;
     const at=st.units[b.id]?.positions?.book?.section;
     const i=Math.max(0,b.sections.findIndex(s=>s.id===at));
     root.querySelector('.transferPosition').textContent='第 '+(i+1)+' 节 · '+b.sections[i].title;
   };
   sel.onchange();
   function run(btn,job){btn.onclick=async()=>{
     if(btn.disabled)return;
     btn.disabled=true;note.textContent='';
     try{await job()}catch(e){note.textContent=e instanceof SyntaxError||e instanceof TypeError?'传课文件格式不完整。':String(e.message||e)}
     finally{btn.disabled=false}
   }}
   run(send,async()=>{
     const b=books.find(b=>b.id===sel.value);
     if(await host('transferOut',{raw:pack(b,st.units[b.id])}))note.textContent='已导出。在另一台设备选择接收文件即可。';
   });
   run(pick,async()=>{
     incoming.replaceChildren();
     const raw=await host('transferIn');if(!raw||!root.isConnected)return;
     const {rows,current}=decode(raw);
     const select=document.createElement('select');select.setAttribute('aria-label','要接收的章节');
     rows.forEach(({b,page},i)=>select.add(new Option(b.subject+' · '+b.title+' · 第 '+(page+1)+' 节',i,false,i===current)));
     const accept=document.createElement('button');accept.textContent='接收并继续读';accept.className='primary';
     incoming.append(select,accept);
     run(accept,async()=>{
       const {b,page,stars}=rows[select.selectedIndex];
       const id=await Studio.receiveChapter(b,stars.map(i=>b.sections[i].id));
       if(root.isConnected)switchTo(id,'book','s-'+b.sections[page].id);
     });
   });
 }
 return {open,pack,decode};
})();
