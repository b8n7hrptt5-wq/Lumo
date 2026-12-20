'use strict';
// Ranges never split text nodes or change the offsets used by personal annotations.
globalThis.ReadingTips=(()=>{
 const key='lumo.showStudyHints';
 let enabled=true,controller,card,active,pinned,pending,timer,closeTimer,entries=[],root;
 try{enabled=localStorage.getItem(key)!=='off'}catch{}
 function evidence(s){
   const rows=[],seen=new Set();
   for(const row of String(s||'').split('\n')){
     const [year,paper,number,point]=row.split('|').map(v=>v.trim());
     if(!/^(19|20)\d{2}$/.test(year)||!paper||!number||!point||/模拟|练习卷|样卷|待核|不详|干扰项|背景词/.test(row)||seen.has(year))continue;
     seen.add(year);rows.push({year,paper,number,point});
   }
   return rows;
 }
 function describe(a){
   const sources=evidence(a.sources);
   const title=[a.kind==='trap'?'易混条件':'重点',sources.length>2?'本地卷常考':sources.length===2?'两年考过':''].filter(Boolean).join(' · ');
   return {title,sources};
 }
 function clear(){
   clearTimeout(timer);clearTimeout(closeTimer);closeTimer=pending=null;
   card?.remove();card=active=pinned=null;
 }
 function paint(){
   if(!globalThis.CSS?.highlights||!window.Highlight)return;
   for(const kind of ['key','trap']){
     const h=new Highlight();h.priority=-3;
     for(const e of entries)if(enabled&&e.kind===kind)h.add(e.range);
     CSS.highlights.set('lesson-'+kind,h);
   }
 }
 function toggle(v){
   enabled=!!v;clear();
   try{localStorage.setItem(key,enabled?'on':'off')}catch{}
   for(const e of entries)e.button.hidden=!enabled;
   paint();
 }
 function stop(){
   clear();controller?.abort();controller=null;
   for(const e of entries)e.button.remove();
   entries=[];paint();root=null;
 }
 function locate(el,quote){
   const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
   let node,all='',nodes=[];
   while((node=walk.nextNode())){
     if(!node.length||node.parentElement.closest('button,svg,[hidden]'))continue;
     nodes.push([node,all.length]);all+=node.data;
   }
   const i=all.indexOf(quote),end=i+quote.length;
   if(i<0||i!==all.lastIndexOf(quote))return;
   const [first,begin]=nodes.find(([n,k])=>k+n.length>i);
   const [last,offset]=nodes.find(([n,k])=>k+n.length>=end);
   const r=new Range();r.setStart(first,i-begin);r.setEnd(last,end-offset);return r;
 }
 function line(parent,tag,text){
   const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
 }
 function show(e,fixed=false){
   if(!enabled||!e.el.isConnected||!getSelection()?.isCollapsed)return;
   const r=e.range.getBoundingClientRect();
   if(!r.height)return;
   clear();active=e;pinned=fixed;
   const {title,sources}=describe(e);
   card=document.createElement('aside');card.className='tipFloat';card.role='tooltip';
   line(card,'strong',title);line(card,'div',e.note);
   for(const s of sources)line(card,'small',[s.year,s.paper,s.number,s.point].join(' · '));
   document.body.append(card);
   const box=card.getBoundingClientRect(),room=innerHeight-r.bottom;
   const below=room>=box.height+14||room>=r.top;
   card.style.left=Math.max(8,Math.min(r.left,innerWidth-box.width-10))+'px';
   card.style.maxHeight=Math.max(38,Math.max(room,r.top)-20)+'px';
   card.style.top=(below?r.bottom+7:Math.max(8,r.top-box.height-7))+'px';
   card.onpointerenter=()=>{clearTimeout(closeTimer);closeTimer=null};
   card.onpointerleave=leave;
 }
 function leave(){
   clearTimeout(timer);pending=null;
   if(!pinned&&!closeTimer)closeTimer=setTimeout(clear,160);
 }
 function hit(ev){
   if(!enabled||ev.buttons||!getSelection()?.isCollapsed)return;
   const block=ev.target.closest?.('[data-block]');
   return entries.find(e=>e.el===block&&Array.from(e.range.getClientRects()).some(r=>
     ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom));
 }
 function mount(container,sections){
   stop();root=container;
   for(const c of sections)for(const a of c.tips||[]){
     const el=a.row?.el;
     if(!el||!a.quote||!a.note)continue;
     const range=locate(el,a.quote);if(!range)continue;
     const button=document.createElement('button');
     const e={...a,el,button,range,kind:a.kind==='trap'?'trap':'key'};
     button.className='tipTarget';button.hidden=!enabled;button.type='button';
     button.setAttribute('aria-label',a.quote+'。'+describe(a).title+'。'+a.note+(a.sources?'。'+a.sources:''));
     button.onfocus=()=>{if(!pinned)show(e)};
     button.onblur=()=>{if(active===e&&!pinned)clear()};
     button.onclick=()=>pinned&&active===e?clear():show(e,true);
     el.after(button);entries.push(e);
   }
   if(!entries.length)return;
   paint();controller=new AbortController();
   const on=(obj,type,fn,capture=false)=>obj.addEventListener(type,fn,{capture,signal:controller.signal});
   on(document,'pointermove',ev=>{
     if(pinned||ev.pointerType==='touch'||card?.contains(ev.target))return;
     const e=hit(ev);
     if(!e){leave();return}
     clearTimeout(closeTimer);closeTimer=null;
     if(e===active||e===pending)return;
     clearTimeout(timer);pending=e;timer=setTimeout(()=>show(e),200);
   });
   on(document,'click',ev=>{
     if(card?.contains(ev.target)||ev.target.closest('.tipTarget'))return;
     const e=hit(ev);if(!e||pinned&&active===e)clear();else show(e,true);
   },true);
   on(document,'scroll',ev=>{if(!card?.contains(ev.target))clear()},true);
   on(document,'selectionchange',()=>{if(!getSelection()?.isCollapsed)clear()});
   on(window,'resize',clear);
   on(window,'blur',clear);
   on(window,'keydown',ev=>{if(card&&ev.key==='Escape'){clear();ev.preventDefault();ev.stopImmediatePropagation()}},true);
 }
 function edit(a,save){
   const d=document.createElement('dialog');d.className='tipEdit';document.body.append(d);
   line(d,'h2','阅读提示');
   const preview=line(d,'p',a.quote);
   function field(label,tag,val){
     const box=line(d,'label',label),el=line(box,tag,'');
     el.value=val||'';return el;
   }
   const kind=field('标记','select');
   for(const [k,v] of [['key','重点'],['trap','易混条件']])line(kind,'option',v).value=k;
   kind.value=a.kind||'key';kind.onchange=()=>preview.dataset.kind=kind.value;kind.onchange();
   const note=field('提示（用一两句话讲清原因）','textarea',a.note);note.maxLength=360;
   const sources=field('已核实的同一考点真题，每行填 年份|卷名|题号|实际考点','textarea',a.sources);sources.maxLength=1600;
   const msg=line(d,'small','仅计独立年份。请排除模拟题、背景词和干扰项。');
   line(d,'button','取消').onclick=()=>d.close();
   const ok=line(d,'button','保存');
   ok.onclick=async()=>{
     const text=sources.value.trim();
     if(!note.value.trim()){note.focus();return}
     if(text&&text.split('\n').filter(Boolean).some(r=>evidence(r).length!==1)){msg.textContent='请逐行填完整，删除未核实的记录。';return}
     ok.disabled=true;
     try{await save({...a,kind:kind.value,note:note.value.trim(),sources:text});d.close()}
     catch{msg.textContent='保存未完成，请检查存储空间。';ok.disabled=false}
   };
   d.onclose=()=>d.remove();d.showModal();note.focus();
 }
 return {mount,stop,toggle,edit,describe,get enabled(){return enabled}};
})();
