'use strict';
const el = s=>document.querySelector(s);
const stage=el('main'), modal=el('dialog');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rich=Formula.render;
const paths={
 home:'M3 10 12 3l9 7v11h-7v-7h-4v7H3Z',
 catalog:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5Q17 3 12 6v15',
 review:'M4 11a8 8 0 1 1 2 7M4 5v6h6M9 13l2 2 5-6',
 stars:'M6 3h12v18l-6-4-6 4Z', transfer:'M3 8h17l-5-5M21 16H4l5 5',
 arrow:'M4 12h15m-6-6 6 6-6 6',back:'M20 12H5m6 6-6-6 6-6',
 add:'M5 12h14M12 5v14', check:'m4 12 5 5 11-11',close:'M6 6l12 12M6 18 18 6'
};
function icon(k){return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'}
const btn=(go,label,cls='')=>'<button data-go="'+go+'" class="'+cls+'">'+label+'</button>';
const nav={home:'今天',catalog:'课程',review:'错题',stars:'收藏'};
let retrying=false,db,route='home',level='sections',notice,staging,writing=false,question=0,fromReview=false;
const current=()=>db.books[db.current];
function tip(s){el('aside').textContent=s;clearTimeout(notice);notice=setTimeout(()=>el('aside').textContent='',2900)}
function alertBox(s){el('#error').hidden=false;el('#error').textContent=s;}
async function update(change,backup=false){
  const next=structuredClone(db);change(next,next.books[next.current]);
  await Relay.save(next,backup?db:null);db=next;
}
function show(content){
  modal.innerHTML=content;modal.showModal();
}
function rows(predicate){
  return db.books.flatMap((b,i)=>b.course.questions.flatMap((q,j)=>predicate(b,q,j)?[{b,i,q,j}]:[]));
}
const wrong=(b,q,j)=>q.kind!=='written' && Object.hasOwn(b.answers,j) && b.answers[j]!==q.key;
function list(items){
  return '<div class="list">'+items.join('')+'</div>';
}
function entry(go,title,info,end=''){
  return btn(go,'<span><small>'+esc(info)+'</small><strong>'+esc(title)+'</strong></span><em>'+esc(end)+'</em>'+icon('arrow'),'entry');
}
function home(){
  const b=current(),count=rows(wrong).length;
  const title=b?b.course.title:'你想从哪一课开始？';
  const detail=b?b.course.sections[b.page].title:'可以用物理小实验试试，也可以带上自己的讲义。';
  const hasStarted=b&&(b.done.length||b.page||Object.keys(b.answers).length);
  const label=b?(hasStarted?'继续学习':'开始学习'):'试试「路程与位移」';
  return '<div class="hero"><button data-go="look" aria-label="给 Lumo 换装" class="face">'+mascot(db.look)+'</button>'+
    '<div class="eyebrow">'+(b?esc(b.course.subject)+'　·　第 '+(b.page+1)+' 节':'你好，我是 Lumo')+'</div><h1>'+esc(title)+'</h1><p>'+esc(detail)+'</p>'+
    btn(b?'read':'sample',label+icon('arrow'),'primary')+
    (b?'':btn('import','导入我的资料','link'))+'</div>'+
    (count?list([entry('review','再试试上次的题','复习',count+' 道')]):'')+
    (b?'<div class="sub"><h2>我的课程</h2>'+btn('catalog','查看全部','link')+'</div>'+list(catalogRows().slice(0,3)):'');
}
function catalogRows(){
  return db.books.map((b,i)=>entry('open:'+i,b.course.title,b.course.subject,b.done.length+' / '+b.course.sections.length+' 节'));
}
function empty(text,go='catalog',label='打开课程'){
  return '<div class="empty">'+mascot(3)+'<p>'+esc(text)+'</p>'+btn(go,label,'link')+'</div>';
}
function catalog(){
  return '<div class="sub"><h1>课程</h1>'+btn('import',icon('add')+'导入','pill')+'</div>'+
    (db.books.length?list(catalogRows())+btn('manage','移除课程','link'):empty('还没有课程。试着拖动小蓝点，看看位移怎么变。','sample','添加四节示例课'))+
    '<p class="muted">支持单元 JSON、JSONL、Markdown 和 TXT，可多选。课程包请选 courses 里的文件。</p>'+btn('sample','添加四节示例课','link');
}
function review(){
  const questions=rows(wrong);
  return '<h1>错题重练</h1>'+(questions.length?list(questions.map(({b,i,q,j})=>entry('retry:'+i+':'+j,q.stem,b.course.subject+' · '+b.course.title))):empty('答错的选择题会留在这里。重练答对后就收起来。'));
}
function stars(){
  const saved=db.books.flatMap((b,i)=>b.stars.map(j=>entry('jump:'+i+':'+j,b.course.sections[j].title,b.course.title)));
  return '<h1>我的收藏</h1>'+(saved.length?list(saved):empty('读到想留住的地方，点一下小节右上角的书签。'));
}
function transfer(){
  return '<h1>跨设备接力</h1><p>把当前课程和进度装进一份文件，发到另一台设备，再在那里导入。</p>'+
    list([entry('export','导出接力文件','第 1 步 · 在这台设备上',db.books.length+' 个单元'),entry('import','导入文件','第 2 步 · 在另一台设备上')])+
    '<p class="muted">文件含讲义、笔记、收藏和答题记录，未加密。请只发给自己的设备。接力库与原来的 Apple 课程库分开保存。</p>'+
    btn('undo','找回上次移除或替换前的接力库','link');
}
function material(s){
  const data=s.table?'<div class="table"><table>'+s.table.map((r,i)=>'<tr>'+r.map(v=>i?'<td>'+rich(v)+'</td>':'<th>'+rich(v)+'</th>').join('')+'</tr>').join('')+'</table></div>':'';
  const motion=s.model==='motion'?'<div class="motion"><div class="track"><span></span></div><div class="sub"><small>起点</small><small>6 m</small></div><label>往回走 <output>0 m</output><input type="range" value="0" min="0" max="6" step="1" id="slider"></label><p id="distance" aria-live="polite">路程 6 m　位移 +6 m</p></div>':'';
  const paras=arr=>(arr||[]).map(v=>'<p>'+rich(v)+'</p>').join('');
  return (s.originalPage?'<img alt="资料原页" src="data:image/jpeg;base64,'+esc(s.originalPage.jpeg)+'">':'')+
    paras(s.body)+data+motion+paras(s.after);
}
function read(){
  const b=current(),c=b.course,sections=c[level]||c.sections,s=sections[b.page];
  const last=b.page===sections.length-1;
  return '<div class="sub">'+btn('catalog',icon('back')+'课程')+'<small>'+(b.page+1)+' / '+sections.length+'</small>'+
    '<button data-go="star" aria-label="收藏本节" aria-pressed="'+b.stars.includes(b.page)+'">'+icon('stars')+'</button></div>'+
    '<progress value="'+b.done.length+'" max="'+sections.length+'" aria-label="已读小节"></progress>'+
    '<div class="sub"><small>'+esc(c.subject)+' · '+esc(c.title)+'</small>'+(c.advancedSections?btn('level',level==='sections'?'看拔高版':'看基础版','link'):'')+'</div>'+
    '<article><h1>'+esc(s.title)+'</h1>'+material(s)+'</article><small>'+esc(s.references?.join(' · ')||c.source)+'</small>'+
    '<div class="note">'+btn('note',b.notes[b.page]?'编辑笔记':'记一笔','link')+'<p>'+esc(b.notes[b.page])+'</p></div>'+
    '<div class="sub">'+(b.page?btn('prev','上一节'):'<span></span>')+
    btn('next',(last?c.questions.length?'完成并做练习':'完成阅读':'下一节')+icon('arrow'),'primary')+'</div>';
}
function quiz(){
  const b=current(),q=b.course.questions[question],done=!retrying&&Object.hasOwn(b.answers,question),pick=done?b.answers[question]:undefined;
  const written=q.kind==='written',m=q.material;
  const figure=m?'<figure>'+rich(m.text)+'<img alt="'+esc(m.alt)+'" src="data:image/png;base64,'+esc(m.png)+'"><figcaption>'+esc(m.caption)+'</figcaption></figure>':'';
  let body='<div class="sub">'+btn(fromReview?'review':'read',icon('back')+(fromReview?'错题':'讲义'))+'<small>第 '+(question+1)+' 题 / '+b.course.questions.length+'</small></div>'+
    '<small>'+esc(q.source)+'</small>'+figure+'<h2>'+rich(q.stem)+'</h2>';
  if(written)body+=done?'<p>'+esc(pick)+'</p>':'<textarea maxlength="5000" aria-label="书面答案" placeholder="写下你的答案"></textarea>'+btn('answer','提交','primary');
  else body+='<div class="choices">'+q.options.map((v,i)=>'<button data-go="answer:'+i+'" '+(done?'disabled':'')+' class="'+(done&&i===q.key?'right':i===pick?'miss':'')+'"><b>'+String.fromCharCode(65+i)+'</b><span>'+rich(v)+'</span></button>').join('')+'</div>';
  if(done){
    const win=!written&&pick===q.key;
    const reason=written?(q.reference&&q.evidence?q.reference:'资料中没有可核对的参考答案，已保存作答。'):q.detail;
    body+='<div class="feedback '+(win?'yay':'')+'">'+mascot(win?5:2)+'<div><strong>'+(written?'对照原文':win?'答对了！':'正确选项是 '+String.fromCharCode(65+q.key))+'</strong><p>'+rich(reason)+'</p><small>'+esc(q.evidence)+'</small></div></div>'+
      '<div class="sub">'+btn('redo','再做一次','link')+btn('advance',fromReview?'回到错题':question+1===b.course.questions.length?'完成练习':'下一题','primary')+'</div>';
  }else if(q.hint)body+='<details><summary>给我一点提示</summary><p>'+rich(q.hint)+'</p></details>';
  return body;
}
function render(to=route){
  route=to;if(to!=='quiz')retrying=false;
  el('nav').innerHTML=Object.entries(nav).map(([key,val])=>btn(key,icon(key)+val,key===route?'active':'')).join('');
  el('#exchange').innerHTML=icon('transfer')+'接力';
  stage.innerHTML=({home,catalog,review,stars,transfer,read,quiz})[route]();
  document.body.dataset.route=route;
  stage.scrollTop=0;window.scrollTo(0,0);stage.focus({preventScroll:true});
}
function confirmFile(result){
  staging=result;
  const n=result.next.books;
  show('<h2>'+(result.restore?'切换到这份接力库？':'添加课程？')+'</h2><p>'+esc(n[result.next.current]?.course.title||'空课程库')+'</p><p>'+
    (result.restore?'共 '+n.length+' 个单元。替换现有接力库，只保留最近一次替换前的副本。需要长期保留请先导出。':'新增 '+(n.length-db.books.length)+' 个单元，原来的记录不变。')+'</p>'+
    '<div class="sub">'+btn('cancel','取消')+btn('accept',result.restore?'确认切换':'添加','primary')+'</div>');
}
function download(){
  const json=JSON.stringify(db);
  if(window.chrome?.webview)return window.chrome.webview.postMessage(json);
  if(window.RelayAndroid)return RelayAndroid.save(json);
  if(window.webkit?.messageHandlers?.relay)return window.webkit.messageHandlers.relay.postMessage(json);
  const a=document.createElement('a');
  a.download='Lumo-'+new Date().toISOString().slice(0,10)+'.json';
  a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function act(target){
  const [action,a,v]=target.split(':');
  const b=current();
  if(Object.hasOwn(nav,action)||action==='transfer'||action==='read')return render(action);
  switch(action){
    case 'manage':
      show('<h2>移除哪门课程？</h2>'+list(db.books.map((r,i)=>entry('remove:'+i,r.course.title,r.course.subject)))+btn('cancel','取消'));return;
    case 'remove':
      show('<h2>移除「'+esc(db.books[Number(a)].course.title)+'」？</h2><p>这门课的笔记和作答也会移除。可从「接力」找回移除前的记录，直到下一次移除或替换。</p><div class="sub">'+btn('cancel','取消')+btn('delete:'+a,'确认移除','primary')+'</div>');return;
    case 'delete':
      await update(next=>{next.books.splice(Number(a),1);next.current=Math.max(0,Math.min(next.books.length-1,next.current-(next.current>Number(a)?1:0)))},true);
      modal.close();return render();
    case 'cancel':modal.close();return;
    case 'sample':
      await update(next=>{Object.assign(next,Relay.add(next,examples));next.current=next.books.findIndex(x=>x.course.title===examples[1].title);});
      return render('read');
    case 'look':
      await update(next=>next.look=(next.look+1)%costumes.length);
      el('.face').innerHTML=mascot(db.look);return;
    case 'open':case 'jump':case 'retry':
      await update(next=>{next.current=Number(a);if(action==='jump')next.books[next.current].page=Number(v)});
      level='sections';fromReview=action==='retry';
      if(fromReview){retrying=true;question=Number(v);return render('quiz')}
      return render('read');
    case 'level':level=level==='sections'?'advancedSections':'sections';return render();
    case 'star':
      await update((_,r)=>{r.stars=r.stars.includes(r.page)?r.stars.filter(i=>i!==r.page):r.stars.concat(r.page)});
      el('[data-go=star]').setAttribute('aria-pressed',String(current().stars.includes(b.page)));
      return tip(current().stars.includes(b.page)?'已收藏':'已取消收藏');
    case 'note':
      show('<h2>本节笔记</h2><textarea aria-label="笔记" maxlength="5000">'+esc(b.notes[b.page])+'</textarea><div class="sub">'+btn('cancel','取消')+btn('saveNote','保存','primary')+'</div>');
      return modal.querySelector('textarea').focus();
    case 'saveNote':
      await update((_,r)=>r.notes[r.page]=modal.querySelector('textarea').value);
      modal.close();el('.note p').textContent=current().notes[b.page];el('.note button').textContent=current().notes[b.page]?'编辑笔记':'记一笔';return;
    case 'prev':await update((_,r)=>r.page--);return render();
    case 'next':{
      const last=b.page===b.course.sections.length-1;
      await update((_,r)=>{if(!r.done.includes(r.page))r.done.push(r.page);if(!last)r.page++});
      question=0;fromReview=false;
      return render(last?b.course.questions.length?'quiz':'catalog':'read');
    }
    case 'answer':{
      const value=a===undefined?el('textarea').value.trim():Number(a);
      if(value==='')return tip('先写下答案');
      await update((_,r)=>r.answers[question]=value);retrying=false;
      return render();
    }
    case 'redo':retrying=true;return render();
    case 'advance':return render(fromReview?'review':++question===b.course.questions.length?'catalog':'quiz');
    case 'export':return download();
    case 'import':el('#files').value='';el('#files').click();return;
    case 'undo':{
      const old=await Relay.get('previous');
      if(!old)return tip('没有可恢复的副本');
      return confirmFile({restore:true,next:Relay.snapshot(old)});
    }
    case 'accept':{
      const {next,restore}=staging;
      await Relay.save(next,restore?db:null);db=next;modal.close();level='sections';return render('home');
    }
  }
}
async function run(task){
  if(writing||!db)return;
  writing=true;
  try{await task();el('#error').hidden=true}
  catch(e){const message=e instanceof SyntaxError?'文件格式有误，未导入。':e.message||'操作未保存，请检查存储空间。';
    if(modal.open)modal.close();alertBox(message)}
  finally{writing=false}
}
document.addEventListener('click',event=>{
  const key=event.target.closest('button')?.dataset.go;
  if(key)run(()=>act(key));
});
el('#files').onchange=e=>run(async()=>confirmFile(await Relay.prepare(db,Array.from(e.target.files))));
stage.oninput=e=>{
  if(e.target.id!=='slider')return;
  const x=Number(e.target.value);
  el('output').textContent=x+' m';
  el('.track span').style.width=(x/6*100)+'%';
  el('#distance').textContent='路程 '+(6+x)+' m　位移 '+(x<6?'+':'')+(6-x)+' m';
};
stage.onpointermove=e=>{
  const face=el('.face #gaze');
  if(face&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
    face.setAttribute('transform','translate('+((e.clientX/innerWidth-.5)*19)+' '+((e.clientY/innerHeight-.5)*14)+')');
};
window.goBack=()=>{
  if(modal.open){modal.close();return true}
  if(route==='home')return false;
  render(route==='quiz'?(fromReview?'review':'read'):route==='read'?'catalog':'home');return true;
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open)window.goBack()});
Relay.open().then(data=>{db=data;render()}).catch(()=>alertBox('无法打开本机接力库，未覆盖原数据。请退出隐私模式或检查设备存储。'));
