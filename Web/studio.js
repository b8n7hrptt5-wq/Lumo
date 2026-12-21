'use strict';
const Studio=(()=>{
 let catalog,busy=false;
 const get=id=>catalog.byId.get(id);
 // Existing lecture selections still resolve to their original file IDs and notes.
 const {levels}=Editions;
 const notify=subjects=>{if(subjects.length)globalThis.afterImport?.([...new Set(subjects)]);};
 function init(items){
   const prior=st.shelf;
   catalog=Editions.create(items,prior);
   st.shelf=catalog.shelf;books=catalog.visible();
   if(st.current&&!books.some(b=>b.id===st.current)){
     const missing=Object.entries(prior?.editions||{}).find(([,pair])=>levels.some(k=>pair?.[k]===st.current));
     const next=catalog.active(get(st.current)||get(missing?.[0]));
     if(next&&books.includes(next)){
       st.current=next.id;
       const route=st.units[next.id]?.route==='quiz'&&next.questions.length?'quiz':'book';
       st.route=reader()?route:'start';st.resume=route;
     }
   }
 }
 const ctl=(op,name,disabled=false,kind='link')=>`<button data-do="${op}" class="${kind}" ${disabled?'disabled':''}>${name}</button>`;
 async function changed(){
   const nextBooks=catalog.visible();
   catalog.order();
   if(books.length!==nextBooks.length||books.some((b,i)=>b!==nextBooks[i])){
     Today.cancelPending();delete st.plan;delete st.previousPlan;
     const replacement=catalog.active(book),wasReader=reader();
     if(book&&!nextBooks.includes(book)){
       Today.record();Tutor.leave();Drawing.end();snapshot();host('stop');$$('[data-model]').forEach(m=>m.stop());
     }
     books=nextBooks;
     const switched=!book||!books.includes(book);
     if(switched){
       if(replacement&&books.includes(replacement)){
         st.current=replacement.id;
         const rec=Core.unit(st,replacement.id);
         st.resume=Courses.resume(replacement,rec);st.route=wasReader?st.resume:'start';
       }else{st.route='start';st.current=null;}
       u=Core.enter(st,books,day());book=books.find(b=>b.id===st.current);
     }
     if(books.length)Today.ensure();
     if(switched||!reader())render();
   }
   await save(true);
 }
 function manage(subject=book?.subject,highlight){
   const groups=Courses.grouped(books);
   const keys=[...new Set([...groups.keys(),...catalog.roots.map(r=>r.subject)])];
   if(!keys.includes(subject))subject=keys[0];
   const list=groups.get(subject)||[];
   const roots=catalog.roots.filter(r=>r.subject===subject);
   const hidden=roots.filter(r=>st.shelf.hidden.includes(r.id));
   const removable=roots.filter(r=>canDelete(r.id));
   function item(b,i){
     const r=catalog.owner(b);
     return `<li data-unit="${r.id}"><span>${safe(b.title)}<small>${b.volume?safe(b.volume)+' · ':''}${b.sections.length} 节${b.questions.length?' · '+b.questions.length+' 题':''}${b===book?' · 当前单元':''}</small></span>
       <div class="unitTools">${ctl('up','上移',i===0)}${ctl('down','下移',i===list.length-1)}${ctl('edit','编辑')}${ctl('hide','隐藏')}${canDelete(r.id)?ctl('delete','删除',false,'dangerLink'):''}</div></li>`;
   }
   show(`<div id="studio"><h2>课程设置</h2>
     <div class="bar">${act('import','打开资料…','primary')}<button id="choosePDF" class="link">按页打开 PDF</button>${act('planPrefs','科目与考试时间','link')}${act('books','回目录','link')}</div>
     ${keys.length?`<div class="subjectTools"><label>学科　<select id="studioSubject">${keys.map(s=>`<option value="${safe(s)}" ${s===subject?'selected':''}>${safe(s)}</option>`).join('')}</select></label>
       <small>${roots.length} 个单元${hidden.length?' · 已隐藏 '+hidden.length+' 个':''}</small>
       ${removable.length?ctl('deleteSubject',removable.length===roots.length?'删除学科':'删除本学科的导入课程',false,'dangerLink'):''}</div>
     ${list.length?`<ol>${list.map(item).join('')}</ol>`:''}
     ${hidden.length?`<details><summary>已隐藏的单元　${hidden.length}</summary><ol>${hidden.map(b=>`<li data-unit="${b.id}"><span>${safe(catalog.active(b).title)}</span>${ctl('restore','恢复')}${canDelete(b.id)?ctl('delete','删除',false,'dangerLink'):''}</li>`).join('')}</ol></details>`:''}
     <small>移动后按新顺序排课。隐藏的单元暂停排课，随时可以恢复。</small>`:'<p class="dim">还没有课程。打开资料后，就可以在这里管理学科和单元。</p>'}
     ${catalog.detached.length?`<small>${catalog.detached.length} 份讲义未找到对应原资料，已保留，暂不排课。</small>`:''}</div>`);
   panel.classList.add('studioPane');
   const el=$('#studio');
   $('#choosePDF').onclick=()=>choose('pdf').catch(failure);
   if($('#studioSubject'))$('#studioSubject').onchange=e=>manage(e.target.value);
   if(highlight)el.querySelector('[data-unit="'+highlight+'"]')?.scrollIntoView({block:'nearest'});
   el.onclick=async e=>{
     const btn=e.target.closest('[data-do]');if(!btn||busy||btn.disabled)return;
     const op=btn.dataset.do;
     if(op==='deleteSubject')return removeRoots(removable,true,true).catch(failure);
     const r=get(btn.closest('li')?.dataset.unit);
     if(!r||r.subject!==subject)return;
     if(op==='edit')return preview([catalog.active(r)],[],r);
     if(op==='delete')return remove(r.id,true).catch(failure);
     if(op==='restore')st.shelf.hidden=st.shelf.hidden.filter(id=>id!==r.id);
     else if(op==='hide')st.shelf.hidden.push(r.id);
     else{
       const other=catalog.owner(list[list.indexOf(catalog.active(r))+(op==='up'?-1:1)]);if(!other)return;
       const all=catalog.roots,i=all.indexOf(r),j=all.indexOf(other);
       [all[i],all[j]]=[all[j],all[i]];
     }
     busy=true;
     try{await changed();if(el.isConnected&&panel.open)manage(r.subject,r.id);}catch(e){failure(e);}finally{busy=false;}
   };
 }
 function parseBatch(batch){
   const seen=new Set([...catalog.byId.values()].flatMap(x=>[x.id,x.documentID]).filter(Boolean)),items=[],issues=batch.errors.slice(),skipped=[];
   for(const file of batch.items){
     try{
       if(seen.has(file.id)){(batch.multiCourse?skipped:issues).push(file.name+(items.some(b=>b.id===file.id)?' · 与本批前面的单元重复。':' · 这份资料已导入。'));continue;}
       const b=Core.parse(file);
       Editions.unpack(b);seen.add(b.id);
       // A file being imported must not attach itself to an existing course.
       for(const key of ['editionOf','editionSlot','editionLevel','previousID','embeddedBasic','advancedSections','originalSections'])delete b[key];
       b.documentID=file.id;
       items.push(b);
     }catch(e){issues.push(file.name+' · '+e.message);}
   }
   if(batch.atomic&&issues.length){
     const message=batch.images?'这组图片未导入。请检查是否已导入相同的图片，或更换文件后重试。':'JSONL 整批未导入。请先处理重复单元、已在课程中的资料或格式问题，再重新选择文件。';
     return {items:[],issues:[batch.multiCourse?'本批课程未导入，请检查以下文件。':message,...issues,...skipped]};
   }
   return {items,issues:issues.concat(skipped)};
 }
 function memory(){StyleMemory.open();}
 function paste(){
   show('<div class="materialIntake"><h2>粘贴学习资料</h2><button class="link" data-recognize="scan">AI 识别图片或扫描 PDF</button><textarea id="localNotes" aria-label="学习资料" placeholder="把笔记或课本里的文字粘贴到这里，无需排版。" rows="10"></textarea><div class="foot">'+act('import','返回')+'<button class="primary" id="readNotes" disabled>下一步</button></div></div>');
   const input=$('#localNotes'),go=$('#readNotes');input.oninput=()=>go.disabled=!input.value.trim();input.focus();
   go.onclick=()=>choose('paste',input.value).catch(failure);
 }
 function canDelete(id){
   const r=catalog.owner(get(id));
   return !!r&&!r.slot&&/^[a-f0-9]{64}$/.test(r.id);
 }
 async function remove(id,settings=false){
   if(canDelete(id))return removeRoots([catalog.owner(get(id))],settings,false);
 }
 async function removeRoots(roots,settings,whole){
   if(busy||!roots.length)return;
   const subject=roots[0].subject,selected=new Set(roots),prior=catalog;
   if(!roots.every(r=>r.subject===subject&&canDelete(r.id)&&catalog.owner(r)===r))return;
   // Send one verified group to the native trash operation, including hidden
   // units and old attached lectures. Never match by title or search text.
   const rows=[...catalog.byId.values()];
   const ids=rows.filter(x=>selected.has(catalog.owner(x))).map(x=>x.id);
   const request={ids,title:whole?subject:catalog.active(roots[0]).title};
   if(whole)Object.assign(request,{subject,units:roots.length,
     hidden:roots.filter(r=>st.shelf.hidden.includes(r.id)).length});
   busy=true;
   try{
     await save(true);
     if(prior!==catalog||!await host('deleteCourse',request)||prior!==catalog)return;
     const removed=new Set(ids),keep=k=>!removed.has(k);
     for(const key of ['order','hidden'])st.shelf[key]=st.shelf[key].filter(keep);
     for(const r of roots)delete st.shelf.editions[r.id];
     if(whole&&!catalog.roots.some(r=>r.subject===subject&&keep(r.id)))delete st.shelf.levels[subject];
     catalog=Editions.create(rows.filter(x=>keep(x.id)),st.shelf);
     st.shelf=catalog.shelf;
     await changed();
     if(settings)manage(subject);else Courses.open();
     toast(whole?subject+' · '+roots.length+' 个单元已移到废纸篓':'已移到废纸篓');
   }finally{busy=false;}
 }
 function progress(text,i,n){
   const label=$('#materialStatus'),bar=$('#materialProgress');
   if(label)label.textContent=text;
   if(bar&&n){bar.max=n;bar.value=i;}
 }
 function pending(){
   show('<div class="incomingPack">'+mascot(3).replace('id="gaze"','')+'<h2 id="materialStatus" role="status">正在本机读取资料…</h2><progress id="materialProgress" aria-label="写入进度"></progress><small>保留原文件，资料不会发送给 AI。</small></div>');
 }
 async function writeBooks(items,pack){
   const ready=items.map(b=>encodeEdition(b));
   let first;
   for(const raw of ready){
     const root=await writeRoot(raw,null,true,pack);
     first??=root;
   }
   return first;
 }
 let queued=false;
 async function readPack(batch){
   const {pack,files,models}=batch,prior=catalog;
   const names=[],seen=new Set(),units=[],papers=new Set();
   const match=(b,m)=>b.subject===m.subject&&b.title===m.unit&&(!m.volume||m.volume===b.volume)&&b.sections.some(s=>s.id===m.section);
   let count=0,duplicates=0,published=false,filename='';
   try{
     await save(true);
     catalog=Editions.create([...prior.byId.values()],st.shelf);
     for(const [index,name] of files.entries()){
       filename=name;
       progress('正在核对并写入 '+(index+1)+' / '+files.length,index,files.length);
       const file=await host('packFile',{pack,index});
       if(file.paper){
         Exam.parse(file.paper);papers.add(file.paper.id);continue;
       }
       const fresh=[];
       for(const row of file.items){
         const b=Core.parse(row);
         Editions.unpack(b);
         units.push({subject:b.subject,title:b.title,volume:b.volume,sections:b.sections.map(s=>({id:s.id}))});
         if(seen.has(row.id)||[...prior.byId.values()].some(v=>v.documentID===row.id||v.id===row.id)){duplicates++;continue;}
         seen.add(row.id);fresh.push(row);
       }
       const {items,issues}=parseBatch({...file,items:fresh});
       if(issues.length)throw Error(issues.join('\n'));
       await writeBooks(items,pack);
       count+=items.length;names.push(...items.map(x=>x.subject));
     }
     filename='models.json';
     for(const m of models)if(units.filter(b=>match(b,m)).length!==1)throw Error('模型没有唯一对应的小节 · '+m.title);
     filename='课程库';
     queued=await host('packFinish',{pack})||queued;published=true;
     st.shelf=catalog.shelf;
     if(papers.size)examFilesReady=false;
     await changed();
     show('<div class="incomingPack">'+mascot(5).replace('id="gaze"','')+'<h2>课程包已就绪</h2><p>新增 '+count+' 个单元 · 包含 '+papers.size+' 份试卷 · '+models.length+' 个演示</p>'+
       (duplicates?'<small>已跳过 '+duplicates+' 个重复单元，原有进度已保留。</small>':'')+
       '<div class="foot">'+(papers.size?act('exam','整卷模考','link'):'')+act('books','查看课程目录','primary')+'</div></div>');
   }catch(e){
     if(!published){catalog=prior;queued=await host('packCancel',{pack}).catch(()=>false)||queued;}
     throw Error((published?'文件已写入，进度保存失败。':'未写入课程包。')+filename+' · '+(e.message||e));
   }
 }
 async function choose(type,value){
   if(busy){if(type==='pack')queued=true;else toast('正在处理上一批资料');return;}
   Tutor.leave();busy=true;
   pending();
   const mark=$('#materialStatus');
   try{
     const batch=type==='pack'?await host('packNext'):type==='drop'?await host('takeDrop',{token:value}):type==='paste'?await host('notes',{notes:value}):await host(type==='pdf'?'choosePDF':'choose');
     if(batch?.pack){await readPack(batch);return;}
     if(!mark.isConnected||!panel.open)return;
     if(!batch){panel.close();return;}
     const {items,issues}=parseBatch(batch);
     let first;
     if(items.length){
       progress('正在加入课程库…');
       try{first=await writeBooks(items);}finally{await changed();}
     }
     if(issues.length){
       show('<h2>'+(items.length?'已加入 '+items.length+' 份资料':'没有新增资料')+'</h2>'+issues.map(s=>'<p>'+safe(s)+'</p>').join('')+'<div class="foot">'+act('books','查看课程目录','primary')+'</div>');return;
     }
     panel.close();
     if(first)switchTo(catalog.active(first).id,'book');
   }finally{
     busy=false;
     if(queued){queued=false;setTimeout(()=>choose('pack').catch(failure),100);}
   }
 }
 function writtenSources(b){
   const rows=b.questions.filter(q=>q.kind==='written');
   if(!rows.length)return '';
   const missing=rows.filter(q=>!q.reference||!q.evidence).length;
   const status=missing?' · '+missing+' 道待核':' · 均附参考答案与出处';
   const lines=rows.map(q=>{
     const gaps=[!q.reference&&'参考答案',!q.evidence&&'答案出处'].filter(Boolean);
     const note=gaps.length?'待核，缺'+gaps.join('和'):'已附答案出处'+(q.rubric?'和 '+q.rubric.length+' 条评分要点':'');
     return '<li><span>'+safe(q.id)+' · '+safe(q.source)+'<small>'+note+'</small></span></li>';
   });
   return '<details class="writtenSources"><summary>书面题 '+rows.length+' 道'+status+
     '</summary><small>保留原题来源。缺参考答案或答案出处时仅保留题面供作答，不提供对照答案。</small><ol>'+
     lines.join('')+'</ol></details>';
 }
 function preview(items,issues=[],old){
   const draft=JSON.parse(JSON.stringify(items));
   const prior=old&&catalog.active(old);
   if(!old)for(const b of draft)b.documentID??=b.id;
   const warnings=draft.flatMap(b=>[...b.sections,...(b.advancedSections||[]),...(b.originalSections||[])].flatMap(s=>s.body.filter(t=>t.includes('【需对照原件】')).map(t=>b.title+' · '+s.title+' · '+t)));
   const problems=issues.concat(warnings);
   const multi=!old&&draft.length>1;
   const counts=new Map();
   for(const b of draft)counts.set(b.subject,(counts.get(b.subject)||0)+1);
   const hasPages=draft.some(b=>b.sections.some(s=>s.originalPage));
   show(`<div id="edition"><h2>${old?'编辑单元':'打开资料'}</h2>
    ${multi?`<div class="bar"><strong>${counts.size} 科 · ${draft.length} 个单元</strong>${ctl('accept','全部导入',false,'primary')}</div>
     <p class="draftHint">${[...counts].map(([k,n])=>safe(k)+' '+n+' 单元').join('　')}</p>`:''}
    ${problems.length?`<details class="issues" ${!items.length?'open':''}><summary>${issues.length} 份未导入，${warnings.length} 处需对照原件</summary>${problems.map(s=>'<p>'+safe(s)+'</p>').join('')}</details>`:''}
    ${items.length?`<div class="bar"><label>目录　<select id="draftUnit">${draft.map((b,i)=>`<option value="${i}">${i+1}　${safe(b.subject)} · ${safe(b.title)}</option>`).join('')}</select></label>${!old&&items.length>1?ctl('omit','移出本批'):''}</div>
     <div id="manuscript"></div>

     <p class="bad" role="alert"></p><small>${old?'保存后按修改后的内容学习，原讲义和原有记录保留在已隐藏的单元中。':'只导入你确认的内容和原带题目。'}</small>
     <div class="foot">${ctl('cancel','取消')}${ctl('accept',old?'保存修改':'导入 '+items.length+' 个单元','', 'primary')}</div>`:act('import','重新选择','primary')}</div>`);
   panel.classList.add('studioPane');
   if(!items.length)return;
   let index=0;
   const root=$('#edition'),err=s=>root.querySelector(':scope > .bad').textContent=s;
   const unit=$('#draftUnit');
   function fill(){
     const b=draft[index],el=$('#manuscript');
     const rows=b.sections;
     el.innerHTML=`<div class="meta">
      <label>科目<input data-key="subject" ${old?'readonly':''} maxlength="50" value="${safe(b.subject)}"></label>
      <label>学册<input data-key="volume" maxlength="80" placeholder="选填" value="${safe(b.volume||'')}"></label>
      <label>单元名称<input data-key="title" maxlength="150" value="${safe(b.title)}"></label></div>
      <div class="bar"><small>${b.sections.length} 节　${b.questions.length} 道原题</small></div>
      <small>${safe(b.source)}</small>
      ${writtenSources(b)}
      <section class="manuscriptPages">${rows.map((s,i)=>`<details ${!i?'open':''}><summary>${safe(s.title)}</summary><div data-section="${i}"></div></details>`).join('')}</section>`;
     for(const input of el.querySelectorAll('[data-key]')){
       input.oninput=()=>{b[input.dataset.key]=input.value.trim();unit.options[index].textContent=(index+1)+'　'+b.title;};
     }
     function expand(d){
       const area=d.querySelector('[data-section]');if(!area||area.childElementCount||!d.open)return;
       const s=rows[+area.dataset.section];
       area.innerHTML=`<input aria-label="小节标题" maxlength="240" value="${safe(s.title)}">
       ${s.originalPage?originalThumbnail(s.originalPage):''}
       <textarea aria-label="小节正文"  rows="${Math.max(4,Math.min(16,Math.ceil(s.body.join('').length/38)+s.body.length))}">${safe(s.body.join('\n'))}</textarea>
       ${table(s.table,s.id)}${s.model?'<small>保留互动演示，进入课程后可操作。</small>':''}
       <textarea aria-label="补充说明" rows="4" placeholder="补充说明（选填）">${safe((s.after||[]).join('\n'))}</textarea><button type="button" class="link" data-demo></button>`;
       const demo=area.querySelector('[data-demo]');
       if(demo){
       const refresh=()=>{demo.textContent=s.demo?'移除演示 · '+s.demo.caption:'添加模型或动画…';};
       demo.onclick=async()=>{
         try{
           if(s.demo)delete s.demo;
           else{
             const item=await host('chooseDemo',{embed:true});
             if(item&&area.isConnected)s.demo=item;
           }
           refresh();
         }catch(e){err(e.message||String(e))}
       };
       refresh();}
       if(s.body.some(t=>t.startsWith('【需对照原件】'))){
         const ok=document.createElement('button');ok.className='link';ok.textContent='已对照原件，采用本节文字';
         ok.onclick=()=>{
           const ta=area.querySelector('textarea'),text=ta.value.split('\n').filter(t=>!t.startsWith('【需对照原件】')&&!t.startsWith('原件 · ')).join('\n').trim();
           if(!text)return err('这一节还没有正文。请先补入原件中的文字，或手动补充。');
           if(s.originalPage)s.originalPage.hasText=true;
           ta.value=text;ta.dispatchEvent(new Event('input',{bubbles:true}));ok.remove();err('');
         };area.querySelector('textarea').after(ok);
       }
       area.querySelector('input').oninput=e=>d.querySelector('summary').textContent=s.title=e.target.value.trim();
       area.querySelectorAll('textarea').forEach((t,i)=>t.oninput=()=>{
         const lines=t.value.split(/\n/).filter(line=>line.trim());
         if(i&&!lines.length)delete s.after;else s[i?'after':'body']=lines;
       });
     }
     el.querySelectorAll('details').forEach(d=>{d.ontoggle=()=>expand(d);expand(d);});
   }
   unit.onchange=()=>{index=Number(unit.value);fill();};
   fill();
   root.onclick=async e=>{
     const op=e.target.closest('[data-do]')?.dataset.do;
     if(!op||busy)return;
     if(op==='omit'){
       preview(draft.filter((_,i)=>i!==index),issues);return;
     }
     if(op==='cancel'){if(old)manage(old.subject);else panel.close();return;}
     if(op!=='accept')return;
     busy=true;
     const disabled=Array.from(root.querySelectorAll('button:not([disabled]),textarea,input,select'));
     root.inert=true;disabled.forEach(el=>el.disabled=true);
     try{
       if(old){
         if(!catalog.roots.includes(old)||catalog.active(old)!==prior)throw Error('课程已变化，请重新打开编辑器。');
         if(JSON.stringify(prior)===JSON.stringify(draft[0]))return manage(old.subject);
         for(const key of ['editionOf','editionSlot','editionLevel','embeddedBasic','slot'])delete draft[0][key];
       }
       const raw=draft.map(b=>encodeEdition(b,old));
       let first;
       const submits=root.querySelectorAll('[data-do=accept]');
       for(let i=0;i<draft.length;i++){
         if(multi)for(const button of submits)button.textContent='正在导入 '+(i+1)+' / '+draft.length;
         try{
           const source=await writeRoot(raw[i],old,multi);first??=source;
         }catch(e){if(multi)await changed();throw Error('已处理 '+i+' 个单元。《'+draft[i].title+'》保存未完成。'+String(e.message||e));}
       }
       if(multi)await changed();
       if(root.isConnected&&panel.open){
         panel.close();switchTo(catalog.active(first).id,'book');
         toast(old?'修改已保存':'已加入课程');
         if(!old)notify(draft.map(b=>b.subject));
       }
      }catch(e){
       err(String(e.message||e));
       if(multi)for(const button of root.querySelectorAll('[data-do=accept]'))button.textContent='重试导入';
     }finally{busy=false;root.inert=false;disabled.forEach(el=>el.disabled=false);}
   };
 }
 function originalThumbnail(p){
   return '<figure class="draftPage"><img loading="lazy" alt="原件第 '+p.page+' 页" src="data:image/jpeg;base64,'+safe(p.jpeg)+'">'+
     '<figcaption>原件第 '+p.page+' 页 / '+p.total+' 页'+(p.hasText===false?' · 只有原页图':' · 对照原页核实下方文字')+'</figcaption></figure>';
 }
 function encodeEdition(b,old){
   const copy={...b};delete copy.id;
   if(old)copy.previousID=old.id;
   const raw=JSON.stringify(copy);
   if(new TextEncoder().encode(raw).length>8388608)throw Error('《'+b.title+'》超过 8 MB，请先拆分原件或减少补充内容。');
   Core.parse({raw,ext:'json',id:b.id});
   return raw;
 }
 async function writeRoot(raw,old,deferUpdate=false,pack){
   const id=await host('saveEdition',pack?{raw,pack}:{raw});
   const source=catalog.addRoot(Core.parse({raw,ext:'json',id}),old);
   catalog.shelf.hidden=catalog.shelf.hidden.filter(k=>k!==id);
   if(old&&old.id!==id)st.shelf.hidden.push(old.id);
   if(!deferUpdate)await changed();
   return source;
 }
 async function receiveChapter(b,stars){
   const same=books.filter(x=>x.subject===b.subject&&x.title===b.title&&(x.volume||'')===(b.volume||''));
   const shape=x=>JSON.stringify(x.sections.map(s=>[s.id,s.title,s.body,s.table,s.after]));
   let target=same.find(x=>shape(x)===shape(b));
   if(same.length&&!target)throw Error('当前库有不同内容的同名章节，原讲义已保留。请在新课程库接收。');
   if(!target)target=await writeRoot(encodeEdition(b),null,true);
   const record=Core.unit(st,target.id);
   record.stars=Array.from(new Set([...record.stars,...stars]));
   await changed();return target.id;
 }
 return {receiveChapter,init,manage,choose,paste,memory,parseBatch,preview,canDelete,remove};
})();
