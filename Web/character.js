'use strict';
const costumes=[
 ['原样','让我们来复盘吧',''],
 ['围巾','先聊聊昨天吧','<path d="M-63 105L-88 151 -62 162 -38 119M-106 96Q-4 154 106 96Q97 160 -3 155Q-90 152 -106 96" fill="var(--scarf,#5691e9)"/><path d="M-81 138l26 10M-74 128l25 10" stroke="#b3e0ff" stroke-width="5"/>'],
 ['圆眼镜','昨天看懂了哪一步？','<g stroke="#335981" stroke-width="6" fill="#5dafff0d"><circle cx="-54" cy="-33" r="39"/><circle cx="54" cy="-33" r="39"/><path d="M-15 -34Q0 -44 15 -34" fill="none"/></g>'],
 ['纸飞机','今天从哪儿接着学？','<g stroke="#467cce" stroke-width="4" stroke-linejoin="round"><path d="M-125 -111L-30 -167 -49 -103 -78 -116 -94 -103 -92 -118Z" fill="#bce1ff"/><path d="M-94 -103L-77 -122 -30 -167 -92 -118Z" fill="#fff"/></g>'],
 ['耳机','想先听一段，还是自己讲讲昨天的思路？','<g stroke="#446496" stroke-width="5"><path d="M-152 9C-173-206 173-206 152 9" fill="none" stroke-width="12"/><rect x="-170" y="-32" width="42" height="83" rx="18" fill="var(--scarf)"/><rect x="128" y="-32" width="42" height="83" rx="18" fill="var(--scarf)"/><path d="M-157-12v29M143-12v29" stroke="white" stroke-linecap="round"/></g>'],
 ['小芽','昨天哪一步，你现在能自己讲出来了？','<g transform="translate(-42 -128) rotate(-12)" stroke="#397958" stroke-width="4" stroke-linejoin="round"><path d="M0 5Q-1-12-15-29Q-56-36-56-10Q-38 6-9-12M-2-4Q8-42 54-30Q48 0 0-4" fill="#95d3a2"/><path d="M0 4Q-12-12-34-16M0-3L32-21" fill="none"/></g>'],
 ['领结','今天想从哪个问题开始？','<g transform="translate(0 128)" fill="var(--scarf)" stroke="#385c98" stroke-width="4"><path d="M-6-7Q-72-60-58 24Q-46 43-5 10M6-7Q72-60 58 24Q46 43 5 10"/><rect x="-14" y="-14" width="28" height="28" rx="9" fill="#afdaff"/></g>'],
 ['橘猫','喵，昨天哪道题还惦记着？','<g transform="translate(-46 -129) rotate(-12)" stroke="#674531" stroke-width="4" stroke-linejoin="round"><path fill="#ffd499" d="M-48 9L-46-38L-20-22Q0-29 22-22L45-39L49 9Q44 31 0 28Q-47 29-48 9Z"/><path fill="none" d="M-32 0q8 9 16 0M16 0q8 9 16 0M-9 10q5 6 9 0q5 6 9 0M-6-21v11M6-21v11"/></g>'],
 ['贝雷帽','哪件事想换个角度想想？','<g transform="translate(-57 -117) rotate(-24)" stroke="#32599c" stroke-width="5"><path d="M0-20v-26" stroke-width="8"/><path d="M-68 10C-102-7-47-35 3-32C71-35 103-4 66 12Z" fill="var(--scarf)"/><rect x="-67" y="7" width="135" height="14" rx="7" fill="#a4ceff"/></g>'],
 ['小月亮','上次停在哪一步了？','<path d="M-45-162A45 45 0 1 0-51-82Q-113-124-45-162" fill="#ffe199" stroke="#bb8840" stroke-width="4"/><path d="M-38-134l5 14 15 5-15 5-5 14-5-14-15-5 15-5Z" fill="#ffcd60"/>'],
 ['小鲸鱼','回来啦','<g transform="translate(-51 -135) rotate(-14)" stroke="#356eac" stroke-width="4" fill="#8ac7ff"><path d="M-42 0Q-41-40-6-38C20-38 18-10 39-11L39-29Q59-26 60-9Q81-13 80 5Q68 12 52 7C34 37-37 32-42 0Z"/><path d="M-40 1Q-22 15 5 9Q-4 25 17 22Q-31 29-40 1" fill="#fff"/><circle cx="-22" cy="-11" r="3" fill="#305496"/><path d="M-9-49l-8-10m18 8 8-13" stroke-width="6"/></g>'],
 ['金星胸针','回来啦','<g transform="translate(-76 116)" stroke="#d88f26" stroke-width="4" stroke-linejoin="round"><path fill="#78b2fb" stroke="#5381bf" d="M-15 2L-22 50 1 34 20 46 15 1"/><path fill="#ffe190" d="M0-29 9-9 31-6 15 9 20 30 0 20-20 30-15 9-30-6-9-9Z"/><path fill="none" stroke="#fff" d="M-13-3l10-1 4-10"/></g>'],
 ['柠檬汽水','回来啦','<g transform="translate(-81 -117) rotate(-30)" stroke-width="4" stroke="#dfa832"><circle r="38" fill="#fff9dc"/><circle r="30" fill="#ffe06d"/><path stroke="#fffef1" d="M-30 0h60M0-30v60M-22-22l44 44M-22 22l44-44"/><path d="M25-25q15-35 46-21-12 33-46 21Z" fill="#8bd8af" stroke="#4ca07b"/></g>'],
 ['飞行员','回来啦','<g transform="translate(-12 -107) rotate(-7)" stroke-width="5" stroke="#405b82" fill="#a2d9ff"><path d="M-115 4q112-31 224 1" fill="none" stroke-width="15"/><rect x="-87" y="-29" width="77" height="48" rx="20"/><rect x="10" y="-29" width="77" height="48" rx="20"/><path d="M-69 4l19-21m-4 22 14-16M29 4l19-21m-4 22 14-16" stroke="#fff"/></g>'],
 ['小铃铛','回来啦','<path d="M-87 95Q-37 147 76 110" stroke="#619afe" stroke-width="13" fill="none"/><g transform="translate(-11 126)" stroke="#cd8d38" stroke-width="4" fill="#ffda79"><circle r="25"/><path d="M-24-4h48M0 8v16"/><circle cy="9" r="4" fill="#755123"/><path d="M-14-12l6-4" stroke="#fff"/></g>'],
];
const reactions=[
 '<path d="M-71-24q17-29 34 0M37-24q17-29 34 0M-21 23q21 23 42 0"/>',
 '<path d="M-57-23l10-22M42-46l26 13-26 9M-20 26q19 22 44-6"/>',
 '<path d="M-62-30h17M44-30h17M-14 20q14 11 28 0"/><path stroke="#ffae9a" d="M-83 0h18M65 0h18"/>',
 '<circle cx="-51" cy="-34" r="6"/><circle cx="51" cy="-34" r="6"/><circle cx="0" cy="21" r="11" stroke-width="6"/>',
 '<path d="M-73-39q21 19 39 0M34-39q21 19 39 0M-22 22q22 25 44 0"/>',
 '<path d="M-75-18l29-13-25-11M71-18L42-31l26-11"/><path d="M-26 20Q-1 29 26 20Q19 61 0 56Q-22 52-26 20" fill="#fc9b95" stroke-width="6"/>',
 '<path d="M-69-24q17-20 33 0m74 0q16-20 33 0M-24 26q24 19 49 0"/><path d="M-95 2l-4 10m17-9-4 10M89 2l-4 10m17-9-4 10" stroke="#f29b91" stroke-width="6"/>',
 '<g fill="#ffda70" stroke="#bd8034" stroke-width="4"><path d="M-53-56l8 17 17 7-17 8-8 17-8-17-17-8 17-7Z"/><path d="M53-56l8 17 17 7-17 8-8 17-8-17-17-8 17-7Z"/></g><path d="M-18 24Q1 44 19 24"/>',
 '<path d="M-78-45q15-13 36-10M39-58q21-3 33 10M-58-31v10M52-31v10"/><ellipse cy="30" rx="16" ry="19" stroke-width="7"/>'
];
let lookIndex=-1,expression=-1;
function different(count,last){
  const n=Math.floor(Math.random()*(count-(last<0?0:1)));
  return last>=0&&n>=last?n+1:n;
}
function outfit(){
  if(Number.isInteger(st.outfit)&&st.outfit<Keepsakes.count()&&costumes[st.outfit])return st.outfit;
  if(st.outfit===-2||st.route==='start')return Math.floor(Date.parse(day())/86400000)%Keepsakes.count();
  if(lookIndex<0)lookIndex=different(Keepsakes.count(),-1);
  return lookIndex;
}
function nextLook(){
  if(st.outfit==null)lookIndex=different(Keepsakes.count(),st.route==='start'?outfit():lookIndex);
}
function mascot(n=outfit()){return `<svg class="bear" viewBox="-175 -175 350 350" aria-hidden="true">
<circle r="148" fill="white" stroke="#e6eaf1" stroke-width="1"/>
<path class="portraitInk" display="none" d="M78 -116 C51 -137 10 -145 -31 -136 C-93 -124 -136 -70 -142 -10 C-148 72 -95 124 -5 125 C80 127 144 82 141 5 C140 -27 128 -63 111 -81"/>
<g fill="none" stroke-linecap="round"><path class="sparks" d="M104 -128l10 -23M120 -116l19 -18" stroke="var(--scarf,#507efa)" stroke-width="10"/>
<g class="chatArt" aria-hidden="true">
 <path d="M-140 35A144 144 0 0 0 140 35Q115 130 0 133Q-115 130-140 35" fill="#deedff" opacity=".56"/>
 <path d="M-121-61Q-106-93-78-110" stroke="#e7f3ff" stroke-width="7"/>
 <g class="thinkingDots" fill="#739ff4"><circle cx="-154" cy="-74" r="6"/><circle cx="-178" cy="-98" r="10"/><circle cx="-197" cy="-136" r="15"/></g>
 <g class="hearing" stroke="#5899fa" stroke-width="7"><path d="M182-18q12 17 0 34"/><path d="M204-34q23 32 0 66"/></g>
 <g class="twinkle" fill="#ffbe53"><path d="M-163-103Q-160-81-142-80Q-160-77-163-56Q-165-77-184-80Q-165-82-163-103"/><circle fill="#79aafa" cx="-191" cy="-50" r="6"/></g>
</g>
<g id="gaze" stroke="#101114"><g class="look">
<g class="chatArt">
 <g class="cheeks" fill="#ff9c8b" stroke="none"><ellipse cx="-78" cy="9" rx="22" ry="10"/><ellipse cx="78" cy="9" rx="22" ry="10"/></g>
 <g class="curious" stroke-width="7"><path d="M-70-66q16-12 31-3M38-68q18-8 32 3"/></g>
 <g class="consider" stroke-width="7"><path d="M-21 34q13-8 28-3"/><circle cx="22" cy="30" r="2" fill="#101114"/></g>
 <g class="happy" stroke-width="9"><path d="M-72-25q18-30 36 0M36-25q18-30 36 0"/><path d="M-23 23q23 36 46 0" stroke-width="7"/></g>
 <path class="wink" d="M-58-23l10-21M38-44l27 12-27 10M-19 26q23 25 43-4" stroke-width="9" stroke-linejoin="round"/>
</g><g class="restFace"><path class="eyes" d="M-57 -23l10 -22M47 -23l10 -22" stroke-width="10"/>
<path class="mouth" d="M-21 51C1 45 25 28 13 18C4 10 -9 31 -2 38C6 48 23 45 32 37" stroke-width="6"/><ellipse class="voiceMouth" cx="2" cy="31" rx="16" ry="12" fill="#101114"/></g><g class="expression" stroke-width="8" stroke-linejoin="round"></g>${n===2?'<g class="wornGlasses">'+costumes[n][2]+'</g>':'' }</g></g></g><g class="chatArt" fill="#f7fbff" stroke="#c5dcfa" stroke-width="3">
 <ellipse class="pawLeft" cx="-125" cy="77" rx="25" ry="20"/>
 <ellipse class="pawRight" cx="125" cy="77" rx="25" ry="20"/>
</g><g class="accessory">${n===2?'':costumes[n][2]}</g>
<g class="plannerArt" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
 <g class="notepad">
  <g transform="rotate(-7 0 112)">
   <rect x="-99" y="61" width="171" height="123" rx="16" fill="#79aaff" stroke="#4b77ce"/>
   <rect x="-91" y="54" width="156" height="119" rx="12" fill="#fffffd" stroke="#6798ec"/>
   <path d="M-64 45v19M-14 45v19M36 45v19" stroke="#3d67ad" stroke-width="8"/>
   <path d="M-40 91h72m-72 27h48m-48 26h61" stroke="#c0d8ff" stroke-width="6"/>
   <path class="tickInk" d="M-70 90l6 6 12-13M-70 116l6 6 12-13M-70 142l6 6 12-13" stroke="#3dbc95" stroke-width="6" fill="none"/>
  </g>
  <ellipse cx="-105" cy="115" rx="29" ry="23" fill="#fff" stroke="#bfd5fa"/>
 </g>
 <g class="pencilHand">
  <path d="M8 132l12-29L122 21q17-6 20 18L37 126Z" fill="#ffcf68" stroke="#c08b39"/>
  <path d="M8 132l12-29 17 23Z" fill="#ffe6ca" stroke="#ba8a50"/>
  <path d="M12 128l6-4" stroke="#465066" stroke-width="7"/>
  <path d="M107 34l17 17 18-14q3-17-19-17Z" fill="#ff9e99" stroke="#cb7468"/>
  <path d="M54 79q-4-15 12-17 29-9 44 17 10 23-10 39-21 14-39-4-12-12-7-35Z" fill="#fff" stroke="#bfd5fa"/>
 </g>
</g></svg>`;}
function looks(){
  const prefs=[[-1,'随课随机'],[-2,'每天换一个'],...costumes.slice(0,Keepsakes.count()).map(([s],i)=>[i,s])];
  show(`<h2>Lumo 的配饰</h2><p>选一个造型固定下来，或让 Lumo 自己换。</p><div class="looks">${prefs.map(([i,name])=>`<button data-look="${i}" aria-pressed="${(st.outfit??-1)===i}">${i<0?icon('review'):mascot(i).replace('id="gaze"','')}<span>${name}</span></button>`).join('')}</div>`);
  $('.looks').onclick=e=>{
    const button=e.target.closest('[data-look]');if(!button)return;
    const v=Number(button.dataset.look);
    if(v===-1){delete st.outfit;nextLook();}else st.outfit=v;
    Keepsakes.apply();Panels.dismiss();
  };
}
function launchGreeting(){
  const face=document.querySelector('.intro > .bear,#luma > .bear');
  if(!face||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const play=()=>{
    if(!face.isConnected||panel.open||Exam.visible())return;
    expression=different(reactions.length,expression);
    face.querySelector('.expression').innerHTML=reactions[expression];
    face.classList.add('greeting');
    const settle=e=>{
      if(e.target!==face)return;
      face.classList.remove('greeting');
      face.removeEventListener('animationend',settle);
      face.removeEventListener('animationcancel',settle);
    };
    face.addEventListener('animationend',settle);face.addEventListener('animationcancel',settle);
  };
  if(document.hidden)document.addEventListener('visibilitychange',play,{once:true});
  else play();
}

globalThis.LumoPortrait=(()=>{
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function bind(face){
   if(!face)return;
   face.removeAttribute('aria-hidden');face.setAttribute('role','button');face.setAttribute('tabindex','0');
   face.setAttribute('aria-label','轻点 Lumo，换个表情');
   let n=-1;
   const react=()=>{n=(n+1)%LumoPoses.count;LumoPoses.play(face,n)};
   face.addEventListener('click',react);
   face.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();e.stopPropagation();react()}};
   const eyes=face.querySelector('#gaze');
   face.onpointermove=e=>{
     if(reduced())return;
     const box=face.getBoundingClientRect();
     eyes.style.transform='translate('+((e.clientX-box.left)/box.width-.5)*30+'px,'+((e.clientY-box.top)/box.height-.5)*22+'px)';
   };
   face.onpointerleave=()=>eyes.style.transform='';
 }
 function open(){
   show('<h2>动作与表情</h2><section class="portraitShow"></section>'+act('wardrobe','回到装扮','link'));
   LumoPoses.mount(panel.querySelector('.portraitShow'),outfit());
 }
 return {bind,open};
})();
