const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
 const p=await browser.newPage({viewport:{width:1120,height:710}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(3200);
 await p.goto(pathToFileURL(process.argv[2]).href);
 const quote='既数原子，又算两边总电荷';
 const line='书写离子方程式时，'+quote+'。';
 const link={id:'test',section:'s01',edition:'基础',kind:'trap',quote,note:'逐种比较原子个数，再把每一项的电荷数乘以系数后相加。'};
 const sample={id:'unit/s01',subject:'化学',unit:'电荷守恒',title:'离子方程式',body:[line,'把离子的电荷数和它前面的系数一起看。','再看溶液稀释。','稀释前后的 n 相同。'],links:[link]};
 await p.evaluate(t=>readerLesson(t,19),sample);
 assert.equal(await p.locator('.tipTarget').count(),1);
 assert.equal(await p.evaluate(()=>ReadingTips.describe({sources:'2022|示例|1|A\n2022|示例|2|A\n2023|模拟卷|3|A\n2024|示例|2|A'}).title),'重点 · 两年考过');
 assert.equal(await p.evaluate(()=>ReadingTips.describe({sources:'2022|示例|1|A\n2023|示例|1|A\n2024|示例|1|A'}).title),'重点 · 本地卷常考');
 const xy=()=>p.evaluate(()=>{const r=[...CSS.highlights.get('lesson-trap')][0].getClientRects()[0];return [r.x+5,r.y+6]});
 let recorder,cdp;
 if(process.argv[3]){
   recorder=await browser.newPage();
   await recorder.evaluate(()=>{
     const c=document.createElement('canvas');c.width=1120;c.height=710;
     const ctx=c.getContext('2d');window.draw=async data=>{const frame=new Image();frame.src='data:image/jpeg;base64,'+data;await frame.decode();ctx.drawImage(frame,0,0)};
     const bits=[],m=new MediaRecorder(c.captureStream(24),{mimeType:'video/mp4;codecs=avc1.42001f'});
     m.ondataavailable=e=>bits.push(e.data);
     window.finish=()=>new Promise(resolve=>{m.onstop=async()=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob(bits))};m.stop()});m.start();
   });
   cdp=await p.context().newCDPSession(p);
   cdp.on('Page.screencastFrame',async({data,sessionId})=>{await cdp.send('Page.screencastFrameAck',{sessionId});await recorder.evaluate(x=>draw(x),data)});
   await cdp.send('Page.startScreencast',{format:'jpeg',quality:95});
 }
 const wait=ms=>p.waitForTimeout(recorder?ms:Math.min(390,ms));
 await wait(1100);
 await p.mouse.move(...await xy());await wait(1700);
 assert.equal(await p.locator('.tipFloat strong').innerText(),'易混条件');
 await p.locator('.tipFloat').hover();await wait(600);
 assert.equal(await p.locator('.tipFloat').count(),1);
 await p.mouse.move(670,500);await wait(700);
 assert.equal(await p.locator('.tipFloat').count(),0);
 assert.equal(await p.evaluate(()=>{const s=getSelection(),r=new Range();r.selectNodeContents(document.querySelector('.labText'));s.removeAllRanges();s.addRange(r);return s.toString()}),line);
 await wait(760);await p.evaluate(()=>getSelection().removeAllRanges());
 await p.locator('.labLink').first().click();await wait(1450);
 await p.mouse.click(...await xy());await p.locator('.tipFloat').waitFor();
 await p.keyboard.press('Escape');assert.equal(await p.locator('.labDock').count(),1);
 await p.locator('.labClose').click();await wait(930);
 await p.locator('.tipTarget').focus();await p.locator('.tipFloat').waitFor();
 await p.keyboard.press('Escape');await wait(600);
 if(recorder){await cdp.send('Page.stopScreencast');fs.writeFileSync(process.argv[3],Buffer.from(await recorder.evaluate(()=>finish()),'base64'))}
 await p.evaluate(()=>ReadingTips.toggle(false));assert.equal(await p.locator('.tipTarget:visible').count(),0);
 await p.evaluate(()=>ReadingTips.toggle(true));await p.setViewportSize({width:390,height:740});await p.waitForTimeout(280);
 await p.mouse.click(...await xy());await p.locator('.tipFloat').waitFor();
 assert(await p.evaluate(()=>document.querySelector('.tipFloat').getBoundingClientRect().right<=innerWidth));
 assert.deepEqual(errors,[]);
 console.log('PASS hints, year deduplication, selection, leave, reading position, focus, Escape and narrow viewport');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

