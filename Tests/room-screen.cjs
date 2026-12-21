const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
try{
 const dir='Examples/课程.lumopack/courses';
 const items=fs.readdirSync(dir).filter(f=>f.endsWith('.json')).map((name,i)=>({name,id:'b'+i,ext:'json',raw:fs.readFileSync(path.join(dir,name),'utf8')}));
 for(const [device,width] of [['android',390],['windows',1180],['mac',1323],['iphone',375]]){
  if(process.env.LUMO_APPLE_ONLY&&!['mac','iphone'].includes(device))continue;
  const p=await browser.newPage({viewport:{width,height:800}});p.setDefaultTimeout(2600);const errors=[];
  p.on('pageerror',x=>{errors.push(x.message);console.error(device,x.message)});
  const press=async key=>{await p.locator('[data-room="'+key+'"]').first().click();await p.waitForSelector('.practiceRoom[aria-busy]',{state:'detached'})};
  const shot=async name=>{await p.screenshot({path:'.build/qa/room-'+device+'-'+name+'.png'});assert(await p.evaluate(()=>{let b=document.querySelector('.roomBody');return b.scrollWidth<=b.clientWidth+1}))};
  const check=async yes=>{await p.click('.roomConfirm [value='+(yes?'yes':'no')+']');await p.waitForSelector('.roomConfirm',{state:'detached'});await p.waitForSelector('.practiceRoom[aria-busy]',{state:'detached'})};
  let reopen;
  if(device==='mac'){
   await p.addInitScript(({items})=>{window.webkit={messageHandlers:{luma:{postMessage:async m=>{
     if(m.op==='load')return {items,state:JSON.parse(localStorage.test||'null'),quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
     if(m.op==='save'){if(window.fail)throw Error('injected');localStorage.test=m.json;return true}
     if(m.op==='examList')return [];if(m.op==='aiStatus')return {};return false
   }}}}}, {items});
   await p.goto('file://'+path.resolve('Web/index.html'));
   reopen=async()=>{await p.evaluate(()=>window.ready);await p.evaluate(()=>exams());await p.click('#roomPapers')};
  }else if(device==='iphone'){
    const topics=items.map(({raw})=>JSON.parse(raw)).map((b,i)=>({id:String(i),subject:b.subject,unit:b.title,title:b.sections[0].title,text:b.sections[0].body.join('\n'),items:b.questions}));
    await p.addInitScript(()=>{window.webkit={messageHandlers:{practice:{postMessage:async m=>{if(m.json){if(window.fail)throw Error('injected');localStorage.data=m.json}}}}}});
    await p.goto('file://'+path.resolve(process.env.LUMO_PRACTICE||'.build/relay-ios/Build/Products/Debug-iphonesimulator/LumaFamily.app/Practice.html'));
    reopen=()=>p.evaluate(topics=>mountRoom(JSON.stringify({topics,data:localStorage.data}),''),topics);
  }else{
    await p.route('https://lumo.invalid/',r=>r.fulfill({path:path.resolve('.build/portable/index.html'),contentType:'text/html; charset=utf-8'}));
    await p.goto('https://lumo.invalid/');await p.click('[data-go=sample]:visible');await p.waitForSelector('article');await p.click('[data-go=catalog]:visible');
    reopen=async()=>{await p.click('nav [data-go=review]');await p.click('[data-go=room]')};
  }
  await reopen();
  const data=()=>p.evaluate(()=>JSON.parse(typeof db!=='undefined'?db.practiceRoom:typeof st!=='undefined'?st.practiceRoom:localStorage.data));
  const start=async()=>{await press('build');await press('preview');assert.equal(await p.locator('.roomClock').count(),0);await press('start')};
  await start();await press('flags');await press('answer:1');await shot('take');await press('submit');await check(true);
  const first=(await data()).attempts[0].id;
  await press('again');await press('start');await press('answer:2');await press('submit');await check(true);
  await p.waitForSelector('.roomDiff');await press('back');
  await start();await press('answer:0');await press('pause');
  const before=await data();assert.equal(before.attempts.length,3);await shot('list');
  await press('erase:'+first);await check(false);assert.deepEqual(await data(),before);
  await p.evaluate(()=>{window.fail=true;if(typeof Relay!=='undefined'){window.realSave=Relay.save;Relay.save=async()=>{throw Error('injected')}}});
  await press('erase:'+first);await check(true);await p.waitForSelector('.roomNotice:not(:empty)');assert.deepEqual(await data(),before);
  await p.evaluate(()=>{window.fail=false;if(window.realSave)Relay.save=window.realSave});
  await press('erase:'+first);await check(true);
  await p.reload();await reopen();assert.deepEqual((await data()).attempts,before.attempts.slice(0,2));
  await press('map');await p.selectOption('#roomOther',{index:1});await press('link');await shot('graph');
  await press('overview');await p.waitForSelector('[data-dot]');
  await p.fill('[aria-label=搜索图谱]','不存在的小节abc');assert.equal(await p.locator('.roomNodes button').count(),0);
  await p.fill('[aria-label=搜索图谱]','');await press('grow');await press('shrink');await shot('overview');
  const dot=p.locator('[data-dot]').first();await dot.scrollIntoViewIfNeeded();
  const box=await dot.boundingBox(),xy=await dot.getAttribute('transform');
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();
  await p.mouse.move(box.x+box.width/2+25,box.y+box.height/2+15,{steps:5});await p.mouse.up();
  assert.notEqual(await dot.getAttribute('transform'),xy);
  await press('resetMap');await p.locator('.roomNodes button').first().click();await p.waitForSelector('#roomOther');
  await press('back');await p.waitForSelector('#roomSubject');await press('back');
  await press('unlink:'+(await data()).links[0].id);await check(true);assert.equal((await data()).links.length,0);
  await press('find');await press('doubt:0');await press('forget:'+(await data()).doubts[0].id);await check(true);assert.equal((await data()).doubts.length,0);
  await press('sheets');await press('pick');await press('pickOne:0');await p.fill('[aria-label=摘录标题]','复习一');await press('make');assert.equal((await data()).sheets[0].title,'复习一');await press('drop:'+(await data()).sheets[0].id);await check(true);assert.equal((await data()).sheets.length,0);
  await p.reload();await reopen();await press('exchange');
  const oldFile=await p.evaluate(state=>StudyExchange.pack('papers',state,[]),before);
  const receive=async text=>{
    await p.setInputFiles('.roomFile',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(text)});
    await p.waitForSelector('.roomBody h2:text("新增")');
  };
  await receive(oldFile);
  assert.equal(await p.locator('[data-room=merge]').count(),0);
  await press('exchange');
  const changed=JSON.parse(oldFile);changed.attempts[0].id='c'.repeat(32);
  await receive(JSON.stringify(changed));await shot('exchange');await press('merge');await check(false);
  assert.equal((await data()).attempts.length,2);
  await press('merge');await check(true);const next=await data();
  assert.equal(next.attempts.length,3);assert(!next.attempts.some(x=>x.id===first));
  assert.equal(next.attempts.find(x=>x.id==='c'.repeat(32)).items[0].verified,false);
  assert(next.attempts.some(x=>x.status==='paused'));
  assert.deepEqual(errors,[]);await p.close();console.log('PASS',device,width,'preview, submit twice, retry, pause, cancel, write failure, delete, reload, link, doubt, sheet, exchange preview/cancel/merge');
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
