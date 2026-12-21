'use strict';
// The school timetable is a sequence, not a set of independent recurring plans.
// Keep the state JSON-only so WKWebView and JavaScriptCore use identical rules.
const BookBlocks=(()=>{
 const clone=x=>JSON.parse(JSON.stringify(x));
 const check=(ok,msg='纸书课表不完整，已保留原记录。')=>{if(!ok)throw Error(msg)};
 const date=d=>new Date(d+'T00:00:00Z');
 const iso=d=>d.toISOString().slice(0,10);
 const valid=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(+date(d))&&iso(date(d))===d;
 const plus=(d,n)=>iso(new Date(+date(d)+n*86400000));
 // Shanghai has no daylight-saving transitions during the course.
 const local=(now=Date.now())=>new Date(now+28800000).toISOString();
 const today=now=>local(now).slice(0,10);
 const minute=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
 const weekday=d=>date(d).getUTCDay()||7;
 const total=rows=>rows.reduce((n,r)=>n+r.minutes,0);
 const key=()=>Array.from({length:3},()=>Math.floor(Math.random()*4294967296).toString(16).padStart(8,'0')).join('');
 const text=s=>typeof s==='string'&&s.trim()&&s.length<=96;
 const id=s=>typeof s==='string'&&/^[0-9a-f]{24}$/.test(s);
 const series=['','Prepare','Vocabulary in Use','Key English Words','Grammar in Use','Reading Explorer','Great Writing','附录 · 听说与测评'];
 const label=r=>r.book+' · '+r.parts.map(p=>p.label).join('、');
 const kept=(g,r)=>g.removed?.includes(r.id)?r.parts.slice(0,g.marks.filter(m=>m.id===r.id).length):r.parts;
 const parts=g=>g.rows.flatMap(r=>kept(g,r).map(p=>({id:r.id,book:r.book,...p})));
 const marked=(g,p)=>g.marks.find(m=>m.id===p.id&&m.partOrder===p.partOrder);
 const pending=g=>parts(g).filter(p=>!marked(g,p));
 const measured=(g,p,day)=>(g.sessions||[]).reduce((n,s)=>n+(s.id===p.id&&s.partOrder===p.partOrder&&(!day||s.day===day)?s.end-s.at:0),0);
 const remaining=(g,p)=>{
   const estimate=g.estimate;
   const spent=measured(g,p);
   if(estimate?.id===p.id&&estimate.partOrder===p.partOrder)return estimate.minutes-Math.floor((spent-estimate.spent)/60000);
   return p.minutes-Math.floor(spent/60000);
 };
 const budget=(g,p)=>Math.max(1,remaining(g,p));
 const next=c=>c.blocks.find(g=>g.size>g.marks.length);
 const cursor=g=>g&&pending(g)[0];
 const first=c=>next(c)||c.blocks[c.blocks.length-1];
 // In the grouped file one native plan covers all child IDs for a day.
 const ids=c=>new Set(c.blocks.flatMap(g=>g.nativePlanId?[g.nativePlanId]:g.rows.map(r=>r.id)));
 const complete=(g,r)=>g.marks.some(m=>m.id===r.id&&m.partOrder===r.parts.length);
 // Build a read-only index. A task may contain several parts and span two dates.
 // Only its last check earns one completed task. Recurring books have no finite total.
 function studyDays(data){
   // Block logs are aggregates. Report each measured interval once, on its
   // actual day. Unattributed legacy time stays on its original log.
   const days=new Map();
   const get=day=>{
     if(!days.has(day))days.set(day,{day,ms:0,parts:0});
     return days.get(day);
   };
   for(const g of data?.chain?.blocks||[]){
     let known=0;
     for(const s of g.sessions||[]){get(s.day).ms+=s.end-s.at;known+=s.end-s.at}
     for(const m of g.marks)get(m.day).parts++;
     if(g.elapsed>known&&g.log){
       const log=data.logs.find(l=>l.id===g.log);
       if(log)get(log.day).ms+=g.elapsed-known;
     }
   }
   return [...days.values()].map(({day,ms,parts})=>({day,seconds:Math.round(ms/1000),parts}));
 }
 function catalog(data){
   const c=data.chain,groups=new Map(),attached=new Set(),ordinary=[];
   const info={books:[],ordinary,studyDays:studyDays(data),days:0,completedDays:0,done:0,total:0,minutes:0,current:'',day:''};
   const active=c&&next(c),point=cursor(active);
   if(point){info.current=point.book+' · '+point.label;info.day=active.waiting?'待排':active.date}
   for(const g of c?.blocks||[]){
     const shown=g.rows.filter(r=>!g.removed?.includes(r.id));
     if(shown.length){info.days++;if(shown.every(r=>complete(g,r)))info.completedDays++}
     for(const r of g.rows){
       attached.add(g.nativePlanId||r.id);
       if(g.removed?.includes(r.id))continue;
       if(!groups.has(r.book))groups.set(r.book,{id:r.id,title:r.book,subject:'英语',series:g.nativePlanId?series[r.stream]||'其他':'',stream:r.stream,done:0,started:false,lines:[]});
       const book=groups.get(r.book),marked=g.marks.filter(m=>m.id===r.id),done=marked.length===r.parts.length;
       const current=r.id===point?.id,day=done?marked.at(-1).day:g.waiting?'待排':g.date;
       book.lines.push({id:r.id,label:r.parts.map(p=>p.label).join('、'),day,current,done,part:marked.length,size:r.parts.length});
       if(marked.length||g.starts.some(s=>s.id===r.id))book.started=true;
       info.total++;info.minutes+=r.parts.slice(marked.length).reduce((n,p)=>n+budget(g,{...p,id:r.id}),0);
       if(done){book.done++;info.done++}
     }
   }
   info.books=[...groups.values()];
   if(info.books.some(b=>b.series)){
     const rank=new Map(info.books.map((b,i)=>[b.title,i]));
     const order=b=>rank.get(b.title.replace(/ 练习册$/,''))??rank.get(b.title);
     info.books.sort((a,b)=>a.stream-b.stream||order(a)-order(b));
   }
   const logs=new Map();
   for(const l of data.logs)if(!l.block){
     if(!logs.has(l.plan))logs.set(l.plan,[]);
     logs.get(l.plan).push(l);
   }
   for(const p of data.plans)if(!p.removed&&!attached.has(p.id)){
     const rows=logs.get(p.id)||[],live=data.active?.plan===p.id;
     const last=rows.reduce((a,b)=>!a||b.day>a.day?b:a,null);
     const count=rows.length;
     const outline=p.outline||[],marked=outline.filter(r=>r.done).length;
     const pending=outline.find(r=>!r.done);
     const progress=outline.length?marked+' / '+outline.length+' 节'+(pending?' · 下一节 '+pending.title:' · 已学完'):'';
     const detail=[progress,p.once?p.start:'每周 '+p.days+' 天',p.once?(count?'已完成':'未完成'):'已学 '+count+' 次',
       live?'陪学中':p.paused?'已暂停':'',last?'上次 '+last.day:'',last?.note].filter(Boolean).join(' · ');
     const state=outline.length?(!pending?'done':marked||live?'reading':'new'):(p.once&&count?'done':count||live?'reading':'new');
     ordinary.push({id:p.id,title:p.name,subject:p.subject,detail,state,titles:outline.map(r=>r.title)});
   }
   return info;
 }
 // Keep source rows and IDs for sync and recovery. Calendar, timer and budget
 // see only the remaining parts plus the exact parts already studied.
 function selections(data,trash=false){
   const groups=new Map(),seen=new Set();
   function add(book,item){
     if(!groups.has(book))groups.set(book,[]);
     groups.get(book).push(item);
   }
   for(const g of data.chain?.blocks||[])for(const row of g.rows){
     seen.add(g.nativePlanId||row.id);
     if(!!g.removed?.includes(row.id)!==trash)continue;
     const marks=g.marks.filter(m=>m.id===row.id);
     const done=marks.length===row.parts.length;
     add(row.book,{id:row.id,title:row.parts.map(p=>p.label).join('、'),day:done?marks.at(-1).day:g.date,done,
       started:!!marks.length,minutes:total(row.parts.slice(marks.length))});
   }
   for(const p of data.plans){
     if(seen.has(p.id)||!!p.removed!==trash)continue;
     const done=p.once&&data.logs.some(l=>l.plan===p.id);
     add(p.subject===p.name?p.name:p.subject+' · '+p.name,{id:p.id,title:p.once?'单次计划':'每周 '+p.days+' 天',day:p.start,done,
       minutes:done?0:p.minutes,locked:p.id===data.active?.plan,recurring:!p.once});
   }
   return Array.from(groups,([book,rows])=>({book,rows}));
 }
 function changeSelection(data,selected,restore=false){
   const ids=new Set(selected);
   check(ids.size,'请先选择书或任务。');
   const copy=clone(data),c=copy.chain;
   let changed=false;
   for(const g of c?.blocks||[]){
     const rows=g.rows.filter(r=>ids.has(r.id));
     if(!rows.length)continue;
     check(!g.since&&!g.gap,'请先暂停英语并核对计时，再修改目录。');
     const removed=new Set(g.removed||[]);
     for(const r of rows){
       check(removed.has(r.id)===restore,'这项安排已变更，请重新选择。');
       if(restore)removed.delete(r.id);else removed.add(r.id);
       ids.delete(r.id);
     }
     if(removed.size)g.removed=[...removed];else delete g.removed;
     g.size=parts(g).length;
     if(g.log&&g.size>g.marks.length){
       copy.logs=copy.logs.filter(l=>l.id!==g.log);delete g.log;
     }
     if(!g.log&&g.size&&g.marks.length===g.size){
       g.log=key();copy.logs.unshift(logFor(g));
     }
     bump(g);changed=true;
   }
   if(changed){
     bump(c);
     try{validate(c,copy.plans)}
     catch(e){
       if(restore)throw Error('后续已有学习记录或日期已改动，恢复会打乱原顺序。请先核对进度。');
       throw e;
     }
   }
   for(const p of copy.plans){
     if(!ids.has(p.id))continue;
     check(p.id!==copy.active?.plan,'请先结束正在陪学的实体书。');
     check(!!p.removed===restore,'这项安排已变更，请重新选择。');
     if(restore)delete p.removed;else p.removed=true;
     ids.delete(p.id);
   }
   check(!ids.size,'没有找到部分任务，原计划未变。');
   return copy;
 }
 // A v2 timetable carries its own windows. A rest or backup day is only
 // reachable by rescheduling. The final optional day requires explicit consent.
 function importWindows(source){
   const {dateWindows,backupDays,restDays,windows}=source;
   check(dateWindows&&Array.isArray(backupDays)&&Array.isArray(restDays)&&windows);
   const slots={...dateWindows};
   if(source.version===3){
     check(restDays.length===12&&new Set(restDays).size===12&&restDays.every(d=>valid(d)&&d.startsWith('2027-')&&weekday(d)===4&&+d.slice(-2)<=7),'休息日与课表不符。');
     check(Object.entries(source.exception||{}).every(([d,x])=>slots[d]===x),'例外时段与课表不符。');
   }
   for(const d of [...restDays,...backupDays]){
     check(valid(d)&&!slots[d]);
     slots[d]=windows[weekday(d)];
   }
   check(source.tasks.every(r=>dateWindows[r.date]&&r.date<=source.plannedFinish)&&
     new Set(source.tasks.map(r=>r.date)).size===Object.keys(dateWindows).length);
   return slots;
 }
 function windowFor(d,extra=false,c){
   if(!valid(d)||d<'2026-12-23'||d>'2028-01-31')return null;
   if(c?.windows){
     if(d>'2028-01-01'||d==='2028-01-01'&&!extra)return null;
     const value=c.windows[d];
     if(!/^15:00-(15:30|16:00|17:00|18:00|19:00)$/.test(value))return null;
     const [at,end]=value.split('-');
     return {at,end,capacity:minute(end)-minute(at)};
   }
   if(d==='2026-12-24')return {at:'15:00',end:'15:30',capacity:30};
   const day=weekday(d);
   if([1,3,5].includes(day))return {at:'15:00',end:'17:00',capacity:120};
   if(day>5&&(d<'2028-01-01'||extra))return {at:'15:00',end:'18:00',capacity:180};
   return null;
 }
 // v3 used to copy weekly windows onto rest days. Keep the stored windows
 // readable (including historical lessons), but never reserve them for catch-up.
 const isRest=(c,d)=>!!c.blocks[0]?.nativePlanId&&d.startsWith('2027-')&&weekday(d)===4&&Number(d.slice(-2))<=7;
 const freeMinutes=(d,fixed,limits)=>Math.max(0,Math.min(480,limits?.[d]??480)-
   (fixed||[]).reduce((n,f)=>n+(f.day===d&&Number.isFinite(f.minutes)?f.minutes:0),0));
 function conflict(d,fixed=[],extra=false,c){
   const win=windowFor(d,extra,c);
   if(!win)return null;
   return (fixed||[]).find(f=>f.day===d&&f.at&&minute(f.at)<minute(win.end)&&minute(f.at)+f.minutes>900);
 }
 function ordered(list,field){
   if(list.every(x=>x[field]==null))return list;
   check(list.every(x=>Number.isInteger(x[field])&&x[field]>0)&&new Set(list.map(x=>x[field])).size===list.length,'行或分段序号重复、不完整。');
   return list.slice().sort((a,b)=>a[field]-b[field]);
 }
 function attach(data,source){
   check([1,2,3].includes(source?.version)&&source.timezone==='Asia/Shanghai'&&source.start==='2026-12-23'&&source.target==='2027-12-31'&&source.deadline===(source.version>=2?'2028-01-01':'2028-01-31')&&Array.isArray(source.tasks),'请选择英语纸书任务数据。');
   const map=new Map(data.plans.map(p=>[p.id,p])),groups=new Map(),seen=new Set();
   const grouped=source.version===3;
   if(grouped){
     check(Array.isArray(source.nativePlans)&&new Set(source.nativePlans.map(x=>x.id)).size===source.nativePlans.length);
     const parents=new Set(source.tasks.map(t=>t.nativePlanId));
     check(parents.size===source.nativePlans.length&&source.nativePlans.every(x=>{
       const original=map.get(x.id);
       return parents.has(x.id)&&original&&original.start===x.start&&original.minutes===x.minutes&&original.name===x.name;
     }),'纸书时段与原计划不一致，未更改课表。');
   }
   for(const x of source.tasks){
     const p=map.get(grouped?x.nativePlanId:x.planId);
     check(p&&p.once&&p.subject==='英语'&&p.start===x.date&&!seen.has(x.planId)&&!p.paused&&!p.skip?.length&&valid(x.date)&&x.date<=source.target&&text(x.book)&&Array.isArray(x.parts)&&x.parts.length&&x.parts.length<=64&&(grouped?!map.has(x.planId):p.minutes===total(x.parts)),'原计划与课表不一致，请检查 '+x.date+' 的 '+x.book+'。');
     seen.add(x.planId);
     if(!groups.has(x.date))groups.set(x.date,[]);
     groups.get(x.date).push(x);
   }
   const blocks=[];
   for(const d of [...groups.keys()].sort()){
     const tasks=ordered(groups.get(d),'order'),blockId=tasks[0].blockId||'en-'+d;
     check(tasks.every(x=>(x.blockId||'en-'+d)===blockId));
     const rows=tasks.map((x,i)=>({id:x.planId,order:i+1,stream:x.stream,book:x.book,
       parts:ordered(x.parts,'partOrder').map((p,j)=>({label:p.label,minutes:p.minutes,partOrder:j+1}))}));
     const nativePlanId=grouped?tasks[0].nativePlanId:null;
     if(grouped)check(tasks.every(t=>t.nativePlanId===nativePlanId&&t.blockId===blockId));
     blocks.push({...(grouped?{nativePlanId}:{}),id:blockId,original:d,date:d,rows,size:rows.reduce((n,r)=>n+r.parts.length,0),marks:[],starts:[],elapsed:0,since:0,version:0,head:'base',parents:[]});
   }
   const c={v:1,zone:'Asia/Shanghai',blocks,weekends:false,version:0,head:'base',parents:[],undo:[]};
   if(source.version>=2)c.windows=importWindows(source);
   validate(c,data.plans);
   if(data.chain){
     check(same(data.chain,c),'已有关联的另一份课表。请先核对原计划。');
     return data;
   }
   const attached=ids(c);
   check(!attached.has(data.active?.plan)&&!data.logs.some(l=>attached.has(l.plan)),'已有对应的计时或学习记录，请先核对，原记录未改动。');
   return {...data,chain:c};
 }
 function same(a,b){
   if(!!a.windows!==!!b.windows||a.windows&&Object.keys(a.windows).some(d=>a.windows[d]!==b.windows[d]))return false;
   return a.blocks.length===b.blocks.length&&a.blocks.every((g,i)=>{
     const h=b.blocks[i];
     return g.id===h.id&&g.nativePlanId===h.nativePlanId&&g.original===h.original&&g.rows.length===h.rows.length&&g.rows.every((r,j)=>{
       const s=h.rows[j];
       return r.id===s.id&&r.book===s.book&&r.stream===s.stream&&r.parts.length===s.parts.length&&r.parts.every((p,k)=>p.minutes===s.parts[k].minutes&&p.label===s.parts[k].label);
     });
   });
 }
 function validate(c,plans){
   const num=n=>Number.isSafeInteger(n)&&n>=0;
   const rev=x=>num(x.version)&&(x.head==='base'||id(x.head))&&Array.isArray(x.parents)&&x.parents.length<=128&&x.parents.every(y=>id(y)||y==='base');
   check(c?.v===1&&c.zone==='Asia/Shanghai'&&typeof c.weekends==='boolean'&&Array.isArray(c.blocks)&&c.blocks.length>0&&c.blocks.length<=405&&rev(c)&&Array.isArray(c.undo)&&c.undo.length<=16);
   if(c.windows!==undefined){
     check(c.windows&&typeof c.windows==='object'&&!Array.isArray(c.windows));
     const expected=[240,180,60,180,60,180,240];
     for(let day='2026-12-23';day<='2028-01-01';day=plus(day,1)){
       const limit=day==='2026-12-23'?120:day==='2026-12-24'?30:expected[date(day).getUTCDay()];
       const win=windowFor(day,true,c);
       check(win&&win.capacity<=limit,'英语时段无效，请检查 '+day+' 的课表。');
     }
   }
   const map=new Map(plans.map(p=>[p.id,p])),used=new Set(),keys=new Set();
   let prev='',assigned='',unfinished=false,latest='',queued=false;
   for(const g of c.blocks){
     // A waiting suffix has no reserved dates. Its old dates are retained for
     // undo only. A row with study history can never be moved to this suffix.
     if(g.waiting){
       check(g.waiting===true&&!g.starts.length&&!g.marks.length&&!g.elapsed&&!g.since&&!g.gap&&!g.log);
       queued=true;
     }else check(!queued||!g.size);
     check(rev(g)&&text(g.id)&&!keys.has(g.id)&&valid(g.original)&&g.original>prev&&g.original<='2027-12-31'&&valid(g.date)&&g.date>=g.original&&(!g.size||g.waiting||g.date>assigned)&&windowFor(g.date,c.weekends,c));
     keys.add(g.id);prev=g.original;if(g.size&&!g.waiting)assigned=g.date;
     check(Array.isArray(g.rows)&&g.rows.length>=1&&g.rows.length<=5&&Array.isArray(g.marks)&&Array.isArray(g.starts)&&num(g.elapsed)&&num(g.since)&&(!g.log||id(g.log)));
     if(g.sessions){
       check(Array.isArray(g.sessions));let end=0,recorded=0;
       for(const s of g.sessions){
         check(num(s.at)&&num(s.end)&&s.end>s.at&&s.at>=end&&valid(s.day)&&s.day>=g.original&&s.day<=g.date&&
           g.rows.some(r=>r.id===s.id&&r.parts.some(p=>p.partOrder===s.partOrder)));
         recorded+=s.end-s.at;end=s.end;
       }
       check(recorded<=g.elapsed);
     }
     if(g.removed)check(Array.isArray(g.removed)&&g.removed.length<=g.rows.length&&new Set(g.removed).size===g.removed.length&&g.removed.every(v=>g.rows.some(r=>r.id===v)));
     if(g.nativePlanId!=null){
       check(id(g.nativePlanId)&&!used.has(g.nativePlanId)&&map.has(g.nativePlanId));
       used.add(g.nativePlanId);
     }
     for(const [i,r] of g.rows.entries()){
       const p=map.get(g.nativePlanId||r.id);
       if(g.nativePlanId)check(!map.has(r.id));
       check(p&&!p.removed&&id(r.id)&&!used.has(r.id)&&p.once&&p.subject==='英语'&&p.start===g.original&&text(r.book)&&r.order===i+1&&Number.isInteger(r.stream)&&r.stream>0);
       check(Array.isArray(r.parts)&&r.parts.length&&r.parts.length<=64&&r.parts.every((v,j)=>v.partOrder===j+1&&text(v.label)&&num(v.minutes)&&v.minutes>0)&&(g.nativePlanId||total(r.parts)===p.minutes));
       used.add(r.id);
     }
     if(g.nativePlanId)check(total(g.rows.flatMap(r=>r.parts))===map.get(g.nativePlanId).minutes);
     const all=parts(g);
     check(all.length===g.size&&total(all)<=windowFor(g.original,false,c)?.capacity&&g.marks.length<=all.length&&(!unfinished||(!g.marks.length&&!g.since&&!g.elapsed)));
     for(const [i,m] of g.marks.entries()){
       const same=p=>m.id===p.id&&m.partOrder===p.partOrder;
       const available=all.filter(p=>!g.marks.slice(0,i).some(prev=>prev.id===p.id&&prev.partOrder===p.partOrder));
       check((m.manual===true?available.some(same):available.length&&same(available[0]))&&valid(m.day)&&m.day>=g.original&&m.day<=g.date&&m.day>=latest&&num(m.elapsed)&&m.elapsed<=g.elapsed);
       latest=m.day;
     }
     if(g.estimate){
       const e=g.estimate;
       check(num(e.spent)&&e.spent<=g.elapsed&&num(e.minutes)&&e.minutes>=1&&e.minutes<=480&&g.rows.some(r=>r.id===e.id&&r.parts.some(p=>p.partOrder===e.partOrder)));
     }
     if(g.gap){
       const s=g.gap;
       check(!g.since&&num(s.at)&&num(s.end)&&s.end>s.at&&valid(s.day)&&s.day>=g.original&&s.day<=g.date&&g.rows.some(r=>r.id===s.id&&r.parts.some(p=>p.partOrder===s.partOrder)));
     }
     check(g.starts.every(s=>id(s.id)&&num(s.at)&&valid(s.day)&&s.day>=g.original&&s.day<=g.date&&g.rows.some(r=>r.id===s.id&&r.parts.some(p=>p.partOrder===s.partOrder))));
     check(!g.size?!g.log&&!g.since:g.marks.length<all.length?!g.log:!!g.log&&!g.since);
     check(g.estimate||usage(g,g.date)<=windowFor(g.date,c.weekends,c).capacity);
     if(g.marks.length<all.length)unfinished=true;
   }
   return c;
 }
 function usage(g,d,markedOnly=false){
   const all=parts(g);
   return all.reduce((n,p)=>{
     const m=marked(g,p);
     if((markedOnly&&!m)||(m?.day||g.date)!==d)return n;
     // Only time from a previous day frees capacity on the new day.
     const estimate=g.estimate;
     const revised=estimate?.id===p.id&&estimate.partOrder===p.partOrder;
     const spent=measured(g,p)-measured(g,p,d);
     return n+Math.max(1,revised?estimate.minutes-Math.floor((spent-estimate.spent)/60000):p.minutes-Math.floor(spent/60000));
   },0);
 }
 function bump(obj){
   obj.parents=[obj.head,...obj.parents].slice(0,128);
   obj.head=key();obj.version++;
 }
 function schedule(c,base,{fixed=[],weekends=c.weekends,move='',after='',limits={},releaseRules}={}){
   check(valid(base));
   const dates=c.blocks.map(g=>g.date),seen=new Map(),queue=[];
   c.blocks.forEach((g,i)=>{
     for(const m of g.marks)seen.set(m.day,g.id);
     if(g.marks.length<g.size){
       const items=pending(g),unknown=items.find(p=>remaining(g,p)<=0);
       queue.push({i,g,unknown,ready:releaseRules?releaseDay(g,releaseRules):'',need:items.reduce((n,p)=>n+budget(g,p),0)});
     }
   });
   let i=0,earliest='',problem='',firstShort='';
   for(let d=base<'2026-12-23'?'2026-12-23':base;d<=(c.windows?'2028-01-01':'2028-01-31')&&i<queue.length;d=plus(d,1)){
     if(queue[i].unknown)break;
     const {g,need}=queue[i],win=windowFor(d,weekends,c);
     if(!win||isRest(c,d)||d<queue[i].ready||d<g.date||d==='2026-12-24'&&d!==g.original||seen.has(d)&&seen.get(d)!==g.id)continue;
     if(g.id===move&&d<(after||plus(g.date,1)))continue;
     const busy=conflict(d,fixed,weekends,c);
     if(busy){if(!problem){earliest=d;problem=busy.title||'固定安排'}continue}
     const done=g.marks.filter(m=>m.day===d).reduce((a,m)=>a+g.rows.find(r=>r.id===m.id).parts[m.partOrder-1].minutes,0);
     const used=(g.sessions||[]).filter(s=>s.day===d&&!marked(g,s)).reduce((n,s)=>n+s.end-s.at,0);
     if(done+need+Math.floor(used/60000)>Math.min(win.capacity,freeMinutes(d,fixed,limits))){if(!firstShort)firstShort=d;continue}
     dates[queue[i].i]=d;i++;
   }
   const left=queue.slice(i);
   const waiting=left.flatMap(x=>pending(x.g).map(p=>({day:x.g.original,book:p.book,label:p.label,id:p.id})));
   return {dates,weekends,waiting,firstWaiting:left[0]?.i,unknown:left[0]?.unknown,earliest:earliest||firstShort||left[0]?.g.original||'',problem,groups:left.length,
     count:left.reduce((n,x)=>n+new Set(pending(x.g).map(p=>p.id)).size,0),
     minutes:left.reduce((n,x)=>n+x.need,0),need:left[0]?.need||0,
     moved:dates.filter((d,i)=>d!==c.blocks[i].date).length};
 }
 function rearrange(c,result,now=Date.now(),resume=false){
   check(!result.groups||resume&&!result.unknown&&result.moved,'剩余时段不足，原课表未变。');
   if(!result.moved&&c.weekends===result.weekends&&!c.blocks.some(g=>g.waiting))return;
   const before=c.blocks.map(g=>g.date);
   c.undo.unshift({dates:before,weekends:c.weekends,at:now,waiting:c.blocks.findIndex(g=>g.waiting)});c.undo=c.undo.slice(0,16);
   c.weekends=result.weekends;
   c.blocks.forEach((g,i)=>{
     if(result.groups&&i>=result.firstWaiting){g.waiting=true;return}
     delete g.waiting;
     if(g.date===result.dates[i])return;
     check(!g.marks.some(m=>m.day>result.dates[i]));
     if(g.since){settle(g,now);g.since=0;bump(g)}
     g.date=result.dates[i];
   });
   bump(c);delete c.hold;
 }
 function rollback(c){
   const u=c.undo[0];
   check(u&&u.dates.length===c.blocks.length,'没有可撤回的排课。');
   check(c.blocks.every((g,i)=>g.date===u.dates[i]||(!g.marks.some(m=>m.day>u.dates[i])&&!g.starts.some(s=>s.day>u.dates[i])&&!g.since&&!g.log)),'已有新的学习记录，不能撤回到之前的日期。');
   c.blocks.forEach((g,i)=>{
     g.date=u.dates[i];
     if(u.waiting>=0&&i>=u.waiting)g.waiting=true;else delete g.waiting;
   });
   c.weekends=u.weekends;c.undo.shift();c.hold=first(c).date;bump(c);
 }
 // A heartbeat bounds unobserved time if the process is killed. No timer completes a row.
 function settle(g,now){
   if(g.since){
     const span=now-g.since,p=cursor(g);
     // Out-of-process gaps are not proof of reading. Save only measured intervals.
     if(span>0&&span<=30000&&p){
       const delta=Math.min(span,Math.max(0,Date.parse(g.date+'T00:00:00+08:00')+86400000-g.since));
       if(delta){
         const segments=g.sessions??=[];
         const last=segments.at(-1);
         if(last?.end===g.since&&last.id===p.id&&last.partOrder===p.partOrder)last.end+=delta;
         else segments.push({id:p.id,partOrder:p.partOrder,day:g.date,at:g.since,end:g.since+delta});
         g.elapsed+=delta;
       }
     }
     if(span>30000&&p){
       g.gap={id:p.id,partOrder:p.partOrder,day:g.date,at:g.since,end:now};
     }
     g.since=now;
   }
 }
 function begin(g,now){
   const p=cursor(g);
   if(!p)return;
   const previous=g.starts[g.starts.length-1];
   if(previous?.id!==p.id||previous.partOrder!==p.partOrder||previous.day!==g.date)
     g.starts.push({id:p.id,partOrder:p.partOrder,day:g.date,at:now});
   g.since=now;
 }
 function logFor(g){
   const studied=g.rows.map(r=>({...r,parts:kept(g,r)})).filter(r=>r.parts.length);
   return {id:g.log,block:g.id,plan:g.nativePlanId||studied[0].id,subject:'英语',name:'纸书连读',day:g.marks.at(-1).day,
     seconds:Math.round(g.elapsed/1000),note:studied.map(label).join(' → ').slice(0,500)};
 }
 function act(data,op,{base=today(),now=Date.now(),fixed=[],limits={},row,part,block,minutes,head,rules}={}){
   const c=data.chain,g=op==='undo'?c.blocks.slice().reverse().find(x=>x.marks.length):next(c);
   check(g&&(!block||g.id===block),'课表已变更，请查看当前一项。');
   if(head&&g.head!==head)return;
   if(op==='recover'){
     const s=g.gap;
     check(s&&Number.isInteger(minutes)&&minutes>=0&&minutes<=480&&minutes*60000<=s.end-s.at,'请在中断时长内填写实际学习分钟。');
     if(minutes){
       const end=s.at+minutes*60000;
       check(end<=Date.parse(s.day+'T00:00:00+08:00')+86400000,'不能把隔夜时间记入前一天。');
       (g.sessions??=[]).push({...s,end});g.elapsed+=minutes*60000;
     }
     delete g.gap;bump(g);return;
   }
   if(op==='estimate'){
     const p=cursor(g);
     check(p&&Number.isInteger(minutes)&&minutes>0&&minutes<=480,'请填写还需要的分钟数。');
     g.estimate={id:p.id,partOrder:p.partOrder,minutes,spent:measured(g,p)};bump(g);return;
   }
   if(op==='undo'){
     check(!next(c)?.gap,'请先核对中断期间的实际用时。');
     const last=g.marks[g.marks.length-1],live=next(c);
     check(!g.removed?.includes(last?.id),'这项任务已移出目录，请先从已删除中恢复。');
     check(last&&(!row||row===last.id),'请从最近完成的一项开始撤销。');
     if(live&&live!==g){
       check(!live.elapsed&&!live.since&&!live.starts.length,'下一天已经开始，保留已学记录。');
     }
     if(g.log){data.logs=data.logs.filter(l=>l.id!==g.log);delete g.log}
     settle(g,now);g.since=0;
     if(g.gap){bump(g);return}
     if(row){while(g.marks.length&&g.marks[g.marks.length-1].id===row)g.marks.pop()}
     else g.marks.pop();
     bump(g);return;
   }
   if(op==='pause'||op==='tick'){
     if(!g.since)return;
     settle(g,now);
     if(op==='pause'||base!==g.date||g.gap)g.since=0;
     bump(g);return;
   }
   check(!g.gap,'请先核对中断期间的实际用时。');
   check(!data.active,'请先暂停并结束另一本书的计时。');
   check(!g.waiting,'这段还没有合适的连续时段，请先调整课表。');
   check(!suspended(g,rules,base),'这段已暂停排课。');
   check(base===g.date,'请先处理 '+g.date+' 的英语时段。');
   check(!conflict(base,fixed,c.weekends,c)&&usage(g,base)<=freeMinutes(base,fixed,limits),'时间有冲突，请为英语整段改期。');
   const current=cursor(g);
   if(op==='record'){
     const later=pending(g).filter(p=>p.id===row);
     check(!g.since&&current&&row!==current.id&&later.length,'只能补记今天尚未开始的后续项。');
     for(const p of later)g.marks.push({id:row,partOrder:p.partOrder,day:base,at:now,elapsed:g.elapsed,manual:true});
     bump(g);return;
   }
   check(current&&(!row||row===current.id)&&(!part||part===current.partOrder),'请依次学习。');
   if(op==='start'){if(g.since)return;begin(g,now)}
   else{
     check(op==='part'||op==='row');
     const running=!!g.since;
     settle(g,now);
     if(g.gap){g.since=0;bump(g);return}
     do {
       const p=cursor(g);
       g.marks.push({id:p.id,partOrder:p.partOrder,day:base,at:now,elapsed:g.elapsed});
       if(running)begin(g,now);
     }while(op==='row'&&cursor(g)?.id===current.id);
     if(!cursor(g)){
       g.since=0;g.log=key();data.logs.unshift(logFor(g));
     }
   }
   bump(g);
 }
 // A single day projection feeds calendars, the daily budget, reminders and speech.
 function releaseDay(g,rules){
   if(!g||!rules||g.marks.length===g.size)return '';
   const dates=[rules['subject:英语'],rules['paper:chain']];
   for(const p of pending(g))dates.push(rules['volume:'+p.book],rules['row:'+p.id]);
   return dates.filter(v=>v==='manual'||valid(v)).sort().at(-1)||'';
 }
 const suspended=(g,rules,d)=>releaseDay(g,rules)>d;
 function agenda(c,fixed=[],limits={},onlyDay,rules,base=today()){
   const days={};
   let waiting=false,blocks=c.blocks;
   if(!onlyDay&&rules&&Object.keys(rules).length&&blocks.some(g=>suspended(g,rules,g.date)&&!suspended(g,rules,'9999-12-31'))){
     // Forecast only. Do not write or reserve any displaced days until resumption.
     const r=schedule(c,base,{fixed,limits,releaseRules:rules});
     blocks=blocks.map((g,i)=>i>=r.firstWaiting?{...g,waiting:true}:{...g,date:r.dates[i]});
   }
   for(const g of blocks){
     if(g.waiting)continue;
     if(!waiting&&suspended(g,rules,g.date<base?base:g.date))waiting=true;
     if(onlyDay&&g.date!==onlyDay&&!g.marks.some(m=>m.day===onlyDay))continue;
     const all=parts(g),atDays=new Set([...g.marks.map(m=>m.day),g.date]);
     for(const d of atDays){
       const matching=all.filter(p=>(!waiting||marked(g,p))&&(marked(g,p)?.day||g.date)===d);
       if(!matching.length)continue;
       const rows=g.rows.filter(r=>matching.some(p=>p.id===r.id)).map(r=>{
         const segments=matching.filter(p=>p.id===r.id);
         return {id:r.id,name:label({...r,parts:segments}),done:segments.every(p=>g.marks.some(m=>m.id===r.id&&m.partOrder===p.partOrder))};
       });
       const win=windowFor(d,c.weekends,c),past=rows.every(r=>r.done),minutes=usage(g,d,waiting);
       const busy=conflict(d,fixed,c.weekends,c);
       days[d]={block:g.id,plan:g.nativePlanId||rows[0].id,at:win.at,end:win.end,minutes,rows,past,
         name:'英语 · '+rows.map(r=>r.name).join('、'),active:!!g.since&&g.date===d,
         clash:past?'':busy?.title||(busy?'固定安排':minutes>freeMinutes(d,fixed,limits)?'当日可用时间不足':'')};
     }
   }
   return days;
 }
 function blocked(r){
   if(r.unknown)return r.unknown.book+' · '+r.unknown.label+' 已超出预计时间，请填写剩余用时。';
   return '还有 '+r.groups+' 段（'+r.count+' 项，共 '+r.minutes+' 分钟）排不下。最早受限于 '+r.earliest+
     (r.problem?' 的「'+r.problem+'」':'')+'，下一段需要连续 '+r.need+' 分钟。原课表已保留。';
 }
 function status(data,base=today(),fixed=[],limits={},now=Date.now(),rules){
   const c=data?.chain;
   if(!c)return {};
   const g=next(c);
   if(g?.waiting)return {g,waiting:true,priority:false};
   if(suspended(g,rules,base))return {g,paused:true,priority:false};
   const entry=agenda(c,fixed,limits,base,rules,base)[base];
   const due=g&&g.date===base?g:null;
   const late=g&&g.date<base,at=local(now).slice(11,16);
   return {g,entry,due,late,priority:!!(due&&(due.since||due.starts.length||at>='15:00'&&at<entry.end))};
 }
 function rollover(data,base=today(),fixed=[],limits={},rules,resume=false){
   const g=next(data.chain);
   if(!g||g.gap||g.waiting||suspended(g,rules,base)||data.chain.hold===g.date&&!resume)return null;
   const waking=resume||suspended(g,rules,g.date)||data.chain.blocks.some(x=>x.waiting);
   if(g.date>=base&&!data.chain.blocks.some(x=>!x.waiting&&x.marks.length<x.size&&
       (isRest(data.chain,x.date)||conflict(x.date,fixed,data.chain.weekends,data.chain)||usage(x,x.date)>freeMinutes(x.date,fixed,limits))))return null;
   const result=schedule(data.chain,base,{fixed,limits});
   if(result.groups&&(!waking||!result.moved||result.unknown||result.firstWaiting<=data.chain.blocks.indexOf(g)))return {error:blocked(result),result};
   const updated=clone(data);
   rearrange(updated.chain,result,Date.now(),waking);
   validate(updated.chain,updated.plans);
   return {updated,result};
 }
 function voice(data,raw,opts={}){
   if(!data?.chain)return null;
   const q=raw.replace(/[\s，。！？?!、]/g,'').replace(/^(?:请|帮我|现在|我要)+/,'').replace(/吧$/,'');
   const {due,g,entry,late,priority,paused,waiting}=status(data,opts.base,opts.fixed,opts.limits,opts.now,opts.rules);
   if(waiting&&/英语|纸书/.test(q))return {line:'英语后续任务仍保留，原期限内没有足够的连续时段，请先调整课表。',open:'chain'};
   if(paused)return /^(?:开始|继续|接着|打开)(?:学|学习|读)?(?:英语|英语纸书|英语实体书|纸书|实体书)$/.test(q)?{line:'连续学习已暂停，恢复后从原处继续。'}:null;
   if(late&&/^(?:今天的?(?:英语|纸书|英语纸书)?(?:学什么|课表|任务|安排)|报一下今天的课表)$/.test(q))
     return {line:g.date+' 的英语还没有完成，请先补排。',open:'chain'};
   if(/^(今天(的)?(英语|纸书|英语纸书)?(学什么|课表|任务|安排)|报一下今天的课表)$/.test(q)&&entry)
     return {line:'今天英语'+(entry.clash?'与'+entry.clash+'冲突，请整段改期。':entry.at+' 开始，'+entry.rows.map(r=>r.name+(r.done?'（已完成）':'')).join('，然后是')+'。')};
   const explicit=/^(开始|继续|接着|打开)(学|学习|读)?(英语纸书|英语实体书|英语|纸书|实体书)(学习|计划)?$/.test(q);
   if(explicit&&!due)return {line:g?(late?'前面的英语还没完成，请先补排。':'下一次英语在 '+g.date+'。'):data.chain.blocks.some(b=>b.removed?.length)?'没有待学的英语任务。':'本期英语已经全部完成。',open:'chain'};
   if(!due||!(explicit||priority))return null;
   const op=explicit||/^(嗯|好的?)?(开始|继续|接着学|开始学习|继续学习|学习|上课|开始上课|下一课)$/.test(q)?'start':
     /^(暂停|暂停计时|停一下|休息一下)$/.test(q)?'pause':
     /^(这一段|这段|当前段)?(完成了|学完了?|读完了?|下一段)$/.test(q)?'part':
     /^(这本|这一项|本项)(读完了?|学完了?|完成了?)$/.test(q)?'row':
     /^(取消勾选|撤销上一项|撤销上一段)$/.test(q)?'undo':'';
   if(!op)return null;
   if(op!=='start'&&!due.starts.length)return {line:'请先开始今天的英语。'};
   try{
     data=clone(data);
     act(data,op,{...opts,block:due.id});
     const p=cursor(data.chain.blocks.find(g=>g.id===due.id));
     return {save:data,line:op==='pause'?'已暂停。':p?p.book+'，'+p.label+'。':'今天的英语已完成。',chain:true};
   }catch(e){return {line:e.message}}
 }
 // Only the matched book sequence crosses the private student channel.
 function packet(data){
   if(!data?.chain)return null;
   const c=data.chain,keep=ids(c);
   return {chain:c,plans:data.plans.filter(p=>keep.has(p.id)),logs:[],active:null};
 }
 function relation(a,b){
   if(a.head===b.head)return 'same';
   if(b.parents.includes(a.head)||a.head==='base')return 'incoming';
   if(a.parents.includes(b.head)||b.head==='base')return 'local';
   return 'conflict';
 }
 function merge(localData,remote,choice=''){
   const a=localData.chain,b=remote.chain;
   validate(b,remote.plans);
   check(ids(b).size===remote.plans.length,'同步内容里有未关联的纸书任务。');
   if(a){validate(a,localData.plans);check(same(a,b),'两端纸书目录不同，请先核对版本。')}
   const out=clone(localData),existing=new Map(out.plans.map(p=>[p.id,p]));
   for(const p of remote.plans){
     const current=existing.get(p.id);
     if(current)check(current.start===p.start&&current.name===p.name&&current.minutes===p.minutes&&current.subject===p.subject,'纸书任务 ID 冲突，原记录未变。');
     else out.plans.push(clone(p));
   }
   const use=(x,y)=>{
     if(!x)return true;
     const r=relation(x,y);
     if(r==='conflict'&&!choice)throw Error('两端离线时都改过英语课表，请选择保留哪一端的进度。');
     return r==='incoming'||r==='conflict'&&choice==='incoming';
   };
   const take=use(a,b),c=out.chain=clone(take?b:a);
   function resolved(dest,x,y){
     if(!x||relation(x,y)!=='conflict')return;
     dest.parents=[x.head,y.head,...dest.parents].slice(0,127);bump(dest);
   }
   resolved(c,a,b);
   c.blocks=c.blocks.map((v,i)=>{
     const x=a?.blocks[i],y=b.blocks[i],receive=use(x,y),g=clone(receive?y:x);
     g.date=v.date;
     if(v.waiting)g.waiting=true;else delete g.waiting;
     if(receive)g.since=0; // Hand-off resumes explicitly on the receiving device.
     resolved(g,x,y);
     return g;
   });
   validate(c,out.plans);
   const keep=ids(c);
   check(!keep.has(out.active?.plan)&&!out.logs.some(l=>keep.has(l.plan)&&!l.block),'请先核对旧的英语学习记录。');
   out.logs=out.logs.filter(l=>!l.block).concat(c.blocks.filter(g=>g.log).map(logFor));
   return out;
 }
 return {studyDays,measured,remaining,isRest,selections,changeSelection,catalog,today,plus,windowFor,validate,attach,ids,pending,cursor,complete,next,schedule,rearrange,rollback,act,usage,suspended,agenda,blocked,status,rollover,voice,packet,merge,conflict,label};
})();
if(typeof module!=='undefined')module.exports=BookBlocks;
