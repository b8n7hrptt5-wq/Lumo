'use strict';
globalThis.MeetLuma=(()=>{
 let nickname='',pending=false,draft='';
 const active=()=>pending;
 function init(data){
   lastLine='';nickname=String(data.nickname||'').trim();
   pending=data.applicationLaunch&&!data.metLuma&&!st.exams?.attempts?.some?.(a=>a?.status!=='submitted');
 }
 // One shuffle bag per occasion, shared by spoken and written greetings.
 // Store only phrase numbers. Rerendering a screen must not advance the bag.
 let lastLine='',lastLang;
 function greeting({hour=new Date().getHours(),short=false,renew=false}={}){
   if(!renew&&lastLine&&lastLang===globalThis.LumaLanguage?.code)return lastLine;lastLang=globalThis.LumaLanguage?.code;
   const key=short?'again':hour<5?'night':hour<11?'morning':hour<14?'noon':hour<18?'afternoon':'evening';
   const before=nickname?nickname+'，':'';
   const after=nickname?'，'+nickname:'';
   const greetings={
     morning:[`早呀${after}！`,`${before}早上好，今天也一起加油呀！`,`早安${after}，我来报到啦！`,`${before}早呀，我把书翻开啦！`],
     noon:[`中午好${after}！`,`${before}午安呀，先聊两句吧。`,`到中午啦${after}，见到你真好！`,`${before}中午好，我来陪你啦！`],
     afternoon:[`下午好呀${after}！`,`${before}下午好，咱俩碰头啦！`,`${before}伸个懒腰，下午好！`,`午后好${after}，我来报到啦！`],
     evening:[`晚上好${after}，我来啦！`,`${before}晚上好呀！`,`${before}晚上好，台灯下给你留了个位子。`,`晚上好${after}，很高兴见到你！`],
     night:[`夜深啦${after}，咱们轻声聊。`,`${before}晚上好，星星也来旁听啦。`,`${before}夜里好安静呀，我来陪你。`,`晚上好${after}，咱们慢慢来。`],
     again:[`回来啦${after}！`,`${before}又见面啦！`,`嘿${after}，咱俩又碰头了！`,`${before}我在这儿呢！`,`欢迎回来${after}，给你留了个位子。`,`${before}我来接你啦！`]
   };
   const lang=globalThis.LumaLanguage?.code;
   const en=nickname?', '+nickname:'',jp=nickname?nickname+'さん、':'';
   const localized={
     en:[(short?'Welcome back':hour<5?'Still up':hour<12?'Good morning':hour<18?'Good afternoon':'Good evening')+en+'!', 'Good to see you'+en+'!', 'Hey'+en+'! Ready when you are.'],
     ja:[jp+(short?'おかえりなさい！':hour<11?'おはようございます！':hour<18?'こんにちは！':'こんばんは！'),jp+'また会えましたね。',jp+'今日も自分のペースでいきましょう。'],
     'zh-Hant':[(short?'回來啦':hour<11?'早安':hour<18?'午安':'晚上好')+after+'！',before+'很高興見到你！',before+'我們慢慢來。']
   };
   const lines=localized[lang]||greetings[key];
   if(!st.greetingBags||typeof st.greetingBags!=='object'||Array.isArray(st.greetingBags))st.greetingBags={};
   const bags=st.greetingBags;
   const all=lines.map((_,i)=>i);
   const prior=bags[key];
   let remaining=Array.isArray(prior?.left)?all.filter(i=>prior.left.includes(i)):all;
   if(!remaining.length)remaining=all;
   const options=remaining.length>1?remaining.filter(i=>i!==prior?.last):remaining;
   const pick=options[Math.floor(Math.random()*options.length)];
   bags[key]={last:pick,left:remaining.filter(i=>i!==pick)};
   lastLine=lines[pick];
   return lastLine;
 }
 function home(){
   if(pending||Exam.visible())return;
   if(panel.open)panel.close();
   if(!book)return ImportGuide.open();
   if(CheckIn.active()){CheckIn.more(false);return;}
   Today.record();
   if(reader()){snapshot();Drawing.end();$$('[data-model]').forEach(m=>m.stop());}
   Tutor.leave();Today.cancelPending();CheckIn.prepare();render();save(true);
 }
 function replay(){
   if(panel.open)panel.close();
   if(reader()){Today.record();snapshot();Drawing.end();$$('[data-model]').forEach(m=>m.stop());}
   Tutor.leave();CheckIn.close();Today.cancelPending();
   if(book&&reader())st.resume=st.route;
   if(book&&reader()){const r=st.days[day()]??={};r.checkInReturn=st.route;r.checkInUnit=book.id;r.opened=true;st.route='start';chrome();}
   pending=true;show();
 }
 const button=(key,text,cls='')=>'<button type="button" class="'+cls+'" data-meet="'+key+'">'+text+'</button>';
 const next=(key,text)=>button(key,text,'meetNext');
 const menu=(...rows)=>'<div class="meetOptions">'+rows.map(([key,shape,text])=>button(key,icon(shape)+text+icon('next'))).join('')+'</div>';
 const portal=(id,text)=>'<button type="button" data-act="providerPortal:'+id+'" class="site">'+text+' ↗</button>';
 function walk(stage,face,initial,done,start='name'){
   let site='minimaxCN',plan='',chat='',source=false,spinning=false;
   const ready=()=>stage.isConnected&&(initial?active():panel.open);
   const back=key=>button(key,'上一步');
   const choices=()=>next('pick','先看资料');
   const later=()=>button('finish','暂不添加');
   const tail=()=>next('pick','打开资料');
   const field=(id,label,amount)=>'<label>'+label+'<input type="number" id="'+id+'" min="0" max="1000" step="0.01" inputmode="decimal" placeholder="0" value="'+safe(amount)+'"> 元 / 月</label>';
   function screen(key){

     clearTimeout(stage.greet);Guide.end();CloudVoice.stopSample();LumaMotion.finish();
     const first=key==='name';
     const name=initial&&draft?safe(draft)+'，':'';
     const say=(title,info,body='',actions='')=>'<h2 id="meetTitle" tabindex="-1">'+title+'</h2><p class="metExplain">'+info+'</p>'+body+
       '<div class="walkButtons">'+actions+'</div><p class="walkError" role="alert"></p>';
     let html='',look=5;
     switch(key){
       case 'name':
         look=6;
         html='<h1 id="meetTitle" tabindex="-1">你好呀，我是 Lumo。怎么称呼你？</h1>'+
           '<form><div class="meetField"><input maxlength="20" autocomplete="off" aria-label="你的称呼" placeholder="名字或昵称" value="'+safe(draft)+'"><button aria-label="下一步" type="submit">→</button></div></form>'+
           button('skip','先不填')+(globalThis.LumaLanguage?.picker()||'')+'<small>称呼只保存在本机。开启语音问候后，会交给语音服务朗读。</small>';
         break;
       case 'mode':
         source=false;look=1;
         html=say(name+'想怎么一起学？','可以先看书做题。想让我陪你聊、帮你排课，就先设置对话。',menu(
           ['budget','lumaFace',Tutor.enabled('chat')?'查看对话设置':'设置 AI 对话'],
           ['voice','speaker',CloudVoice.ready()?'检查朗读声音':'设置朗读声音'],
           ['pick','book','先看资料']),back('name')+next('finish','暂不添加'));
         break;
       case 'budget':
         look=3;
         html=say('先定一个月的用量上限','对话额度用于复盘、答疑和批改。排课额度单独算，填 0 就用本机排课。',
          '<div class="budgetFields">'+field('walkChat','对话与批改',chat)+field('walkPlan','自动排课',plan)+'</div><small>这是 Lumo 的预估上限，不会充值。实际费用以服务商账单为准。</small>',
          back('mode')+choices()+next('keys','下一步'));
         break;
       case 'keys':
         look=2;
         html=say('把文字模型连接到 Lumo','打开 DeepSeek 开放平台，创建并复制 API Key。下一步在 Mac 授权窗选对应服务，粘贴密钥，点「启用」。也可以使用已有的 OpenAI API 密钥。',
            portal('deepseek','打开 DeepSeek')+'<small>对话 '+safe(chat)+' 元 / 月，排课 '+safe(plan)+' 元 / 月。密钥存入本机钥匙串。使用时会发送相应的对话、题目、课文或进度摘要。</small>',
            back('budget')+next('authorize','选择服务并授权'));
         break;
       case 'voice':
         look=4;
         html=say('要听我讲，还是看文字？',Tutor.enabled('chat')?'对话已经开启。朗读要另外设置，随时可以跳过。':'朗读可以读出课文。要和我对话，还需要开启文字模型。',menu(
           ['minimaxCN','speaker','MiniMax 国内站'],['minimaxGlobal','speaker','MiniMax 国际站'],
           ...(CloudVoice.ready()?[['listen','play','试听当前声音']]:[])),back('mode')+tail());
         break;
       case 'mini':
         look=4;
         html=say(site==='minimaxCN'?'连接 MiniMax 国内站':'连接 MiniMax 国际站','从这个站点复制 API Key。下一步粘贴密钥，选男声，分别调整讲题和正文速度，再填每月字符上限，点「保存并启用」。',
            portal(site,'打开对应站点')+'<small>国内站与国际站的密钥不能混用。朗读仅发送需要读出的文字。试听可能计费。</small>',back('voice')+next('speech','打开声音配置'));
         break;
       case 'listen':
         look=4;
         html=say('听听这个声音','讲题和读课文可以用不同的速度。试听会消耗朗读额度。','<div class="voiceTest">'+button('teacher','试听讲题')+button('reader','试听正文')+'<button data-act="sampleStop" hidden>停止</button></div><small role="status" class="voiceFeedback"></small>',back('voice')+tail());
         break;
       case 'pick':
         source=false;
         html=say('想直接读，还是先做成课程？','PDF 和图片保留原页。Word、Markdown 和文本按正文打开，可以标注和收藏。',menu(['choose','book','直接打开资料'],['paste','sheet','粘贴文字'],['codex','library','用 AI 智能体制作课程']), (initial?back('mode'):'')+later());
         break;
       case 'codex':
         look=3;
         html=say('让智能体先问清你的需要','复制指令给能处理本地文件的 AI 智能体。确认学习目标、深度和排版后，它会把讲义、试卷和模型打成一个包。','<small>这条路径不需要在 Lumo 配置密钥。</small>',back('pick')+later()+next('open-codex','查看制课指令'));
         break;
       default:return;
     }
     stage.innerHTML=html;stage.dataset.step=key;
     face.querySelector('.accessory').innerHTML=costumes[look][2];
     
     const input=stage.querySelector('.meetField input');
     if(first){
       stage.querySelector('form').onsubmit=e=>{e.preventDefault();draft=input.value.trim();screen('mode');};
       input.addEventListener('input',()=>{LumaMotion.finish();Guide.end();},{once:true});
       input.addEventListener('pointerdown',()=>LumaMotion.finish(),{once:true});
     }
     if(key==='budget'){
       const a=stage.querySelector('#walkChat'),b=stage.querySelector('#walkPlan');
       host('aiStatus').then(x=>{
         if(a.isConnected&&x&&!a.value&&!b.value){a.value=(x.chat||0)/1e6;b.value=(x.plan||0)/1e6;}
       }).catch(()=>{});
     }
     (initial?page:panel).scrollTop=0;
     (input||stage.querySelector('h2')).focus({preventScroll:true});
     if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
       stage.animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:240,easing:'ease-out'});
       if(!first){
         LumaMotion.respond(face);
         face.animate([{rotate:'0deg'},{rotate:(look%2?'-6':'6')+'deg'},{rotate:'0deg'}],{duration:560,easing:'ease-out'});
       }
     }
   }
   stage.onclick=async e=>{
     const btn=e.target.closest('[data-meet]'),key=btn?.dataset.meet;
     if(!key||spinning||!ready())return;
     const error=msg=>{const p=stage.querySelector('.walkError');if(p)p.textContent=msg;else toast(msg);};
     if(key==='skip'){draft='';return screen('mode');}
     if(key==='keys'){
       const a=stage.querySelector('#walkChat'),b=stage.querySelector('#walkPlan');
       if(!a.reportValidity()||!b.reportValidity())return;
       chat=a.value||'0';plan=b.value||'0';
       if(!(+chat||+plan))return error('至少填写一项预算，或者点「先看资料」跳过。');
     }
     if(key==='minimaxCN'||key==='minimaxGlobal'){site=key;return screen('mini');}
     if(key==='teacher'||key==='reader'){LumaMotion.respond(face);return CloudVoice.sample(key,stage);}
     if(!['authorize','speech','finish','choose','paste','open-codex'].includes(key))return screen(key);
     spinning=true;btn.disabled=true;Guide.end();CloudVoice.stopSample();
     try{
       if(key==='authorize'){
         if(!result)return error('已取消授权，可以返回改预算。');
         Today.cancelPending();Tutor.leave();await Tutor.init();
         if(ready())screen('voice');
       }else if(key==='speech'){
         Tutor.leave();
         const result=await host('speechSet',{site});
         if(!result?.enabled)return error('没有启用这个声音。可以返回后再选。');
         await host('voiceMode',{mode:site});await CloudVoice.refresh();
         if(ready())screen('listen');
       }else await done(key==='paste'?'pasteNotes':key==='choose'?'pickFile':key==='open-codex'?'agentHelp':null);
     }catch(err){if(ready())error(String(err.message||err));}
     finally{spinning=false;btn.disabled=false;}
   };
   screen(start);
 }
 function show(){
   draft=nickname;
   if($('#sidebar'))Sidebar.toggle();
   floating.replaceChildren();page.scrollTop=0;
   page.innerHTML='<div class="welcome"><div class="intro conversation checkIn meet">'+mascot(6)+'<div class="meetStep"></div></div></div>';
   const stage=$('.meetStep');
   walk(stage,$('.meet>.bear'),true,async op=>{
     await host('meetLuma',{name:draft});
     nickname=draft;pending=false;lastLine='';
     if(book)CheckIn.prepare(!!op);
     render();if(book)save(true);
     if(!op)return LumaMotion.birth();
     // A file picker or the Codex guide covers the welcome view. Wait for it
     // to return before animating, and never interrupt a different lesson.
     const intro=page.querySelector('.intro');
     const reveal=()=>{if(!panel.open&&intro?.isConnected)LumaMotion.birth();};
     try{await action(op);}
     finally{
       if(panel.open)panel.addEventListener('close',reveal,{once:true});
       else reveal();
     }
   });
   LumaMotion.launch(false);
   const field=stage.querySelector('input');
   if(CloudVoice.ready()&&st.speakMorning!==false)stage.greet=setTimeout(()=>{
     if(active()&&field.isConnected&&!field.value&&!document.hidden&&!panel.open)void Guide.start({el:stage},{reply:({en:'Hello, I’m Lumo. What should I call you?',ja:'こんにちは、ルモです。何とお呼びしましょうか？','zh-Hant':'你好呀，我是 Lumo。怎麼稱呼你？'})[globalThis.LumaLanguage?.code]||'你好呀，我是 Lumo。怎么称呼你？'});
   },1460);
 }
 return {active,init,greeting,show,replay,home,walk};
})();
