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
  await page.waitForSelector('.face');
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
    await a.locator('#slider').press('End');
    assert.match(await a.innerText('#distance'),/12 m.*位移 0 m/);
    await click(a,'note');await a.fill('textarea','看终点 <script>');await click(a,'saveNote');
    await click(a,'next');await click(a,'answer:0');await click(a,'redo');await click(a,'review');
    await click(a,'retry:1:0');assert.equal(await a.locator('.feedback').count(),0);
    await click(a,'transfer');
    const download=a.waitForEvent('download');
    await click(a,'export');
    const state=JSON.parse(require('node:fs').readFileSync(await (await download).path()));
    assert.equal(state.books.length,4);assert.equal(state.books[1].answers[0],0);
    const p=await setup(browser,360);
    await select(p,'study.md','# 笔记\n## 文字\n我自己的记录');
    await click(p,'accept');
    await select(p,'transfer.json',JSON.stringify(state));await click(p,'cancel');
    assert.equal(await p.locator('h1').innerText(),'笔记');
    await select(p,'transfer.json',JSON.stringify(state));await click(p,'accept');
    await p.reload();await click(p,'stars');await click(p,'jump:1:0');await fit(p);
    assert.equal(await p.innerText('.note p'),'看终点 <script>');
    await p.evaluate(()=>document.querySelector("main").scrollTop=0);await p.screenshot({path:'.build/phone.png',fullPage:true});
    await click(p,'review');await click(p,'retry:1:0');await click(p,'answer:2');await fit(p);
    await click(p,'advance');await p.waitForSelector('.empty');
    const broken=structuredClone(state);broken.books[1].answers[0]=15;
    await select(p,'bad.json',JSON.stringify(broken));await p.waitForSelector('#error');
    await click(p,'catalog');assert.equal(await p.locator('.entry').count(),4);
    await click(p,'transfer');await click(p,'undo');await click(p,'accept');
    assert.equal(await p.innerText('h1'),'笔记');
    await click(p,'catalog');await click(p,'manage');await click(p,'remove:0');await click(p,'delete:0');
    await p.waitForSelector('.empty');
    assert.deepEqual(errors,[]);
    console.log('PASS import, motion, notes, retry, transfer, reload, validation, undo, remove, widths');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
