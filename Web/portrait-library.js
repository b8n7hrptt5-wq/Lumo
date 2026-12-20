'use strict';
// Each beat is a drawn expression, two paw targets and a short movement.
// Group changes are explicit. No costume, timing or colour variants in the list.
globalThis.LumoPoses=(()=>{
 const drawings={
  smile:'M-74 -25q19 -32 39 0 M35 -25q19 -32 39 0',
  wink:'M-57 -23l10 -22 M39 -45l26 13 -26 10',
  shy:'M-67 -31l26 6 M41 -25l26 -6',
  look:'M-58 -23l10 -22 M47 -23l10 -22',
  shut:'M-73 -39q21 22 39 0 M34 -39q21 22 39 0',
  laugh:'M-75 -18l29 -13 -25 -11 M71 -18l-29 -13 26 -11',
  bright:'M-69 -24q17 -22 33 0 M38 -24q16 -22 33 0',
  star:'M-53 -56l8 17 17 7 -17 8 -8 17 -8 -17 -17 -8 17 -7Z M53 -56l8 17 17 7 -17 8 -8 17 -8 -17 -17 -8 17 -7Z',
  shock:'M-78 -51q15 -13 36 -10 M39 -61q21 -3 33 10 M-58 -31v10 M52 -31v10',
  dot:'M-51 -32v1 M51 -32v1',
  doubt:'M-74 -53l31 -11 M39 -50l29 5 M-52 -30v9 M52 -30v9',
  stern:'M-74 -46l35 13 M39 -33l35 -13 M-50 -30v7 M50 -30v7',
  tired:'M-77 -35h42 M35 -35h42 M-57 -34v9 M55 -34v9',
  down:'M-65 -28q10 16 22 0 M43 -28q10 16 22 0 M-54 -19v5 M54 -19v5',
  up:'M-70 -43q16 -21 32 0 M38 -43q16 -21 32 0 M-54 -52v-5 M54 -52v-5',
  left:'M-79 -26q19 -24 41 -7 M33 -26q19 -24 41 -7 M-70 -34v10 M42 -34v10',
  right:'M-74 -33q22 -17 41 7 M38 -33q22 -17 41 7 M-42 -34v10 M70 -34v10',
  fuss:'M-71 -42l23 -12 M48 -54l23 12 M-55 -28v7 M55 -28v7',
  round:'M-39 -33a14 17 0 1 0 0 1 M67 -33a14 17 0 1 0 0 1',
  heart:'M-53 -15l-19 -19C-90 -54 -61 -65 -53 -49C-45 -65 -16 -54 -34 -34Z M53 -15l-19 -19C16 -54 45 -65 53 -49C61 -65 90 -54 72 -34Z',
  flat:'M-71 -32h32 M39 -32h32',
  peek:'M-65 -32h25 M40 -27q18 -28 35 0 M-51 -31v9',
  wide:'M-60 -44v24 M60 -44v24',
  dizzy:'M-53 -31q7 -10 10 2c2 18 -34 19 -31 -6c5 -31 52 -23 46 10 M53 -31q7 -10 10 2c2 18 -34 19 -31 -6c5 -31 52 -23 46 10',
  squint:'M-75 -24l26 -16 M49 -40l26 16',
  music:'M-64 -24v-29l19 5 M-64 -24q-15 10 -14 1t14 -1 M47 -24v-29l19 5 M47 -24q-15 10 -14 1t14 -1',
  focused:'M-73 -44h37 M36 -44h37 M-52 -30v10 M52 -30v10',
  glow:'M-54 -57v41 M-72 -36h36 M54 -57v41 M36 -36h36',
  wave:'M-79 -36q12 -16 24 0t24 0 M31 -36q12 -16 24 0t24 0',
  tear:'M-74 -42q20 23 40 0 M34 -42q20 23 40 0 M-67 -36v38 M67 -36v38'
 };
 const lips={
  grin:'M-24 20q24 28 48 0', small:'M-12 23q12 12 24 0', laugh:'M-27 17Q0 28 27 17Q21 55 0 53Q-23 52 -27 17Z',
  round:'M13 31a13 16 0 1 0 0 1', gasp:'M7 24a7 7 0 1 0 0 1',
  hum:'M-21 37q11 -18 21 -3t21 -3', kiss:'M-12 15q31 3 9 15q22 11 -9 14',
  straight:'M-16 26h32', sad:'M-20 35q20 -26 40 0', smirk:'M-21 27q29 9 42 -12',
  curl:'M-21 51C1 45 25 28 13 18C4 10 -9 31 -2 38C6 48 23 45 32 37',
  teeth:'M-28 19h56q-4 30 -28 30t-28 -30Z M-23 31h46', oops:'M-21 28l12 -10 13 13 12 -11 8 9',
  tongue:'M-24 20q24 17 48 0 M-6 29q3 35 21 17l2 -21', pout:'M-11 25l19 -8 M-11 25l20 8',
  cat:'M-24 20Q-12 40 0 20Q12 40 24 20', unsure:'M-18 30l36 -9', wail:'M-23 44C-18 4 18 4 23 44Z'
 };
 const marks={
  blush:'M-85 2l-5 12m21 -12l-5 12 M75 2l-5 12m21 -12l-5 12',
  tick:'M112 -122l12 12 27 -33', why:'M116 -130c-1 -32 49 -20 23 2l-8 9v6 M131 -98v1',
  wow:'M139 -145l-7 30 M128 -99v1', beat:'M131 -100v-44l26 8 M131 -100q-24 16 -23 -1q0 -11 23 -5',
  rest:'M104 -118h19l-19 22h19 M134 -151h28l-28 33h28', drop:'M-116 -133q-34 44 0 42q28 -3 0 -42Z',
  love:'M132 -97l-18 -18c-21 -21 10 -35 18 -17c9 -18 37 -3 17 17Z',
  light:'M134 -145v45 M112 -122h44 M99 -100v19 M90 -90h18',
  hear:'M144 -46q16 19 0 38 M160 -61q32 35 0 67',
  dots:'M101 -111v1 M127 -121v1 M153 -131v1',
  focus:'M-95 -56v-20h21 M95 -56v-20h-21 M-95 -21v20h21 M95 -21v20h-21',
  wind:'M-153 -60h-22 M-161 -36h-29 M-153 -12h-15',
  ray:'M-60 -138l-12 -25 M0 -157v-24 M58 -141l14 -19',
  hush:'M113 -130h40 M113 -112h40',
  sun:'M141 -120a14 14 0 1 0 0 1 M127 -148v-7M127 -92v7M99 -120h-7M155 -120h7'
 };
 // Absolute targets on the right, mirrored for the left paw.
 const hands={rest:[125,77,0],wave:[143,-22,52],up:[118,-88,68],chin:[27,67,-14],side:[155,29,16],cheek:[89,33,-42],
   head:[115,-62,40],ear:[134,2,74],eye:[55,-30,12],cover:[23,29,68],fold:[30,94,-23],hip:[100,105,32],
   tap:[71,72,-24],high:[65,-112,35],heart:[20,79,45],nose:[32,3,23],low:[61,121,10],brow:[55,-64,7],tuck:[112,49,-52]};
 const moves={
  nod:[[0,11],[0,-2],[0,8]], bow:[[0,-4],[0,16],[0,12]], tilt:[[-5,2],[13,-4],[9,0]], turn:[[7,-3],[-15,1],[-9,0]],
  pop:[[0,5],[0,-15],[0,1]], hop:[[-6,4],[8,-15],[4,0]], sway:[[-11,0],[10,-4],[-5,0]], shake:[[7,0],[-7,1],[6,0],[-4,0]],
  rock:[[-12,-6],[0,5],[12,-6],[0,5]], lean:[[-4,0],[-15,5],[-12,4]], curl:[[0,6],[-5,13],[-3,8]],
  stretch:[[0,3],[0,-11],[0,-9]], peek:[[0,9],[7,-10],[3,-3]], beat:[[4,5],[-6,-7],[-4,6],[7,-6]],
  wow:[[0,-12],[-6,-5],[0,2]], skip:[[12,-4],[0,6],[-10,-10]], float:[[0,-8],[4,-12],[0,-5]],
  settle:[[0,-5],[0,9],[0,4]], spin:[[-17,1],[15,-6],[0,0]], bounce:[[0,5],[0,-13],[0,5],[0,-6]]
 };
 const themes=[
  ['见面',`笑眯眯 smile grin rest rest hop
眨眼 wink grin rest wave tilt
害羞 shy small cheek cheek curl blush
好奇 round gasp rest chin tilt why
点头 shut small fold fold nod
大笑 laugh laugh side side bounce
脸红 bright small chin chin sway blush
星星眼 star grin tap tap pop light
惊讶 shock round ear ear wow wow
早上好 bright laugh up wave stretch sun
好久不见 heart laugh wave wave hop love
我在这里 wink curl up hip peek ray
轻轻招手 look small rest ear sway
碰个拳 stern grin side chin turn
给你击掌 laugh teeth hip up pop ray
请坐 left grin side fold bow
鞠个躬 shut grin low low bow blush
探头看看 peek smirk eye rest peek
先抱一下 smile cat side side float love
欢迎回来 glow laugh up up pop ray`],
  ['听你说',`静静听 look small ear rest lean hear
大声一点 doubt gasp rest ear tilt hear
记住啦 wink small brow hip nod tick
我也好奇 round cat cheek rest turn why
偷偷听 left pout ear cover lean
你接着说 right grin tap side tilt
我听懂了 bright grin ear fold nod tick
慢慢来 shut small chin rest settle
没听清 fuss unsure ear ear tilt why
是这样吗 doubt straight tap cheek turn why
压低声音 wide gasp rest cover curl hush
心里默念 flat hum fold chin sway dots
交给我 stern smirk tap hip hop tick
留个悬念 wink kiss cover rest lean dots
看左边 left round wave rest lean
看右边 right gasp hip wave tilt wow
别着急 shy grin fold fold bow love
仔细辨认 focused straight ear chin turn focus
让我想想 up pout head rest turn dots
说定了 smile teeth wave chin nod tick`],
  ['想一想',`挠挠头 fuss hum head rest tilt drop
托着腮 up small cheek cheek float dots
灵光一闪 glow round rest up wow light
再想一步 doubt pout chin hip lean
摇摇头 flat straight rest rest shake
卡住了 dizzy oops head head spin drop
找到线索 left smirk wave brow lean light
反过来看 right unsure brow chin turn why
二选一 doubt hum side side rock why
仔细瞧 focused gasp brow brow peek focus
还差一点 squint straight tap chin stretch
发现规律 star small chin wave pop tick
心算中 shut hum ear tap sway dots
想不起来 tired sad head cheek curl dots
对比一下 left straight tuck side tilt focus
换个角度 wink smirk head side spin light
等等看 dot straight low low settle dots
排除这个 stern pout eye side shake
猜中了 shock laugh cover wave hop tick
终于明白 bright round high high wow light`],
  ['一起学习',`低头读 down small low low nod
划重点 focused grin low tap nod tick
举手提问 wide gasp up fold stretch why
请看这里 right smirk fold side tilt focus
回看上页 left small side low turn
认真检查 focused straight tuck tuck lean focus
倒背一遍 shut curl head head sway
准备动笔 look grin fold tap nod
圈出疑问 doubt round low chin tilt why
完成一行 bright grin tap low hop tick
先看标题 up straight brow hip stretch
边读边想 down hum cheek low lean dots
对照答案 focused small tap fold tilt tick
这题我会 star teeth up rest pop
需要提示 fuss gasp wave tap peek why
背到哪了 dizzy unsure low head shake dots
读出声来 wide round low side rock hear
集中注意 stern straight ear ear nod focus
翻开笔记 down grin tuck low settle light
检查完毕 wink teeth low up hop tick`],
  ['加把劲',`握拳加油 stern teeth tap tap bounce ray
你能行 look smirk wave hip nod light
冲刺啦 squint laugh rest wave skip wind
一起坚持 focused grin chin chin nod
给自己打气 shut teeth tuck tuck stretch ray
不怕出错 smile small cheek wave sway
再试一次 wink tongue hip tap turn
蓄力 squint hum low low curl
出发啦 bright laugh side up hop wind
稳住平衡 focused straight side side sway
打起精神 wide teeth high high pop wow
准备好了 stern curl hip hip stretch tick
交替摆臂 look grin wave low skip
跳起来 laugh grin high up bounce
就快到了 fuss grin tap up stretch drop
咬紧牙关 stern teeth chin hip nod drop
别放弃 bright grin up chin tilt love
接力一下 right laugh side tuck hop
突破了 glow laugh high wave pop ray
一路向前 wink smirk wave rest turn wind`],
  ['小情绪',`有点困 tired round cheek chin settle rest
小委屈 fuss sad chin chin curl
吓了一跳 round wail ear wave wow wow
要哭啦 tear sad cheek cheek shake
嘟嘴 shy pout hip hip turn
闹别扭 flat unsure fold fold shake
手忙脚乱 dizzy gasp wave side spin wind
有点紧张 wave teeth tap tap rock drop
松了一口气 shut round rest low settle
偷偷笑 peek cat cover chin tilt blush
哭笑不得 tear grin head tap sway
不敢看 squint oops eye eye curl
装作没看见 right kiss eye hip turn
被逗乐了 laugh tongue cheek side hop
你猜呀 wink cat cover cheek lean why
一脸茫然 dot gasp side side tilt dots
看花眼了 dizzy tongue eye head spin
故作镇定 tired straight hip tuck nod drop
忍住不笑 laugh hum cover cover shake
不好意思 shy unsure head fold bow blush`],
  ['庆祝',`一百分 star laugh wave up bounce tick
鼓个掌 bright teeth heart heart pop ray
太棒了 heart grin high high hop love
答对啦 wink laugh brow wave skip tick
开心到哭 tear laugh up up sway
小小得意 peek smirk hip hip tilt light
戴上光环 glow small high head stretch sun
比个心 heart small heart heart nod blush
收到惊喜 shock grin cover cover wow love
撒花 laugh laugh up high skip light
感谢你 shut cat heart heart bow love
得意扬扬 right teeth hip wave sway ray
耶 bright tongue up up bounce
超出预期 round laugh cheek cheek tilt light
开怀大笑 smile laugh hip hip rock
捧住星星 star cat fold fold float light
分享快乐 smile grin wave side sway love
击掌庆祝 wink teeth up wave pop ray
抱抱自己 shy cat tap tap curl love
大功告成 glow teeth hip wave nod tick`],
  ['课间休息',`打哈欠 shut wail cover low stretch rest
趴一会 tired small fold fold curl rest
伸懒腰 shut grin high high stretch sun
吹口哨 up kiss hip side float beat
发会儿呆 flat gasp cheek cheek settle dots
揉揉眼睛 tired hum eye eye shake
向左拉伸 shut small side high lean
向右拉伸 smile hum high side tilt
晒太阳 bright cat head head float sun
深吸气 wide gasp side side stretch wind
慢慢呼气 shut kiss tap tap settle wind
擦擦汗 tired grin brow rest turn drop
捧着脸看天 up grin chin chin float sun
假装睡着 peek small fold low lean rest
偷看一眼 right small cheek eye peek
做个好梦 heart cat cheek chin curl rest
睡眼惺忪 tired unsure rest eye tilt rest
醒来啦 round grin up ear pop sun
转转脖子 dot small hip hip spin
喝口水 down gasp cover tap bow drop`],
  ['音乐节拍',`听前奏 shut small ear ear sway beat
轻声哼唱 music small tap fold float beat
一起唱 smile round side side beat beat
敲左鼓 left teeth low wave beat
敲右鼓 right laugh wave low beat
打拍子 look hum tap wave nod beat
听到高音 shock round up ear stretch beat
低音来了 tired gasp low tuck settle beat
摇摆舞 music grin hip side sway
踏步走 focused grin wave tap skip beat
挥指挥棒 stern small fold wave beat ray
唱跑调了 dizzy wail ear cover shake beat
吹个长音 shut kiss cheek rest float beat
跟我拍手 music laugh chin chin beat ray
听见和声 heart round ear ear turn beat
转一圈 bright grin high side spin beat
鼓点停了 dot straight up low wow hush
弹奏间奏 down curl tap low rock beat
唱到副歌 star wail up wave bounce beat
谢幕 shut grin side low bow beat`],
  ['晚安与再见',`今天辛苦了 smile small tap fold bow love
合上书 down straight fold low settle tick
明天继续 wink grin tuck wave nod sun
轻声道别 shy kiss rest wave lean
挥手送你 bright grin wave wave rock wind
再抱一下 heart grin tuck tuck curl love
等你回来 left small chin wave tilt dots
别忘了我 fuss small ear cheek lean love
早点睡 shut grin cheek cheek lean rest
偷偷打盹 tired straight low chin bow rest
说声晚安 music kiss fold wave sway rest
送个飞吻 wink kiss cover side hop love
把灯关小 flat small low side settle hush
钻进被窝 shy hum chin low curl rest
做梦中 wave small cheek fold float rest
梦到星星 star small cheek cheek sway rest
睡得香甜 shut cat fold cheek settle rest
最后一眼 peek grin eye wave peek love
明早见 look grin high rest stretch sun
下次见 laugh teeth up side skip love`]
 ];
 const poses=themes.flatMap(([,text])=>text.split('\n').map(row=>row.split(' ')));
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const active=new WeakMap();
 const path=(d,extra='')=>'<path d="'+d+'" '+extra+'/>';
 function play(face,index,stay=false){
   if(!face||!poses[index])return;
   active.get(face)?.();
   const [name,eyes,mouth,left,right,move,mark]=poses[index];
   const art=face.querySelector('.expression');
   const animations=[];
   const parts=['.pawLeft','.pawRight'].map(s=>face.querySelector(s));
   function motion(node,frames,ms=850){
     if(!reduce.matches&&node.animate)animations.push(node.animate(frames,{duration:ms,easing:'ease-in-out'}));
   }
   const colour={blush:'#ea876f',drop:'#4e97e4',tick:'#27a57a',love:'#e56b79',light:'#e8a438',sun:'#e8a438',ray:'#e8a438'};
   art.innerHTML=path(drawings[eyes],eyes==='star'?'fill="#ffd36a" stroke="#b57321" stroke-width="4"':eyes==='heart'?'fill="#f58b94" stroke="#bd516b" stroke-width="4"':eyes==='dot'?'stroke-width="15"':'')+
     path(lips[mouth],['laugh','wail'].includes(mouth)?'fill="#f5958c" stroke-width="6"':'stroke-width="7"')+
     (mark?path(marks[mark],'stroke="'+(colour[mark]||'#5988e9')+'" stroke-width="'+(mark==='dots'?12:6)+'"'):'');
   face.classList.add('portraitPose');
   face.classList.toggle('poseMark',!!mark);
   if(stay)face.setAttribute('aria-label',name);
   const track=moves[move];
   const duration=track.length===4?1000:830;
   motion(face,[[0,0],...track,[0,0]].map(([r,y])=>({transform:'translateY('+y+'px) rotate('+r+'deg)'})),duration);
   parts.forEach((part,i)=>{
     const side=i?1:-1,hand=i?right:left;
     const [x,y,angle]=hands[hand];
     const target=(dx=0,dy=0,deg=0)=>'translate('+side*(x-125+dx)+'px,'+(y-77+dy)+'px) rotate('+(side*(angle+deg))+'deg)';
     part.style.transform=target();
     const wave=hand==='wave'||hand==='up',clap=hand==='heart';
     const beats=wave?[target(-11,-8,-28),target(10,2,23),target(-9,-6,-24)]:
       clap?[target(28),target(),target(23)]:[target(0,-5,6)];
     motion(part,['none',...beats,target()].map(transform=>({transform})),duration);
   });
   if(mark)motion(art.lastElementChild,[{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],440);
   let timer;
   const stop=()=>{
     clearTimeout(timer);
     animations.forEach(a=>a.cancel());
     parts.forEach(part=>part.style.removeProperty('transform'));
     face.classList.remove('portraitPose','poseMark');
     art.replaceChildren();
     active.delete(face);
   };
   active.set(face,stop);
   if(!stay)timer=setTimeout(stop,duration+420);
 }
 function mount(section,look=0){
   section.innerHTML='<select aria-label="动作主题">'+themes.map(([title],i)=>'<option value="'+i+'">'+title+'</option>').join('')+'</select>'+
     mascot(costumes[look]?look:0).replace('id="gaze"','').replace('aria-hidden="true"','role="img"').replace('-175 -175 350 350','-205 -205 410 410')+
     '<div class="poseGrid"></div>';
   const face=section.querySelector('.bear'),select=section.querySelector('select'),grid=section.querySelector('.poseGrid');
   const pick=button=>{
     grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
     button.setAttribute('aria-pressed','true');
     play(face,Number(button.dataset.pose),true);
   };
   const refresh=()=>{
     const start=Number(select.value)*20;
     grid.innerHTML=poses.slice(start,start+20).map(([name],j)=>'<button type="button" aria-pressed="false" data-pose="'+(start+j)+'">'+name+'</button>').join('');
     grid.scrollTop=0;
     pick(grid.firstElementChild);
   };
   select.onchange=refresh;
   grid.onclick=e=>{const b=e.target.closest('[data-pose]');if(b)pick(b)};
   refresh();
 }
 return {mount,play,count:poses.length};
})();
