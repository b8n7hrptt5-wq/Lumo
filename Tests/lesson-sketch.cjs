const {chromium}=require('playwright'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
   const p=await browser.newPage({viewport:{width:390,height:710}});
   p.setDefaultTimeout(4000);
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>{
     window.calls=[];window.state='[]';
     window.webkit={messageHandlers:{studyLab:{postMessage:m=>{
       if(m.op==='sceneRead')return state;
       if(m.op==='sceneSave'){window.state=m.raw;return true}
       if(m.op==='sketch'){
         calls.push(m);
         return JSON.stringify({title:'往右移动',steps:[40,180,310].map(x=>({note:'位置 '+x,draw:[['ball',x,100,10,0,'blue','物体']]}))});
       }
     }}}};
   });
   await p.goto(pathToFileURL(process.argv[2]).href);
   const t={subject:'物理',id:'one/s1',unit:'运动',title:'位置',body:['第一段。','物体向右移动。','末段。'],sketch:true};
   await p.evaluate(t=>readerLesson(t,19),t);
   await p.click('.sketchMake');await p.selectOption('.labBody select','1');
   await p.fill('.sketchFocus','向右');
   assert.equal(await p.evaluate(()=>calls.length),0);
   await p.click('.labSave');
   await p.waitForSelector('.sketchCanvas circle');
   assert.equal(await p.evaluate(()=>calls[0].passage),t.body[1]);
   assert.equal(await p.locator('[data-block="b-s1-1"] + .labLink').count(),1);
   await p.getByText('下一步',{exact:true}).click();
   assert.equal(await p.locator('.sketchCanvas circle').getAttribute('cx'),'180');
   await p.getByText('复位',{exact:true}).click();
   assert.equal(await p.locator('.sketchCanvas circle').getAttribute('cx'),'40');
   await p.click('.labClose');await p.click('.labLink');
   await p.evaluate(t=>readerLesson({...t,id:'one/s2'},19),t);
   assert.equal(await p.locator('.labLink').count(),0);
   await p.emulateMedia({reducedMotion:'reduce'});
   await p.evaluate(t=>readerLesson(t,19),t);await p.click('.labLink');
   assert.equal(await p.evaluate(()=>calls.length),1);
   assert.equal(await p.locator('.labDock').evaluate(el=>el.getAnimations().length),0);
   assert(await p.evaluate(()=>{const a=JSON.parse(state)[0].animation;a.steps[0].draw[0][0]='script';try{LessonSketch.parse(a)}catch{return true}}));
   await p.getByText('移除这段动画').click();await p.getByText('确认移除').click();
   await p.waitForSelector('.labDock',{state:'detached'});
   assert.equal(await p.evaluate(()=>state),'[]');assert.deepEqual(errors,[]);
   console.log('PASS paragraph choice, explicit generation, local bridge mock, interpolation controls, reopen, reduced motion, reject code, removal');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
