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
  const assertData=()=>p.evaluate(()=>JSON.parse(log.at(-1).body.messages[1].content));
  const count=()=>p.evaluate(()=>log.length);
  const respond=async body=>{
    await reply(await count()-1,JSON.stringify(body));
    await p.waitForTimeout(90);
  };
  const summary=async()=>{await go('report');await go('reportPage:1')};
  const saveShot=async name=>{
    await p.waitForTimeout(350);await p.waitForFunction(()=>!document.querySelector('aside').textContent);
    assert(await p.evaluate(()=>['main','.digests','dialog'].every(s=>{const n=document.querySelector(s);return !n||n.scrollWidth<=n.clientWidth+1})));
    if(process.env.REPORT_SHOTS)await p.screenshot({path:process.env.REPORT_SHOTS+'/'+(android?'Android':'Windows')+'-'+name+'.png'});
  };
  let item={items:[{id:1,advice:'回到这节课，试着不用讲义解释一遍。'}]};
  await go('sample');
  await p.evaluate(()=>update((_,b)=>b.page=b.course.sections.length-1));
  await go('next');assert.equal(await count(),0);
  await go('catalog');await go('settings');await go('modelSettings');await p.fill('#coachKey','only-a-test');await go('connect');
  await p.evaluate(()=>update(d=>{
    d.books.forEach((b,i)=>{
      b.readAt=Date.now();b.notes[0]='模拟笔记 '+i;
      if(i)b.noteTimes[0]=Date.now();
      const q=b.course.questions[0];
      if(q?.options){
        for(const answer of [(q.key+1)%q.options.length,q.key])b.history.push({at:Date.now()-500+answer,j:0,answer});
      }
    });
    d.privatePreferences={enabled:true,text:'private-example'};
  }));
  await summary();await go('digest:kind:1');await go('digest:preview');
  assert.equal(await count(),0);
  await go('cancel');await go('digest:preview');await go('digest:send');
  let data=await assertData();assert(data.records.some(r=>r.type==='重练'));assert(data.records.some(r=>r.type==='首答'));
  assert(!JSON.stringify(data).includes('private-example'));
  assert(!JSON.stringify(data).includes('模拟笔记 0'));
  assert.equal(new Set(data.records.slice(0,data.stats.length).map(r=>r.subject)).size,data.stats.length);
  const retry=data.records.find(r=>r.type==='重练');
  const reading=data.records.find(r=>r.type==='打开');
  item={items:[{id:retry.id,advice:'把这道题的选项遮住，先说清每一步的理由。明天换一道同类题，看看能否独立解答。'},
     {id:reading.id,advice:'先读完这节课。合上讲义，画一张图讲给自己听，再对照原文。'}]};
  await respond({items:[{id:777,advice:'无依据'},...item.items,{id:2,advice:'你已经掌握了。'}]});
  const open='[data-go^="digest:open:"]';
  await p.waitForSelector(open);await p.locator(open).first().click();
  assert.equal(await p.locator('dialog section').count(),2);
  await p.locator('dialog section summary').first().click();await saveShot('report-proof');
  await go('cancel');await go('digest:kind:2');await go('digest:preview');await go('digest:send');
  await go('digest:cancel');await respond(item);assert.equal(await p.locator(open).count(),1);
  await go('digest:preview');await go('digest:send');await respond({items:[]});assert.equal(await p.locator(open).count(),1);
  await go('digest:preview');await go('digest:send');await respond(item);assert.equal(await p.locator(open).count(),2);
  await go('digest:auto');await go('digest:allow');
  const complete=async()=>{
    await p.evaluate(async()=>{await update(d=>{d.current=0;d.books[0].page=d.books[0].course.sections.length-1});render('read')});
    await go('next');
  };
  const n=await count();await complete();assert.equal(await count(),n+1);
  await respond(item);await complete();assert.equal(await count(),n+1);
  await summary();await go('digest:kind:0');assert.equal(await p.locator(open).count(),3);await saveShot('reports');
  await go('digest:off');await p.reload();await summary();assert.equal(await p.locator(open).count(),3);
  await p.locator(open).first().click();
  await p.locator('dialog [data-go^="digest:remove"]').click();
  await p.locator('dialog [data-go^="digest:delete"]').click();
  await p.waitForFunction(()=>!writing);
  assert.equal(await p.locator(open).count(),2);
  await p.reload();await summary();assert.equal(await p.locator(open).count(),2);
  await p.evaluate(async()=>{confirmFile({restore:true,next:Relay.snapshot(db)})});
  await go('accept');await summary();assert.equal(await p.locator(open).count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS',android?'Android':'Windows','consent, daily auto once, weekly and monthly, first/redo, multi-subject, refusal, cancellation, retry, offline, deletion, isolation');
  await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
