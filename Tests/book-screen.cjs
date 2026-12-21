const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const S=require('../Web/schedule'),B=S.chain,C=require('../Web/core');
const source=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),original=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const out=process.argv[4],ios=process.argv[5],d1=source.start;
const items=fs.readdirSync('Examples/课程.lumopack/courses').filter(f=>f.endsWith('.json')).map((name,i)=>({name,id:'b'+i,ext:'json',raw:fs.readFileSync('Examples/课程.lumopack/courses/'+name,'utf8')}));
const fresh=()=>B.attach(S.paperState(structuredClone(original)),source);
const at=d=>Date.parse(d+'T15:05:00+08:00');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 const errors=[];
 try{
 let handoff;
 for(const [device,width,height] of [['mac',1323,790],['iphone',375,735]]){
  const mac=device==='mac',p=await browser.newPage({viewport:{width,height},hasTouch:!mac,timezoneId:'Asia/Shanghai'});
  p.setDefaultTimeout(5000);p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  await p.addInitScript(({items,source,initial,time,mac})=>{
   const Original=Date;
   window.time=time;
   Object.defineProperty(window.performance,'now',{value:()=>window.time-time});
   window.Date=class extends Original{constructor(...args){if(!args.length)super(window.time);else super(...args)}static now(){return window.time}};
   window.readLocal=()=>JSON.parse(localStorage.test||'null')||initial;
   window.webkit={messageHandlers:{luma:{postMessage:async m=>{
    if(m.op==='load')return {items,state:readLocal(),bookBlocks:JSON.stringify(source),quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
    if(m.op==='save'){if(window.fail)throw Error('injected');localStorage.test=m.json;return true}
    if(m.op==='examList')return [];if(m.op==='aiStatus')return {};return false
   }},practice:{postMessage:async m=>{
    if(m.paperValue){if(window.fail)throw Error('injected');localStorage.test=m.paperValue}
    if(m.paperStudy)throw Error('unexpected handoff');
    return true
   }}}};
   window.getBooks=()=>mac?readLocal().paperStudy:readLocal();
   window.room=async(request='home')=>{
    if(mac){await window.ready;StudyDesk.paperOpen(request)}
    else mountRoom(JSON.stringify({paper:{value:JSON.stringify(readLocal()),budget:300,fixed:window.fixed||[]}}),'paper:'+request)
   };
  },{items,source,initial:mac?{...C.fresh(),paperStudy:original}:fresh(),time:at(d1),mac});
  await p.goto('file://'+path.resolve(mac?'Web/index.html':ios));
  const ready=()=>p.waitForSelector('.paperSession[aria-busy]',{state:'detached'});
  const click=async selector=>{const el=p.locator(selector).first();if(mac)await el.click();else await el.tap();await ready()};
  const ps=op=>click('[data-ps="'+op+'"]'),mark=()=>click('.chainRow.here label'),active=()=>p.locator('.chainRow.here').getAttribute('data-plan');
  const open=async()=>{await p.evaluate(()=>room());await ready();await p.waitForSelector('.chainBody')};
  const shot=async(name)=>{
    await p.waitForTimeout(420);await p.screenshot({path:path.join(out,device+'-'+name+'.png')});
    assert(await p.evaluate(()=>{let b=document.querySelector('.roomBody')||document.body;return b.scrollWidth<=b.clientWidth+1}),'overflow '+name)
  };
  if(mac){
   await p.evaluate(async()=>{await window.ready;StudyDesk.calendar('今天','2026-12-23')});
   await p.waitForTimeout(360);await shot('calendar');

   assert.deepEqual(await p.locator('.bookSlot [data-plan]').evaluateAll(a=>a.map(e=>e.dataset.plan)),source.tasks.slice(0,5).map(x=>x.planId));
   await click('.bookSlot');await ps('exit');
   await p.evaluate(()=>Today.sheet());
   assert.deepEqual(await p.locator('.todayBooks [data-plan]').evaluateAll(a=>a.map(e=>e.dataset.plan)),source.tasks.slice(0,5).map(x=>x.planId));
   await p.evaluate(()=>panel.close());
  }
  await open();await shot('first');
  await mark();
  assert(!B.next((await p.evaluate(()=>getBooks())).chain).since);
  await click('.chainRow:first-child label');
  await ps('seq-menu');await ps('seq-later');
  await ps('seq-record:'+source.tasks[2].planId);
  assert.equal(await active(),source.tasks[0].planId);
  assert(await p.isChecked('.chainRow:nth-child(3) input'));
  await click('.chainRow:nth-child(3) label');
  assert.equal(await active(),source.tasks[0].planId);
  await ps('seq-start');await p.evaluate(()=>window.time+=120000);await ps('seq-pause');
  await p.fill('[data-minutes]','2');await ps('seq-recover');
  assert.equal(B.next((await p.evaluate(()=>getBooks())).chain).elapsed,120000);
  await mark();
  assert(!B.next((await p.evaluate(()=>getBooks())).chain).since);
  await ps('exit');
  await p.evaluate(({mac,blank})=>{localStorage.test=JSON.stringify(blank)},
      {mac,blank:mac?{...C.fresh(),paperStudy:fresh()}:fresh()});
  await p.reload();await open();
  const v3=source.version===3,v2=source.version>=2,volume=k=>click('.paperSession [data-volume="'+k+'"]'),unfold=k=>click('.paperSession [data-unfold="'+k+'"]');
  const selectRow=k=>click('.paperSession [data-select-plan="'+source.tasks[k].planId+'"]');
  const n=source.tasks.length,bookCount=v3?49:v2?32:22,firstBook=source.tasks.filter(x=>x.book===source.tasks[0].book);
  await ps('seq-directory');await ps('seq-select');
  assert(await p.isDisabled('[data-ps=seq-review]'));
  await unfold(0);await selectRow(0);await unfold(1);await selectRow(1);
  assert.match(await p.innerText('.selectFoot'),/已选 2 项/);
  await ps('seq-review');await ps('seq-revise');assert.match(await p.innerText('.selectFoot'),/已选 2 项/);
  await ps('seq-review');await ps('seq-directory');
  assert.equal(B.catalog(await p.evaluate(()=>getBooks())).total,n);
  await ps('seq-select');await volume(0);await unfold(1);await selectRow(1);await shot('selection');
  await ps('seq-review');await shot('delete');
  assert.match(await p.innerText('.bookReview'),new RegExp('删除 '+(firstBook.length+1)+' 项'));
  await p.evaluate(()=>window.fail=true);await ps('seq-commit');
  assert(await p.locator('.roomNotice').textContent());assert.equal(B.catalog(await p.evaluate(()=>getBooks())).total,n);
  await p.evaluate(()=>window.fail=false);await ps('seq-commit');await ps('exit');
  await p.reload();await open();assert.equal(await active(),source.tasks[2].planId);
  assert.equal(await p.locator('.chainRow').count(),3);await ps('seq-directory');
  assert.equal(await p.locator('.paperSession .bookEdition').count(),bookCount-1);
  assert.equal(B.catalog(await p.evaluate(()=>getBooks())).total,n-firstBook.length-1);
  await ps('seq-recycle');await volume(0);await volume(1);await ps('seq-review');await ps('seq-commit');
  assert.equal(B.catalog(await p.evaluate(()=>getBooks())).total,n);
  await ps('home');assert.equal(await active(),source.tasks[0].planId);
  console.log('PASS',device,'multi-book and individual delete, cancel, modify, failed write, restart, restore',firstBook.length+1);
  assert.equal(await p.locator('.chainRow').count(),5);
  assert.equal(await p.locator('.paperForm,.paperClock,.roomRow').count(),0);
  await ps('seq-start');await mark();
  assert.equal(await active(),source.tasks[1].planId);
  await p.evaluate(()=>window.fail=true);await mark();
  assert.equal(await active(),source.tasks[1].planId);assert(await p.locator('.roomNotice').textContent());
  await p.evaluate(()=>window.fail=false);
  if(mac){await p.focus('[aria-current="step"]');await p.keyboard.press('Space');await ready()}else await mark();
  assert.equal(await active(),source.tasks[2].planId);
  await ps('exit');await p.reload();await open();
  assert.equal(await active(),source.tasks[2].planId);
  await ps('seq-start');await p.evaluate(()=>window.time+=7000);await ps('seq-pause');await shot('resume');
  const saved=await p.evaluate(()=>getBooks());
  assert.equal(B.next(saved.chain).elapsed,7000);
  await ps('seq-directory');
  assert.equal(await p.locator('.paperSession .bookEdition').count(),bookCount);
  assert.match(await p.locator('.paperSession .bookOverview').textContent(),new RegExp('2 / '+n+' 项'));
  await click('.paperSession .bookContinue');assert.equal(await active(),source.tasks[2].planId);
  if(mac){
    handoff=B.packet(saved);
    await ps('exit');await p.evaluate(()=>Courses.open());
    await p.locator('.courseSubjects button').filter({hasText:'英语'}).click();
    if(v3){assert.equal(await p.locator('.bookSeries').count(),7);await click('.bookSeries>summary')}
    await shot('catalog');
    await p.fill('#courseQuery','Prepare 2 Get Started');
    if(await p.locator('.bookEdition').count()>1)await click('.bookEdition>summary');
    await p.waitForSelector('.bookUnit');await click('.bookUnit');
    assert.equal(await active(),source.tasks[2].planId);await ps('exit');
    await p.evaluate(()=>Records.open(books,st,day(),Recall.lookup));
    await p.waitForSelector('.progressTile');
    assert.equal(await p.locator('.recordPage .bookOverview,.recordSubject').count(),0);
    const physics=p.locator('.progressTile').filter({hasText:'物理'});
    assert.match(await physics.innerText(),/0%/);assert.equal(await physics.locator('svg.mood').count(),1);
    await shot('subjects');await physics.focus();await p.keyboard.press('Enter');
    await click('.subjectPage .bookEdition>summary');
    assert.match(await p.innerText('.subjectPage'),/未完成/);
    await shot('physics');await click('.backToSubjects');
    assert(await physics.evaluate(e=>document.activeElement===e));
    await click('[data-paper-subject]');
    await p.waitForSelector('.recordPage .bookOverview');
    assert.match(await p.locator('.recordPage .bookContinue').textContent(),/Essential/);
    await shot('progress');
    await click('.recordPage .bookContinue');assert.equal(await active(),source.tasks[2].planId);
  }
  else{
    await ps('exit');
    await p.evaluate(x=>localStorage.test=JSON.stringify(x),B.merge(S.paperState(),handoff));
    await open();assert.equal(await active(),source.tasks[2].planId);
  }
  await ps('seq-start');await mark();await mark();await mark();
  assert.equal(await p.locator('.chainRow input:checked').count(),5);
  assert.equal(await p.evaluate(()=>getBooks().logs.length),1);
  await click('.chainRow:last-child label');assert.equal(await p.evaluate(()=>getBooks().logs.length),0);
  await mark();await ps('exit');
  await p.evaluate(t=>window.time=t,at('2026-12-24'));await open();assert.equal(await p.locator('.chainRow').count(),1);
  await mark();await ps('exit');
  await p.evaluate(t=>window.time=t,at('2026-12-25'));await open();
  const multi=source.tasks.find(x=>x.parts.length>1);
  for(const day of [...new Set(source.tasks.map(x=>x.date))].filter(d=>d>='2026-12-25'&&d<multi.date)){
    for(const item of source.tasks.filter(x=>x.date===day))await mark();
    await ps('exit');await p.evaluate(t=>window.time=t,at(B.plus(day,1)));await open();
  }
  await ps('seq-start');
  for(const item of source.tasks.filter(t=>t.date===multi.date&&t.order<multi.order))await mark();
  await ps('seq-part');await ps('seq-pause');await ps('exit');await open();
  await shot('part');assert.match(await p.locator('.chainPart').textContent(),new RegExp(multi.parts[1].label));
  await ps('exit');await p.evaluate(t=>window.time=t,at('2027-01-04'));await open();
  if(v2){
    await ps('exit');
    const lastOnly=fresh();
    const g=lastOnly.chain.blocks.at(-1);
    lastOnly.chain.blocks=[g];lastOnly.plans=lastOnly.plans.filter(x=>g.nativePlanId===x.id||g.rows.some(r=>r.id===x.id));
    await p.evaluate(({start,blank})=>{window.time=start;localStorage.test=JSON.stringify(blank)},
      {start:at('2028-01-01'),blank:mac?{...C.fresh(),paperStudy:lastOnly}:lastOnly});
    await p.reload();await p.evaluate(t=>window.time=t,at('2028-01-01'));await open();
  }
  await shot('short');await ps('seq-move');await ps('seq-extra');await ps('home');
  assert.equal(await p.evaluate(()=>getBooks().chain.weekends),false);
  await ps('seq-move');await ps('seq-extra');await ps('seq-apply');
  assert.equal(await p.evaluate(()=>getBooks().chain.weekends),true);
  await ps('seq-menu');await ps('seq-back');assert.equal(await p.evaluate(()=>getBooks().chain.weekends),false);
  await ps('exit');
  if(process.argv.includes('--replay')){
    await p.evaluate(({mac,start,blank})=>{
       window.time=start;localStorage.test=JSON.stringify(blank);
    },{mac,start:at(d1),blank:mac?{...C.fresh(),paperStudy:fresh()}:fresh()});
    await p.reload();
    const counts=await p.evaluate(async({tasks,mac})=>{
      await window.ready;
      let count=0,parts=0;
      const groups=new Map();
      for(const t of tasks){if(!groups.has(t.date))groups.set(t.date,[]);groups.get(t.date).push(t)}
      const equal=(d,tag,actual,expected)=>{
        const idx=expected.findIndex((a,i)=>actual[i]!==a);
        if(idx>=0||expected.length!==actual.length)throw Error(d+' '+tag+' '+JSON.stringify({idx,actual,expected}));
      };
      const plans=s=>Array.from(document.querySelectorAll(s)).map(n=>n.dataset.plan);
      const settled=async()=>{
        for(let i=0;i<100&&document.querySelector('.paperSession[aria-busy]');i++)await Promise.resolve();
        if(document.querySelector('.paperSession[aria-busy]'))throw Error('save timeout '+new Date().toISOString());
        const notice=document.querySelector('.paperSession .roomNotice')?.textContent;
        if(notice)throw Error(notice);
      };
      const hit=async(selector)=>{
         const el=document.querySelector(selector);
         if(!el||el.disabled)throw Error(new Date().toISOString()+' unavailable '+selector);
         el.click();await settled()
      };
      for(const [d,list] of groups){
        window.time=Date.parse(d+'T15:05:00+08:00');
        const expected=list.map(t=>t.planId);
        if(mac){
          StudyDesk.calendar('今天',d);
          equal(d,'calendar',plans('.bookSlot [data-plan]'),expected);
          Today.sheet();
          equal(d,'Today',plans('.todayBooks [data-plan]'),expected);
          await hit('.todayBooks');
        }else {await room();await settled()}
        equal(d,'reader',plans('.chainRow'),expected);
        await hit('[data-ps="seq-start"]');
        for(const t of list){
          equal(d,'active',plans('.chainRow.here'),[t.planId]);window.time+=1000;
          await hit('.chainRow.here input');
          count++;parts+=t.parts.length;
        }
        if(document.querySelectorAll('.chainRow input:checked').length!==expected.length)throw Error('checkbox count '+d);
        await hit('[data-ps="exit"]');
        if(mac)panel.close();
        const stored=getBooks(),g=stored.chain.blocks.find(g=>g.date===d);
        const starts=g.starts.map(s=>s.id+'/'+s.partOrder);
        equal(d,'start log',starts,list.flatMap(t=>t.parts.map(p=>t.planId+'/'+p.partOrder)));
        equal(d,'completion log',g.marks.map(s=>s.id+'/'+s.partOrder),starts);
        if(stored.logs.filter(l=>l.day===d).length!==1)throw Error('duplicate day '+d);
        if(count%45<list.length)await new Promise(r=>setTimeout(r,1));
      }
      return [count,parts,getBooks().logs.length];
    },{tasks:source.tasks,mac});
    assert.deepEqual(counts,v3&&source.tasks.length===1403?[1403,2068,355]:v3?[1377,1977,355]:v2?[1247,1523,355]:[981,1085,268]);console.log('PASS DOM replay',device,counts);
  }
  await p.close();
  console.log('PASS',device,width,'ordered UI, keyboard/touch, failed save, reload, continuation, undo, partial, shortage, weekend consent, rollback');
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
