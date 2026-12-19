'use strict';
// A read-only calculation over this library. The local evidence editor is
// the only source of verified metadata. Course and model labels cannot opt in.
const Mastery=(()=>{
 const text=s=>typeof s==='string'&&!!s.trim();
 const valid=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&
   Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 // Only fold fullwidth ASCII. NFKC would conflate powers, subscripts and
 // baseline numbers; case also matters for symbols such as CO and Co.
 const clean=s=>s.normalize('NFC').replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
   .replace(/[\u200b-\u200f\u2060\ufeff]/g,'').trim().replace(/\s+/gu,' ');
 const key=s=>clean(s).replace(/\s*([\p{Script=Han}()[\]{}、:.,，。])\s*/gu,'$1');
 const stemKey=s=>clean(s).replace(/^(?:第\s*\d+\s*题\s*[.:、]?|\d+\s*[、:)]|\d+\.(?!\d))\s*/u,'')
   .replace(/\s+/g,'').replace(/[.。?]+$/,'');
 const numberKey=s=>clean(s).replace(/\s+/g,'').replace(/^第(?=\d)/,'').replace(/题$/,'').replace(/^0+(?=\d)/,'')
   .replace(/[-.](\d+)$/,(_,n)=>'.'+Number(n));
 const paperKey=s=>clean(s).replace(/\s+/g,'').replace(/\.(?:pdf|docx?)$/i,'')
   .replace(/(?:[（(【\[]?(?:含答案(?:及解析)?|原卷版?|试题版|解析版?|答案版?|教师版|学生版|清晰版|扫描版|word版|pdf版)[）)】\]]?)+$/i,'')
   .replace(/[《》「」“”_-]/g,'');
 function single(q){
   return q.kind!=='written'&&!q.flagged&&!q.simulation&&!q.quarantine&&!q.sealed&&text(q.stem)&&
     Array.isArray(q.options)&&q.options.length>=2&&Number.isInteger(q.key)&&q.key>=0&&q.key<q.options.length;
 }
 function original(v){
   return text(v?.topic)&&key(v.topic)&&text(v.paper)&&/(?:19|20)\d{2}/.test(clean(v.paper))&&
     text(v.number)&&numberKey(v.number);
 }
 function exclusion(a,q,r,today){
   if(a.skipped||a.first.pick===null)return '首次不会';
   if(a.peeked||a.first.peeked)return '看过答案';
   if(a.first.guess===true||a.guess===true)return '首次标蒙';
   if(a.first.guess!==false||!Number.isInteger(a.first.pick)||a.first.pick<0||a.first.pick>=q.options.length)return '首答记录不完整';
   if(a.first.pick!==q.key)return '首次答错';
   if(!valid(a.firstDay)||a.firstDay>today)return '首答日期待核';
   if(!r)return '';
   if(r.everUnsteady||r.correct===false||r.guess||r.limited||r.skipped)return '重练时未独立答对';
   if(r.written||!valid(r.day)||r.day<a.firstDay||r.day>today||r.correct!==true||
      r.guess!==false||r.limited!==false||!Number.isInteger(r.streak)||r.streak<=0)return '重练记录不完整';
   if(r.trail!=null){
     if(!Array.isArray(r.trail)||!r.trail.length)return '重练记录不完整';
     for(const entry of r.trail){
       if(!Array.isArray(entry)||entry.length!==2||!valid(entry[0])||entry[0]<a.firstDay||entry[0]>r.day)
         return '重练记录不完整';
       if(entry[1]!=='right')return '重练时未独立答对';
     }
   }
   return '';
 }
 // Merge transitively. A scan can share a paper number with a transcription
 // whose stem matches a reprint even when scan and reprint differ.
 function clusters(items){
   const parent=items.map((_,i)=>i),seen=new Map(),groups=new Map();
   function root(i){
     while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}
     return i;
   }
   items.forEach((x,i)=>{
     for(const id of ['p'+JSON.stringify([paperKey(x.paper),numberKey(x.number)]),'s'+stemKey(x.q.stem)]){
       if(!seen.has(id))seen.set(id,i);else parent[root(i)]=root(seen.get(id));
     }
   });
   items.forEach((x,i)=>{
     const k=root(i);
     if(!groups.has(k))groups.set(k,[]);
     groups.get(k).push(x);
   });
   return groups.values();
 }
 // A verified local group is also the unit of identity for follow-up practice.
 // A conflicting topic label is never resolved by the position of the copy.
 function identities(b,state,today){
   const get=typeof Evidence!=='undefined'?Evidence.get:typeof module!=='undefined'?require('./evidence.js').get:null;
   const result=new Map(),items=[];
   if(!get||!valid(today))return result;
   for(const q of b.questions){
     if(!single(q)||!stemKey(q.stem))continue;
     const source=get(state,b,q);
     if(!original(source)||source.day&&(!valid(source.day)||source.day>today))continue;
     items.push({q,topic:key(source.topic),paper:source.paper,number:source.number});
   }
   for(const group of clusters(items)){
     const topic=group[0].topic;
     if(!group.every(x=>x.topic===topic))continue;
     const origin={topic,versions:group.map(x=>x.q)};
     for(const x of group)result.set(x.q.id,origin);
   }
   return result;
 }
 function summarize(name,items){
   const topics=new Map();
   for(const group of clusters(items)){
     const conflict=new Set(group.map(x=>x.topic)).size>1;
     group.sort((x,y)=>x.day.localeCompare(y.day));
     const unstable=group.some(x=>x.reason);
     for(const [i,x] of group.entries()){
       const k=x.topic;
       if(!topics.has(k))topics.set(k,{name:k,days:new Set(),unique:0,items:[],conflicts:0});
       const t=topics.get(k);
       if(conflict){x.reason='同题的考点标注不同';t.conflicts++;}
       else if(!x.reason&&unstable)x.reason='同题另有未通过的记录';
       else if(!x.reason&&i>0)x.reason='与已计入的题重复';
       if(!x.reason){t.days.add(x.day);t.unique++;}
       t.items.push(x);
     }
   }
   let mastered=0;
   const list=[...topics.values()];
   for(const t of list){
     t.days=[...t.days].sort();
     t.status=t.days.length>=2?'mastered':t.conflicts?'conflict':t.unique?'verify':'practice';
     if(t.status==='mastered')mastered++;
   }
   const order={conflict:0,verify:1,practice:2,mastered:3};
   list.sort((a,b)=>order[a.status]-order[b.status]);
   return {name,topics:list,mastered};
 }
 function collect(list,state,today,lookup){
   const get=typeof Evidence!=='undefined'?Evidence.get:typeof module!=='undefined'?require('./evidence.js').get:null;
   const groups=new Map(),result={topics:0,mastered:0,subjects:[]};
   if(typeof get!=='function'||!valid(today))return result;
   for(const b of list){
     const u=state.units?.[b.id];
     if(!u?.answers||!text(b.subject))continue;
     for(const q of b.questions){
       const a=u.answers[q.id];
       if(!a?.first||a.done!==true||a.flagged||a.written||!single(q))continue;
       const source=get(state,b,q);
       if(!original(source)||source.day&&(!valid(source.day)||source.day>today))continue;
       const subject=key(b.subject);
       if(!subject||!stemKey(q.stem))continue;
       if(!groups.has(subject))groups.set(subject,[]);
       groups.get(subject).push({b,q,topic:key(source.topic),paper:source.paper.trim(),number:source.number.trim(),
         source:text(source.source)?source.source:'',answer:text(source.answer)?source.answer:'',
         day:valid(a.firstDay)&&a.firstDay<=today?a.firstDay:'',
         reason:exclusion(a,q,u.reviews?.[q.id],today),
         target:lookup?.(b,q)||{unit:b,section:b.sections?.find(s=>s.id===q.section)},
         causes:typeof Mistakes==='undefined'?[]:Mistakes.tags(a)});
     }
   }
   for(const [name,items] of groups){
     const sub=summarize(name,items);
     result.subjects.push(sub);result.topics+=sub.topics.length;result.mastered+=sub.mastered;
   }
   return result;
 }
 function item(x){
   const s=x.target?.section,unit=x.target?.unit;
   const back=s&&unit?act('starGo:'+unit.id+':'+s.id,'回读 · '+safe(s.title),'link'):'';
   return '<div class="masteryProof"><small>'+safe(x.day||'日期不详')+' · '+(x.reason?'未计入，'+x.reason:'首次独立答对')+'</small>'+
     '<p>'+safe(x.paper)+'　'+safe(x.number)+'</p>'+
     (x.source&&x.answer?'<small>原题 · '+safe(x.source)+'<br>答案 · '+safe(x.answer)+'</small>':'')+
     (x.causes.length?'<small>错因 · '+safe(x.causes.join('、'))+'</small>':'')+
     '<div>'+act('wrong:'+x.b.id+':'+x.q.id,'查看原题','link')+back+'</div></div>';
 }
 function topic(t,more,step){
   const label=t.status==='mastered'?'已掌握':t.status==='conflict'?'需核对题源':t.status==='verify'?'待验证':'还需练习';
   const detail=t.status==='verify'?'还需在另一天独立答对一道不同的真题。':
     t.status==='conflict'?'请先统一同一道题的考点标注。':'';
   return '<details class="masteryTopic" data-status="'+t.status+'"><summary><strong>'+safe(t.name)+'</strong>'+
     '<span>'+label+'</span><small>计入 '+t.unique+' 题 · '+t.days.length+' 天</small></summary>'+
     (detail?'<small>'+detail+'</small>':'')+more(t.items,item,'条记录',0,step)+'</details>';
 }
 function render(model,more){
   const intro='<section class="mastery" aria-label="考点掌握"><div class="masteryHead"><h3>考点掌握</h3>'+
     act('evidence','核对题源','link')+'</div>';
   if(!model.topics)return intro+'<small>当前目录还没有可统计的单选真题。核对原卷和答案出处后，这里会按考点显示进度。</small></section>';
   // Keep deeply nested workbooks from rendering 20³ hidden rows on open.
   const step=model.topics>40?6:20;
   function subject(s){
     return '<details class="masterySubject"><summary>'+safe(s.name)+'<small>已掌握 '+s.mastered+' / '+s.topics.length+'</small></summary>'+
       more(s.topics,t=>topic(t,more,step),'个考点',0,step)+'</details>';
   }
   return intro+'<p>已核实的单选真题涉及 '+model.topics+' 个考点，已掌握 '+model.mastered+' 个。</p>'+
     '<small>在不同天首次独立答对两道不同的真题，才算掌握。重练失误后，这道题不再计入，可用新题验证。</small>'+
     more(model.subjects,subject,'科',0,step)+'</section>';
 }
 return {collect,render,identities};
})();
if(typeof module!=='undefined')module.exports=Mastery;
