'use strict';
// Days are local calendar keys. UTC arithmetic here only counts dates, not elapsed hours.
globalThis.Keepsakes=(()=>{
 const names=['星星邮差','小熊饼干','月光水手','青蛙雨帽','橘子汽水','雪夜围巾','薄荷耳机','小狐狸','远山探险','草莓蛋糕','云朵飞行家','鲸鱼观察员','向日葵','星球漫游','蜂蜜罐','竹林熊猫','魔术时刻','珊瑚潜水','龙舟小将','极光王冠'];
 const base=15;
 function progress(days,date){
   const today=!!days?.[date]?.lumaDay;
   let cursor=Date.parse(date+'T00:00:00Z')-(today?0:86400000),streak=0;
   while(Number.isFinite(cursor)&&days?.[new Date(cursor).toISOString().slice(0,10)]?.lumaDay){streak++;cursor-=86400000;}
   const count=Math.min(names.length,Object.values(days||{}).filter(d=>d?.lumaDay&&d?.lumaSet).length);
   return {today,streak,count,left:3-streak%3};
 }
 function earn(state,date,complete){
   const p=state.plan,core=p?.tasks?.filter(t=>!t.optional);
   if(!core?.length||p.day!==date||state.days[date]?.lumaDay||!core.every(t=>complete(state,date,t)))return false;
   const record=state.days[date]??={};
   record.lumaDay=true;
   const {streak,count}=progress(state.days,date);
   if(streak%3===0&&count<names.length)record.lumaSet=count+1;
   return true;
 }
 const status=()=>progress(st?.days,day());
 const count=()=>base+status().count;
 const selected=()=>st?.buddy>0&&st.buddy<=status().count?st.buddy:0;
 function badge(){
   const {today,streak,count:n,left}=status(),fresh=st.days[day()]?.lumaSet;
   const label=fresh?'连续 '+streak+' 天 · 解锁「'+names[fresh-1]+'」'+(st.outfit===base+fresh-1&&selected()===fresh?'':' · 试穿'):(today?'今天已完成 · ':'')+(streak?'连续 '+streak+' 天':'今天开始收集')+
     (n===names.length?' · 已集齐':streak?' · 还差 '+left+' 天解锁':' · 连续完成 3 天解锁新装扮');
   return '<button data-act="wardrobe" class="streak'+(fresh?' earned':'')+'" aria-label="'+label+'，查看装扮">'+
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/></svg>'+label+'</button>';
 }
 function wear(n,part){
   if(!Number.isInteger(n)||n<1||n>status().count)return;
   if(part!=='buddy')st.outfit=base+n-1;
   if(part!=='face')st.buddy=n;
   apply();
 }
 function apply(animate=false){
   const progressButton=document.querySelector('#scroll .streak');
   if(progressButton)progressButton.outerHTML=badge();
   for(const el of document.querySelectorAll('.railDrawing,#artist>span'))el.style.cssText=Drawing.portrait();
   for(const svg of document.querySelectorAll('#panel[open] .musicRest .bear,#luma>.bear,#scroll .intro>.bear,#tutor header .bear')){
     if(!svg.querySelector('.accessory'))continue;
     const temp=document.createElement('div');temp.innerHTML=mascot();
     const look=temp.firstChild;
     // Keep the gaze node used by dragging, and preserve the reading animation.
     const target=svg.querySelector('.accessory');
     const gaze=svg.querySelector('#gaze')||svg.querySelector('.look')?.parentElement;
     const glasses=()=>gaze?.querySelector('.wornGlasses');
     const live=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&target.animate;
     const leaving=live?target.cloneNode(true):null;
     if(live){
       svg.querySelectorAll('.lastLook').forEach(el=>el.remove());
       leaving.setAttribute('class','lastLook');
       leaving.style.opacity=getComputedStyle(target).opacity;
       leaving.style.transform=getComputedStyle(target).transform;
       for(const el of gaze?.querySelectorAll('.wornGlasses')||[])leaving.append(el.cloneNode(true));
       target.before(leaving);
       for(const a of svg.getAnimations?.({subtree:true})||[])if(a.id==='lumoWear')a.cancel();
     }
     target.innerHTML=look.querySelector('.accessory').innerHTML;
     if(gaze)gaze.innerHTML=look.querySelector('#gaze').innerHTML;
     if(live){
       const play=(node,frames,duration=720)=>node?.animate(frames,{id:'lumoWear',duration,easing:'cubic-bezier(.24,.65,.29,1)'});
       const a=play(leaving,[{opacity:leaving.style.opacity,transform:leaving.style.transform},{offset:.38,transform:'translate(0px,8px) rotate(-4deg)'},{opacity:0,transform:'translate(-45px,-46px) rotate(-17deg)'}],310);
       a.onfinish=()=>leaving.remove();
       const enter=[{opacity:0,transform:'translate(42px,-64px) rotate(14deg)'},{offset:.23,opacity:0,transform:'translate(42px,-64px) rotate(14deg)'},{offset:.65,opacity:1,transform:'translate(0px,6px) rotate(-2deg)'},{opacity:1,transform:'none'}];
       play(target,enter);
       if(glasses())for(const part of gaze.querySelectorAll('.wornGlasses'))play(part,enter);
       play(gaze?.querySelector('.look'),[{transform:'none'},{offset:.32,transform:'translate(4px,17px) rotate(-5deg)'},{offset:.8,transform:'translate(0px,-4px) rotate(3deg)'},{transform:'none'}]);
       for(const side of [-1,1])play(svg.querySelector(side<0?'.pawLeft':'.pawRight'),[{transform:'none'},{offset:.45,transform:'translate('+(-side*22)+'px,-55px)'},{transform:'none'}]);
       play(svg.querySelector('.sparks'),[{opacity:0},{offset:.59,opacity:0},{opacity:1}]);
     }else if(!animate)LumaMotion.respond(svg);
   }
   save(true);
 }
 // Negative IDs are fixed basics. Positive IDs still refer to earned sets.
 function friends(){
   return [...Drawing.basicNames.map((name,i)=>({name,id:-1-i})),
     ...names.slice(0,status().count).map((name,i)=>({name,id:i+1}))];
 }
 function changeFriend(look){
   const all=friends(),other=all.filter(x=>x.id!==Drawing.portraitId());
   const pick=look==='random'?other[Math.floor(Math.random()*other.length)]:all.find(x=>x.name===look);
   if(look==='daily')delete st.buddy;
   else if(pick)st.buddy=pick.id;
   else return {line:'这位小人还不能用。要看看能选的形象吗？',offer:'buddies'};
   for(const el of document.querySelectorAll('.railDrawing,#artist>span')){
     el.style.cssText=Drawing.portrait();
     if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
       el.animate?.([{opacity:0,translate:'0 4px'},{opacity:1,translate:'0 0'}],{duration:220,easing:'ease-out'});
   }
   save(true);
   return {line:pick?'侧边栏换成「'+pick.name+'」了。':'侧边栏小人会每天轮换。'};
 }
 function buddies(){
   const all=friends(),chosen=all.find(x=>x.id===st.buddy)?.id||0;
   const grid=items=>'<div class="looks buddyGrid">'+items.map(({name,id})=>
     '<button data-buddy="'+id+'" aria-pressed="'+(id===chosen)+'">'+
     (id?'<span aria-hidden="true" class="buddyInk" style="'+Drawing.portrait(undefined,id)+'"></span>':icon('review'))+
     '<span>'+name+'</span></button>').join('')+'</div>';
   const earned=all.filter(x=>x.id>0);
   show('<h2>侧边栏小人</h2><p class="dim">选好后，左下角的画笔小人也会一起换。Lumo 的配饰保持不变。</p>'+
     grid([{name:'每天轮换',id:0},...all.filter(x=>x.id<0)])+
     '<h3>已解锁 · '+earned.length+' / '+names.length+'</h3>'+
     (earned.length?grid(earned):'<p class="dim">连续完成 3 天核心任务，解锁第一位小人。</p>')+
     '<div class="foot">'+act('wardrobe','查看装扮收藏','link')+'</div>');
   for(const b of panel.querySelectorAll('[data-buddy]'))b.onclick=()=>{
     const id=Number(b.dataset.buddy);
     const result=changeFriend(id?all.find(x=>x.id===id).name:'daily');
     Panels.dismiss();toast(result.line);
   };
 }
 function wardrobe(n=st.days[day()]?.lumaSet||status().count||1){
   const {count:total,streak,left}=status();
   const image=i=>'<img src="assets/friend-'+i+'.svg" alt="">';
   const piece=i=>mascot(base+i-1).replace('id="gaze"','');
   const face=st.outfit===base+n-1,friend=selected()===n;
   const action=(part,label,worn)=>'<button data-wear="'+part+'" '+(worn?'disabled':'')+'>'+(worn?'已'+label:label)+'</button>';
   const hint=total===names.length?'20 套都收集到了':(streak?'已连续完成 '+streak+' 天，':'')+'再连续完成 '+left+' 天可解锁「'+names[total]+'」';
   const pair='<div class="pair">'+piece(n)+image(n)+'</div>';
   show('<div class="collection"><h2>装扮收藏</h2><p class="dim">'+hint+'</p>'+
     '<div class="displaySet">'+pair+'<div><small>第 '+n+' 套　/　20</small><h3>'+names[n-1]+'</h3>'+
     (n<=total?'<div class="wearActions">'+action('pair','换上整套',face&&friend)+action('face','戴上配饰',face)+action('buddy','换小人',friend)+'</div>':
       '<p>每连续完成 3 天核心任务，就能解锁下一套。可选任务不影响进度。</p>')+'</div></div>'+
     '<div class="shelf">'+names.slice(0,total+1).map((name,i)=>'<button data-set="'+(i+1)+'" aria-pressed="'+(i+1===n)+'" '+(i>total?'disabled':'')+'>'+
       (i<=total?piece(i+1):'<span class="sealed">'+(i+1)+'</span>')+'<span>'+(i>total?'未解锁':name)+'</span></button>').join('')+'</div>'+
     '<div class="foot">'+act('portrait','动作与表情','link')+act('looks','基础配饰','link')+act('buddies','选择小人','link')+'<button data-default-friend>小人每天轮换</button></div></div>');
   const root=panel.querySelector('.collection');
   root.onclick=e=>{
     const b=e.target.closest('button');if(!b)return;
     const y=panel.scrollTop;
     if(b.dataset.set){wardrobe(Number(b.dataset.set));panel.scrollTop=y;panel.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});}
     else if(b.dataset.wear){wear(n,b.dataset.wear);Panels.dismiss();toast('换好啦 · '+names[n-1]);}
     else if(b.hasAttribute('data-default-friend')){delete st.buddy;apply();Panels.dismiss();toast('小人会每天轮换');}
   };
 }
 return {friends,changeFriend,buddies,names,base,status,count,selected,badge,wardrobe,progress,earn,apply};
})();
if(typeof module!=='undefined')module.exports=globalThis.Keepsakes;


// Paired with the matching line portraits in assets/friend-*.svg.
if(typeof costumes!=='undefined'){
 const ink='#475578',honey='#ffcd63',sky='#94c8ff',mint='#83dac0',rose='#ffa8ab';
 const path=(d,c='none',extra='')=>'<path d="'+d+'" fill="'+c+'" '+extra+'/>';
 const dot=(x,y,r,c='white')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 const g=(t,s)=>'<g transform="'+t+'">'+s+'</g>';
 const star=path('M0-23 7-8 23-6 11 5 14 21 0 13-15 21-12 5-24-6-7-8Z',honey);
 const cap=(c)=>path('M-97-95 Q-97-169 0-165Q91-163 95-95Z',c)+path('M-97-107 Q-8-92 98-109Q112-97 92-88Q11-75-98-89Q-110-97-97-107Z','white');
 const ears=(c)=>[-1,1].map(k=>dot(106*k,-105,41,c)+dot(106*k,-105,22,'#ffdbca')).join('');
 const tie=c=>path('M0 118Q-65 69-62 119T0 125Q64 170 63 120T0 118Z',c)+dot(0,121,15,'white');
 const band=(c)=>path('M-124 67Q0 159 124 67Q94 153 0 152Q-91 152-124 67Z',c);
 const art=[
  cap(sky)+g('translate(0 -131)',star)+path('M-123 53L36 137', 'none','stroke="#5786bf" stroke-width="14"')+path('M-112 88h76v51h-76Zm0 0 38 29 38-29','white'),
  ears('#dfac7d')+tie('#ae7957'),
  path('M-68-97l-13-47 29 10 51-30 50 31 27-8-12 46Z','white')+path('M-68-105H65','none','stroke="#518bf2" stroke-width="12"')+path('M-109 85l107 63L107 85 71 143 0 160-81 140Z',sky)+g('translate(-2 134) scale(.65)',star),
  cap(mint)+[-48,48].map(x=>dot(x,-137,25)+dot(x,-136,9,ink)).join('')+band('#ffe596'),
  dot(-22,-125,40,'#ffb056')+path('M-25-159Q-2-181 27-159Q10-136-25-159Z',mint)+dot(-37,-135,5,'white')+tie('#ffad59'),
  band(rose)+path('M-84 99l-44 49 38 16 48-48Z',rose)+[-85,-45,0,45,85].map((x,i)=>dot(x,[110,130,137,130,110][i],6)).join('')+dot(-78,-134,26)+cap('#a6cbfa'),
  path('M-133-17C-142-184 133-188 134-17','none','stroke="#70b8b2" stroke-width="19"')+[-1,1].map(k=>g('translate('+k*134+' -10)',path('M-9-44Q-28-44-26 0T-9 44H7Q30 44 26 0T7-44Z',mint)+dot(0,0,11))).join('')+path('M-86 110q10 30 41 23'),
  [-1,1].map(k=>g('scale('+k+' 1)',path('M42-128Q113-182 130-154L134-46Z','#f6a263')+path('M77-117l38-20 1 55Z','#fff5de'))).join('')+tie('#f9985b'),
  cap('#e3cf94')+path('M-128-88Q0-112 126-88Q139-66 0-72Q-139-72-128-88Z','#dec483')+band('#78b4ab')+dot(0,131,18)+path('M-6 139l14-18-2 13Z',rose),
  path('M-77-86l5-51H67l8 51Z','#ffd8b6')+path('M-74-106q-19-41 33-37H48q39 0 22 37-13 11-25-5-23 27-47 1-28 21-41 0-12 20-31 4Z','white')+dot(0,-149,16,'#ff8394')+tie(rose),
  cap('#c6ddff')+path('M-71-107q-16-27 10-30 17-38 48-5 35-14 32 21 18 25-18 25h-56Z','white')+band(sky)+g('translate(44 128) rotate(17)',path('M-30-12l60 12-60 12 13-12Z','white')),
  band('#92d9ed')+path('M-62-108Q-59-158-8-145T45-116L77-151Q87-125 72-114Q94-106 75-92L47-105Q-3-65-62-108Z',sky)+dot(-32,-117,4,ink)+path('M-12-146l-7-18m11 18 14-19'),
  g('translate(-81 -102)',Array.from({length:10},(_,i)=>g('rotate('+i*36+')',path('M-11 0Q-25-55 0-55Q25-55 11 0Z',honey))).join('')+dot(0,0,24,'#ba8553'))+tie(mint),
  g('translate(-47 -119) rotate(-18)',dot(0,0,39,'#c8b3ff')+path('M-35-14C-130-20-69 24 0 20S113-14 35-13Q6 10-35-2Z',honey))+g('translate(66 112) scale(.75)',star),
  path('M-25-122q-6-23-40-26M25-122q6-23 40-26')+dot(-65,-148,14,honey)+dot(65,-148,14,honey)+band(honey)+path('M-92 107Q0 162 92 107','none','stroke="#745b49" stroke-width="13"'),
  ears('#40485f')+path('M-102 83l-33 68M-119 110q26-36 54-26-6 29-54 26M-126 124q-29-13-24-56 30 8 24 56Z',mint),
  g('translate(-32 -111) rotate(-11)',path('M-52-50H51L41 11H-41Z','#5f65a5')+path('M-44-14H44V3H-44Z',rose)+path('M-70 0H70v13H-70Z',ink))+g('translate(104 89) scale(.8)',star)+tie('#c6adff'),
  path('M116-16h27v-105h-18v-21h32V9h-39Z',rose)+path('M-109-57Q-124 13-53 4L0-13 53 4Q124 13 109-57Q0-88-109-57Z','#84def53d','stroke="#42aac3" stroke-width="10"')+dot(-133,45,13)+dot(-152,15,8),
  path('M-121-66Q-36-115 121-66L106-97Q0-136-106-98Z',rose)+dot(0,-93,19,'#fff1ae')+path('M-112-88Q-184-126-158-71L-117-67-159-41Q-145-24-113-54Z',rose)+band('#65baa7'),
  g('translate(0 -107)',path('M-66-36l39 26L0-55l29 47 37-30-9 55H-58Z',honey)+path('M-57 1H57V16H-57Z','#fff0a4')+dot(0,-9,12,'#76dccd'))+band('#b0acfa')+g('translate(0 133)',star)
 ];
 art.forEach((svg,i)=>costumes.push([Keepsakes.names[i],'一起学习吧','<g stroke="'+ink+'" stroke-width="4" stroke-linejoin="round">'+svg+'</g>']));
}
