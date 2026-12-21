'use strict';
// Read the current library in memory. Nothing here is added to Family or Pocket exports.
const ClassReport=(()=>{
 const recent=new WeakMap();
 const local=ms=>{
   if(!Number.isFinite(ms))return '';
   const d=new Date(ms);
   return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 };
 function periodOf(date,kind){
   if(kind==='日报')return date;
   if(kind==='月报')return date.slice(0,7)+'-01';
   const d=new Date(date+'T00:00:00Z');
   d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
   return d.toISOString().slice(0,10);
 }
 const cut=(s,n)=>{const a=Array.from(String(s||'').replace(/\s+/g,' ').trim());return a.length<=n?a.join(''):a.slice(0,n-1).join('')+'…'};
 function collect(books,state,today,lookup){
   const rec=typeof Records==='undefined'?require('./records.js'):Records;
   const recall=typeof Recall==='undefined'?require('./recall.js'):Recall;
   const rows=[],seen=new Set();
   function add(date,b,s,fact,rank){
     if(!s||!recall.validDay(date)||date>today)return;
     const topic=cut([b.subject,b.volume,b.title,s.title].filter(Boolean).join(' · '),180);
     const key=JSON.stringify([date,b.id,s.id,fact]);
     if(seen.has(key))return;
     seen.add(key);rows.push({date,topic,fact:cut(fact,290),rank});
   }
   for(const b of books){
     const u=state.units?.[b.id]||{},sections=new Map(b.sections.map(s=>[s.id,s]));
     for(const [date,d] of Object.entries(state.days||{})){
       const read=d?.readSections?.[b.id];
       if(Array.isArray(read))for(const id of read)add(date,b,sections.get(id),'读过本节。',4);
     }
     function block(key){
       const match=/^([ab])-(.+)-(\d+)$/.exec(key);
       if(!match)return [];
       const s=sections.get(match[2]);
       return [s,s?.[match[1]==='b'?'body':'after']?.[+match[3]]];
     }
     for(const m of Array.isArray(u.marks)?u.marks:[]){
       const [s]=block(m?.block);
       if(m?.quote?.trim?.())add(local(m.created),b,s,'划读「'+cut(m.quote,110)+'」',1);
     }
     for(const line of Array.isArray(u.ink?.book)?u.ink.book:[]){
       if(!line?.created)continue;
       const [s,p]=block(line.id),quote=line.span?.quote;
       if(quote)add(local(line.created),b,s,'划线「'+cut(quote,110)+'」',1);
       else if(p)add(local(line.created),b,s,'手绘所在段落（节选）「'+cut(p,110)+'」',1);
       else if(/^t-/.test(line.id))add(local(line.created),b,sections.get(line.id.slice(2)),'表格上有手绘标记。',1);
     }
     for(const [i,q] of b.questions.entries()){
       const a=u.answers?.[q.id],r=u.reviews?.[q.id];
       if(!a?.first||!a.done||a.flagged||q.flagged||q.quarantine||q.sealed||q.simulation)continue;
       const found=lookup?.(b,q),unit=found?.section?found.unit:b,s=found?.section||sections.get(q.section);
       const name=cut(b.title,26)+' 第'+(i+1)+'题 · '+cut(q.stem,68);
       if(q.kind==='written'){
         const status=recall.writtenStatus(q,a);
         if(status)add(a.firstDay,unit,s,name+({skipped:' · 跳过',pending:' · 书面作答未核对',right:' · 书面核对正确',partial:' · 书面核对部分正确',wrong:' · 书面核对错误'}[status]||' · 书面题'),2);
         continue;
       }
       if(!Number.isInteger(q.key)||!q.options?.[q.key])continue;
       let result=rec.firstResult(q,a);
       if(!result)continue;
       if(result==='独立答对'&&(a.first.peeked||a.guess))result='答对但有提示或猜测';
       const picked=result==='首次答错'?'，选了「'+cut(q.options[a.first.pick],38)+'」，资料答案「'+cut(q.options[q.key],38)+'」':'';
       add(a.firstDay,unit,s,name+' · '+result+picked,result==='独立答对'?3:0);
       const last=rec.lastResult(r,a.firstDay,today);
       if(!last)continue;
       const labels={right:'重练独立答对',wrong:'重练答错',guess:'重练蒙对',guessWrong:'重练蒙错',limited:'当天重试后答对',skip:'重练不会'};
       const trail=recall.history(r);
       for(const [j,[date,code]] of trail.entries()){
         if(date<a.firstDay||!labels[code])continue;
         const outcome=j===trail.length-1?last:labels[code];
         const prior=recall.validDay(a.firstDay)?'（同题 '+a.firstDay+' '+result+'）':'';
         add(date,unit,s,name+' · '+outcome+prior,0);
       }
     }
   }
   if(state.paperStudy?.chain){
     const engine=typeof BookBlocks==='undefined'?require('./book-blocks.js'):BookBlocks;
     for(const {day,seconds,parts} of engine.studyDays(state.paperStudy))if(day<=today)
       rows.push({date:day,topic:'英语 · 实体书',fact:'完成 '+parts+' 段，实际计时 '+seconds+' 秒。',rank:4});
   }
   return rows.sort((a,b)=>b.date.localeCompare(a.date)||a.rank-b.rank);
 }
 function select(rows,period,from){
   const pool=rows.filter(r=>periodOf(r.date,period)===from);
   const items=[],bytes=new TextEncoder();
   let size=0;
   // Give each topic a turn before filling the remaining budget with repeated attempts.
   const counts=new Map();
   const queue=pool.map(r=>{const n=counts.get(r.topic)||0;counts.set(r.topic,n+1);return {r,n}});
   queue.sort((a,b)=>Number(a.r.rank===4)-Number(b.r.rank===4)||a.n-b.n||a.r.rank-b.r.rank);
   for(const {r:{date,topic,fact}} of queue){
     const item={date,topic,fact};
     size+=bytes.encode(JSON.stringify(item)).length+1;
     if(items.length>=80||size>36500)break;
     items.push(item);
   }
   items.sort((a,b)=>a.date.localeCompare(b.date));
   return {total:pool.length,packet:{period,from,to:pool[0]?.date||from,items}};
 }
 function mount(el,books,state,today,lookup,period){
   const rows=collect(books,state,today,lookup);
   let kind=['日报','周报','月报'].includes(period)?period:'日报',anchor=rows[0]?.date||today;
   if(!recent.has(state))recent.set(state,new Map());
   const cache=recent.get(state);
   const find=s=>el.querySelector(s);
   function draw(focus){
     const dates=[...new Set(rows.map(r=>periodOf(r.date,kind)))];
     const start=periodOf(anchor,kind),{total,packet}=select(rows,kind,start);
     const key=JSON.stringify(packet),entry=cache.get(key),items=packet.items;
     const label=d=>kind==='周报'?d+' 起':kind==='月报'?d.slice(0,7):d;
     const teacher=Tutor.provider(),ready=Tutor.enabled('chat');
     const cite=x=>'<details><summary>'+safe(x.topic)+'<small> · '+x.date+'</small></summary><p>'+safe(x.fact)+'</p></details>';
     const latest=items.findLast(x=>!x.fact.startsWith('读过'))||items.at(-1);
     const body=entry?.parts?.map(p=>'<div class="classParagraph"><p>'+safe(p.text)+'</p>'+cite(items[p.source-1])+'</div>').join('');
     el.innerHTML='<div class="classTools"><div role="group" aria-label="报告范围">'+['日报','周报','月报'].map(k=>'<button data-period="'+k+'" aria-pressed="'+(kind===k)+'">'+k+'</button>').join('')+'</div>'+
       (dates.length?'<select aria-label="有课堂内容的日期">'+dates.map(d=>'<option value="'+d+'" '+(d===start?'selected':'')+'>'+label(d)+'</option>').join('')+'</select>':'')+'</div>'+
       '<header>'+mascot()+'<div><strong>'+(body?'课后小结':latest?'课堂回看':'还没有可回看的内容')+'</strong><small>'+(body?safe(entry.by)+' · 展开小节名核对依据':latest?safe(latest.topic):'读完一节、划出重点或提交练习后，回来看看。')+'</small></div></header>'+
       (body||(!latest?'':('<p>'+safe(latest.fact)+'</p>')))+
       (items.length?'<details class="classSources"><summary>查看本期依据'+(total>items.length?'（已选 '+items.length+' / '+total+' 条）':'')+'</summary>'+items.map(cite).join('')+'</details>'+
       (entry?.pending?'<p role="status">正在对照标记和作答…</p>':!ready?act('aiSettings','设置文字模型','link'):
        '<button class="primary" data-generate>'+(body?'重新生成':'生成'+kind)+'</button><small>点击后将上面的依据发给 '+safe(teacher)+'，使用答疑预算。只发送文字，不发手写图像。</small>')+
       (entry?.error?'<p role="alert">'+safe(entry.error)+'</p>':''):'');
     for(const b of el.querySelectorAll('[data-period]'))b.onclick=()=>{kind=b.dataset.period;draw('[aria-pressed=true]')};
     if(find('select'))find('select').onchange=e=>{anchor=rows.find(x=>periodOf(x.date,kind)===e.target.value).date;draw('select')};
     if(entry?.pending)entry.refresh=()=>{if(el.isConnected&&kind===packet.period&&periodOf(anchor,kind)===start)draw('[data-generate]')};
     if(find('[data-generate]'))find('[data-generate]').onclick=async()=>{
       const value={parts:entry?.parts,by:entry?.by,pending:true};
       cache.set(key,value);draw();
       try{
         const result=await Tutor.ask('classReport',packet);
         if(!result.paragraphs?.length||!result.paragraphs.every(p=>items[p.source-1]&&p.text?.trim()))throw Error('缺少对应依据，请稍后再试。');
         value.parts=result.paragraphs;value.by=teacher;
       }catch(e){value.error=e.message||'生成失败，请检查模型和预算。'}
       finally{
         value.pending=false;
         if(cache.size>16)cache.delete(cache.keys().next().value);
         value.refresh?.();delete value.refresh;
       }
     };
     if(focus)find(focus)?.focus({preventScroll:true});
   }
   draw();
 }
 return {collect,select,mount,periodOf};
})();
if(typeof module!=='undefined')module.exports=ClassReport;
