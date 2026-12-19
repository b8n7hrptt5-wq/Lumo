'use strict';
const Original=(()=>{
 function markup(s){
   const p=s.originalPage;
   if(!p)return '';
   return `<figure class="originalPage">
     <figcaption><span>原件　${p.page} / ${p.total}</span>${act('pageView:'+s.id,'放大查看','link')}</figcaption>
     <div data-block="pdf-${s.id}"><img loading="lazy" draggable="false" width="${p.width}" height="${p.height}" alt="资料原件第 ${p.page} 页" src="data:image/jpeg;base64,${p.jpeg}"></div>
   </figure>`;
 }
 function open(id){
   const list=book.sections.filter(s=>s.originalPage);
   let idx=list.findIndex(s=>s.id===id);
   if(idx<0||st.route!=='book')return;
   Tutor.leave();Drawing.end();host('stop');
   show(`<header><strong></strong><button type="button" aria-label="上一张原页" data-view="prev">‹</button>
     <button type="button" aria-label="下一张原页" data-view="next">›</button>
     <button type="button" aria-label="缩小原页" data-view="minus">−</button>
     <button type="button" aria-label="还原至适合窗口" data-view="fit">适合窗口</button>
     <button type="button" aria-label="放大原页" data-view="plus">＋</button></header>
     <div class="originalSheet" tabindex="0" aria-label="原件预览"><img draggable="false"></div>`);
   panel.classList.add('pageView');
   const area=$('.originalSheet'),img=area.querySelector('img');
   let scale=1,drag=null;
   const control=k=>panel.querySelector('[data-view="'+k+'"]');
   function zoom(s,x=area.clientWidth/2,y=area.clientHeight/2){
     const old=img.getBoundingClientRect(),bounds=area.getBoundingClientRect();
     const fx=(x+bounds.left-old.left)/old.width,fy=(y+bounds.top-old.top)/old.height;
     scale=Math.max(1,Math.min(6,s));
     img.style.width=(Math.min(area.clientWidth-28,(area.clientHeight-28)*Number(img.dataset.aspect))*scale)+'px';
     if(old.width&&old.height){
       area.scrollLeft=fx*img.offsetWidth+img.offsetLeft-x;
       area.scrollTop=fy*img.offsetHeight+img.offsetTop-y;
     }
     control('fit').textContent=scale===1?'适合窗口':Math.round(scale*100)+'%';
     control('minus').disabled=scale===1;control('plus').disabled=scale===6;
     area.classList.toggle('zoomed',scale>1);
   }
   function display(n){
     idx=Math.min(list.length-1,Math.max(n,0));
     const p=list[idx].originalPage;
     panel.querySelector('header strong').textContent='原件　第 '+p.page+' / '+p.total+' 页';
     control('prev').disabled=!idx;control('next').disabled=idx===list.length-1;
     img.style.width='';img.width=p.width;img.height=p.height;img.alt='原件第 '+p.page+' 页';
     img.src='data:image/jpeg;base64,'+p.jpeg;
     img.dataset.aspect=p.width/p.height;
     zoom(1);area.scrollTo(0,0);
   }
   control('prev').onclick=()=>display(idx-1);control('next').onclick=()=>display(idx+1);
   control('plus').onclick=()=>zoom(scale*1.4);control('minus').onclick=()=>zoom(scale/1.4);
   control('fit').onclick=()=>zoom(1);
   area.ondblclick=e=>{const r=area.getBoundingClientRect();zoom(scale===1?2.5:1,e.clientX-r.x,e.clientY-r.y);};
   area.onpointerdown=e=>{
     if(!e.isPrimary||e.button!==0||scale===1)return;
     drag={x:e.clientX+area.scrollLeft,y:e.clientY+area.scrollTop};
     area.setPointerCapture(e.pointerId);
   };
   area.onpointermove=e=>{if(drag&&e.isPrimary)area.scrollTo(drag.x-e.clientX,drag.y-e.clientY);};
   area.onlostpointercapture=()=>{drag=null;};
   const resize=new ResizeObserver(()=>zoom(scale));
   resize.observe(area);
   panel.addEventListener('close',()=>resize.disconnect(),{once:true});
   const stop=new MutationObserver(()=>{if(!area.isConnected){resize.disconnect();stop.disconnect();}});
   stop.observe(panel,{childList:true});
   display(idx);area.focus();
 }
 return {markup,open};
})();
