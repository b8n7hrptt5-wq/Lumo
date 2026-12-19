'use strict';
const Drafts=(()=>{
 // This cache belongs to one WebKit process only. Never serialize it into st,
 // backups, localStorage, or an AI request. No auto-eviction of paid results.
 const cache=new Map(),limit=500;
 let pending=null,refresh=null,release=null,observed=false;
 const levels=['基础','扩展'];
 const label=level=>level==='扩展'?'拔高':level;
 const heading=level=>'### 讲解 · '+label(level)+'（AI 辅助，已自行核对）';
 const levelOf=line=>line===heading('基础')?'基础':
   line===heading('扩展')||line==='### 讲解 · 扩展（AI 辅助，已自行核对）'?'扩展':null;
 const hasLevel=(s,level)=>!!s.after?.some(line=>levelOf(line)===level);
 // A generated explanation has one heading and pairs of text + quotation.
 // Never remove a neighbouring hand-written note or modify the source in place.
 function scan(lines=[],keep){
   const kept=[],other=[];
   for(let i=0;i<lines.length;){
     const title=lines[i++],level=levelOf(title);
     if(!level||level===keep){kept.push(title);continue;}
     let count=0;
     while(i+1<lines.length&&!levelOf(lines[i])&&/^原文依据　「[\s\S]*」$/.test(lines[i+1])){
       other.push(lines[i]);i+=2;count++;
     }
     if(!count)throw Error('另一版讲解的原文依据不完整，请先在编辑器核对该小节。');
   }
   return {kept,other};
 }
 function strip(book,level){
   if(!levels.includes(level))throw Error('请选择基础或拔高。');
   const result=copy(book);
   for(const s of result.sections)if(s.after){
     s.after=scan(s.after,level).kept.map(p=>levelOf(p)?heading(level):p);
   }
   return result;
 }
 function checkSource(book,level){
   for(const sec of book.sections)if(sec.after?.length)scan(sec.after,level);
 }
 const paragraphs=r=>r.paragraphs.map(p=>'<p>'+safe(p.text)+'</p><small>依据　「'+safe(p.quote)+'」</small>').join('');
 // A batch owns one immutable scope of text-only payloads. No paid request
 // starts from a render/restore hook. Recheck originals before sending or saving.
 let job=null,view=null;
 const locked=j=>!!j&&['checking','sample','running','stopping','saving'].includes(j.phase);
 const running=j=>!!j&&['sample','running','stopping'].includes(j.phase);
 const money=n=>'¥'+(n/1e6).toFixed(6).replace(/(\.\d{2}\d*?)0+$/,'$1');
 const reason=e=>String(e?.message||e);
 const copy=b=>JSON.parse(JSON.stringify(b));
 const styles={walk:'教材精讲',quick:'考前速查',compare:'易混点对照',steps:'推导步骤'};
 function blocked(book,s,depth){
   if(hasLevel(s,depth))return '已有这版讲解，可切换版本';
   if(s.table||s.model)return '含表格或互动模型，请单独选取可独立理解的文字';
   if(s.originalPage?.hasText===false)return '没有识别出正文，请对照原页补文字';
   if(s.body.some(p=>/【需对照原件】|〔原件(?:图形|公式)〕/.test(p)))return '请在原文预览里核对图文、公式或识别结果';
   if(s.body.some(p=>/例题|试题|解析[：:】]|答案/.test(p)))return '含题目或答案，请将讲解正文与练习分开';
   if(s.body.some(p=>p.startsWith('原件 · ')))return '原件出处说明，不是讲解正文';
   if(s.body.join('').length<12)return '可引用的文字太少，请补充完整段落';
   if(s.body.join('').length>7000||s.body.length>100)return '超过 7000 字或 100 段，请分节';
   return '请核对课程名称、小节标题和正文是否完整';
 }
 function promptField(value){
   return '<label class="lessonPrompt"><span>我对讲义的要求 <small>选填 · 最多 600 字</small></span>'+
     '<textarea data-lesson-prompt rows="3" maxlength="600" placeholder="例如，我刚开始学。先讲符号的含义，再用原文里的例子一步步推导。">'+safe(value||'')+'</textarea>'+
     '<small>仅用于这次生成，和所选正文一起发送。请勿填写隐私或密钥。</small></label>';
 }
 function progress(done,total,active){
   const ratio=Math.min(100,100*done/Math.max(1,total));
   const face=typeof mascot==='function'?mascot(2).replace('id="gaze"',''):'Lumo';
   return '<div class="lessonProgress '+(active?'inFlight':'')+'"><div class="lessonTrack" style="--completed:'+ratio+'%">'+
     '<span class="lessonMeter"></span><span class="lessonFace" aria-hidden="true">'+face+'</span></div>'+
     '<progress aria-label="讲义生成进度" value="'+done+'" max="'+Math.max(1,total)+'"></progress>'+
     '<span class="lessonCount">'+done+' / '+total+' 节已生成</span></div>';
 }
 function entry(book,s,depth,form,preferences){
   const doc=typeof book.documentID==='string'&&book.documentID.length<=96&&book.documentID||book.id;
   if(!levels.includes(depth)||!doc||book.source?.length>8192||book.subject.length>50||book.title.length>150||
      book.volume!=null&&(typeof book.volume!=='string'||book.volume.length>80)||
      s.table||s.model||s.title.length>240||s.body.length>100||hasLevel(s,depth)||
      s.body.some(p=>/【需对照原件】|例题|试题|解析[：:】]|答案|原件 · |〔原件(?:图形|公式)〕/.test(p)))return;
   const text=s.body.join('');
   if(text.length<12||text.length>7000)return;
   if(s.originalPage&&(s.originalPage.hasText===false||/仅[有含]?图|整页为图|图像页|扫描页|文字层|无可用正文|未提取|无可提取|没有可读|未识别|查看原页/.test(text)||
      !text.replace(/第\s*\d+\s*页/g,'').match(/[\p{L}\p{N}]/gu)?.length))return;
   const input={subject:book.subject,level:depth,unit:book.title,section:s.title,paragraphs:[...s.body]};
   if(Object.hasOwn(styles,form))input.teachingStyle=form;
   if(preferences?.text?.trim())input.lessonRequirements=preferences.text.trim();
   const cacheKey=level=>JSON.stringify([doc,book.source,book.volume||'',s.id,{...input,level}]);
   return {s,input,key:cacheKey(depth),peer:cacheKey(levels.find(k=>k!==depth))};
 }
 function append(s,r){
   if(!r||r.duplicate||hasLevel(s,r.level))return;
   const lines=[heading(r.level)];
   for(const p of r.paragraphs)lines.push(p.text,'原文依据　「'+p.quote+'」');
   s.after=[...(s.after||[]),...lines];
 }
 function remember(item,output){
   const {subject,unit,section,level}=item.input;
   if(output?.level&&output.level!==level)throw Error('返回的讲解版本不符，已停止。');
   const normalized=text=>text.join('').normalize('NFKC').replace(/[\s，。！、；：]/gu,'');
   const current=normalized(output.paragraphs.map(p=>p.text));
   const other=cache.get(item.peer);
   const peers=[other?.paragraphs.map(p=>p.text)];
   if(item.s?.after)peers.push(scan(item.s.after,level).other);
   const g=item.group,opposite=levels.find(k=>k!==level);
   const sameSection=g&&job?.steps.find(a=>a.group.source===g.source&&a.s.id===item.s.id&&a.input.level===opposite);
   if(sameSection)peers.push(cache.get(sameSection.key)?.paragraphs.map(p=>p.text));
   const sibling=g?.source?.versions?.[opposite]?.sections?.find(s=>s.id===item.s.id);
   if(sibling?.after)peers.push(scan(sibling.after,level).other);
   const duplicate=peers.some(lines=>lines?.length&&normalized(lines)===current);
   cache.set(item.key,{subject,unit,section,level,paragraphs:output.paragraphs,duplicate});
   if(duplicate)throw Error('本节与另一版讲解相同，已暂存供对照，不能按两个版本保存。');
 }
 function choose(j){return j.steps.filter(a=>j.selected.has(a.id));}
 const ready=a=>a.saved||cache.has(a.key);
 const remaining=j=>choose(j).filter(a=>!ready(a));
 const units=items=>new Set(items.map(a=>a.group.source)).size;
 const duplicate=a=>cache.get(a.key)?.duplicate;
 const dual=j=>j.depth==='both';
 const inLevel=(items,level)=>items.filter(a=>!level||a.input.level===level);
 const branches=(j,items)=>dual(j)?levels.filter(level=>inLevel(items,level).length):[null];
 const sampleBad=(j,level)=>inLevel(j.samples,level).some(duplicate);
 function resetConsent(j){
   j.confirmed=false;j.unitOK=false;j.paySample.clear();j.payBatch.clear();
 }
 function status(){
   if(!job)return null;
   const all=choose(job);
   return {phase:job.phase,running:running(job),title:job.title,done:all.filter(ready).length,
     total:all.length,units:units(all),error:job.error};
 }
 function update(j,phase,title,error=''){
   if(job!==j)return;
   Object.assign(j,{phase,title,error});
   if(view?.isConnected&&panel.open)renderBatch(j);
   if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('luma-drafts',{detail:status()}));
 }
 function begin(groups,actions){
   if(pending&&!running(job)){toast('请先等待本节讲义返回。');return;}
   if(job&&job.phase!=='saved'){open();return;}
   const j=job={form:actions.form,preferences:actions.preferences||{text:''},roots:groups,variants:new Map(),actions,steps:[],phase:'pick',title:'选择讲义范围',error:'',selected:new Set(),
     paySample:new Set(),payBatch:new Set(),
     mode:"section",unitOK:false,samples:[],accepted:new Set(),prices:new Map(),invalid:new Map(),left:null,cancel:false,confirmed:false};
   configure(j,'default');open();
 }
 function configure(j,depth){
   j.depth=depth;j.groups=[];j.steps=[];j.selected.clear();j.accepted.clear();
   j.prices.clear();j.samples=[];j.invalid.clear();resetConsent(j);
   const unique=new Set();
   for(const root of j.roots){
    const chosen=depth==='both'?levels:[depth==='basic'?'基础':depth==='high'?'扩展':root.level];
    if(!j.variants.has(root))j.variants.set(root,new Map());
    const variants=j.variants.get(root);
    for(const level of chosen){
     const existing=root.versions?.[level];
     if(!variants.has(level))variants.set(level,{...root,source:root,level,book:existing||root.book,previous:existing||root.previous});
     const g=variants.get(level);
     g.index=j.groups.length;g.items=[];g.skipped=[];j.groups.push(g);
     for(const sec of g.book.sections){
       const item=entry(g.book,sec,g.level,j.form,j.preferences);
       if(!item||unique.has(item.key)){g.skipped.push(sec.title+' · '+(item?'本批已包含相同内容':blocked(g.book,sec,g.level)));continue;}
       unique.add(item.key);
       Object.assign(item,{id:j.steps.length,group:g});
       j.steps.push(item);g.items.push(item);
     }
    }
   }
 }
 function verify(j,a){
   const g=a.group;
   if(!j.actions.current(g)||!g.book.sections.includes(a.s)||entry(g.book,a.s,g.level,j.form,j.preferences)?.key!==a.key)
     throw Error('《'+a.input.unit+'》的内容、版本或讲义深度已经变化。请结束这批，重新选择原文。');
   scan(a.s.after,g.level);
   const prior=g.source.versions?.[levels.find(k=>k!==g.level)]?.sections?.find(s=>s.id===a.s.id);
   if(prior?.after)scan(prior.after,g.level);
 }
 function stop(){
   const j=job;
   if(!j||!running(j)||j.cancel)return;
   j.cancel=true;
   update(j,'stopping','正在停止 · 已发出的这一节可能计费，返回后不再继续');
 }
 async function budget(j){
   const v=await host('aiStatus');
   if(!v?.enabled||!Number.isSafeInteger(v.chat)||!Number.isSafeInteger(v.chatUsed)||v.chat<=0||v.chatUsed<0||!Tutor.enabled('chat'))
     throw Error('请先启用 AI 服务 并设置答疑预算。现有草稿仍可核对。');
   j.left=Math.max(0,v.chat-v.chatUsed);
 }
 const totalCost=(j,items)=>items.reduce((n,x)=>n+(j.prices.get(x.id)||0),0);
 async function checkBatch(j){
   if(locked(j)||pending||j!==job)return;
   const jobs=choose(j),fresh=remaining(j);
   if(!jobs.length||jobs.length>limit||cache.size+fresh.length>limit)
     return update(j,'pick','选择讲义范围','请勾选小节，连同之前暂存的讲义最多 500 节。');
   j.cancel=false;resetConsent(j);j.confirmEnd=false;j.prices.clear();j.left=null;
   j.failed=null;j.invalid.clear();
   j.samples=branches(j,jobs).flatMap(level=>{
     const scope=inLevel(jobs,level);
     return j.mode==='unit'?scope.filter(a=>a.group===scope[0].group):scope.slice(0,1);
   });
   update(j,'checking','在本机核对原文与预算，尚未发送');
   try{
     for(const g of new Set(fresh.map(a=>a.group)))checkSource(g.book,g.level);
     for(const a of jobs){
       if(a.saved)continue;
       j.failed=a;verify(j,a);
       if(ready(a))continue;
       try{
         const estimate=await host('lessonEstimate',{content:JSON.stringify(a.input)});
         if(!Number.isSafeInteger(estimate)||estimate<=0)throw Error('无法核对本节预算，尚未发送。');
         j.prices.set(a.id,estimate);
       }catch(e){j.invalid.set(a.id,reason(e));}
     }
     j.failed=null;
     if(j.invalid.size){
       const [i,msg]=j.invalid.entries().next().value;
       return update(j,'pick','有 '+j.invalid.size+' 节未通过本机检查，尚未发送',label(j.steps[i].input.level)+' · '+j.steps[i].input.section+' · '+msg);
     }
     if(fresh.length)await budget(j);
     if(!fresh.length)update(j,'review','已有全部草稿，可直接核对');
     else if(j.samples.every(ready))update(j,'confirm','先核对已暂存的样课');
     else update(j,'ready','核对范围和预留金额');
   }catch(e){
     const label=j.failed?'《'+j.failed.input.unit+'》'+j.failed.input.section+' · ':'';
     update(j,'pick','选择讲义范围',label+reason(e));
   }
 }
 async function execute(j,sample,level){
   if(pending||j!==job)return;
   if(sample?j.phase!=='ready':j.phase!=='confirm'&&!(dual(j)&&j.phase==='ready'))return;
   if(dual(j)?!levels.includes(level):level!=null)return;
   if(!sample&&(!(dual(j)?j.payBatch.has(level):j.confirmed)||sampleBad(j,level)))return;
   if(sample&&j.mode==='unit'&&!(dual(j)?j.paySample.has(level):j.unitOK))return;
   if(!sample&&!inLevel(j.samples,level).every(ready))return update(j,'pick','样课已变更，请重新核对');
   const approved=inLevel(sample?j.samples.filter(a=>!ready(a)):remaining(j),level);
   if(!approved.length||approved.some(a=>!j.prices.has(a.id)))return;
   const phase=sample?'sample':'running';
   j.cancel=false;j.failed=null;resetConsent(j);
   update(j,phase,'核对剩余预算');
   try{
     await budget(j);
     if(totalCost(j,approved)>j.left)throw Error('剩余预算不足以覆盖本次预留，请减少小节或调整预算。');
     for(const a of approved){
       if(j.cancel)break;
       if(ready(a))continue;
       j.failed=a;verify(j,a);
       if(cache.size>=limit||!Tutor.enabled('chat'))throw Error('暂存已满或答疑服务已停用。');
       if(j.left<j.prices.get(a.id))throw Error('本月剩余预算不足，本节尚未发送。');
       pending=a.key;
       update(j,phase,(sample?'正在生成样课 · ':'正在生成 · ')+label(a.input.level)+' · '+a.input.unit+' / '+a.input.section);
       try{
         const output=await Tutor.ask('lesson',a.input);
         remember(a,output);
         j.failed=null;
       }finally{pending=null;}
       if(!j.cancel&&remaining(j).length)await budget(j);
     }
     if(!remaining(j).length)update(j,'review','生成完成，逐节核对后保存');
     else if(j.cancel)update(j,'paused','已停止，成功返回的草稿已暂存');
     else if(!j.samples.every(ready))update(j,'ready','这一版已暂存，另一版需要单独确认费用');
     else update(j,'confirm','核对样课后再继续');
   }catch(e){
     const a=j.failed;
     update(j,'paused','已暂停，未自动重试',(a?'《'+a.input.unit+'》'+label(a.input.level)+' · '+a.input.section+' · ':'')+reason(e));
   }finally{refresh?.();}
 }
 async function commitBatch(j){
   if(locked(j)||pending||!['review','paused','confirm','ready'].includes(j.phase))return;
   const selected=choose(j).filter(a=>j.accepted.has(a.id)&&!a.saved);
   if(!selected.length)return;
   const next=j.phase;
   update(j,'saving','正在保存已核对的讲义');
   try{
     const changes=new Map();
     for(const a of selected){
       verify(j,a);
       if(!cache.has(a.key)||duplicate(a)||cache.get(a.key).level!==a.input.level)throw Error('请重新核对这一版讲义。');
       const g=a.group;
       if(!changes.has(g))changes.set(g,strip(g.book,g.level));
       const draft=changes.get(g);
       append(draft.sections.find(s=>s.id===a.s.id),cache.get(a.key));
     }
     j.actions.validate([...changes]);
     for(const [g,draft] of changes){
       if(!j.actions.current(g))throw Error('课程已变化，未继续保存。');
       for(const item of selected)if(item.group===g)verify(j,item);
       const stored=await j.actions.save(g,draft);
       g.book=stored;g.previous=stored;
       for(const a of g.items){
         a.s=stored.sections.find(s=>s.id===a.s.id);
         if(j.accepted.has(a.id)&&selected.includes(a)){cache.get(a.key).stored=true;a.saved=true;j.accepted.delete(a.id);}
       }
     }
     const count=choose(j).filter(a=>a.saved).length;
     update(j,count===j.selected.size?'saved':next,'已保存 '+count+' 节。未勾选的草稿仍暂存在本次运行中。');
   }catch(e){update(j,next,'部分讲义未保存，已保存的版本保留',reason(e));}
 }
 function open(){
   if(!job||Exam.visible())return;
   show('<div id="draftBatch"></div>');
   panel.classList.add('studioPane');
   view=$('#draftBatch');
   view.onclick=e=>handleBatch(e);
   view.onchange=e=>changeBatch(e);
   view.oninput=e=>{
     if(e.target.dataset.lessonPrompt==null||job?.phase!=='pick')return;
     job.preferences.text=e.target.value;
     job.invalid.clear();job.prices.clear();resetConsent(job);
     for(const a of job.steps){
       const current=entry(a.group.book,a.s,a.group.level,job.form,job.preferences);
       if(current)Object.assign(a,current);
     }
     syncChecks(job);
   };
   update(job,job.phase,job.title,job.error);
 }
 function handleBatch(e){
   const j=job,button=e.target.closest('[data-batch]');
   if(!j||!button||button.disabled)return;
   const op=button.dataset.batch;
   if(op==='stop')return stop();
   if(op==='close'){panel.close();return;}
   if(locked(j)||pending)return;
   if(op==='back'){if(j.phase==='pick'&&!choose(j).some(ready)){job=null;view=null;window.dispatchEvent(new CustomEvent('luma-drafts',{detail:null}));}return j.actions.back();}
   if(op==='leave'){
     if(!j.confirmEnd&&choose(j).some(a=>ready(a)&&!a.saved)){
       j.confirmEnd=true;return update(j,j.phase,'结束批次后保留暂存。未导入的资料需重新选择。');
     }
     job=null;view=null;
     window.dispatchEvent(new CustomEvent('luma-drafts',{detail:null}));
     j.actions.back();return;
   }
   j.confirmEnd=false;
   if((op==='all'||op==='none')&&j.phase==='pick'){
     j.selected.clear();
     if(op==='all')for(const a of j.steps)if(!a.saved&&!j.invalid.has(a.id))j.selected.add(a.id);
     for(const box of view.querySelectorAll('[data-sectionpick]'))box.checked=j.selected.has(+box.dataset.sectionpick);
     syncChecks(j);return;
   }
   if(op==='approve'&&j.phase==='review'){
     const checks=view.querySelectorAll('[data-checkdraft]');
     const yes=Array.from(checks).some(el=>!el.checked);
     for(const el of checks){el.checked=yes;if(yes)j.accepted.add(+el.dataset.checkdraft);else j.accepted.delete(+el.dataset.checkdraft);}
     syncChecks(j);return;
   }
   if(op==='exclude' &&j.phase==='pick'){
     for(const id of j.invalid.keys())j.selected.delete(id);
     j.invalid.clear();return update(j,'pick','已取消勾选未通过的内容，尚未发送。');
   }
   if(op==='pick'){
     for(const a of j.steps)if(a.saved)j.selected.delete(a.id);
     j.confirmed=false;j.accepted.clear();
     return update(j,'pick','选择讲义范围');
   }
   if(op==='check'){
     if(!j.selected.size){
       const first=view.querySelector('[data-unitpick]:not(:disabled)');
       first?.focus();first?.scrollIntoView({block:'center'});
       return;
     }
     return checkBatch(j);
   }
   if(op==='sample'||op==='run'){
     const level=levels.find(k=>label(k)===button.dataset.level);
     return execute(j,op==='sample',level);
   }
   if(op==='save')return commitBatch(j);
 }
 function selectionStats(j){
   const all=choose(j),missing=remaining(j);
   return units(all)+' 个单元 · '+all.length+' 节，已有 '+(all.length-missing.length)+' 节，待生成 '+missing.length+' 节';
 }
 function syncChecks(j){
   const count=j.accepted.size;
   const saveButton=view.querySelector('[data-batch=save]');
   if(saveButton){
     saveButton.textContent='保存已核对的 '+count+' 节';
     saveButton.disabled=!count;
   }
   const sampleButton=view.querySelector('[data-batch=sample]');
   if(sampleButton&&!dual(j))sampleButton.disabled=j.mode==='unit'&&!j.unitOK||totalCost(j,j.samples.filter(a=>!ready(a)))>j.left;
   const batchButton=view.querySelector('[data-batch=run]');
   if(batchButton&&!dual(j))batchButton.disabled=!j.confirmed||sampleBad(j)||totalCost(j,remaining(j))>j.left;
   if(dual(j))for(const button of view.querySelectorAll('[data-batch][data-level]')){
     const level=levels.find(k=>label(k)===button.dataset.level);
     const sample=button.dataset.batch==='sample';
     const fresh=inLevel(sample?j.samples.filter(a=>!ready(a)):remaining(j),level);
     const consent=sample?j.mode!=='unit'||j.paySample.has(level):j.payBatch.has(level)&&!sampleBad(j,level);
     button.disabled=!consent||!fresh.length||totalCost(j,fresh)>j.left;
   }
   if(j.phase!=='pick')return;
   const check=view.querySelector('[data-batch=check]');
   const counter=view.querySelector('.selectCount');if(counter)counter.textContent=selectionStats(j);
   if(check){
     check.disabled=!j.steps.length;
     check.textContent=!j.steps.length?'暂无可生成的小节':!j.selected.size?'请先选择小节':'检查范围和费用';
   }
   view.querySelector('.scopeCount').textContent=selectionStats(j);
   for(const box of view.querySelectorAll('[data-unitpick]')){
     const a=j.groups[+box.dataset.unitpick].items.filter(x=>!x.saved);
     const n=a.filter(x=>j.selected.has(x.id)).length;
     box.checked=!!n&&n===a.length;box.indeterminate=n>0&&n<a.length;
   }
 }
 function changeBatch(e){
   const j=job,el=e.target;
   if(!j||locked(j))return;
   const mark=a=>{if(a&&!a.saved)el.checked?j.selected.add(a.id):j.selected.delete(a.id);};
   const level=levels.find(k=>label(k)===el.dataset.level);
   if(j.phase==='pick'&&el.dataset.lectureStyle!=null&&Object.hasOwn(styles,el.value)){
     const ids=new Set(choose(j).map(a=>a.id));j.form=el.value;j.actions.rememberForm?.(j.form);configure(j,j.depth);
     for(const a of j.steps)if(ids.has(a.id))j.selected.add(a.id);
     return update(j,'pick','已切换到'+styles[j.form]);
   }else if(j.phase==='pick'&&el.dataset.depthmode!=null){
     if(j.depth===el.value||!['default','basic','high','both'].includes(el.value))return;
     configure(j,el.value);
     return update(j,'pick','请勾选本次需要的版本和小节');
   }else if(j.phase==='pick'&&el.dataset.samplemode!=null){
     j.mode=el.value==='unit'?'unit':'section';
   }else if(j.phase==='ready'&&el.dataset.unitok!=null){
     if(dual(j)&&level)el.checked?j.paySample.add(level):j.paySample.delete(level);
     else if(!dual(j))j.unitOK=el.checked;
   }else if(j.phase==='pick'&&el.dataset.unitpick!=null){
     const group=j.groups[+el.dataset.unitpick];
     group.items.forEach(mark);
     for(const checkbox of el.closest('.batchUnit').querySelectorAll('[data-sectionpick]'))checkbox.checked=el.checked;
   }else if(j.phase==='pick'&&el.dataset.sectionpick!=null)mark(j.steps[+el.dataset.sectionpick]);
   else if(el.dataset.checkdraft!=null){
     const a=j.steps[+el.dataset.checkdraft];
     if(!a||a.saved||!j.selected.has(a.id)||!ready(a)||duplicate(a))return;
     if(el.checked)j.accepted.add(a.id);else j.accepted.delete(a.id);
   }else if(el.dataset.sampleok!=null&&(j.phase==='confirm'||dual(j)&&j.phase==='ready')){
     if(dual(j)&&level)el.checked?j.payBatch.add(level):j.payBatch.delete(level);
     else if(!dual(j))j.confirmed=el.checked;
   }
   syncChecks(j);
 }
 const button=(op,label,css='link',disabled=false)=>'<button class="'+css+'" data-batch="'+op+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
 function pickList(j){
   return j.groups.map(g=>{
     const list=g.items.filter(a=>!a.saved);
     const id=String(g.index),b=g.book;
     const names=list.map(a=>'<label><input type="checkbox" data-sectionpick="'+a.id+'" '+(j.selected.has(a.id)?'checked':'')+'>'+safe(a.input.section)+(ready(a)?' · 已暂存':'')+(j.invalid.has(a.id)?'<small class="bad">'+safe(j.invalid.get(a.id))+'</small>':'')+'</label>').join('');
     return '<div class="batchUnit"><label><input type="checkbox" data-unitpick="'+id+'" '+(!list.length?'disabled':'')+'>'+
       '<span>'+safe(b.subject)+' · '+safe(b.title)+'<small>'+safe(label(g.level))+' · 可选 '+list.length+' / '+b.sections.length+' 节</small></span></label>'+
       (list.length?'<details '+(j.groups.length===1||list.some(a=>j.invalid.has(a.id))?'open':'')+'><summary>选择小节</summary>'+names+'</details>':'')+g.skipped.map(msg=>'<small class="unavailable">'+safe(msg)+'</small>').join('')+'</div>';
   }).join('');
 }
 function lesson(a,first=false){
   const r=cache.get(a.key);
   if(!r||a.saved&&!first)return '';
   const title=safe(a.input.subject+' · '+a.input.unit+' / '+a.input.section+' · '+label(r.level));
   const original=a.input.paragraphs.map(p=>'<p>'+safe(p)+'</p>').join('');
   return '<details class="batchResult" '+(first?'open':'')+'><summary>'+title+'</summary>'+
     '<details><summary>对照本节原文</summary>'+original+'</details>'+
     '<div class="draftResult">'+paragraphs(r)+'</div>'+
     (a.saved?'<small>已核对并保存</small>':r.duplicate?'<p class="bad">与另一版讲解相同，保留对照，不能重复保存。</p>':'<label><input type="checkbox" data-checkdraft="'+a.id+'" '+(job.accepted.has(a.id)?'checked':'')+'>已逐段核对，同意加入'+label(r.level)+'版</label>')+'</details>';
 }
 function pricesBySection(j,g){
   const rows=[];
   for(const a of g.items){
     if(!j.selected.has(a.id))continue;
     const amount=j.prices.get(a.id);
     const price=a.saved?'已保存':ready(a)?'已暂存':amount?money(amount):'待检查';
     if(rows.at(-1)?.price!==price)rows.push({price,titles:[]});
     rows.at(-1).titles.push(safe(a.input.section));
   }
   return rows.map(({price,titles})=>'<small>'+titles.join('、')+'　'+
     (titles.length>1&&price.startsWith('¥')?'每节 ':'')+price+'</small>').join('');
 }
 function renderBatch(j){
   const s=status(),all=choose(j),fresh=remaining(j),phase=j.phase;
   const pick=phase==='pick',busy=locked(j),confirm=phase==='confirm';
   const footer=[],parts=[];
   const unitTitles=j.groups.filter(g=>g.items.some(a=>j.selected.has(a.id))).map(g=>
     '<li>'+safe(g.book.subject+' · '+g.book.title+' · '+label(g.level))+pricesBySection(j,g)+'</li>').join('');
   const privacy='<small>AI 服务 只会收到所选小节的科目、单元、小节名、讲义形式、自定义要求、深度和正文。图片、表格和练习不会上传。先核对样课，再决定是否生成其余内容。</small>';
   parts.push('<h2>分批生成讲义</h2><p role="status">'+safe(s.title)+'</p>');
   if(j.error)parts.push('<p class="bad" role="alert">'+safe(j.error)+'</p>');
   if(phase!=='pick' && all.length)parts.push(progress(s.done,s.total,busy));
   if(pick){
     parts.push(promptField(j.preferences.text));
     parts.push('<div class="bar batchBar">'+button('all','全选可生成的内容')+button('none','取消全选')+'<small class="selectCount"></small></div>',
       '<div class="bar"><label>讲义形式　<select data-lecture-style>'+Object.entries(styles).map(([k,v])=>'<option value="'+k+'" '+(k===j.form?'selected':'')+'>'+v+'</option>').join('')+'</select></label></div>',privacy,
       '<div class="bar"><label>本次版本　<select data-depthmode>'+
       [['default','按科目设置（每科一版）'],['basic','只生成基础'],['high','只生成拔高'],['both','基础和拔高（分别确认费用）']].map(([id,title])=>
         '<option value="'+id+'" '+(id===j.depth?'selected':'')+'>'+title+'</option>').join('')+'</select></label></div>',
       '<small>基础讲清原文和步骤，拔高再深入一层。切换版本需要重新勾选，不改科目设置。'+(dual(j)?'同一节选两版会分别计费。':'')+'</small>',
       '<div class="bar"><label>样课范围　<select data-samplemode><option value="section">第一节完整样课</option><option value="unit" '+(j.mode==='unit'?'selected':'')+'>首个单元的全部勾选小节</option></select></label></div>',
       '<p class="dim">'+(dual(j)?'每版独立选取首个勾选单元的样课。':'样课取自目录中首个勾选的单元。')+'含互动模型、表格、题目、原件待核提示或已加入同档讲解的小节跳过。</p>',
       j.invalid.size?button('exclude','取消勾选未通过的小节'):'',pickList(j));
     footer.push('<small class="scopeCount"></small>',button('check','检查范围和费用','primary'));
   }else{
     parts.push('<p class="scopeCount">'+selectionStats(j)+'</p>');
     if(!busy&&unitTitles)parts.push('<details '+(phase==='ready'||confirm?'open':'')+'><summary>本批范围</summary><ul>'+unitTitles+'</ul></details>');
     if(busy){
       if(s.running)footer.push(button('stop',phase==='stopping'?'正在停止':'停止后续请求','link',phase==='stopping'));
       footer.push(button('close',phase==='checking'?'收起检查':'收起进度'));
     }
     if(phase==='ready'||confirm){
       const cost=totalCost(j,fresh);
       parts.push(privacy,'<p>答疑预算本月剩余 '+money(j.left)+'。待生成 '+fresh.length+' 节，合计最多预留 '+money(cost)+'。</p>'+
         '<small>每节每版单独请求，按返回用量估算。请求中断或校验失败仍可能计费，实际以服务商账单为准。</small>');
       if(dual(j)){
         for(const level of branches(j,all)){
           const title=label(level),samples=inLevel(j.samples,level);
           const needed=inLevel(fresh,level),newSamples=samples.filter(a=>!ready(a));
           const reserve=totalCost(j,newSamples),rest=totalCost(j,needed);
           const attr=' data-level="'+title+'" ';
           parts.push('<h3>'+title+'版 · 样课</h3><p>'+samples.map(a=>safe(a.input.unit+' / '+a.input.section)).join('、')+'</p>',
             samples.filter(ready).map(a=>lesson(a,true)).join(''));
           if(newSamples.length){
             parts.push('<p>这版待生成 '+needed.length+' 节，合计预留 '+money(rest)+'。本次只发送 '+newSamples.length+' 节样课，最多预留 '+money(reserve)+'。</p>');
             if(j.mode==='unit')parts.push('<label class="batchConsent"><input type="checkbox" data-unitok'+attr+(j.paySample.has(level)?'checked':'')+'>同意按上述范围和费用生成'+title+'样课，关闭编辑后继续。</label>');
             parts.push('<div class="bar"><button data-batch="sample"'+attr+(reserve>j.left||j.mode==='unit'?'disabled':'')+'>付费生成'+title+'样课 · '+money(reserve)+'</button></div>');
           }else if(needed.length&&!sampleBad(j,level)){
             parts.push('<label class="batchConsent"><input type="checkbox" data-sampleok'+attr+(j.payBatch.has(level)?'checked':'')+'>已核对'+title+'样课和范围，允许生成本版剩余 '+needed.length+' 节，最多预留 '+money(rest)+'。关闭编辑后继续，随时可停止。</label>',
               '<div class="bar"><button data-batch="run"'+attr+'disabled>付费生成'+title+'剩余 '+needed.length+' 节 · '+money(rest)+'</button></div>');
           }
         }
       }else if(phase==='ready'){
         const sample=j.samples[0].input,needed=j.samples.filter(a=>!ready(a)),reserve=totalCost(j,needed);
         parts.push('<h3>'+safe(label(sample.level))+'样课 · '+safe(sample.unit)+' · '+j.samples.length+' 节</h3>',
           '<p>'+j.samples.map(a=>safe(a.input.section)+(ready(a)?'（已暂存）':'')).join('、')+'</p>',
           '<p>本次仅发送 '+needed.length+' 节，最多预留 '+money(reserve)+'。样课完成后自动停下。</p>');
         if(j.mode==='unit')parts.push('<label class="batchConsent"><input type="checkbox" data-unitok>确认首个单元的范围与预留金额，允许关闭编辑后继续生成这批样课。</label>');
         footer.push(button('sample',j.mode==='unit'?'付费生成 '+needed.length+' 节样课':'付费生成一节样课','primary',reserve>j.left));
       }else{
         parts.push('<h3>样课 · 逐节核对讲解深度和依据</h3>',j.samples.map(a=>lesson(a,true)).join(''),
           '<label class="batchConsent"><input type="checkbox" data-sampleok '+(j.confirmed?'checked':'')+'>我已核对样课和本批范围，同意继续生成剩余 '+fresh.length+' 节。关闭编辑后继续，随时可停止。</label>');
         footer.push(button('run','付费生成剩余 '+fresh.length+' 节','primary',true));
       }
       if(cost>j.left)parts.push('<p class="bad">预算不足以覆盖整批预留，请减少节数或调整预算。</p>');
     }
     if(['review','paused','confirm'].includes(phase)||dual(j)&&phase==='ready'){
       const drafts=all.filter(a=>ready(a)&&!a.saved);
       const list=drafts.filter(a=>!(confirm||phase==='ready')||!j.samples.includes(a));
       if(list.length)parts.push('<h3>已生成 · 待核对</h3>',list.map(a=>lesson(a,j.samples.includes(a))).join(''));
       if(drafts.some(a=>!duplicate(a))){
         parts.push('<small>只保存已勾选的讲解。已有课程另存新版，原版与原进度保留。新资料会把对应单元整份导入。未保存的草稿在退出应用或重载时清空。</small>');
         if(phase==='review'&&drafts.length>1)footer.push(button('approve','已核对全部 · 全选或取消'));
         footer.push(button('save','保存已核对的讲义','primary',true));
       }
       if(phase==='paused'&&fresh.length)footer.push(button('check','重新检查剩余范围和费用'));
     }
   }
   if(!busy){
     if(!pick&&phase!=='saved')footer.push(button('pick','重选范围'));
     if(phase!=='saved')footer.push(button('back','返回'));
     footer.push(button('leave',j.confirmEnd?'确认结束':phase==='saved'?'完成':'结束批次'));
   }
   parts.push('<p class="dim">退出应用或重新加载会结束批次并清空未保存的内容。</p><div class="foot">'+footer.join('')+'</div>');
   view.innerHTML=parts.join('');
   if(j.phase!==view.dataset?.previousPhase||j.error){
     if(view.dataset)view.dataset.previousPhase=j.phase;
     if(panel.scrollTop)panel.scrollTop=0;
     if(view.parentElement?.scrollTop)view.parentElement.scrollTop=0;
   }
   syncChecks(j);
 }
 function mount(root,book,level,changed,form,preferences={text:''}){
   release?.();
   if(!observed){
     observed=true;
     panel.addEventListener?.('close',()=>{
       if(!panel.open){release?.();release=refresh=null;}
     });
   }
   const target=root.querySelector('#generator');
   const block=document.createElement('div');
   target.replaceChildren(block);
   let running=false,stop=false,confirm=false,displayed=[],others=[],queue=[],snapshot='';
   const skipped=new Map();
   const alive=()=>refresh===draw&&root.isConnected&&panel.open&&target.firstChild===block;
   const collect=()=>book.sections.map(s=>entry(book,s,level(),form,preferences)).filter(Boolean);
   function draw(status=''){
     if(!alive())return;
     if(job&&job.phase!=='saved'){
       block.innerHTML='<h3>生成讲义</h3><p>当前有一批讲义待处理。请先核对或结束这批，再从此处另行生成。</p><button class="link" data-run="view">查看批次</button>';
       return;
     }
     const items=collect(),keys=new Set(items.map(x=>x.key));
     snapshot=[...keys];
     displayed=items.filter(x=>cache.has(x.key));
     others=[...cache.keys()].filter(key=>!keys.has(key));
     const next=items.filter(x=>!cache.has(x.key)&&!skipped.has(x.key));
     const first=next[0],sample=displayed.some(a=>!duplicate(a));
     queue=displayed.some(duplicate)?[]:next.slice(0,sample?Math.max(0,limit-cache.size):cache.size<limit?1:0);
     const waiting=!!pending&&!running,canAsk=Tutor.enabled('chat');
     const errors=items.filter(x=>skipped.has(x.key));
     const readOnly=running||waiting;
     block.innerHTML='<h3>生成讲义</h3>'+
       (items.length&&(running||displayed.length||errors.length)?progress(displayed.length,items.length,running):'')+
       '<p role="status">'+safe(status)+'</p>'+
       '<small>仅发送小节的科目、单元名、标题、正文、讲义形式、自定义要求和深度给 AI 服务，使用答疑预算。表格、图形、例题及缺件跳过。本机逐条校验引文，推理需要你复核。</small>'+
       '<p class="draftHint">在这里逐节生成，切换单元或关闭编辑会停止后续请求。如需在后台继续，请在课程设置里点「分批生成讲义」。退出应用或重新加载后，未保存的草稿会清除。</p>'+
       (displayed.length?'<strong>当前深度 · '+safe(label(level()))+' · 已暂存 '+displayed.length+' 节</strong>':'')+
       displayed.map(({s,key},i)=>{
         const r=cache.get(key);
         return '<div class="draftResult"><strong>'+safe(s.title)+' · '+safe(label(r.level))+' · 待核草稿</strong>'+
           (r.duplicate?'<p class="bad">与另一版讲解相同，不能重复加入。舍弃这节后可继续。</p>':'')+
           paragraphs(r)+(!readOnly?'<button class="link" data-reject="'+i+'">舍弃这节</button>':'')+'</div>';
       }).join('')+
       errors.map(({s,key})=>'<p class="bad">'+safe(s.title)+'　'+safe(skipped.get(key))+'</p>').join('')+
       (!canAsk?'<small>添加新稿需要启用 AI 服务 并分配答疑预算。已有草稿可直接核对。</small>':'')+
       (waiting?'<p>上一节仍在生成。收到后会暂存，不会自动发送下一节。</p>':'')+
       (!readOnly&&canAsk&&queue.length?'<p>'+(sample?'还可生成 '+queue.length+' 节':'样稿 · '+safe(first.s.title))+'　<small>'+safe(label(level()))+' · 最多 '+queue.length+' 次调用</small></p>':'')+
       (!readOnly&&next.length&&cache.size>=limit?'<p>暂存已满，请先核对并清理旧稿。</p>':'')+
       (!items.length?'<p>暂时没有可直接生成的小节。</p>'+book.sections.map(s=>'<small>'+safe(s.title+' · '+blocked(book,s,level()))+'</small>').join(''):'')+
       '<div class="bar">'+
       (running?'<button data-run="stop">停止后续请求</button>':waiting?'':(
         (canAsk&&queue.length?'<button data-run="start">'+(sample?'确认样稿，付费生成后续小节':'付费生成一节样稿')+'</button>':'')+
         (sample?'<button data-run="apply">核对无误，加入正文</button>':'')+
         (errors.length?'<button class="link" data-run="reset">重新检查未完成项</button>':'')))+
       '</div>'+
       (others.length?'<details class="draftArchive"><summary>查看其他暂存稿（'+others.length+'）</summary><small>仅供查看。回到相同课程、原文和深度后才能采用。</small><div class="entries"></div></details>':'')+
       (!readOnly&&cache.size?'<div class="bar">'+(confirm?
         '<span>清除全部 '+cache.size+' 份暂存？正文不变。</span><button class="link" data-run="clearAll">确认清除</button><button class="link" data-run="cancelClear">取消</button>':
         '<button class="link" data-run="clear">清除全部暂存（'+cache.size+'）</button>')+'</div>':'');
     const archive=block.querySelector('.draftArchive');
     if(archive)archive.ontoggle=()=>{
       if(!archive.open||!archive.isConnected)return;
       archive.querySelector('.entries').innerHTML=others.map((k,i)=>{
         const r=cache.get(k);if(!r)return '';
         return '<details><summary>'+safe([r.subject,r.unit,r.section,label(r.level)].join(' · '))+'</summary>'+
           paragraphs(r)+(!readOnly?'<button class="link" data-other="'+i+'">清除此稿</button>':'')+'</details>';
       }).join('');
     };
   }
   function lock(value){
     running=value;
     for(const el of root.querySelectorAll('input,textarea,select,[data-do]'))if(el.id!=='draftUnit')el.disabled=value;
   }
   block.onclick=async e=>{
     const op=e.target.closest('[data-run]')?.dataset.run;
     if(op==='view'){open();return;}
     if(job&&job.phase!=='saved')return;
     if(op==='stop'){stop=true;draw('当前请求可能已计费，返回后停止。');return;}
     if(running||pending||!alive())return;
     const reject=e.target.closest('[data-reject]')?.dataset.reject;
     const other=e.target.closest('[data-other]')?.dataset.other;
     if(!op&&reject==null&&other==null)return;
     const current=collect();
     if(snapshot.length!==current.length||current.some((x,i)=>snapshot[i]!==x.key)){
       confirm=false;draw('内容或深度已变化。请核对当前小节后再操作。');return;
     }
     const confirmed=confirm;
     confirm=op==='clear';
     if(reject!=null||other!=null){
       const key=reject!=null?displayed[+reject]?.key:others[+other];
       cache.delete(key);
       if(reject!=null)skipped.set(key,'已舍弃，后续生成会跳过这节。');
       draw();return;
     }
     if(op==='clear'||op==='cancelClear'){draw();return;}
     if(op==='clearAll'&&confirmed){cache.clear();draw('已清除全部暂存。');return;}
     if(op==='reset'){skipped.clear();draw('已重新检查，尚未发起请求。');return;}
     if(op==='start'){
       const approved=queue.slice();
       if(!approved.length||!Tutor.enabled('chat'))return;
       try{checkSource(book,level());}catch(e){draw(reason(e));return;}
       stop=false;lock(true);
       let failure='';
       for(const [i,item] of approved.entries()){
         const {s,input,key}=item;
         if(!alive()||stop||!Tutor.enabled('chat')||cache.size>=limit||key!==entry(book,s,level(),form,preferences)?.key)break;
         if(cache.has(key))continue;
         pending=key;
         draw('正在生成 '+(i+1)+' / '+approved.length+'　'+s.title);
         try{
           const output=await Tutor.ask('lesson',input);
           // Keep the result even if the editor closed while this request was billed.
           remember(item,output);
         }catch(e){failure=reason(e);skipped.set(key,failure);break;}
         finally{pending=null;if(refresh!==draw)refresh?.('上一项请求已结束，未自动继续。');}
       }
       if(!alive())return;
       lock(false);
       draw(failure?'这次没有完成。请核对下方原因，再决定是否重试。':stop?'已停止后续请求。':'逐段对照原文后再加入。');
       block.querySelector('.bad, [role=status]')?.scrollIntoView?.({block:'nearest'});return;
     }
     if(op==='apply'&&displayed.some(a=>!duplicate(a))){
       const before=copy(book);
       let clean;
       try{clean=strip(book,level());}catch(e){draw(reason(e));return;}
       for(const [i,s] of book.sections.entries())if(s.after)s.after=clean.sections[i].after;
       for(const {s,key} of displayed){
         const r=cache.get(key);
         if(r?.level===level())append(s,r);
       }
       changed(before);toast('已加入补充说明，可修改。保存后生效。');
     }
   };
   release=()=>{if(running){stop=true;lock(false);}};
   refresh=draw;
   const prompt=root.querySelector('[data-lesson-prompt]');
   if(prompt)prompt.oninput=()=>{
     if(running||!alive())return;
     preferences.text=prompt.value;confirm=false;skipped.clear();draw();
   };
   const edit=root.querySelector('#manuscript');
   if(edit){
     const changed=()=>{if(alive()&&!running){confirm=false;skipped.clear();draw();}};
     edit.oninput=()=>queueMicrotask(changed);
     edit.onchange=e=>{if(!e||e.target.tagName==='SELECT')changed();};
   }
   draw();
 }
 function didSave(book){
   for(const s of book.sections){
     if(!s.after?.length)continue;
     for(const level of ['基础','扩展'])for(const form of [undefined,...Object.keys(styles)]){
       const r=cache.get(entry(book,{...s,after:[]},level,form)?.key);
       if(r&&hasLevel(s,level)&&r.paragraphs.every(p=>s.after.includes(p.text)&&s.after.includes('原文依据　「'+p.quote+'」')))r.stored=true;
     }
   }
 }
 function prepareExit(){
   const active=!!pending||running(job);
   if(active){stop();release?.();}
   const count=[...cache.values()].filter(d=>!d.stored).length;
   const lines=[];
   if(active)lines.push('已停止后续生成。已发出的请求可能计费，退出后无法接收结果。');
   if(job?.phase==='saving')lines.push('正在写入课程，建议等保存完成后再退出。');
   if(count)lines.push('还有 '+count+' 节讲义暂存在本次运行中。退出将丢弃这些草稿，已保存的课程不会受影响。');
   return lines.join('\\n');
 }
 return {promptField,mount,begin,open,status,stop,prepareExit,didSave,strip};
})();
