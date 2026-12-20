'use strict';
globalThis.StudyTools=(()=>{
 const key=(b,s)=>JSON.stringify([b.id,s.id]);
 const nodes=()=>books.flatMap(b=>b.sections.map(s=>({b,s,key:key(b,s),text:[s.title,...s.body,...(s.after||[])].join(' ')})));
 const jump=(n,label)=>row('starGo:'+n.b.id+':'+n.s.id,label,n.b.subject+' · '+n.b.title+' / '+n.s.title);
 function confirm(title,message){
   const d=document.createElement('dialog');
   d.className='deskConfirm';
   d.innerHTML='<form method="dialog"><h3>'+safe(title)+'</h3><p>'+safe(message)+'</p><div class="studyTools"><button value="cancel" autofocus>取消</button><button value="yes" class="dangerLink">确认删除</button></div></form>';
   document.body.append(d);d.showModal();
   return new Promise(resolve=>d.onclose=()=>{d.remove();resolve(d.returnValue==='yes')});
 }
 async function change(obj,name,value){
   const prior=obj[name];
   if(value===undefined)delete obj[name];else obj[name]=value;
   try{await save(true);return true}
   catch{if(prior===undefined)delete obj[name];else obj[name]=prior;toast('更改没有保存，已恢复原记录');return false}
 }
 function flag(id){
   const s=book.sections.find(x=>x.id===id);
   if(!s)return;
   const k=key(book,s),list=st.doubts||[];
   if(list.some(x=>x.key===k)){cards();return}
   const selection=getSelection(),selected=selection?.anchorNode&&document.getElementById('s-'+id)?.contains(selection.anchorNode);
   const quote=selected?selection.toString().trim().slice(0,500):'';
   change(st,'doubts',[{key:k,quote,day:day()},...list]).then(ok=>{if(ok)toast('已收进「背诵与闪卡」的待解问题')});
 }
 function make(b){
   const list=st.studyDeck??=[];
   for(const s of b.sections){
     const k=key(b,s);
     if(list.some(x=>x.key===k))continue;
     const q=b.questions.find(q=>q.section===s.id&&!q.flagged&&q.detail);
     const answer=q?.detail||s.body.filter(t=>typeof t==='string'&&!t.startsWith('#')).join('\n').split(/(?<=。)/).slice(0,2).join('');
     if(!answer)continue;
     list.push({key:k,front:q?.stem||'试着解释「'+s.title+'」，再说一个例子。',back:answer,due:day(),days:0});
   }
 }
 function cards(selected=0,feedback=''){
   const index=new Map(nodes().map(x=>[x.key,x])),list=st.studyDeck||[],questions=st.doubts||[];
   const lines=questions.map((x,i)=>index.has(x.key)?'<div class="deckLine">'+jump(index.get(x.key),x.quote||index.get(x.key).s.title)+'<button class="link" data-solved="'+i+'">已解决</button><button class="link dangerLink" data-question="'+i+'">删除</button></div>':'').join('');
   const items=list.map((c,i)=>({c,i,n:index.get(c.key)})).filter(x=>x.n).sort((a,b)=>a.c.due.localeCompare(b.c.due));
   const subjects=[...new Set(books.map(b=>b.subject))];
   const chapters=subject=>books.map((b,i)=>b.subject===subject?'<option value="'+i+'" '+(i===selected?'selected':'')+'>'+safe(b.title)+'</option>':'').join('');
   const subject=books[selected]?.subject;
   show('<h2>背诵与闪卡</h2><div id="cardDesk"><div class="deckHeading"><h3>今天到期 '+items.filter(({c})=>c.due<=day()).length+' 张</h3>'+act('sheets','背诵讲义','link')+'</div>'+
     (books.length?'<form><div class="deckHeading"><b>按章节制卡</b><label><input type="checkbox" id="autoDeck" '+(st.autoDeck?'checked':'')+'> 完成本章时自动制卡</label></div>'+
     '<select aria-label="选择制卡科目" id="deckSubject">'+subjects.map(s=>'<option '+(subject===s?'selected':'')+'>'+safe(s)+'</option>').join('')+'</select>'+
     '<select aria-label="选择制卡章节" id="deckChapter">'+chapters(subject)+'</select><button class="primary">生成章节卡片</button></form>':row('books','添加课程后即可按章制卡'))+
     '<div class="dim" role="status">'+safe(feedback)+'</div>'+
     (lines?'<details><summary>待解疑问 · '+questions.length+'</summary>'+lines+'</details>':'')+
     (items.map(({c,i,n})=>'<details><summary>'+safe(c.front)+'<small>'+safe(n.b.subject+' · '+c.due)+'</small></summary><p>'+safe(c.back)+'</p>'+
       '<div class="studyTools">'+act('starGo:'+n.b.id+':'+n.s.id,'回原文','link')+'<button data-rate="'+i+'">还不熟</button><button data-known="'+i+'">记住了</button><button class="link dangerLink" data-delete="'+i+'">删除</button></div></details>').join('')||'<p class="dim">选择一章生成本地复习卡。先自己回答，再点开看原文要点或题目解析。</p>')+'</div>');
   const desk=$('#cardDesk');
   if(!books.length)return;
   $('#deckSubject').onchange=e=>{$('#deckChapter').innerHTML=chapters(e.target.value);};
   desk.querySelector('form').onsubmit=async e=>{
     e.preventDefault();if(!books.length)return;
     const before=(st.studyDeck||[]).slice(),chapter=+$('#deckChapter').value;
     make(books[chapter]);
     const next=st.studyDeck;st.studyDeck=before;
     if(await change(st,'studyDeck',next))cards(chapter,next.length>before.length?'新增 '+(next.length-before.length)+' 张卡片。':'本章没有可新增的卡片。');
   };
   $('#autoDeck').onchange=async e=>{if(!await change(st,'autoDeck',e.target.checked))cards()};
   desk.onclick=async e=>{
     const data=e.target.closest('button')?.dataset;if(!data)return;
     const which=['delete','question','rate','known','solved'].find(k=>data[k]!=null);
     if(!which)return;
     const i=+data[which],isQ=['solved','question'].includes(which),source=isQ?questions:list,copy=source.slice();
     if(which==='known'||which==='rate'){
       const days=which==='known'?Math.min(120,(copy[i].days||1)*2):1;
       copy[i]={...copy[i],days,due:StudySchedule.add(day(),days)};
     }else{
       if(which!=='solved'&&!await confirm(isQ?'删除这条疑问？':'删除这张卡片？','只删除所选记录，保留课程、原题和作答。'))return;
       copy.splice(i,1);
     }
     if(desk.isConnected&&await change(st,isQ?'doubts':'studyDeck',copy))cards(+$('#deckChapter').value);
   };
 }
 function search(){
   if(Exam.visible())return;
   const all=nodes(),notes=Memo.entries(books,st,Tutor.notesFor);
   let files=[];
   show('<h2>搜索课程库</h2><input id="allQuery" type="search" placeholder="搜索讲义、便签、收藏、资料名和已交试卷" aria-label="关键词"><div id="allHits"></div>');
   const q=$('#allQuery');q.focus();
   const hitsBox=$('#allHits');
   if(Vaults.personal())host('sourceIndex').then(result=>{
     if(!q.isConnected||!Array.isArray(result?.files))return;
     files=result.files;q.oninput();
   }).catch(()=>{if(q.isConnected)toast('暂时读不到资料目录，仍可搜索课程和收藏')});
   hitsBox.onclick=e=>{
     const id=e.target.closest('[data-file]')?.dataset.file;
     if(id!=null&&files[id])host('sourceReveal',{id:files[id].id}).catch(failure);
   };
   q.oninput=()=>{
     const word=q.value.toLowerCase().trim(),matches=t=>t.toLowerCase().includes(word);
     const hits=[];
     if(word){
       for(const n of all){
         const str=[n.b.subject,n.b.title,n.text].join(' '),i=str.toLowerCase().indexOf(word);
         if(i>=0)hits.push(jump(n,str.slice(Math.max(0,i-12),i+64)));
       }
       for(const n of notes)if(matches(n.note.text))hits.push(jump(n,'便签 · '+n.note.text));
       for(const n of all)if(st.units[n.b.id]?.stars?.includes(n.s.id)&&matches(n.text))hits.push(jump(n,'收藏 · '+n.s.title));
       for(const b of books)for(const mark of Marks.list(st.units[b.id]))if(matches(mark.quote))hits.push(row('markGo:'+b.id+':'+mark.id,mark.quote,'划线 · '+b.title));
       for(const [i,a] of (st.exams?.attempts||[]).entries())if(a.status==='submitted'&&matches([a.subject,a.title].join(' ')))hits.push(row('examReview:'+i,a.title,'已交试卷 · '+new Date(a.ended||a.started).toLocaleDateString()));
       for(const [i,f] of files.entries())if(matches([f.name,f.subject,f.pack].join(' ')))hits.push('<button class="row" data-file="'+i+'"><span>'+safe(f.name)+'<small>资料 · '+safe(f.pack)+'</small></span></button>');
       for(const b of books)for(const item of b.questions)if(!item.sealed&&!item.quarantine&&matches(item.stem))hits.push(row('wrong:'+b.id+':'+item.id,item.stem,b.subject+' · '+b.title));
     }
     $('#allHits').innerHTML=word?(hits.join('')||'<p>没有找到匹配内容。</p>'):'';
   };
 }
 function graph(id){
   const all=nodes(),back=[];
   const proof=Mastery.collect(books,st,day()).subjects.flatMap(s=>s.topics);
   let zoom=1,overview=!id;
   let net,atlas;
   const topics=all.map(n=>({id:n.key,subject:n.b.subject,unitId:n.b.id,title:n.s.title,text:[...n.s.body,...(n.s.after||[])].join(' ')}));
   function rebuild(){net=LumoAtlas.network(topics,st.graphLinks)}
   rebuild();
   const status={mastered:'已掌握',verify:'待验证',conflict:'证据有争议',practice:'需巩固'};
   let pos=Math.max(0,all.findIndex(n=>n.b===book&&n.s.id===id));
   show('<h2>知识图谱</h2><div id="graphDesk"><div class="atlasTools"><input type="search" aria-label="搜索知识点" placeholder="搜索知识点或正文"><select aria-label="学科"><option value="">全部学科</option>'+Subjects.names().map(n=>'<option>'+safe(n)+'</option>').join('')+'</select><button data-overview></button></div><div id="matches" hidden></div><div id="atlas"></div><div id="relations"></div></div>');
   const root=$('#graphDesk'),q=root.querySelector('input'),subject=root.querySelector('select');
   const map=$('#atlas'),detail=$('#relations');
   function openNode(i){
     if(!overview)back.push(pos);
     pos=i;overview=false;find();draw();
   }
   function find(){
     map.hidden=!overview;detail.hidden=overview;
     root.querySelector('[data-overview]').textContent=overview?'查看局部':'全库图谱';
     const needle=q.value.trim().toLowerCase();
     const ids=all.map((_,i)=>i).filter(i=>(!subject.value||all[i].b.subject===subject.value)&&all[i].text.toLowerCase().includes(needle));
     $('#matches').hidden=!needle;
     $('#matches').innerHTML=needle?ids.slice(0,15).map(i=>'<button data-index="'+i+'">'+safe(all[i].b.subject+' · '+all[i].s.title)+'</button>').join(''):'';
     if(!overview)return;
     map.innerHTML='<div class="atlasBar"><button data-scale="-1" aria-label="缩小全图">−</button><button data-scale="0">复位</button><button data-scale="1" aria-label="放大全图">＋</button></div><div class="skyMap"></div>';
     atlas=LumoAtlas.mount(map.querySelector('.skyMap'),net,ids,openNode);
     for(const b of map.querySelectorAll('[data-scale]'))b.onclick=()=>+b.dataset.scale?atlas?.zoom(+b.dataset.scale>0?1.4:1/1.4):atlas?.reset();
   }
   function draw(){
     const n=all[pos];if(!n)return;
     const links=st.graphLinks||[],edges=[];
     const evidence=proof.filter(t=>t.items.some(x=>x.b===n.b&&x.q.section===n.s.id));
     const info=evidence.map(t=>'<details><summary>'+safe(t.name)+' · '+status[t.status]+'</summary><small>独立答对 '+t.unique+' 道 · '+t.days.length+' 天</small>'+
       t.items.map(x=>row('wrong:'+x.b.id+':'+x.q.id,x.q.stem,(x.reason||'首答独立正确')+' · '+x.paper)).join('')+'</details>').join('')||'<small>待验证 · 暂无可核验的首答记录</small>';
     for(const [i,m] of all.entries()){
       if(i===pos)continue;
       const manual=links.findIndex(l=>l.includes(n.key)&&l.includes(m.key));
       const reason=net.adj[pos].get(i)?.reason;
       if(reason)edges.push({i,m,manual,reason});
     }
     const notes=[...Tutor.notesFor(n.s.id,st.units[n.b.id]||{}).values()];
     const count=Math.min(6,edges.length);
     $('#relations').innerHTML='<div class="studyTools"><button class="link" data-back '+(back.length?'':'disabled')+'>‹ 上一个</button>'+act('starGo:'+n.b.id+':'+n.s.id,'回到原文','link')+'</div>'+
       '<div class="studyTools"><button data-zoom="-1" aria-label="缩小">−</button><button data-zoom="0">还原</button><button data-zoom="1" aria-label="放大">＋</button></div>'+
       '<div class="graphViewport"><div class="orbit"><svg viewBox="0 0 100 100" preserveAspectRatio="none">'+edges.slice(0,count).map((_,i)=>'<line x1="50" y1="50" x2="'+(i%2?83:17)+'" y2="'+(16+Math.floor(i/2)*34)+'"/>').join('')+'</svg><b>'+safe(n.s.title)+'</b>'+
       edges.slice(0,count).map(({m,i},k)=>'<button data-index="'+i+'" style="left:'+(k%2?83:17)+'%;top:'+(16+Math.floor(k/2)*34)+'%">'+safe(m.s.title)+'</button>').join('')+'</div>'+
       '</div><small>'+safe(n.b.subject+' / '+n.b.title)+'</small>'+info+
       edges.map(({i,m,manual,reason})=>'<div class="deckLine"><button data-index="'+i+'" class="row">'+safe(m.b.subject+' · '+m.s.title)+'<small>'+safe(reason)+'</small></button>'+(manual>=0?'<button class="link" data-unlink="'+manual+'">解除关联</button>':'')+'</div>').join('')+
       '<form><select aria-label="选择关联小节">'+all.map((m,i)=>i===pos?'':'<option value="'+i+'">'+safe(m.b.subject+' · '+m.b.title+' · '+m.s.title)+'</option>').join('')+'</select><button class="link">建立关联</button></form>'+
       notes.map(x=>jump(n,'便签 · '+x.text)).join('')+n.b.questions.filter(x=>x.section===n.s.id).map(x=>row('wrong:'+n.b.id+':'+x.id,x.stem,'查看题目')).join('');
     const orbit=root.querySelector('.orbit'),scroller=orbit.parentNode;
     function scale(){
       orbit.style.width=(zoom*100)+'%';orbit.style.height=(zoom*310)+'px';
       scroller.scrollLeft=(scroller.scrollWidth-scroller.clientWidth)/2;
       scroller.scrollTop=(scroller.scrollHeight-scroller.clientHeight)/2;
     }
     scale();
     for(const control of root.querySelectorAll('[data-zoom]'))control.onclick=()=>{
       const n=Number(control.dataset.zoom);zoom=n?Math.min(3,Math.max(1,zoom+.25*n)):1;scale();
     };
     scroller.onpointerdown=e=>{
       if(e.target.closest('button')||e.pointerType!=='mouse')return;
       scroller.setPointerCapture(e.pointerId);
       const x=scroller.scrollLeft+e.clientX,y=scroller.scrollTop+e.clientY;
       scroller.onpointermove=p=>{scroller.scrollLeft=x-p.clientX;scroller.scrollTop=y-p.clientY};
       scroller.onlostpointercapture=()=>scroller.onpointermove=null;
     };
     root.querySelector('form').onsubmit=async e=>{
       e.preventDefault();const k=Number(e.target.querySelector('select').value);
       if(!all[k]||k===pos||edges.some(x=>x.i===k&&x.manual>=0))return toast('请选择尚未手动关联的其他小节');
       if(await change(st,'graphLinks',[...links,[n.key,all[k].key]])&&root.isConnected){rebuild();draw()}
     };
   }
   root.onclick=async e=>{
     const d=e.target.closest('button')?.dataset;if(!d)return;
     if(d.overview!=null){overview=!overview;find();if(!overview)draw();return}
     if(d.index!=null)openNode(+d.index);
     if(d.back!=null&&back.length){pos=back.pop();draw()}
     if(d.unlink!=null&&await change(st,'graphLinks',st.graphLinks.filter((_,i)=>i!==+d.unlink))&&root.isConnected){rebuild();draw()}
   };
   q.oninput=subject.onchange=()=>{overview=true;find()};find();if(!overview)draw();
 }
 return {cards,graph,flag,search,make,confirm,change};
})();
