'use strict';
// All hosts pass plain course text. Keep a frozen paper with each attempt, independent of the catalogue.
globalThis.PracticeRoom=(()=>{
 const e=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const btn=(op,label,cls='')=>'<button type="button" class="'+cls+'" data-room="'+op+'">'+e(label)+'</button>';
 const clock=ms=>[Math.floor(Math.ceil(ms/1000)/60),Math.ceil(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':');
 const fmt=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
 const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
 const formats={choice:'选择题',blank:'填空题',short:'问答题',experiment:'实验题'};
 function category(q){
   if(q.options?.length)return 'choice';
   const declared=q.subtype||q.type;
   for(const k of ['blank','short','experiment'])if([k,formats[k]].includes(declared))return k;
   if(/实验|试剂|试管|计数点|滴加|检验溶液|怎样检验|如何检验|探究|对照组|控制变量|显微镜/.test(q.stem))return 'experiment';
   return /_{2,}|＿{2,}|填空|填入|横线上|填在|补全|（\s*）/.test(q.stem)?'blank':'short';
 }
 // Local cloze adaptations retain one intact sentence and the source section.
 function cloze(topics){
   const out=[];
   for(const t of topics){
     for(const line of (t.text||'').split(/[\n。！？]/)){
       const m=line.match(/\*\*([\p{Script=Han}]{2,10})\*\*/u);
       if(!m||!line.slice(0,m.index).trim()||/^(这时|这叫|这就|它|此时|上述)|推导|如下|例题/.test(line.trim())||line.length<16||line.length>145||/[\$#]|例题|答案|解析|易错|重点|提示|示例/.test(line)||line.split(m[1]).length!==2)continue;
       const stem=line.replace(m[0],'________').replace(/\*\*/g,'').trim();
       if(stem.replace(/[_，、： ]/g,'').length<10)continue;
       out.push({topic:t.id,subject:t.subject,unit:t.unit,title:t.title,source:'讲义改编 · '+t.title,
         stem:stem+'。',options:[],key:null,subtype:'blank',adapted:true,verified:false,
         detail:'原文用词　'+m[1]+'\n'+line.replace(/\*\*/g,'')+'。'});
       break;
     }
   }
   return out;
 }
 function mix(rows,limit,counts){
   const pools={choice:[],blank:[],short:[],experiment:[]},seen=new Set();
   for(const q of rows){
     const key=JSON.stringify([q.subject,q.stem.trim(),q.options]);
     if(!seen.has(key)){pools[category(q)].push(q);seen.add(key)}
   }
   const kinds=Object.keys(pools),sizes=kinds.map(k=>pools[k].length);
   const take=counts?counts.slice():[0,0,0,0];
   if(!counts)for(let i=0,left=limit;left>0&&i<limit;i++){
     for(let j=0;j<4&&left;j++)if(take[j]<sizes[j]){take[j]++;left--}
   }
   return {sizes,take,items:kinds.flatMap((k,i)=>pools[k].slice(0,take[i]))};
 }
 function collect(topics){
   const bank=[];
   for(const [i,t] of topics.entries())for(const q of t.items||[]){
     if(q?.sealed||q?.quarantine||q?.simulation||q?.flagged||typeof q?.stem!=='string'||!q.stem.trim()||q.material||q.image||q.figure)continue;
     const written=q.kind==='written',options=written?[]:q.options;
     if(!written&&(!Array.isArray(options)||options.length<2||options.some(s=>typeof s!=='string'||!s.trim())))continue;
     const key=Number.isInteger(q.key)&&q.key>=0&&q.key<options.length?q.key:null;
     bank.push({topic:t.id,subject:t.subject,unit:t.unit,title:t.title,stem:q.stem,options,key,subtype:category(q),
       detail:[q.reference,...(Array.isArray(q.rubric)?q.rubric:[]),q.reason,q.detail,q.evidence].filter(Boolean).join('\n'),source:q.source||t.source||'未标明出处',
       verified:key!=null&&q.verified===true&&typeof q.evidence==='string'&&!!q.evidence.trim()&&typeof q.source==='string'&&!!q.source.trim()&&!q.disputed&&!q.aiSuggested,weak:!!q.weak});
   }
   return bank;
 }
 function parse(text){
   if(!text)return {attempts:[],links:[],doubts:[],sheets:[]};
   const s=JSON.parse(text),seen=new Set();
   const check=ok=>{if(!ok)throw Error('本机专题记录不完整。未覆盖原记录，请从备份恢复。')};
   for(const name of ['attempts','links','doubts','sheets']){
     check(Array.isArray(s?.[name]));
     for(const x of s[name]){
       check(/^[a-f0-9]{32}$/.test(x?.id)&&!seen.has(x.id));seen.add(x.id);
       if(name==='attempts'){
         check(['paused','running','done'].includes(x.status)&&Array.isArray(x.items)&&x.items.length&&x.items.length<=100&&
          Array.isArray(x.answers)&&Array.isArray(x.flags)&&Array.isArray(x.issues)&&Number.isFinite(x.left)&&Number.isFinite(x.end)&&
          x.items.every(q=>typeof q.stem==='string'&&Array.isArray(q.options)&&q.options.every(o=>typeof o==='string')));
       }
       if(name==='sheets')check(Array.isArray(x.lines)&&x.lines.every(l=>typeof l.text==='string'));
     }
   }
   check(s.erased===undefined||Array.isArray(s.erased)&&s.erased.every(id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)));
   check(s.attempts.filter(x=>x.status==='running').length<=1);
   return s;
 }
 const remaining=(a,now)=>a.status==='running'?Math.max(0,Math.min(a.left,a.end-now)):a.left;
 const answered=(a,j)=>String(a.answers[j]??'').trim()!=='';
 function finish(a,now,done){
   a.left=remaining(a,now);
   a.status=done||!a.left?'done':'paused';
   if(a.status==='done')a.finished=now;
 }
 function score(a){
   let count=0,right=0;
   a.items.forEach((q,j)=>{
     if(!q.verified||!q.source||q.source==='未标明出处'||a.issues.includes(j)||q.key==null)return;
     count++;if(a.answers[j]===q.key)right++;
   });
   return count?'资料标为已核验的题答对 '+right+' / '+count+' · 另有 '+(a.items.length-count)+' 题待核':'仅供核对 · 不计分';
 }
 function request(s){
   const m=s.trim().match(/^(?:请\s*)?(?:(?:帮我|给我)\s*)?(?:用|按)?([^，。？！]{0,15}?)(?:出|组|生成|来)(?:一份|一张|一套|套|个)?(?:时长)?\s*(?:(\d{1,3})\s*分钟(?:的)?)?([^，。？！]{0,15}?)(?:专题卷|试卷|练习卷|卷)(?:，先(?:给我)?看范围)?[。！]?$/);
   if(!m||/满分|\d分(?!钟)|不要|别|取消|不想/.test(s))return null;
   return {minutes:m[2]==null?30:+m[2],query:(m[1]+m[3]).trim().replace(/^(?:一套|一份|一张|套)(?:的)?\s*/,'')};
 }
 function appendDoubt(raw,topic,title,snap){
   const s=parse(raw);
   if(!s.doubts.some(x=>x.topic===topic&&x.text===snap.quote&&x.model===snap.model&&x.values===snap.values&&!x.done)){
     s.doubts.unshift({id:uid(),topic,title,time:Date.now(),text:snap.quote,model:snap.model,picture:snap.picture,values:snap.values});
   }
   const json=JSON.stringify(s);
   if(json.length>4000000)throw Error('待解疑问空间不足。');
   return json;
 }
 const tier=['? 待验证','! 薄弱','≈ 需巩固','✓ 已掌握'];
 // Only the first independent attempt of a verified source question supplies evidence.
 function evidence(attempts){
   const records=new Map(),seen=new Set();
   for(const a of attempts.filter(a=>a.status==='done'&&!a.prior).sort((a,b)=>a.finished-b.finished)){
     a.items.forEach((q,j)=>{
       if(!answered(a,j)||!q.verified||!q.source||q.source==='未标明出处'||a.issues.includes(j)||q.key==null)return;
       const key=JSON.stringify([q.topic,q.stem.replace(/\s/g,'')]);
       if(seen.has(key))return;
       seen.add(key);
       if(!records.has(q.topic))records.set(q.topic,[]);
       records.get(q.topic).push({id:a.id,day:new Date(a.finished).toDateString(),time:a.finished,stem:q.stem,source:q.source,right:a.answers[j]===q.key});
     });
   }
   return records;
 }
 function standing(rows=[]){
   if(!rows.length)return 0;
   const recent=rows.slice(-2);
   if(recent.every(x=>!x.right))return 1;
   if(recent.every(x=>x.right)&&new Set(recent.map(x=>x.day)).size===2)return 3;
   return 2;
 }
 function open(host,initial='list',options={}){
   if(document.querySelector('.practiceRoom'))return;
   let state=parse(host.data),topics=host.topics,bank=collect(topics),active=null,pos=0,timer=null,busy=false;
   let origin=initial,filter='',query='',subject='',minutes=options.minutes??30,limit=10,weak=false;
   let focus=0,zoom=1,selection=new Set(),pendingText=null,view='';
   if(options.query){
     subject=topics.find(t=>options.query.includes(t.subject))?.subject||'';
     query=options.query.replace(subject,'').replace(/错题|薄弱点/g,'').trim();weak=/错题|薄弱点/.test(options.query);
   }
   const root=document.createElement('dialog');root.className='practiceRoom';root.setAttribute('aria-label','专题练习与复习');
   root.innerHTML='<header><button type="button" data-room="back">返回</button><b></b><button type="button" data-room="exit">关闭</button></header><div class="roomNotice" role="alert"></div><section class="roomBody"></section>';
   document.body.append(root);
   const $=sel=>root.querySelector(sel),body=$('.roomBody');
   const feel=kind=>{try{host.feedback?.(kind)}catch{}};
   const warn=msg=>{if(msg)feel('warning');$('.roomNotice').textContent=msg};
   const current=()=>state.attempts.find(a=>a.id===active);
   const index=new Map(topics.map((t,i)=>[t.id,i]));
   const live=()=>state.attempts.find(a=>a.status==='running');
   const elapsed=()=>live()&&Date.now()>=live().end;
   const show=(v,title,html)=>{
     view=v;root.dataset.page=v;$('header button').hidden=v===origin&&!(v==='map'&&trail.length);$('header b').textContent=title;body.innerHTML=html;body.scrollTop=0;
     $('header button').textContent=v==='take'?'暂停':v===origin?'完成':'返回';
     $('header button:last-child').textContent=v==='take'?'暂停退出':'关闭';
   };
   async function change(edit){
     const next=structuredClone(state);
     edit(next,next.attempts.find(a=>a.id===active));
     const json=JSON.stringify(next);
     if(json.length>4000000)throw Error('专题记录已满，请先整理旧试卷或摘录。');
     await host.save(json);state=next;
   }
   function exit(){
     clearInterval(timer);clearTimeout(pendingText);root.close();root.remove();host.close?.();
   }
   function confirm(title,message,action,label='确认删除'){
     const d=document.createElement('dialog');d.className='roomConfirm';
     d.oncancel=ev=>ev.stopPropagation();
     d.innerHTML='<h3>'+e(title)+'</h3><p>'+e(message)+'</p><form method="dialog"><button autofocus value="no">取消</button><button value="yes">'+e(label)+'</button></form>';
     root.append(d);d.showModal();
     d.onclose=()=>{d.remove();if(d.returnValue==='yes')void run(action)};
   }
   function tabs(){
     return '<nav>'+[['list','专题练习'],['find','查原文'],['map','知识关联'],['notes','待解疑问'],['sheets','背诵摘录']].map(([k,l])=>btn(k,l,view===k?'chosen':'')).join('')+'</nav>';
   }
   function summary(a){
     return '<div class="roomRow"><div><strong>'+e(a.title)+'</strong><small>'+e(fmt(a.started))+' · '+
      (a.status==='done'?e(score(a)):'已答 '+a.items.filter((_,i)=>answered(a,i)).length+' / '+a.items.length+' · 余 '+clock(a.left))+
      '</small></div>'+(a.status==='paused'&&!a.left?'已到时':btn('visit:'+a.id,a.status==='done'?'查看':'续答'))+btn('erase:'+a.id,a.status==='done'?'删除':'放弃','danger')+'</div>';
   }
   let incoming=null;
   const subjectNames=[...new Set(topics.map(t=>t.subject))];
   let localDates=StudyExchange.dates(host.dates||{},subjectNames);
   const when=x=>['学完 '+(x.learn||'未设'),'复习完 '+(x.review||'未设'),'开考 '+(x.exam?.replace('T',' ')||'未设')].join(' · ');
   function exchange(){
     incoming=null;
     const total=state.attempts.filter(a=>a.status==='done').length,deleted=state.erased?.length||0;
     show('exchange','学习接力','<h2>从另一台设备接收</h2><p>先核对变化，再决定是否保存。不会替换整个课程库。</p>'+
       btn('receive','选择接力文件…','primary')+'<input class="roomFile" type="file" accept=".json,application/json" hidden>'+
       '<h2>发到自己的设备</h2><small>文件未加密，不含偏好、便签或聊天。请通过自己的云盘或隔空投送传递。</small>'+
       '<article><h3>各科日期</h3><p>只导出勾选的科目。包括学完、复习截止日和实际开考时间。</p>'+
       localDates.map((row,i)=>'<label class="subjectPick"><input type="checkbox" data-subject="'+i+'" '+(row.exam||row.learn||row.review?'checked':'')+'><span>'+e(row.name)+'<small>'+e(when(row))+'</small></span></label>').join('')+
       (localDates.length?btn('send:dates','导出所选日期'):'<small>请先导入课程。</small>')+'</article>'+
       '<article><h3>专题交卷</h3><p>'+total+' 份交卷 · '+deleted+' 个删除标记</p><small>含题目、答案、作答和解析。暂停稿留在本机。删除标记只含编号，用于防止旧记录再次出现。</small>'+
       (total+deleted?btn('send:papers','导出交卷与删除标记'):'<small>还没有已交专题卷。</small>')+'</article>');
     const file=$('.roomFile');
     file.onchange=()=>{
       const picked=file.files?.[0];file.value='';
       if(!picked)return;
       run(async()=>{
         if(picked.size>8388608)throw Error('请使用不超过 8 MiB 的接力文件。');
         const text=await picked.text();
         if(file.isConnected)reviewIncoming(text);
       });
     };
   }
   function reviewIncoming(text){
     if(!text)return;
     const plan=StudyExchange.preview(text,state,topics,localDates);
     incoming=plan;
     const footer=enabled=>'<nav>'+btn('exchange','取消')+(enabled?btn('merge','核对并保存','primary'):'')+'</nav>';
     if(plan.kind==='dates'){
       show('incoming','核对各科日期','<h2>'+plan.changes.length+' 科日期不同</h2><p>只更新勾选的科目。每科的三项日期一起替换，未设的日期会清空。固定安排保留。</p>'+
         (plan.skipped?'<small>'+plan.skipped+' 科在本机没有对应课程，已跳过。</small>':'')+
         plan.changes.map(({old,next},i)=>'<label class="subjectPick"><input type="checkbox" data-merge="'+i+'"><span><strong>'+e(old.name)+'</strong><small>本机　'+e(when(old))+'</small>文件　'+e(when(next))+'</span></label>').join('')+footer(plan.changes.length));
       return;
     }
     const details=(rows,title)=>!rows.length?'':'<h3>'+title+'</h3>'+rows.map(a=>'<div class="roomRow"><div>'+e(a.title)+'<small>'+e(fmt(a.finished))+' · '+a.items.length+' 题</small></div></div>').join('');
     show('incoming','核对交卷','<h2>新增 '+plan.add.length+' 份，删除 '+plan.remove.length+' 份</h2><p>跳过重复或已删除的记录 '+plan.skipped+' 份。新增 '+plan.fresh+' 个删除标记。原题、独立重练和暂停稿保留。</p><small>接收的作答只供核对，不计入本机掌握度。</small>'+
       details(plan.remove,'将从本机删除')+details(plan.add,'将添加到本机')+footer(plan.add.length+plan.fresh+plan.remove.length));
   }
   async function exchangeAction(k,v){
     if(k==='exchange')return exchange();
     if(k==='receive'){
       if(host.pickFile)return reviewIncoming(await host.pickFile());
       $('.roomFile').click();return;
     }
     if(k==='send'){
       const selected=Array.from(body.querySelectorAll('[data-subject]:checked'),el=>localDates[+el.dataset.subject]);
       if(v==='dates'&&!selected.length)return warn('先勾选至少一科。');
       const text=StudyExchange.pack(v,state,selected);
       const saved=await host.sendFile(text);
       if(saved!==false)$('.roomNotice').textContent=saved===true?'文件已保存。':'请在系统窗口中选择保存位置。';
       return;
     }
     const plan=incoming;
     if(!plan)return;
     if(plan.kind==='dates'){
       const selected=Array.from(body.querySelectorAll('[data-merge]:checked'),el=>plan.changes[+el.dataset.merge]);
       if(!selected.length)return warn('请先勾选要替换的科目。');
       return confirm('替换所选日期？',selected.map(c=>c.old.name).join('、')+'将采用文件中的日期。没有勾选的科目不变。',async()=>{
         const patch=Object.fromEntries(selected.map(c=>[c.old.name,c.next]));
         await host.saveDates(patch);
         localDates=localDates.map(row=>Object.hasOwn(patch,row.name)?{name:row.name,...patch[row.name]}:row);
         exchange();$('.roomNotice').textContent='已更新 '+selected.length+' 科日期。';
       },'确认替换');
     }
     return confirm('合并交卷记录？','新增 '+plan.add.length+' 份，删除 '+plan.remove.length+' 份。以后导入旧文件时仍会跳过已删除的交卷。',async()=>{
       await change(next=>StudyExchange.apply(next,plan));
       list();$('.roomNotice').textContent='已合并交卷记录。';
     },'确认合并');
   }
   function list(){
     view='list';active=null;
     show('list','专题练习',tabs()+'<div class="roomRow"><div><h2>从课程里选题</h2><small>可用 '+bank.length+' 道文字题 · 本机组卷，不调用模型</small></div>'+btn('exchange','学习接力')+btn('build','生成试卷','primary')+'</div>'+
      '<input type="search" aria-label="查找专题试卷" placeholder="查找科目、卷名或日期" value="'+e(filter)+'"><div class="roomResults" role="status"></div>');
     function update(){
       const items=state.attempts.filter(a=>(a.title+fmt(a.started)+a.items[0].subject).includes(filter));
       $('.roomResults').innerHTML=['paused','done'].map(k=>{
         const rows=items.filter(a=>a.status===k);
         return rows.length?'<h3>'+(k==='paused'?'继续作答':'交卷记录')+'</h3>'+rows.map(summary).join(''):'';
       }).join('')||'<p>没有匹配的试卷。可用现有课程题预览一份新卷。</p>';
     }
     $('input').oninput=ev=>{filter=ev.target.value.trim();update()};update();
   }
   let batch=[],prior=null,chosenQuote='',counts=null,adapt=false,blanks;
   const matches=(t,s)=>[t.subject,t.unit,t.title,t.text,t.note,t.source].filter(Boolean).join(' ').toLowerCase().includes(s.toLowerCase());
   let supplements=[],scopeKey='',fillStatus='',generating=false;
   async function supplement(mode,counts,scope,field,refresh){
     if(generating)return;
     const key=scopeKey;
     if(scope.query.length>300||scope.subject.length>120){fillStatus='请缩短学科或关键词。';refresh();return}
     generating=true;fillStatus='正在补题，已选题目会保留…';refresh();
     let timeout,active=true;
     const canContinue=()=>active&&key===scopeKey&&root.open&&field.isConnected;
     try{
       const context=mode==='web'?'':topics.filter(t=>(!scope.subject||scope.subject===t.subject)&&matches(t,scope.query)).slice(0,3).map(t=>String(t.text||'').slice(0,600)).join('\n');
       const packet=await Promise.race([host.fillPaper({...scope,counts:{...counts},mode,context},canContinue),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('等待超时，请稍后重试。原请求可能仍会计费。')),90000)})]);
       if(!canContinue())return;
       const seen=new Set([...bank,...supplements].map(q=>q.stem.trim())),start=supplements.length;
       for(const q of packet?.items||[]){
         if(!Object.hasOwn(counts,q?.subtype)||!counts[q.subtype]||![q.stem,q.reference,q.reason].every(x=>typeof x==='string'&&x.trim()&&x.length<=5000)||seen.has(q.stem.trim()))continue;
         if(mode==='web'&&!/^https:\/\/zh\.wikipedia\.org\//.test(q.url))continue;
         if(q.subtype==='blank'&&!/_{2}|＿{2}|（\s*）/.test(q.stem))continue;
         const choice=q.subtype==='choice';
         if(choice&&(!Array.isArray(q.options)||q.options.length!==4||q.options.some(x=>typeof x!=='string'||!x.trim())||new Set(q.options.map(x=>x.trim())).size!==4||!Number.isInteger(q.key)||q.key<0||q.key>3))continue;
         seen.add(q.stem.trim());counts[q.subtype]--;
         supplements.push({topic:'draft-'+uid(),subject:scope.subject||'综合',unit:scope.query||'补充练习',title:scope.query,stem:q.stem,
           subtype:q.subtype,options:choice?q.options:[],key:choice?q.key:null,verified:false,aiSuggested:true,
           source:(mode==='web'?'联网改编':'AI 原创')+' · 待核对',detail:[q.reference,q.reason,mode==='web'?q.url:''].filter(Boolean).join('\n')});
       }
       const n=supplements.length-start;
       fillStatus=n?'已补 '+n+' 题，交卷后可查看参考答案。':'未收到符合题型且有答案和解析的新题。请换关键词或重试。';
     }catch(err){fillStatus=err.message||'本次补题失败，请重试。'}
     finally{active=false;clearTimeout(timeout);generating=false;if(root.open&&field.isConnected)refresh()}
   }
   function build(){
     prior=null;
     show('build','生成试卷','<p class="buildIntro">从本机课程选题。先预览，点「开始考试」后计时。</p><div class="roomFields"><label>学科<select><option value="">所有学科</option>'+
       [...new Set(topics.map(q=>q.subject))].map(s=>'<option '+(subject===s?'selected':'')+'>'+e(s)+'</option>').join('')+
       '</select></label><label>关键词（选填）<input placeholder="章节、知识点或题干" maxlength="300" type="search" value="'+e(query)+'"></label><label>时长（分钟）<input type="number" min="1" max="480" value="'+e(minutes)+'"></label><label>最多题数<input type="number" min="1" max="100" value="'+limit+'"></label></div>'+
       '<label><input type="checkbox" '+(weak?'checked':'')+'> 只选有错答记录的题</label>'+
       '<div class="mixTitle"><b>题型与数量</b><button type="button" id="autoMix">自动分配</button></div><div class="mixFields">'+
       Object.values(formats).map((label,j)=>'<label>'+label+'<input type="number" step="1" min="0" max="100" aria-label="'+label+'数量" value="'+(counts?.[j]??0)+'"><small></small></label>').join('')+
       '</div><label><input id="adaptBlank" type="checkbox" '+(adapt?'checked':'')+'> 允许从讲义原句改编填空题</label><div id="supply"></div><div class="roomResults" role="status"></div>');
     const inputs=body.querySelectorAll('input'),fields=[...body.querySelectorAll('.mixFields input')];
     const past=new Set(state.attempts.filter(a=>a.status==='done').flatMap(a=>a.items.filter((q,j)=>q.key!=null&&answered(a,j)&&!a.issues.includes(j)&&q.key!==a.answers[j]).map(p=>JSON.stringify([p.topic,p.stem]))));
     function update(ev){
       subject=$('select').value;query=inputs[0].value.trim();minutes=+inputs[1].value;limit=+inputs[2].value;weak=inputs[3].checked;
       if(fields.includes(ev?.target))counts=fields.map(f=>f.value===''?-1:+f.value);
       if(ev?.target===inputs[2])counts=null;
       inputs[2].disabled=!!counts;
       adapt=$('#adaptBlank').checked;
       $('#adaptBlank').disabled=weak;
       const source=adapt&&!weak?bank.concat(blanks??=cloze(topics)):bank;
       const rows=source.filter(q=>(!subject||q.subject===subject)&&matches({...q,text:q.stem},query)&&(!weak||q.weak||past.has(JSON.stringify([q.topic,q.stem]))));
       const scope=JSON.stringify([subject,query,weak]);
       if(scope!==scopeKey){scopeKey=scope;supplements=[];fillStatus=''}
       rows.push(...supplements);
       const {items,take,sizes}=mix(rows,Number.isInteger(limit)&&limit>0&&limit<=100?limit:0,counts);
       const total=take.reduce((a,b)=>a+b,0);
       if(counts)inputs[2].value=total;
       const valid=Number.isInteger(minutes)&&minutes>=1&&minutes<=480&&(counts?counts.every(n=>Number.isInteger(n)&&n>=0)&&total>0&&total<=100:Number.isInteger(limit)&&limit>=1&&limit<=100);
       let short=false;
       fields.forEach((field,j)=>{
         if(!counts)field.value=take[j];
         const gap=take[j]-sizes[j];
         if(gap>0)short=true;
         field.setAttribute('aria-invalid',gap>0||take[j]<0||!Number.isInteger(take[j]));
         field.nextElementSibling.textContent=gap>0?'缺 '+gap+' 题':'可用 '+sizes[j];
       });
       batch=valid&&!short?items:[];
       const box=$('#supply');
       const gaps=take.map((n,i)=>Math.max(0,n-sizes[i]));
       const needed=gaps.reduce((a,b)=>a+b,0);
       const field=inputs[0];
       body.querySelectorAll('input,select,#autoMix').forEach(v=>{if(v!==inputs[2]&&v!==$('#adaptBlank'))v.disabled=generating});
       inputs[2].disabled=!!counts||generating;$('#adaptBlank').disabled=weak||generating;
       const canFill=needed&&valid&&!weak&&!generating;
       box.innerHTML=(fillStatus?'<p role="status">'+e(fillStatus)+'</p>':'')+
         (!counts&&!weak&&valid&&items.length<limit?'<small>现有 '+items.length+' 题。填写各题型需要的数量，缺题时可选 AI 补题。</small>':'')+
         (canFill?'<b>还缺 '+needed+' 题，要怎么补？</b>'+
         (!subject&&!query?'<small>先选一门学科或输入具体知识点。</small>':!host.fillPaper?'<small>要使用 AI，请先在设置中启用文字模型。</small>':
         '<small>每次最多补 4 题。确认前不会联网或计费。</small><nav><button data-fill="author">AI 自行编题</button>'+
         (host.canSearch?'<button data-fill="web">联网查资料后编题</button>':'<small>当前设备未启用联网查资料。</small>')+'</nav>')+
         '<button id="localOnly">只用本机题</button>':'');
       if($('#localOnly'))$('#localOnly').onclick=()=>{supplements=[];counts=null;fillStatus='';inputs[2].value=limit;update()};
       for(const button of box.querySelectorAll('[data-fill]'))button.onclick=()=>{
         const requested={};let left=4;
         for(let j=0;j<4;j++){const n=Math.min(left,gaps[j]);if(n)requested[Object.keys(formats)[j]]=n;left-=n}
         const mode=button.dataset.fill;
         confirm(button.textContent+' · '+(4-left)+' 题',(mode==='web'?'向中文维基百科发送检索词，再将检索摘要提供给文字模型改编。':'向当前文字模型发送学科、关键词与最多三段相关讲义节选。')+'模型按用量计费，关闭窗口不会撤回已发送的请求。补充题待核对，不自动计分。',()=>{void supplement(mode,requested,{subject,query},field,update)},'确认补题');
       };
       const message=!valid?'时长填 1–480 分钟，合计 1–100 题，均为整数。':short?(weak?'错题不足，请调整数量或关闭错题筛选。':'调整数量或补足题目后可预览。'):
         batch.length?batch.length+' 道题 · '+minutes+' 分钟':
         !source.length?'请输入知识点，再填写各题型数量或导入课程。':
         weak?'没有匹配的错题，可以取消错题筛选。':'没有匹配的题目，请调整范围。';
       $('.roomResults').innerHTML='<div><strong>'+message+'</strong>'+
         (batch.length?'<small>仅已核验的选择题计分，书面题交卷后核对。'+(batch.some(q=>q.adapted)?'含讲义改编题。':'')+'</small>':'')+
         (!batch.length&&valid&&!short?btn('clearFilters','重置筛选'):'')+'</div>'+
         '<button class="primary" data-room="preview" '+(batch.length?'':'disabled')+'>生成试卷并预览</button>';
     }
     $('#autoMix').onclick=()=>{counts=null;inputs[2].value=limit>0&&limit<=100?limit:10;update()};
     body.querySelectorAll('input,select').forEach(x=>x.oninput=update);update();
   }
   const stem=(q,j)=>'<small>'+formats[category(q)]+' · '+e(q.adapted?q.subject+' · 讲义改编':q.subject+' · '+q.unit+' · '+q.source)+'</small><h3>'+(j+1)+'. '+e(q.stem)+'</h3>';
   function preview(){
     show('preview','预览 · 不计时','<div class="roomRow"><strong>'+batch.length+' 题 · '+minutes+' 分钟</strong>'+btn('start','开始考试','primary')+'</div>'+
       batch.map((q,j)=>'<article>'+stem(q,j)+q.options.map((t,i)=>'<p>'+String.fromCharCode(65+i)+'　'+e(t)+'</p>').join('')+'</article>').join(''));
   }
   function take(){
     const a=current(),q=a.items[pos],written=!q.options.length;
     show('take','计时中','<div class="roomRow"><strong>第 '+(pos+1)+' / '+a.items.length+' 题</strong><b class="roomClock">'+clock(remaining(a,Date.now()))+'</b></div>'+
       stem(q,pos)+(written?'<textarea rows="6" maxlength="5000" aria-label="书面作答">'+e(a.answers[pos])+'</textarea>':q.options.map((s,i)=>'<button class="roomChoice" data-room="answer:'+i+'" aria-pressed="'+(i===a.answers[pos])+'">'+String.fromCharCode(65+i)+'　'+e(s)+'</button>').join(''))+
       '<nav>'+btn('flags',a.flags.includes(pos)?'取消标疑':'没把握',a.flags.includes(pos)?'chosen':'')+btn('issues',a.issues.includes(pos)?'恢复核对':'题目有问题',a.issues.includes(pos)?'chosen':'')+
       (pos?btn('goto:'+(pos-1),'上一题'):'')+(pos+1<a.items.length?btn('goto:'+(pos+1),'下一题','primary'):'')+'</nav>'+
       '<p>已答 '+a.items.filter((_,i)=>answered(a,i)).length+' 题 · 标疑 '+a.flags.length+' 题 · 待核 '+a.issues.length+' 题</p><nav>'+
       a.items.map((_,i)=>btn('goto:'+i,(i+1)+(a.flags.includes(i)?' ?':a.issues.includes(i)?' !':''),answered(a,i)?'chosen':'')).join('')+'</nav><nav>'+
       btn('pause','暂停换卷')+btn('submit','检查并交卷','primary')+'</nav>');
     if(written)$('textarea').oninput=()=>{clearTimeout(pendingText);pendingText=setTimeout(()=>run(async()=>{}),350)};
   }
   function result(){
     const a=current(),old=state.attempts.find(x=>x.id===a.prior);
     const str=(q,x)=>q.options.length?x==null?'未答':String.fromCharCode(65+x):x||'未答';
     show('result','交卷记录','<h2>'+e(a.title)+'</h2><p>'+e(fmt(a.finished))+' · '+e(score(a))+'</p><nav>'+btn('retry','重练错题与标疑题')+btn('again','再做整卷')+btn('erase:'+a.id,'删除本次记录','danger')+'</nav>'+
       a.items.map((q,i)=>{
         const j=old?.items.findIndex(x=>x.topic===q.topic&&x.stem===q.stem);
         let diff='';
         if(j>=0){
           const split=x=>str(q,x).split(/[\n。；]+/).map(s=>s.trim()).filter(Boolean);
           const first=split(old.answers[j]),last=split(a.answers[i]);
           const k=Array.from({length:Math.max(first.length,last.length)},(_,k)=>k).find(k=>first[k]!==last[k]);
           diff=k==null?'与上次作答相同':'第 '+(k+1)+(q.options.length?' 处选项变化':' 句变化')+'　'+(first[k]||'空白')+' → '+(last[k]||'空白');
         }
         return '<article>'+stem(q,i)+(q.adapted?'<small>'+e(q.unit+' · '+q.source)+'</small>':'')+'<p>我的作答　'+e(str(q,a.answers[i]))+'</p><p>'+e(a.issues.includes(i)?'题目待核，不计分':q.key!=null?'原资料选项　'+str(q,q.key):'对照原资料核查')+'</p><p>'+e(q.detail)+'</p>'+
           (diff?'<p class="roomDiff">'+e(diff)+'</p>':'')+(index.has(q.topic)?btn('locate:'+index.get(q.topic),'回原文'):'')+'</article>';
       }).join(''));
   }


   const label=t=>t.subject+' · '+t.unit+' / '+t.title;
   function find(pick=false){
     view=pick?'pick':'find';
     show(view,pick?'选取背诵范围':'搜索课程',tabs()+'<input type="search" placeholder="查科目、课文、笔记和题干" aria-label="搜索课程">'+
       (pick?'<input aria-label="摘录标题" maxlength="80" placeholder="摘录标题（选填）"><nav>'+btn('all','选中筛选结果')+btn('clear','清空选择')+btn('make','生成摘录','primary')+'</nav>':'')+'<div class="roomResults"></div>');
     const field=$('input');
     let found=[];
     const update=()=>{
       const needle=field.value.trim().toLowerCase();
       found=[];
       const rows=topics.map((t,i)=>{
         const text=[t.note,t.text,...(t.items||[]).map(q=>q.stem)].filter(Boolean).join('　');
         const start=text.toLowerCase().indexOf(needle);
         if(start<0&&!matches(t,needle))return '';
         found.push(i);
         if(found.length>120)return '';
         return '<article><strong>'+e(label(t))+'</strong><p>'+e(text.slice(Math.max(0,start-22),Math.max(0,start)+90))+'</p><nav>'+
          (pick?btn('pickOne:'+i,selection.has(i)?'已选 · 取消':'选择',selection.has(i)?'chosen':''):btn('locate:'+i,'看原文')+btn('near:'+i,'关联')+btn('doubt:'+i,'这一步没懂'))+'</nav></article>';
       });
       const hits=pick||!needle?'':state.attempts.filter(a=>a.status==='done'&&(a.title.toLowerCase().includes(needle)||a.items.some(q=>q.stem.toLowerCase().includes(needle)))).map(summary).join('');
       $('.roomResults').innerHTML='<p>'+(pick?'已选 '+selection.size+' 节 · ':'')+'找到 '+found.length+' 节'+(found.length>120?'，请缩小范围查看其余结果':'')+'</p>'+hits+rows.join('');
     };
     field.oninput=update;update();
     $('.roomResults').onclick=ev=>{
       const op=ev.target.dataset.room;
       if(!op?.startsWith('pickOne:'))return;
       const i=+op.split(':')[1];selection.has(i)?selection.delete(i):selection.add(i);update();
     };
     if(pick){
       $('[data-room="all"]').onclick=()=>{found.forEach(i=>selection.add(i));update()};
       $('[data-room="clear"]').onclick=()=>{selection.clear();update()};
     }
   }
   let scope='',trail=[],overlay=false,atlas,networkData;
   function relations(){
     if(networkData?.links!==state.links)networkData={links:state.links,net:LumoAtlas.network(topics,state.links)};
     return networkData.net;
   }
   function overview(){
     const names=[...new Set(topics.map(t=>t.subject))],net=relations(),records=evidence(state.attempts);
     show('overview','知识图谱','<div class="atlasTools"><input aria-label="搜索图谱" type="search" placeholder="搜索知识点"><select aria-label="筛选学科" id="roomSubject"><option value="">全部学科</option>'+
       names.map(s=>'<option '+(s===scope?'selected':'')+'>'+e(s)+'</option>').join('')+'</select></div>'+
       '<div class="atlasBar">'+btn('shrink','−')+btn('grow','＋')+btn('resetMap','复位')+btn('overlay',overlay?'按学科':'看学情')+'</div>'+
       (overlay?'<small>'+tier.join('　')+'</small>':'')+'<div id="roomAtlas"></div><div class="roomNodes"></div>');
     const field=$('input');
     const refresh=()=>{
       const needle=field.value.trim(),ids=topics.map((_,i)=>i).filter(i=>(!scope||topics[i].subject===scope)&&matches(topics[i],needle));
       atlas=LumoAtlas.mount($('#roomAtlas'),net,ids,i=>run(()=>execute('near:'+i)),overlay?{color:i=>['#8894ac','#ce5551','#d99835','#1e9a7e'][standing(records.get(topics[i].id))]}:{});
       $('.roomNodes').innerHTML=ids.slice(0,80).map(i=>btn('near:'+i,label(topics[i]))).join('');
     };
     field.oninput=refresh;$('#roomSubject').onchange=ev=>{scope=ev.target.value;refresh()};refresh();
   }
   function graph(){
     const t=topics[focus];
     view='map';
     if(!t)return show(view,'知识关联',tabs()+'<p>导入课程后，可以从这里查看各节之间的联系。</p>');
     const neighbors=[...relations().adj[focus]].map(([i,l])=>({u:topics[i],i,reason:e(l.reason),link:l.manual&&state.links.find(x=>[x.a,x.b].includes(t.id)&&[x.a,x.b].includes(topics[i].id))}));
     const proof=evidence(state.attempts).get(t.id)||[];
     const points=neighbors.slice(0,8),coords=points.map((_,i)=>[180+114*Math.sin(2*Math.PI*i/points.length),112-84*Math.cos(2*Math.PI*i/points.length)]);
     show('map','知识关联',tabs()+'<select aria-label="中心小节" id="roomCenter">'+topics.map((u,i)=>'<option value="'+i+'" '+(i===focus?'selected':'')+'>'+e(label(u))+'</option>').join('')+'</select>'+
       '<nav>'+btn('overview','全库图谱')+btn('minus','缩小')+btn('plus','放大')+btn('locate:'+focus,'看原文')+btn('unit','本单元组卷')+'</nav>'+
       '<div class="roomCanvas"><svg viewBox="0 0 360 224" width="'+zoom*100+'%" aria-label="当前小节的双向联系">'+coords.map(([x,y])=>'<path d="M180 112L'+x+' '+y+'"/>').join('')+
       [[180,112],...coords].map(([x,y],i)=>'<g '+(i?'data-room="near:'+points[i-1].i+'"':'class="center"')+' transform="translate('+x+' '+y+')"><rect x="-46" y="-15" width="92" height="30" rx="12"/><text y="4" text-anchor="middle">'+e((i?points[i-1].u:t).title.slice(0,7))+'</text></g>').join('')+'</svg></div>'+
       '<details><summary>'+tier[standing(proof)]+' · '+proof.length+' 条核验首答</summary><small>只按本机专题卷有出处的核验题统计。最近两道不同题要在不同日期首次答对。重练、争议题和阅读不计。</small>'+
       proof.map(x=>'<p>'+e(fmt(x.time)+' · '+(x.right?'答对':'答错')+' · '+x.source+'\n'+x.stem)+'</p>'+btn('visit:'+x.id,'核对作答')).join('')+'</details>'+
       '<h3>相关小节 · '+neighbors.length+'</h3>'+neighbors.map(({i,u,reason,link})=>'<div class="roomRow"><div><strong>'+e(label(u))+'</strong><small>'+reason+'</small></div>'+btn('near:'+i,'展开')+(link?btn('unlink:'+link.id,'解除','danger'):'')+'</div>').join('')+
       '<h3>手动关联</h3><select aria-label="关联到" id="roomOther"><option value="">选择另一小节</option>'+topics.map((u,i)=>i===focus?'':'<option value="'+i+'">'+e(label(u))+'</option>').join('')+'</select>'+btn('link','添加双向关联'));
     $('#roomCenter').onchange=()=>{if(!busy){focus=+$('#roomCenter').value;graph()}};
   }
   function notes(){
     view='notes';show(view,'待解疑问',tabs()+(!state.doubts.length?'<p>在「查原文」下选择“这一步没懂”，把卡住的地方留到下次复习。</p>':'')+state.doubts.map(x=>'<article><small>'+e(x.title)+' · '+e(fmt(x.time))+'</small><p>'+e(x.text)+'</p>'+
       (x.model?'<strong>'+e(x.model)+'</strong>':'')+
       (x.picture&&typeof x.picture==='string'&&x.picture.length<=160000&&/^[a-zA-Z0-9+/=]+$/.test(x.picture)?'<img class="roomPicture" alt="标记时的演示" src="data:image/svg+xml;base64,'+x.picture+'">':'')+
       (x.values?'<details><summary>标记时的参数与读数</summary><p>'+e(x.values)+'</p></details>':'')+'<nav>'+
       (index.has(x.topic)?btn('locate:'+index.get(x.topic),'回原文'):'')+btn('solve:'+x.id,x.done?'已解决 · 重新打开':'标为解决')+btn('forget:'+x.id,'删除','danger')+'</nav></article>').join(''));
   }
   function sheets(){
     view='sheets';show(view,'背诵摘录',tabs()+'<p>选取多章课文，按小节离线背诵。只保留所选原文。</p>'+btn('pick','选课文','primary')+
       state.sheets.map(x=>'<div class="roomRow"><div><strong>'+e(x.title)+'</strong><small>'+x.lines.length+' 节 · '+e(fmt(x.time))+'</small></div>'+btn('sheet:'+x.id,'打开')+btn('drop:'+x.id,'删除','danger')+'</div>').join(''));
   }
   function home(){
     ({list,build,find,overview,map:graph,notes,sheets}[origin]||list)();
   }
   async function pause(leave){
     if(live())await change((s,a)=>finish(a,Date.now(),false));
     if(leave)exit();else list();
   }
   async function execute(op){
     const [k,v]=op.split(':');
     if(k==='back'||k==='exit'){
       if(live())return pause(k==='exit');
       if(k==='back'&&view==='overview')return origin==='overview'?exit():graph();
       if(k==='back'&&view==='map'&&trail.length){
         const last=trail.pop();if(last===-1)return overview();focus=last;return graph();
       }
       if(k==='exit'||view===origin)return exit();
       if(view==='preview'&&!prior)return build();
       if(view==='incoming')return exchange();
       if(view==='read')return find();
       if(view==='sheet'||view==='pick')return sheets();
       if(view==='result'||view==='build'||view==='preview')return list();
       return home();
     }
     if(live()&&!['answer','flags','issues','goto','submit','pause'].includes(k))return;
     switch(k){
       case 'exchange':case 'send':case 'receive':case 'merge':return exchangeAction(k,v);
       case 'list':return list();
       case 'build':return build();
       case 'clearFilters':query=subject='';counts=null;weak=false;return build();
       case 'preview':if(batch.length)return preview();return;
       case 'start':{
         if(!batch.length||live())return;
         const now=Date.now(),id=uid(),left=minutes*60000;
         await change(s=>s.attempts.unshift({id,items:batch,title:(subject||batch[0].subject)+' · '+(prior?'重练':batch[0].unit),started:now,left,end:now+left,minutes,status:'running',answers:[],flags:[],issues:[],at:0,prior}));
         active=id;pos=0;return take();
       }
       case 'visit':{
         active=v;
         if(current().status==='done')return result();
         if(!current().left)return list();
         await change((s,a)=>{a.status='running';a.end=Date.now()+a.left});
         pos=current().at;return take();
       }
       case 'flags':case 'issues':case 'answer':case 'goto':{
         await change((s,a)=>{
           if(k==='answer')a.answers[pos]=+v;
           else if(k==='goto')a.at=+v;
           else a[k]=a[k].includes(pos)?a[k].filter(i=>i!==pos):[...a[k],pos];
         });
         feel('select');pos=current().at;return take();
       }
       case 'pause':return pause(false);
       case 'submit':{
         const a=current(),miss=a.items.filter((_,j)=>!answered(a,j)).length;
         if(miss===a.items.length)return warn('还没作答。可以暂停，回列表放弃这份草稿。');
         return confirm('确认交卷？','未答 '+miss+' 题，标疑 '+a.flags.length+' 题，待核 '+a.issues.length+' 题。',async()=>{
           if(!live())return;
           await change((s,x)=>finish(x,Date.now(),true));feel('success');result();
         },'确认交卷');
       }
       case 'retry':case 'again':{
         const a=current();
         batch=a.items.filter((q,j)=>k==='again'||a.flags.includes(j)||!a.issues.includes(j)&&q.key!=null&&a.answers[j]!==q.key);
         if(!batch.length)return warn('本次没有可重练的错题或标疑题。');
         prior=a.id;minutes=a.minutes;subject=a.items[0].subject;return preview();
       }
       case 'erase':{
         const a=state.attempts.find(x=>x.id===v);
         if(!a||a.status==='running')return;
         return confirm(a.status==='done'?'删除这次交卷？':'放弃本次作答？',a.title+' · '+fmt(a.finished||a.started)+'。只删除本次作答和结果。保留原题、其他交卷、独立重练、笔记和收藏。',async()=>{
           await change(s=>{
             s.attempts=s.attempts.filter(x=>x.id!==v);
             s.erased=[...new Set([...(s.erased||[]),v])];
           });feel('success');list();
         });
       }
       case 'find':return find();
       case 'overview':return overview();
       case 'shrink':case 'grow':return atlas?.zoom(k==='grow'?1.4:1/1.4);
       case 'overlay':overlay=!overlay;return overview();
       case 'resetMap':scope='';return overview();
       case 'map':trail=[];return graph();
       case 'near':
         if(view==='map'||view==='overview')trail.push(view==='map'?focus:-1);
         focus=+v;return graph();
       case 'unit':subject=topics[focus].subject;query=topics[focus].unit;weak=false;return build();
       case 'plus':case 'minus':zoom=Math.min(3,Math.max(1,zoom+(k==='plus'?0.5:-0.5)));return graph();
       case 'link':{
         if(!$('#roomOther').value)return warn('先选另一小节。');
         const a=topics[focus].id,b=topics[+$('#roomOther').value].id;
         if(state.links.some(l=>l.a===a&&l.b===b||l.a===b&&l.b===a))return warn('这两节已经关联。');
         await change(s=>s.links.push({id:uid(),a,b}));return graph();
       }
       case 'unlink':case 'forget':case 'drop':{
         const name={unlink:'links',forget:'doubts',drop:'sheets'}[k];
         return confirm({unlink:'解除这条双向关联？',forget:'删除这条疑问？',drop:'删除这份摘录？'}[k],'保留课程原文、笔记、作答和其他记录。',async()=>{
           await change(s=>s[name]=s[name].filter(x=>x.id!==v));({unlink:graph,forget:notes,drop:sheets}[k])();
         },k==='unlink'?'解除关联':'确认删除');
       }
       case 'locate':{
         const t=topics[+v];
         chosenQuote='';
         show('read','原文','<small>'+e(label(t))+'</small><small>选中原句，再点“这一步没懂”。未选时保留开头 350 字。</small><p class="quoteSource">'+e(t.text)+'</p><p>'+e(t.note)+'</p><nav>'+btn('doubt:'+v,'这一步没懂')+btn('near:'+v,'看关联')+(host.read?btn('book:'+v,'打开讲义'):'')+'</nav>');return;
       }
       case 'book':exit();return host.read(+v);
       case 'doubt':{
         const t=topics[+v];
         const quote=chosenQuote||t.text.slice(0,350);
         chosenQuote='';
         if(!state.doubts.some(x=>x.topic===t.id&&x.text===quote&&!x.done))await change(s=>s.doubts.unshift({id:uid(),title:label(t),topic:t.id,text:quote,time:Date.now()}));
         return notes();
       }
       case 'notes':return notes();
       case 'solve':await change(s=>{const x=s.doubts.find(x=>x.id===v);x.done=!x.done});return notes();
       case 'pick':selection.clear();return find(true);
       case 'sheets':return sheets();
       case 'make':{
         if(!selection.size)return warn('先选要背诵的小节。');
         const lines=[...selection].sort((a,b)=>a-b).map(i=>({title:label(topics[i]),text:topics[i].text}));
         await change(s=>s.sheets.unshift({id:uid(),time:Date.now(),title:$('[aria-label=摘录标题]').value.trim()||lines[0].title,lines}));return sheets();
       }
       case 'sheet':{
         const sheet=state.sheets.find(x=>x.id===v);
         show('sheet','背诵摘录','<p>先回忆内容，点小节核对原文。</p>'+sheet.lines.map(l=>'<details><summary>'+e(l.title)+'</summary><p>'+e(l.text)+'</p></details>').join(''));return;
       }
     }
   }
   async function run(fn){
     if(busy||!root.open)return;
     busy=true;warn('');root.setAttribute('aria-busy','true');
     try{
       const field=$('textarea');
       if(field&&live()&&!elapsed()&&field.value!==(current().answers[pos]??'')){
         const value=field.value;
         await change((s,a)=>a.answers[pos]=value);
       }
       if(elapsed()){
         root.querySelector('.roomConfirm')?.close('no');
         const blank=!current().items.some((_,i)=>answered(current(),i));
         await change((s,a)=>{if(blank){a.status='paused';a.left=0}else finish(a,Date.now(),true)});
         if(blank){list();warn('计时结束，空白卷未计入交卷。可放弃草稿。')}else result();
       }else await fn();
     }catch(err){warn('未保存更改。'+(err.message||'请检查可用空间后重试。'))}
     finally{busy=false;root.removeAttribute('aria-busy')}
   }
   root.oncancel=ev=>{ev.preventDefault();if(!$('.roomConfirm'))run(()=>execute('back'))};
   root.onpointerdown=ev=>{
     if(view!=='read'||!ev.target.closest('[data-room^="doubt:"]'))return;
     const selection=getSelection();
     if(selection?.rangeCount&&$('.quoteSource')?.contains(selection.getRangeAt(0).commonAncestorContainer))chosenQuote=selection.toString().trim().slice(0,2000);
   };
   root.onclick=ev=>{
     ev.stopPropagation();
     const button=ev.target.closest('[data-room]');
     if(button&&!button.closest('.roomConfirm'))run(()=>execute(button.dataset.room));
   };
   root.onkeydown=ev=>ev.stopPropagation();
   root.showModal();
   if(live()){active=live().id;pos=current().at;take()}else home();
   timer=setInterval(()=>{
     if(!root.isConnected){clearInterval(timer);return}
     if(!live())return;
     if(elapsed())return run(async()=>{});
     if($('.roomClock'))$('.roomClock').textContent=clock(remaining(live(),Date.now()));
   },500);
 }
 return {category,mix,cloze,evidence,standing,appendDoubt,collect,parse,open,request,score,remaining};
})();

