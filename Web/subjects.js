'use strict';
const Subjects=(()=>{
 const names=()=>Array.from(new Set([...books.map(b=>b.subject),...Object.entries(typeof st!=='undefined'&&st?.planSettings?.subjects||{}).filter(([,x])=>x?.learn||x?.review||x?.exam).map(([name])=>name)]));
 // Only the original, bundled library uses the legacy calendar. An empty
 // calendar is valid for a new library even if old preferences lack subjects.
 const local=settings=>settings.subjects||typeof Vaults==='undefined'||Vaults.personal()?
   settings:{...settings,subjects:{}};
 function asMap(settings,subjects){
   settings=local(settings);
   if(settings.subjects)return Object.fromEntries(Object.entries(settings.subjects).map(([n,v])=>[n,{...v}]));
   return Object.fromEntries(subjects.map(name=>{
     const info=Planner.subjectPlan(settings,name,'',{});
     // Old records have study targets, not confirmed exam times.
     return [name,{enabled:true,exam:'',learn:info.learn,review:info.review}];
   }));
 }
 function active(settings,subject,date,opts){
   const item=Planner.subjectPlan(local(settings),subject,date,opts);
   return item.enabled&&!item.finished;
 }
 function deadlines(settings,date,opts){
   settings=local(settings);
   const list=names().map(name=>({name,...Planner.subjectPlan(settings,name,date,opts)})).filter(v=>v.enabled);
   list.sort((a,b)=>Number(a.finished)-Number(b.finished)||Number(!a.exam)-Number(!b.exam)||(a.exam||'').localeCompare(b.exam||''));
   return list.map(x=>'<li><span>'+safe(x.name)+'</span><small>'+safe(x.finished?'已结束':x.exam?x.exam.replace('T',' '):
     x.review?'复习至 '+x.review:x.learn?'学至 '+x.learn:'未设时间')+'</small></li>').join('')||'<li>尚未选择排课科目。</li>';
 }
 function edit(done,highlight=[]){
   const c=Planner.settings(st),all=names(),stored=asMap(c,all);
   const selected=new Set(highlight);
   const subjects=[...all.filter(x=>selected.has(x)),...all.filter(x=>!selected.has(x))];
   function markup(name,i){
     const x=Object.hasOwn(stored,name)?stored[name]:{};
     return '<fieldset data-course="'+i+'"><div class="subjectLine">'+
       '<label><input type="checkbox" name="on'+i+'" '+(x.enabled===false?'':'checked')+'>'+safe(name)+'</label>'+
       '<label>考试日期<input type="date" name="time'+i+'" aria-label="'+safe(name)+'考试日期" min="1900-01-01" max="9999-12-31" value="'+safe(x.exam?.slice(0,10))+'"></label>'+
       '<label>开考时间<input type="time" name="clock'+i+'" aria-label="'+safe(name)+'开考时间" value="'+safe(x.exam?.slice(11))+'"></label>'+
       '<button type="button" class="link" data-clear="'+i+'" aria-label="清空'+safe(name)+'的考试及学习时间">清空</button></div>'+
       '<details open><summary>学完与复习目标　<span></span></summary><div class="subjectTargets">'+
       '<label>在此日期前学完新课<input name="learn'+i+'" type="date" value="'+safe(x.learn||'')+'"></label>'+
       '<label>完成复习<input name="review'+i+'" type="date" value="'+safe(x.review||'')+'"></label>'+
       '<button type="button" class="link" data-auto="'+i+'" aria-label="按'+safe(name)+'的考试时间倒排">自动倒排</button></div>'+
       '<label class="manualDone"><input name="passed'+i+'" type="checkbox" '+(c.finished.includes(name)?'checked':'')+'>我已经考完这科</label></details></fieldset>';
   }
   show('<h2>科目与考试时间</h2><form id="planPrefs"><p class="dim">勾选要排课的科目，按这台 Mac 的当地时间填写。时间留空也能学习。</p>'+
     '<div class="dailyBudget"><label>每天核心<input type="number" name="core" min="1" max="480" required value="'+c.core+'">分钟</label>'+
     '<label>可选巩固<input type="number" name="extra" min="0" max="480" required value="'+c.extra+'">分钟</label></div>'+
     (subjects.length?subjects.map(markup).join(''):'<p>先导入资料，科目会出现在这里。</p>')+
     '<div class="subjectSave"><p role="alert" class="bad"></p><button class="primary">保存并重排</button></div></form>');
   panel.classList.add('subjectPanel');
   const f=$('#planPrefs'),el=k=>f.elements.namedItem(k);
   function read(i){
     return {enabled:el('on'+i).checked,exam:el('time'+i).value+(el('clock'+i).value?'T'+el('clock'+i).value:''),learn:el('learn'+i).value,review:el('review'+i).value};
   }
   function update(){
     for(const [i,name] of subjects.entries()){
       const x=read(i);if(x.exam.startsWith('T'))x.exam='';
       const v=Planner.subjectPlan({subjects:{[name]:x},finished:el('passed'+i).checked?[name]:[]},name,day(),{nowMinutes:new Date().getHours()*60+new Date().getMinutes()});
       const label=!v.enabled?'不参与排课':v.finished?'已结束':(v.learn?'新课至 '+v.learn:'')+(v.review?'　复习至 '+v.review:'');
       const box=f.querySelector('[data-course="'+i+'"]');
       box.querySelector('summary span').textContent=label||'按进度安排';
       box.classList.toggle('notPlanned',!x.enabled);
       box.querySelector('[data-clear]').disabled=!(x.exam||x.learn||x.review);
       box.querySelector('[data-auto]').disabled=!x.exam;
     }
   }
   f.oninput=update;
   function confirmDates(n,target){
     const box=document.createElement('dialog');
     box.className='deskConfirm';box.innerHTML='<h3>'+safe(n)+' · 自动倒排</h3><p>将替换手填目标，学完新课 '+safe(target.learn)+'，完成复习 '+safe(target.review)+'。</p><form method="dialog"><button value="no">取消</button><button value="yes" class="primary">应用</button></form>';
     document.body.append(box);box.showModal();
     return new Promise(resolve=>box.onclose=()=>{box.remove();resolve(box.returnValue==='yes')});
   }
   f.onclick=async e=>{
     const {clear,auto}=e.target.dataset;
     if(clear!=null){el('time'+clear).value=el('clock'+clear).value='';el('learn'+clear).value=el('review'+clear).value='';update();}
     if(auto!=null&&read(auto).exam&&!read(auto).exam.startsWith('T')){
       const n=subjects[auto],target=Planner.subjectPlan({subjects:{[n]:{exam:read(auto).exam}}},n,day());
       if(!await confirmDates(n,target))return;
       el('learn'+auto).value=target.learn;el('review'+auto).value=target.review;update();}
   };
   f.onsubmit=e=>{
     e.preventDefault();
     const error=f.querySelector('.bad'),core=Number(el('core').value),extra=Number(el('extra').value);
     if(core+extra>480){error.textContent='核心与可选时间之和不能超过 480 分钟。';return;}
     const finished=c.finished.filter(n=>!subjects.includes(n)),map=new Map(Object.entries(stored));
     for(const [i,name] of subjects.entries()){
       const x=read(i),exam=x.exam.slice(0,10);
       const cap=x.review||exam;
       if(x.exam.startsWith('T')){error.textContent=name+'还需要填写考试日期。';return;}
       if((cap&&x.learn>cap)||(exam&&x.review>exam)){
         const box=f.querySelector('[data-course="'+i+'"]');
         box.querySelector('details').open=true;box.scrollIntoView({block:'center'});
         error.textContent=name+'的日期应依次为学完、复习完、考试。';return;
       }
       if(stored[name]?.source==='paper'&&(x.learn||x.review||x.exam))x.source='paper';
       map.set(name,x);if(el('passed'+i).checked)finished.push(name);
     }
     done({core,extra,subjects:Object.fromEntries(map),finished});
   };
   update();
 }
 return {edit,asMap,active,deadlines,names};
})();
if(typeof module!=='undefined')module.exports=Subjects;
