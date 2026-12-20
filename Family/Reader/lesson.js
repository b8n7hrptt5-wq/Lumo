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
