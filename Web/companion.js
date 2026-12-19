'use strict';
globalThis.Companion=(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const art=(f,cl,html)=>{
   const group=document.createElementNS('http://www.w3.org/2000/svg','g');
   group.setAttribute('class',cl);group.innerHTML=html;
   f.append(group);return group;
 };
 const bookArt='<path fill="#74abff" stroke="#4268af" stroke-width="4" d="M-124 44Q-54 35 0 68Q54 35 124 44L112 145Q48 141 0 164Q-54 144-112 145Z"/>'+
   '<path d="M-111 47Q-43 40 0 68Q43 40 111 47M0 68V158" stroke="#fff" stroke-width="6" fill="none"/>'+
   '<path class="turnLeaf" d="M0 70Q40 31 105 37L98 127Q43 127 0 158Z" fill="#f5faff" stroke="#bdd9ff" stroke-width="2"/>'+
   '<path d="M49 82h32l-3 41-14-11-15 10Z" fill="white"/>'+
   '<path d="M-94 65q30-3 66 10m-65 6q31-3 52 5" fill="none" stroke="#ccedff" stroke-width="5" stroke-linecap="round"/>'+
   '<g fill="white" stroke="#a8c6ed" stroke-width="4"><ellipse cx="-115" cy="104" rx="24" ry="20"/><ellipse cx="115" cy="104" rx="24" ry="20"/></g>';
 let wait,stop;
 function read(){
   clearTimeout(wait);stop?.();
   const node=document.querySelector('#luma');
   if(!node)return;
   const ctrl=new AbortController();
   const hide=()=>{clearTimeout(wait);node.classList.remove('readingAlong');};
   const idle=()=>{
     if(!node.isConnected){stop();return;}
     if(reduced.matches||document.hidden||panel.open||Exam.visible()||node.matches(':hover,.asking,[aria-expanded=true]')||document.querySelector('#tutor,#pens,#memo'))return;
     const f=node.querySelector('.bear');
     if(!f)return;
     if(!f.querySelector('.readerBook'))art(f,'readerBook',bookArt);
     node.classList.add('readingAlong');
   };
   const schedule=()=>{hide();if(!reduced.matches)wait=setTimeout(idle,4800);};
   const opts={passive:true,signal:ctrl.signal};
   page.addEventListener('scroll',schedule,opts);
   document.addEventListener('visibilitychange',schedule,opts);
   document.addEventListener('close',schedule,{...opts,capture:true});
   reduced.addEventListener('change',schedule,opts);
   node.addEventListener('pointerdown',hide,opts);node.addEventListener('pointerleave',schedule,opts);
   node.addEventListener('focus',hide,opts);node.addEventListener('blur',schedule,opts);
   stop=()=>{hide();ctrl.abort();stop=null;};schedule();
 }
 function star(){
   const f=document.querySelector('#luma .bear');
   if(!f||reduced.matches)return;
   const spark=art(f,'savedStar','<path d="M0-33 10-11 36-8 17 8 21 34 0 22-21 34-16 8-35-8-10-11Z" fill="#ffd774" stroke="#d89a37" stroke-width="4"/>');
   spark.animate([{transform:'translate(0,60px) scale(.25)'},{offset:.56,transform:'translate(0,-100px) rotate(12deg)'},{transform:'translate(0,-140px) scale(.6)',opacity:0}],{duration:970,easing:'ease-out'}).finished.then(()=>spark.remove(),()=>spark.remove());
 }
 const hand='<ellipse cy="2" rx="26" ry="23" stroke="#9abaeb" fill="white" stroke-width="4"/>';
 function instrument(mode){
   const drum=mode==='drum'?'<path fill="#e69a76" stroke="#a65d4b" stroke-width="4" d="M-94 96v53q94 36 188 0V96Z"/><path d="M-88 104l28 50 30-41 30 52 30-52 30 42 30-50" stroke="#ffe296" stroke-width="6" fill="none"/><ellipse cy="95" rx="95" ry="25" fill="#fff7df" stroke="#bd7760" stroke-width="5"/>':'';
   return drum+[-1,1].map(k=>{
     const stick=mode==='shake'?'<rect x="-6" y="-64" width="12" height="102" rx="6" fill="#dea36e"/><ellipse cy="-86" rx="29" ry="44" fill="'+(k===1?'#ff997e':'#67a8ff')+'"/><path d="M-28-82h56m-53 15h50" stroke="#fff6d2" stroke-width="7"/>':mode==='drum'?'<path d="M-8 0L91 -25" stroke="#ac7849" stroke-width="10"/><circle cx="91" cy="-25" r="11" fill="#f8b34d"/>':k===1?'<path d="M0 1L57-132" stroke="#526483" stroke-width="6"/><path d="M0 1l13-30" stroke="#ddb04f" stroke-width="11"/>':'';
     return '<g transform="scale('+(-k)+' 1) translate(-133 62)"><g class="beatHand '+(k===1?'rightHand':'leftHand')+'">'+stick+hand+'</g></g>';
   }).join('');
 }
 function rest(){
   Guide.end();
   show('<section class="musicRest conversation"><div class="breakStage">'+mascot().replace('id="gaze"','')+'</div><h2>歇一会儿</h2>'+
     '<p class="dim" role="status"></p><div class="breakTools"><button data-dance>跳一段</button><button data-change hidden>换个动作</button></div>'+
     act('restDone','继续学习','primary')+'<label><input type="checkbox" '+(st.musicRest===false?'':'checked')+'> 音乐播放时自动跳舞</label><small>仅在休息时查看播放器状态，不录音。</small></section>');
   const root=panel.querySelector('.musicRest'),f=root.querySelector('.bear'),toggle=root.querySelector('input');
   const next=root.querySelector('[data-change]'),dance=root.querySelector('[data-dance]');
   let override=null,active=false,mode=0,busy=false,clock,rotation,revision=0;
   const scenes=['shake','drum','conduct'],titles=['一起摇沙锤','我来打鼓','听我的指挥'];
   const live=()=>root.isConnected&&panel.open;
   const draw=()=>{
     f.querySelector('.bandArt')?.remove();
     root.dataset.dance=active?scenes[mode]:'quiet';
     if(active)art(f,'bandArt',instrument(scenes[mode]));
     root.querySelector('[role=status]').textContent=active?titles[mode]:'放松一下眼睛，看看远处。';
     next.hidden=!active;dance.textContent=active?'停一下':'跳一段';
   };
   const play=on=>{
     if(active===on)return;
     active=on;clearInterval(rotation);draw();
     if(on&&!reduced.matches)rotation=setInterval(()=>{if(live()&&!document.hidden)next.click();},14500);
   };
   const poll=async()=>{
     if(busy||!live()||!toggle.checked||override===true||document.hidden)return;
     busy=true;const rev=revision;
     try{
       const playing=await host('musicActive');
       if(!live()||rev!==revision)return;
       if(!playing)override=null;
       play(!!playing&&override!==false);
     }catch{if(live())root.querySelector('small').textContent='暂时看不到播放状态，可以手动点「跳一段」。';}
     finally{busy=false;}
   };
   toggle.onchange=()=>{revision++;st.musicRest=toggle.checked;save(true);override=null;play(false);poll();};
   dance.onclick=()=>{revision++;override=!active;play(override);};
   next.onclick=()=>{mode=(mode+1)%scenes.length;draw();};
   const changes=new MutationObserver(()=>{
     if(live())return;
     changes.disconnect();clearInterval(clock);clearInterval(rotation);
   });
   changes.observe(panel,{childList:true,attributes:true,attributeFilter:['open']});
   draw();poll();clock=setInterval(poll,1550);
 }
 return {rest,read,star,clear:()=>stop?.()};
})();
