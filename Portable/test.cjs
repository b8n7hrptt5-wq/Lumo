// Run from the project root after python3 Portable/build.py.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const file=require('node:path').resolve('.build/portable/index.html');
const errors=[];
async function setup(browser,width){
  const page=await browser.newPage({viewport:{width,height:780},reducedMotion:'reduce'});
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,180))});
  await page.route('https://lumo.invalid/',r=>r.fulfill({path:file,contentType:'text/html; charset=utf-8'}));
  await page.goto('https://lumo.invalid/');
  await page.waitForSelector('.face:visible');
  return page;
}
const click=async(p,k)=>{await p.locator('[data-go="'+k+'"]:visible').first().click();await p.waitForFunction(()=>!writing)}
const fit=async p=>assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
const select=(p,name,json)=>p.setInputFiles('#files',{name,mimeType:'application/json',buffer:Buffer.from(json)});
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
  try{
    const a=await setup(browser,1180);
    await a.screenshot({path:'.build/home.png'});
    await click(a,'look');await click(a,'sample');await click(a,'star');
    await a.locator('.labLink').first().click();
  await a.locator('[data-distance="6"]').click();
  assert.match(await a.innerText('.model .result'),/12 m[\s\S]*位移.*= 0 m/);
  await a.locator('.labDoubt').click();await a.waitForSelector('.labDoubt:text("已存入")');
  await a.locator('.labDoubt').click();await a.locator('.labDoubt:enabled').waitFor();
  await a.locator('.labClose').click();
  await a.evaluate(()=>openRoom('notes'));
  await a.waitForFunction(()=>document.querySelector('.roomPicture')?.naturalWidth>0);
  assert.equal(await a.locator('.roomPicture').count(),1);
  await a.click('.practiceRoom summary');assert.match(await a.innerText('.practiceRoom details'),/12 m[\s\S]*位移.*= 0 m/);
  await a.screenshot({path:'.build/qa/room-lab.png'});
  await a.click('.practiceRoom [data-room^="forget:"]');await a.click('.roomConfirm [value=yes]');
  await a.waitForSelector('.roomPicture',{state:'detached'});await a.click('[data-room=exit]');
  console.log('PASS lab readings, saved frame, deduplication and removal');
    await click(a,'note');await a.fill('textarea','看终点 <script>');await click(a,'saveNote');
    await click(a,'next');await click(a,'answer:0');await click(a,'redo');await click(a,'review');
    await click(a,'retry:1:0');assert.equal(await a.locator('.feedback').count(),0);
    await click(a,'transfer');
    await a.evaluate(()=>db.privatePreferences={text:"只在本机",enabled:true});
    const download=a.waitForEvent('download');
    await a.locator('summary').click();await click(a,'export');
    const state=JSON.parse(require('node:fs').readFileSync(await (await download).path()));
    assert(!JSON.stringify(state).includes("只在本机"));assert(!("privatePreferences" in state));
    assert.equal(state.books.length,4);assert.equal(state.books[1].answers[0],0);
    const p=await setup(browser,360);
    await select(p,'study.md','# 笔记\n## 文字\n我自己的记录');
    await click(p,'accept');
    await select(p,'transfer.json',JSON.stringify(state));await click(p,'cancel');
    assert.equal(await p.evaluate(()=>current().course.title),'笔记');
    await select(p,'transfer.json',JSON.stringify(state));await click(p,'accept');
    await p.reload();await click(p,'catalog');await click(p,'stars');await click(p,'jump:1:0');await fit(p);
    assert.equal(await p.innerText('.note p'),'看终点 <script>');
    await p.evaluate(()=>document.querySelector("main").scrollTop=0);await p.screenshot({path:'.build/phone.png',fullPage:true});
    await click(p,'catalog');await click(p,'review');await click(p,'retry:1:0');await click(p,'answer:2');await fit(p);
    await click(p,'advance');await p.waitForSelector('.empty');
    const broken=structuredClone(state);broken.books[1].answers[0]=15;
    await select(p,'bad.json',JSON.stringify(broken));await p.waitForSelector('#error');
    await click(p,'catalog');assert.equal(await p.locator('.entry').count(),4);
    await click(p,'catalog');await click(p,'transfer');await p.locator('summary').click();await click(p,'undo');await click(p,'accept');
    assert.equal(await p.evaluate(()=>current().course.title),'笔记');
    await click(p,'catalog');await click(p,'manage');await click(p,'remove:0');await click(p,'delete:0');
    await p.waitForSelector('.empty');
    assert.deepEqual(errors,[]);
    console.log('PASS import, motion, notes, retry, transfer, reload, validation, undo, remove, widths');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
