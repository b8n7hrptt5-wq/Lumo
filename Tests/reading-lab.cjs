const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
 const p=await browser.newPage({viewport:{width:1100,height:800}});
 p.setDefaultTimeout(3500);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{window.webkit={messageHandlers:{studyLab:{postMessage:m=>{if(m.op==='remember')window.savedLabSize=m;if(m.op==='open')return {format:'html'};if(m.op==='position')window.placement=m}}}}});
 await p.goto(pathToFileURL(process.argv[2]).href);
 let i=0;
 const show=async(subject,raw,lab=true)=>{
  const t={id:'a/'+(++i),subject,unit:'观察',title:'示意',body:[raw,...Array.from({length:40},(_,n)=>n+' 阅读、思考、操作模型。'.repeat(8))]};
  await p.evaluate(t=>readerLesson(t,19),t);
  if(lab)await p.locator('.labLink').first().click();
  return t;
 };
 const output=()=>p.innerText('.labDock output');
 const adjust=async(name,n)=>p.locator('[name='+name+']').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'))},n);
 const t=await show('物理','x = v₀t + ½at²');
 assert.match(await output(),/12 m.*9 m.*21 m/s);
 await adjust('a',0);assert.match(await output(),/0 m.*12 m/s);
 await p.selectOption('.labSelect','signed');assert.match(await output(),/负面积/);
 await p.selectOption('.labSelect','area');assert.match(await output(),/0 m.*12 m/s);
 await p.click('.labReset');assert.match(await output(),/21 m/);
 await p.click('.labPlay');assert.match(await output(),/32 m/);
 await p.click('.labPlay');assert.match(await p.innerText('.labPlay'),/演示/);
 await p.click('.labReset');assert.match(await output(),/21 m/);
 const spot=()=>p.evaluate(()=>{const s=ReadingLab.spot();return [s.node.startContainer?.parentElement?.dataset.block||s.node.dataset.block,s.offset]});
 await p.evaluate(()=>document.querySelector('main').scrollTop=1440);
 await p.waitForTimeout(90);const old=await spot();
 await p.locator('.labHandle').press('ArrowRight');assert(await p.evaluate(()=>window.savedLabSize.ratio<.44));assert.equal((await spot())[0],old[0]);
 await p.click('.labExpand');await p.keyboard.press('Escape');assert.equal(await p.locator('.labDock').count(),1);
 await p.keyboard.press('Escape');assert.equal(await p.locator('.labDock').count(),0);
 assert.equal((await spot())[0],old[0]);
 await p.setViewportSize({width:375,height:720});
 await p.click('.labLink');assert.equal(await p.locator('.sheetLab').count(),1);
 for(const width of [320,402]){
   await p.setViewportSize({width,height:620});
   await p.evaluate(t=>readerLesson(t,26),t);
   await p.getByRole('button',{name:'放大模型'}).click();
   const split=p.getByRole('button',{name:'上下分屏'}),close=p.getByRole('button',{name:'关闭模型'});
   const a=await split.boundingBox(),b=await close.boundingBox();
   assert(a.width===44&&a.height===44&&b.width===44&&b.height===44&&a.y===b.y&&a.x+44<=b.x&&b.x+44<=width);
   assert.equal(await p.locator('.labWindow').innerText(),'');
   assert.equal(await p.locator('.labExpand path:visible').count(),1);
   assert.equal(await p.locator('.labClose path:visible').count(),1);
   await split.click();assert.equal(await p.locator('.sheetLab:not(.labFull)').count(),1);
 }
 await p.locator('.labClose').click();
 assert.equal(await p.locator('.labDock').count(),0);
 await p.click('.labLink');
 assert.equal(await p.locator('.sheetLab').count(),1);
 await p.setViewportSize({width:1240,height:680});await p.waitForTimeout(80);
 assert.equal(await p.locator('.sheetLab').count(),0);
 await show('物理','从 O 竖直向下画重力 OB。');
 assert.match(await output(),/25 N.*43.30 N.*50 N/s);
 await p.locator('.labChoice button').last().click();await adjust('angle',0);
 assert.match(await output(),/sin θ\s+0 N/);
 await p.evaluate(()=>document.querySelector('main').scrollTop=1400);
 await p.locator('.labHead button').first().click();
 assert(await p.evaluate(()=>document.querySelector('main').scrollTop<180));
 await show('化学','稀释前后的 n 相同。');assert.match(await output(),/0.2 mol\/L/);
 await adjust('take',100);assert.match(await output(),/0.4 mol\/L/);
 await show('生物','减数第一次分裂时同源染色体分开。');
 await adjust('step',4);assert.match(await output(),/姐妹染色单体分离/);
 await p.setViewportSize({width:402,height:600});
 const motion={id:'motion/s02',subject:'物理',unit:'运动',title:'时间 位移',model:'motion',body:['时刻对应时间轴上的点。'],table:[['时刻','秒']],after:['位移描述位置的变化，路程是轨迹的长度。','接下来讨论矢量。']};
 await p.evaluate(t=>readerLesson(t,19),motion);
 assert.equal(await p.locator('main header button').count(),0);
 assert.equal(await p.locator('[data-block="a-s02-0"] + .labLink').count(),1);
 await p.locator('.labLink').click();
 await p.locator('[data-distance="6"]').click();
 await p.locator('[data-walk]').click();await p.waitForTimeout(160);
 await p.locator('[data-walk]').click();
 const x=await p.locator('.point').getAttribute('cx');
 assert(+x>=120&&+x<360);await p.waitForTimeout(100);
 assert.equal(await p.locator('.point').getAttribute('cx'),x);
 await p.locator('[data-distance="2"]').click();
 assert.match(await p.innerText('.model'),/6 [+] 2 = 8 m/);
 await p.locator('.labExpand').click();
 if(process.env.LUMO_LAB_SCREENSHOT)await p.screenshot({path:process.env.LUMO_LAB_SCREENSHOT});
 await p.locator('.labClose').click();
 const combo={id:'combined/b',subject:'物理',unit:'运动',title:'实验',body:['力在斜面上的分量','同一句','其他段','同一句'],after:['阅读下面的图。'],labs:[{modelID:'a',caption:'分解力'},{modelID:'b',caption:'比较'},{modelID:'c',caption:'无关联的其他模型'}],links:[{section:'b',edition:'基础',block:'b-b-3',quote:'同一句',label:'比较',model:'b'},{section:'b',edition:'基础',block:'b-b-0',quote:'斜面',label:'分解力',model:'a'}]};
 await p.evaluate(t=>readerLesson(t,19),combo);
 assert.equal(await p.locator('main header button').count(),0);
 assert.match(await p.innerText('[data-block="b-b-0"] + .labLink'),/分解力/);
 assert.match(await p.innerText('[data-block="b-b-3"] + .labLink'),/比较/);
 assert.match(await p.innerText('main > :last-child'),/无关联的其他模型/);
 for(const width of [390,1100]){
   await p.setViewportSize({width,height:720});
   await p.evaluate(async t=>{
     await readerLesson(t,19);
     for(let i=0;i<4;i++){
       document.querySelector('[data-block="b-b-3"] + .labLink').click();
       document.querySelector('.labClose').click();
     }
     window.placement=null;
     document.querySelector('[data-block="b-b-3"] + .labLink').click();
   },combo);
   const result=await p.evaluate(async()=>{
     const panel=document.querySelector('.labDock');
     const opening=panel.getAnimations().find(a=>a.effect.getTiming().duration===285);
     const initial=window.placement;
     if(opening)await opening.finished;
     const b=document.querySelector('.labExternal').getBoundingClientRect();
     return [!!opening,Math.abs(initial.x-b.left)<1,Math.abs(initial.y-b.top)<1,document.querySelectorAll('.labRetiring,.labDock').length];
   });
   assert.deepEqual(result,[true,true,true,1]);
   await p.locator('.labClose').click();
 }
 await show('语文','没有模型的旧课',false);assert.equal(await p.locator('.labDock,.labLink').count(),0);
 assert(await p.evaluate(()=>{
   const rows=[{raw:'前句 公式 后句',block:'s1'}],a={quote:'公式',before:'前句 ',after:' 后句',block:'s1'};
   return !!ReadingLab.identify(rows,a)&&!ReadingLab.identify([...rows,...rows],a)&&!ReadingLab.identify(rows,{...a,block:'s2'})&&!ReadingLab.identify(rows,{...a,before:'改动'});
 }));
 await p.evaluate(async()=>{
   const el=document.querySelector('main p'),trigger=document.querySelector('main button');
   const list=()=>({items:[{section:'A',id:'slow',title:'离线资源'}]});
   await ReadingLab.mount(document.querySelector('main'),[{id:'A',subject:'物理',title:'位置',rows:[{raw:'x = v₀t + ½at²',block:'p',el}],trigger}],{list,load:()=>new Promise((_,reject)=>setTimeout(()=>reject(Error('离线')),160))});
   document.querySelector('.labLink').click()
 });
 await p.selectOption('.labSelect','slow');await p.selectOption('.labSelect','area');await p.waitForTimeout(240);
 assert.match(await output(),/21 m/);
 await p.selectOption('.labSelect','slow');await p.waitForTimeout(240);
 assert.match(await p.innerText('.labStage'),/离线.*重试/s);
 assert.deepEqual(errors,[]);
 console.log('PASS area, signed, slider state, resize, Escape, position, phone, rotation, slope, dilution, division, old lessons, ambiguous links, offline and races');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
