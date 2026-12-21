const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try{
 const p=await browser.newPage({viewport:{width:1323,height:763}}),errors=[];
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack.slice(0,440))});p.setDefaultTimeout(2200);
 const root='Examples/课程.lumopack/courses',items=fs.readdirSync(root).filter(x=>x.endsWith('.json')).map((name,i)=>({id:'test'+i,ext:'json',name,raw:fs.readFileSync(path.join(root,name),'utf8')}));
 await p.addInitScript(({items})=>{window.webkit={messageHandlers:{luma:{postMessage:async m=>{
  if(m.op==='load')return {items,state:JSON.parse(localStorage.test||'null'),quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
  if(m.op==='save'){if(window.fail)throw Error('injected');localStorage.test=m.json;return true}
  if(m.op==='aiStatus')return {};return false
 }}}}}, {items});
 await p.goto('file://'+path.resolve('Web/index.html'));await p.evaluate(()=>window.ready);
 const click=s=>p.locator(s).first().click(),nav=async a=>{if(!await p.locator('#sidebar').count())await p.evaluate(()=>Sidebar.toggle());await click('#sidebar [data-act="'+a+'"]')};
 const screenshot=async name=>{fs.mkdirSync('.build/qa',{recursive:true});await p.waitForTimeout(350);await p.screenshot({path:'.build/qa/desk-'+name+'.png'})};
 console.log(await p.evaluate(()=>[books.length,Subjects.names(),document.body.innerText.slice(0,90)]));
 await nav('calendar');
 await click('[data-add-fixed]');await p.fill('.pinEdit [name=what]','晚间复习');
 await click('.pinEdit [type=submit]');await p.waitForSelector('[data-unpin]');await screenshot('reserved');
 await click('[data-unpin]');await click('.pinEdit [type=button]');assert.equal(await p.evaluate(()=>st.fixedStudy.length),1);
 await click('[data-unpin]');await click('.pinEdit [type=submit]');await p.waitForFunction(()=>st.fixedStudy.length===0&&!document.querySelector('.pinEdit'));
 await click('[data-cal=view周]');await click('[data-cal=pin]');await screenshot('calendar');
 await click('[data-cal=view年]');assert.equal(await p.locator('.months button').count(),12);await click('.months button');await click('[data-cal=next]');
 await nav('deadlines');await screenshot('deadlines');await click('.dueLine');
 const fill=(n,v)=>p.locator('#planPrefs [name='+n+']').fill(v);
 await fill('time0','2031-04-23');await fill('clock0','09:30');if(!await p.locator('[name=learn0]').isVisible())await click('[data-course="0"] summary');
 await fill('learn0','2031-04-19');await fill('review0','2031-04-21');await click('#planPrefs .primary');
 await p.waitForSelector('#deadlineDesk');
 const command=async q=>{
   const result=p.evaluate(s=>StudyDesk.command(s),q);
   if(!q.startsWith('要是'))await click('.lumoChange [value=confirm]');
   return result;
 };
 assert.match(await command('数学2031-04-23下午两点考，复习截止日别动'),/14:00/);
 assert.equal(await command('要是物理明天考试怎么办'),null);
 assert.match(await command('数学考试日期改为2031-05-03'),/14:00/);
 assert.match(await command('撤销刚才的考试设置'),/已撤销/);
 assert.match(await command('今天只剩十分钟'),/10 分钟/);
 assert.match(await command('撤销日历调整'),/已撤销/);
 assert.match(await command('物理考试日期设为2031-05-01'),/2031-05-01/);
 await nav('calendar');await click('[data-cal=view月]');await screenshot('month');
 await p.reload();await p.evaluate(()=>window.ready);
 const cfg=await p.evaluate(()=>[st.planSettings.subjects,st.calendarView]);
 assert.equal(cfg[0].数学.review,'2031-04-21');assert.equal(cfg[0].数学.learn,'2031-04-19');assert.equal(cfg[0].数学.exam,'2031-04-23T14:00');
 assert.equal(cfg[0].物理.exam,'2031-05-01');assert.equal(cfg[1],'周');
 await nav('cards');await click('#cardDesk form button');await click('#cardDesk details summary');
 const before=await p.evaluate(()=>st.studyDeck.length);
 await click('#cardDesk [data-delete]');await click('.deskConfirm [value=cancel]');
 assert.equal(await p.evaluate(()=>st.studyDeck.length),before);
 await p.evaluate(()=>window.fail=true);await click('#cardDesk [data-delete]');await click('.deskConfirm [value=yes]');
 await p.waitForTimeout(150);assert.equal(await p.evaluate(()=>st.studyDeck.length),before);
 await p.evaluate(()=>window.fail=false);await click('#cardDesk [data-delete]');await click('.deskConfirm [value=yes]');
 await p.waitForFunction(n=>st.studyDeck.length===n,before-1);
 await nav('history');await screenshot('progress');
 await click('[data-act=graph]');await screenshot('atlas');await click('#atlas [data-node] circle');await click('#relations form button');
 await p.waitForSelector('[data-unlink]');await click('[data-zoom="1"]');await screenshot('graph');
 await click('.orbit [data-index]');await click('[data-back]');await click('[data-unlink]');
 await p.waitForFunction(()=>st.graphLinks?.length===0);
 await nav('books');await screenshot('catalog');
 await p.evaluate(async()=>{
   const b=books[0],s=b.sections[0],unit=Core.unit(st,b.id);
   unit.notes={[s.id]:{text:'测试笔记',anchor:'h-'+s.id,day:day(),related:[{anchor:'b-'+s.id+'-0',text:'保留笔记',day:day()}]}};
   unit.stars=[s.id];await save(true);
 });
 await nav('stars');await screenshot('favorites');
 await click('[data-remove-note="0"]');await click('.deskConfirm [value=yes]');
 await p.waitForFunction(()=>document.querySelectorAll('[data-remove-note]').length===1);
 await click('[data-unstar]');await p.waitForFunction(()=>!document.querySelector('[data-unstar]'));
 await nav('books');await click('[data-act=findAll]');await p.fill('#allQuery','笔记');
 assert.equal(await p.locator('#allHits button').count(),1);
 await nav('settings');await p.fill('#settingFind','便签不存在');assert(await p.isVisible('#noSetting'));
 await p.fill('#settingFind','考试');assert(await p.isVisible('[data-pane=study]'));
 await p.fill('#settingFind','');await click('[data-pref=look]');await screenshot('reading');
 await click('[data-pref=voice]');await screenshot('voice');
 await nav('calendar');await p.setViewportSize({width:1000,height:615});await screenshot('compact');
 await p.reload();await p.evaluate(()=>window.ready);
 assert.equal(await p.evaluate(()=>st.studyDeck.length),before-1);
 assert.equal(await p.evaluate(()=>st.graphLinks.length),0);
 assert.equal(await p.evaluate(()=>st.units[books[0].id].stars.length),0);
 assert.equal(await p.evaluate(()=>Memo.entries(books,st,Tutor.notesFor).length),1);
 console.log('PASS graph, note deletion, unstar, local search');
 console.log('PASS calendar, subject settings, local commands, review cards, cancel, write failure, reload');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,580));process.exitCode=1})
