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
     if(reduced.matches||document.hidden||panel.open||Exam.visible()||node.matches('.musicBuddy,:hover,.asking,[aria-expanded=true]')||document.querySelector('#tutor,#pens,#memo'))return;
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
 // The app's own quiet piano loop works offline. Other players only expose playing / stopped.
 let track=null,manual=null,watching=false,busy=false,stage=null,rotated=0,revision=0;
 function music(on){
   if(track){
     clearInterval(track.loop);track.ctx.close();track.stop.remove();track=null;
   }
   if(!on){manual=null;refresh();return {line:'Lumo 的音乐已关。'};}
   try{
     const ctx=new AudioContext(),stop=document.createElement('button');
     stop.className='lumoMusic';stop.textContent='♫　停止音乐';stop.onclick=()=>music(false);
     document.body.append(stop);
     let time=ctx.currentTime+.04,beat=0;
     const chords=[[48,55,64,67,71],[45,52,60,64,67],[41,48,57,60,64],[43,50,59,62,69]];
     const notes=[0,2,3,1,4,3,2,1,0,1,3,4,2,3,1,2];
     const schedule=()=>{
       if(ctx.currentTime-time>2)time=ctx.currentTime+.05;
       while(time<ctx.currentTime+1.2){
         const pitch=chords[Math.floor(beat/8)%4][notes[beat%16]];
         for(const h of [1,2]){
           const a=ctx.createOscillator(),g=ctx.createGain();
           a.frequency.value=440*2**((pitch-69)/12)*h;
           g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime((h===1?.06:.012)*(beat%4===0?1.22:1),time+.023);
           g.gain.exponentialRampToValueAtTime(.0001,time+1.82);
           a.connect(g).connect(ctx.destination);a.start(time);a.stop(time+1.85);
         }
         beat++;time+=.36;
       }
     };
     schedule();track={ctx,stop,loop:setInterval(schedule,600)};
     ctx.resume().catch(()=>{if(track?.ctx===ctx){music(false);toast('音乐未能播放。');}});
     manual=null;refresh();return {line:'放一段小曲，我来伴舞。'};
   }catch{return {line:'音频设备暂时不可用。'};}
 }
 function dance(on){
   if(panel.open&&panel.querySelector('.musicRest')){
     const btn=panel.querySelector('.musicRest [data-dance]');
     if((panel.querySelector('.musicRest').dataset.dance==='quiet')===on)btn.click();
   }else{manual=on;revision++;refresh();}return {line:on?'沙锤准备好了！':'好，我先歇一会儿。'};
 }
 function clearDance(){
   if(!stage)return;
   stage.querySelector('.bandArt')?.remove();
   delete stage.dataset.dance;stage.classList.remove('musicBuddy');stage=null;
 }
 async function refresh(){
   if(track){
     const container=panel.open?panel:document.body;
     if(track.stop.parentNode!==container)container.append(track.stop);
   }
   const target=()=>document.hidden||panel.open||Exam.visible()?null:document.querySelector('.checkIn:not(.meet,.planning),#luma');
   const node=target();
   if(node!==stage)clearDance();
   if(!node||busy)return;
   const face=node.querySelector('.bear');if(!face)return;
   const rev=revision;
   let playing=!!track;
   if(st.musicRest!==false&&!playing&&manual!==true){
     busy=true;
     try{playing=!!await host('musicActive');}catch{}finally{busy=false;}
     if(rev!==revision||node!==target()||st.musicRest===false)return;
     if(!playing)manual=null;
   }
   if(manual!==true&&(!playing||manual===false||st.musicRest===false&&!track))return clearDance();
   const cycle=Math.floor(Date.now()/14500);
   if(stage===node&&(reduced.matches||rotated===cycle)&&node.querySelector('.bandArt'))return;
   const modes=['shake','drum','conduct'];
   const mode=stage?modes[(modes.indexOf(stage.dataset.dance)+1)%3]:'shake';
   clearDance();stage=node;rotated=cycle;
   node.classList.remove('readingAlong');node.classList.add('musicBuddy');node.dataset.dance=mode;
   art(face,'bandArt',instrument(mode));
 }
 function watch(){
   if(watching)return;
   watching=true;setInterval(refresh,1650);document.addEventListener('visibilitychange',refresh);refresh();
 }

 function rest(){
   Guide.end();
   show('<section class="musicRest conversation"><div class="breakStage">'+mascot().replace('id="gaze"','')+'</div><h2>歇一会儿</h2>'+
     '<p class="dim" role="status"></p><div class="breakTools"><button data-dance>跳一段</button><button data-change hidden>换个动作</button></div>'+
     act('restDone','继续学习','primary')+'<form id="breakCommands"><input type="text" aria-label="休息时的指令" placeholder="说「开始学习」或「计时五分钟」" maxlength="150"><button aria-label="说话" aria-pressed="false" type="button">说话</button></form>'+'<label><input type="checkbox" '+(st.musicRest===false?'':'checked')+'> 音乐播放时自动跳舞</label><small>Lumo 出现时可感知音乐播放器状态，不录音。</small></section>');
   const root=panel.querySelector('.musicRest'),f=root.querySelector('.bear'),toggle=root.querySelector('input');
   const commands=root.querySelector('#breakCommands');
   if(commands){
     commands.querySelector('button').onclick=()=>Tutor.restMic();
     let offer,expires=0;
     const history=[];
     commands.onsubmit=async e=>{
       e.preventDefault();
       const input=commands.querySelector('input'),q=input.value.trim();
       if(!q||input.disabled)return;
       input.value='';
       if(Tutor.enabled('chat')){
         const status=root.querySelector('.dim'),pending=Date.now()<expires?offer:null;
         offer=null;input.disabled=true;status.textContent='在听你说…';
         try{
           const result=await Tutor.modelTurn('ask',{lesson:null,history:history.slice(-4),question:q},pending,live);
           if(!result||result.handled||!live())return;
           status.textContent=result.reply;
           history.push({question:q,reply:result.reply});
           offer=result.offer;expires=Date.now()+90000;
         }catch(e){if(live()){status.textContent=e.message||'暂时没连上，请再试一次。';input.value=q;}}
         finally{input.disabled=false;if(live())input.focus();}
         return;
       }
       if(/^(?:开始|学习|开始学习|开始课程|继续学习|继续|上课|接着学|回去学习)[吧啊。！]*$/.test(q)){Today.dispatch('restDone');return;}
       const local=globalThis.StudyDesk?.command(q);
       const result=local?{line:await local}:offer&&/^(好的?|行|确认|可以)[。！]*$/.test(q)?LumoAssistant.confirm(offer):LumoAssistant.run(q);
       offer=result?.offer;
       if(!result?.handled)root.querySelector('.dim').textContent=result?.line||'休息时可以让我计时、放音乐，或者说“开始学习”。';
     };
   }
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
     if(track&&override!==false){play(true);return;}
     if(busy||!live()||!toggle.checked||override===true||document.hidden)return;
     busy=true;const rev=revision;
     try{
       const playing=!!track||await host('musicActive');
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
 return {watch,music,dance,rest,read,star,clear:()=>stop?.()};
})();
