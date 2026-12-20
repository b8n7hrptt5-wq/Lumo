'use strict';
// Day keys use local calendar dates. Arithmetic is in UTC to avoid DST drift.
const StudySchedule=(()=>{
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
     return {id:p.id,subject:name(p.subject)?p.subject.trim():p.name.trim(),name:p.name.trim(),start:p.start,days:p.days,minutes:p.minutes,once:!!p.once,paused:!!p.paused,
       skip:Array.isArray(p.skip)?p.skip.filter(valid):[]};
   });
   const logs=input.logs.map(l=>{
     ok(id(l.id)&&!seen.has(l.id)&&id(l.plan)&&name(l.name)&&valid(l.day)&&num(l.seconds,1,86400)&&typeof l.note==='string'&&l.note.length<=500);
     seen.add(l.id);
     return {id:l.id,plan:l.plan,subject:name(l.subject)?l.subject:l.name,name:l.name,day:l.day,seconds:l.seconds,note:l.note};
   });
   const a=input.active;
   if(a)ok(plans.some(p=>p.id===a.plan)&&valid(a.day)&&num(a.goal,60,28800)&&num(a.elapsed,0,a.goal)&&num(a.since,0,8640000000000000));
   return {plans,logs,active:a?{plan:a.plan,day:a.day,elapsed:a.elapsed,goal:a.goal,since:a.since}:null};
 }
 function paperDays(value,start,budget,limits={},fixed=[],used=0,weeks=8){
   const {plans,logs,active}=paperState(value);
   const days={},occupied={},done=new Set(),missed=[];
   if(!plans.length&&!logs.length)return {days,missed};
   const spend=(day,n)=>occupied[day]=(occupied[day]||0)+n;
   const put=(day,item)=>{(days[day]??=[]).push(item);spend(day,item.minutes);done.add(day+item.plan)};
   for(const f of fixed)if(valid(f.day))spend(f.day,f.minutes);
   spend(start,used);
   for(const l of logs)put(l.day,{plan:l.plan,name:paperLabel(l),minutes:Math.ceil(l.seconds/60),past:true,log:l.id});
   if(active){
     const p=plans.find(p=>p.id===active.plan);
     put(active.day,{plan:p.id,name:paperLabel(p),minutes:active.goal/60,active:true});
   }
   const monday=add(start,-((date(start).getUTCDay()+6)%7));
   const free=d=>(limits[d]??budget)-(occupied[d]||0);
   const sorted=plans.filter(p=>!p.paused).sort((a,b)=>Number(b.once)-Number(a.once)||b.days-a.days||b.minutes-a.minutes);
   for(let w=0;w<weeks;w++){
     const week=Array.from({length:7},(_,i)=>add(monday,7*w+i));
     for(const p of sorted){
       if(p.start>week[6]||p.once&&!week.includes(p.start))continue;
       const target=p.once?1:p.days;
       const placed=week.filter(d=>done.has(d+p.id));
       const choices=week.filter(d=>d>=p.start&&d>=start&&(!p.once||d===p.start)&&!p.skip.includes(d)&&!done.has(d+p.id));
       // Prefer spaced days. If one is full, move to its closest available neighbour.
       for(let j=placed.length;j<target;j++){
         const initial=p.start>week[0]?diff(p.start,week[0]):0;
         const ideal=p.once?p.start:add(week[0],initial+Math.floor((7-initial)*j/target));
         const slots=choices.filter(d=>!done.has(d+p.id)&&free(d)>=p.minutes);
         if(!slots.length){
           if(w===0)missed.push({plan:p.id,name:paperLabel(p),count:target-j,minutes:p.minutes});
           break;
         }
         slots.sort((a,b)=>Math.abs(diff(a,ideal))-Math.abs(diff(b,ideal))||free(b)-free(a)||a.localeCompare(b));
         put(slots[0],{plan:p.id,name:paperLabel(p),minutes:p.minutes});
       }
     }
   }
   return {days,missed};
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
 function project(groups,start,minutes,used=0,limits={},now=new Date(),fixed=[],paper=null){
   const calendar=new Map(),queue=[],stats=[];
   const put=(d,item)=>{if(!calendar.has(d))calendar.set(d,[]);calendar.get(d).push(item)};
   const reserved=new Map();
   for(const r of fixedRows(fixed)){
     reserved.set(r.day,(reserved.get(r.day)||0)+r.minutes);
     put(r.day,{fixed:true,pin:r.id,title:r.title,minutes:r.minutes,at:r.at});
   }
   const paperPlan=paperDays(paper,start,minutes,limits||{},fixedRows(fixed),used,105);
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
       const q=queue[ix],{item,stat,end,exam,due}=q;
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
       s.enabled===false?[0,'未参与排课']:!s.tasks.length?[1,'已完成当前任务']:
       !s.due?[0,'待设日期']:s.unknown?[0,'暂无法估算']:s.gap?[5,'还差约 '+time(s.gap)]:
       margin>14?[1,'很宽裕']:margin>=1?[2,'来得及']:[3,'注意时间'];
     s.rank=rank;s.label=label;
   }
   const urgent=stats.filter(s=>s.need&&s.due).sort((a,b)=>b.gap-a.gap||b.rank-a.rank||a.due.localeCompare(b.due))[0];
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
     if(t.paper)return '<button type="button" class="scheduleItem" data-paper="'+(t.log?'log:'+t.log:d===base||t.active?'study:'+t.plan:'home')+'"><span>'+escape(t.title)+'</span><small>'+time(t.minutes)+' · '+(t.past?'已完成':t.active?'继续陪学':d===base?'拿出实体书 ›':'预计')+'</small></button>';
     if(t.pin)return '<div class="scheduleItem">'+content+'<small>'+time(t.minutes)+'</small><button type="button" data-unpin="'+t.pin+'">删除</button></div>';
     return t.id==null?'<div class="scheduleItem">'+content+'</div>':button('item'+t.id,content,'class="scheduleItem"');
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
   if(/^(?:撤销|取消)(?:刚才|上次)(?:的)?(?:那次|那次修改|修改|时间设置|日历调整|考试设置|日历设置)?$/.test(q))return {undo:true};
   let m=q.match(/^(每天|每日|刚才说错了[，,]?)(?:改成|改为|设为|是)?(?:学习|学|安排)?(\d{1,3})分钟$/);
   if(m)return +m[2]>0&&+m[2]<=480?{daily:+m[2],correction:m[1].startsWith('刚才')}:{error:'每天可设置 1 到 480 分钟。'};
   m=q.match(/^(?:以后打开日历先看|以后日历默认看)(今天|日|周|月|年)(?:历|视图)?$/);
   if(m)return {view:m[1]};
   m=q.match(/^(?:以后|日历)?默认(?:显示|看|打开|设为|改成)(今天|日|周|月|年)(?:历|视图)?$/);
   if(m)return {view:m[1]};
   m=q.match(/^(?:给我看|查看|打开)(.+?)(?:的)?(?:日历|安排)?$/);
   if(m&&dateFor(m[1]))return {browse:dateFor(m[1])};
   m=q.match(/^(今天|明天|后天)(?:我)?(?:只剩|只能学|只能学习|能学|可以学|可学|有)(\d{1,3}|十)分钟(?:了)?$/);
   if(m)return +m[2]>480?{error:'每天最多可安排 480 分钟。'}:{date:dateFor(m[1]),minutes:m[2]==='十'?10:+m[2]};
   const subject=subjects.slice().sort((a,b)=>b.length-a.length).find(s=>q.startsWith(s));
   if(!subject)return null;
   const rest=q.slice(subject.length).replace(/[，,](?:原来的?)?(?:复习|学完)(?:目标|截止日)?(?:不变|别动|不动)$/,'');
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
 function navigate(op,view,d){
   if(op==='home')return [view,today()];
   if(op==='prev'||op==='next')return [view==='今天'?'日':view,shift(d,view,op==='prev'?-1:1)];
   if(op.startsWith('view'))return [op.slice(4),op==='view今天'?today():d];
   if(op.length===7)return ['月',op+'-01'];
   return [view==='今天'&&op!==today()?'日':view,op];
 }
 return {paperLabel,paperDays,paperState,paperSeconds,paperIntent,fixedRows,pinnedEditor,parseCommand,add,diff,today,valid,time,views,countdown,project,span,shift,face,render,navigate};
})();
if(typeof module!=='undefined')module.exports=StudySchedule;
