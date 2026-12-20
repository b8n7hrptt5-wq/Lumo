// Run against the actual HTML embedded by both hosts. No account or network needed.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.resolve('.build/portable/index.html'),out='.build/portable/screens';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
 for(const width of [390,1180,320,761,844]){
  const landscape=width===844;
  const p=await browser.newPage({hasTouch:landscape,viewport:{width,height:landscape?390:width<380?630:812},reducedMotion:width===320?'reduce':'no-preference'});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await p.route('https://lumo.invalid/',r=>r.fulfill({path:file,contentType:'text/html; charset=utf-8'}));
  p.setDefaultTimeout(3200);
  const go=async key=>{await p.locator('[data-go="'+key+'"]:visible').first().click();await p.waitForFunction(()=>!writing)};
  async function check(name){
   await p.waitForTimeout(310);
   const issue=await p.evaluate(()=>['main','nav','.labDock','.labBody'].filter(k=>{
     const n=document.querySelector(k);return n&&n.scrollWidth>n.clientWidth+2;
   }));
   if([390,1180].includes(width))await p.screenshot({path:path.join(out,width+'-'+name+'.png')});
   assert.deepEqual(issue,[],width+' '+name+' overflow '+issue);
   assert.deepEqual(errors,[]);
  }
  await p.goto('https://lumo.invalid/');await p.waitForSelector('.face:visible');
  await check('intro');await go('sample');await check('reading');
  await p.click('.labLink');await check('model');await p.click('.labExpand');await check('full');await p.click('.labClose');
  await go('next');await go('answer:0');await go('home');await check('today');
  await p.click('[data-add-fixed]');await p.fill('.pinEdit [name=what]','晚间复习');
  await p.click('.pinEdit [type=submit]');await p.waitForSelector('[data-unpin]');
  await p.click('[data-unpin]');await p.click('.pinEdit [type=button]');assert.equal(await p.evaluate(()=>db.fixedStudy.length),1);
  await p.click('[data-unpin]');await p.click('.pinEdit [type=submit]');await p.waitForFunction(()=>db.fixedStudy.length===0);
  assert.equal(await p.locator('main [data-go=deadlines],main [data-paper=home]').count(),0);
  await go('catalog');await go('guide');await p.selectOption('.courseGuide select','3');
  assert.match(await p.inputValue('.courseGuide textarea'),/^我不使用/);
  await p.selectOption('.courseGuide select','1');assert.match(await p.inputValue('.courseGuide textarea'),/^已选/);
  await check('guide');await go('cancel');await go('deadlines');await check('deadlines');
  await go('editDates:1');
  await p.fill('[name=exam]','2032-03-23');await p.fill('[name=clock]','14:30');await go('saveDates:1');
  assert.equal(await p.evaluate(()=>db.subjectDates.物理.exam),'2032-03-23T14:30');
  await check('dates');await go('editDates:1');await go('clearDates');await go('cancel');
  assert.equal(await p.evaluate(()=>db.subjectDates.物理.exam),'2032-03-23T14:30');
  await go('editDates:1');await go('clearDates');await go('saveDates:1');
  assert(await p.evaluate(()=>!db.subjectDates.物理));
  await go('home');await p.click('[data-cal=view月]');await check('calendar');
  await p.click('[data-cal=pin]');await p.waitForFunction(()=>!writing);await p.reload();
  await p.waitForSelector('.dates.month');assert.equal(await p.evaluate(()=>db.calendarView),'月');
  await go('catalog');await check('lessons');await go('review');await check('review');
  await go('removeWrong:1:0');await go('cancel');await go('removeWrong:1:0');await go('omit:1:0');
  assert.equal(await p.evaluate(()=>db.books[1].answers[0]),0);await p.click('details.paper summary');await go('restoreWrong:1:0');
  await go('cards');await go('eraseCard:1:0');await go('cancel');await go('flip');await check('card');await go('known:1:0');
  await go('review');await go('report');await check('report');await go('chat');
  await go('greet');assert.equal(await p.locator('.companion .expression>*').count()>0,true);
  await check('buddy');
  const say=async text=>{await p.fill('.search input',text);await p.press('.search input','Enter');await p.waitForFunction(()=>!writing)};
  await say('每天改成学90分钟');assert.equal(await p.evaluate(()=>db.dailyMinutes),90);
  await say('物理下周五下午两点考');assert.match(await p.evaluate(()=>db.subjectDates.物理.exam),/T14:00$/);
  await say('撤销刚才那次');assert.equal(await p.evaluate(()=>db.subjectDates.物理),undefined);
  await p.fill('.search input','位移');await p.press('.search input','Enter');
  await p.waitForSelector('#hits button');await check('chat');
  await go('home');await go('settings');await go('closet');await go('wear:8');await check('looks');await go('poses');await p.waitForSelector('.portraitShow .bear');
  await check('poses');await go('closet');assert.equal(await p.getAttribute('[data-go="wear:8"]','aria-pressed'),'true');await go('home');
  await go('catalog');await go('deadlines');await go('calendar');
  await p.fill('input[type=date]','2032-03-23');await go('setDate');await p.reload();await p.waitForSelector('.dates.month');
  assert(await p.evaluate(()=>db.exam==='2032-03-23'&&db.look===8&&db.books[1].cards[0].days===1));
  const unit={version:1,subject:'物理',title:'实验',source:'本机测试',sections:['oxygen','trace','levels','refs','motion'].map((model,i)=>({id:'s'+i,title:model,model,body:['模型演示 $x_1$'],table:[['标题','单位'],['位移','m']]})),questions:[]};
  await p.setInputFiles('#files',{name:'unit.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(unit))});
  await go('accept');await go('read');
  for(let i=0;i<5;i++){
   await p.locator('.labLink').first().click();await p.waitForSelector('.labDock .model');await check('experiment'+i);
   await p.click('.labClose');await go('next');
  }
  assert.equal(await p.evaluate(()=>current().done.length),5);
  await go('catalog');await go('transfer');await check('transfer');
  const sent=p.waitForEvent('download');await go('oneChapter');
  const raw=JSON.parse(fs.readFileSync(await (await sent).path()));
  assert(raw.chapterOnly&&raw.books.length===1&&raw.books[0].page===4&&raw.books[0].course.questions.length===0);
  assert(!('answers' in raw.books[0])&&!('notes' in raw.books[0]));
  await p.close();console.log('PASS',width,'navigation, labs, review, progress, search, appearance, reload');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
