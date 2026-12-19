'use strict';
const Studio=(()=>{
 let catalog,busy=false;
 const get=id=>catalog.byId.get(id);
 const {levels,original,label}=Editions;
 const choice=subject=>Editions.requested(st.shelf,subject);
 const depth=s=>choice(s)==='扩展'?'扩展':'基础';
 const embedded=(b,k)=>k==='基础'&&b?.embeddedBasic===true;
 const selected=b=>b?.editionLevel||(embedded(b,choice(b?.subject))?'基础':original);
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
 function level(subject,all=true){
   const options=all?[original,...levels]:levels;
   return `<select aria-label="${safe(subject)}${all?'阅读版本':'讲义版本'}" data-level="${safe(subject)}">${options.map(k=>`<option value="${k}" ${(all?choice(subject):depth(subject))===k?'selected':''}>${label(k)}</option>`).join('')}</select>`;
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
   const groups=Courses.grouped(books),keys=[...groups.keys()];
   if(!keys.includes(subject))subject=keys[0];
   const list=groups.get(subject)||[],hidden=catalog.roots.filter(r=>st.shelf.hidden.includes(r.id));
   const target=choice(subject),missing=list.filter(b=>selected(b)!==target).length;
   function item(b,i){
     const r=catalog.owner(b),versions=catalog.versions(r),old=catalog.previous(r);
     const pills=levels.map((k,j)=>{
       const v=versions[k],n=v&&Editions.changedSections(r,v).length;
       const status=v?(n===r.sections.length?'编辑':`${n}/${r.sections.length} 节 · 编辑`):embedded(r,k)?'编辑':'未生成';
       return ctl('edit'+j,label(k)+' · '+status,false,'versionBtn'+(selected(b)===k?' reading':''));
     }).join('');
     const previous=old.length?`<details class="versionHistory"><summary>以前的讲义 · ${old.length}</summary>${old.map(v=>{
       const changed=Editions.changedSections(r,v);
       const section=changed[0]||v.sections[0];
       const sample=(section.after||[]).find(s=>!/^###|^原文依据/.test(s))||section.body[0];
       return `<div>${label(selected(v))} · ${safe(v.title)} · ${changed.length} 节有改动 · ${safe(sample.slice(0,35))} ${ctl('revive-'+v.id,'恢复这版')}</div>`;
     }).join('')}</details>`:'';
     return `<li data-unit="${r.id}"><div class="versionLine"><span>${safe(b.title)}<small>${safe(b.volume||b.subject)} · ${b.sections.length} 节${b.questions.length?' · '+b.questions.length+' 题':''}${b===book?' · 当前单元':''}</small></span>
       ${ctl('up','上移',i===0)}${ctl('down','下移',i===list.length-1)}${ctl('hide','隐藏')}${canDelete(r.id)?ctl('delete','删除',false,'dangerLink'):''}</div>
       <div class="versions"><small>${selected(b)===target?'阅读中 · '+label(target):label(target)+'未生成，正在读原资料'}${r.embeddedBasic?(r.slot?' · 内置基础版':' · 导入的基础版即原资料'):''}</small>${pills}</div>${previous}</li>`;
   }
   show(`<div id="studio"><h2>课程设置</h2>
     <div class="bar">${act('import','打开资料…','primary')}<button id="choosePDF" class="link">按页打开 PDF</button>${act('planPrefs','科目与考试时间','link')}${act('books','回目录','link')}</div>
     <small>PDF 和图片保留原页，可用荧光笔标记或收藏。Word、Markdown、PPTX、XLSX 和文本按正文阅读。</small>
     ${keys.length?`<div class="bar"><label>学科　<select id="studioSubject">${keys.map(s=>`<option value="${safe(s)}" ${s===subject?'selected':''}>${safe(s)}</option>`).join('')}</select></label>
     <label>阅读版本　${level(subject)}</label></div>
     <small class="versionInfo">${missing?`有 ${missing} 个单元还没有${label(target)}版，暂读原资料。`:''}基础讲清原文，拔高多讲一层推理。点下方版本可手动编写。切换时保留各自的位置和笔迹。</small>
     <ol>${list.map(item).join('')}</ol>`:''}
     ${hidden.length?`<details><summary>已隐藏的单元　${hidden.length}</summary><ol>${hidden.map(b=>`<li data-unit="${b.id}"><span>${safe(b.subject)} · ${safe(b.title)}</span>${ctl('restore','恢复')}${canDelete(b.id)?ctl('delete','删除',false,'dangerLink'):''}</li>`).join('')}</ol></details>`:''}
     ${catalog.detached.length?`<small>${catalog.detached.length} 份讲义未找到对应原资料，已保留，暂不排课。</small>`:''}
     <small>移动后按新顺序排课。隐藏会同时停用该单元的所有版本，记录和原件仍保留。</small></div>`);
   panel.classList.add('studioPane');
   const el=$('#studio');
   $('#choosePDF').onclick=()=>choose('pdf').catch(failure);
   if($('#studioSubject'))$('#studioSubject').onchange=e=>manage(e.target.value);
   if(highlight)el.querySelector('[data-unit="'+highlight+'"]')?.scrollIntoView({block:'nearest'});
   const picker=el.querySelector('[data-level]');
   if(picker&&keys.length)picker.onchange=async()=>{
     if(busy){picker.value=choice(subject);return;}
     if(![original,...levels].includes(picker.value))return;
     st.shelf.levels={...st.shelf.levels,[subject]:picker.value};
     try{
       if(list.some(b=>catalog.active(b)!==b)){
         busy=true;await changed();
       }else save(true)?.catch(failure);
       if(el.isConnected&&panel.open){
         manage(subject);$('#studio [data-level]')?.focus?.({preventScroll:true});
       }
     }catch(e){failure(e);}finally{busy=false;}
   };
   el.onclick=async e=>{
     const btn=e.target.closest('[data-do]');if(!btn||busy)return;
     const op=btn.dataset.do,r=get(btn.closest('li').dataset.unit);
     if(!r)return;
     if(/^edit[01]$/.test(op)){
       const k=levels[Number(op.at(-1))],saved=catalog.versions(r)[k];
       try{return preview([saved||r],[],r,k);}catch(e){return failure(e);}
     }
     if(op==='delete')return remove(r.id,true).catch(failure);
     if(op==='restore')st.shelf.hidden=st.shelf.hidden.filter(id=>id!==r.id);
     else if(op==='hide')st.shelf.hidden.push(r.id);
     else if(op.startsWith('revive-')){
       const v=get(op.slice(7));
       if(!catalog.previous(r).includes(v))return;
       try{catalog.install(r,v);}catch(e){return failure(e);}
     }else{
       const other=catalog.owner(list[list.indexOf(catalog.active(r))+(op==='up'?-1:1)]);if(!other)return;
       const roots=catalog.roots,i=roots.indexOf(r),j=roots.indexOf(other);
       [roots[i],roots[j]]=[roots[j],roots[i]];
     }
     busy=true;
     try{await changed();if(el.isConnected&&panel.open)manage(r.subject,r.id);}catch(e){failure(e);}finally{busy=false;}
   };
 }
 function parseBatch(batch){
   const seen=new Set([...catalog.byId.values()].flatMap(x=>[x.id,x.documentID]).filter(Boolean)),items=[],issues=batch.errors.slice(),skipped=[];
   for(const file of batch.items){
     try{
       if(seen.has(file.id)){(batch.multiCourse?skipped:issues).push(file.name+(items.some(b=>b.id===file.id)?' · 与本批前面的单元重复。':' · 已在课程或旧版本中。'));continue;}
       const b=Core.parse(file);
       Editions.unpack(b);seen.add(b.id);
       // A file being imported must not attach itself to an existing course.
       for(const key of ['editionOf','editionSlot','editionLevel','previousID','embeddedBasic'])delete b[key];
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
 const forms={walk:['教材精讲','从一个现象讲到原理，补上每一步推理。'],quick:['考前速查','按判断依据整理，保留容易漏掉的条件。'],compare:['易混点对照','把相似的概念放在一起，讲清差别。'],steps:['推导步骤','从已知条件出发，解释每一步为什么成立。']};
 const choices=(values,key)=>Object.entries(values).map(([v,[name]])=>'<option value="'+v+'" '+(v===key?'selected':'')+'>'+name+'</option>').join('');
 const savedForm=()=>st.styleMemory?.enabled!==false&&Object.hasOwn(forms,st.styleMemory?.form)?st.styleMemory.form:'walk';
 const rememberForm=form=>{
   if(st.styleMemory?.enabled!==false&&Object.hasOwn(forms,form)){st.styleMemory={...st.styleMemory,form};save();}
 };
 function memory(){
   const data=st.styleMemory&&typeof st.styleMemory==='object'?st.styleMemory:{};
   show('<div class="materialIntake"><h2>学习偏好与记忆</h2><label><input id="rememberPrefs" type="checkbox" '+(data.enabled===false?'':'checked')+'> 记住我的对话偏好</label>'+
   '<p>每个课程库分开记。比如你说“以后讲慢一点”，下次就会分步解释。这里只记偏好，不另存对话。使用 AI 时只传相应的讲法。</p>'+
   '<fieldset '+(data.enabled===false?'disabled':'')+'>'+
   '<label>答疑与复盘　<select id="memTalk">'+choices({none:['跟随当前话题'],brief:['先说重点'],patient:['一步一步讲'],concrete:['先举例子']},data.talk)+'</select></label></fieldset>'+
   '<div class="foot"><button class="link" id="forgetPrefs">清除记忆</button>'+act('settings:voice','完成','primary')+'</div></div>');
   $('#rememberPrefs').onchange=e=>{st.styleMemory={...data,enabled:e.target.checked};save();memory();};
   for(const [id,k] of [['memTalk','talk']])$('#'+id).onchange=e=>{data[k]=e.target.value;st.styleMemory=data;save();};
   $('#forgetPrefs').onclick=()=>{st.styleMemory={enabled:data.enabled!==false};save();memory();toast('已清除对话偏好');};
 }
 globalThis.StyleMemory={learn(q){
    const data=st.styleMemory&&typeof st.styleMemory==='object'?st.styleMemory:{};
    if(data.enabled===false)return;
    if(typeof q==='string'&&/^(?:请|你|麻烦你|我希望你|我希望|你能不能|我想让你|记住[，, ]*)*(以后|往后|下次|今后|记住)/.test(q)){
      const next=/简短|说重点|简洁|短一点|简单点|别太长/.test(q)?'brief':/分步|慢一点|一步一步|慢点|详细/.test(q)?'patient':/举例|例子/.test(q)?'concrete':null;
      if(next&&next!==data.talk&&!/别再|不要再|不用|不想|不要举|别举/.test(q)){data.talk=next;st.styleMemory=data;save();toast('已记住讲解偏好，可在设置中修改');}
    }
    return ['brief','patient','concrete'].includes(data.talk)?data.talk:undefined;
 }};
 function paste(){
   show('<div class="materialIntake"><h2>粘贴学习资料</h2><textarea id="localNotes" aria-label="学习资料" placeholder="把笔记或课本里的文字粘贴到这里，无需排版。" rows="10"></textarea><div class="foot">'+act('import','返回')+'<button class="primary" id="readNotes" disabled>下一步</button></div></div>');
   const input=$('#localNotes'),go=$('#readNotes');input.oninput=()=>go.disabled=!input.value.trim();input.focus();
   go.onclick=()=>choose('paste',input.value).catch(failure);
 }
 function canDelete(id){
   const r=catalog.owner(get(id));
   return !!r&&!r.slot&&/^[a-f0-9]{64}$/.test(r.id);
 }
 async function remove(id,settings=false){
   if(busy||!canDelete(id))return;
   const root=catalog.owner(get(id));
   const rows=[...catalog.byId.values()],ids=rows.filter(x=>catalog.owner(x)===root).map(x=>x.id);
   busy=true;
   try{
     await save(true);
     if(!await host('deleteCourse',{ids,title:root.title}))return;
     const keep=k=>!ids.includes(k);
     for(const key of ['order','hidden'])st.shelf[key]=st.shelf[key].filter(keep);
     delete st.shelf.editions[root.id];
     catalog=Editions.create(rows.filter(x=>keep(x.id)),st.shelf);
     st.shelf=catalog.shelf;
     await changed();
     if(settings)manage(root.subject);else Courses.open();
     toast('已移到废纸篓');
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
   const ready=items.map(b=>{
     const pkg=Editions.unpack(b),source=pkg?.root||b,variants=pkg?.variants||[];
     for(const [k,v] of variants)prepareVersion(source,v,k);
     return {raw:encodeEdition(source),variants};
   });
   let first;
   for(const item of ready){
     const root=await writeRoot(item.raw,null,true,pack);
     first??=root;
     for(const [k,v] of item.variants)await writeVersion(root,v,k,true,pack);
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
 function preview(items,issues=[],old,target,staged=[],form=savedForm(),preferences={text:""}){
   if(old?.editionLevel){target=old.editionLevel;old=catalog.owner(old);}
   const draft=items.map(b=>target?clean(b,target):JSON.parse(JSON.stringify(b)));
   if(!old)for(const b of draft)b.documentID??=b.id;
   const before=old&&target?catalog.versions(old)[target]:undefined;
   const chosen=new Map();
   const generation=b=>target||staged[draft.indexOf(b)]?.level||chosen.get(b)||depth(b.subject);
   const importedPair=draft.some(b=>b.advancedSections),layer=new Map();
   const warnings=draft.flatMap(b=>[...b.sections,...(b.advancedSections||[]),...(b.originalSections||[])].flatMap(s=>s.body.filter(t=>t.includes('【需对照原件】')).map(t=>b.title+' · '+s.title+' · '+t)));
   const problems=issues.concat(warnings);
   const multi=!old&&draft.length>1;
   const counts=new Map();
   for(const b of draft)counts.set(b.subject,(counts.get(b.subject)||0)+1);
   const hasPages=draft.some(b=>b.sections.some(s=>s.originalPage));
   show(`<div id="edition"><h2>${target?'编辑'+label(target)+'版':old?'修订单元':'打开资料'}</h2>
    ${multi?`<div class="bar"><strong>${counts.size} 科 · ${draft.length} 个单元</strong>${ctl('accept','全部导入',false,'primary')}</div>
     <p class="draftHint">${[...counts].map(([k,n])=>safe(k)+' '+n+' 单元').join('　')}</p>`:''}
    ${problems.length?`<details class="issues" ${!items.length?'open':''}><summary>${issues.length} 份未导入，${warnings.length} 处需对照原件</summary>${problems.map(s=>'<p>'+safe(s)+'</p>').join('')}</details>`:''}
    ${items.length?`<div class="bar"><label>目录　<select id="draftUnit">${draft.map((b,i)=>`<option value="${i}">${i+1}　${safe(b.subject)} · ${safe(b.title)}</option>`).join('')}</select></label>${!old&&items.length>1?ctl('omit','移出本批'):''}</div>
     <div id="manuscript"></div>

     <p class="bad" role="alert"></p><small>${importedPair?'双版课程在本机检查和保存，原题共用。导入后可在课程设置切换版本。':target?'单独保存'+label(target)+'版。原资料和另一版保持不变，旧版记录可在课程设置中恢复。':old?'修订另存，原版及其进度仍可恢复。':'只导入你确认的内容和原带题目。加入讲解后另存为独立版本，保留加入前的原资料。'}</small>
     <div class="foot">${ctl('cancel','取消')}${ctl('accept',target?'保存'+label(target)+'版':old?'另存新版':'导入 '+items.length+' 个单元','', 'primary')}</div>`:act('import','重新选择','primary')}</div>`);
   panel.classList.add('studioPane');
   if(!items.length)return;
   let index=0;
   const root=$('#edition'),err=s=>root.querySelector(':scope > .bad').textContent=s;
   const unit=$('#draftUnit');
   function fill(){
     const b=draft[index],el=$('#manuscript');
     const key=layer.get(b)||'sections',rows=b[key];
     const packageSelector=`<label>对照版本　<select id="sourceEdition">
       <option value="sections">基础</option><option value="advancedSections">拔高</option>
       ${b.originalSections?'<option value="originalSections">原资料</option>':''}</select></label>`;
     el.innerHTML=`<div class="meta">
      <label>科目<input data-key="subject" ${target||staged[index]?'readonly':''} maxlength="50" value="${safe(b.subject)}"></label>
      <label>学册<input data-key="volume" maxlength="80" placeholder="选填" value="${safe(b.volume||'')}"></label>
      <label>单元名称<input data-key="title" maxlength="150" value="${safe(b.title)}"></label></div>
      <div class="bar">${b.advancedSections?packageSelector:`<label class="level">讲义版本　${target||staged[index]?label(generation(b)):level(b.subject,false)}</label>`}<small>${b.sections.length} 节　${b.questions.length} 道原题</small></div>
      <small>${safe(b.source)}</small>
      ${writtenSources(b)}
      ${b.advancedSections&&!b.originalSections?'<p class="draftHint">没有单列原资料，将保留导入的基础版作为原资料。</p>':''}
      <section class="manuscriptPages">${rows.map((s,i)=>`<details ${!i?'open':''}><summary>${safe(s.title)}</summary><div data-section="${i}"></div></details>`).join('')}</section>`;
     if(b.advancedSections){
       const picker=$('#sourceEdition');picker.value=key;
       picker.onchange=()=>{if(['sections','advancedSections','originalSections'].includes(picker.value)&&b[picker.value]){
         layer.set(b,picker.value);fill();
       }};
     }
     const select=el.querySelector('[data-level]');
     if(select&&!target&&!staged[index]){
       select.value=generation(b);
       select.onchange=()=>chosen.set(b,select.value);
     }
     for(const input of el.querySelectorAll('[data-key]')){
       input.oninput=()=>{b[input.dataset.key]=input.value.trim();unit.options[index].textContent=(index+1)+'　'+b.title;};
       if(input.dataset.key==='subject')input.onchange=()=>{if(select&&!chosen.has(b))select.value=depth(b.subject);};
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
       preview(draft.filter((_,i)=>i!==index),issues,null,null,draft.map((_,i)=>staged[i]).filter((_,i)=>i!==index),form,preferences);return;
     }
     if(op==='cancel'){if(old)manage(old.subject);else panel.close();return;}
     if(op!=='accept')return;
     busy=true;
     const disabled=Array.from(root.querySelectorAll('button:not([disabled]),textarea,input,select'));
     root.inert=true;disabled.forEach(el=>el.disabled=true);
     try{
       if(target){
         if(!catalog.roots.includes(old)||catalog.versions(old)[target]!==before)throw Error('课程已变化，请重新打开编辑器。');
         if(!before||JSON.stringify(clean(before,target))!==JSON.stringify(draft[0])){
           await writeVersion(old,draft[0],target);
         }
         if(root.isConnected&&panel.open){
           manage(old.subject,old.id);
           toast('已保存'+label(target)+'版'+(choice(old.subject)!==target?' · 可在阅读版本中切换':''));
         }
         return;
       }
       if(old&&JSON.stringify(old)===JSON.stringify(draft[0]))return manage(old.subject);
       const raw=draft.map((b,i)=>{
         const pkg=Editions.unpack(b);
         const source=pkg?.root||staged[i]?.book||b;
         const variants=pkg?.variants||(staged[i]?[[staged[i].level,b]]:[]);
         const encoded=encodeEdition(source,old);
         for(const [k,v] of variants)prepareVersion(source,v,k);
         return {encoded,variants};
       });
       let first;
       const submits=root.querySelectorAll('[data-do=accept]');
       for(let i=0;i<draft.length;i++){
         if(multi)for(const button of submits)button.textContent='正在导入 '+(i+1)+' / '+draft.length;
         try{
           const source=await writeRoot(raw[i].encoded,old,multi);first??=source;
           for(const [k,v] of raw[i].variants)await writeVersion(source,v,k,multi);
         }catch(e){if(multi)await changed();throw Error('已处理 '+i+' 个单元。《'+draft[i].title+'》保存未完成。'+String(e.message||e));}
       }
       if(multi)await changed();
       if(root.isConnected&&panel.open){
         panel.close();switchTo(catalog.active(first).id,'book');
         toast(old?'新版已保存，可在课程设置恢复旧版':'已加入课程 · 可在课程设置切换版本');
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
 function clean(b,level){
   const result=Drafts.strip?Drafts.strip(b,level):JSON.parse(JSON.stringify(b));
   for(const s of result.sections)if(s.after?.length===0)delete s.after;
   return result;
 }
 function prepareVersion(root,b,level,other){
   if(!levels.includes(level))throw Error('讲义版本无效。');
   const versions=catalog.versions(root),previous=versions[level]||root;
   const copy=clean(b,level);
   delete copy.embeddedBasic;
   copy.editionOf=root.id;copy.editionLevel=level;
   copy.documentID=root.documentID||root.id;
   if(root.slot)copy.editionSlot=root.slot;else delete copy.editionSlot;
   const raw=encodeEdition(copy,previous);
   Editions.check(root,copy,other||versions[levels.find(k=>k!==level)]);
   return {raw,copy};
 }
 async function writeRoot(raw,old,deferUpdate=false,pack){
   const id=await host('saveEdition',pack?{raw,pack}:{raw});
   const source=catalog.addRoot(Core.parse({raw,ext:'json',id}),old);
   catalog.shelf.hidden=catalog.shelf.hidden.filter(k=>k!==id);
   if(old&&old.id!==id)st.shelf.hidden.push(old.id);
   if(!deferUpdate)await changed();
   return source;
 }
 async function writeVersion(root,b,level,deferUpdate=false,pack){
   const {raw}=prepareVersion(root,b,level);
   const id=await host('saveEdition',pack?{raw,pack}:{raw});
   const stored=catalog.install(root,Core.parse({raw,ext:'json',id}));
   if(!deferUpdate)await changed();
   Drafts.didSave?.(stored);
   return stored;
 }
 return {init,manage,choose,paste,memory,parseBatch,preview,canDelete,remove};
})();
