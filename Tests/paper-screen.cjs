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
  const shot=async name=>{await p.screenshot({path:'.build/qa/paper-'+device+'-'+name+'.png'});assert(await p.evaluate(()=>{let b=document.querySelector('.roomBody');return b.scrollWidth<=b.clientWidth+1}))};
  let reopen;
  if(device==='mac'){
   await p.addInitScript(({items})=>{window.webkit={messageHandlers:{luma:{postMessage:async m=>{
     if(m.op==='load')return {items,state:JSON.parse(localStorage.test||'null'),quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
     if(m.op==='save'){if(window.fail)throw Error('injected');localStorage.test=m.json;return true}
     if(m.op==='examList')return [];if(m.op==='aiStatus')return {};return false
   }}}}}, {items});
   await p.goto('file://'+path.resolve('Web/index.html'));
   reopen=async()=>{await p.evaluate(()=>window.ready);await p.evaluate(()=>StudyDesk.paperOpen('home'))};
  }else if(device==='iphone'){
    const topics=items.map(({raw})=>JSON.parse(raw)).map((b,i)=>({id:String(i),subject:b.subject,unit:b.title,title:b.sections[0].title,text:b.sections[0].body.join('\n'),items:b.questions}));
    await p.addInitScript(()=>{window.webkit={messageHandlers:{practice:{postMessage:async m=>{if(m.paperStudy)window.handoff=m.paperStudy;if(m.paperValue){if(window.fail)throw Error('injected');localStorage.paper=m.paperValue}if(m.paperAsk)return '答疑测试通过';if(m.json){if(window.fail)throw Error('injected');localStorage.data=m.json}}}}}});
    await p.goto('file://'+path.resolve(process.env.LUMO_PRACTICE||'.build/relay-ios/Build/Products/Debug-iphonesimulator/LumaFamily.app/Practice.html'));
    reopen=()=>p.evaluate(()=>mountRoom(JSON.stringify({paper:{value:localStorage.paper||'',budget:60,service:'测试服务'}}),'paper:home'));
  }else{
    await p.route('https://lumo.invalid/',r=>r.fulfill({path:path.resolve('.build/portable/index.html'),contentType:'text/html; charset=utf-8'}));
    await p.goto('https://lumo.invalid/');await p.waitForSelector('[data-go=sample]:visible');
    assert.equal(await p.evaluate(()=>db.books.length),0);
    reopen=async()=>{await p.evaluate(()=>render('home'))};
  }

  const ready=()=>p.waitForSelector('.paperSession[aria-busy]',{state:'detached'});
  const click=async selector=>{await p.locator(selector).first().click();await ready()};
  const ps=k=>click('[data-ps^="'+k+'"]');
  const submit=()=>click('.paperForm button[type=submit]');
  const open=async action=>{await reopen();if(!['iphone','mac'].includes(device))await click('[data-paper='+action+']')};
  if(device==='android'||device==='windows'){
    await p.evaluate(()=>LessonCoach.submit('添加实体书计划，科目是地理，任务是看地图，每周两天，每次25分钟'));
    assert.equal(await p.inputValue('.paperForm [name=subject]'),'地理');assert.equal(await p.inputValue('.paperForm [name=title]'),'看地图');
    await ps('exit');
  }
  await open('add');
  await p.fill('[name=subject]','书法');
  await p.fill('[name=title]','临帖 · 楷书');
  await p.fill('[name=days]','7');await p.fill('[name=minutes]','15');
  await shot('edit');
  if(device==='iphone'||device==='mac'){
    await click('.paperOutline summary');
    await p.fill('[name=outline]','横与竖\n点与捺\n偏旁');
    await p.evaluate(()=>window.fail=true);await submit();
    assert.match(await p.innerText('.paperSession .roomNotice'),/未成功/);
    await p.evaluate(()=>window.fail=false);
  }
  await submit();
  await ps('toggle:');await ps('toggle:');await ps('edit:');
  await p.fill('[name=days]','3');await submit();await ps('exit');
  await open('home');
  assert.match(await p.innerText('.paperSession'),/书法 · 临帖 · 楷书/);
  if(device==='iphone'||device==='mac'){
    await ps('outline:');await click('[data-outline="0"]');
    assert.match(await p.innerText('.paperSession'),/已完成 1 \/ 3 节/);
    await ps('exit');await p.reload();await open('home');await ps('outline:');
    assert.equal(await p.isChecked('[data-outline="0"]'),true);
    await click('[data-outline="0"]');await ps('manage');await ps('outline:');
    assert.equal(await p.isChecked('[data-outline="0"]'),false);await ps('manage');
    await ps('seq-directory');await ps('seq-select');await click('.paperSession [data-volume="0"]');
    await ps('seq-review');await ps('seq-commit');assert.equal(await p.locator('.paperSession .bookOrdinary').count(),0);
    await ps('seq-recycle');await click('.paperSession [data-volume="0"]');await ps('seq-review');await ps('seq-commit');
    assert.match(await p.innerText('.paperSession .bookOrdinary'),/横与竖/);await ps('home');
    console.log('PASS',device,'custom outline, edits, reload, check, undo, remove and restore');
  }
  await ps('study:');
  if(device==='iphone'){
    await p.waitForFunction(()=>window.handoff===JSON.parse(localStorage.paper).plans[0].id);
    assert.equal(await p.locator('.paperSession').count(),0);
    await p.reload();await open('home');await ps('erase:');await ps('drop:');
    assert.doesNotMatch(await p.innerText('.paperSession'),/临帖/);
    assert.deepEqual(errors,[]);console.log('PASS iphone create, edit, handoff to native Lumo, reload, delete');await p.close();continue;
  }
  if(device==='mac'){
    await p.waitForSelector('#arrivalPrompt');
    const say=t=>p.evaluate(q=>StudyDesk.command(q),t);
    assert.match(await say('开始学习'),/开始了/);
    assert.match(await say('暂停'),/已暂停/);
    await p.reload();await open('home');await ps('study:');
    await p.waitForSelector('#arrivalPrompt');
    assert.match(await say('继续'),/开始了/);
    assert.match(await say('学完了'),/今天读到/);
    assert.match(await say('学了12分钟，第 32 页'),/已记下/);
    await open('home');await shot('saved');
  }else{
  await shot('session');
  await ps('tick');
  await ps('tick');
  await ps('exit');await p.reload();
  if(device==='android'||device==='windows')await p.waitForSelector('[data-go=sample]:visible');
  await open('home');await ps('study:');
  assert.equal(await p.innerText('[data-ps=tick]'),'继续');
  await ps('tick');await ps('finish');await p.fill('.paperSession [name=minutes]','12');
  await p.fill('.paperSession textarea','第 32 页');await submit();await shot('saved');
  }
  await ps('erase:');await ps('home');await ps('erase:');await ps('drop:');
  assert.match(await p.innerText('.paperSession'),/第 32 页/);
  await ps('forget:');await ps('unlog:');
  assert.doesNotMatch(await p.innerText('.paperSession'),/临帖/);
  await ps('add');await p.fill('[name=subject]','物理');await p.selectOption('[name=repeat]','once');await submit();
  assert.match(await p.innerText('.paperSession'),/物理/);await ps('exit');
  if(device==='mac')await p.evaluate(()=>StudyDesk.calendar());
  if(device!=='iphone'){
    await p.waitForSelector('[data-paper^="study:"]');
    await click((device==='mac'?'#calendarDesk ':'')+'[data-paper^="study:"]');
    if(device==='mac')await p.waitForSelector('#arrivalPrompt');
    else{assert.match(await p.innerText('.paperPrompt'),/拿出实体书/);await ps('exit');}
  }
  assert.deepEqual(errors,[]);console.log('PASS',device,'custom paper study, change, pause, reload, reopen, record, delete, one-off');await p.close();
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
