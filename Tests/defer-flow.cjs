// Isolated Lumo web view with the native storage bridge backed by test-only storage.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try{
   const p=await browser.newPage({viewport:{width:1100,height:700}}),errors=[];
   p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
   p.setDefaultTimeout(6000);
   const dir='Examples/课程.lumopack/courses';
   const items=fs.readdirSync(dir).filter(x=>x.endsWith('.json')).map((name,i)=>({id:'flow'+i,name,ext:'json',raw:fs.readFileSync(path.join(dir,name),'utf8')}));
   await p.addInitScript(items=>{
     window.checkClock=650;
     window.webkit={messageHandlers:{luma:{postMessage:async m=>{
       if(m.op==='load')return {items,state:JSON.parse(localStorage.test||'null'),quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
       if(m.op==='save'){if(window.fail)throw Error('injected');localStorage.test=m.json;return true}
       if(m.op==='aiStatus')return {enabled:true,chat:100,chatEnabled:true};
       if(m.op==='aiCall'){window.calls=(window.calls||0)+1;return {reply:'没有这个功能'}}
       if(m.op==='examList')return [];return false;
     }}}}
   },items);
   await p.clock.setFixedTime(new Date(2026,11,21,11,0));
   await p.goto('file://'+path.resolve('Web/index.html'));
   const home=async()=>{await p.evaluate(()=>window.ready);await p.evaluate(()=>MeetLuma.home());await p.click('#arrivalKeys')};
   const say=async text=>{const input=p.locator('#morning input');await input.fill(text);await input.press('Enter')};
   const wait=()=>p.waitForFunction(()=>!document.querySelector('#morning input')?.disabled&&!document.querySelector('.lumoChange'));
   const press=async v=>{await p.click('.lumoChange [value='+v+']');await wait()};
   const shot=async name=>{if(process.env.D)await p.screenshot({path:path.join(process.env.D,name+'.png'),animations:'disabled'})};
   const state=()=>p.evaluate(()=>({day:day(),now:st.studyLimits?.[day()]??null,next:st.studyLimits?.[day(1)],daily:Planner.settings(st).core,
      count:st.plan.tasks.filter(t=>!t.done).length,stored:st.deferredStudy?.tasks.length,paper:st.paperStudy?.plans?.[0]?.start,
      ids:st.plan.tasks.filter(t=>!t.done).map(t=>t.bookId),calls:window.calls||0}));
   await home();
   await p.evaluate(async()=>{
      st.planSettings={...Planner.settings(st),core:90,extra:0,subjects:Object.fromEntries(books.map(b=>[b.subject,{enabled:true,exam:'2027-02-01'}]))};
      st.studyLimits={[day()]:65,[day(1)]:100};
      st.paperStudy={plans:[{name:'英文阅读',id:'a'.repeat(24),minutes:10,days:1,once:true,start:day()}],logs:[]};
      await Today.replan(false,false);
   });
   const initial=await state();console.log('before',initial);
   assert.ok(initial.count);
   const original='把今天要学的内容延顺到明天';
   await say(original);
   try{await p.waitForSelector('.lumoChange')}catch(e){console.log(await p.locator('#arrivalPrompt').textContent());throw e}
   assert.match(await p.locator('#changeDetail').textContent(),/2026-12-22/);
   await shot('confirm');
   assert.deepEqual(await state(),initial);
   await press('cancel');assert.deepEqual(await state(),initial);
   await say('今天剩下的任务都推迟一天');await p.waitForSelector('.lumoChange');
   await p.evaluate(()=>window.fail=true);await press('confirm');
   assert.deepEqual(await state(),initial);await p.evaluate(()=>window.fail=false);
   await say('今天的课明天再学');await p.waitForSelector('.lumoChange');
   await say('确认');await wait();
   const moved=await state();console.log('after',moved);
   assert.equal(moved.count,0);assert.equal(moved.now,0);assert.equal(moved.next,100);
   assert.equal(moved.stored,initial.count);assert.equal(moved.paper,'2026-12-22');
   assert.equal(moved.daily,initial.daily);assert.equal(moved.calls,0);
   await shot('moved');
   await say('撤销顺延');await press('confirm');assert.deepEqual(await state(),initial);
   await say(original);await press('confirm');
   await p.reload();await home();assert.deepEqual(await state(),moved);
   await say('打开课件');
   await p.waitForFunction(()=>st.route==='book'&&!CheckIn.active());
   assert.equal((await state()).now,0);
   await p.clock.setFixedTime(new Date(2026,11,22,11,0));
   await p.reload();await home();
   const tomorrow=await state();console.log('next day',tomorrow);
   assert.equal(tomorrow.day,'2026-12-22');assert.equal(tomorrow.ids[0],initial.ids[0]);
   assert.equal(tomorrow.now,100);assert.equal(tomorrow.paper,'2026-12-22');
   assert.deepEqual(errors,[]);console.log('PASS postpone, cancel, failed write rollback, voice decision, undo, reload and day change');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
