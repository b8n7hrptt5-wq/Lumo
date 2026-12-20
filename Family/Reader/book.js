// Main points read as paragraphs. An example or condition belongs to the preceding point.
function entryType(label){
  const typed=label.match(/^(条件|辨析|例|公式|原文)\s*[·：:]\s*(.+)$/u);
  if(typed)return {kind:typed[1],title:typed[2]};
  if(/^(易混|辨析|易错)/u.test(label))return {kind:'辨析',title:label};
  if(/^(例子|举例|实例)/u.test(label))return {kind:'例',title:label};
  return {kind:'',title:label};
}
function recallText(text){
  // The course parser accepts TeX accents. Normalize combining macrons inside formulae only.
  return Formula.render(text.replace(/\$[^$\n]+\$/gu,expr=>expr.replace(/([a-zA-Z])\u0304/gu,'\\bar{$1}')));
}
function recallRow(row,n,mode){
  const line=document.createElement('div');line.className='memoryRow';
  const {kind,title}=entryType(row.label);
  const test=mode==='test';
  const minor=kind && !test;
  line.dataset.kind=kind;
  const cue=part('div',line);cue.className='cue';
  if(!minor || kind==='原文'){
    part('small',cue).textContent=String(n+1)+'.';
  }else{
    line.classList.add('detail');
    const sign=part('span',cue);sign.className='noteKind';
    sign.textContent=kind;
  }
  const block=part('div',line);
  if(test || (!row.statement.startsWith(title))){
    const lead=part('b',block);lead.className='lead';
    lead.innerHTML=recallText(title);
  }
  if(!test && row.evidence?.startsWith('网络资料 · ')){
    const cite=part('small',block);cite.className='webCitation';
    cite.textContent='补充参考 · 中文维基百科 '+row.evidence.slice(7);
    cite.style.cssText='display:block;font-size:.74em;font-weight:400;color:#526179;margin:.1em 0 .32em';
  }
  const i=row.statement.indexOf(row.keyword);
  const before=row.statement.slice(0,i),after=row.statement.slice(i+row.keyword.length);
  const response=part('span',block);response.className='response';
  if(i<0){response.innerHTML=recallText(row.statement);return line}
  if(!block.querySelector('.lead') && before.startsWith(title)){
    part('b',response).innerHTML=recallText(title);
    part('span',response).innerHTML=recallText(before.slice(title.length));
  }else{part('span',response).innerHTML=recallText(before)}
  const answer=part('strong',response);answer.className='memoryKey';
  if(mode==='test'){
    answer.classList.add('emptyLine');
    answer.style.width=Math.min(19,Math.max(6,Array.from(row.keyword).length*1.4))+'em';
    answer.textContent='';
  }else{
    answer.innerHTML=recallText(row.keyword);
    if(mode==='live'){
      answer.onclick=()=>{
        if(!root.classList.contains('hideWords'))return;
        const shown=answer.classList.toggle('reveal');
        answer.setAttribute('aria-label',shown?row.keyword:'显示遮住的词');
      };
      answer.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();answer.click()}};
    }
  }
  const tail=part('span',response);
  tail.innerHTML=recallText(after);
  if((mode==='test'||row.keyword.startsWith('$')) && /^[。，、；！？：]/u.test(after)){
    const group=part('span',response);group.style.whiteSpace='nowrap';
    group.append(answer,document.createTextNode(after[0]));
    tail.innerHTML=recallText(after.slice(1));response.append(tail);
  }
  return line;
}
function bookChapter(t,index,print,previous){
  const host=document.createElement('section');
  const head=part('header',host);
  if(!previous||t.subject!==previous.subject||t.unit!==previous.unit){
    part('small',head).textContent=[t.subject,t.unit].filter(Boolean).join('　·　');
  }
  const h=part('h2',head);
  part('span',h).textContent=String(index+1).padStart(2,'0');
  h.append(document.createTextNode(t.title));
  let major=0;
  for(const row of t.recitation||[]){
    const el=recallRow(row,major,print?'paper':'live');
    if(!el.classList.contains('detail'))major++;
    host.append(el);
  }
  const saved=root;
  try{
    root=document.createElement('div');
    lesson(print?printedTopic(t):t,print?13:window.bookSize,'b'+index);
    if(print){
      const modelNode=root.querySelector('.model');
      if(modelNode)modelNode.parentNode.replaceWith(lessonDiagram(t.model,modelNode));
      for(const d of [t.demo,...(t.printModels||[])].filter(Boolean)){
        const fig=modelPair(d);if(fig)root.append(fig);
      }
    }
    host.append(...root.childNodes);
  }finally{root=saved}
  if(!print && t.experiments?.length){
    const tools=part('div',host);tools.className='lablinks';
    for(const [j,name] of t.experiments.entries()){
      const control=part('button',tools);control.textContent=name+'  ↗';
      control.onclick=()=>window.webkit.messageHandlers.experiment.postMessage([index,j]);
    }
  }
  return host;
}
function readBook(title,chapters,size){
  document.body.className='book';window.bookSize=size;
  document.documentElement.style.fontSize=size+'px';
  root.replaceChildren();part('small').textContent='Lumo    /    背诵讲义';
  part('h1').textContent=title;
  if(chapters.some(t=>t.recitation?.length)){
    const tools=part('aside'),b=part('button',tools);b.textContent='遮住关键词';
    b.setAttribute('aria-pressed','false');
    b.onclick=()=>{
      const hidden=root.classList.toggle('hideWords');
      b.textContent=hidden?'显示关键词':'遮住关键词';b.setAttribute('aria-pressed',hidden);
      root.querySelectorAll('.memoryKey').forEach(el=>{
        el.classList.remove('reveal');
        if(hidden){el.setAttribute('role','button');el.tabIndex=0;el.setAttribute('aria-label','显示遮住的词')}
        else for(const a of ['role','tabindex','aria-label'])el.removeAttribute(a);
      });
    };
    part('small',tools).textContent='AI 编写';
  }
  for(const [i,t] of chapters.entries())root.append(bookChapter(t,i,false,chapters[i-1]));
}
function paperBook(title,chapters,practice=false){
  document.body.className='printing';root.replaceChildren();
  document.documentElement.style.fontSize='13px';
  const pages=[];
  let box;
  function next(){
    const sheet=part('section');sheet.className='paper';
    const caption=part('div',sheet);caption.className='running';
    part('b',caption).textContent='Lumo';part('span',caption).textContent=title;
    box=part('article',sheet);
    part('footer',sheet);pages.push(sheet);
  }
  next();
  function left(){return 728-box.getBoundingClientRect().height}
  function place(el,keep=0){
    const prior=box.childElementCount;box.append(el);
    if(prior && left()<keep){el.remove();next();box.append(el)}
    if(left() < -0.1)throw Error('oversize');
  }
  function table(rows){
    let grid;
    function start(){
      grid=part('table',box);
      grid.append(rows[0].cloneNode(true));
    }
    if(left()<88)next();
    start();
    if(rows.length===1&&left()<0){grid.remove();next();start()}
    for(const [i,row] of rows.slice(1).entries()){
      grid.append(row);
      if(left()<0){
        row.remove();if(!i)grid.remove();next();start();grid.append(row);
      }
      if(left()<0)throw Error('row');
    }
    grid.style.marginBottom='9px';
  }
  if(chapters.length!==1||chapters[0].title!==title){const name=document.createElement('h1');name.textContent=title;place(name,105);}
  for(const [i,t] of chapters.entries()){
    const chapter=bookChapter(t,i,true,chapters[i-1]);
    // Measure complete short sections at print width before splitting them across sheets.
    if(t.recitation?.length && box.childElementCount>1){
      box.append(chapter);
      const height=chapter.getBoundingClientRect().height;
      const over=left()<0;
      chapter.remove();
      if(over && (height<=420 || left()<height*.55 && height<=700))next();
    }
    for(const node of [...chapter.children]){
      if(node.matches('.sheet')){
        table([...node.querySelectorAll('tr')]);continue;
      }
      if(node.matches('p')&&node.textContent.length>410){
        // Keep math nodes intact when splitting unusually long paragraphs.
        const parts=[];
        for(const child of [...node.childNodes]){
          if(child.nodeType===3){
            const chars=Array.from(child.textContent);
            while(chars.length)parts.push(document.createTextNode(chars.splice(0,160).join('')));
          }else parts.push(child);
        }
        let line=document.createElement('p');
        for(const bit of parts){
          if(line.textContent.length>180){place(line);line=document.createElement('p')}
          line.append(bit);
        }
        place(line);
      }else place(node,node.matches('header')?96:node.matches('h3')?44:0);
    }
  }
  const memory=chapters.filter(t=>t.recitation?.length);
  if(practice && memory.length){
    next();
    const title=document.createElement('h1');title.textContent='默写自测';place(title,90);
    const keys=[];
    for(const [j,t] of memory.entries()){
      const head=document.createElement('h3');head.textContent=String(j+1).padStart(2,'0')+'　'+t.title;place(head,60);
      for(const [i,r] of t.recitation.entries())place(recallRow(r,i,'test'));
      const key=document.createElement('div');key.className='answers';
      part('b',key).textContent=String(j+1).padStart(2,'0')+'　'+t.title+'　';
      for(const [i,r] of t.recitation.entries()){
        const word=part('span',key);word.textContent='　'+(i+1)+'. ';
        part('span',word).innerHTML=recallText(r.keyword);
      }
      keys.push(key);
    }
    const check=document.createElement('h3');check.style.marginTop='22px';check.textContent='默写核对';place(check,60);
    for(const k of keys)place(k);
  }
  for(const [i,page] of pages.entries()){
    page.lastChild.textContent='背诵讲义      /      '+(i+1)+'   ·   '+pages.length;
    if(page.querySelector('article').getBoundingClientRect().height>740)throw Error('overflow');
    page.hidden=i!==0;
  }
  return pages.length;
}
async function sheetAt(i){
  const pages=root.children;
  for(let n=0;n<pages.length;n++)pages[n].hidden=n!==i;
  await document.fonts.ready;
  await Promise.all([...pages[i].querySelectorAll('img')].map(el=>el.decode().catch(()=>{})));
  return true;
}
