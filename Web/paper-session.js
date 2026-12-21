'use strict';
globalThis.PaperSession=(()=>{
 const S=StudySchedule,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const id=()=>Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16).padStart(8,'0')).join('');
 const btn=(k,label,style='')=>'<button type="button" class="'+style+'" data-ps="'+k+'">'+esc(label)+'</button>';
 const clock=n=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');
 function open(h,request=''){
   if(document.querySelector('.paperSession'))return;
   let data=S.paperState(h.value),busy=false,timer,view='',pending=false,focus='',turns=[],draft='',changed=false;
   const d=document.createElement('dialog');
   d.className='practiceRoom paperSession';d.setAttribute('aria-label','实体书陪学');
   d.innerHTML='<header>'+btn('home','计划')+'<b>实体书陪学</b>'+btn('exit','关闭')+'</header><div class="roomNotice" role="alert"></div><section class="roomBody"></section>';
   document.body.append(d);
   const $=s=>d.querySelector(s),body=$('.roomBody');
   const warn=text=>$('.roomNotice').textContent=text;
   const byId=i=>data.plans.find(x=>x.id===i);
   const forecast=()=>S.paperDays(data,S.today(),h.budget,h.limits||{},h.fixed||[],h.used||0,2);
   function page(key,title,html){
     view=key;clearInterval(timer);$('header b').textContent=title;$('header button').hidden=key==='home';
     body.innerHTML=html;body.scrollTop=0;
   }
   async function save(edit){
     const next=structuredClone(data);edit(next);
     const clean=S.paperState(next);await h.save(clean);data=clean;changed=true;
   }
   function home(msg=''){
     const {days,missed}=forecast(),now=S.today();
     const rows=data.plans.map(p=>{
       const live=data.active?.plan===p.id,upcoming=Object.keys(days).sort().filter(k=>k>=now&&days[k].some(x=>x.plan===p.id&&!x.past));
       const due=upcoming[0]===now,done=data.logs.some(l=>l.day===now&&l.plan===p.id);
       const text=live?'陪学未结束':p.paused?'已暂停':done?'今天已完成':due?'请拿出实体书':upcoming.length?'下次 '+upcoming[0]:p.once?(p.start<now?'本次已结束':p.start>now?'将在开始日安排':'今天可用时间不足'):'本周没有空余时段';
       const missing=missed.find(x=>x.plan===p.id);
       const next=upcoming.slice(0,p.days).map(x=>x.slice(5).replace('-','/')).join('、');
       return '<article><strong>'+esc(S.paperLabel(p))+'</strong><small>'+(p.once?'仅 '+p.start:'每周 '+p.days+' 天')+' · 每次 '+p.minutes+' 分钟</small><p>'+text+'</p>'+
         (next?'<small>预计 '+next+'</small>':'')+(missing?'<small>本周还差 '+missing.count+' 天排不下，可改时长或增加可用时间。</small>':'')+
         '<nav>'+(live||!done&&!p.paused&&(!p.once||p.start===now)?btn('study:'+p.id,live?'继续陪学':due||p.once?'开始陪学':'提前学','primary'):'')+
         (due&&!live&&!p.once?btn('skip:'+p.id,'今天跳过'):'')+(p.skip.includes(now)?btn('unskip:'+p.id,'撤销跳过'):'')+
         (live?'':btn('edit:'+p.id,'编辑')+btn('toggle:'+p.id,p.paused?'恢复排课':'暂停排课'))+btn('erase:'+p.id,'删除','danger')+'</nav></article>';
     }).join('');
     page('home','实体书计划','<div class="roomRow"><div><h2>只排课，不导入教材</h2><small>科目和任务可以自己命名。每周一重新计算，先扣除固定安排。</small></div>'+btn('add','添加计划','primary')+'</div>'+
       (msg?'<p role="status">'+esc(msg)+'</p>':'')+rows+
       (data.logs.length?'<h3>学习记录</h3>'+data.logs.map(l=>'<div class="roomRow"><div>'+esc(S.paperLabel(l))+'<small>'+l.day+' · '+clock(l.seconds)+'</small><p>'+esc(l.note)+'</p></div>'+btn('forget:'+l.id,'删除记录','danger')+'</div>').join(''):''));
   }
   function editor(item={}){
     const old=item.id,subject=item.subject??item.name??'';
     page('edit',old?'编辑实体书计划':'添加实体书计划','<h2>这次用哪本书？</h2><small>只在日历里安排时间，不创建电子课程。</small><form class="paperForm">'+
       '<label>科目或活动<input required maxlength="50" name="subject" placeholder="自定义，例如 物理、素描" value="'+esc(subject)+'"></label>'+
       '<label>任务名称（选填）<input maxlength="50" name="title" placeholder="例如 习题册、读原著" value="'+esc(subject===item.name?'':item.name)+'"></label>'+
       '<label>频率<select name="repeat"><option value="week">每周重复</option><option value="once" '+(item.once?'selected':'')+'>只学一次</option></select></label>'+
       '<div class="roomFields"><label>每周学几天<input required name="days" type="number" min="1" max="7" value="'+esc(item.days??3)+'"></label>'+
       '<label>每次多少分钟<input required name="minutes" type="number" min="1" max="480" value="'+esc(item.minutes??30)+'"></label></div>'+
       '<label>开始日期<input required name="start" type="date" '+(!old?'min="'+S.today()+'"':'')+' value="'+esc(item.start||S.today())+'"></label>'+
       '<p class="paperPreview" role="status"></p><nav>'+btn('home','取消')+'<button class="primary" type="submit">保存计划</button></nav></form>');
     const f=$('form'),x=f.elements,uid=old||id();
     const read=()=>({id:uid,subject:x.subject.value.trim(),name:x.title.value.trim()||x.subject.value.trim(),days:x.repeat.value==='once'?1:+x.days.value,minutes:+x.minutes.value,start:x.start.value,once:x.repeat.value==='once',paused:item.paused||false,skip:item.skip||[]});
     const update=()=>{
       const p=read();
       x.days.disabled=p.once;x.days.parentElement.hidden=p.once;
       const msg=$('.paperPreview');msg.textContent='';
       if(!p.subject||!f.checkValidity())return;
       const projected=S.paperDays({...data,plans:[...data.plans.filter(y=>y.id!==uid),p]},S.today(),h.budget,h.limits||{},h.fixed||[],h.used||0,2);
       const dates=Object.keys(projected.days).sort().filter(k=>projected.days[k].some(l=>l.plan===uid&&!l.past));
       msg.textContent=(p.once?'本次 ':'每周 ')+p.days*p.minutes+' 分钟。'+(dates.length?'预计 '+dates.slice(0,p.days).map(d=>d.slice(5).replace('-','/')).join('、'):'近期暂无可用时段。')+(projected.missed.some(x=>x.plan===uid)?' 本周排不下全部次数。':'');
     };
     f.oninput=update;update();
     f.onsubmit=ev=>{ev.preventDefault();run(async()=>{
       const p=read();
       if(!p.subject)return warn('请填写科目或活动。');
       if(data.plans.some(x=>x.id!==uid&&x.name===p.name&&x.subject===p.subject&&(!x.once&&!p.once||x.start===p.start)))return warn('已有同名计划，可以编辑原计划或换一个任务名。');
       await save(n=>{if(old)n.plans[n.plans.findIndex(y=>y.id===uid)]=p;else n.plans.push(p)});
       home('已保存，日历已更新。');
     })};
   }
   async function pause(){
     if(data.active?.since)await save(n=>{n.active.elapsed=S.paperSeconds(n.active);n.active.since=0});
   }
   function study(p){
     if(!p)return home();
     if(data.active&&data.active.plan!==p.id)return home('请先结束「'+S.paperLabel(byId(data.active.plan))+'」的计时。');
     if(h.handoff){clearInterval(timer);d.close();d.remove();return h.handoff(p.id)}
     if(focus!==p.id){focus=p.id;turns=[];draft=''}
     const a=data.active;
     const recent=data.logs.find(x=>x.plan===p.id&&x.note);
     page('study','Lumo 陪学','<div class="paperFocus">'+mascot(Number.isInteger(h.look)&&h.look>=0&&h.look<costumes.length?h.look:5)+'<h2>'+esc(S.paperLabel(p))+'</h2><p class="paperPrompt">请拿出实体书，准备好再开始。</p>'+
        (recent?'<small>上次学到 '+esc(recent.note)+'</small>':'')+
        '<strong class="paperClock" role="timer"></strong><progress max="'+p.minutes*60+'"></progress><nav>'+
        btn('tick',a?.since?'暂停':a?'继续':'开始计时','primary')+btn('finish','结束并记录')+'</nav></div>'+
       '<div class="paperChat" aria-live="polite"></div><form class="paperAsk"><input aria-label="问 Lumo" placeholder="输入书上的问题，问 Lumo" maxlength="1200" required><button type="submit" class="primary">发送</button></form>'+
       '<small>'+esc(h.service?'发送时会把科目、任务名和本次问答交给 '+h.service+'，按已配置的服务计费。':'未开启文字模型。可以先离线计时、记录页码，连接模型后再提问。')+'</small>');
     const input=$('input');input.value=draft;input.oninput=()=>draft=input.value;
     $('form').onsubmit=ev=>{ev.preventDefault();ask(p,input)};
     chat();refresh();timer=setInterval(refresh,500);
   }
   function refresh(){
     const a=data.active,p=byId(focus),left=a?a.goal-S.paperSeconds(a):p.minutes*60;
     $('.paperClock').textContent=clock(left);$('progress').value=p.minutes*60-left;
     $('[data-ps=tick]').disabled=left===0;
     $('.paperPrompt').textContent=!left?'时间到了，记一下读到哪儿吧。':a?.since?'专心看书，遇到问题随时问我。':a?'已暂停，准备好再继续。':'请拿出实体书，准备好再开始。';
   }
   function chat(){
     if(view!=='study')return;
     $('.paperChat').innerHTML=turns.map(t=>'<p><b>'+esc(t.question)+'</b></p><p>'+esc(t.reply)+'</p>').join('')+(pending?'<small>Lumo 正在想…</small>':'');
     $('form button').disabled=pending;
   }
   async function ask(p,input){
     const q=input.value.trim();if(!q||pending)return;
     if(!h.service)return warn('请先在模型设置中开启文字答疑。');
     pending=true;chat();warn('');
     try{
       const reply=await h.ask({subject:p.subject,title:p.name,question:q,history:turns.slice(-3)});
       if(!reply?.trim())throw Error('没有收到回答，请重试。');
       if(focus!==p.id||!d.open)return;
       turns.push({question:q,reply});turns=turns.slice(-10);
       if(draft.trim()===q){draft='';if(view==='study')$('input').value=''}
     }catch{if(focus===p.id)warn('没能完成答疑，问题已保留。请检查网络和文字模型设置。')}
     finally{pending=false;chat();if(view==='study')$('form').scrollIntoView({block:'nearest'})}
   }
   async function press(op){
     const [k,v]=op.split(':'),p=byId(v||focus);
     if(k==='home'||k==='exit'){
       await pause();
       if(k==='home')return home();
       clearInterval(timer);d.close();d.remove();h.close(changed);return;
     }
     if(k==='add')return editor();
     if(k==='edit')return editor(p);
     if(k==='study')return study(p);
     if(k==='tick'){
       if(data.active?.since)await pause();
       else await save(n=>{
         n.active??={plan:p.id,day:S.today(),goal:p.minutes*60,elapsed:0,since:0};
         n.active.since=Date.now();
       });
       $('[data-ps=tick]').textContent=data.active.since?'暂停':'继续';refresh();return;
     }
     if(k==='finish'){
       await pause();
       const n=data.active?.elapsed||0;
       page('finish','记录学习','<h2>'+esc(S.paperLabel(p))+'</h2><small>本次计时 '+clock(n)+'。可按实际学习时间修改，保存后计为一次。</small><form class="paperForm"><label>实际分钟<input required name="minutes" type="number" min="1" max="480" value="'+(n?Math.ceil(n/60):'')+'"></label><label>读到哪里了？（选填）<textarea maxlength="500" placeholder="例如 第 32 页，第 4 题"></textarea></label><nav>'+btn('study:'+p.id,'返回陪学')+'<button type="submit" class="primary">保存记录</button></nav></form>');
       $('form').onsubmit=ev=>{ev.preventDefault();run(async()=>{
          const seconds=+$('input').value===Math.ceil(n/60)?n:+$('input').value*60;
          const log={plan:p.id,id:id(),day:data.active?.day||S.today(),name:p.name,subject:p.subject,seconds,note:$('textarea').value.trim()};
          await save(x=>{x.logs.unshift(log);x.active=null});focus='';turns=[];draft='';
          home('已记下本次学习。');
       })};return;
     }
     if(k==='erase'||k==='forget'){
       const plan=k==='erase',l=plan?p:data.logs.find(x=>x.id===v);
       page('confirm',plan?'删除计划？':'删除记录？','<h2>'+esc(S.paperLabel(l))+'</h2><p>'+(plan?'停止今后的排课。保留过去的学习记录。'+(data.active?.plan===v?'尚未保存的本次计时也会清除。':''):l.day+' · '+clock(l.seconds)+'。只移除这一次和对应笔记，日历会重新计算。')+'</p><nav>'+btn('home','取消')+btn((plan?'drop:':'unlog:')+v,'确认删除','danger')+'</nav>');return;
     }
     if(k==='log')return home();
     await save(x=>{
       const item=x.plans.find(y=>y.id===v);
       if(k==='drop'){x.plans=x.plans.filter(y=>y.id!==v);if(x.active?.plan===v)x.active=null}
       if(k==='unlog')x.logs=x.logs.filter(y=>y.id!==v);
       if(k==='toggle')item.paused=!item.paused;
       if(k==='skip')item.skip.push(S.today());
       if(k==='unskip')item.skip=item.skip.filter(day=>day!==S.today());
     });home();
   }
   async function run(fn){
     if(busy||!d.open)return;busy=true;warn('');d.setAttribute('aria-busy','true');
     try{await fn()}catch{warn('保存未成功，原记录保留。请检查本机空间后重试。')}
     finally{busy=false;d.removeAttribute('aria-busy')}
   }
   d.onkeydown=e=>e.stopPropagation();
   d.oncancel=e=>{e.preventDefault();run(()=>press(view==='home'?'exit':'home'))};
   d.onclick=e=>{e.stopPropagation();const k=e.target.closest('[data-ps]')?.dataset.ps;if(k)run(()=>press(k))};
   d.showModal();
   if(typeof request==='object')editor(request);
   else if(request.startsWith('study:'))study(byId(request.slice(6)));
   else if(request==='add'||!data.plans.length&&!data.logs.length)editor();
   else home();
 }
 function reminder(value,budget,limits,fixed,used=0){
   if(!value)return '';
   const day=S.today(),data=S.paperState(value);
   const a=data.active,p=a&&data.plans.find(p=>p.id===a.plan);
   const row=p?{name:S.paperLabel(p),plan:p.id,minutes:p.minutes}:S.paperDays(data,day,budget,limits||{},S.fixedRows(fixed),used,1).days[day]?.find(x=>!x.past);
   if(!row)return '';
   return '<button type="button" class="paperDue" data-paper="study:'+row.plan+'">'+(p?'继续陪学':'请拿出实体书')+' · '+esc(row.name)+' · '+row.minutes+' 分钟 ›</button>';
 }
 return {open,reminder};
})();
