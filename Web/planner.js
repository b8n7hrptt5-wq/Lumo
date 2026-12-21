'use strict';
// All computations use the reader's local YYYY-MM-DD day. No clocks, network or storage here.
const Planner=(()=>{
  const IT='信息技术', science=['物理','化学','生物'], light=['政治','历史','地理'];
  const written=[...science,...light];
  const defaults={};
  const bounded=(v,a,b)=>Math.min(b,Math.max(a,v));
  const number=(n,otherwise=0)=>Number.isFinite(n)?n:otherwise;
  const sum=list=>list.reduce((n,t)=>n+t.minutes,0);
  const index=d=>Date.parse(d+'T00:00:00Z')/86400000;
  const valid=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(index(d))&&new Date(index(d)*86400000).toISOString().slice(0,10)===d;
  const elapsed=(st,day)=>Math.floor(Math.max(0,number(st.days?.[day]?.seconds))/60);
  const beforeOr=(d,lim)=>valid(d)&&d<=lim;
  const unit=(st,b)=>st.units?.[b.id]||{};
  const previous=(st,b)=>unit(st,b).completed;
  // The old completion is an upper bound for the date of a carried answer.
  // Never turn it into a first submission date or completion of the new book.
  const originDay=(u,a,day)=>beforeOr(a?.firstDay,day)?a.firstDay:
    beforeOr(u.completed,day)?u.completed:u.revision?.prior;
  const started=u=>!!(u?.route||u?.positions?.book||u?.positions?.quiz||Object.keys(u?.answers||{}).length);
  const pending=(b,u)=>b.questions.filter(q=>!q.flagged&&!u.answers?.[q.id]?.done&&!u.answers?.[q.id]?.flagged);
  function needsWrittenReview(q,a){
    const result=(typeof module==='undefined'?Recall:require('./recall.js')).writtenStatus(q,a);
    return result==='wrong'||result==='partial'||result==='skipped';
  }
  // A pending self-check may be completed after today's plan was made.
  // Index positions are enough to invalidate that cached plan. Never store
  // written text, rubric details or reference answers in the planner.
  function writtenPool(books,st,day){
    const ids=[];
    books.forEach((b,i)=>{
      const u=unit(st,b);
      if(!u.answers)return;
      b.questions.forEach((q,j)=>{
        if(q.kind!=='written'||!u.answers[q.id])return;
        const a=u.answers[q.id],date=originDay(u,a,day);
        if(beforeOr(date,day)&&date!==day&&needsWrittenReview(q,a))ids.push(i+'.'+j);
      });
    });
    return ids.join(',');
  }
  const isWrong=(a,q)=>!!a?.first&&(a.peeked||a.first.guess||a.first.pick!==q.key);
  const custom=s=>s&&Object.hasOwn(s,'subjects');
  const minute=opts=>bounded(Math.floor(number(opts?.nowMinutes)),0,1440);
  const localTime=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(d)&&valid(d.slice(0,10));
  const examMinute=d=>valid(d)?0:Number(d.slice(11,13))*60+Number(d.slice(14,16));
  const shift=(d,n)=>{
    const value=new Date((index(d)+n)*86400000).toISOString().slice(0,10);
    return valid(value)?value:d;
  };
  const byDate=(a,b)=>a===b?0:!a?1:!b?-1:a<b?-1:1;
  function fields(v){
    return {...(v?.source==='paper'?{source:'paper'}:{}),enabled:v?.enabled!==false,exam:(localTime(v?.exam)||valid(v?.exam))?v.exam:'',
      learn:valid(v?.learn)?v.learn:'',review:valid(v?.review)?v.review:''};
  }
  function settings(st){
    const s=st.planSettings||{},v={};
    if(custom(s)){
      // Object.fromEntries preserves even a subject named "__proto__" as data.
      const map=s.subjects;
      v.subjects=Object.fromEntries(map&&typeof map==='object'&&!Array.isArray(map)?
        Object.entries(map).map(([name,value])=>[name,fields(value)]):[]);
    }else{
      for(const key of ['itLearn','itReview','learn','review'])v[key]=valid(s[key])?s[key]:defaults[key];
      v.itExam=valid(s.itExam)?s.itExam:null;
      if(v.itLearn>v.itReview)v.itLearn=v.itReview;
      if(v.learn>v.review)v.learn=v.review;
    }
    v.finished=Array.isArray(s.finished)?[...new Set(s.finished.filter(x=>typeof x==='string'))]:[];
    v.core=bounded(Math.floor(number(s.core,300)),1,480);
    v.extra=bounded(Math.floor(number(s.extra,120)),0,480-v.core);
    return v;
  }
  function subjectPlan(s,subject,day,opts={}){
    const manual=Array.isArray(s.finished)&&s.finished.includes(subject);
    if(!custom(s)){
      const it=subject===IT;
      return {enabled:true,exam:'',
        learn:it?s.itLearn:s.learn,review:it?s.itReview:s.review,finished:manual};
    }
    const value=s.subjects&&Object.hasOwn(s.subjects,subject)?s.subjects[subject]:null;
    const {enabled,exam,learn,review}=fields(value),date=exam.slice(0,10);
    let end=review||(date?shift(date,-1):'');
    if(date&&!review&&learn>end)end=learn;
    if(date&&end>date)end=date;
    let start=learn||(end?shift(end,-3):'');
    if(end&&start>end)start=end;
    const over=!!(date&&(date<day||date===day&&exam.length>10&&minute(opts)>=examMinute(exam)));
    return {enabled,exam,learn:start,review:end,finished:manual||over};
  }
  function available(s,name,day,opts){
    const plan=subjectPlan(s,name,day,opts);
    return plan.enabled&&!plan.finished;
  }
  // NSDictionary may serialize both levels of the preferences in a different order.
  function sameSettings(a,b){
    if(!a||custom(a)!==custom(b))return false;
    if(custom(b)){
      const x=a.subjects,y=b.subjects;
      if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==Object.keys(y).length||
        !Object.entries(y).every(([name,value])=>Object.hasOwn(x,name)&&
          Object.entries(value).every(([k,v])=>x[name]?.[k]===v)))return false;
    }
    return Object.keys(b).every(k=>k==='subjects'||(k==='finished'?
      Array.isArray(a.finished)&&a.finished.length===b.finished.length&&b.finished.every(x=>a.finished.includes(x)):
      a[k]===b[k]));
  }
  const chars=s=>(s.title?.length||0)+s.body.join('').length+
    (s.after||[]).join('').length+(s.table||[]).flat().join('').length;
  function lengthOf(b){
    // Count text the student actually sees, excluding metadata, URLs and inline media.
    const reading=Math.round(b.sections.reduce((n,s)=>n+chars(s),0)/95);
    return bounded(Math.max(Math.ceil(number(b.minutes)),reading+2*b.questions.length+b.sections.length),5,480);
  }
  // Estimate pace only from days with a measured duration and a finished unit.
  function calibration(books,st,day){
    const byDay=new Map();
    for(const b of books){
      const d=previous(st,b);
      if(valid(d)&&d<day&&elapsed(st,d)>0){
        const sample=byDay.get(d)||{observed:0,expected:0};
        sample.observed+=number(unit(st,b).seconds)/60;
        sample.expected+=lengthOf(b);
        byDay.set(d,sample);
      }
    }
    const dates=[...byDay.keys()].sort().slice(0,3);
    const samples=dates.map(d=>{
      const sample=byDay.get(d);
      return bounded((sample.observed||elapsed(st,d))/sample.expected,0.7,2);
    });
    return (samples.reduce((a,b)=>a+b,0)+1)/(samples.length+1);
  }
  // Read-only estimate for the progress strip. Unlike schedule allocation, it
  // has no minimum slot and never books time or infers mastery from scrolling.
  function readingEstimate(b,u,pace,fraction){
    const scale=Number.isFinite(pace)?bounded(pace,.7,2):1;
    const count=pending(b,u).length;
    const words=Math.max(0,lengthOf(b)-b.questions.length*2);
    const rest=words*(1-bounded(number(fraction),0,1));
    return {count,minutes:Math.ceil((rest+count*2)*scale)};
  }
  function held(st,key,d){
    const rule=st?.studyPauses?.[key];
    return rule==='manual'||valid(rule)&&rule>d;
  }
  function allowed(st,b,s,d){
    return !held(st,'subject:'+b.subject,d)&&!held(st,'lesson:'+b.id+'/'+s.id,d);
  }
  function schedulable(b,st,d){
    if(held(st,'subject:'+b.subject,d))return false;
    if(!st?.studyPauses||!b.sections?.some(s=>!allowed(st,b,s,d)))return true;
    const u=unit(st,b);
    return (typeof module==='undefined'?Core:require('./core.js')).sections(b,u)
      .some(r=>(u.completed||!r.done)&&allowed(st,b,r.s,d));
  }
  function remaining(b,u,pace,st,day){
    const estimate=Math.round(lengthOf(b)*pace);
    const rows=(typeof module==='undefined'?Core:require('./core.js')).sections(b,u);
    if(st?.studyPauses)for(const r of rows)if(!allowed(st,b,r.s,day))r.done=true;
    let fraction=rows.filter(r=>!r.done).length/Math.max(1,rows.length);
    if(!u.completed&&Array.isArray(u.revision?.sections)){
      // The prior edition has already been read. Its scroll anchor may refer
      // to an untouched section after the insertion, not proof of reading it.
      const changed=new Set(u.revision.sections);
      const weights=b.sections.map(s=>95+chars(s));
      fraction=rows.reduce((total,r,i)=>total+(!r.done&&changed.has(r.s.id)?weights[i]:0),0)/
        weights.reduce((a,b)=>a+b,0);
    }
    const unread=Math.max(0,estimate-2*b.questions.length*pace)*fraction;
    const questions=rows.reduce((n,r)=>n+(r.done?0:r.total-r.answered),0);
    return Math.max(3,Math.round(unread+2*questions*pace));
  }
  function capacity(st,day,s,opts){
    const used=elapsed(st,day);
    let available=480-used;
    if(Number.isFinite(opts.nowMinutes)){
      // Keep a small break allowance. Only legacy profiles use the personal 11–23 window.
      const left=custom(s)?1440-minute(opts):23*60-Math.max(11*60,opts.nowMinutes);
      available=Math.min(available,Math.floor(left*.85));
    }
    if(Number.isFinite(opts.remainingMinutes))available=Math.min(available,Math.floor(opts.remainingMinutes));
    const schedule=typeof StudySchedule!=='undefined'?StudySchedule:typeof require==='function'?require('./schedule.js'):null;
    const paper=st.paperStudy&&schedule?schedule.paperDays(st.paperStudy,day,s.core,st.studyLimits||{},schedule.fixedRows(st.fixedStudy),used,1,st.studyPauses).days[day]||[]:[];
    const reserved=paper.reduce((n,p)=>n+p.minutes,0)+(Array.isArray(st.fixedStudy)?st.fixedStudy:[]).reduce((n,x)=>n+(x?.day===day&&Number.isInteger(x.minutes)&&x.minutes>0&&x.minutes<=480?x.minutes:0),0);
    const manual=reserved?Math.max(0,(st.studyLimits?.[day]??s.core)-reserved):st.studyLimits?.[day];
    if(Number.isInteger(manual))available=Math.min(available,Math.max(0,manual-used));
    const core=Math.max(0,Math.min(available,(Number.isInteger(manual)?manual:s.core)-used));
    const extra=Math.max(0,Math.min(available-core,s.extra,s.core+s.extra-used-core-reserved));
    return {used,core,extra};
  }
  function histories(b,u,day,st){
    const rows=[];
    for(const q of b.questions){
      if(st?.studyPauses&&!allowed(st,b,{id:q.section},day))continue;
      const a=u.answers?.[q.id],review=u.reviews?.[q.id];
      if(!a?.first||!a.done||a.removedFromReview||a.flagged||q.flagged)continue;
      const written=q.kind==='written';
      if(written?!needsWrittenReview(q,a):a.written)continue;
      const origin=originDay(u,a,day);
      // Re-completing an updated lesson may be later than a real review of an
      // unchanged question. Only an actual firstDay can invalidate that review.
      const replay=beforeOr(review?.day,day)&&(!beforeOr(a.firstDay,day)||review.day>=a.firstDay);
      const last=replay?review.day:origin;
      if(!beforeOr(last,day)||last===day)continue;
      const solid=replay&&review.correct&&!review.guess&&!review.limited&&
        (!written||review.written===true&&review.selfCheck==='right'&&!review.skipped);
      const streak=solid?Math.max(1,number(review.streak)):0;
      const age=index(day)-index(last);
      const interval=[1,2,4][streak]??Infinity;
      rows.push({id:q.id,weak:replay?!solid:written||!!isWrong(a,q),initial:!replay,age,due:age>=interval});
    }
    return rows;
  }
  function inventory(books,st,day,s,pace,opts){
    const all=new Map();
    books.forEach((b,i)=>{
      const name=b.subject,u=unit(st,b);
      if(!schedulable(b,st,day))return;
      if(!all.has(name)){
        const plan=subjectPlan(s,name,day,opts);
        if(!plan.enabled||plan.finished)return;
        const window=custom(s)&&plan.exam.slice(0,10)===day?examMinute(plan.exam)-minute(opts):Infinity;
        all.set(name,{name,deadline:plan.learn,review:plan.review,exam:plan.exam,window,left:[],past:[],last:0,weak:0});
      }
      const g=all.get(name);
      const rows=histories(b,u,day,st);
      const info={b,n:i+1,sequence:g.left.length+g.past.length+1,minutes:remaining(b,u,pace,st,day),rows};
      g.weak+=rows.filter(r=>r.weak).length;
      if(u.completed){
        g.past.push(info);
        if(valid(u.completed))g.last=Math.max(g.last,index(u.completed));
      }else g.left.push(info);
    });
    return all;
  }
  function task(info,kind,phase,deadline,rows=[],focus=false){
    const {b,n,sequence}=info,learn=kind==='learn';
    return {
      id:(learn?'L':'R')+n,bookId:b.id,subject:b.subject,title:b.title,kind,phase,sequence,deadline,
      optional:false,done:false,focus,initial:rows.some(r=>r.initial),weak:rows.filter(r=>r.weak).length,
      questionIds:rows.map(r=>r.id),
      minutes:learn?info.minutes:Math.max(focus?6:3,rows.length*2+1)
    };
  }
  function examGroups(day,s,rotate=false){
    const offset=index(day)-index(s.learn)-1;
    const final=!rotate&&day===s.review;
    const rotation=['物理','政治','化学','历史','生物','地理'];
    const first=final?['物理','政治','生物','地理','化学','历史']:
      [...rotation.slice(offset*2%6),...rotation.slice(0,offset*2%6)];
    return day>s.learn&&day<=s.review?first:[];
  }
  function planFor(books,st,day,opts,old){
    if(!valid(day))throw Error('无效的学习日期');
    const s=settings(st),cap=capacity(st,day,s,opts),neutral=custom(s);
    const eligible=neutral?books.filter(b=>available(s,b.subject,day,opts)):books;
    const pace=calibration(eligible,st,day);
    const groups=inventory(books,st,day,s,pace,opts);
    const tasks=[],risks=[],seen=new Set();
    const active=books.find(b=>b.id===st.current);
    const carry=old?.day===day?old.tasks.filter(t=>t.done&&(!neutral||groups.has(t.subject))&&books.some(b=>b.id===t.bookId)):[];
    let core=cap.core,extra=cap.extra,postponed=0;
    for(const t of carry){tasks.push({...t});seen.add(t.id);}
    const cursor=new Map();
    function take(t,optional=false){
      if(seen.has(t.id))return false;
      const at=cursor.get(t.subject)||0;
      // A small later lesson cannot fill a gap left by a longer prerequisite.
      if(t.kind==='learn'&&groups.get(t.subject).left[at]?.b.id!==t.bookId)return false;
      const used=cap.core-core+cap.extra-extra;
      const cutoff=groups.get(t.subject).window;
      const budget=Math.min(optional?extra:core,cutoff-used);
      if(budget<=0)return false;
      if(Number.isFinite(cutoff))t.fixed=true;
      if(t.minutes>budget){
        // A long unit can be continued tomorrow. Never split it into separate lessons.
        if(t.kind==='review'){
          // A review of a large imported unit can exceed even a full day's budget.
          // Keep a real subset, not a shorter time label on all the questions.
          if(budget<3)return false;
          const slots=Math.floor((budget-1)/2);
          postponed+=Math.max(0,t.questionIds.length-slots);
          t.questionIds=t.questionIds.slice(0,slots);
          t.weak=Math.min(t.weak,t.questionIds.length);
          t.minutes=2*t.questionIds.length+1;
        }else{
          if((budget<8&&budget<cap.core&&!Number.isFinite(cutoff))||optional)return false;
          t.partial=true;t.totalMinutes=t.minutes;t.minutes=budget;
        }
      }
      if(optional)extra-=t.minutes;else core-=t.minutes;
      if(t.kind==='learn')cursor.set(t.subject,t.partial?Infinity:at+1);
      seen.add(t.id);t.optional=optional;tasks.push(t);return true;
    }
    const group=groups.get(active?.subject),current=group?.left[0];
    const record=current&&unit(st,current.b);
    const ongoing=current&&started(record)&&(st.route==='book'||st.route==='quiz');
    // A subject with an exam today has its own minute budget. Finish its work
    // before the next exam slot, respecting weak questions and textbook order.
    const timed=[...groups.values()].filter(g=>Number.isFinite(g.window)).sort((a,b)=>a.window-b.window);
    const compareRows=(a,b)=>Number(b.weak)-Number(a.weak)||Number(b.due)-Number(a.due)||b.age-a.age;
    const priority=x=>x.rows.reduce((best,r)=>Math.max(best,Number(r.due)*100+Number(r.weak)*200+Math.min(90,r.age)),0);
    const candidates=g=>g.past.concat(g.left).filter(x=>x.rows.length).sort((a,b)=>priority(b)-priority(a)||a.n-b.n);
    const timedExtra=[];
    for(const g of timed){
      const start=tasks.length;
      const urgent=candidates(g).map(x=>task(x,'review',0,g.review,[...x.rows].sort(compareRows),true));
      const lessons=g.left.map(x=>task(x,'learn',0,g.deadline));
      if(current&&group===g&&ongoing)urgent.unshift(lessons.shift());
      for(const t of [...urgent,...lessons]){
        if(!take(t))timedExtra.push(t);
      }
      if(tasks.length===start&&urgent.length)risks.push(g.name+'在 '+g.exam.slice(11)+' 开考，剩余时间不够安排整组复习。');
    }
    // Reserve the cumulative minimum for each deadline before reviews,
    // optional work or a course left open yesterday can spend those minutes.
    const dated=[...groups.values()].filter(g=>(neutral||Array.isArray(st.days?.[day]?.strengthen))&&g.deadline&&!Number.isFinite(g.window)&&g.left.length)
      .sort((a,b)=>byDate(a.deadline,b.deadline));
    const last=g=>custom(s)&&s.subjects[g.name]?.learn?shift(g.deadline,-1):g.deadline;
    dated.sort((a,b)=>byDate(last(a),last(b)));
    let neededToday=0,totalDue=0;
    for(const g of dated){
      totalDue+=sum(g.left);
      neededToday=Math.max(neededToday,totalDue-Math.max(0,index(last(g))-index(day))*s.core);
    }
    for(const g of dated){
      for(const info of g.left){
        if(neededToday<=0||core<=0)break;
        const t=task(info,'learn',0,g.deadline);t.fixed=true;
        if(take(t))neededToday-=t.minutes;
      }
    }
    // Topics come from an explicit check-in, never from unvalidated AI tasks.
    // Rebuild postponed tasks from current records. A completion, a changed
    // question bank or a new prerequisite since yesterday takes precedence.
    const carried=st.deferredStudy?.target===day&&st.studyLimits?.[st.deferredStudy.from]===0&&Array.isArray(st.deferredStudy.tasks)?st.deferredStudy.tasks:[];
    for(const item of carried){
      const g=groups.get(item?.subject);
      if(!g||item.optional||Number.isFinite(g.window))continue;
      const info=(item.kind==='learn'?g.left:g.past.concat(g.left)).find(x=>x.b.id===item.bookId);
      if(!info)continue;
      if(item.kind==='learn')take(task(info,'learn',0,g.deadline));
      if(item.kind==='review'){
        const rows=info.rows.filter(r=>item.questionIds?.includes(r.id));
        if(rows.length)take(task(info,'review',0,g.review,rows));
      }
    }
    const wanted=[...(Array.isArray(st.days?.[day]?.strengthen)?st.days[day].strengthen:[]),...carried.filter(x=>x?.kind==='focus')];
    if(Array.isArray(wanted))for(const request of wanted){
      const b=books.find(b=>b.id===request?.bookId),g=groups.get(b?.subject);
      if(!g||!b||Number.isFinite(g.window)||!Array.isArray(request.sections))continue;
      const sections=b.sections.filter(x=>request.sections.includes(x.id)&&allowed(st,b,x,day));
      const n=books.indexOf(b)+1;
      if(!sections.length||seen.has('F'+n))continue;
      // Reviewing a preview must not displace the actual unfinished lesson.
      if(!previous(st,b)&&g.left.length){
        const first=g.left[0];
        if(!seen.has('L'+first.n))take(task(first,'learn',0,g.deadline));
        if(first.b!==b||!seen.has('L'+first.n))continue;
      }
      const minutes=Math.min(12,sections.length*3);
      if(core<minutes){risks.push(b.subject+'的加强复习还需 '+minutes+' 分钟，优先保留到期新课。');continue;}
      take({id:'F'+n,kind:'focus',bookId:b.id,subject:b.subject,title:sections.map(x=>x.title||b.title).join('、'),
        sections:sections.map(x=>x.id),minutes,phase:0,sequence:0,deadline:g.review,weak:0,fixed:true,done:false,questionIds:[]});
    }
    if(ongoing&&!Number.isFinite(group.window))take(task(current,'learn',0,group.deadline));
    const untimed=[...groups.values()].filter(g=>!Number.isFinite(g.window));
    const byExam=(a,b)=>byDate(a.exam,b.exam);
    const exams=neutral?untimed.filter(g=>g.deadline&&g.review&&day>g.deadline&&
      (day<=g.review||g.exam&&day<g.exam.slice(0,10)))
      .sort((a,b)=>a.review.localeCompare(b.review)||byExam(a,b)||b.weak-a.weak).map(g=>g.name):
      examGroups(day,s).filter(name=>groups.has(name));
    // Legacy calendars use the original rotation. Independent schedules rank
    // only by each subject's dates, remaining workload and learning history.
    const focusSubjects=(neutral?exams:examGroups(day,s,true)).filter(name=>{
      const g=groups.get(name);
      return g&&[...g.past,...g.left].some(x=>x.rows.length);
    }).slice(0,2);
    const itDrill=!neutral&&day>s.itLearn&&day<=s.itReview;
    const itLight=!neutral&&day>s.itReview&&day<s.itExam&&index(day)===index(s.itReview)+1;
    const must=[],due=[],later=[];
    const learning=untimed.filter(g=>g.left.length);
    const work=g=>sum(g.left);
    // On a short day, do not fill every available minute with already successful repeats.
    const baseline=learning.reduce((minutes,g)=>{
      if(!g.deadline)return minutes;
      const pending=sum(g.left.filter(info=>!seen.has('L'+info.n)));
      const days=Math.max(1,index(g.deadline)-index(day)+1);
      return minutes+Math.max(Math.ceil(pending/days),pending-(days-1)*s.core);
    },0);
    for(const g of untimed){
      const it=!neutral&&g.name===IT,rank=exams.indexOf(g.name);
      const special=it?(itDrill||itLight):rank>=0;
      const heavy=it?itDrill:focusSubjects.includes(g.name);
      const options=candidates(g),deadline=g.review;
      const span=neutral?(g.review?index(g.review)-index(day)+1:1):
        it?index(s.itReview)-index(s.itLearn):Math.ceil((index(s.review)-index(s.learn))/3);
      const quota=heavy?Math.max(1,Math.ceil(g.past.length/Math.max(1,span))):1;
      if(special&&!options.length&&g.left.length===0&&!g.past.some(x=>previous(st,x.b)===day||
        x.b.questions.some(q=>unit(st,x.b).reviews?.[q.id]?.day===day)))risks.push(g.name+'暂无可重练的已答题。');
      for(const [i,info] of options.entries()){
        const rows=info.rows.filter(r=>r.due);
        const targeted=special&&i<quota;
        const list=[...(targeted?info.rows:rows.length?rows:info.rows)]
          .sort(compareRows);
        const t=task(info,'review',1,deadline,list,targeted&&heavy);
        if(seen.has(t.id)||(it&&itLight&&i>0))continue;
        if(targeted&&i===0){t.fixed=true;must.push(t);}
        else if(special&&!targeted&&rows.length&&!t.weak)later.push(t);
        else if(rows.length||targeted)due.push(t);
        else if(!special&&(!deadline||day<=deadline)&&info.rows.some(r=>r.age>=7))later.push(t);
      }
    }
    must.sort((a,b)=>exams.indexOf(a.subject)-exams.indexOf(b.subject));
    due.sort((a,b)=>b.weak-a.weak||Number(b.initial)-Number(a.initial)||byDate(a.deadline,b.deadline)||a.sequence-b.sequence);
    const deferred=[],stable=[];
    for(const t of [...must,...due]){
      if(!t.weak&&!t.initial&&!t.focus&&!must.includes(t)&&core-t.minutes<baseline)stable.push(t);
      else if(!take(t))deferred.push(t);
    }
    if(deferred.length)risks.push('约 '+sum(deferred)+' 分钟复习排不进核心时间，优先保留临考科目和易错题。');
    if(stable.length)risks.push('为新课留出时间，已将 '+stable.length+' 组答对过的复习后移。');
    if(current&&!Number.isFinite(group.window)&&started(record)&&!seen.has('L'+current.n))take(task(current,'learn',2,group.deadline));
    const urgency=g=>(work(g)+Math.min(g.weak,10)*8)/(g.deadline?Math.max(1,index(g.deadline)-index(day)+1):Infinity);
    const order=(a,b)=>urgency(b)-urgency(a)||b.weak-a.weak||a.last-b.last;
    const rotation=(a,b)=>a.last-b.last||order(a,b);
    const choices=new Set(tasks.filter(t=>!t.done&&t.kind==='learn'&&
      !Number.isFinite(groups.get(t.subject).window)).map(t=>t.subject));
    function add(g){if(g)choices.add(g.name);}
    let lightGroup;
    if(neutral){
      const sorted=learning.slice().sort((a,b)=>byDate(a.deadline,b.deadline)||
        byExam(a,b)||rotation(a,b));
      for(const g of sorted)if(choices.size<4||g.deadline&&g.deadline<=day)add(g);
    }else{
      if(day<=s.itReview)add(learning.find(g=>g.name===IT));
      for(const g of learning.slice().sort(order))if(day>=g.deadline)add(g);
      const humanities=learning.filter(g=>light.includes(g.name)).sort(rotation);
      const main=learning.filter(g=>!light.includes(g.name)).sort(rotation);
      const short=humanities.find(g=>!choices.has(g.name));
      const wantShort=short&&![...choices].some(name=>light.includes(name));
      for(const g of [...main,...humanities]){
        if(choices.size>=(wantShort?3:4))break;
        if(!wantShort||g!==short)add(g);
      }
      if(wantShort&&choices.size<4)add(short);
      if(main.length>=3)lightGroup=[...choices].map(name=>groups.get(name)).find(g=>light.includes(g.name)&&day<g.deadline);
    }
    const selected=[...choices].map(name=>groups.get(name)).filter(g=>g?.left.length);

    const queues=selected.map(g=>({g,list:g.left.filter(x=>!seen.has('L'+x.n)),picked:[]}));
    // Reserve a first pass for each selected subject, then group each subject's units together.
    let room=core,partial=null;
    while(room>0){
      let changed=false;
      for(const row of queues){
        if(!row.list.length||room<=0)continue;
        if(row.g===lightGroup&&row.picked.length)continue;
        const b=row.list[0];
        if(b.minutes>room&&queues.some(r=>r.list[0]?.minutes<=room&&
          (r.g!==lightGroup||!r.picked.length)))continue;
        if(b.minutes>room&&room<8&&room<cap.core)continue;
        if(b.minutes>room)partial=b;
        row.picked.push(row.list.shift());room-=b.minutes;changed=true;
      }
      if(!changed)break;
    }
    // Place a partial unit last to avoid evicting another subject's complete lesson.
    const planned=queues.flatMap(row=>row.picked.filter(x=>x!==partial).map(info=>task(info,'learn',3,row.g.deadline)));
    if(partial)planned.push(task(partial,'learn',3,groups.get(partial.b.subject).deadline));
    if(!neutral&&planned[0]?.subject===IT&&day<=s.itLearn&&!tasks.some(t=>!t.done&&t.kind==='learn'))planned[0].phase=2;
    for(const t of planned)take(t);
    const blocked=new Set(tasks.filter(t=>t.partial).map(t=>t.subject));
    for(const t of timedExtra){
      if(t.kind==='learn'&&blocked.has(t.subject))continue;
      t.phase=4;
      if(!take(t,true)&&t.kind==='learn')blocked.add(t.subject);
    }
    for(const t of [...deferred,...stable,...later]){t.phase=4;take(t,true);}
    if(postponed)risks.push('剩余 '+postponed+' 道复习题保留原记录，'+(neutral?'本次未安排。':'之后再排。'));
    for(const row of queues){
      if(row.picked.includes(partial)||tasks.some(t=>t.partial&&t.subject===row.g.name))continue;
      for(const info of row.list){
        if(!take(task(info,'learn',5,row.g.deadline),true))break;
      }
    }
    // Estimate required work for each cumulative deadline, without counting optional time.
    let shortfall=0;
    const boundedLearning=[...learning,...timed.filter(g=>g.left.length)].filter(g=>g.deadline);
    for(const deadline of [...new Set(boundedLearning.map(last))].sort()){
      const affected=boundedLearning.filter(g=>last(g)<=deadline);
      const needed=affected.reduce((n,g)=>n+work(g),0);
      const allocated=sum(tasks.filter(t=>t.kind==='learn'&&!t.done&&!t.optional&&t.deadline&&last(groups.get(t.subject))<=deadline));
      const shortage=needed-allocated-Math.max(0,index(deadline)-index(day))*s.core-shortfall;
      if(shortage>0){
        shortfall+=shortage;
        const title=affected.filter(g=>last(g)===deadline).map(g=>g.name).join('、');
        risks.push(title+(deadline<day?'已过 '+deadline+' 的新课目标，今天还差至少 ':'到 '+deadline+' 预计还差至少 ')+shortage+' 分钟。');
      }
    }
    if(!cap.core&&(learning.length||timed.some(g=>g.left.length)))risks.push('今天的核心时间已用完，可以休息或自行调整剩余时间。');
    return {day,pauseKey:JSON.stringify(st.studyPauses||{}),settings:s,tasks,risks,source:'local',change:'',used:cap.used,
      ...(st.plan?.day===day&&st.plan.morningSeen===true?{morningSeen:true}:{}),
      coreBudget:cap.core,extraBudget:cap.extra,shortfall,calibration:pace,
      completedAtPlan:carry.map(t=>t.id),catalogue:books.map(b=>b.id),writtenPool:writtenPool(books,st,day)};
  }
  function followsCourse(tasks,books,st,day=st.plan?.day){
    const waiting=new Map();
    for(const b of books){
      if(previous(st,b)||!schedulable(b,st,day))continue;
      if(!waiting.has(b.subject))waiting.set(b.subject,[]);
      waiting.get(b.subject).push(b.id);
    }
    const offered=new Set();
    for(const t of tasks){
      const queue=waiting.get(t.subject);
      if(!queue||st.units?.[t.bookId]?.completed)continue;
      if(t.kind==='focus'&&!offered.has(t.bookId))return false;
      if(t.kind!=='learn')continue;
      if(queue.shift()!==t.bookId)return false;
      offered.add(t.bookId);
    }
    return true;
  }
  function compatible(p,books,day,st,pool){
    return p?.day===day&&(p.pauseKey||'{}')===JSON.stringify(st.studyPauses||{})&&Array.isArray(p.tasks)&&Array.isArray(p.catalogue)&&p.catalogue.length===books.length&&
      Array.isArray(p.completedAtPlan)&&Array.isArray(p.risks)&&
      [p.coreBudget,p.extraBudget,p.used,p.settings?.core,p.settings?.extra].every(x=>Number.isFinite(x)&&x>=0)&&
      books.every((b,i)=>b.id===p.catalogue[i])&&(p.writtenPool??'')===(pool??writtenPool(books,st,day))&&new Set(p.tasks.map(t=>t?.id)).size===p.tasks.length&&
      p.tasks.every(t=>{
        if(!t||typeof t.id!=='string'||!Array.isArray(t.questionIds)||!Number.isInteger(t.minutes)||t.minutes<=0||
          typeof t.optional!=='boolean'||!Number.isInteger(t.phase)||!(valid(t.deadline)||custom(p.settings)&&t.deadline===''))return false;
        const n=Number(t.id.slice(1)),b=books[n-1];
        if(!b||b.id!==t.bookId||b.subject!==t.subject||!schedulable(b,st,day))return false;
        if(t.kind==='focus')return t.id==='F'+n&&Array.isArray(t.sections)&&t.sections.length>0&&
          t.sections.every(k=>b.sections.some(s=>s.id===k))&&!t.questionIds.length;
        if(t.kind==='learn')return t.id==='L'+n&&!t.questionIds.length;
        if(t.kind!=='review'||t.id!=='R'+n||!t.questionIds.length)return false;
        const entries=new Map(b.questions.map(q=>[q.id,q]));
        return t.questionIds.every(id=>{
          const q=entries.get(id),a=st.units?.[b.id]?.answers?.[id];
          return entries.delete(id)&&a?.done&&(q.kind!=='written'||needsWrittenReview(q,a));
        });
      })&&(p.userOrder?.length||followsCourse(p.tasks,books,st,day));
  }
  function dueIds(st,day,t){
    const u=st.units?.[t.bookId];
    return t.questionIds.filter(q=>{
      const a=u?.answers?.[q];
      return !a?.removedFromReview&&!a?.flagged&&(!a?.written||a.selfCheck==='partial'||a.selfCheck==='wrong')&&u?.reviews?.[q]?.day!==day;
    });
  }
  function completed(st,day,t){
    const u=st.units?.[t.bookId];
    if(t.kind==='focus')return st.days?.[day]?.reinforced?.[t.bookId]===JSON.stringify(t.sections);
    if(t.kind==='learn')return !!u?.completed;
    return !!t.questionIds.length&&!dueIds(st,day,t).length;
  }
  function sync(st,p,opts={}){
    const spent=elapsed(st,p.day);
    // A late start can leave less time than the preferred daily budget. A replan's
    // budgets are remaining minutes, measured from p.used, not from midnight.
    const cap=capacity(st,p.day,p.settings,opts);
    p.remainingCore=Math.max(0,Math.min(cap.core,p.used+p.coreBudget-spent));
    p.remainingTotal=Math.max(0,Math.min(cap.core+cap.extra,p.used+p.coreBudget+p.extraBudget-spent));
    for(const t of p.tasks)t.done=completed(st,p.day,t);
    const first=p.tasks.find(t=>!t.done&&!t.optional);
    const extra=first||p.tasks.find(t=>!t.done);
    p.limitReached=p.remainingCore<(first?.kind==='review'?3:1);
    p.exhausted=p.remainingTotal<(extra?.kind==='review'?3:1);
    return p;
  }
  function fits(p,opts){
    if(!custom(p.settings))return true;
    let cursor=minute(opts);
    for(const t of p.tasks){
      const cfg=subjectPlan(p.settings,t.subject,p.day,opts);
      if(!cfg.enabled||cfg.finished)return false;
      if(t.done)continue;
      cursor+=t.minutes;
      if(cfg.exam.slice(0,10)===p.day&&cursor>examMinute(cfg.exam))return false;
    }
    return true;
  }
  function ensure(books,st,day,opts={}){
    if(compatible(st.plan,books,day,st)&&sameSettings(st.plan.settings,settings(st))){
      const plan=sync(st,st.plan,opts);
      if(st.previousPlan&&!compatible(st.previousPlan,books,day,st,plan.writtenPool??'')){
        delete st.previousPlan;
        plan.change='';delete plan.changeReason;
      }
      if(fits(plan,opts))return plan;
      delete st.previousPlan;
      return st.plan=sync(st,planFor(books,st,day,opts,plan),opts);
    }
    delete st.previousPlan;
    return st.plan=sync(st,planFor(books,st,day,opts),opts);
  }
  function select(p,st,includeOptional){
    if(p.exhausted||(p.limitReached&&!includeOptional))return null;
    const t=p.tasks.find(t=>!t.done&&(includeOptional||!t.optional))||null;
    const room=includeOptional?p.remainingTotal:p.remainingCore;
    if(t?.kind==='learn'&&t.minutes>room)return {...t,minutes:room,totalMinutes:t.totalMinutes||t.minutes,partial:true};
    if(t?.kind==='review'){
      const ids=dueIds(st,p.day,t);
      if(t.minutes>room||ids.length<t.questionIds.length){
        const selected=ids.slice(0,Math.floor((room-1)/2));
        return {...t,questionIds:selected,minutes:Math.min(room,t.minutes,2*selected.length+1)};
      }
    }
    return t;
  }
  function next(books,st,day,includeOptional=false,opts={}){
    return select(ensure(books,st,day,opts),st,includeOptional);
  }
  // Only for one synchronous paint. Do not cache across clicks, midnight,
  // submissions or changes to the active books.
  function agenda(books,st,day,opts={}){
    const p=ensure(books,st,day,opts),next=select(p,st,false);
    return {p,next,extra:next?null:select(p,st,true)};
  }
  function finish(st,id){
    const t=st.plan?.tasks?.find(t=>t.id===id);
    if(!t||!completed(st,st.plan.day,t))return false;
    t.done=true;
    return true;
  }
  function warmup(books,st,day=st.plan?.day||st.day,opts={}){
    const s=settings(st);
    const enabled=books.filter(b=>{
      const cfg=subjectPlan(s,b.subject,day,opts);
      return schedulable(b,st,day)&&cfg.enabled&&!cfg.finished&&(!custom(s)||cfg.exam.slice(0,10)!==day||examMinute(cfg.exam)>=minute(opts)+3);
    });
    const done=enabled.filter(b=>previous(st,b)).sort((a,b)=>String(previous(st,b)).localeCompare(previous(st,a)));
    const b=done[0]||enabled.find(b=>b.id===st.current)||enabled[0];
    if(!b)return null;
    const u=unit(st,b);
    return {id:'warmup',kind:'warmup',subject:b.subject,bookId:b.id,title:b.title,
      sectionId:(b.sections.find(s=>!previous(st,b)&&s.id===u.positions?.book?.section&&allowed(st,b,s,day))||b.sections.find(s=>allowed(st,b,s,day))).id,minutes:3,optional:true,questionIds:[],done:false};
  }
  function completedMinutes(p,optional){
    return sum(p.tasks.filter(t=>t.done&&t.optional===optional&&!p.completedAtPlan.includes(t.id)));
  }
  function needsReplan(books,st,day,opts={}){
    const p=ensure(books,st,day,opts);
    const left=p.tasks.filter(t=>!t.optional&&!t.done);
    if(!left.length||p.limitReached)return false;
    const delay=elapsed(st,day)-p.used-completedMinutes(p,false)-completedMinutes(p,true);
    const cap=capacity(st,day,p.settings,opts);
    const overrun=sum(left)-Math.min(cap.core,p.remainingCore);
    // A shortage already disclosed on the opening screen is not a new reason to
    // call the model again. Reconsider it only when the actual budget became tighter.
    if(delay>=30||overrun>=30)return true;
    return overrun>0&&planFor(books,st,day,opts,p).shortfall>p.shortfall;
  }
  // Compare actual unfinished work, excluding items that have since been
  // completed. Never claim a deferred task has a guaranteed future slot.
  function changes(old,p){
    if(!Array.isArray(old?.tasks)||old.day!==p?.day||!Array.isArray(p.tasks))return [];
    const done=new Set(p.tasks.filter(t=>t.done).map(t=>t.id));
    const before=old.tasks.filter(t=>t&&typeof t.subject==='string'&&!t.done&&!done.has(t.id)),after=p.tasks.filter(t=>!t.done);
    const former=new Map(before.map(t=>[t.id,t])),now=new Map(after.map(t=>[t.id,t]));
    const result=[];
    function add(t,text){
      const chars=Array.from(t.subject);
      const brief=chars.slice(0,14).join('')+(chars.length>14?'…':'')+
        (t.kind==='review'?'复习':'新课');
      const name=t.subject+'《'+t.title+'》'+(t.kind==='review'?'复习':'');
      result.push({brief:brief+text,detail:name+text});
    }
    for(const t of after){
      const prev=former.get(t.id);
      if(!prev){add(t,t.optional?'加入可选巩固':'加入核心任务');continue;}
      if(!!t.optional!==!!prev.optional)add(t,t.optional?'改为可选巩固':'改为核心任务');
      if(t.kind==='review'&&prev.questionIds?.length!==t.questionIds.length)
        add(t,'从 '+(prev.questionIds?.length||0)+' 题调整为 '+t.questionIds.length+' 题');
      else if(t.kind==='review'&&t.questionIds.some((id,i)=>id!==prev.questionIds[i]))add(t,'更换了题目或顺序');
      else if(t.minutes!==prev.minutes)add(t,'从 '+prev.minutes+' 分钟调到 '+t.minutes+' 分钟');
    }
    for(const t of before)if(!now.has(t.id))add(t,'今天暂不安排');
    const common=before.filter(t=>now.has(t.id)),updated=after.filter(t=>former.has(t.id));
    const moved=updated.findIndex((t,i)=>common[i]?.id!==t.id);
    if(moved>=0){
      const t=updated[moved],oldIndex=before.findIndex(v=>v.id===t.id),newIndex=after.indexOf(t);
      if(oldIndex!==newIndex)add(t,'从第 '+(oldIndex+1)+' 项移到第 '+(newIndex+1)+' 项');
    }
    return result;
  }
  function describe(old,p,reason){
    const deltas=changes(old,p);
    if(deltas.length)return reason+'，'+deltas[0].brief+'。';
    return reason+'，剩余任务不变。';
  }
  // Reorder only existing core slots. The user's day order wins over asynchronous suggestions.
  function ordered(p,priority,opts){
    const rank=new Map(priority.map((id,i)=>[id,i]));
    const open=t=>!t.done&&!t.optional;
    const todo=p.tasks.filter(open).sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
    let i=0;
    const tasks=p.tasks.map(t=>open(t)?todo[i++]:t);
    const result={...p,tasks,userOrder:priority,source:'user'};
    return fits(result,opts)?result:null;
  }
  function arrange(books,st,day,ids,opts={}){
    const old=ensure(books,st,day,opts);
    if(!ids.length||new Set(ids).size!==ids.length||!ids.every(id=>old.tasks.some(t=>t.id===id&&!t.done&&!t.optional)))return false;
    const p=ordered(old,ids,opts);
    if(!p)return false;
    if(p.tasks.some((t,i)=>old.tasks[i].id!==t.id)){
      st.previousPlan=old;
      p.changeReason='按你说的顺序调整';p.change=describe(old,p,p.changeReason);
    }
    st.plan=sync(st,p,opts);
    return true;
  }
  function replan(books,st,day,opts={}){
    const old=compatible(st.plan,books,day,st)?sync(st,st.plan,opts):null;
    let p=planFor(books,st,day,opts,old);
    if(old?.userOrder?.length){
      const revised=ordered(p,old.userOrder,opts);
      if(revised)p=revised;
      else p.risks.push('考试时间临近，已优先安排考前任务。');
    }
    if(old){
      st.previousPlan=old;
      const delay=Math.max(0,p.used-old.used-completedMinutes(old,false)-completedMinutes(old,true));
      const reason=!sameSettings(old.settings,p.settings)?'已按新设置重排':
        p.shortfall>old.shortfall?'预计到截止日还差 '+p.shortfall+' 分钟':delay>=30?'已用时比预计多 '+delay+' 分钟':
        p.coreBudget<sum(old.tasks.filter(t=>!t.optional&&!t.done))?'剩余时间不足':'按当前进度重排';
      p.changeReason=reason;
      p.change=describe(old,p,reason);
    }else delete st.previousPlan;
    if(st.deferredStudy?.from===day&&st.studyLimits?.[day]===0){
      // A plain plan undo would leave the date override and paper moves behind.
      delete st.previousPlan;
      p.change='今天未完成的任务已顺延，从 '+st.deferredStudy.target+' 继续。';
      p.changeReason='顺延';
    }
    return st.plan=sync(st,p,opts);
  }
  function undo(st,books,opts={}){
    const old=st.previousPlan;
    if(!old||!st.plan||st.plan.day!==old.day||!old.settings||
      !Array.isArray(old.catalogue)||!Array.isArray(st.plan.catalogue)||
      old.catalogue.length!==st.plan.catalogue.length||old.catalogue.some((id,i)=>id!==st.plan.catalogue[i]))return false;
    // Both sides matter: completed tasks are carried from the current plan.
    for(const p of [old,st.plan]){
      if(books){
        if(!compatible(p,books,st.plan.day,st))return false;
      }else if(!Array.isArray(p.tasks)||!Array.isArray(p.completedAtPlan)||
        !p.tasks.every(t=>typeof t?.id==='string'&&/^[LRF][1-9]\d*$/.test(t.id)&&Array.isArray(t.questionIds)&&
          typeof t.bookId==='string'&&p.catalogue[Number(t.id.slice(1))-1]===t.bookId))return false;
    }
    sync(st,old,opts);
    if(!fits(old,opts))return false;
    sync(st,st.plan,opts);
    for(const t of st.plan.tasks.filter(t=>t.done)){
      if(custom(old.settings)&&!available(old.settings,t.subject,old.day,opts))continue;
      const previousTask=old.tasks.find(x=>x.id===t.id);
      if(!previousTask){
        old.tasks.unshift({...t});
        // This was outside the original plan, so it did not replace any planned work.
        old.completedAtPlan.push(t.id);
      }
    }
    old.change='';delete old.changeReason;
    if(st.plan.morningSeen===true)old.morningSeen=true;
    st.planSettings=settings({planSettings:old.settings});
    st.plan=sync(st,old,opts);
    delete st.previousPlan;
    return true;
  }
  function summary(books,st,day,opts={}){
    const p=ensure(books,st,day,opts);
    const neutral=custom(p.settings);
    const visible=neutral?books.filter(b=>available(p.settings,b.subject,day,opts)):books;
    const labels=new Map();
    for(const b of visible)if(!labels.has(b.subject))labels.set(b.subject,'科目'+(labels.size+1));
    const tasks=p.tasks.filter(t=>!t.done).map(t=>{
      const {id,kind,optional,minutes,phase,sequence,deadline,weak}=t;
      const exam=neutral?subjectPlan(p.settings,t.subject,day,opts).exam:'';
      const timed=exam.slice(0,10)===day;
      const locked=t.partial||phase===0||timed||neutral&&kind==='learn'&&!!deadline;
      const subject=!neutral&&(t.subject===IT||written.includes(t.subject))?t.subject:labels.get(t.subject);
      const b=books[Number(id.slice(1))-1];
      return {id,subject,kind,optional,minutes,phase,sequence,deadline,...(timed?{examMinutes:examMinute(exam)}:{}),
        questions:kind==='focus'?0:kind==='review'?dueIds(st,day,t).length:pending(b,unit(st,b)).length,weak,
        min:locked?minutes:Math.ceil(minutes*.8),max:locked?minutes:Math.floor(minutes*1.25)};
    });
    return {day,coreBudget:Math.max(0,Math.min(p.remainingCore,p.coreBudget-completedMinutes(p,false))),
      extraBudget:Math.max(0,Math.min(p.remainingTotal-p.remainingCore,p.extraBudget-completedMinutes(p,true))),tasks,
      spentMinutes:elapsed(st,day),completed:visible.filter(b=>previous(st,b)).length,units:visible.length,
      shortfall:p.shortfall,pace:Math.round(p.calibration*100)/100};
  }
  function applyAI(books,st,result,opts={}){
    const p=st.plan;
    if(!p||p.userOrder?.length||!compatible(p,books,p.day,st)||!sameSettings(p.settings,settings(st))||!result||Object.keys(result).some(k=>k!=='order'&&k!=='minutes'))return false;
    const {order,minutes={}}=result;
    if(!Array.isArray(order)||!minutes||typeof minutes!=='object'||Array.isArray(minutes))return false;
    const s=summary(books,st,p.day,opts);
    if(st.plan!==p||!order.length||order.length!==s.tasks.length||new Set(order).size!==order.length)return false;
    const tasks=p.tasks.filter(t=>!t.done),byID=new Map(tasks.map(t=>[t.id,t]));
    if(Object.keys(minutes).some(k=>!byID.has(k)))return false;
    const sequence=new Map(),resultTasks=[];
    let phase=0,core=s.coreBudget,extra=s.extraBudget;
    for(const id of order){
      const t=byID.get(id);
      if(!t||t.phase<phase)return false;
      const rule=s.tasks.find(r=>r.id===id);
      const n=Object.hasOwn(minutes,id)?minutes[id]:t.minutes;
      if(!Number.isInteger(n)||n<rule.min||n>rule.max)return false;
      if(t.kind==='learn'){
        if(t.sequence<=(sequence.get(t.subject)||0))return false;
        sequence.set(t.subject,t.sequence);
      }
      if(t.optional)extra-=n;else core-=n;
      if(core<0||extra<0)return false;
      phase=t.phase;
      resultTasks.push({...t,minutes:n});
    }
    const changed=tasks.some((t,i)=>resultTasks[i].id!==t.id||t.minutes!==resultTasks[i].minutes);
    if(changed&&tasks.some((t,i)=>(t.fixed||t.partial&&!t.optional)&&resultTasks[i].id!==t.id))return false;
    const updated={...p,tasks:[...p.tasks.filter(t=>t.done),...resultTasks],source:'ai'};
    if(!fits(updated,opts)||!followsCourse(updated.tasks,books,st))return false;
    if(changed&&!st.previousPlan)st.previousPlan=p;
    if(changed){
      updated.changeReason=p.changeReason||'根据学习进度调整';
      updated.change=describe(st.previousPlan,updated,updated.changeReason);
    }
    st.plan=updated;
    return true;
  }
  return {allowed,held,schedulable,remaining,calibration,completed,readingEstimate,settings,subjectPlan,histories,ensure,next,agenda,finish,warmup,summary,applyAI,arrange,replan,undo,needsReplan,changes};
})();
if(typeof module!=='undefined')module.exports=Planner;
