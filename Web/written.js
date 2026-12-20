'use strict';
// Original answers are immutable. Practice checks can be overridden.
const Written=(()=>{
 const labels={right:'答对了',partial:'漏了要点',wrong:'没做对',pending:'待自评'};
 const speech=()=>'<div class="answerSpeech"><button type="button" class="link" data-dictate aria-pressed="false" title="本机转写，不上传录音">口述</button><small role="status"></small><button type="button" class="link" data-recognize="speech">AI 听写</button><button type="button" class="link" data-recognize="scan">识别手写答案</button><button type="button" class="link" data-recognize="phone">从 iPhone 拍照或扫描</button></div>';
 const canAsk=()=>typeof Tutor!=='undefined'&&Tutor.enabled('chat');
 const sendHint='向文字模型发送本题文字、作答与参考要点，使用答疑预算';
 const is=q=>q?.kind==='written';
 const available=q=>is(q)&&!!q.reference?.trim()&&!!q.evidence?.trim();
 const ready=a=>!!(a?.first||a?.paper===true||a?.skip===true||typeof a?.text==='string'&&a.text.trim());
 function submit(q,a,skip=false){
   const text=typeof a.text==='string'?a.text:'';
   if(!is(q)||a.done||a.first||a.flagged||(!skip&&a.paper!==true&&!text.trim()))return false;
   a.written=true;
   // Keep a.peeked on the answer, just like a multiple-choice first attempt.
   a.first={text:a.paper===true?'':text,paper:a.paper===true};
   delete a.text;delete a.paper;delete a.makeup;
   a.skipped=skip;
   a.done=true;
   a.selfCheck=skip&&available(q)?'wrong':'pending';
   return true;
 }
 function evaluate(q,a,choice){
   if(!available(q)||!a.first||a.flagged||a.skipped||!a.done||!['right','partial','wrong'].includes(choice))return false;
   delete a.aiCheck;
   a.selfCheck=choice;
   return true;
 }
 function firstChange(before,after){
   if(!before?.text||!after?.text||before.paper||after.paper)return null;
   const split=text=>text.split(/[\n。；]+/).map(x=>x.trim()).filter(Boolean);
   const left=split(before.text),right=split(after.text);
   let i=0;
   while(i<left.length&&left[i]===right[i])i++;
   if(!left.length||!right.length||i===left.length&&i===right.length)return null;
   return {line:i+1,before:left[i]||'',after:right[i]||''};
 }
 function changeSummary(before,after){
   const x=firstChange(before,after);
   if(!x)return '';
   return '<details class="retryOrigin"><summary>首处文字变化 · 第 '+x.line+' 句</summary>'+
    '<p>首次　'+safe(x.before||'（空）')+'</p><p>本次　'+safe(x.after||'（空）')+'</p><small>对照下方参考答案，检查这一步是否改对。</small></details>';
 }
 function entry(a,i,review=false,q=null){
   const locked=!!(a?.first||a?.flagged);
   const value=a?.first||a||{};
   const paper=!!value.paper;
   const tail=locked?' disabled':'';
   const answer=String(value.text||'');
   if(a?.first)return '<div class="writtenGiven"><small>'+(a.skipped?'不会，已跳过':paper?'已在纸上作答':'你的作答')+'</small>'+
     (answer?'<p>'+safe(answer)+'</p>':'')+'</div>';
   return `<div class="writtenEntry">
   <textarea maxlength="12000" rows="3" spellcheck="false" aria-label="第 ${i+1} 题作答" placeholder="打字，或点口述念出纸上的答案" ${paper||a?.skip?'hidden':''}${tail}>${safe(answer)}</textarea>${locked?'':speech()}
   <div class="act"><label><input type="checkbox" class="onPaper" ${paper?'checked':''}${tail}> 仅在纸上作答</label>
   ${review?'<label><input class="dontKnow" type="checkbox" '+(a?.skip?'checked':'')+tail+'> 不会</label>':
     '<button data-ans="skip"'+tail+'>不会</button>'+(available(q)&&!q.material&&canAsk()?'<button class="link" data-ai-submit title="'+sendHint+'" '+(locked||paper||!ready(a)?'disabled':'')+'>提交并用 AI 批改</button>':'')+'<button class="primary" data-ans="submit" '+(locked||!ready(a)?'disabled':'')+'>'+(paper?'写完了':'提交本题')+'</button>'}
   </div></div>`;
 }
 function edit(node,target,a){
   if(a.done||a.flagged||a.first)return;
   if(target.matches('textarea'))a.text=target.value;
   else if(target.matches('.onPaper')){a.paper=target.checked;if(a.paper)delete a.skip;}
   else if(target.matches('.dontKnow')){a.skip=target.checked;if(a.skip)delete a.paper;}
   else return;
   node.querySelector('textarea').hidden=!!(a.paper||a.skip);
   node.querySelector('.onPaper').checked=!!a.paper;
   const skip=node.querySelector('.dontKnow');
   if(skip)skip.checked=!!a.skip;
   const ai=node.querySelector('[data-ai-submit]');if(ai)ai.disabled=a.paper||!ready(a);
   const submit=node.querySelector('[data-ans=submit]');
   if(submit){submit.disabled=!ready(a);submit.textContent=a.paper?'写完了':'提交本题';}
 }
 function summary(q,a){
   if(a.flagged)return '待核 · 不计对错';
   if(!a.done)return a.makeup?'待补答 · 原单元记录保留':'';
   if(!available(q))return '参考答案或出处不全，待核';
   if(a.skipped)return '已标记不会';
   return ['right','partial','wrong'].includes(a.selfCheck)?(a.aiCheck?'AI 核对 · ':'自评 · ')+labels[a.selfCheck]:(canAsk()&&!q.material?'待核对 · 也可展开答案自行改判':'待核对 · 点「显示答案」对照要点');
 }
 function reference(q,a){
   if(!available(q)||a.flagged)return '';
   const canCheck=a.done&&a.first&&!a.skipped;
   const rubric=q.rubric||[];
   return `<div class="writtenKey"><h3>参考答案</h3><p>${rich(q.reference)}</p>
     ${rubric.length?'<h4>对照要点</h4>'+rubric.map((t,i)=>canCheck?
     '<label><input type="checkbox" data-point="'+i+'" '+(a.points?.[i]?'checked':'')+'><span>'+rich(t)+'</span></label>':'<p>'+rich(t)+'</p>').join(''):''}
     ${[q.reason,q.detail].filter(Boolean).map(t=>'<p>'+rich(t)+'</p>').join('')}
     <small>${safe(q.evidence)}</small>
     ${canCheck?'<div class="selfCheck" role="group" aria-label="本题自评"><small>自评</small>'+['right','partial','wrong'].map(k=>'<button data-rating="'+k+'" aria-pressed="'+(a.selfCheck===k)+'">'+labels[k]+'</button>').join('')+'</div>':''}
     </div>`;
 }
 function tools(q,a){
   if(!a.done||a.skipped||a.flagged||!available(q)||q.material)return '';
   const active=canAsk()&&!a.aiCheck;
   const help=active?'<button class="link" data-compare title="'+sendHint+'">AI 批改</button>':'';
   const field=active?'<div class="clarifyAnswer" '+(a.first?.text?'hidden':'')+'><textarea rows="2" maxlength="12000" aria-label="补充说明" placeholder="口述纸上的答案或补充说明，原作答不变"></textarea>'+speech()+'</div>':a.aiCheck?.extra?'<details><summary>补充作答</summary><p>'+safe(a.aiCheck.extra)+'</p></details>':'';
   return '<div class="practiceCheck">'+field+'<div class="answerCheck">'+help+'<span role="status">'+safe(a.aiCheck?.reply||'')+'</span></div></div>';
 }
 function question(q,i,a){
   const pending=!available(q);
   const showAnswer=!pending&&!a.flagged;
   const recap=a.done&&!a.flagged&&(a.skipped||['partial','wrong'].includes(a.selfCheck));
   return `<section class="question written" data-q="${i}" id="q-${q.id}"><div data-block="q-${q.id}">
     <div class="qsource">${i+1}.</div>
     <div class="qtext">${rich(q.stem)}</div></div>
     ${entry(a,i,false,q)}${tools(q,a)}<small class="writtenStatus" role="status">${summary(q,a)}</small>
     <small class="seen" ${a.peeked?'':'hidden'}>首次提交前已查看答案</small>
     ${showAnswer?Answers.markup(q.id,'<div data-block="answer-'+q.id+'">'+reference(q,a)+'</div>'+act('return:'+q.section,'回读对应段落　↗','link')):pending?'<p class="note">缺少参考答案或可核对的出处。可以保留作答，暂不评判、不排重练。</p>':''}
     <div class="writtenRecall">${recap?Recall.recap(book,q):''}</div>
     ${flagControl(a)}</section>`;
 }
 function changeAssessment(node,target,q,a){
   if(!available(q)||!a?.done||!a.first||a.flagged||a.skipped)return false;
   if(target.matches('[data-point]')){
     const i=Number(target.dataset.point);
     if(!Number.isInteger(i)||!q.rubric?.[i])return false;
     a.points??=q.rubric.map(()=>false);
     a.points[i]=target.checked;
   }else if(target.matches('[data-rating]')){
     if(!evaluate(q,a,target.dataset.rating))return false;
     const feedback=node.querySelector('.practiceCheck');
     if(feedback)feedback.outerHTML=tools(q,a);
     for(const b of node.querySelectorAll('[data-rating]'))b.setAttribute('aria-pressed',String(a.selfCheck===b.dataset.rating));
     const status=node.querySelector('.writtenStatus');
     if(status)status.textContent=summary(q,a);
   }else return false;
   return true;
 }
 async function grade(button,data,apply){
   if(!button?.isConnected||button.disabled)return;
   const output=button.parentElement.querySelector('[role=status]');
   button.disabled=true;output.textContent='正在核对…';
   try{
     const result=await Tutor.ask('written',data);
     if(!button.isConnected)return;
     const {reply,verdict}=result||{};
     if(!reply?.trim()||!['right','partial','wrong','uncertain'].includes(verdict))throw Error('没有收到完整的批改结果，可稍后重试。');
     if(!apply(verdict,reply)){output.textContent='作答或评定已更改，未采用本次结果。';return;}
     output.textContent=reply;button.hidden=verdict!=='uncertain';
   }catch(e){output.textContent=String(e.message||e);}
   finally{button.disabled=false;}
 }
 function compare(button,q,a,commit){
   if(!a?.done||a.flagged||!a.first||a.skipped||!available(q)||q.material)return;
   const original=a.first,prior=a.selfCheck;
   const field=button.closest('.practiceCheck').querySelector('textarea'),extra=field.value.trim();
   const text=[original.text,extra].filter(Boolean).join('\n');
   if(!text){field.focus();return;}
   return grade(button,{stem:q.stem,text,reference:q.reference,rubric:q.rubric||[]},(verdict,reply)=>{
     if(a.flagged||a.first!==original||a.selfCheck!==prior||extra!==field.value.trim())return false;
     if(verdict==='uncertain'){
       field.parentElement.hidden=false;field.focus({preventScroll:true});return true;
     }
     if(!evaluate(q,a,verdict))return false;
     a.aiCheck={verdict,reply,extra};
     const node=button.closest('.question,.retry');
     button.closest('.practiceCheck').outerHTML=tools(q,a);
     for(const b of node.querySelectorAll('[data-rating]'))b.setAttribute('aria-pressed',String(b.dataset.rating===verdict));
     node.querySelector('.writtenStatus').textContent=summary(q,a);
     commit();
     if(verdict==='right'&&!a.peeked)globalThis.LumaMotion?.celebrate?.(node.querySelector('.writtenStatus'),true);
     return true;
   });
 }
 return {firstChange,changeSummary,speech,tools,grade,canAsk,is,available,ready,submit,evaluate,entry,edit,summary,reference,question,changeAssessment,compare};
})();
if(typeof module!=='undefined')module.exports=Written;
