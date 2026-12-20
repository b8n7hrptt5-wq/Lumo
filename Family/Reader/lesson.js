const safe=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
let root=document.querySelector('main');
function part(tag,parent=root){
  const node=document.createElement(tag);parent.append(node);return node;
}
function paragraphs(lines){
  for(const line of lines||[]){
    const heading=line.startsWith('### ');
    part(heading?'h3':'p').innerHTML=Formula.render(heading?line.slice(4):line.replace(/^- /,'• '));
  }
}
function displayDemo(d){
  const box=part('div');box.className='demo';
  part('h3',box).textContent=d.caption;
  const surface=part('div',box);
  const failure=()=>surface.textContent='无法读取这份模型或媒体，请检查格式，或用 Mac 打开原文件。';
  try{
    if(!d.data||d.data.length>11184812)throw Error();
    const mime={gif:'image/gif',webp:'image/webp',mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm'};
    if(Object.hasOwn(mime,d.format)){
      const video=mime[d.format].startsWith('video');
      const player=part(video?'video':'img',surface);
      player.alt=d.caption;player.controls=true;player.playsInline=true;player.onerror=failure;
      player.src='data:'+mime[d.format]+';base64,'+d.data;
    }else if(['sdf','cif','mmcif','xyz','pdb','stl','glb','obj'].includes(d.format)){
      Demonstration.paint(surface,Demonstration.geometry(d.format,Uint8Array.from(atob(d.data),c=>c.charCodeAt(0))));
    }else failure();
  }catch{failure()}
}
function lesson(t,size,modelID='lesson'){
  root.querySelector('.model')?.stop?.();root.replaceChildren();
  document.documentElement.style.fontSize=size+'px';
  paragraphs(t.body);
  if(t.table?.length){
    const wrap=part('div');wrap.className='sheet';
    const table=part('table',wrap);
    for(const [i,row] of t.table.entries()){
      const tr=part('tr',table);
      for(const value of row)part(i?'td':'th',tr).innerHTML=Formula.render(value);
    }
  }
  if(['motion','levels','trace','refs','oxygen'].includes(t.model)){
    const box=part('div');box.innerHTML=model(modelID,t.model);
    fillModel(box.firstChild,{models:{}},()=>{});
  }
  if(t.demo)displayDemo(t.demo);
  paragraphs(t.after);
  measure();
}
function measure(){
  window.webkit?.messageHandlers?.height?.postMessage(Math.ceil(root.getBoundingClientRect().height));
}
new ResizeObserver(measure).observe(root);

async function readerLesson(t,size,prefs){
  const id=t.id.split('/').pop(),edition=t.edition||'基础';
  if(root.dataset.topic===t.id){
    const anchor=ReadingLab.spot();
    document.documentElement.style.fontSize=size+'px';ReadingLab.layout(anchor);ReadingLab.restoreSpot(anchor);return;
  }
  ReadingLab.clear();
  root.dataset.topic=t.id;root.id='scroll';root.tabIndex=-1;document.body.classList.add('readerLesson');
  lesson({...t,demo:null,model:null},size);
  const rows=Array.from(root.querySelectorAll(':scope > p,:scope > h3'),(el,i)=>{
    const after=i>=t.body.length,index=after?i-t.body.length:i;
    const block=(after?'a-':'b-')+id+'-'+index;
    el.dataset.block=block;el.classList.add('labText');
    return {el,block,raw:(after?t.after:t.body)[index]};
  });
  const header=document.createElement('header');root.prepend(header);
  part('small',header).textContent=t.unit;
  part('h1',header).textContent=t.title;
  if(t.pageOnly)part('p',header).textContent='原页图片请在 Mac 查看。';
  if(t.interactive&&!t.model&&!t.demo&&!t.labs?.length)part('small',header).textContent='未收到模型。可在 Mac 的「我的学习」中更新同步。';
  if(t.links?.some(l=>l.note)){
    const hints=part('button',header);
    const update=()=>{hints.textContent=ReadingTips.enabled?'隐藏提示':'显示提示'};
    hints.onclick=()=>{ReadingTips.toggle(!ReadingTips.enabled);update()};update();
  }
  const items=(t.labs||[]).map((d,i)=>({id:d.modelID||'pocket-'+i,title:d.caption,section:id,index:i}));
  const table=root.querySelector(':scope > .sheet');
  const sheet=table?{el:table,raw:t.table.flat().join(' ')}:null;
  const end={el:root.lastElementChild};
  if(t.sketch&&rows.length){
    const b=part('button',root);b.className='sketchMake';b.textContent='制作互动动画';b.onclick=()=>ReadingLab.compose(id);
  }
  const bridge=(op,args)=>window.webkit.messageHandlers.studyLab.postMessage({op,...args});
  await ReadingLab.mount(root,[{id,subject:t.subject,edition,rows,title:t.title,inline:true,sheet,end,native:t.model,demo:t.demo}],{
    doubt:t.doubts?(c,snap)=>bridge('doubt',{topic:t.id,snap}):null,
    sketch:t.sketch?{load:()=>bridge('sceneRead',{topic:t.id}),save:raw=>bridge('sceneSave',{topic:t.id,raw}),generate:(passage,focus)=>bridge('sketch',{topic:t.id,passage,focus})}:null,
    list:()=>({items,links:t.links||[]}),preferences:prefs,
    remember:value=>bridge('remember',value),
    load:(c,m,n)=>bridge('open',{index:m.index,n}),
    stop:n=>bridge('stop',{n}),position:(r,n)=>bridge('position',{x:r.left,y:r.top,w:r.width,h:r.height,n})
  });
}
