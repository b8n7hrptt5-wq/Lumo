'use strict';
// Old units live only inside this dialog. They never enter the active course list.
const Archives=(()=>{
  let index=[],dispose;
  function init(entries){index=Array.isArray(entries)?entries:[];}
  function records(id){
    return index.filter(x=>(!id||x.current===id)&&st.units[x.id]&&books.some(b=>b.id===x.current));
  }
  function has(id){return records(id).length>0;}
  function close(){dispose?.();dispose=null;}
  function list(id){
    const rows=records(id).map(x=>{
      const b=books.find(b=>b.id===x.current),record=st.units[x.id];
      const count=Object.values(record.answers||{}).filter(a=>a?.done).length;
      const subtitle=[b.subject,record.completed&&record.completed+' 读完',count+' 题已提交',x.id.slice(0,7)].filter(Boolean).join(' · ');
      return row('archiveView:'+x.id,b.title,subtitle,'history');
    });
    show(act(id?'outline:'+id:'stars','‹　返回','link')+'<h2>旧版学习记录</h2>'+
      (rows.join('')||'<p>没有能与原件核对的旧版本。</p>'));
  }
  function section(s,i,record){
    const notes=[...Tutor.notesFor(s.id,record).values()].map(n=>'<details><summary>讲解便签</summary><p>'+rich(n.text)+'</p></details>').join('');
    return `<section class="sc ${i?'':'first'}"><div class="heading" data-block="h-${s.id}"><h2>${safe(s.title)}</h2>${record.stars?.includes(s.id)?'★':''}</div>
      ${Original.markup(s)}${paragraphs(s.body,'b-'+s.id)}${table(s.table,s.id)}${s.model?model(s.id,s.model):''}${paragraphs(s.after,'a-'+s.id)}${notes}</section>`;
  }
  function response(q,i,record){
    const a=record.answers?.[q.id]||{},v=a.first||a;
    const status=a.flagged?'待核对':a.skipped?'已跳过':a.done?'已提交':a.first?'待重试':'未提交';
    const choice=Number.isInteger(a.pick)?letter(a.pick):'';
    const value=Written.is(q)?(v.paper?'纸上作答':v.text):choice;
    return materialFor(q)+`<section class="question"><div data-block="q-${q.id}">
      <div class="qsource">${i+1}　${safe(q.source)}</div><div class="qtext">${rich(q.stem)}</div>
      ${Written.is(q)?'':'<div class="choices">'+q.options.map((o,j)=>'<div class="opt" aria-checked="'+(a.pick===j)+'"><i></i><strong>'+letter(j)+'</strong>'+rich(o)+'</div>').join('')+'</div>'}</div>
      <p>${status}${value?'　'+safe(value):''}</p></section>`;
  }
  async function open(id,route,load=host){
    const meta=records().find(x=>x.id===id);
    if(!meta)return list();
    show('<p id="archivePending" role="status">正在核对旧版原件…</p>');
    const pending=$('#archivePending');
    try{
      const file=await load('archived',{id});
      if(!pending.isConnected||!panel.open)return;
      const b=Core.parse(file);
      if(b.id!==id||b.slot!==meta.slot)throw Error('旧版原件与记录不符。');
      display(b,structuredClone(st.units[id]),meta.current,route);
    }catch(e){
      if(pending.isConnected&&panel.open)pending.textContent=e.message||'旧版原件无法核对，学习记录仍保留。';
      else if(panel.open&&panel.classList.contains('archiveDialog'))failure(e);
    }
  }
  function display(b,record,current,route){
    const quiz=b.questions.length&&(route||record.route)==='quiz';
    const other=quiz?'book':'quiz',mode=quiz?'quiz':'book';
    show(`<div class="archiveTop">${act('archives:'+current,'‹　旧版记录','link')}<strong>${safe(b.title)} · 只读</strong>
      ${b.questions.length?act('archiveView:'+b.id+':'+other,quiz?'看正文':'看作答','link'):''}</div><div id="archiveHost"></div>`);
    panel.classList.add('archiveDialog');
    const root=$('#archiveHost').attachShadow({mode:'open'});
    const styles=['paper','formula','original','archive'].map(name=>'<link rel="stylesheet" href="'+name+'.css">').join('');
    root.innerHTML=styles+'<article>'+ (quiz?b.questions.map((q,i)=>response(q,i,record)).join(''):
      '<header data-block="cover"><h1>'+safe(b.title)+'</h1></header>'+b.sections.map((s,i)=>section(s,i,record)).join(''))+'</article>';
    const article=root.querySelector('article');
    record.models??={};
    article.querySelectorAll('[data-model]').forEach(el=>fillModel(el,record,()=>{}));
    article.querySelectorAll('.explain').forEach(el=>{
      const body=el.querySelector('.explanation'),d=document.createElement('details');
      d.innerHTML='<summary>例题解析</summary>';d.append(...body.childNodes);el.replaceWith(d);
    });
    article.querySelectorAll('button,select,input').forEach(el=>el.disabled=true);
    const observer=new ResizeObserver(paint);
    let frame=0;
    function paint(){
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(!article.isConnected)return;
        article.querySelectorAll('.savedHighlight').forEach(el=>el.remove());
        Drawing.readonly(article,record.ink?.[mode]);
        const origin=article.getBoundingClientRect();
        const highlights=document.createDocumentFragment();
        if(!quiz)for(const mark of Marks.readonly(article,record.marks)){
          for(const range of mark.ranges)for(const r of range.getClientRects()){
            const node=document.createElement('i');node.className='savedHighlight';
            Object.assign(node.style,{top:r.top-origin.top+'px',left:r.left-origin.left+'px',width:r.width+'px',height:r.height+'px'});
            highlights.append(node);
          }
        }
        article.append(highlights);
      });
    }
    function closed(){if(!panel.open)close();}
    panel.addEventListener('close',closed);
    dispose=()=>{cancelAnimationFrame(frame);observer.disconnect();panel.removeEventListener('close',closed);article.remove();};
    const pos=record.positions?.[mode];
    function jump(){
      if(!article.isConnected)return;
      observer.observe(article);paint();
      const target=Array.from(article.querySelectorAll('[data-block]')).find(el=>el.dataset.block===pos?.id);
      if(pos?.atEnd)panel.scrollTop=panel.scrollHeight;
      else if(pos?.y)panel.scrollTop=target?target.getBoundingClientRect().top-article.getBoundingClientRect().top-(pos.dy||0):pos.y;
    }
    Promise.all([...root.querySelectorAll('link')].map(el=>el.sheet?true:new Promise(ok=>{el.onload=el.onerror=ok;}))).then(jump);
  }
  return {init,has,close,list,open};
})();
