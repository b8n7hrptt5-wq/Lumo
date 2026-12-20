// The workflow runs against the actual WebView2 window. Android uses a debug-only WebView socket.
const {chromium}=require('playwright');
const {spawn,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const win=process.platform==='win32',port=win?9331:9332;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function attach(){
 for(let i=0;i<70;i++){
   try{const endpoint='http://'+(i%2?'[::1]':'127.0.0.1')+':'+port;const tabs=await fetch(endpoint+'/json/list').then(r=>r.json());
     if(i%2===0)console.log(tabs.map(t=>[t.type,t.url.slice(0,90)]));if(tabs.some(t=>t.type==='page'&&t.url.startsWith('https://lumo.invalid')))return await chromium.connectOverCDP(endpoint,{timeout:6000});
   }catch(e){if(i<4||i%11===0)console.log(e.message,e.cause?.code)}
   await sleep(600);
 }
 if(win) console.log(execFileSync('powershell.exe',['-Command','Get-Process Lumo,msedgewebview2 -ErrorAction SilentlyContinue | Select-Object ProcessName,MainWindowTitle | Out-String']).toString());throw Error('No running Lumo webview');
}
async function check(){
 let app,browser,android,p;
 const output=path.resolve('.build/portable/windows-export.json');
 try{
  if(win){
   const pathWV='C:/Program Files (x86)/Microsoft/EdgeWebView/Application';
   if(!fs.existsSync(pathWV))execFileSync('powershell.exe',['-NoProfile','-Command', "Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile wv.exe; Start-Process .\\wv.exe -ArgumentList '/silent /install' -Wait"]);
   console.log('WebView2 versions',fs.readdirSync(pathWV));
   if(process.env.GITHUB_ACTIONS!=='true')throw Error('Use a clean GitHub runner to isolate test data');
   const project='Portable/Windows/Program.cs',orig=fs.readFileSync(project,'utf8');
   try{
    fs.writeFileSync(project,orig.replace('CreateAsync(null, dir)','CreateAsync(null, dir + "-test", new CoreWebView2EnvironmentOptions("--remote-debugging-port=9331"))').replace('AreDevToolsEnabled = false','AreDevToolsEnabled = true'));
    execFileSync('dotnet',['publish','Portable/Windows/Lumo.csproj','-c','Release','--no-restore','-o','.build/testwin'],{stdio:'inherit'});
   }finally{fs.writeFileSync(project,orig)}
   app=spawn(path.resolve('.build/testwin/Lumo.exe'));
  app.on('exit',code=>console.log('EXE exited',code));
  }
  if(!win){
   android=(await require("playwright")._android.devices()).find(d=>d.serial()===process.env.ANDROID_SERIAL);
   if(!android)throw Error("Test emulator not found");
   p=await android.webViews().find(x=>x.pkg()==="study.lumo.relay").page();
  }else{
  browser=await attach();
  for(let i=0;!p&&i<30;i++){
   const pages=browser.contexts().flatMap(c=>c.pages());
   if(i%6===0)console.log('CDP',pages.map(t=>t.url().slice(0,70)));
   p=pages.find(t=>t.url().startsWith('https://lumo.invalid'));
   if(!p)await sleep(300);
  }
  assert(p,'Lumo window did not become available');
  }
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(win?8000:35000);
  const go=async k=>{await p.locator('[data-go="'+k+'"]:visible').first().click();await p.waitForFunction(()=>!writing)};
  const select=(name,json)=>p.setInputFiles('#files',{name,mimeType:'application/json',buffer:Buffer.from(json)});
  await p.waitForSelector('.face:visible');await go('look');await go('sample');await go('star');
  await p.locator('.labLink').first().click();
  await p.locator('[data-distance="6"]').click();
  assert.match(await p.innerText('.model .result'),/12 m[\s\S]*位移.*= 0 m/);
  await p.locator('.labClose').click();
  await go('note');await p.fill('textarea','终点 <script>');await go('saveNote');
  await go('next');await go('answer:0');await go('redo');await go('review');
  await go('retry:1:0');assert.equal(await p.locator('.feedback').count(),0);
  await go('catalog');await go('transfer');
  console.log('PASS outfit, sample, motion, bookmark, note, wrong answer and uncommitted retry');
  const saved=await p.evaluate(()=>JSON.stringify(db));
  if(win){
    await p.locator('summary').click();await go('export');await sleep(1300);
    execFileSync('powershell.exe',['-NoProfile','-Command',"$w=New-Object -ComObject WScript.Shell; $w.SendKeys('^a'); Start-Sleep -Milliseconds 100; $w.SendKeys('"+output+"'); Start-Sleep -Milliseconds 200; $w.SendKeys('{ENTER}')"]);
    for(let i=0;i<25&&!fs.existsSync(output);i++)await sleep(300);
    assert.deepEqual(JSON.parse(fs.readFileSync(output,'utf8')),JSON.parse(saved));
    console.log('PASS native save dialog and actual exported JSON');
    await go('import');await sleep(1500);
    execFileSync('powershell.exe',['-NoProfile','-Command',"$w=New-Object -ComObject WScript.Shell; $w.SendKeys('^a'); Start-Sleep -Milliseconds 100; $w.SendKeys('"+output+"'); Start-Sleep -Milliseconds 200; $w.SendKeys('{ENTER}')"]);
    await go('cancel');
    await p.reload();await p.waitForSelector('.schedule');assert.deepEqual(await p.evaluate(()=>db),JSON.parse(saved));
    console.log('PASS native file picker and reloading state');
  }
  await go('catalog');await go('manage');await go('remove:1');await go('delete:1');
  await select('state.json',saved);await go('cancel');assert.equal(await p.locator('.entry').count(),3);
  await select('state.json',saved);await go('accept');await go('catalog');await go('stars');await go('jump:1:0');
  assert.equal(await p.innerText('.note p'),'终点 <script>');
  await go('catalog');await go('review');await go('retry:1:0');await go('answer:2');await go('advance');await p.waitForSelector('.empty');
  await select('bad.json','{"format":"lumo-relay"}');await p.waitForSelector('#error');
  await go('catalog');await go('transfer');await p.locator('summary').click();await go('undo');await go('accept');await go('catalog');assert.equal(await p.locator('.entry').count(),3);
  console.log('PASS restore, validation, retry, cancel, remove, undo');
  const c={version:1,title:'Demo',subject:'Test',source:'Test',sections:[{id:'a',title:'First',body:['$x_1$']},{id:'b',title:'Second',body:['Step 2']}],questions:[{id:'w',kind:'written',source:'Test',section:'b',stem:'Written'}]};
  c.advancedSections=c.sections.map(s=>({...s,body:['Deepen '+s.title,'Compare a different case.']}));
  await select('example.jsonl',JSON.stringify(c));await go('accept');await go('read');
  await p.waitForSelector('math');await go('level');assert.match(await p.innerText('article'),/Deepen First/);await go('level');await go('next');await go('prev');await go('next');await go('next');
  await go('answer');await p.fill('textarea','Short answer');await go('answer');await p.waitForSelector('.feedback');
  await go('advance');await select('read.md','# 课程\n## 小节\n文字');await go('accept');
  await select('test.txt','阅读材料');await go('accept');await go('catalog');
  assert.equal(await p.locator('.entry').count(),6);assert.deepEqual(errors,[]);
  await p.locator('.chapter summary').nth(1).click();await go('jump:1:0');await go('star');assert.equal(await p.getAttribute('[data-go=star]', 'aria-pressed'),'true');await go('star');await go('catalog');await go('stars');await p.waitForSelector('.empty');await go('home');
  await select('existing.json',JSON.stringify(c));await p.waitForSelector('#error');
  await select('new.json',JSON.stringify({...c,title:'Different'}));await go('accept');
  await p.setInputFiles('#files',['one','two'].map(name=>({name:name+'.txt',mimeType:'text/plain',buffer:Buffer.from(name+' paragraph.')})));
  await go('accept');await go('catalog');assert.equal(await p.locator('.entry').count(),9);
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
  console.log('PASS course level, unfavorite, duplicate, JSON, batch, width');
  console.log('PASS JSONL, formula, navigation, written response, Markdown, TXT');
 }finally{if(android)await android.close();if(browser)await browser.close();if(app)app.kill()}
}
check().catch(e=>{console.error(e);process.exitCode=1});
