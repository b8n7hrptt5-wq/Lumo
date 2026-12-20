'use strict';
// A sketch is data. Never insert model-provided markup or evaluate scripts.
globalThis.LessonSketch=(()=>{
 const colors={blue:'#4271d6',red:'#ce5446',green:'#178172',ink:'#273957',gold:'#be8014'};
 function parse(raw){
   const a=typeof raw==='string'?JSON.parse(raw):raw;
   function valid(ok){if(!ok)throw Error('动画数据不完整，原来的内容已保留。')}
   function label(s,n){valid(typeof s==='string'&&s.length<=n);return s.trim()}
   valid(a&&Array.isArray(a.steps)&&a.steps.length>=2&&a.steps.length<=6);
   const title=label(a.title,48);valid(title);
   const steps=a.steps.map(s=>{
     valid(s&&Array.isArray(s.draw)&&s.draw.length>0&&s.draw.length<=20);
     const note=label(s.note,180);valid(note);
     const draw=s.draw.map(v=>{
       valid(Array.isArray(v)&&v.length===7);
       const [kind,x,y,u,w,p,t]=v;
       valid(['ball','box','line','text'].includes(kind)&&[x,y,u,w].every(Number.isFinite)&&x>=0&&x<=360&&y>=0&&y<=220&&u>=0&&u<=360&&w>=0&&w<=220);
       valid(typeof p==='string'&&Object.hasOwn(colors,p));
       if(kind==='ball')valid(u>0&&u<=100);
       if(kind==='box')valid(u>0&&w>0);
       return [kind,x,y,u,w,p,label(t,18)];
     });
     return {note,draw};
   });
   return {title,steps};
 }
 function play(node,a){
   const make=(tag,txt)=>{const el=document.createElement(tag);node.append(el);el.textContent=txt||'';return el};
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 360 220');svg.setAttribute('role','img');svg.classList.add('sketchCanvas');
   node.append(svg);
   const note=make('p'),slider=make('input'),bar=make('div'),end=a.steps.length-1;
   note.setAttribute('aria-live','polite');bar.className='sketchBar';
   slider.type='range';slider.min=0;slider.max=end;slider.step='0.01';slider.setAttribute('aria-label','动画进度');slider.style.width='100%';
   let pos=0,frame=0,prev=-1;
   function shape(tag,attrs,txt){
     const el=document.createElementNS(svg.namespaceURI,tag);svg.append(el);
     for(const [key,v] of Object.entries(attrs))el.setAttribute(key,v);
     if(txt)el.textContent=txt;
   }
   function render(t){
     slider.value=pos=Math.min(end,Math.max(0,t));svg.replaceChildren();
     const i=Math.floor(pos),a0=a.steps[i],next=a.steps[i+1];
     if(i!==prev){prev=i;note.textContent=(i+1)+' / '+(end+1)+'　'+a0.note;svg.setAttribute('aria-label',a0.note)}
     a0.draw.forEach((v,j)=>{
       const target=next?.draw[j];
       const [kind,x,y,u,h,p,txt]=v.map((val,k)=>k>0&&k<5&&target?.[0]===v[0]?val+(target[k]-val)*(pos-i):val);
       const fill=colors[p];
       if(kind==='ball')shape('circle',{cx:x,cy:y,r:u,fill});
       if(kind==='box')shape('rect',{x,y,width:u,height:h,fill,rx:4});
       if(kind==='line')shape('line',{x1:x,y1:y,x2:u,y2:h,stroke:fill,'stroke-width':2});
       const pad=Math.min(150,txt.length*6+4);
       if(txt)shape('text',{x:Math.min(360-pad,Math.max(pad,x+(kind==='box'?u/2:0))),y:Math.max(14,Math.min(215,y-(kind==='ball'?u+6:kind==='text'?0:6))),fill:kind==='text'?fill:colors.ink,'font-size':12,'text-anchor':'middle'},txt);
     });
   }
   function control(t,fn){const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=fn;bar.append(b);return b}
   function stop(){cancelAnimationFrame(frame);frame=0;toggle.textContent='播放'}
   const toggle=control('播放',()=>{
     if(frame){stop();return}
     if(pos>=end)render(0);
     const start=performance.now()-pos*1800,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
     toggle.textContent='暂停';
     function tick(now){
       const t=(now-start)/1800;
       if(!reduce||Math.floor(t)!==pos)render(reduce?Math.floor(t):t);
       if(t>=end)stop();else frame=requestAnimationFrame(tick);
     }
     frame=requestAnimationFrame(tick);
   });
   slider.oninput=()=>{stop();render(+slider.value)};
   control('上一步',()=>{stop();render(Math.ceil(pos)-1)});
   control('下一步',()=>{stop();render(Math.floor(pos)+1)});
   control('复位',()=>{stop();render(0)});
   render(0);return stop;
 }
 return {parse,play};
})();
