'use strict';
// Effects never own the route, scroll position, input focus or saved coordinates.
globalThis.LumaMotion=(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const face=()=>document.querySelector('#tutor .bear,.intro>.bear,#luma:not(.asking)>.bear');
 const pending=new Set();
 const ease='cubic-bezier(.2,.8,.22,1)';
 let intro=null,typing=0,blinkTimer,frame,point;
 function play(node,frames,duration,delay=0,easing=ease){
   if(!node?.animate||reduced.matches)return;
   const a=node.animate(frames,{duration,delay,easing,fill:'backwards'});
   pending.add(a);
   const clear=()=>pending.delete(a);
   a.finished.then(clear,clear);
   return a;
 }
 function part(el,name,values,duration,delay=0){
   return play(el?.querySelector('.'+name),values.map(transform=>({transform})),duration,delay,'ease-in-out');
 }
 function blink(el){
   part(el,'eyes',['scaleY(1)','scaleY(.09)','scaleY(1)'],152);
 }
 function wake(){
   clearTimeout(blinkTimer);
   if(document.hidden||reduced.matches)return;
   blinkTimer=setTimeout(()=>{
     const f=face();
     if(!intro&&f&&!document.querySelector('dialog[open]')&&!f.matches('.greeting,[data-mood=thinking]')){
       blink(f);
       if(f.closest('.intro')&&!f.dataset.mood&&performance.now()>typing&&Math.random()<.45){
         const side=Math.random()<.5?-1:1;
         part(f,'look',['translateY(0)',`translate(${side*20}px,14px)`,`translate(${side*20}px,14px)`,'translateY(0)'],1050,100);
         part(f,'accessory',['rotate(0deg)',`rotate(${side*6}deg)`,'rotate(0deg)'],680,125);
       }
     }
     wake();
   },4200+Math.random()*4300);
 }
 function ping(f){
   part(f,'sparks',['scale(.5)','scale(1.24)','scale(.94)','scale(1)'],390);
 }
 let lastGesture='wink';
 const gestures=new WeakMap();
 function gesture(f,style){
   if(!f?.matches('.conversation>.bear')||f.dataset.mood||intro)return;
   clearTimeout(gestures.get(f));
   f.dataset.gesture=style;
   if(!reduced.matches){
     part(f,'sparks',['scale(.85)','scale(1.35)','scale(1)'],350);
     play(f,[{translate:'0 0'},{translate:'0 -6px'},{translate:'0 0'}],425);
   }
   gestures.set(f,setTimeout(()=>{delete f.dataset.gesture;gestures.delete(f);},900));
 }
 function respond(f=face()){
   if(!f||intro||reduced.matches)return;
   gesture(f,'happy');
   ping(f);
   part(f,'look',['translateY(0)','translateY(11px)','translateY(-3px)','translateY(0)'],380);
   blink(f);
 }
 // A single pen stroke per letter, plus a short, blue flick from the last 'o'.
 function launch(short){
   const f=document.querySelector('.checkIn>.bear');
   if(!f?.animate||reduced.matches||innerHeight<340)return false;
   finish();
   const r=f.getBoundingClientRect(),cx=innerWidth/2,cy=innerHeight*.48;
   const unit=Math.min(1,innerWidth/405,innerHeight/440);
   const scale=113*unit/r.width;
   if(!Number.isFinite(scale))return false;
   const mark=document.createElement('div');
   mark.id='launchMark';mark.setAttribute('aria-hidden','true');
   mark.innerHTML=`<svg viewBox="0 0 222 80" fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M7 7V56Q7 67 18 67H43"/>
    <path d="M54 26V50C54 74 88 74 88 50V26 M88 49V66"/>
    <path d="M104 66V27 M104 42C104 20 133 19 133 42V66 M133 42C133 19 162 20 162 42V66"/>
    <path d="M213 45C213 18 175 18 175 46C175 74 213 74 213 46Z"/>
    <path stroke="var(--luma-blue)" stroke-width="5" d="M202 12l3-8 M213 15l6-6"/>
   </svg>`;
   Object.assign(mark.style,{left:cx-49*unit+'px',top:cy-40*unit+'px',width:222*unit+'px'});
   document.body.append(mark);
   const seq=[],ms=n=>n*(short ? .73 : 1);
   const run=(el,frames,time,delay=0,curve='ease-in-out')=>{
     const a=play(el,frames,ms(time),ms(delay),curve);seq.push(a);return a;
   };
   const pose=(x,y,s,deg)=>`translate(${cx-r.x-r.width/2+x*unit}px,${cy-r.y-r.height/2+y*unit}px) rotate(${deg}deg) scale(${scale*s})`;
   run(f,[
     {offset:0,transform:pose(0,19,.48,-12),opacity:0},
     {offset:.16,transform:pose(0,-6,1.06,6),opacity:1},
     {offset:.23,transform:pose(-6,0,.98,5)},
     {offset:.39,transform:pose(-122,0,1,-6)},
     {offset:.6,transform:pose(-119,0,1,2)},
     {offset:.73,transform:pose(-119,0,1,2)},
     {offset:.93,transform:'translate(0,-4px) rotate(-1deg) scale(1.025)'},
     {offset:1,transform:'translate(0,0) rotate(0deg) scale(1)'}
   ].map(k=>({...k,easing:'cubic-bezier(.36,.03,.24,1)'})),1840,0,'linear');
   run(f.querySelector('.look'),[{transform:'translate(0,0)'},{transform:'translate(26px,-4px)'},{transform:'translate(31px,3px)'},{transform:'translate(0,11px)'},{transform:'translate(0,0)'}],1390,350);
   run(f.querySelector('.eyes'),[{transform:'scaleY(1)'},{transform:'scaleY(.07)'},{transform:'scaleY(1)'}],155,305);
   run(f.querySelector('.sparks'),[{transform:'scale(0)'},{transform:'scale(1.28)'},{transform:'scale(1)'}],320,160);
   mark.querySelectorAll('path').forEach((p,i)=>{
     const length=p.getTotalLength()+2;
     p.style.strokeDasharray=length+'px';
     run(p,[{strokeDashoffset:length+'px',opacity:0},{strokeDashoffset:0,opacity:1}],i===4?165:305,630+i*71,ease);
   });
   run(mark,[{opacity:1,transform:'translateX(0) scale(1)'},{opacity:0,transform:'translateX(-20px) scale(.92)'}],175,1280);
   // The final animation owns cleanup. No delay before any control can be used.
   const items=Array.from(f.parentElement.children).filter(el=>el!==f);
   for(const [i,el] of items.entries()){
     const from=el.id==='morning'?{clipPath:'inset(0 43% round 38px)'}:{};
     run(el,[{...from,opacity:0,transform:'translateY(10px)'},{...(el.id==='morning'?{clipPath:'inset(0 -40px round 38px)'}:{}),opacity:1,transform:'translateY(0)'}],340,1440+i*35,ease);
   }
   intro={mark,seq};
   const done=()=>{if(intro?.mark===mark)finish();};
   seq.at(-1).finished.then(done,done);
   return true;
 }
 function birth(){
   const f=document.querySelector('#scroll .intro>.bear');
   if(!f?.animate||reduced.matches)return;
   finish();
   const seq=[],mark=document.createElement('div');
   mark.className='firstLight';mark.setAttribute('aria-hidden','true');
   const r=f.getBoundingClientRect();
   mark.style.left=r.left+r.width/2+'px';mark.style.top=r.top+r.height/2+'px';
   document.body.append(mark);
   function run(el,frames,time,delay=0){
     const a=play(el,frames,time,delay,'cubic-bezier(.25,.72,.32,1)');
     if(a)seq.push(a);
   }
   for(let i=0;i<9;i++){
     const particle=document.createElement('i');mark.append(particle);
     const path=(radius,turn,scale)=>'rotate('+(i*40+turn)+'deg) translateY('+radius+'px) scale('+scale+')';
     run(particle,[{opacity:0,transform:path(118,-85,.15)},{offset:.38,opacity:.94,transform:path(86,-25,1)},{opacity:0,transform:path(0,34,.32)}],560,i*12);
   }
   run(f,[{transform:'scale(.05)',opacity:0},{offset:.18,transform:'scale(.2)',opacity:1},
     {offset:.65,transform:'scale(1.04) rotate(-4deg)'},{transform:'none'}],780,335);
   run(f.querySelector('.look'),[{opacity:0,transform:'translateY(25px)'},{opacity:1,transform:'none'}],380,735);
   run(f.querySelector('.eyes'),[{transform:'scaleY(.02)'},{transform:'scaleY(1)'}],225,818);
   run(f.querySelector('.accessory'),[{opacity:0,transform:'translateY(-40px)'},{opacity:1,transform:'none'}],420,775);
   for(const el of f.parentElement.children)if(el!==f)run(el,[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],400,810);
   intro={mark,seq};
   const settle=()=>{if(intro?.mark===mark){finish();respond(f);}};
   seq.at(-1)?.finished.then(settle,()=>{});
 }
 function finish(){
   if(!intro)return;
   const old=intro;intro=null;
   old.mark.remove();old.seq.forEach(a=>a.cancel());
 }

 // Only the little drawing moves. Layout, hit regions and ink stay put.
 function depart(){
   dropReward();finish();
   const f=face();
   if(reduced.matches||!f)return null;
   return {rect:f.getBoundingClientRect(),costume:f.querySelector('.accessory')?.innerHTML};
 }
 function arrive(old,route,entrance){
   if(reduced.matches)return;
   const f=face(),paper=document.querySelector('#scroll article');
   play(paper,[{opacity:.36},{opacity:1}],210);
   if(!f)return;
   if(route==='book'&&old?.rect.width&&entrance){
     const cloth=f.querySelector('.accessory');
     if(cloth&&old.costume!==cloth.innerHTML){
       const worn=cloth.cloneNode(false);
       worn.innerHTML=old.costume;cloth.before(worn);
       const swap=play(worn,[{opacity:1},{opacity:0}],130,108);
       const remove=()=>worn.remove();swap.finished.then(remove,remove);
       play(cloth,[{opacity:0,transform:'translateY(-10px)'},{opacity:1,transform:'translateY(0)'}],180,180);
     }
     old=old.rect;
     const rect=f.getBoundingClientRect();
     const x=old.x-rect.x+(old.width-rect.width)/2,y=old.y-rect.y+(old.height-rect.height)/2;
     if(rect.width&&Math.hypot(x,y)>90){
       play(f,[
         {transform:`translate(${x}px,${y}px) scale(${old.width/rect.width})`},
         {offset:.62,transform:`translate(${x*.33}px,${Math.max(12-rect.top,y*.28-28)}px) rotate(${Math.sign(-x)*9}deg) scale(1.12)`},
         {offset:.86,transform:'translate(0,3px) rotate(-3deg) scale(.97)'},
         {transform:'translate(0,0) rotate(0deg) scale(1)'}
       ],480,0,'cubic-bezier(.31,.12,.25,1)');
       ping(f);return;
     }
   }
   if(entrance||route==='start')launchGreeting();
   if(route==='end'){
     ping(f);
     part(f,'accessory',['translateY(0)','translateY(-11px)','translateY(2px)','translateY(0)'],440,180);
   }
 }
 function rail(open){
   finish();
   const scroll=document.querySelector('#scroll');
   const start=open?'inset(0 0 0 0 round 0px)':'inset(0 0 0 16% round 22px)';
   const end=open?'inset(0 0 0 0 round 22px)':'inset(0 0 0 0 round 0px)';
   play(scroll,[{clipPath:start},{clipPath:end}],250);
   const intro=document.querySelector('.intro');
   play(intro,[{transform:'translateX('+(open?'-':'')+'7vw)'},{transform:'translateX(0)'}],275);
 }
 function drag(el,x){
   const f=el.querySelector('.bear');
   if(!f||reduced.matches)return;
   f.style.rotate=Math.max(-14,Math.min(14,x*.45))+'deg';
   if(!x){f.style.removeProperty('rotate');ping(f);}
 }
 function look(){
   frame=0;
   if(intro||reduced.matches||document.hidden||performance.now()<typing)return;
   const f=face();
   if(!f||f.dataset.gesture||f.closest('#tutor')||f.matches('.greeting,[data-mood]')||document.querySelector('dialog[open]'))return;
   const r=f.getBoundingClientRect();
   const dx=point.x-r.x-r.width/2,dy=point.y-r.y-r.height/2;
   const distance=Math.hypot(dx,dy);
   const small=f.parentElement.id==='luma';
   const amount=(small?15:25)/Math.max(85,distance);
   const gaze=f.querySelector('.look');
   gaze.style.transform=small&&distance>210?'':`translate(${Math.round(dx*amount)}px,${Math.round(dy*amount)}px)`;
   if(distance<r.width*.55&&!f.hasAttribute('data-near')){
     f.dataset.near='';ping(f);
     part(f,'accessory',['rotate(0deg)','rotate(-7deg)','rotate(0deg)'],320);
   }else if(distance>r.width*.75)delete f.dataset.near;
 }
 function input(e){
   if(!e.target.matches('.talkBox input')||reduced.matches)return;
   const f=face();if(!f)return;
   typing=performance.now()+950;
   f.querySelector('.look').style.transform='translate('+Math.min(18,-18+e.target.value.length*2)+'px,22px)';
 }
 // Scoped state: a late callback from a closed question cannot affect a new one.
 const moods=new WeakMap();
 function mood(name,on,f=face()){
   if(!f)return;
   let states=moods.get(f);
   if(!states)moods.set(f,states=new Set());
   if(on)states.add(name);else states.delete(name);
   const value=['speaking','thinking','listening'].find(key=>states.has(key));
   if(value===f.dataset.mood)return;
   const previous=f.dataset.mood;
   if(value){
     delete f.dataset.gesture;delete f.dataset.near;
     f.dataset.mood=value;ping(f);
   }else{
     delete f.dataset.mood;
     if(previous==='speaking')gesture(f,'happy');
   }
   f.querySelector('.look').style.transform='';
 }
 function think(){
   const f=face();
   mood('thinking',true,f);
   return ()=>mood('thinking',false,f);
 }
 document.addEventListener('click',e=>{
   const f=e.target.closest?.('.conversation>.bear');
   if(!f||f.dataset.mood)return;
   lastGesture=lastGesture==='wink'?'happy':'wink';
   gesture(f,lastGesture);
 });
 // The hit box stays still. Only the portrait follows the pointer, never the ink surface.
 const portraits='#artist,.railDrawing,.collection .pair>img';
 let buddy,portrait,raf=0,tiltX=0,tiltY=0,prevX=0,lastTurn=0,turns=0,dir=0,reset=0;
 function settle(){
   cancelAnimationFrame(raf);raf=0;clearTimeout(reset);
   if(portrait){portrait.style.removeProperty('translate');portrait.style.removeProperty('rotate');}
   buddy?.removeAttribute('data-wave');
   buddy=portrait=null;turns=dir=0;
 }
 function follow(e){
   const target=e.target.closest?.(portraits);
   if(!target||reduced.matches||e.buttons!==0)return;
   if(buddy!==target){
     settle();buddy=target;
     portrait=target.id==='artist'?target.firstElementChild:target;
     prevX=e.clientX;
   }
   const r=buddy.getBoundingClientRect();
   const x=Math.max(-1,Math.min(1,2*(e.clientX-r.left)/r.width-1));
   const y=Math.max(-1,Math.min(1,2*(e.clientY-r.top)/r.height-1));
   const now=performance.now(),dx=e.clientX-prevX;
   if(Math.abs(dx)>5){
     if(dir!==Math.sign(dx)){
       turns=now-lastTurn<390?turns+1:1;lastTurn=now;dir=Math.sign(dx);
       if(turns>=3){
         buddy.dataset.wave='yes';turns=0;
         play(portrait,[{transform:'translateY(0)'},{transform:'translateY(-6px) rotate(-5deg)'},{transform:'translateY(1px) rotate(3deg)'},{transform:'none'}],390);
         clearTimeout(reset);reset=setTimeout(()=>buddy?.removeAttribute('data-wave'),480);
       }
     }
     prevX=e.clientX;
   }
   tiltX=x;tiltY=y;
   if(!raf)raf=requestAnimationFrame(()=>{
     raf=0;if(!portrait)return;
     portrait.style.translate=(tiltX*4)+'px '+(tiltY*2-2)+'px';
     portrait.style.rotate=(tiltX*6)+'deg';
   });
 }
 document.addEventListener('pointermove',follow,{passive:true});
 document.addEventListener('pointerout',e=>{if(buddy&&!buddy.contains(e.relatedTarget))settle()});
 document.addEventListener('pointerdown',e=>{
   const button=e.target.closest?.('#artist');
   if(!button)return;
   settle();
   play(button.firstElementChild,[{transform:'none'},{transform:'translateY(2px) rotate(4deg)'},{transform:'translateY(-3px) rotate(-2deg)'},{transform:'none'}],310);
 },{passive:true});
 window.addEventListener('blur',settle);
 reduced.addEventListener('change',settle);
 // Attach to the result row so moving the page never detaches a burst from its answer.
 let reward;
 function dropReward(){
   if(!reward)return;
   const {badge,anchor,effects}=reward;reward=null;
   anchor.classList.remove('rewardAnchor');badge.remove();
   effects.forEach(a=>a.cancel());
 }
 function celebrate(anchor,left=false){
   if(!anchor?.isConnected||document.hidden)return;
   dropReward();
   const badge=document.createElement('span');
   badge.setAttribute('aria-hidden','true');badge.className='lumaReward'+(left?' cheerLeft':'');
   badge.innerHTML='<svg viewBox="-20 -20 40 40" fill="none"><circle r="17" fill="#fff" stroke="#a3c8ff"/>'+
     '<path stroke="#192b41" stroke-width="1.8" stroke-linecap="round" d="M-10-3q3-6 6 0M4-3q3-6 6 0M-4 3q4 6 8 0"/>'+
     '<path stroke="#ffb296" stroke-width="2.5" stroke-linecap="round" d="M-11 1h3m16 0h3"/>'+
     '<path stroke="#619afa" stroke-linecap="round" stroke-width="2" d="M11-16l1-3m3 6 3-2"/></svg>';
   anchor.classList.add('rewardAnchor');anchor.append(badge);
   const effects=[];
   reward={badge,anchor,effects};
   const retire=()=>{if(reward?.badge===badge)dropReward();};
   if(reduced.matches||!badge.animate){setTimeout(retire,850);return;}
   const animate=(el,frames,duration,delay=0)=>{
     const a=play(el,frames,duration,delay,'linear');effects.push(a);return a;
   };
   const smile=animate(badge.firstElementChild,[
     {opacity:0,transform:'scale(.48) translateY(5px)'},{offset:.18,opacity:1,transform:'scale(1.1) rotate(-8deg)'},
     {offset:.32,transform:'scale(1) rotate(4deg)'},{offset:.8,opacity:1,transform:'scale(1)'},
     {opacity:0,transform:'scale(.85) translateY(2px)'}],1060);
   const palette=['#538efa','#ffae36','#41beb2','#ff897f','#89acff'];
   for(const [side,delay,count] of [[-1,45,10],[1,190,9]]){
     const cx=side*23,cy=-5;
     for(let i=0;i<count;i++){
       const a=(i+.13*side)*2*Math.PI/count,r=11+(i%3)*4;
       const ray=document.createElement('i');
       ray.style.background=palette[(i+side+1)%palette.length];badge.append(ray);
       const path=(d,y,s)=>'translate('+(cx+Math.cos(a)*r*d)+'px,'+(cy+Math.sin(a)*r*d+y)+'px) rotate('+a+'rad) scale('+s+')';
       animate(ray,[{transform:path(0,7,0),opacity:0},{offset:.17,transform:path(.23,-1,1),opacity:1},
         {offset:.46,transform:path(.83,-3,1),opacity:1},{transform:path(1.24,5,.15),opacity:0}],640+i%4*40,delay);
     }
   }
   smile.finished.then(retire,retire);
 }
 function interrupt(){
   dropReward();
   finish();
   for(const a of pending)a.cancel();
 }
 for(const type of ['keydown','pointerdown','wheel','resize'])window.addEventListener(type,interrupt,{capture:true,passive:true});
 document.addEventListener('pointermove',e=>{
   if(reduced.matches||intro||e.buttons)return;
   point={x:e.clientX,y:e.clientY};
   if(!frame)frame=requestAnimationFrame(look);
 },{passive:true});
 document.addEventListener('input',input);
 document.addEventListener('visibilitychange',wake);
 reduced.addEventListener('change',()=>{
   interrupt();wake();
   const f=face();if(f){f.style.removeProperty('rotate');f.querySelector('.look').style.transform='';delete f.dataset.near;}
 });
 wake();
 return {launch,birth,depart,arrive,rail,drag,respond,mood,think,finish,celebrate};
})();
