'use strict';
// python3 Portable/build.py .build/qa/digest.html && node Tests/digest-consent.cjs
// Only bundled examples and stubbed native bridges. All network access is blocked.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
async function run(browser,android){
 const width=android?320:1180;
 const p=await browser.newPage({viewport:{width,height:812},hasTouch:android});p.setDefaultTimeout(2600);
 const faults=[];p.on('pageerror',e=>faults.push(e.message));
 await p.route('**/*',r=>r.request().url()==='https://lumo.invalid/'?
   r.fulfill({path:path.resolve('.build/qa/digest.html'),contentType:'text/html; charset=utf-8'}):r.abort());
 await p.addInitScript(mobile=>{
   const received=window.calls=[];
   function capture({id,key,payload}){
     if(key!=='offline-test')throw Error('Wrong session');
     received.push({id,data:JSON.parse(payload)});
   }
   if(mobile)window.RelayAndroid={coach:(id,key,payload)=>capture({id,key,payload}),save:s=>window.downloaded=s};
   else window.chrome.webview={postMessage:m=>typeof m==='string'?window.downloaded=m:capture(m),addEventListener:(event,cb)=>window.reply=cb};
   window.respond=(i,items)=>{
     const id=received[i].id;
     const result=items?JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({items})}}]}):'HTTP 429';
     if(mobile)window.coachResult(id,result);else window.reply({data:{id,result}});
   };
 },android);
 await p.goto('https://lumo.invalid/');
 const go=async k=>{await p.locator('[data-go="'+k+'"]:visible').first()[android?'tap':'click']();await p.waitForFunction(()=>!writing)};
 const total=()=>p.evaluate(()=>calls.length);
 const report=async()=>{await go('report');await go('reportPage:1')};
 async function checkPlacement(enabled){
   const toggle=p.getByRole('switch',{name:'课后自动总结'});
   assert.equal(await toggle.count(),1);
   assert.equal(await toggle.getAttribute('aria-checked'),String(enabled));
   const layout=await toggle.evaluate(node=>{
     const section=node.closest('.digests');
     const controls=section.querySelectorAll('.digestOptions,[data-go^="digest:open:"],.digestHead:not(.digestAuto)');
     return controls.length>0&&Array.from(controls).every(c=>c.getBoundingClientRect().bottom<=node.getBoundingClientRect().top);
   });
   assert(layout,'Report selector, actions and saved reports precede the auto-summary setting');
 }
 const message=i=>p.evaluate(i=>JSON.parse(calls[i].data.messages.at(-1).content),i);
 const send=(i,items)=>p.evaluate(([i,items])=>window.respond(i,items),[i,items]);
 const saved=()=>p.evaluate(async()=>await Relay.get('summaries/'+db.summaryScope)||[]);
 await go('sample');await go('note');await p.fill('dialog textarea','课堂笔记样本');await go('saveNote');
 await go('next');await go('answer:0');await go('redo');await go('answer:2');await go('advance');
 await go('chat');await go('modelSettings');await p.fill('#coachKey','offline-test');await go('connect');
 await go('memory');await p.fill('#myMemory','不可发送的私密偏好');await p.check('#useMemory');await go('storeMemory');
 await report();await checkPlacement(false);
 assert.equal(await total(),0);await go('digest:auto');
 assert.match(await p.locator('dialog[open]').innerText(),/计费/);await go('cancel');
 await go('digest:kind:1');await go('digest:preview');await go('cancel');
 assert.equal(await total(),0);
 await go('digest:preview');await go('digest:send');
 const first=await message(0);
 assert.doesNotMatch(await p.evaluate(()=>JSON.stringify(calls)),/不可发送的私密偏好|offline-test/);
 assert(first.records.some(r=>r.type==='笔记'&&r.excerpt==='课堂笔记样本'));
 assert(first.records.some(r=>r.type==='首答'&&r.result==='答错'));
 assert(first.records.some(r=>r.type==='重练'&&r.result==='答对'&&r.first));
 await send(0,[{id:999,advice:'无效依据'}]);
 await p.getByText(/请检查模型配置和存储/).waitFor();
 assert.equal((await saved()).length,0);
 await go('digest:preview');await go('digest:send');await send(1,[{id:1,advice:'本周示例建议'}]);
 await p.locator('[data-go^="digest:open:"]').first().waitFor();
 await go('digest:auto');await go('digest:allow');await checkPlacement(true);
 await p.evaluate(()=>act('open:0'));await go('next');
 assert.equal(await total(),3);
 const auto=await message(2);
 assert.deepEqual(new Set(auto.records.map(r=>r.subject)),new Set(['数学','物理']));
 assert.equal(auto.period.start,auto.period.end);
 await send(2,[{id:1,advice:'当天示例建议'}]);
 await p.waitForFunction(async()=>(await Relay.get('summaries/'+db.summaryScope))?.length===2);
 await p.evaluate(()=>act('open:0'));await go('next');
 assert.equal(await total(),3);
 await p.evaluate(()=>act('open:2'));await go('next');assert.equal(await total(),4);
 await report();await checkPlacement(true);await go('digest:off');await checkPlacement(false);
 await send(3,[{id:1,advice:'已撤销授权'}]);await p.waitForTimeout(100);
 assert.doesNotMatch(JSON.stringify(await saved()),/已撤销授权/);
 await p.evaluate(()=>act('open:3'));await go('next');assert.equal(await total(),4);
 await report();
 await p.screenshot({path:'.build/qa/digest-'+width+'.png'});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await go('digest:kind:2');await go('digest:preview');await go('digest:send');
 await send(4,null);await p.waitForTimeout(160);
 assert.equal(await total(),5);assert.equal((await saved()).length,2);
 assert(!await p.evaluate(async()=>JSON.stringify(await Relay.get('current')).includes('示例建议')));
 await p.reload();await p.waitForFunction(()=>db?.books?.length===4);await report();
 assert.equal(await total(),0);assert.equal((await saved()).length,2);
 assert(await p.locator('[data-go="digest:auto"]').isVisible());
 const exported=await p.evaluate(()=>{download();return window.downloaded});
 assert.doesNotMatch(exported,/summaryScope|示例建议|不可发送的私密偏好|offline-test/);
 await go('digest:setup');await p.fill('#coachKey','offline-test');await go('connect');await report();
 await go('digest:kind:2');await go('digest:preview');await go('digest:send');
 await p.locator('[data-go^="digest:open:"]').filter({hasText:'周报'}).click();
 await send(0,[{id:1,advice:'当月示例建议'}]);
 await p.waitForFunction(async()=>(await Relay.get('summaries/'+db.summaryScope))?.length===3);
 await p.click('[data-go^="digest:remove:"]');await p.click('[data-go^="digest:delete:"]');
 await p.waitForFunction(()=>!writing);
 assert.deepEqual((await saved()).map(r=>r.kind),[2,0]);
 await go('digest:preview');await go('digest:send');assert.equal(await total(),2);
 const old=await p.evaluate(()=>db.summaryScope);
 const copy=JSON.parse(exported);copy.summaryScope=old;
 await p.setInputFiles('#files',{name:'other.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(copy))});
 await go('accept');assert.notEqual(await p.evaluate(()=>db.summaryScope),old);
 await send(1,[{id:1,advice:'旧库迟到的报告'}]);await p.waitForTimeout(120);
 assert.equal((await saved()).length,0);
 assert.doesNotMatch(JSON.stringify(await p.evaluate(id=>Relay.get('summaries/'+id),old)),/旧库迟到的报告/);
 assert.deepEqual(faults,[]);
 console.log('PASS',width,'consent, privacy, evidence, three periods, revocation, failure, reload, concurrent deletion, library switch');
 await p.close();
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME});
 try{await Promise.all([true,false].map(d=>run(browser,d)))}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
