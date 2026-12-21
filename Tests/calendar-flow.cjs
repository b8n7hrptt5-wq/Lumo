// Isolated sample library. By default there is no network or provider.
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
   const payloads=[];
   await p.exposeFunction('answer',async m=>{
     payloads.push(m);
     const name=payloads.length===1?'exam':'replan';
     const response=process.env.LUMO_CAPTURE?JSON.parse(fs.readFileSync(path.join(process.env.LUMO_CAPTURE,'mac-'+name+'.json'))):{tool:name==='exam'?{name:'examDate',subject:'物理',date:'2031-01-12T09:00'}:{name:'replan'}};
     console.log('Captured tool',response.tool);
     return response;
   });
   await p.addInitScript(items=>{window.webkit={messageHandlers:{luma:{postMessage:async m=>{
     if(m.op==='load')return {items,state:JSON.parse(localStorage.test||'null'),quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
     if(m.op==='save'){if(window.fail)throw Error('injected');localStorage.test=m.json;return true}
     if(m.op==='aiStatus')return {enabled:true,chat:100,chatEnabled:true};
     if(m.op==='aiCall')return window.answer(m);
     if(m.op==='examList')return [];return false;
   }}}}},items);
   const shot=async n=>{await p.waitForTimeout(320);await p.screenshot({path:'.build/qa/flow-'+n+'.png'})};
   await p.goto('file://'+path.resolve('Web/index.html'));
   const home=async()=>{await p.evaluate(()=>window.ready);await p.evaluate(()=>MeetLuma.home());await p.click('#arrivalKeys')};
   await home();
   const say=async text=>{let input=p.locator('#morning input');await input.fill(text);await input.press('Enter')};
   const wait=async()=>p.waitForFunction(()=>!document.querySelector('#morning input')?.disabled&&!document.querySelector('.lumoChange'));
   const press=async v=>{await p.click('.lumoChange [value='+v+']');await wait()};
   const exam=()=>p.evaluate(()=>st.planSettings?.subjects?.物理?.exam);
   const a='罗梦，物理那门定在明年一月十二日早上九点考，帮我记上，后面的学习也照这个时间重新规划一下。';
   const b='我这几天进度有变化，能不能把没上完的那些课照现有的考试日期从头排过一遍？';
   const current=await exam();
   await say(a);await p.waitForSelector('.lumoChange');await shot('confirm');
   assert.equal(await exam(),current);
   await press('confirm');
   const saved=await exam();
   assert.match(saved,/01-12T09:00/);
   await say(b);await press('confirm');assert.equal(payloads.length,2);
   await shot('replanned');
   await say('请给我把物理考试加在2031年4月8号下午三点半，重新排课');await press('cancel');
   assert.equal(await exam(),saved);
   await p.evaluate(()=>window.fail=true);await say('物理考试改为2031-05-01');await press('confirm');
   assert.equal(await exam(),saved);
   await p.evaluate(()=>window.fail=false);
   await say('物理考试时间改到2031-04-09');await p.waitForSelector('.lumoChange');
   await say('打开日历');await p.waitForSelector('#calendarDesk');
   assert.equal(await p.locator('.lumoChange').count(),0);
   await p.evaluate(()=>panel.close());await say('确认');await wait();assert.equal(await exam(),saved);
   await say('物理考试时间改到2031-04-10');await p.waitForSelector('.lumoChange');
   await p.evaluate(()=>{st.studyLimits={...st.studyLimits,'2031-03-03':30}});
   await say('确认');await wait();assert.equal(await exam(),saved);
   await say('我想了解最近的学习情况，带我去能看每周报告的地方');
   await p.waitForSelector('.classLetter:not([hidden]) [data-period="周报"][aria-pressed="true"]');
   console.log('PASS new subject cancels, stale proposal blocked, weekly report opened');
   await p.reload();await home();assert.equal(await exam(),saved);
   assert.equal(await p.evaluate(()=>st.plan.settings.subjects.物理.exam),saved);
   console.log('PASS click confirm, replan, cancel, storage failure, reload');
   await p.evaluate(async()=>{
     const id='abcdef0123456789abcdef01';
     await StudyDesk.persist('paperStudy',{plans:[{id,subject:'英语',name:'英语读本',days:1,start:day(),once:true,minutes:10}],logs:[],active:null});
     StudyDesk.calendar('日',day());
   });
   await p.click('#calendarDesk [data-paper^="study:"]');
   await p.waitForFunction(()=>document.querySelector('#arrivalPrompt')?.textContent.includes('英语读本'));
   assert.equal(await p.locator('.paperSession').count(),0);
   await shot('paper');
   for(const q of ['开始学习','暂停','继续','学完了','今天读到第十五页']){
     await say(q);await wait();
     console.log(q,await p.locator('#arrivalPrompt').textContent());
   }
   await shot('feedback');
   assert.equal(await p.evaluate(()=>st.paperStudy.logs[0].note),'今天读到第十五页');
   assert.equal(payloads.length,2);
   await say('继续');await p.waitForFunction(()=>st.route==='book');await shot('next');
   assert.deepEqual(errors,[]);console.log('PASS calendar > Lumo > timer > feedback > next lesson');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
