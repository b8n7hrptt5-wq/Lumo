'use strict';
// Local fake only. No provider, account, payment, network or private study data.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');

// Exercise the actual Mac JS bridge. A pending lookup must never start a new
// model call after the user exits, even if another room has since opened.
async function macLookup(browser){
 const p=await browser.newPage({viewport:{width:1323,height:763}});
 p.setDefaultTimeout(3500);
 await p.route(/^https?:/,r=>r.abort());
 const raw=fs.readFileSync('Examples/课程.lumopack/courses/01.json','utf8');
 const errors=[];p.on('pageerror',err=>errors.push(err.message));
 await p.addInitScript(raw=>{
   window.calls=[];
   window.webkit={messageHandlers:{luma:{postMessage:async m=>{
     if(m.op==='load')return {items:[{id:'fixture',name:'01.json',ext:'json',raw}],quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
     if(m.op==='aiStatus')return {enabled:true,chatEnabled:true,chat:100000,chatUsed:0};
     if(m.op==='paperLookup'){
       calls.push(m.term);
       return new Promise(resolve=>{window.finishLookup=()=>resolve({url:'https://zh.wikipedia.org/?curid=1',excerpt:'模拟摘要'})});
     }
     if(m.op==='aiCall'){
       calls.push([m.type,JSON.parse(m.content).context]);
       return {items:[{subtype:'blank',stem:'模拟填空 ____',reference:'测试',reason:'模拟解析'}]};
     }
     return m.op==='save';
   }}}};
 },raw);
 await p.goto('file://'+path.resolve('Web/index.html'));
 await p.evaluate(()=>window.ready);
 const open=async()=>{
   await p.evaluate(()=>action('generatePaper'));
   await p.selectOption('.roomFields select',{index:1});
   await p.locator('.mixFields input').nth(1).fill('1');
 };
 const lookup=async()=>{
   await p.evaluate(()=>{window.finishLookup=null});
   await p.click('[data-fill=web]');
   await p.click('.roomConfirm [value=yes]');
   await p.waitForFunction(()=>typeof window.finishLookup==='function');
 };
 const finish=()=>p.evaluate(async()=>{window.finishLookup();await new Promise(requestAnimationFrame)});
 const subject=JSON.parse(raw).subject;
 await open();await lookup();
 await p.click('[data-room=exit]');await open();await finish();
 assert.deepEqual(await p.evaluate(()=>window.calls),[subject]);
 await lookup();await finish();await p.click('[data-room=preview]');
 assert.match(await p.locator('.roomBody').innerText(),/模拟填空/);
 assert.deepEqual(await p.evaluate(()=>window.calls),[subject,subject,['paperFill','模拟摘要']]);
 assert.deepEqual(errors,[]);await p.close();
 console.log('PASS Mac discarded lookup after exit and reopen, active lookup sent one model request');
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try{
  for(const width of [375,1323]){
   const page=await browser.newPage({viewport:{width,height:812}});page.setDefaultTimeout(2400);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
   await page.setContent('<!doctype html><html lang="zh"><body></body></html>');
   await page.addStyleTag({path:'Web/practice-room.css'});
   await page.addScriptTag({path:"Web/study-exchange.js"});await page.addScriptTag({path:"Web/atlas.js"});
   await page.addScriptTag({path:'Web/practice-room.js'});
   await page.evaluate(()=>{
     window.log=[];window.saved=[];
     window.openMock=()=>PracticeRoom.open({topics:[{subject:'物理',unit:'示例',id:'1',title:'速度',text:'本地讲义测试',items:[{source:'本机示例',options:['甲','乙'],stem:'已有题',key:1}]}],
       canSearch:true,save:async text=>saved.push(JSON.parse(text)),fillPaper:async args=>{
        log.push(args);
        const q=(n,url)=>({subtype:'blank',stem:'测试填空 '+n+' ____',reference:'示例答案',reason:'示例解释',url});
        if(log.length===1)throw Error('模拟服务中断');
        if(log.length===2)return {items:[q(1),q(1),{...q(3),reference:''},{...q(4),stem:'无填空'}]};
        if(log.length===3)return {items:[q(2,'https://example.org'),q(3,'https://zh.wikipedia.org/wiki/Test')]};
        return new Promise(accept=>{window.complete=()=>accept({items:[q(9)]})});
       }},'build');
     openMock();
   });
   const button=key=>page.locator('[data-room="'+key+'"]');
   const request=async (mode,choice='yes')=>{
     await page.locator('[data-fill="'+mode+'"]').click();
     assert.match(await page.locator('.roomConfirm').innerText(),/计费/);
     await page.locator('.roomConfirm [value="'+choice+'"]').click();
     await page.waitForSelector('.roomConfirm',{state:'detached'});
   };
   const qty=page.locator('.mixFields input').nth(1);
   await page.selectOption('.roomFields select','物理');await qty.fill('2');
   assert(await button('preview').isDisabled());
   await request('author','no');assert.equal(await page.evaluate(()=>log.length),0);
   await request('author');await page.getByText('模拟服务中断').waitFor();
   assert(await button('preview').isDisabled());
   await request('author');await page.getByText(/已补 1 题/).waitFor();
   assert(await button('preview').isDisabled());
   assert.match(await page.locator('#supply').innerText(),/还缺 1 题/);
   await request('web');await button('preview').click();
   assert.equal(await page.locator('article').count(),3);
   const preview=await page.locator('.roomBody').innerText();
   assert.match(preview,/已有题/);assert.match(preview,/测试填空 1/);assert.match(preview,/测试填空 3/);assert.doesNotMatch(preview,/示例答案|测试填空 2/);
   const log=await page.evaluate(()=>log);
   assert.deepEqual(log.map(r=>r.counts.blank),[2,2,1]);assert.equal(log[2].context,'');assert.match(log[1].context,/本地讲义测试/);
   assert.equal(await page.evaluate(()=>saved.length),0);
   await button('back').click();await qty.fill('10');await request('author');
   await page.waitForFunction(()=>typeof complete==='function');
   assert.equal(await page.evaluate(()=>log[3].counts.blank),4);
   await button('exit').click();await page.evaluate(()=>complete());await page.waitForTimeout(80);
   assert.equal(await page.locator('.practiceRoom').count(),0);assert.equal(await page.evaluate(()=>saved.length),0);
   assert.deepEqual(errors,[]);await page.close();
   console.log('PASS',width,'cancel, failure, retry, partial response, malformed and duplicate rejection, scope and URL, cap, discard late response');
  }
  await macLookup(browser);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
