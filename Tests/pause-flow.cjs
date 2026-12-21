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
   const book=JSON.parse(items[1].raw);
   book.sections.push({id:'acceleration',title:'加速度',body:['加速度描述速度的变化。']});
   items[1].raw=JSON.stringify(book);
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
      st.paperStudy={plans:[{name:'英文阅读',subject:'英语',id:'a'.repeat(24),minutes:10,days:1,once:true,start:day()}],logs:[]};
      await Today.replan(false,false);
   });
   const initial=await state();console.log('before',initial);
   assert.ok(initial.count);
   const rules=()=>p.evaluate(()=>st.studyPauses||{});
   const preview=async q=>{
     await say(q);
     try{await p.waitForSelector('.lumoChange')}catch(e){console.log(q,(await p.locator('#morning').innerText()).slice(-260));throw e}
   };
   const confirm=async q=>{await preview(q);await say('确认');await wait()};
   await preview('暂停物理一周');await shot('confirm');await press('cancel');assert.deepEqual(await rules(),{});
   await preview('暂停物理一周');await p.evaluate(()=>window.fail=true);await press('confirm');await p.evaluate(()=>window.fail=false);
   assert.deepEqual(await rules(),{});
   await confirm('先把物理加速度这一节暂停一周');
   const lesson=await p.evaluate(()=>books.find(b=>b.subject==='物理').id);
   const key='lesson:'+lesson+'/acceleration';
   assert.equal((await rules())[key],'2026-12-28');
   await confirm('物理先不排了，等我说再恢复');
   assert.equal((await rules())['subject:物理'],'manual');
   assert.ok((await state()).count);assert.ok(!(await state()).ids.includes(lesson));
   await confirm('暂停英语实体书到明天');
   assert.equal((await rules())['paper:'+'a'.repeat(24)],'2026-12-22');
   await p.reload();await home();
   assert.equal((await rules())['subject:物理'],'manual');
   await confirm('帮我把物理恢复吧');
   assert.equal((await rules())['subject:物理'],undefined);
   assert.equal((await rules())[key],'2026-12-28');
   const cal=()=>p.evaluate(()=>Object.fromEntries([...StudyDesk.plan().calendar].map(([d,items])=>[d,items.map(t=>t.title).join('|')])));
   const list=await cal();
   assert.match(list['2026-12-22'],/英文阅读/);
   assert.ok(!list['2026-12-21'].includes('加速度'));
   assert.ok(Object.entries(list).some(([day,line])=>day>='2026-12-28'&&line.includes('加速度')));
   await p.evaluate(()=>action('books'));
   await p.click('.courseSubjects button:has-text("物理")');
   assert.match(await p.locator('#courseList .subjectPause').innerText(),/暂停整科/);
   await shot('mac-filter');
   await p.click('#courseList .subjectPause');
   assert.equal(await p.locator('#pauseDesk h2').innerText(),'物理 · 整科');
   await shot('mac-options');
   await p.click('#pauseDesk [data-until="manual"]');await press('confirm');
   await p.waitForFunction(()=>st.studyPauses['subject:物理']==='manual');
   await p.click('#pauseDesk [data-act=books]');
   await p.click('.courseSubjects button:has-text("物理")');
   assert.match(await p.locator('#courseList .subjectPause').innerText(),/整科已暂停/);
   await p.click('#courseList .subjectPause');
   await p.click('#pauseDesk [data-until=""]');await press('confirm');
   await p.waitForFunction(()=>!st.studyPauses['subject:物理']);
   await p.click('#pauseDesk [data-act=books]');
   await p.click('.catalogHead [data-act="studyPauses"]');
   await shot('subjects');
   await p.locator('#pauseDesk [aria-pressed]').filter({hasText:'小节'}).click();
   await p.fill('#pauseDesk input','加速度');
   await shot('search');
   await p.click('#pauseDesk .pauseRows button');
   await shot('detail');
   await p.click('#pauseDesk [data-until=""]');await press('confirm');
   await p.waitForFunction(()=>!Object.keys(st.studyPauses).some(x=>x.startsWith('lesson:')));
   await p.locator('#pauseDesk [aria-pressed]').filter({hasText:'学科'}).click();
   await p.locator('#pauseDesk .pauseRows button').filter({hasText:'物理'}).click();
   await p.fill('#pauseDesk [type=date]','2026-12-22');
   await p.click('#pauseDesk form button');await press('confirm');
   await p.waitForFunction(()=>st.studyPauses['subject:物理']==='2026-12-22');
   assert.ok(!(await state()).ids.includes(lesson));
   await p.clock.setFixedTime(new Date(2026,11,22,11,0));
   await p.reload();await home();
   assert.ok((await state()).ids.includes(lesson));
   assert.equal((await state()).calls,0);
   assert.deepEqual(errors,[]);console.log('PASS typed chat, cancel, save failure, nested rules, persistence, paper, calendar, menu and automatic resumption');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
