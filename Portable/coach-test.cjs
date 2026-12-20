// Exercise both bridge contracts in Chromium. Only synthetic lesson data and stub responses.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
 for(const android of [true,false]){
  const p=await browser.newPage({viewport:{width:android?390:1100,height:800}});
  p.setDefaultTimeout(3400);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(mobile=>{
    window.log=[];
    const capture=({id,key,payload,wiki})=>{
      if(wiki){if(key||payload)throw Error();window.log.push({id,wiki});return}
      if(key!=='only-a-test')throw Error('wrong session');
      window.log.push({id,body:JSON.parse(payload)});
    };
    window.taps=[];if(mobile)window.RelayAndroid={wiki:(id,wiki)=>capture({id,wiki}),feedback:event=>window.taps.push(event),coach:(id,key,payload)=>capture({id,key,payload})};
    else {
      window.chrome??={};
      window.chrome.webview={postMessage:capture,addEventListener:(key,fn)=>{window.receive=fn}};
    }
    window.deliver=(i,result)=>{
      const id=window.log[i].id;
      if(mobile)window.coachResult(id,result);
      else window.receive({data:{id,result}});
    };
  },android);
  await p.route('https://lumo.invalid/',r=>r.fulfill({path:path.resolve('.build/portable/index.html'),contentType:'text/html; charset=utf-8'}));
  await p.goto('https://lumo.invalid/');
  const go=async k=>{await p.locator('[data-go="'+k+'"]:visible').first().click();await p.waitForFunction(()=>!writing)};
  const submit=async s=>{await p.fill('.search input',s);await p.press('.search input','Enter')};
  const reply=async(i,value)=>p.evaluate(([i,value])=>deliver(i,JSON.stringify({choices:[{message:{content:value},finish_reason:'stop'}]})),[i,value]);
  await go('sample');await go('catalog');
  if(android){
    await go('settings');await go('touch');await p.evaluate(()=>touch('success'));
    assert.deepEqual(await p.evaluate(()=>window.taps),[]);
    await go('touch');assert.deepEqual(await p.evaluate(()=>window.taps),['select']);
    await go('home');
  }
  await go('chat');await submit('位移');
  assert.equal(await p.evaluate(()=>log.length),0);
  await go('modelSettings');await p.fill('#coachKey','only-a-test');await go('connect');
  assert.equal(await p.locator('.prompts').count(),0);
  await go('memory');await p.fill('#myMemory','先列步骤');await p.check('#useMemory');await go('storeMemory');
  await submit('昨天还记得，现在忘了。');
  const first=await p.evaluate(()=>log[0].body.messages);
  assert.equal(JSON.parse(first[1].content).preferences,'先列步骤');
  await go('memory');await go('forgetMemory');await p.click('dialog [data-go=memory]');assert.equal(await p.inputValue('#myMemory'),'先列步骤');
  await go('forgetMemory');await go('dropMemory');assert.equal(await p.evaluate(()=>db.privatePreferences),null);
  assert(first[0].content.includes('改变一个变量')&&first[0].content.includes('不列选项'));
  assert.equal(JSON.parse(first[1].content).title,'回到起点，走过的路去哪了？');
  await reply(0,'先想想起点和终点。');await submit('直接讲吧');
  assert.equal(await p.evaluate(()=>log[1].body.messages.at(-2).content),'先想想起点和终点。');
  assert.equal(await p.evaluate(()=>JSON.parse(log[1].body.messages[1].content).preferences),undefined);
  await reply(1,'<img src=x>位移是零。');assert.equal(await p.locator('#hits img').count(),0);
  assert.equal(await p.locator('#hits .assistant').count(),2);
  await submit('再讲讲');await p.evaluate(()=>deliver(2,'HTTP 401'));
  assert.equal(await p.inputValue('.search input'),'再讲讲');
  await submit('帮我想一想');await go('clearChat');await go('clearTurns');await reply(3,'不应显示过期回答');
  assert.equal(await p.locator('#hits .assistant').count(),0);
  assert(!await p.evaluate(async()=>JSON.stringify([await Relay.get('current'),localStorage]).includes('only-a-test')));
  const runPaper=mode=>p.evaluate(mode=>{window.answer=LessonCoach.fillPaper({mode,subject:'物理',query:'测试专用词',counts:{short:1},context:'题源'}).catch(e=>e.message)},mode);
  const item={subtype:'short',stem:'测试题',reference:'测试答案',reason:'解释',url:'https://example.org/',source:'测试来源'};
  await runPaper('author');await reply(4,JSON.stringify({items:[item]}));
  const authored=await p.evaluate(()=>answer);
  assert(!authored.items[0].url&&authored.items[0].source.includes('AI 原创'));
  await runPaper('web');assert.equal(await p.evaluate(()=>log[5].wiki),'测试专用词');
  const quote='只用于两端离线模拟的原文摘录';
  await p.evaluate(quote=>deliver(5,JSON.stringify({query:{pages:[{pageid:53,title:'模拟',extract:quote}]}})),quote);
  await reply(6,JSON.stringify({items:[{...item,pageid:999,quote},{...item,pageid:53,quote}]}));
  assert.equal((await p.evaluate(()=>answer)).items[0].url,'https://zh.wikipedia.org/?curid=53');
  await runPaper('web');await p.evaluate(()=>deliver(7,'HTTP 503'));
  assert.match(await p.evaluate(()=>answer),/未能读取/);
  await p.evaluate(()=>{window.openBuilder=true;window.answer=LessonCoach.fillPaper({mode:'web',query:'模拟关键词',counts:{short:1}},()=>openBuilder).catch(e=>e.message)});
  await p.evaluate(quote=>{window.openBuilder=false;deliver(8,JSON.stringify({query:{pages:[{pageid:53,title:'模拟',extract:quote}]}}))},quote);
  assert.match(await p.evaluate(()=>answer),/已取消/);
  assert.equal(await p.evaluate(()=>log.length),9);
  console.log('PASS paper generation, page matching, failed lookup, no charge after cancel');
  await go('modelSettings');await go('disconnect');await submit('位移');assert.equal(await p.evaluate(()=>log.length),9);
  assert.deepEqual(errors,[]);
  console.log('PASS',android?'Android':'Windows','mock bridge, consent, context, history, errors, late reply, storage');
  await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
