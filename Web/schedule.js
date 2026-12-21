'use strict';
// Day keys use local calendar dates. Arithmetic is in UTC to avoid DST drift.
const StudySchedule=(()=>{
 const chain=typeof BookBlocks!=='undefined'?BookBlocks:typeof require==='function'?require('./book-blocks.js'):null;
 const iso=d=>d.toISOString().slice(0,10),date=s=>new Date(s+'T00:00:00Z');
 const add=(s,n)=>iso(new Date(+date(s)+n*86400000));
 const diff=(a,b)=>Math.round((date(a)-date(b))/86400000);
 const today=()=>{const d=new Date();return iso(new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())))};
 const valid=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(+date(s))&&iso(date(s))===s;
 const views=['今天','日','周','月','年'];
 const time=n=>n<60?n+' 分钟':Math.floor(n/60)+' 小时'+(n%60?' '+n%60+' 分':'');
 const clock=s=>s.length===16?Number(s.slice(11,13))*60+Number(s.slice(14)):0;
 function countdown(value,now=new Date()){
   if(!value)return '未设置';
   const day=value.slice(0,10),n=diff(day,iso(new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))));
   if(n!==0)return n>0?'还有 '+n+' 天':'已过 '+(-n)+' 天';
   if(value.length===10)return '今天';
   const rest=clock(value)-now.getHours()*60-now.getMinutes();
   return rest>0?'还有 '+time(rest):'已开考';
 }
 // Allocate each minute only once. Project unfinished work without touching actual progress.
 function fixedRows(rows){
   if(!Array.isArray(rows))return [];
   const seen=new Set();
   return rows.filter(r=>{
     if(!/^[a-f0-9]{24}$/.test(r?.id)||seen.has(r.id)||!valid(r.day)||typeof r.title!=='string'||!r.title.trim()||r.title.length>90||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)||!Number.isInteger(r.minutes)||r.minutes<1||r.minutes>480)return false;
     seen.add(r.id);return true;
   }).map(({id,day,at,title,minutes})=>({id,day,at,title,minutes}));
 }
 function pinnedEditor(section,d,rows,save){
   const fixed=fixedRows(rows);
   const control=section.querySelector('[data-add-fixed]');
   const dialog=document.createElement('dialog');
   function mount(title,html,submit,callback){
     dialog.className='pinEdit';
     dialog.innerHTML='<form><h3></h3><p></p>'+html+'<div role="alert"></div><footer><button type="button">取消</button><button type="submit">'+submit+'</button></footer></form>';
     const form=dialog.querySelector('form');form.querySelector('h3').textContent=title;
     form.querySelector('button').onclick=()=>dialog.close();
     form.onsubmit=async event=>{
       event.preventDefault();const b=form.querySelector('[type=submit]');if(b.disabled)return;
       b.disabled=true;
       try{await callback(form);dialog.close()}
       catch(err){form.querySelector('[role=alert]').textContent=err.message||'保存失败，请重试。';b.disabled=false}
     };
     dialog.onkeydown=e=>e.stopPropagation();dialog.onclose=()=>dialog.remove();
     document.body.append(dialog);dialog.showModal();
     return form.querySelector('p');
   }
   if(control)control.onclick=()=>mount(d+' · 固定安排',
      '<label>事项<input required name="what" maxlength="90" placeholder="例如 物理答疑"></label><label>开始时间<input type="time" name="at" value="18:00" required></label><label>占用学习时间（分钟）<input type="number" min="1" max="480" required name="minutes" value="20"></label>',
      '固定',async f=>{
        const title=f.elements.what.value.trim(),at=f.elements.at.value,minutes=+f.elements.minutes.value;
        const start=clock(d+'T'+at);
        if(!title||start+minutes>1440)throw Error('请填写事项，结束时间须在当天。');
        if(fixed.some(x=>{const other=clock(x.day+'T'+x.at);return x.day===d&&start<other+x.minutes&&other<start+minutes}))throw Error('这个时间已被其他固定安排占用。');
        const id=Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16).padStart(8,'0')).join('');
        await save([...fixed,{id,day:d,title,minutes,at}]);
      }).textContent='重排时保留此项，其余任务共用剩余时间。';
   for(const b of section.querySelectorAll('[data-unpin]'))b.onclick=()=>{
     const entry=fixed.find(x=>x.id===b.dataset.unpin);if(!entry)return;
     mount('删除固定安排？','','确认删除',()=>save(fixed.filter(x=>x.id!==entry.id))).textContent=entry.day+' '+entry.at+' · '+entry.title+'。保留考试日期和学习记录。';
   };
 }
 // Paper study has no chapter, question bank or completion percentage.
 function paperState(value){
   const input=typeof value==='string'&&value?JSON.parse(value):value||{plans:[],logs:[]};
   const ok=x=>{if(!x)throw Error('实体书计划不完整，请检查备份。')};
   const id=x=>typeof x==='string'&&/^[a-f0-9]{24}$/.test(x);
   const name=x=>typeof x==='string'&&x.trim()&&x.length<=50;
   const num=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
   ok(Array.isArray(input.plans)&&Array.isArray(input.logs));
   const seen=new Set();
   const plans=input.plans.map(p=>{
     ok(id(p.id)&&!seen.has(p.id)&&name(p.name)&&valid(p.start)&&num(p.days,1,7)&&num(p.minutes,1,480));
     seen.add(p.id);
     let outline;
     if(p.outline!=null){
       ok(Array.isArray(p.outline)&&p.outline.length<=500);
       outline=p.outline.map(row=>{
         ok(typeof row?.title==='string'&&row.title.trim()&&row.title.length<=120&&typeof row.done==='boolean');
         return {title:row.title.trim(),done:row.done};
       });
     }
     const bookmark=num(p.savedSeconds,1,28800)?{savedSeconds:Math.min(p.minutes*60,p.savedSeconds)}:{};
     return {...bookmark,...(p.removed===true?{removed:true}:{}),...(outline?.length?{outline}:{}),id:p.id,subject:name(p.subject)?p.subject.trim():p.name.trim(),name:p.name.trim(),start:p.start,days:p.days,minutes:p.minutes,once:!!p.once,paused:!!p.paused,
       skip:Array.isArray(p.skip)?p.skip.filter(valid):[]};
   });
   const logs=input.logs.map(l=>{
     ok(id(l.id)&&!seen.has(l.id)&&id(l.plan)&&name(l.name)&&valid(l.day)&&num(l.seconds,input.chain&&l.block?0:1,86400)&&typeof l.note==='string'&&l.note.length<=500);
     seen.add(l.id);
     return {id:l.id,plan:l.plan,...(input.chain&&l.block?{block:l.block}:{}),subject:name(l.subject)?l.subject:l.name,name:l.name,day:l.day,seconds:l.seconds,note:l.note};
   });
   const a=input.active;
   if(a)ok(plans.some(p=>!p.removed&&p.id===a.plan)&&valid(a.day)&&num(a.goal,60,28800)&&num(a.elapsed,0,a.goal)&&num(a.since,0,8640000000000000));
   const extra=input.chain?{chain:chain.validate(input.chain,plans)}:{};
   return {plans,logs,...extra,active:a?{plan:a.plan,day:a.day,elapsed:a.elapsed,goal:a.goal,since:a.since}:null};
 }
 // Match repeated outline titles by occurrence within a book, not their absolute row number.
 function outlineRows(p,rules={}){
   const seen=new Map();
   return (p.outline||[]).map(row=>{
     const n=(seen.get(row.title)||0)+1;seen.set(row.title,n);
     const key='outline:'+p.id+'/'+n+'/'+row.title;
     return {...row,key,until:rules[key]||''};
   });
 }
 function paperReady(p,rules={}){
   const pending=outlineRows(p,rules).filter(r=>!r.done);
   const first=pending.length?pending.map(r=>r.until).sort()[0]:'';
   return [rules['subject:'+p.subject],rules['paper:'+p.id],first].filter(v=>v==='manual'||valid(v)).sort().at(-1)||'';
 }
 function paperTopic(p,rules,d){
   return outlineRows(p,rules).find(r=>!r.done&&!holds(r.until,d))?.title||'';
 }
 function paperDays(value,start,budget,limits={},fixed=[],used=0,weeks=8,rules={}){
   const {plans,logs,active,chain:blocks}=paperState(value);
   const days={},occupied={},done=new Set(),missed=[];
   if(!plans.length&&!logs.length)return {days,missed};
   const spend=(day,n)=>occupied[day]=(occupied[day]||0)+n;
   const put=(day,item)=>{(days[day]??=[]).push(item);spend(day,item.minutes);done.add(day+item.plan)};
   for(const f of fixed)if(valid(f.day))spend(f.day,f.minutes);
   spend(start,used);
   const ordered=blocks?chain.ids(blocks):null;
   if(blocks)for(const [d,item] of Object.entries(chain.agenda(blocks,fixed,limits,null,rules,start)))put(d,item);
   for(const l of logs)if(!l.block)put(l.day,{plan:l.plan,name:paperLabel(l),minutes:Math.ceil(l.seconds/60),past:true,log:l.id});
   if(active){
     const p=plans.find(p=>p.id===active.plan);
     put(active.day,{plan:p.id,name:paperLabel(p),minutes:active.goal/60,active:true});
   }
   const monday=add(start,-((date(start).getUTCDay()+6)%7));
   const free=d=>(limits[d]??budget)-(occupied[d]||0);
   const sorted=plans.filter(p=>!p.removed&&!p.paused&&!ordered?.has(p.id)).sort((a,b)=>Number(b.once)-Number(a.once)||b.days-a.days||b.minutes-a.minutes);
   const dates=new Map(sorted.map(p=>[p.id,paperReady(p,rules)]));
   for(let w=0;w<weeks;w++){
     const week=Array.from({length:7},(_,i)=>add(monday,7*w+i));
     for(const p of sorted){
       const ready=dates.get(p.id);
       if(ready==='manual')continue;
       const once=p.once&&ready>p.start?(ready<start?start:ready):p.start;
       if(ready>week[6]||p.start>week[6]||p.once&&!week.includes(once))continue;
       if(p.once&&logs.some(l=>l.plan===p.id))continue;
       const target=p.once?1:p.days;
       const placed=week.filter(d=>done.has(d+p.id));
       const choices=week.filter(d=>d>=ready&&d>=p.start&&d>=start&&(!p.once||d===once)&&!p.skip.includes(d)&&!done.has(d+p.id));
       // Prefer spaced days. If one is full, move to its closest available neighbour.
       for(let j=placed.length;j<target;j++){
         const initial=p.start>week[0]?diff(p.start,week[0]):0;
         const ideal=p.once?once:add(week[0],initial+Math.floor((7-initial)*j/target));
         const slots=choices.filter(d=>!done.has(d+p.id)&&free(d)>=p.minutes);
         if(!slots.length){
           if(w===0)missed.push({plan:p.id,name:paperLabel(p),count:target-j,minutes:p.minutes});
           break;
         }
         slots.sort((a,b)=>Math.abs(diff(a,ideal))-Math.abs(diff(b,ideal))||free(b)-free(a)||a.localeCompare(b));
         const section=slots[0]===start?paperTopic(p,rules,start):'';
         put(slots[0],{plan:p.id,name:paperLabel(p)+(section?' · '+section:''),minutes:p.minutes});
       }
     }
   }
   return {days,missed};
 }
 // Preview only. Move the budget exception and any dated reading as one edit.
 // Never report success for a block left behind, or for a lost weekly session.
 function deferPlan({value,budget,limits={},fixed=[],used=0,rules={}},base,lessons){
   const target=add(base,1),nextLimits={...limits,[base]:0};
   const before=paperDays(value,base,budget,limits,fixed,used,2,rules).days;
   const pending=(before[base]||[]).filter(x=>!x.past);
   if(pending.some(t=>t.active&&t.block))return {error:'英语纸书正在计时，请先暂停，再顺延。课表未改。'};
   if(pending.some(t=>t.active))return {error:'实体书有一段尚未记录。请先保留这次阅读进度，再顺延剩余任务。课表未改。'};
   if(!pending.length&&!lessons)return {error:'今天已经没有待顺延的学习任务。'};
   let paper=null,blockNote='';
   if(pending.length){
     const data=paperState(typeof value==='string'?value:JSON.parse(JSON.stringify(value)));
     for(const item of pending){
       if(item.block){
         const c=data.chain,g=chain.next(c);
         if(!g||g.id!==item.block||g.gap)return {error:'请先在实体书计划里核对上次的进度，再顺延。原课表未改。'};
         const r=chain.schedule(c,base,{fixed,limits:nextLimits,move:g.id,after:target});
         if(r.groups)return {error:'英语纸书需要整段顺延。'+chain.blocked(r)};
         chain.rearrange(c,r);
         blockNote='英语纸书从 '+g.date+' 继续，按原顺序移动 '+r.moved+' 段。';
         paper=data;
       }else{
         const p=data.plans.find(p=>p.id===item.plan);
         if(p.once){p.start=target;paper=data}
       }
     }
   }
   const after=paperDays(paper||value,base,budget,nextLimits,fixed,used,2,rules).days;
   const sessions=days=>{
     const counts=new Map();
     for(const [d,rows] of Object.entries(days))if(d>=base)for(const t of rows){
       if(!t.past&&!t.block)counts.set(t.plan,(counts.get(t.plan)||0)+1);
     }
     return counts;
   };
   const counts=sessions(after);
   for(const [id,n] of sessions(before))if((counts.get(id)||0)<n)
     return {error:'顺延会挤掉实体书的学习次数。请先腾出时间，原课表未改。'};
   if(pending.some(t=>!t.block&&!after[target]?.some(x=>!x.past&&x.plan===t.plan)))
     return {error:'明天排不下今天的实体书任务，请先调整时长。原课表未改。'};
   const reserved=fixed.filter(f=>f.day===target).concat(after[target]||[]).reduce((n,t)=>n+t.minutes,0);
   const capacity=(limits[target]??budget)-reserved;
   if(lessons&&capacity<=0)return {error:'明天没有可用的学习时间。请先调整明天的安排，原课表未改。'};
   const summary='今天还剩 '+(lessons+pending.length)+' 项，计划从明天（'+target+'）接着学。';
   const detail=summary+'\n'+blockNote+(lessons?'明天排不下的内容按可用时间往后排。':'')+'保留已学记录、固定安排和考试时间。';
   return {target,detail,capacity,paper:paper?JSON.stringify(paper):'',reply:'已顺延。'+(lessons||!blockNote?'从 '+target+' 继续学习。':'')+blockNote};
 }
 // Undo a chain by writing a new revision, so a paired device can merge it.
 function undoDefer(current,previous){
   const old=paperState(previous),data=paperState(typeof current==='string'?current:JSON.parse(JSON.stringify(current)));
   if(data.chain&&old.chain&&data.chain.head!==old.chain.head){
     chain.rollback(data.chain);
     old.chain=data.chain;
   }
   return JSON.stringify(old);
 }
 function paperLabel(p){return p.subject&&p.subject!==p.name?p.subject+' · '+p.name:p.name}
 function paperIntent(text,base=today()){
   const q=String(text).replace(/[\s，。！,、!]/g,'');
   if(!/实体书|纸质书|只排课|不导入教材|只做规划/.test(q)||/不要|别加|不想|取消|删除|[?？]/.test(q))return null;
   const once=/只学一次|只排一次|仅一次|今天|仅这次|就这次|明天|后天/.test(q)&&!/(每周|一周|每星期|每天)/.test(q);
   const start=add(base,/后天/.test(q)?2:/明天/.test(q)?1:0);
   const convert=s=>s&&(/^\d+$/.test(s)?Number(s):s==='两'?2:s.includes('十')?
     (s.startsWith('十')?1:'零一二三四五六七八九'.indexOf(s[0]))*10+(s.endsWith('十')?0:'零一二三四五六七八九'.indexOf(s.slice(-1))):'零一二三四五六七八九'.indexOf(s));
   const freq=q.match(/(?:每周|一周|每星期)(?:安排|学习|学|练)?([零一二两三四五六七八九十\d]+)(?:天|次)/);
   const length=q.match(/([一二两三四五六七八九十\d]+)(分钟|小时)/);
   let name=q.split(/每周|一周|每星期|每天|每次|一天|半小时|[一二三四五六七八九十两0-9]+分钟/)[0]
      .replace(/^(?:请|帮我|给我|我想|我要|从|后天|明天|今天|开始|安排|加上|加个|添加|加一个|加|一门|使用|用|把|新增|一个)+/,'')
      .replace(/(?:使用|用|看|读|的)?(?:实体书|纸质书|只排课|不导入教材|只做规划)(?:学习|计划|模式)?/g,'')
      .replace(/^(?:学习|学|使用|用|看|读|加个|添加|一个)|(?:安排|今天|学习|计划)$/g,'');
   const quoted=String(text).match(/[“「《"]([^”」》"]+)[”」》"]/);
   if(quoted)name=quoted[1];
   const field=key=>String(text).match(new RegExp('(?:'+key+')(?:名称|名字)?(?:叫做|叫|是|为|[:：])?\\s*(.+?)(?=[，。；,;]|每周|一周|每次|每天|$)'))?.[1].trim().replace(/^[“「《"]|[”」》"]$/g,'');
   const subject=field('科目|学科|活动名');
   const task=field('任务|书名');
   if(subject)name=subject;
   else if(task&&!quoted)name=name.split(/任务|书名/)[0];
   if(!freq&&!length&&!once&&!/半小时/.test(q)&&!/加|计划|安排|排课/.test(q))return null;
   const days=once?1:convert(freq?.[1]),minutes=/半小时/.test(q)?30:length?convert(length[1])*(length[2]==='小时'?60:1):null;
   return {name:(task||name).slice(0,50),...(task?{subject:name.slice(0,50)}:{}),start,once,days:days??(/每天/.test(q)?7:null),minutes};
 }
 function paperSeconds(a,now=Date.now()){
   return Math.min(a.goal,a.elapsed+(a.since?Math.max(0,Math.floor((now-a.since)/1000)):0));
 }
 // Only the host writes changes. A conversation can be interrupted without marking a book done.
 function paperTurn(payload,session,text,logID,base=today(),now=Date.now()){
   if(pauseIntent(text))return null;
   const data=paperState(payload.value);
   if(data.chain&&!data.active&&!session?.plan){
     const response=chain.voice(data,text,{base:chain.today(now),now,fixed:payload.fixed,limits:payload.limits,rules:payload.rules});
     if(response)return response;
   }
   const agenda=()=>paperDays(data,base,payload.budget,payload.limits,payload.fixed,payload.used,1,payload.rules).days[base]||[];
   const due=()=>data.active?.plan||agenda().find(x=>!x.past&&!x.block)?.plan;
   const q=text.trim().replace(/[\s，。！,！!~～吧呀啊]/g,'').replace(/啦$/,'了');
   const begin=/^(?:请|好|好的|我|要|现在|那就|准备好了)*(?:开始|继续|接着|恢复)(?:学|上课|学习|计时|陪学|下一课|读书)?$|^(?:准备好了|拿好了|拿出来了|书拿好了|可以开始了|好|好了)$/;
   const next=/^(?:好的?|那就|请|我|直接)*(?:下一(节课?|课)|继续下一(节课?|课)|开始下一(节课?|课)|接着上课)$/;
   const intro=p=>'接下来学'+p.subject+'，请拿出'+(p.name===p.subject?'课本':'《'+p.name+'》')+'。'+
     (paperTopic(p,payload.rules,base)?'这次学「'+paperTopic(p,payload.rules,base)+'」。':'')+
     (p.savedSeconds?'接着上次的计时。':'')+
     (data.logs.find(l=>l.plan===p.id&&l.note)?.note?'上次记到「'+data.logs.find(l=>l.plan===p.id&&l.note).note.slice(0,60)+'」。':'')+
     '准备好了就说“开始学习”。';
   // Calendar changes, questions and navigation are not a reading journal.
   if(session?.feedback&&(/顺延|延顺|明天再学|推迟|往后挪|重新安排|重排|倒计时|开考|撤销|错题本|给我计时|生成试卷|带我去|我要看|跳到|进入|能不能|可不可以|(?:明天|后天).*课|(?:我想|请|帮我|给我).*(?:设置|改|学习|安排)/.test(q)||parseCommand(text,[],base)))return null;
   if(session?.next){
     if(next.test(q)||begin.test(q)||/^(可以|好|行|嗯|继续)$/.test(q))return {advance:true};
     if(/先不|等会|不学|休息|暂停/.test(q))return {line:'好，先休息一下。'};
     return null;
   }
   const opening=!session;
   if(opening&&!/^(?:现在|我要|帮我)?(?:开始学习|开始上课|下一课|继续学习|开始陪学|开始读书|学实体书)$/.test(q))return null;
   const id=session?.plan||due();
   if(!id)return null;
   const target=data.plans.find(p=>p.id===id);
   if(target&&holds(paperReady(target,payload.rules),base))return {line:'这本书暂时没有可排的小节，可在「暂停与恢复」中调整。'};
   if(data.chain&&chain.ids(data.chain).has(id))return {line:'请按当天清单继续英语。',open:'chain'};
   const p=data.plans.find(x=>x.id===id),a=data.active;
   if(!p||p.removed||p.paused&&!a)return {line:'这项计划已经变更，请重新选择。'};
   if(a&&a.plan!==id)return {line:'还有一本书在计时，请先结束这次学习。'};
   const stay=(line,changed=false,feedback=false)=>({session:{plan:id,feedback},line,...(changed?{save:data}:{})});
   if(opening||text===''){
     if(!a)return stay(intro(p));
     return stay('继续学'+paperLabel(p)+'。'+(a.since?'正在计时，学完了告诉我。':'说“继续”恢复计时，或说“学完了”记录进度。'));
   }
   if(!a&&/^(取消|算了|先不学了?|下次再学)$/.test(q))return {line:'好，这节课先留在今天的安排里。'};
   if((begin.test(q)&&!session.feedback)||/^(继续计时|我还没学完|还没学完|继续读|先不结束)$/.test(q)){
     data.active??={plan:id,day:base,elapsed:p.savedSeconds||0,goal:p.minutes*60,since:0};
     delete p.savedSeconds;
     if(data.active.since)return stay('已经在计时了。学完了告诉我。');
     data.active.since=now;
     return stay('开始了。今天学 '+p.minutes+' 分钟，遇到不懂的地方可以直接问我。',true);
   }
   if(!a)return null;
   const end=/^(?:我|这节课|今天|书|已经)*(?:学完了?|学好了?|读完了?|看完了?|结束学习|结束计时|完成了|就到这里|学到这儿了?)$/;
   if(/^(?:请|帮我)?(?:暂停|停一下|休息一下|暂停计时|先暂停|先休息)$/.test(q)){
     a.elapsed=paperSeconds(a,now);a.since=0;
     return stay('计时已暂停。回来后说“继续”就好。',true);
   }
   if(end.test(q)&&!session.feedback){
     a.elapsed=paperSeconds(a,now);a.since=0;
     return stay('今天读到哪里了？可以说页码、收获，或者说“不记笔记”。',true,true);
   }
   if(/^(?:学了多久|还剩多久|还剩几分钟|计时多久了)[?？]?$/.test(q))return stay('已学 '+Math.floor(paperSeconds(a,now)/60)+' 分钟，还剩 '+Math.ceil((a.goal-paperSeconds(a,now))/60)+' 分钟。',false,session.feedback);
   if(!session.feedback&&!/^(?:我)?(?:学完了|读完了|看完了)[，,。 ]/.test(text.trim()))return null;
   if(/^(?:取消|先不记录|别记|不想结束|先别结束|不要保存|先不保存|不保存)$/.test(q))return stay('还没保存，计时已暂停。说“继续”可以接着学。');
   if(/[?？]|为什么|怎么|没懂|没明白|不理解|帮我讲|别记|还没学完|不想结束|不要保存|排课|考试时间|课表|确认|打开|取消|先不结束/.test(text))return null;
   const skip=next.test(q)||/^(不用记了?|不记笔记|跳过|不用了|没有|没了|不记了|保存|完成)$/.test(q);
   const duration=q.match(/(?:实际|这次|我)?(?:学了|读了)(\d{1,3})分钟/);
   const seconds=duration?Number(duration[1])*60:Math.max(1,paperSeconds(a,now));
   if(seconds>28800||seconds<1)return stay('请告诉我实际学习的分钟数，范围是 1 到 480。',false,true);
   data.logs.unshift({id:logID,plan:p.id,name:p.name,subject:p.subject,day:a.day,seconds,note:skip?'':text.trim().slice(0,500)});
   data.active=null;
   const other=data.plans.find(x=>x.id===due());
   const line='已记下'+p.subject+'这次的学习进度。';
   return other?{save:data,line:line+intro(other),session:{plan:other.id}}:
     {save:data,line,finished:true,advance:next.test(q)};
 }
 function project(groups,start,minutes,used=0,limits={},now=new Date(),fixed=[],paper=null,rules={}){
   const calendar=new Map(),queue=[],stats=[];
   const put=(d,item)=>{if(!calendar.has(d))calendar.set(d,[]);calendar.get(d).push(item)};
   const reserved=new Map();
   for(const r of fixedRows(fixed)){
     reserved.set(r.day,(reserved.get(r.day)||0)+r.minutes);
     put(r.day,{fixed:true,pin:r.id,title:r.title,minutes:r.minutes,at:r.at});
   }
   const paperPlan=paperDays(paper,start,minutes,limits||{},fixedRows(fixed),used,105,rules);
   for(const [d,items] of Object.entries(paperPlan.days)){
     for(const item of items){
       reserved.set(d,(reserved.get(d)||0)+item.minutes);
       put(d,{...item,paper:true,title:item.name+' · 实体书'});
     }
   }
   const first=now.getHours()*60+now.getMinutes();
   groups.forEach((g,i)=>{
     const exam=g.exam||'',end=exam.slice(0,10);
     const over=g.finished||end&&(end<start||end===start&&exam.length>10&&clock(exam)<=first);
     const stat={...g,over,need:0,gap:0,last:'',due:'',label:'',rank:0,idx:i};
     stats.push(stat);
     for(const [label,value] of [['开考',exam],['学完目标',g.learn],['复习目标',g.review]]){
       if(value)put(value.slice(0,10),{i,title:g.name+' · '+label,at:value.slice(11),fixed:true,suggested:label==='学完目标'?g.derivedLearn:label==='复习目标'&&g.derivedReview});
     }
     if(over||g.enabled===false)return;
     for(const item of g.tasks){
       const due=(item.review?g.review:g.learn)||g.review||end;
       if(!stat.due||due&&due<stat.due)stat.due=due;
       stat.need+=item.minutes;
       queue.push({item,stat,left:item.minutes,due:due||'9999-12-31',end,exam});
     }
   });
   queue.sort((a,b)=>a.due.localeCompare(b.due)||a.item.order-b.item.order);
   let ix=0;
   for(let off=0;ix<queue.length&&off<730;off++){
     const d=add(start,off),from=off?0:first;
     const cap=Math.min(1440-from,Math.max(0,(limits[d]??minutes)-(off?0:used)-(reserved.get(d)||0)));
     let room=cap;
     while(ix<queue.length&&room>0){
       let k=ix;
       while(k<queue.length&&queue[k].item.ready>d)k++;
       if(k===queue.length)break;
       const q=queue[k],{item,stat,end,exam,due}=q;
       if(k!==ix)queue.splice(ix,0,...queue.splice(k,1));
       const until=!end||d<end?room:d>end?0:Math.max(0,clock(exam)-from-(cap-room));
       if(!until){stat.gap+=q.left;ix++;continue}
       const take=Math.min(room,until,q.left);
       if(d>due)stat.gap+=take;
       put(d,{...item,i:stat.idx,minutes:take,late:d>due});
       q.left-=take;room-=take;stat.last=d;
       if(!q.left)ix++;
     }
   }
   for(const q of queue.slice(ix))q.stat.unknown=true;
   for(const s of stats){
     const margin=diff(s.due,s.last);
     const [rank,label]=s.finished?[0,'已考完']:s.over?[0,s.exam.slice(0,10)===start?'已开考':'考期已过']:
       s.enabled===false?[0,'未参与排课']:holds(rules['subject:'+s.name],start)?[0,'已暂停排课']:s.paused&&!s.tasks.length?[0,'小节已暂停']:!s.tasks.length?[1,'已完成当前任务']:
       !s.due?[0,'待设日期']:s.unknown?[0,'暂无法估算']:s.gap?[5,'还差约 '+time(s.gap)]:
       margin>14?[1,'很宽裕']:margin>=1?[2,'来得及']:[3,'注意时间'];
     s.rank=rank;s.label=label;
   }
   const urgent=stats.filter(s=>s.need&&s.due&&s.tasks.some(t=>!t.ready||t.ready<=start)).sort((a,b)=>b.gap-a.gap||b.rank-a.rank||a.due.localeCompare(b.due))[0];
   return {calendar,stats,urgent,paperPlan};
 }
 function span(view,day){
   const start=view==='月'?day.slice(0,7)+'-01':day;
   const from=add(start,-((date(start).getUTCDay()+6)%7));
   return Array.from({length:view==='月'?42:7},(_,i)=>add(from,i));
 }
 function shift(d,view,dir){
   if(view==='日'||view==='今天'||view==='周')return add(d,(view==='周'?7:1)*dir);
   const base=date(d),n=base.getUTCDate();base.setUTCDate(1);
   base.setUTCMonth(base.getUTCMonth()+(view==='年'?12:1)*dir);
   const last=new Date(+base);last.setUTCMonth(last.getUTCMonth()+1,0);
   base.setUTCDate(Math.min(n,last.getUTCDate()));return iso(base);
 }
 function face(rank){
   const mouth=rank>=5?'M16 27Q20 20 25 27':rank===3?'M16 26H24':'M15 25q8 1 6-3q-3-1-2 3q1 3 6 0';
   const eyes=rank===1?'M9 19Q12 15 15 19M25 19Q28 15 31 19':rank>=5?'M9 13l6 4-5 3M31 13l-6 4 5 3':'M14 15l-2 4M28 15l-2 4';
   return '<svg aria-hidden="true" class="mood" viewBox="0 0 44 42" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="22" r="17"/><path d="'+eyes+' '+mouth+'"/><path stroke="var(--blue,#416be8)" d="M31 6l2-4m2 7 4-3"/>'+(rank>=5?'<path fill="#70adff" stroke="#427cd1" d="M35 14q-8 11 0 11t0-11Z"/>':'')+'</svg>';
 }
 function render(model,view,d,pref,escape,base=today()){
   const {calendar}=model;
   const button=(op,title,attrs='')=>'<button type="button" data-cal="'+op+'" '+attrs+'>'+title+'</button>';
   const controls='<div class="scheduleTools"><div class="viewModes">'+views.map(v=>button('view'+v,v,'aria-pressed="'+(v===view)+'"')).join('')+'</div>'+
     button('pin',pref===view?'✓ 默认视图':'设为默认')+'</div>'+
     '<div class="scheduleTools"><strong>'+(view==='年'?d.slice(0,4)+' 年':view==='月'?d.slice(0,4)+' 年 '+Number(d.slice(5,7))+' 月':Number(d.slice(5,7))+' 月 '+Number(d.slice(-2))+' 日')+'</strong><div>'+button('prev','‹','aria-label="上一页"')+(view==='今天'&&d===base?'':button('home','回到今天'))+button('next','›','aria-label="下一页"')+'</div></div>';
   const grid=view==='今天'?'':view==='年'?'<div class="months">'+Array.from({length:12},(_,i)=>{
     const m=d.slice(0,4)+'-'+String(i+1).padStart(2,'0');
     const days=[...calendar.keys()].filter(k=>k.startsWith(m));
     const exams=days.flatMap(k=>calendar.get(k)).filter(t=>t.fixed&&t.title.endsWith('开考'));
     return button(m,'<b>'+(i+1)+' 月</b><small>'+(days.length?days.length+' 天有安排或记录':'—')+'</small>'+exams.map(t=>'<small>'+escape(t.title)+'</small>').join(''));
   }).join('')+'</div>':'<div class="dates '+(view==='月'?'month':view==='周'?'week':'strip')+'">'+
   [...'一二三四五六日'].map(k=>'<small>'+k+'</small>').join('')+span(view,d).map(k=>{
     const items=calendar.get(k)||[];
     const exam=items.some(t=>t.fixed&&t.title.endsWith('开考'));
     const target=items.some(t=>t.fixed&&!t.pin);
     const minutes=items.reduce((sum,t)=>sum+(t.minutes||0),0);
     const count=items.length;
     const marker=exam?'考试':target?'目标':count?count+' 项':'';
     const load=view==='周'&&minutes?'<small>'+time(minutes)+'</small>':'';
     return button(k,'<b>'+Number(k.slice(-2))+'</b>'+(view==='日'?'':'<small>'+marker+'</small>'+load),
       'aria-label="'+k+' · '+count+' 项'+(exam?' · 考试':'')+'" aria-pressed="'+(d===k)+'" class="'+(k===base?'current ':'')+(k.slice(0,7)!==d.slice(0,7)&&view==='月'?'adjacent ':'')+(exam?'examDay ':'')+(count?'hasItems':'')+'"');
   }).join('')+'</div>';
   const list=(calendar.get(d)||[]).slice().sort((a,b)=>(a.at||'').localeCompare(b.at||''));
   const lines=list.map(t=>{
     const label=t.fixed?(t.suggested?'建议日期':t.at||'固定日期'):t.past?'已记录':(d>base?'预计 ':'')+time(t.minutes)+(t.late?' · 超出目标':'');
     const content='<span>'+escape(t.title)+'</span><small>'+label+'</small>';
     if(t.block)return '<button type="button" class="scheduleItem bookSlot" data-paper="chain:'+d+'"><span><b>英语 · 纸书</b>'+t.rows.map(r=>'<span class="bookLine" data-plan="'+r.id+'">'+(r.done?'✓ ':'')+escape(r.name)+'</span>').join('')+'</span><small>'+escape(t.clash?'时间冲突 · 整段改期':t.past?'已完成':t.active?'继续':t.at+'–'+t.end)+'</small></button>';
     if(t.paper)return '<button type="button" class="scheduleItem" data-paper="'+(t.log?'log:'+t.log:d===base||t.active?'study:'+t.plan:'home')+'"><span>'+escape(t.title)+'</span><small>'+time(t.minutes)+' · '+(t.past?'已完成':t.active?'继续陪学':d===base?'拿出实体书 ›':'预计')+'</small></button>';
     if(t.pin)return '<div class="scheduleItem">'+content+'<small>'+time(t.minutes)+'</small><button type="button" data-unpin="'+t.pin+'">删除</button></div>';
     return t.id==null?'<div class="scheduleItem">'+content+'</div>':button('item'+t.id+(t.section?':'+encodeURIComponent(t.section):''),content,'class="scheduleItem"');
   }).join('');
   return controls+grid+(view==='年'?'':'<h3>'+(view==='月'||view==='周'?Number(d.slice(5,7))+' 月 '+Number(d.slice(-2))+' 日 · ':'')+(d<base?'学习记录':d===base?'今日安排':'预计安排')+' <small>'+list.length+' 项'+(list.some(t=>t.minutes)?' · '+time(list.reduce((sum,t)=>sum+(t.minutes||0),0)):'')+'</small>'+'</h3>'+(lines||'<p class="dim">'+(d<base?'当天没有学习记录':'当天暂无安排')+'</p>'));
 }
 function parseCommand(text,subjects,base=today()){
   const paper=paperIntent(text,base);if(paper)return {paper};
   const q=String(text).trim().replace(/[ \t]/g,'').replace(/[。！!]$/,'').replace(/^(?:请)?(?:帮我)?(?:把)?/,'');
   const dateFor=s=>{
     if(valid(s))return s;
     if(['今天','明天','后天'].includes(s))return add(base,['今天','明天','后天'].indexOf(s));
     if(!/^[下本这]?周[一二三四五六日天]$/.test(s))return '';
     const index='一二三四五六日'.indexOf(s.at(-1).replace('天','日'));
     const day=span('周',base)[index];
     return s.startsWith('下')||s.startsWith('周')&&day<base?add(day,7):day;
   };
   if(/^(?:我)?(?:现在)?每天(?:排了|安排了|学|学习)(?:多久|多长时间|多少分钟)[?？]?$/.test(q))return {askDaily:true};
   if(/^撤销(?:刚才的?|上次的?)?(?:日历调整|考试设置|时间设置|日历设置)$/.test(q))return {undo:true};
   if(/^(?:撤销|取消)(?:刚才|上次)(?:的)?(?:那次|那次修改|修改|时间设置|日历调整|考试设置|日历设置)?$/.test(q))return {undo:true};
   let m=q.match(/^(每天|每日|刚才说错了[，,]?)(?:改成|改为|设为|是)?(?:学习|学|安排)?(\d{1,3})分钟$/);
   if(m)return +m[2]>0&&+m[2]<=480?{daily:+m[2],correction:m[1].startsWith('刚才')}:{error:'每天可设置 1 到 480 分钟。'};
   m=q.match(/^(?:以后打开日历先看|以后日历默认看)(今天|日|周|月|年)(?:历|视图)?$/);
   if(m)return {view:m[1]};
   m=q.match(/^(?:以后|日历)?默认(?:显示|看|打开|设为|改成)(今天|日|周|月|年)(?:历|视图)?$/);
   if(m)return {view:m[1]};
   const readable=q.replace(/^(?:请|麻烦你?|给我|帮我|我想|我要|能不能|让我)+/,'').replace(/[。!！?？吧]+$/,'');
   m=readable.match(/^(?:给我看|看一下|看看|看下|查看|打开|带我看|带我去看|调出)(今天|明天|后天|[下本这]?周[一二三四五六日天])的?(?:课表|课程表|学习安排|课|计划|课程|日程)$/)
     || readable.match(/^(明天|后天|[下本这]?周[一二三四五六日天])(?:我|的|都|还|要|有|该|需要|可以|课|会|看|上|学|做|安排了?|课程|计划|任务|点|些)*(?:什么|哪些|怎么安排)(?:安排|课|内容|任务|计划)?(?:[,，]?(?:帮我|给我)?打开(?:给我看|看看)?)?$/);
   if(m&&dateFor(m[1]))return {browse:dateFor(m[1])};
   const duration=readable.match(/^(每天|每日|今天|明天|后天)(?:我)?(?:的)?(?:只能|只|最多|能|可以|可|计划|想|安排|还可以|有)?(?:学习|学|可用)(?:时间|时长)?(?:设为|调成|调到|改成|改为|是)?([一二两三四五六七八九十零\d]+)个?(小时|分钟)(半)?$/);
   if(duration){
     const n=spokenNumber(duration[2])*(duration[3]==='小时'?60:1)+(duration[4]?30:0);
     if(duration[3]==='分钟'&&duration[4])return null;
     const daily=duration[1].startsWith('每');
     if(!Number.isInteger(n)||n<(daily?1:0)||n>480)return {error:'每天最多可安排 480 分钟。'};
     return daily?{daily:n}:{date:dateFor(duration[1]),minutes:n};
   }
   m=q.match(/^(?:给我看|查看|打开)(.+?)(?:的)?(?:日历|安排)?$/);
   if(m&&dateFor(m[1]))return {browse:dateFor(m[1])};
   m=q.match(/^(今天|明天|后天)(?:我)?(?:只剩|只能学|只能学习|能学|可以学|可学|有)(\d{1,3}|十)分钟(?:了)?$/);
   if(m)return +m[2]>480?{error:'每天最多可安排 480 分钟。'}:{date:dateFor(m[1]),minutes:m[2]==='十'?10:+m[2]};
   const subject=subjects.slice().sort((a,b)=>b.length-a.length).find(s=>q.startsWith(s));
   if(!subject)return null;
   const rest=q.slice(subject.length).replace(/[，,](?:原来的?)?(?:复习|学完)(?:日期|目标|截止日)?(?:先)?(?:不变|别动|不动)$/,'');
   m=rest.match(/^(考试时间|考试日期|开考时间|考试|复习截止日|学完目标|复习目标)?(?:改到|改成|改为|设在|设为|定在|是|在)?(\d{4}-\d\d-\d\d|[下本这]?周[一二三四五六日天]|今天|明天|后天)(?:(上午|下午|晚上|中午)?(\d{1,2}|[一二两三四五六七八九]|十[一二]?)(?:点|[:：])(\d\d|半)?分?)?(开考|考试|考|学完|复习完)?$/);
   if(!m||!m[1]&&!m[6])return null;
   const field=s=>s.includes('复习')?'review':s.includes('学完')?'learn':'exam';
   if(m[1]&&m[6]&&field(m[1])!==field(m[6]))return null;
   const key=field(m[1]||m[6]),d=dateFor(m[2]);
   if(!d||d<base)return {error:'请说清今天或以后的具体日期。'};
   if(!m[4])return {subject,key,value:d};
   let h=Number(m[4])||'零一二三四五六七八九十'.indexOf(m[4].replace('两','二'));
   if(m[4]==='十一')h=11;if(m[4]==='十二')h=12;if(+m[4]===0)h=0;
   const minute=m[5]==='半'?30:Number(m[5]||0);
   if(key!=='exam'||h>23||minute>=60||m[3]&&(h>12||!h)||m[3]==='晚上'&&h===12||m[0].match(/[:：]([^\d]|$)/))return {error:'请使用明确的开考时间，例如 14:00。'};
   if(m[3])h=h%12+(m[3]==='上午'?0:12);
   return {subject,key,value:d+'T'+String(h).padStart(2,'0')+':'+String(minute).padStart(2,'0')};
 }
 // Keep tentative dates separate from saved settings. Both clients run this parser.
 function spokenNumber(s){
   if(!s.includes('十'))return Number(s.replace(/[零〇一二两三四五六七八九]/g,c=>'零一二三四五六七八九'.indexOf(c.replace('两','二').replace('〇','零'))));
   const [a,b]=s.split('十');return (a?spokenNumber(a):1)*10+(b?spokenNumber(b):0);
 }
 function conversation(text,subjects,base=today(),draft=null){
   const raw=String(text).normalize('NFKC').trim();
   if(!raw)return null;
   if(/^(?:请|帮我|给我|麻烦你?|我想)*(?:打开|去|查看|进入|切到|看看)(?:一下)?(?:考试设置|考试倒计时|考试中心|考试记录|考试安排)(?:页面|吧|一下)?[。!]*$/.test(raw))return null;
   const simple=parseCommand(raw,subjects,base);
   if(simple)return simple;
   let q=raw.replace(/\s+/g,'').replace(/(?:复习|学完)(?:日期|目标|截止日)?(?:先)?(?:不变|别动|不动)/g,'');
   if(/撤销|取消|不要|不用|不想|不需要|不想要|先别|别改|别加|别排|不重新|不重排|不安排|不排|暂时别|假如|如果|假设|怎么|怎样|为什么|什么时候|几号|几点|查询|查看|是不是|是否|可能|举例|比如|[?？]|[吗么]$/.test(q))return null;
   const replan=/(?:重排|重新(?:给我|帮我)?(?:排|安排|规划|制定)|再排|重做)(?:一下|一遍|下|我的|今天的)?(?:课|学习|计划|日程|安排)|^(?:罗梦|Lumo)?(?:请|帮我|给我|麻烦你|，|,)*(?:重新)?排课[吧啊。!]*$/i.test(q);
   const exam=/考试|开考|考期|考点时间|考[语数英物化生政历地信]|[日号天]考|[一二三四五六]考|考[试在到]|考$/.test(q);
   if(!exam&&draft?.recent){
     // A correction can only inherit the most recently confirmed exam, never an unrelated date.
     const correction=q.match(/^(?:不对|说错了|刚才说错了|刚才那个|改为|改到|改成|应该是|我说的是|不是这个时间)[,。]?(?:改为|改到|改成|应该是|是)?((?:上午|下午|中午|晚上|早上)?(?:[零〇一二两三四五六七八九十\d]+点(?:半|[零〇一二两三四五六七八九十\d]+分?)?|\d{1,2}:\d{2}))[。!]?$/);
     if(!correction||!subjects.includes(draft.subject))draft=null;
     else{
       q=correction[1];
       const hr=spokenNumber(q.split(/[点:]/)[0]);
       if(hr>0&&hr<=12&&!q.startsWith('0')){
         const previous=Number(draft.clock?.slice(0,2));
         if(!Number.isInteger(previous)||previous===0||hr===12)
           return {draft:{subject:draft.subject,date:draft.date},error:'是上午还是下午？请说一下完整时刻。'};
         q=(previous>=12?'下午':'上午')+q;
       }
     }
   }else if(draft?.recent)draft=null;
   if(!exam&&!draft){
     if(replan&&!/先学|优先|推迟|之后|挪|调到|改成|分钟|只排|不排/.test(q))return {replan:true};
     return null;
   }
   if(/不要|不改|别|不用|不动|不考|不排|取消|删除|移除|还剩|倒计时|讲讲|考什么|考哪些|考试题|试卷/.test(q))return null;
   const names=subjects.filter(n=>n&&q.includes(n)).filter(n=>!subjects.some(s=>s!==n&&s.includes(n)&&q.includes(s)));
   if(names.length>1)return {error:'这次提到了多门课，请先告诉我一门课和它的开考时间。'};
   const subject=names[0]||draft?.subject;
   q=q.replace(/([零〇一二两三四五六七八九十]+)(?=年|月|日|号|点|分)/g,spokenNumber).replace(/星期|礼拜/g,'周')
      .replace(/明早/g,'明天上午').replace(/明晚/g,'明天晚上').replace(/早上|早晨/g,'上午')
      .replace(/(\d{1,2}月)(?:上旬|中旬|下旬|月初|月底)?(?:考试|开考)?[,，]?(?:具体|准确)(?:时间|日期)?(?:是|为|定在)(\d{1,2}[号日])/g,'$1$2');
   const dates=q.match(/(?:\d{4}[-年/.])?\d{1,2}[-月/.]\d{1,2}[日号]?|[下本这]?周[一二三四五六日天]|今天|明天|后天/g)||[];
   const times=q.match(/(?:上午|下午|中午|晚上)?\d{1,2}(?:点(?:半|\d{1,2}分?)?|:\d{2})/g)||[];
   if(dates.length>1||times.length>1)return {error:'有多个时间。请只说最终的考试日期和时间。'};
   if(!dates.length&&!times.length&&!names.length&&draft&&!exam)return null;
   if(draft&&!exam&&!dates.length&&!times.length&&names.length&&!/^(?:是|就|那门|改成|换成)?[^,，。]{1,12}[。!]*$/.test(q))return null;
   if(!dates.length&&!times.length&&!names.length&&!draft&&replan&&!/加|改|设|登记|录入/.test(q))return {replan:true};
   let date=dates[0]||draft?.date,clock=times[0]||draft?.clock;
   if(date&&/^\d/.test(date)){
     const digits=date.match(/\d+/g),year=digits.length===3?digits.shift():null;
     const md=digits.map(v=>v.padStart(2,'0')).join('-');
     const offset=q.includes('明年')?1:q.includes('后年')?2:q.includes('今年')?0:Number(md<base.slice(5));
     date=(year||Number(base.slice(0,4))+offset)+'-'+md;
     if(!valid(date)||date<base)return {error:'请核对考试日期，之前的安排没有变。'};
   }
   if(!times.length&&/上午|下午|中午|晚上|点|:/.test(q))return {error:'请说清几点开考，例如下午两点半。'};
   if(!subject||!date){
     if(!draft&&!replan&&!dates.length&&!/加|改|设|安排|登记|记下|定在|录入|调整|更新/.test(q))return null;
     return {draft:{subject,date,clock},error:!subjects.length?'当前课程库没有科目。请先添加课程。':!subject?'要给哪门课加考试？':subject+'哪天考试？有具体时间也可以一起说。'};
   }
   return parseCommand(subject+'考试'+date+(clock||'').replace(/点(\d)分?$/,'点0$1'),subjects,base);
 }
 // Calendar requests are proposals. The client alone can accept one, never the model.
 function replanRequest(text){
   // An unstructured answer can only open a preview of a simple replan, never apply it.
   const q=text.replace(/\s/g,'');
   if(/别|不是|不想|不要|不用|不需要|不改|取消|能否.*功能|能不能排课|怎么|举例|假如|假设|如果|为什么|是否|能做|可以吗$|有什么|能做什么|[年月周号日点分时]改|[一二两三四五六七八九十\d](?:月|日|号|点|分钟|小时)|[0-9][/.:-][0-9]|提前|挪|推迟|优先|先学|只排/.test(q))return false;
   return /(剩下|剩余|没[学上做]完|未[完学]|课程|进度|课表|排课|考期|考试日期|考试时间|学习计划|日程|安排)/.test(q)&&
     /重排|重新.{0,9}(?:排|安排|规划|制定)|从头.{0,6}(?:排|规划|安排)|再排一遍/.test(q);
 }
 function goalRequest(text,previous){
   const q=text.replace(/\s/g,'').replace(/(?:复习|学完)(?:日期|目标|截止日)?(?:先)?(?:不变|别动|不动)/g,'');
   if(/(?:怎么|如何|如果|假如|举例|假设|为什么|还剩|还有几|查一下|看看|查看|打开|有没|[几哪]号|哪天|取消|撤销|别加|不要|不用加|不想|不改|先别)/.test(q))return false;
   if(/考试|开考|考期|考[,，。]|考$/.test(q)||/分钟|秒|小时/.test(q)&&!/学完|复习完/.test(q))return false;
   const target=/学完|读完|看完|完成学习|复习完|截止|期限|倒计时|完成目标/;
   if(target.test(q)&&/添加|加个|加入|新增|帮我|改|设|定|目标|倒计时|前|截止|期限|月|[0-9]-|周[一二三四五六日]|明天|后天/.test(q)&&!/学完了|看完了|读完了|复习完了|多少天|还有多久|[几哪]天|还要多久|倒计时[器]?怎么/.test(q))return true;
   return !!previous?.goal&&(/^(?:那就|再|帮我|请|就|把它|往前|往后)*(?:不对|改[为成到]|换成|推迟|提前|延后|往前|往后|是|就用|叫|那门|日期|截止|科目|书名|明年|今年|下周|明天|后天|[〇零一二三四五六七八九十\d]+[年./月-])/.test(q)||
      (!previous.subject&&q.length<=30&&!/[？?]|打开|给我|帮我|开始学|上一课|重排|错题|复习|讲一下|讲讲|什么/.test(q)));
 }
 function goal(text,names,base,prev,call,history=[]){
   let prior=prev?.goal?prev:{};
   const q=text.normalize('NFKC').replace(/\s/g,'');
   const norm=q.replace(/([零〇一二两三四五六七八九十]+)(?=年|月|日|号)/g,spokenNumber);
   const dates=norm.match(/(?:\d{4}[-年/.])?\d{1,2}[-月/.]\d{1,2}[日号]?|[下本这]?周[一二三四五六日天]|今天|明天|后天/g)||[];
   const named=q.match(/(?:叫做?|名为|科目是|课名是|课程是|书名是)[「《“"]?([^，。；,;!」》”"]{1,50}?)(?=的?(?:实体书|纸质书|课程|学完目标)|的(?:倒计时|截止日)|需要|得在|要在|在\d|用实体|是实体|[,;。!」》”"]|$)/)?.[1];
   const supplied=call?.subject?.trim();
   const found=names.filter(n=>q.includes(n)&&!names.some(m=>m!==n&&m.includes(n)&&q.includes(m)));
   if(found.length>1&&!named)return {error:'有好几门课，先为哪一门设目标？'};
   const evidence=[q,...history.slice(-4)].join('\n').normalize('NFKC').replace(/\s/g,'');
   const candidate=supplied&&evidence.includes(supplied.normalize('NFKC').replace(/\s/g,''))?supplied:'';
   const bare=!prior.subject&&prior.goal&&/^[\p{L}][\p{L}\d·]{0,25}$/u.test(q)&&!dates.length?q.replace(/^(?:是|就叫|叫做?)/,''):'';
   const rename=prior.goal&&!dates.length&&q.match(/^(?:科目|书名|课程)?(?:改为|改成|换成)([\p{L}\d·]{1,30})[。!]?$/u)?.[1];
   const subject=(candidate&&q.includes(candidate)?candidate:'')||named||found[0]||rename||bare||prior.subject||candidate;
   if(prior.subject&&prior.subject!==subject&&!rename&&!/改成|换成|同样|一样|也是/.test(q))prior={};
   const mode=/实体书|纸质|纸书/.test(q)?'paper':/复习完|复习目标/.test(q)?'review':prior.mode||call?.kind||'learn';
   const draft={goal:true,mode};
   if(subject&&subject.length<=50&&!/[\u0000-\u001f<>]|^(?:它|他|这门|那个|课程|科目|未知|待定|实体书|undefined|null)$/.test(subject))draft.subject=subject;
   if(dates.length>1)return {draft,error:'有多个日期，你最终想定在哪一天？'};
   let date=dates[0];
   if(date&&/^\d/.test(date)){
     const xs=date.match(/\d+/g),year=xs.length===3?xs.shift():null;
     const md=xs.map(s=>s.padStart(2,'0')).join('-');
     const offset=q.includes('明年')?1:q.includes('后年')?2:q.includes('今年')?0:Number(md<base.slice(5));
     date=(year||Number(base.slice(0,4))+offset)+'-'+md;
   }else if(date){
     date=parseCommand('打开'+date,[],base)?.browse;
   }else if(prior.date&&/(推迟|提前|延后|往后|往前)([一二两三四五六七八九十\d]+)天/.test(q)){
     const [,direction,num]=q.match(/(推迟|提前|延后|往后|往前)([一二两三四五六七八九十\d]+)天/);
     date=add(prior.date,spokenNumber(num)*(/提前|往前/.test(direction)?-1:1));
   }else{
     const dateCue=/月|号|[0-9]日|周|星期|天后|[0-9][-/.]\d/;
     date=dateCue.test(q)?call?.date:prior.date||(history.slice(-4).some(t=>dateCue.test(t))?call?.date:'');
   }
   if(date&&(!valid(date)||date<base))return {draft,error:'请核对目标日期，需要是今天或以后的有效日期。'};
   if(date)draft.date=date;
   if(!draft.subject||!date)return {draft,error:!draft.subject?'要给哪门课设目标？':draft.subject+'准备哪天'+(mode==='review'?'复习完':'学完')+'？'};
   return {subject:draft.subject,key:mode==='review'?'review':'learn',value:date,source:mode==='paper'?'paper':'',draft};
 }
 // Identical restatements keep the existing card, including its original expiry and snapshot.
 function restatement(text,names,base,prior){
   if(!prior?.goal||prior.recent||!prior.subject||!prior.date||!goalRequest(text,prior))return '';
   const next=goal(text,names,base,prior,null);
   if(next.error||next.subject!==prior.subject||next.value!==prior.date||next.draft?.mode!==prior.mode)return '';
   return /(?:加入|只要|只加|就行)/.test(text)?'只设这个目标，其他日期不动。':(prior.mode==='paper'?'用实体书学':'目标是')+prior.subject+'，日期不变。';
 }
 // Both clients use this before asking a model. A model may resolve a paraphrase
 // or a follow-up, but it cannot supply a date, select a subject or skip approval.
 // A pause only controls eligibility for scheduling. The resume date is inclusive.
 // Keys refer to existing catalogue IDs, never list positions or model-supplied paths.
 const holds=(value,d)=>value==='manual'||valid(value)&&value>d;
 function pauseTargets(input){
   const {lessons=[],subjects=[],rules={},base}=input,items=[],seen=new Set();
   const data=paperState(input.value);
   function push(key,kind,subject,title,unit='',legacy=false){
     if(!title||seen.has(key))return;
     seen.add(key);
     const until=holds(rules[key],base)?rules[key]:legacy?'manual':'';
     items.push({key,kind,subject,title,unit,until});
   }
   const subject=name=>name&&push('subject:'+name,'学科',name,name);
   for(const s of subjects)subject(s);
   for(const {id,subject:name,title,unit} of lessons){
     subject(name);push('lesson:'+id,'小节',name,title,unit);
   }
   const attached=data.chain&&chain.ids(data.chain);
   for(const p of data.plans)if(!p.removed&&!attached?.has(p.id)){
     subject(p.subject);push('paper:'+p.id,'实体书',p.subject,p.name,'',p.paused);
     for(const r of outlineRows(p,rules))push(r.key,'纸书小节',p.subject,r.title,p.name);
   }
   if(data.chain){
     subject('英语');push('paper:chain','实体书','英语','英语纸书','连续计划');
     for(const g of data.chain.blocks)for(const r of g.rows){
       if(g.removed?.includes(r.id))continue;
       push('volume:'+r.book,'实体书','英语',r.book,'连续计划');
       push('row:'+r.id,'纸书小节','英语',r.parts.map(x=>x.label).join('、'),r.book);
     }
   }
   return items;
 }
 function pauseDate(raw,base){
   const q=raw.replace(/星期|礼拜/g,'周').replace(/个周/g,'周').replace(/([零〇一二两三四五六七八九十]+)(?=个?月|日|号|天|周|年)/g,spokenNumber)
     .replace(/((?:到|至)(?:明年|今年|\d{4}年)?|明年|今年|\d{4}年)(\d{1,2})月份?(?:初|(?=$|[，。再恢开重]))/g,'$1$2月1日');
   if(/每天|每周|周末|月底|下下|小时|分钟|点钟|下个?月中|昨天|昨日|后年|大后天|\d+点|暑假|寒假|下学期|考完/.test(q))return '';
   const stamps=q.match(/(?:\d{4}[-年/.]|明年|今年)?\d{1,2}[-月/.]\d{1,2}[日号]?|(?:下|本|这)个?月(?:初|\d{1,2}[日号])?|(?:下|本|这)?周[一二三四五六日天]|明天|后天|(?:\d+个?|半个?)(?:月|周|天)|下周/g)||[];
   if(!stamps.length)return /(?:到|至|等到|直到).+|(?:到|等到|直到)(?:下|这|本|第|[0-9])|[0-9]+[号日]|几天|几周|一阵后/.test(q)?'':'manual';
   if(stamps.length!==1)return '';
   const s=stamps[0];
   if(s==='明天'||s==='后天')return add(base,s==='明天'?1:2);
   if(/周[一二三四五六日天]$/.test(s)||s==='下周'){
     const d=span('周',base)[s==='下周'?0:'一二三四五六日'.indexOf(s.at(-1).replace('天','日'))];
     return s.startsWith('下')||s.startsWith('周')&&d<=base?add(d,7):d;
   }
   const m=s.match(/^(?:(\d{4}|明年|今年)[年/. -]?)?(\d{1,2})[-月/.](\d{1,2})[号日]?$/);
   if(m){
     const year=+base.slice(0,4);
     const tail='-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
     const y=Number(m[1])||year+Number(m[1]==='明年'||!m[1]&&year+tail<=base);
     return y+tail;
   }
   if(/^[下这本]/.test(s)){
     const month=s.startsWith('下')?shift(base,'月',1):base;
     return month.slice(0,8)+(s.match(/\d+/)?.[0]||'1').padStart(2,'0');
   }
   if(s.startsWith('半'))return s.endsWith('月')?add(base,15):'';
   const count=parseInt(s,10);
   if(!count||count>3650)return '';
   if(!s.endsWith('月'))return add(base,count*(s.endsWith('周')?7:1));
   const start=date(base);start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()+count);
   const next=new Date(start);next.setUTCMonth(next.getUTCMonth()+1);next.setUTCDate(0);
   start.setUTCDate(Math.min(+base.slice(-2),next.getUTCDate()));return iso(start);
 }
 function pauseIntent(text){
   const q=String(text).normalize('NFKC').replace(/\s/g,'');
   if(/暂停学习计时|暂停一下音乐|暂停番茄钟|恢复专注|恢复配饰|恢复装扮|恢复轮换|恢复数据|恢复上一|恢复原来|暂停计时|恢复计时|暂停倒计时|暂停音乐|恢复音乐|恢复默认|暂停朗读|恢复朗读|暂停播放|恢复播放|恢复日常|恢复原|暂停录音|恢复备份|恢复上次的?顺序|恢复之前的?顺序|暂停动画/.test(q))return false;
   if(/^(?:暂停|先暂停|先不学|先不排|暂时不学|停一下|恢复|休息一下|继续)[吧了。！!]*$/.test(q))return false;
   if(/今天.*(?:不学|不排).*明天(?:再|接着|继续)?学/.test(q)&&!/(科|这节|这门|英语|物理|语文|化学|生物|数学|地理|历史|政治|纸书|实体书)/.test(q))return false;
   if(/^(?:恢复学习|恢复排课|恢复上课|恢复计时|暂停一下|暂停一会儿?|暂停陪学|暂停阅读|暂停一下计时)$/.test(q))return false;
   if(/^(?:我想|请|帮我|给我|我要|麻烦你|可以|直接|把|先|现在|那|就)*恢复.{1,60}$|^.{1,60}(?:恢复|继续排课)[吧了。！!]*$/.test(q))return true;
   return /暂停|暂缓|先停(?:一|两|几|到|\d|下|吧|了)|暂时停|不想学了|先不想学|暂时不安排|暂时不要安排|停排|停课|停学|停一停|停一下|停掉|停几天|先放一放|先放放|先搁置|恢复.{0,30}(?:课|学|排|书)|(?:等我|再|现在|整科|这科|这一科|这个学科|这门课)恢复|^(?:lumo|Lumo|录梦|罗梦).{0,5}恢复|(?:排课|课程|学习|学科|小节|纸书|实体书).*恢复|重新排上|重新加入课表|重新开始排|取消暂停|(?:暂时|先|这段时间|最近|现在)(?:都)?(?:不想学|不用学|不学|别学|不要学|不要排|别排|不排|不用排|不安排)|先别给我排|(?:别|不要|不用)(?:再|给我)*(?:安排|排)(?!课表顺序)|(?:下个?月|下周|明天|后天|号|日).{0,6}再(?:给我)?排课/.test(q)||/有哪些.*停|哪些.*暂停/.test(q);
 }
 function pauseAction(input,text='',choice=null){
   const {base,rules={},current='',history=[]}=input;
   if(!choice&&!pauseIntent(text))return null;
   const items=pauseTargets(input);
   const clean=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s《》「」“”"'，。？！,!?、·：:—-]/g,'');
   const q=clean(text).replace(/^(?:lumo|录梦|录冒|罗梦|罗猫|那个|嗯|哦|啊|嘿|你好|从现在开始|现在开始|现在|可以|你给我|请你|帮忙|我想|我要|我想要|麻烦你|你能不能|那就)+/,''),active=items.filter(x=>x.until);
   const desc=x=>x.kind==='学科'?x.title+'整科':x.kind==='小节'?x.subject+' · '+x.unit+' · '+x.title:
     x.kind==='纸书小节'?x.unit+' · '+x.title:x.title+'（实体书）';
   const when=d=>d==='manual'?'手动恢复':d+' 起恢复';
   if(!choice&&/别把.*暂停|不要把.*暂停|别把.*恢复|不要把.*恢复|并不想|不是让你|没有让你|怎么|如何|能否设置|是否支持|要是|如果|假如|可以吗$|支持吗|不要暂停|不想暂停|别暂停|不用暂停|不要恢复|别恢复|不用恢复|不想恢复|不要停|别停|不暂停|不会|为什么|会怎样|会不会/.test(q)&&!/(请|帮我|给我|把).+可以吗$/.test(q))
     return {error:'课表未改。可以说“暂停物理一周”或“恢复物理排课”。'};
   if(!choice&&/哪些|什么课|暂停列表|暂停记录|暂停的课[程有哪些]*$|暂停管理|管理暂停/.test(q)&&!/恢复|取消/.test(q))
     return {error:active.length?'已暂停：'+active.slice(0,8).map(x=>desc(x)+'（'+when(x.until)+'）').join('、')+(active.length>8?'等 '+active.length+' 项。':'。'):'当前没有暂停的课程。'};
   let item,until;
   if(choice){
     item=items.find(x=>x.key===choice.key);
     until=choice.until;
   }else{
     const restart=(/取消暂停|恢复|重新排上|重新加入课表|重新开始排/.test(q)||q.includes('继续排课')&&!q.includes('暂停'))&&!/暂停到|暂停至|先暂停|暂时不|先不学|等我|再恢复|再排|再给我排|停到|停一|先不排|先不学/.test(q);
     const whole=/整科|整门|整个学科|这一科|全部课程|所有课程|整门课|一整科|整个科目/.test(q);
     const onlyBook=!whole&&/实体书|纸质书|纸书|这本书|那本书/.test(q);
     const onlyLesson=/这[一]?节|那[一]?节|小节|第[一二三四五六七八九十\d]+节/.test(q);
     const subjects=items.filter(x=>x.kind==='学科'&&q.includes(clean(x.title))&&!/^(?:照常|正常|继续排|不用动|不变|照旧)/.test(q.split(clean(x.title)).at(-1))).filter((x,_,a)=>!a.some(y=>y!==x&&clean(y.title).includes(clean(x.title))));
     if(subjects.length>1)return {error:'请一次选一门学科，其他安排没有改动。'};
     const subject=subjects[0]?.subject;
     if(whole&&subject&&!onlyLesson)item=subjects[0];
     const pool=items.filter(x=>(!subject||x.subject===subject)&&x.kind!=='学科'&&(!onlyBook||/书/.test(x.kind))&&(!onlyLesson||x.kind.includes('小节')));
     function named(query){
       const found=pool.filter(x=>{
         const name=clean(x.title);
         if(name.length<2||!query.includes(name)||x.key==='paper:chain'&&!/英语(?:实体书|纸书)/.test(query))return false;
         if(x.kind==='纸书小节'&&!query.includes(clean(x.unit))&&!onlyLesson)return false;
         return name!==clean(subject)||onlyLesson||onlyBook;
       });
       const longest=Math.max(0,...found.map(x=>clean(x.title).length));
       return found.filter(x=>clean(x.title).length===longest);
     }
     let matches=item?[]:named(q.replace(/(?:一段|这段|过段|过些|学习)时间/g,''));
     if(matches.length>1)matches=matches.filter(x=>q.includes(clean(x.unit))&&x.unit);
     if(matches.length===1)item=matches[0];
     if(!item&&/这门|这科|整科|这个学科|这一科|整个学科/.test(q)&&!onlyLesson&&!onlyBook&&!subject){
       const here=items.find(x=>x.key==='lesson:'+current);
       if(here)item=items.find(x=>x.kind==='学科'&&x.subject===here.subject);
     }
     if(!item&&onlyLesson){
       const explicit=q.match(/第([一二三四五六七八九十\d]+)节/);
       const lessons=pool.filter(x=>x.kind==='小节'&&(subject||x.key==='lesson:'+current));
       if(explicit){
         const chapter=q.match(/第([一二三四五六七八九十\d]+)章/);
         const units=[...new Set(lessons.map(x=>x.unit))].filter(u=>!chapter||spokenNumber(u.match(/第([一二三四五六七八九十\d]+)章/)?.[1]||'')===spokenNumber(chapter[1]));
         if(units.length===1)item=lessons.filter(x=>x.unit===units[0])[spokenNumber(explicit[1])-1];
       }else if(!matches.length){
         const term=q.replace(/^(?:请|帮我|给我|把|我想|先|暂停|恢复|暂时|学习|排课|一下|将|今天)+/,'').replace(/(?:这|那)一?节.*$|小节.*$/,'').replace(clean(subject),'').replace(/^的/,'');
         const partial=term.length>1?pool.filter(x=>x.kind.includes('小节')&&clean(x.title).includes(term)):[];
         const exact=partial.filter(x=>clean(x.title.split(/[—：:]/).at(-1))===term);
         const fuzzy=exact.length?exact:partial;
         if(fuzzy.length===1)item=fuzzy[0];
         else if(!term&&/这[一]?节/.test(q))item=lessons.find(x=>x.key==='lesson:'+current);
       }
     }
     if(!item&&onlyBook&&!onlyLesson){
       const books=pool.filter(x=>x.kind==='实体书'&&!x.key.startsWith('volume:'));
       if(books.length===1&&/^(?:英语)?(?:实体书|纸书|纸质书|这本书|那本书)$/.test(q.replace(/^(?:暂停|恢复|请|帮我|把|给我|先)+/,'').replace(/(?:一周|一天|一个月|排课|学习|吧|了)$/,'')))item=books[0];
       if(!item&&subject&&books.length===1&&/实体书|纸书/.test(q)&&!/[《「“]/.test(text)&&
          /^(?:暂停|恢复|等我|请|帮我|把|的|先|给我|这本|本|最近|暂时|(?:不|不要|别)(?:学|排)|实体书|纸书|纸质书)+(?:$|到|至|[一二三四五六七八九十两0-9]|下周|明天|后天|等我|排课|学习|了|吧)/.test(q.replace(clean(subject),'')))item=books[0];
     }
     if(!item&&!onlyBook&&!onlyLesson&&subject&&!/第.+[课章节]|单元|章节|这本|那本|《|》|这一课|这课|其中|只把.+的|只暂停.+的/.test(text)){
       const rest=q.replace(clean(subject),'').replace(/^(?:请|暂时|把|先|能不能|还是|现在|可以|继续排课|我|帮我|给我|麻烦|直接|最近|先不学|不学|别排|不要排|暂停|恢复|停止|停排|这段时间|的|这门|这一门|那门|所有|整个|这个|这科|整科|课程|课表|课|排课|安排|学习|学科|科目|先不排|取消|重新排上|都|搁置|放一放|放放|下次|说了?)+/,'');
       const unchanged=items.some(x=>x.kind==='学科'&&rest.startsWith(clean(x.title))&&/^(?:照常|正常|继续排|不用动|不变|照旧)/.test(rest.slice(clean(x.title).length)));
       if(!rest||unchanged||/^(?:其[他它](?:学)?科|不|别|[一二三四五六七八九十两]|[0-9]|下|到|至|直到|恢复|几|等|再|半|全|今天|明天|后天|今年|明年|吧|了|一个|这周|本周|后面|先|暂|星期|周|最近|手动|停)/.test(rest))item=subjects[0];
     }
     if(!item&&restart&&!onlyBook&&!onlyLesson&&!subject&&active.length===1&&/^(?:请|帮我|给我|现在|那就|把)*(?:恢复|取消暂停)(?:上次|刚才|之前|这门|那门|它|暂停|的|课|排课|学习|吧|了)*$/.test(q))item=active[0];
     if(!item&&!subject&&/它|刚才|这个|那个|上一节|那节|这科|这门/.test(q)){
       const prior=clean(history.at(-1));
       const last=named(prior);
       if(last.length===1&&!whole)item=last[0];
       else if(!onlyBook&&!onlyLesson){
         const priorSubjects=items.filter(x=>x.kind==='学科'&&prior.includes(clean(x.subject)));
         if(priorSubjects.length===1)item=priorSubjects[0];
       }
     }
     if(!item)return {error:'请说清要调整的学科、书名或小节。重名时加上学科和单元，原课表未改。'};
     const timeText=q.replace(clean(item.title),'');
     const manual=/等我|我说|手动|另行通知|先不恢复|暂不恢复/.test(timeText);
     until=manual?'manual':pauseDate(String(text).normalize('NFKC').replace(/\s/g,'').replace(item.title,''),base);
     if(!until)return {error:'请给一个明确的恢复日期，例如“下周一”或“2027年1月20日”。原安排未改。'};
     if(restart&&until==='manual'&&!manual)until='';
     if(!restart&&until==='manual'&&!manual&&/到$|直到$|至$|指定日期/.test(timeText))until=null;
   }
   if(!item)return {error:'找不到这门课，课表未改。'};
   if(until!==''&&!holds(until,base))return {error:'请选择今天之后的有效恢复日期，原课表未改。'};
   if(!until&&!item.until)return {error:desc(item)+'当前没有单独暂停。'};
   const data=paperState(input.value),next={...rules};
   const name=desc(item),isSubject=item.kind==='学科';
   const match=p=>isSubject?p.subject===item.subject:item.key==='paper:'+p.id;
   const block=item.key==='paper:chain'||isSubject&&item.subject==='英语'||/^(volume|row):/.test(item.key);
   if(until)next[item.key]=until;else delete next[item.key];
   let changed=false,advice='';
   const attached=data.chain&&chain.ids(data.chain);
   for(const p of data.plans)if(!p.removed&&!attached?.has(p.id)&&(match(p)||item.key.startsWith('outline:'+p.id+'/'))){
     if(until&&data.active?.plan===p.id){
       p.savedSeconds=paperSeconds(data.active,input.now);data.active=null;changed=true;
     }
     if(!isSubject&&match(p)&&p.paused){p.paused=false;changed=true}
     if(p.once&&!data.logs.some(l=>l.plan===p.id)&&p.start<base&&!until){p.start=base;changed=true}
   }
   if(block&&data.chain){
     const g=chain.next(data.chain),fixed=input.fixed||[],limits=input.limits||{};
     if(until&&g?.since&&chain.suspended(g,next,base)){
       // A preview must not stop the live timer until the change is confirmed.
       data.chain=JSON.parse(JSON.stringify(data.chain));
       chain.act(data,'pause',{base,now:input.now??Date.now()});
       changed=true;
     }
     if(!until&&chain.suspended(g,rules,base)&&!chain.suspended(g,next,base)){
       const move=chain.rollover(data,base,fixed,limits,next,true);
       if(move?.updated){
         Object.assign(data,move.updated);changed=true;
         advice='下一段从 '+chain.next(data.chain).date+' 开始。';
         if(move.result.groups)advice+='原期限内还有 '+move.result.groups+' 个完整时段待排。';
       }else if(move?.error)advice=move.error;
     }else if(until&&until!=='manual'&&g){
       const forecast=chain.schedule(data.chain,base,{fixed,limits,releaseRules:next});
       if(forecast.groups)advice='按现有时间，预计有 '+forecast.groups+' 个完整时段待排，任务会保留。';
     }
   }
   const parent=!isSubject&&(holds(next['subject:'+item.subject],base)||
      item.key.startsWith('outline:')&&holds(next['paper:'+item.key.slice(8,32)],base)||
      /^(volume|row):/.test(item.key)&&holds(next['paper:chain'],base)||
      item.key.startsWith('row:')&&holds(next['volume:'+item.unit],base));
   const note=(parent?'所属学科或书仍暂停，恢复后才会排入。':block&&data.chain?'连续纸书保留原顺序，遇到暂停的内容会等它恢复。':'')+advice;
   const msg=until?name+'暂停排课，'+when(until)+'。':name+'已恢复排课。';
   const detail=(until?'暂停 '+name+'，'+when(until)+'。':'恢复 '+name+' 的排课。')+note+'保留原进度，其他学科照常排课。';
   return {key:item.key,until,rules:next,detail,reply:msg+note,paper:changed?JSON.stringify(data):''};
 }
 function deferRequest(text,names,base,call,history){
   const q=String(text).normalize('NFKC').replace(/[\s,，。!！、]/g,'');
   const tool=call?.name==='deferToday';
   const move=/顺延|延顺|推迟|延后|推后|后移|往后|晚一[天日]|推到|留到|放到|挪|移到|调到|改到|推至|移至|放在|安排到|排到|推给|放明天|留给明天|延到/;
   const learning=/课|学习|要学|该学|没学|没上完|复习|内容|任务|待办|课表|安排|计划|功课|进度/;
   const later=/明[天日](?:再|接着|继续|才|开始|来|一起|补|接着再)*(?:学|看|做|读|上课|上完|补|继续|接着)/;
   const origin=/今[天日儿晚]|剩下|剩余|余下|还没[学做完]|没[学做上]完|未[学做完]/;
   const tomorrow=/明[天日]|明儿|(?:后|推迟|延后|延顺|顺延|推|挪|晚|后移)(?:移|延|推|挪|拖|顺延|了)?(?:一|1)天/;
   const shorthand=/^(?:那|就|都|请|帮我|把它们?|剩下的?|还是|全部)*(?:顺延到?|延顺到?|推迟到?|往后推|延后到?|挪到|推到|留到|放到)?(?:明天|一天|1天)(?:再学|再做|继续|吧|了)*[?？]?$/;
   const previous=String(history?.at(-1)||'');
   const context=shorthand.test(q)&&(move.test(q)||later.test(q))&&origin.test(previous)&&
     (learning.test(previous)||/学什么|学哪些/.test(previous))&&
     !/考试|倒计时|固定|开考|提醒|闹钟|作业|只把|仅|除了?|其中|第[一二三四五六七八九十\d]|这节|那节|纸书|实体书/.test(previous);
   const skip=/今天(?:先|就|暂时)?(?:不学|不上课|休息|没时间|学不完|学不了|没空)/;
   const direct=(context||move.test(q)||later.test(q)||skip.test(q)||/明天起再继续|明天再继续/.test(q))&&(learning.test(q)||skip.test(q)||context);
   if(!tool&&!direct)return null;
   if(/是不是|是否|能不能顺延|可以顺延吗|有没有|支持|功能|怎么|如何/.test(q)&&!/(?:请|帮我|给我|把|将)/.test(q))return null;
   if(/如果|假如|假设|要是|举例|比如|怎么|如何|为什么|已经|有没有|支持|能不能这样|会不会|会怎样|哪天|几号|功能|取消|撤销|不要|别|不用|不想|不需要|不可以|不能(?!帮我|把|将)|不是|不顺延|不延顺|不推迟|不挪|不改|不延后|不打算|能做什么/.test(q))return null;
   if(/开考|考试|考期|倒计时|截止|学完目标|目标日期|提醒|闹钟|会议|作业提交|交作业|计时|背诵卡|明天的.+今天|上班|工作任务|什么|哪些|有多少|几节|几门|多久|查看|看看|打开|查询|区别|比较|还剩多少/.test(q))return null;
   if(!tomorrow.test(q)||(!origin.test(q)&&!context&&!/^(?:把|将|请|帮我|给我|都|全部)*(?:课程|学习任务|学习内容|课表|任务|功课)(?:都|全部)?(?:顺延|延顺|延后|推迟|往后推|挪到|推到)/.test(q)))return null;
   if(tool&&(Object.keys(call).length!==1||!direct&&!learning.test(q)))return null;
   if(/后天|昨天|明晚|明早|明天[早晚上下午]|周[一二三四五六日]|星期|[0-9一二三四五六七八九十](?:月|日|号|点|小时|分钟)|[二两三四五六七八九十2-9]天|(?:明天|明日).*(?:到|挪|移|改)今[天日]/.test(q))return null;
   if(names.some(n=>n&&(q.includes(n)||context&&previous.includes(n)))||/物理|化学|英语|生物|政治|地理|历史|数学|语文|信息技术|只把|只要|只推|只挪|仅|除了?|其中|这[节门个项]|那[节门个项]|第一|最后一|固定|纸书|实体书|[一二三四五六七八九十\d]+[节门个项]|(?:的|把|将|今天)(?:复习|错题|闪卡|背诵|练习)(?:课|任务|题|内容)?(?:改|挪|移|推|顺延|延顺|明天|留到|放到)/.test(q))
     return {error:'可以顺延今天全部未完成的学习任务。你指定了部分内容，暂时保留原安排。'};
   return {deferToday:true,target:add(base,1)};
 }
 function route(text,names,base,prev,call=null,history=[],cloud=true){
   if(!call&&/^(?:请|帮我|给我)*(?:撤销|取消)(?:刚才|上次|今天|这次)?的?(?:延顺|顺延|延期|推迟)(?:安排)?[吧。！!]*$/.test(text.trim()))return {undo:true,deferOnly:true};
   const delay=deferRequest(text,names,base,call,history);
   if(delay)return delay;
   if(call?.name==='deferToday')return null;
   const goalIntent=goalRequest(text,prev);
   if(call){
     if(call.name==='goalDate'){
       if(Object.keys(call).sort().join(',')!=='date,kind,name,subject'||!['paper','learn','review'].includes(call.kind)||typeof call.subject!=='string'||typeof call.date!=='string')return null;
       return goal(text,names,base,prev,call,history);
     }
     if(call.name==='fallback'&&replanRequest(text))return {replan:true};
     if(goalIntent&&(call.name==='fallback'||call.name==='examDate'))return goal(text,names,base,prev,null,history);
     if(call.name==='dailyTime'&&Object.keys(call).length===2&&Number.isInteger(call.minutes)&&call.minutes>0&&call.minutes<=480)return {daily:call.minutes};
     const parsed=modelCalendar(call,names,base);
     if(parsed?.key==='exam')parsed.draft={subject:parsed.subject,date:parsed.value.slice(0,10),clock:parsed.value.slice(11)};
     return parsed;
   }
   if(goalIntent){
     if(cloud&&!prev?.goal)return {delegate:true};
     return goal(text,names,base,prev,null,history);
   }
   if(!cloud&&replanRequest(text))return {replan:true};
   const c=conversation(text,names,base,prev?.goal?null:prev);
   if(c?.key==='exam')c.draft={subject:c.subject,date:c.value.slice(0,10),clock:c.value.slice(11)};
   return c;
 }
 function modelCalendar(call,subjects,base=today()){
   if(!call||typeof call!=='object')return null;
   if(call.name==='replan'&&Object.keys(call).length===1)return {replan:true};
   if(call.name!=='examDate'||Object.keys(call).length!==3||!subjects.includes(call.subject)||typeof call.date!=='string'||
     !/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(call.date)||!valid(call.date.slice(0,10))||call.date.slice(0,10)<base)return null;
   return {subject:call.subject,key:'exam',value:call.date};
 }
 function navigate(op,view,d){
   if(op==='home')return [view,today()];
   if(op==='prev'||op==='next')return [view==='今天'?'日':view,shift(d,view,op==='prev'?-1:1)];
   if(op.startsWith('view'))return [op.slice(4),op==='view今天'?today():d];
   if(op.length===7)return ['月',op+'-01'];
   return [view==='今天'&&op!==today()?'日':view,op];
 }
 return {holds,outlineRows,paperReady,paperTopic,pauseIntent,pauseTargets,pauseAction,chain,route,deferPlan,undoDefer,restatement,goalRequest,replanRequest,paperTurn,conversation,modelCalendar,paperLabel,paperDays,paperState,paperSeconds,paperIntent,fixedRows,pinnedEditor,parseCommand,add,diff,today,valid,time,views,countdown,project,span,shift,face,render,navigate};
})();
if(typeof module!=='undefined')module.exports=StudySchedule;
