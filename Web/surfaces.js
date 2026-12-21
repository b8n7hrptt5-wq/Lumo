'use strict';
// Close the real dialog synchronously (Escape, focus return, exam clock).
// Only its painted, inert surface survives for the short return trip.
globalThis.Surfaces=(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const ease='cubic-bezier(.19,.82,.24,1)';
 const sheet=document.querySelector('#panel');
 const jobs=new Map(), retiring=new Map();
 const flat=()=>reduced.matches||document.hidden;
 const rest={opacity:1,transform:'none'};
 const position=el=>{
   const s=getComputedStyle(el);
   return {opacity:Number(s.opacity),transform:s.transform};
 };
 function cancel(el){
   const job=jobs.get(el);
   if(job){jobs.delete(el);job.animation.cancel();}
 }
 function travel(el,from,to,time,end,curve=ease){
   cancel(el);
   if(flat()||!el.animate){end?.();return;}
   const animation=el.animate([from,to],{duration:time,easing:curve});
   const job={animation,end};jobs.set(el,job);
   function done(){
     if(jobs.get(el)!==job)return;
     jobs.delete(el);end?.();
   }
   animation.finished.then(done,done);
 }
 function finish(){
   for(const [el,job] of jobs){cancel(el);job.end?.();}
 }
 // Never scale a full test paper. Its linked panes read screen deltas as scroll offsets.
 const away=el=>el.dataset.place?{opacity:0,transform:'translateY(5px)'}:el===sheet?
   {opacity:0,transform:'translateY(16px) scale(.951)'}:
   {opacity:0,transform:'translateY(18px)'};
 function clear(el){
   el.removeAttribute('data-leaving');el.inert=false;
 }
 function bind(el){
   let wasOpen=el.open;
   // showModal() runs autofocus before the MutationObserver fires.
   el.addEventListener('beforetoggle',e=>{
     if(e.newState==='open')el.inert=false;
   });
   new MutationObserver(()=>{
     if(!el.open&&el.dataset.place&&!globalThis.Workspace?.current())globalThis.Workspace?.sync();
     if(wasOpen===el.open)return;
     wasOpen=el.open;
     if(el===sheet&&el.classList.contains('nav')){
       cancel(el);clear(el);return;
     }
     if(el.open){
       const from=jobs.has(el)?position(el):away(el);
       clear(el);
       travel(el,from,rest,Math.max(105,285*(1-from.opacity)));
     }else{
       if(el.dataset.place&&globalThis.Workspace?.current()){
         cancel(el);clear(el);return;
       }
       const from=jobs.has(el)?position(el):rest;
       el.inert=true;el.dataset.leaving='';
       travel(el,from,away(el),Math.max(70,185*from.opacity),()=>{
         clear(el);
         if(!el.open&&el===sheet&&el.dataset.place&&el.querySelector('.addCourse,.musicRest,.collection'))el.replaceChildren();
         if(!el.open&&el.id==='examRoom')el.querySelectorAll('.examBar,.examBody').forEach(n=>n.replaceChildren());
       },'cubic-bezier(.4,0,.66,.85)');
     }
   }).observe(el,{attributes:true,attributeFilter:['open']});
 }
 bind(sheet);
 document.addEventListener('beforetoggle',e=>{
   const el=e.target;
   if(el.id!=='dayOptions')return;
   const from=position(el);
   cancel(el);clear(el);
   if(e.newState==='closed'&&!flat()){
     el.dataset.leaving='';el.inert=true;
     travel(el,from,{opacity:0,transform:'scale(.91)'},145,()=>clear(el),'ease-in');
   }
 },true);
 // When settings drills down without closing, interpolate the panel's
 // proportions from its last on-screen bounds. Don't move focus or scroll.
 function replace(nav){
   if(!sheet.open)sheet.inert=false;
   if(!sheet.open||nav||sheet.matches('.nav')||flat())return;
   // A right-hand page keeps the same bounds. Avoid a synchronous style
   // and geometry read for every sidebar click, especially on long lists.
   const kind=sheet.className;
   if(sheet.dataset.place){
     queueMicrotask(()=>{
       if(!sheet.open||!sheet.dataset.place||kind===sheet.className)return;
       const main=sheet.querySelector('h2')?.parentElement;
       if(main&&main!==sheet)travel(main,{opacity:.75,transform:'translateY(3px)'},rest,145);
     });
     return;
   }
   const before=sheet.getBoundingClientRect();
   const back=!!sheet.querySelector('.backSettings');
   const prior=position(sheet);
   queueMicrotask(()=>{
     if(!sheet.open||sheet.matches('.nav')||kind===sheet.className)return;
     if(sheet.dataset.place){
       const main=sheet.querySelector('h2')?.parentElement;
       if(main&&main!==sheet)travel(main,{opacity:.55,transform:'translateY(4px)'},rest,175);
       return;
     }
     const sx=Math.max(.9,Math.min(1.08,before.width/sheet.offsetWidth));
     const sy=Math.max(.9,Math.min(1.08,before.height/sheet.offsetHeight));
     const x=back?-9:9;
     travel(sheet,{opacity:Math.min(.83,prior.opacity),transform:`translateX(${x}px) scale(${sx},${sy})`},rest,235);
   });
 }
 // Keep retiring controls out of the live ID namespace and the tab chain.
 function fold(el){
   if(!el||!el.isConnected||flat()||el.matches('.nativeGlass,.preparing,.glassPreparing'))return false;
   const id=el.id;
   const before=position(el),r=el.getBoundingClientRect();
   // Clear unfinished questions immediately even during a visual dismissal.
   if(id==='tutor')el.querySelectorAll('input,textarea').forEach(field=>field.value='');
   if(!r.width||before.opacity<.02)return false;
   stop(id);
   if(id==='sidebar'){
     for(const name of ['--rail','--foot','--art'])el.style.setProperty(name,getComputedStyle(el).getPropertyValue(name));
   }
   el.inert=true;el.setAttribute('aria-hidden','true');
   el.dataset.fold=id;el.removeAttribute('id');
   el.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
   if(id==='sidebar'){
     el.style.backgroundColor='var(--frame)';
   }
   if(id==='pens'){
     el.style.left=r.left+'px';el.style.width=r.width+'px';
     el.closest('.trayAnchor').before(el);
   }
   retiring.set(id,el);
   const transform=id==='sidebar'?'translateX(-36px)':id==='pens'?'translate(-12px,4px) scale(.94)':
     id==='memo'?'translateY(7px) scale(.96)':'scale(.9)';
   travel(el,before,{opacity:0,transform},id==='sidebar'?205:165,()=>{
     retiring.delete(id);el.remove();
   },'cubic-bezier(.36,0,.58,1)');
   return true;
 }
 function stop(id){
   const el=retiring.get(id);if(!el)return;
   retiring.delete(id);cancel(el);el.remove();
 }
 reduced.addEventListener('change',finish);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)finish();});
 window.addEventListener('resize',finish);
 return {bind,replace,fold,stop,finish};
})();

// A page keeps the reader mounted at its scroll position. Only decisions that
// must block navigation (e.g. submission or removal) use the modal top layer.
globalThis.Workspace=(()=>{
 const routes=[
   ['calendar','#calendarDesk'],['deadlines','#deadlineDesk'],['cards','#cardDesk,#allQuery'],['graph','#graphDesk'],
   ['exam','.paperLoading'],['books','.catalogBody,.outlineSections,#pauseDesk'],['review','.mistakePage'],['history','.recordPage'],
   ['stars','#savedFind,.emptySaved'],['library','#sourceLibrary'],['vaults','#vaultForm'],
   ['settings','.preferences,#aiPrefs,#readingForm,#planPrefs,#studio,.looks,.collection'],
   ['today','#todaySheet'],['rest','.musicRest'],['import','.addCourse,#edition,#skillText,#picking']
 ];
 const current=()=>document.querySelector('dialog[open][data-place]')?.dataset.place;
 let owner=null;
 function sync(){
   const front=document.querySelector('dialog[open][data-place]');
   const scroll=document.getElementById('scroll');
   for(const el of [scroll,document.getElementById('floating')])el.inert=!!front;
   if(front){
     const title=front.querySelector('h2,.examBar strong')?.textContent||(front.dataset.place==='import'?'打开资料':'Lumo');
     front.setAttribute('aria-label',title);
     host('chrome',{title,zoom:st.zoom,reader:false});
   }else if(owner){
     chrome();
     if(!document.querySelector('dialog[open]')&&document.activeElement===document.body)
       (document.querySelector('#sidebar [data-act="'+owner+'"]')||scroll).focus({preventScroll:true});
   }
   owner=current();
   Sidebar.sync();
 }
 function mount(el,place){
   if(el.open&&el.matches(':modal')===!!place)el.close();
   if(place)el.dataset.place=place;
   else{
     delete el.dataset.place;
     if(el.id==='panel')el.removeAttribute('aria-label');
   }
   if(!el.open){if(place)el.show();else el.showModal();}
   sync();
 }
 function present(el,nav){
   const place=!nav&&routes.find(([,selector])=>el.querySelector(selector))?.[0];
   mount(el,place);
   if(place){
     const heading=el.querySelector('h2');
     if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
   }
 }
 function exam(el,kind){
   const browse=['list','prepare','preview','batch'].includes(kind);
   if(browse){
     const back=el.querySelector('[data-exam=back]');
     if(back){
       back.className='examDismiss';back.setAttribute('aria-label','关闭');
       back.title='关闭';back.innerHTML=icon('close');
     }
   }
   mount(el,browse?'exam':null);
 }
 function dismiss(){if(current()==='exam'&&!panel.open)Exam.leaveList();else if(panel.open)panel.close();}
 return {present,exam,current,dismiss,sync};
})();
