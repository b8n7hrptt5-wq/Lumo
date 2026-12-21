'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const S=require('../Web/schedule'),B=S.chain,P=require('../Web/planner'),C=require('../Web/core');
const source=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const saved=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const fresh=()=>B.attach(S.paperState(structuredClone(saved)),source);
const data=fresh(),d1=source.start,now=d=>Date.parse(d+'T15:00:00+08:00');
const tasks=new Map();
for(const x of source.tasks){if(!tasks.has(x.date))tasks.set(x.date,[]);tasks.get(x.date).push(x)}
const v3=source.version===3,v2=source.version>=2,totals=v3&&source.tasks.length===1403?[355,1403,2068,49,58075,815,53]:v3?[355,1377,1977,49,57665,1225,53]:v2?[355,1247,1523,32,57485,1405,53]:[268,981,1085,22,36435,1995,54];
const [numDays,numTasks,numParts,numBooks,numMinutes,spare,numWeeks]=totals;
assert.equal(tasks.size,numDays);assert.equal(new Set(source.tasks.map(x=>x.planId)).size,numTasks);
const check=(tag,d,actual,expected)=>assert.deepEqual(actual,expected,tag+' '+d+' actual '+actual+' expected '+expected);
const reference=B.agenda(data.chain);
if(v3){
 assert.equal(B.ids(data.chain).size,355);assert.deepEqual(B.catalog(data).ordinary,[]);
 assert.equal(B.packet(data).plans.length,355);
 for(const g of data.chain.blocks)assert.equal(reference[g.original].plan,g.nativePlanId);
 const badParent=structuredClone(source);
 badParent.tasks[1].nativePlanId=source.tasks[5].nativePlanId;
 assert.throws(()=>B.attach(saved,badParent));
}
const weeks=fs.readFileSync(path.join(path.dirname(process.argv[2]),'周量核算.csv'),'utf8').trim().split(/\r?\n/).slice(1);
assert.equal(weeks.length,numWeeks);
let sum=0,slack=0;
for(const row of weeks){
 const [n,start,end,...cols]=row.split(','),mins=[0,0,0,0,0,0,...(source.version===2?[]:[0])];let budget=0;
 for(const [d,list] of tasks)if(d>=start&&d<=end){
   budget+=B.windowFor(d,false,data.chain).capacity;
   for(const x of list)mins[x.stream-1]+=x.parts.reduce((a,b)=>a+b.minutes,0);
 }
 const amount=mins.reduce((a,b)=>a+b,0);sum+=amount;slack+=budget-amount;
 check('week '+n,start,[...mins,amount,budget,budget-amount],cols.map(Number));
}
assert.equal(sum,numMinutes);assert.equal(slack,spare);
console.log('PASS volume and weekly check',weeks.length,sum,slack);
const initial=B.catalog(data);
assert.deepEqual([initial.total,initial.done,initial.days,initial.books.length,initial.minutes],[numTasks,0,numDays,numBooks,numMinutes]);
for(const b of initial.books)assert.deepEqual(b.lines.map(l=>l.id),source.tasks.filter(t=>t.book===b.title).map(t=>t.planId));
const [one,two,three]=data.chain.blocks[0].rows;
assert.deepEqual(B.attach(data,source),data);
const swapped=structuredClone(source);swapped.tasks.reverse();swapped.tasks.forEach(t=>t.parts.reverse());
assert.deepEqual(B.attach(S.paperState(saved),swapped).chain,data.chain);
const fallback=structuredClone(source);
for(const t of fallback.tasks){delete t.order;if(!v3)delete t.blockId;t.parts.forEach(p=>delete p.partOrder)}
assert.deepEqual(B.attach(S.paperState(saved),fallback).chain,data.chain);
const bad=structuredClone(source);bad.tasks[0].planId=v3?bad.tasks[1].planId:'0'.repeat(24);
assert.throws(()=>B.attach(saved,bad));assert.deepEqual(saved,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));
const synced=structuredClone(data);synced.plans.reverse();
const plan=S.project([],d1,300,0,{},new Date(now(d1)),[],synced);
let starts=0,segments=0;
for(const [d,list] of tasks){
 const expected=list.map(x=>x.planId),g=B.next(data.chain),minutes=reference[d].minutes;
 assert.equal(g.date,d);
 const rows=plan.calendar.get(d).filter(x=>x.block);
 assert.equal(rows.length,1);
 check('calendar',d,rows[0].rows.map(x=>x.id),expected);
 check('today',d,B.status(data,d).entry.rows.map(r=>r.id),expected);
 const reply=B.voice(data,'今天英语学什么',{base:d,now:now(d)}).line;
 let last=-1;for(const r of rows[0].rows){const i=reply.indexOf(r.name,last+1);assert(i>last,d+' voice '+r.id);last=i}
 assert.equal(B.windowFor(d,false,data.chain).at,'15:00');assert(minutes<=B.windowFor(d,false,data.chain).capacity);
 let tick=now(d);B.act(data,'start',{base:d,now:tick});
 for(const t of list){
   for(const p of t.parts){
     const active=B.cursor(g);
     assert.equal(active.id,t.planId,d);assert.equal(active.partOrder,p.partOrder);
     tick+=1000;B.act(data,'part',{base:d,now:tick,part:p.partOrder,row:t.planId});
     segments++;
   }
 }
 assert.equal(g.since,0);
 const started=[...new Set(g.starts.map(x=>x.id))];
 check('start',d,started,expected);starts+=started.length;
 check('parts',d,g.starts.map(x=>[x.id,x.partOrder]),list.flatMap(t=>t.parts.map(p=>[t.planId,p.partOrder])));
 const after=S.paperDays(data,d,300,{},[],0,1).days[d];
 assert.equal(after.length,1);assert.equal(after[0].minutes,minutes);assert(after[0].past);
 assert.equal(data.logs.filter(l=>l.day===d).length,1);
 assert.equal(data.logs[0].seconds,g.size);
}
const finished=B.catalog(data);
assert.deepEqual([finished.completedDays,finished.done,finished.current,finished.minutes],[numDays,numTasks,'',0]);
assert.equal(data.logs.length,numDays);assert(!B.next(data.chain));assert.equal(starts,numTasks);assert.equal(segments,numParts);
console.log('PASS calendar / today / speech / ordered starts / parts / logs',numDays,starts,segments,data.logs.length);
const v=fresh(),original=JSON.stringify(v);
const ref=fs.readFileSync(path.join(path.dirname(process.argv[2]),'英语今日清单.html'),'utf8');
// The standalone checklist offers rest days as make-up days. For the v3
// acceptance contract compare its packing algorithm on the specified open dates only.
const referenceScript=ref.slice(ref.indexOf('const data='),ref.indexOf('const $='));
const arrange=new Function('rest',referenceScript+';return arrange')(source.restDays);
const strict=new Function('rest',referenceScript.replace('if(d<today||','if(rest.includes(d)||d<today||')+';return arrange')(source.restDays);
let failed=0,weekend=0;
for(const [d] of tasks){
 const base=B.plus(d,1);
 for(const allow of [false,true]){
   const done=Object.fromEntries(source.tasks.filter(x=>x.date<d).map(x=>[x.planId,x.date]));
   const expected=(v3?strict:arrange)(base,done,allow);
   const c=structuredClone(v.chain);c.blocks=c.blocks.filter(b=>b.date>=d);
   const r=B.schedule(c,base,{weekends:allow});
   assert.equal(r.count,expected.left.length,d);
   assert.deepEqual([...new Set(r.waiting.map(x=>x.id))],expected.left.map(x=>x.planId));
   if(v3)assert(r.dates.slice(0,c.blocks.length-r.groups).every(d=>!source.restDays.includes(d)));
   if(!allow&&r.groups)failed++;if(allow&&!r.groups)weekend++;
   for(const [i,g] of c.blocks.slice(0,c.blocks.length-r.groups).entries()){
     check('miss '+d,r.dates[i],g.rows.map(r=>r.id),expected.result[r.dates[i]].map(r=>r.planId));
   }
 }
}
console.log('PASS missed-day comparisons',tasks.size*2,'without extra day shortages',failed,'with consent success',weekend);
if(v3){
 assert.equal(failed,323);
 for(const span of [1,3,7,12,30]){
   const r=B.schedule(v.chain,B.plus(d1,span));
   assert(r.groups>0);assert.throws(()=>B.rearrange(v.chain,r));assert.equal(JSON.stringify(v),original);
 }
 assert(!B.windowFor('2028-01-02',true,v.chain));
 for(const day of source.restDays)assert(B.isRest(v.chain,day));
 const tail=structuredClone(v.chain);tail.blocks=tail.blocks.slice(-4);
 // A full timetable must fail without partially moving the electronic lessons.
 const blocked=S.deferPlan({value:v,budget:300},d1,1);
 assert(blocked.error&&!blocked.paper&&!blocked.target);assert.equal(JSON.stringify(v),original);
 const sample={...v,chain:tail},date=tail.blocks[0].date;
 const before=JSON.stringify(sample),change=S.deferPlan({value:sample,budget:300},date,1);
 assert.equal(change.target,B.plus(date,1));assert.equal(JSON.stringify(sample),before);
 const shifted=S.paperState(change.paper).chain;
 assert.deepEqual(shifted.blocks.map(g=>g.rows),tail.blocks.map(g=>g.rows));
 assert(shifted.blocks.every((g,i)=>g.date>tail.blocks[i].date));
 const undo=S.paperState(S.undoDefer(change.paper,sample)).chain;
 assert.deepEqual(undo.blocks.map(g=>g.date),tail.blocks.map(g=>g.date));
 assert.notEqual(undo.head,tail.head);
 const moved=B.schedule(tail,B.plus(tail.blocks[0].date,1));
 assert(!moved.groups);B.rearrange(tail,moved);B.validate(tail,v.plans);
 assert.equal(B.schedule(tail,tail.blocks[0].date).moved,0);B.rollback(tail);
 assert.deepEqual(tail.blocks.map(b=>b.date),v.chain.blocks.slice(-4).map(b=>b.date));
 const bad=structuredClone(source);delete bad.dateWindows[d1];assert.throws(()=>B.attach(saved,bad));
}else if(v2){
 assert.equal(failed,0);
 const week=B.schedule(v.chain,'2026-12-30');
 assert.equal(week.groups,0);assert.equal(week.dates.at(-1),'2027-12-31');
 const shortage=B.schedule(v.chain,'2027-01-04',{weekends:true});
 assert.equal(shortage.groups,6);assert.equal(new Set(shortage.waiting.map(p=>p.id)).size,shortage.count);
 assert.throws(()=>B.rearrange(v.chain,shortage));assert.equal(JSON.stringify(v),original);
 assert(!B.windowFor('2028-01-02',true,v.chain));
 for(const [day,span] of Object.entries(source.dateWindows)){
   const {at,end}=B.windowFor(day,false,v.chain);assert.equal(at+'-'+end,span);
 }
 for(const day of source.restDays)assert.equal(B.windowFor(day,false,v.chain).capacity,60);
 const bad=structuredClone(source);delete bad.dateWindows[d1];assert.throws(()=>B.attach(saved,bad));
 B.rearrange(v.chain,week);S.paperState(v);B.rollback(v.chain);assert.equal(B.next(v.chain).date,d1);
}else{
let r=B.schedule(v.chain,'2026-12-28');
assert.equal(r.count,19);assert.throws(()=>B.rearrange(v.chain,r));assert.equal(JSON.stringify(v),original);
const gap=B.schedule(v.chain,'2026-12-28',{weekends:true});assert.equal(gap.count,0);
B.rearrange(v.chain,gap);S.paperState(v);
assert.equal(v.chain.blocks.at(-1).date,'2028-01-07');B.rollback(v.chain);assert.equal(B.next(v.chain).date,d1);
}
const long=fresh();long.chain.blocks=long.chain.blocks.filter(b=>B.usage(b,b.date)>120).slice(0,1);
assert.equal(B.schedule(long.chain,'2028-01-01').groups,1);
assert.equal(B.schedule(long.chain,'2028-01-01',{weekends:true}).dates[0],'2028-01-01');
assert.equal(B.schedule(long.chain,'2028-02-01',{weekends:true}).groups,1);
const fixed=[{day:d1,at:'15:45',minutes:25,title:'答疑',id:'a'.repeat(24)}];
assert.equal(B.agenda(v.chain,fixed)[d1].clash,'答疑');
assert.throws(()=>B.act(v,'start',{base:d1,fixed}));assert.equal(B.schedule(v.chain,d1,{fixed,weekends:true}).dates[0],'2026-12-25');
assert(!B.conflict(d1,[{...fixed[0],at:'17:00'}]));
const t=now(d1),op=(data,op,ms,extra={})=>B.act(data,op,{base:d1,now:t+ms,...extra});
op(v,'start',0);op(v,'row',5000);op(v,'row',8000);
let a=S.paperState(JSON.stringify(v));assert.equal(B.cursor(B.next(a.chain)).id,three.id);
assert.equal(B.catalog(a).done,2);assert.equal(B.catalog(a).current,three.book+' · '+three.parts[0].label);
op(a,'pause',11000);assert.equal(B.next(a.chain).elapsed,11000);
let phone=B.merge(S.paperState(),S.paperState(B.packet(a)));assert.equal(B.cursor(B.next(phone.chain)).id,three.id);
op(phone,'start',13000);op(phone,'row',18000);op(phone,'pause',21000);
let mac=B.merge(a,B.packet(phone));assert.equal(mac.chain.blocks[0].elapsed,19000);
assert.deepEqual(B.merge(mac,B.packet(phone)),mac);
assert.equal(B.catalog(mac).done,3);
op(mac,'undo',30000);assert.equal(B.catalog(mac).done,2);assert.equal(B.cursor(B.next(mac.chain)).id,three.id);
phone=B.merge(phone,B.packet(mac));assert.equal(B.cursor(B.next(phone.chain)).id,three.id);
op(mac,'row',35000);op(phone,'row',36000);
assert.throws(()=>B.merge(phone,B.packet(mac)),/离线/);
const win=B.merge(phone,B.packet(mac),'incoming');assert.doesNotThrow(()=>B.merge(mac,B.packet(win)));
if(v3)a.chain.blocks=a.chain.blocks.slice(0,3);
const tail=B.schedule(a.chain,'2026-12-24',{weekends:true});B.rearrange(a.chain,tail);
assert.equal(B.next(a.chain).date,'2026-12-25');
assert.deepEqual(B.agenda(a.chain)[d1].rows.map(x=>x.id),[one.id,two.id]);
assert.equal(B.agenda(a.chain)['2026-12-25'].rows[0].id,three.id);
assert.equal(B.usage(B.next(a.chain),d1),45);assert.equal(B.usage(B.next(a.chain),'2026-12-25'),75);
const other={...saved.plans[1],start:d1,minutes:15,subject:'数学',id:'a'.repeat(24)};
const mixed=fresh();mixed.plans.push(other);
assert.equal(B.catalog(mixed).ordinary[0].title,other.name);
assert.equal(B.catalog(a).books[0].lines[0].day,d1);
assert.equal(B.catalog(a).day,'2026-12-25');
const reply=B.voice(mixed,'开始英语',{base:d1,now:t});
assert.ok(reply?.save?.chain.blocks[0].since);assert.equal(mixed.chain.blocks[0].since,0);
console.log('PASS book titles, every unit ID, ordinary plans, undo, date changes, no write before save',numBooks,numTasks);
const st={...C.fresh(),paperStudy:mixed,planSettings:{core:300,extra:0,subjects:{}}};
const books=[{id:'math',title:'读图',subject:'数学',minutes:30,questions:[],sections:[{id:'a',title:'角',body:['画图']}]}];
C.enter(st,books,d1);let p=P.replan(books,st,d1);
assert.equal(p.remainingCore,165);assert.equal(S.paperDays(st.paperStudy,d1,300).days[d1].length,2);
assert.equal(S.paperState(st.paperStudy).plans.length,saved.plans.length+1);
console.log('PASS migration, replay, ordinal fallback, conflicts, undo, pause, sync, time accounting, other subjects');

// Day boundaries use Shanghai even if the JS host runs in another timezone.
assert.equal(B.today(Date.parse('2026-12-23T15:59:59Z')),d1);
assert.equal(B.today(Date.parse('2026-12-23T16:00:00Z')),'2026-12-24');
const late=fresh(),snapshot=structuredClone(late);
const failedMove=B.rollover(late,v2?'2027-01-04':'2026-12-28');
assert.equal(failedMove.result.count,v3?strict("2027-01-04",{},false).left.length:v2?23:19);
assert.equal(failedMove.result.groups,v3?61:v2?7:5);
assert.deepEqual(late,snapshot);
assert.match(B.voice(late,'今天英语学什么',{base:'2026-12-28'}).line,/补排/);
const midnight=fresh();midnight.chain.blocks=midnight.chain.blocks.slice(0,2);
const start=Date.parse(d1+'T23:59:52+08:00');
B.act(midnight,'start',{base:d1,now:start});
B.act(midnight,'tick',{base:'2026-12-24',now:start+11000});
assert.equal(B.next(midnight.chain).since,0);
assert.equal(B.next(midnight.chain).marks.length,0);
const rolled=B.rollover(midnight,'2026-12-24');
assert.deepEqual(rolled.updated.chain.blocks.map(b=>b.date),['2026-12-25','2026-12-26']);
assert.equal(B.rollover(rolled.updated,'2026-12-25'),null);
const hold=structuredClone(rolled.updated);B.rollback(hold.chain);
assert.equal(B.rollover(hold,'2026-12-24'),null);
const lock=fresh();op(lock,'start',0);op(lock,'tick',2*3600e3);assert.equal(B.next(lock.chain).marks.length,0);
assert.equal(B.next(lock.chain).elapsed,0);assert.throws(()=>op(lock,'row',2*3600e3,{row:two.id}),/中断/);
op(lock,'recover',2*3600e3,{minutes:0});assert.throws(()=>op(lock,'row',2*3600e3,{row:two.id}),/依次/);
const cut=fresh();cut.chain.blocks=cut.chain.blocks.filter(b=>b.rows.some(r=>r.parts.length>1)).slice(0,1);
const group=B.next(cut.chain),multiple=group.rows.find(r=>r.parts.length>1);
while(B.cursor(group).id!==multiple.id)B.act(cut,'row',{base:group.date});
B.act(cut,'part',{base:group.date});B.act(cut,'pause',{base:group.date});
const before=B.catalog(cut).done;
const tailDay=B.plus(group.date,1),result=B.rollover(cut,tailDay).updated;
assert.equal(B.catalog(result).done,before);
assert.equal(B.cursor(B.next(result.chain)).partOrder,2);
const exchanged=B.merge(S.paperState(),B.packet(result));
assert.equal(B.catalog(exchanged).current,multiple.book+' · '+multiple.parts[1].label);
assert.equal(B.catalog(exchanged).done,before);
const d=B.next(exchanged.chain).date;
assert(d>group.date);B.act(exchanged,'part',{base:d});
assert.equal(B.catalog(exchanged).done,before+(multiple.parts.length===2?1:0));
assert.throws(()=>B.rollback(exchanged.chain));
assert.equal(B.catalog(S.paperState(JSON.stringify(exchanged))).done,B.catalog(exchanged).done);
console.log('PASS Shanghai midnight, late-day report, missed week immutability, undo hold, no timer auto-complete, partial row across dates and devices');

{
 const original=fresh(),group=original.chain.blocks[0],all=source.tasks.map(t=>t.planId);
 const pair=[one.id,three.id],remaining=group.rows.filter(r=>!pair.includes(r.id));
 const cut=B.changeSelection(original,pair);
 const expected=remaining.map(r=>r.id);
 assert.deepEqual(B.status(cut,d1).entry.rows.map(r=>r.id),expected);
 const lines=S.paperDays(cut,d1,300).days[d1];
 assert.equal(lines.length,1);assert.deepEqual(lines[0].rows.map(r=>r.id),expected);
 assert.equal(lines[0].minutes,remaining.flatMap(x=>x.parts).reduce((n,p)=>n+p.minutes,0));
 assert.equal(B.catalog(cut).total,numTasks-2);
 const phone=B.merge(S.paperState(),S.paperState(JSON.stringify(B.packet(cut))));
 assert.deepEqual(B.catalog(phone),B.catalog(cut));
 assert.deepEqual(B.merge(phone,B.packet(original)),phone);
 assert.deepEqual(B.attach(phone,source),phone);
 assert.deepEqual(B.catalog(B.changeSelection(phone,pair,true)),initial);
 assert.throws(()=>B.changeSelection(original,['unknown',one.id]));
 assert.throws(()=>B.changeSelection(cut,[one.id]));
 assert.throws(()=>B.changeSelection(original,[]));
 const firstTitle=B.selections(original)[0],ids=firstTitle.rows.map(r=>r.id);
 assert.equal(ids.length,source.tasks.filter(t=>t.book===source.tasks[0].book).length);
 const less=B.changeSelection(original,ids);
 assert.equal(B.catalog(less).books.length,numBooks-1);
 assert.equal(B.selections(less,true)[0].rows.length,ids.length);
 assert.deepEqual(B.catalog(B.changeSelection(less,ids,true)),initial);
 assert.deepEqual(B.catalog(original),initial);
 const empty=S.paperState(B.changeSelection(original,all));
 assert.equal(B.catalog(empty).total,0);
 assert.equal(B.next(empty.chain),undefined);assert.equal(empty.logs.length,0);
 assert.deepEqual(B.agenda(empty.chain),{});assert.deepEqual(S.paperDays(empty,d1,300).days,{});
 assert.match(B.voice(empty,'开始英语',{base:d1}).line,/没有待学/);
 assert.deepEqual(B.catalog(B.changeSelection(empty,all,true)),initial);
 const recent=fresh();op(recent,'start',0);op(recent,'row',5000);
 assert.throws(()=>B.changeSelection(recent,[two.id]),/暂停/);op(recent,'pause',9000);
 const tail=group.rows.slice(1).map(r=>r.id);
 const trimmed=S.paperState(B.changeSelection(recent,tail));
 assert.equal(trimmed.logs.length,1);assert.equal(trimmed.logs[0].note,B.label(one));
 assert.equal(trimmed.chain.blocks[0].marks.length,1);
 assert.deepEqual(B.catalog(B.changeSelection(trimmed,tail,true)),B.catalog(recent));
 const done=B.changeSelection(recent,[one.id]);
 assert.deepEqual(done.chain.blocks[0].marks,recent.chain.blocks[0].marks);
 assert.equal(B.cursor(B.next(done.chain)).id,two.id);
 assert.deepEqual(B.catalog(B.changeSelection(done,[one.id],true)),B.catalog(recent));
 const after=B.changeSelection(original,[one.id]);op(after,'row',5000);op(after,'pause',8000);
 assert.throws(()=>B.changeSelection(after,[one.id],true),/顺序/);
 const without=S.paperState(B.changeSelection(mixed,[other.id,one.id]));
 assert.equal(B.catalog(without).ordinary.length,0);assert.equal(S.paperDays(without,d1,300).days[d1].length,1);
 assert.deepEqual(B.catalog(B.changeSelection(without,[other.id,one.id],true)),B.catalog(mixed));
 const rest=B.changeSelection(original,group.rows.map(r=>r.id));
 assert.equal(B.next(rest.chain).date,'2026-12-24');
 if(v3)rest.chain.blocks=rest.chain.blocks.slice(0,4);
 const result=B.schedule(rest.chain,'2026-12-25',{weekends:true});B.rearrange(rest.chain,result);
 assert.equal(B.next(S.paperState(rest).chain).date,'2026-12-25');
 console.log('PASS multi-select, whole volume, custom plan, retained history, calendar, partial restoration, conflicts, sync, empty days and restore all');
}

{
 const g0=()=>fresh(),first=p=>p.chain.blocks[0];
 const dry=g0();
 for(const row of first(dry).rows)op(dry,'row',0,{row:row.id});
 assert.equal(first(dry).since,0);assert.deepEqual(first(dry).starts,[]);
 assert.equal(S.paperState(dry).logs[0].seconds,0);
 const a=g0(),step=(action,sec,opts)=>op(a,action,sec*1000,opts);
 step('start',0);
 for(let sec=15;sec<480;sec+=15)step('tick',sec);
 step('pause',480);step('start',660);
 for(let sec=675;sec<780;sec+=15)step('tick',sec);
 const head=first(a).head;
 step('row',780,{row:one.id,head});step('row',780,{row:one.id,head});
 assert.equal(first(a).elapsed,600000);assert.equal(B.measured(first(a),{id:one.id,partOrder:1}),600000);
 assert.equal(B.cursor(first(a)).id,two.id);
 step('pause',788);step('row',809);
 const savedAgain=S.paperState(JSON.stringify(a));
 assert.equal(B.measured(first(savedAgain),{id:two.id,partOrder:1}),8000);
 assert.equal(first(savedAgain).since,0);
 assert.equal(B.cursor(first(savedAgain)).id,three.id);
 step('undo',810);step('start',830);step('pause',842);
 assert.equal(B.measured(first(a),{id:two.id,partOrder:1}),20000);
 assert.equal(first(a).elapsed,620000);
 const copy=B.merge(S.paperState(),B.packet(a));
 assert.deepEqual(first(copy).sessions,first(a).sessions);
 const gap=g0();op(gap,'start',0);op(gap,'tick',480000);
 assert.equal(first(gap).since,0);assert.equal(first(gap).elapsed,0);
 assert.throws(()=>op(gap,'recover',480000,{minutes:9}));
 op(gap,'recover',480000,{minutes:8});assert.equal(first(gap).elapsed,480000);
 assert.equal(B.remaining(first(gap),B.cursor(first(gap))),22);
 const future=g0();op(future,'record',0,{row:three.id});
 assert.equal(B.cursor(first(future)).id,one.id);assert.equal(B.catalog(future).done,1);
 assert.throws(()=>op(future,'record',0,{row:three.id}));
 op(future,'row',0);op(future,'row',0);assert.equal(B.cursor(first(future)).id,first(future).rows[3].id);
 assert.equal(S.paperState(future).chain.blocks[0].elapsed,0);
 const capacity=g0();const busy=[{day:d1,minutes:370,at:'07:00'}];
 assert(B.agenda(capacity.chain,busy)[d1].clash);
 assert.throws(()=>B.act(capacity,'start',{base:d1,fixed:busy}));
 console.log('PASS 480 + 120 s, pause excluded, duplicate, zero-time check, gap, undo, re-study, later rows, daily cap');
}

if(v3&&numTasks===1403){
 const sample=fresh(),g=B.next(sample.chain),first=B.cursor(g);
 const ordered=v=>v.chain.blocks.map(b=>b.rows.map(r=>r.id));
 const before=structuredClone(sample), held=S.pauseAction({base:d1,value:sample},'暂停英语整科一周');
 assert.deepEqual(held.rules,{'subject:英语':held.until});
 const preview=B.agenda(sample.chain,[],{},null,held.rules,d1);
 assert.equal(Object.keys(preview)[0],held.until);
 for(const rules of [held.rules,{'subject:英语':'manual'},{['row:'+first.id]:'manual'},{['volume:'+first.book]:'manual'}]){
   assert.equal(B.status(sample,d1,[],{},now(d1),rules).priority,false);
   assert.equal(B.voice(sample,'开始学习',{base:d1,now:now(d1),rules}),null);
   assert.equal(B.rollover(sample,d1,[],{},rules),null);
   assert.throws(()=>B.act(sample,'start',{base:d1,now:now(d1),rules}),/暂停/);
 }
 assert.deepEqual(sample,before);
 const release=B.rollover(sample,held.until,[],{},held.rules), updated=release.updated;
 const active=B.next(updated.chain);
 assert.equal(active.date,held.until);
 assert.equal(B.cursor(active).id,first.id);
 assert.deepEqual(ordered(updated),ordered(before));
 assert.equal(updated.chain.blocks.filter(b=>b.waiting).length,61);
 assert.equal(B.catalog(updated).total,numTasks);
 assert.equal(Object.keys(B.agenda(updated.chain)).length,294);
 assert.deepEqual(B.agenda(updated.chain),preview);
 assert.ok(B.status(updated,held.until,[],{},now(held.until),held.rules).priority);
 const manual=S.pauseAction({base:held.until,value:sample,rules:{'subject:英语':'manual'}},'恢复英语排课');
 assert.deepEqual(B.agenda(JSON.parse(manual.paper).chain),preview);
 const synced=B.merge(sample,B.packet(updated));
 B.validate(synced.chain,synced.plans);
 assert.deepEqual(B.agenda(synced.chain),preview);
 B.rollback(synced.chain);
 assert.deepEqual(B.agenda(synced.chain),reference);
 const live=fresh();
 B.act(live,'start',{base:d1,now:now(d1)});
 const holdLive=S.pauseAction({base:d1,now:now(d1)+5000,value:live},'暂停英语');
 assert.equal(B.next(live.chain).since,now(d1));
 const savedTimer=B.next(S.paperState(holdLive.paper).chain);
 assert.equal(savedTimer.elapsed,5000);
 assert.equal(savedTimer.since,0);
 assert.equal(savedTimer.marks.length,0);
 const started=fresh();
 B.act(started,'part',{base:d1,now:now(d1)});
 const partial=B.next(started.chain), cursor=B.cursor(partial);
 const done=B.agenda(started.chain,[],{},null,{'subject:英语':'manual'},d1)[d1];
 assert.ok(done.past&&done.minutes>0&&done.minutes<reference[d1].minutes);
 const continued=B.rollover(started,held.until,[],{},held.rules).updated;
 assert.deepEqual(B.next(continued.chain).marks,partial.marks);
 assert.deepEqual(B.cursor(B.next(continued.chain)),cursor);
 console.log('PASS English subject, volume and row pauses, progress, dated/manual resumption, 294 scheduled + 61 waiting, sync and undo');
}
