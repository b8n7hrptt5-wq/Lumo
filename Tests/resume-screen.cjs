// Headless, local-only test of the reader, with an isolated library and fake midnight.
const {chromium}=require('playwright'), assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try{
   const p=await browser.newPage({viewport:{width:1060,height:700}}),errors=[];
   p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000);
   const data=['运动的描述','匀变速直线运动的研究'].map((title,i)=>({
     id:'reader'+i,ext:'json',name:title,raw:JSON.stringify({
       version:1,subject:'物理',title:'第'+(i+1)+'章 '+title,source:'界面测试',
       sections:(i?['自由落体运动']:['质点与参考系','时间与位移','速度','加速度']).map((title,j)=>({
         id:'s'+j,title,body:['请先读完这一节，再试着用自己的话解释。','读到这一页，可以随时暂停。','翻到后面的内容不会改变完成记录。']
       })),
       questions:i?[]:[0,0,2].map((n,j)=>({id:'q'+j,section:'s'+n,source:'练习测试',evidence:'讲义',stem:'第 '+(j+1)+' 道练习',key:0,options:['甲','乙'],reason:'说明',detail:'详细说明',hint:'提示'}))
     })
   }));
   await p.addInitScript(items=>{
     window.checkClock=540;
     window.webkit={messageHandlers:{luma:{postMessage:async m=>{
       if(m.op==='load')return {items,state:JSON.parse(localStorage.test||'null'),quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
       if(m.op==='save'){if(window.fail)throw Error('模拟保存失败');localStorage.test=m.json;return true}
       if(m.op==='examList')return [];return false;
     }}}};
   },data);
   await p.goto('file://'+path.resolve('Web/index.html'));await p.evaluate(()=>window.ready);
   const open=async()=>p.evaluate(()=>{Today.launch();return [book.id,st.route]});
   const press=async key=>p.locator('[data-act="'+key+'"]').first().click();
   const mark=async i=>press('markSection:s'+i);
   const which=()=>p.evaluate(()=>Core.nextSection(book,u)?.id||'done');
   const answer=async i=>{
     await p.click('#q-q'+i+' [data-value="0"]');
     await p.click('#q-q'+i+' [data-ans=submit]');
   };
   const rollover=async()=>{
     await p.evaluate(async()=>{
       switchTo(books[1].id,'book');await window.flush();
       const state=JSON.parse(localStorage.test);
       state.day='2020-02-29';if(state.plan)state.plan.day=state.day;
       localStorage.test=JSON.stringify(state);
     });
     await p.reload();await p.evaluate(()=>window.ready);return open();
   };
   assert.deepEqual(await open(),['reader0','book']);
   await mark(3);assert.equal(await which(),'s0');
   await press('practiceSection:s0');await answer(0);assert.equal(await which(),'s0');
   await answer(1);assert.equal(await which(),'s1');
   await press('leaveQuiz');
   await p.evaluate(()=>window.fail=true);await mark(1);
   await p.waitForFunction(()=>!document.querySelector('#s-s1 .sectionMark')?.disabled);
   assert.equal(await which(),'s1');
   await p.evaluate(()=>window.fail=false);await mark(1);
   assert.equal(await which(),'s2');
   assert.deepEqual(await rollover(),['reader0','book']);
   assert.equal(await which(),'s2');
   await p.waitForTimeout(400);
   assert(await p.locator('#s-s2').evaluate(e=>e.getBoundingClientRect().top<innerHeight&&e.getBoundingClientRect().bottom>0));
   fs.mkdirSync('.build/qa',{recursive:true});
   await p.screenshot({path:'.build/qa/resume-speed.png'});
   await press('practiceSection:s2');await p.click('#q-q2 [data-ans=skip]');
   await press('complete');assert.equal(await which(),'s2');
   await press('section:s2');await mark(2);
   assert.equal(await which(),'done');
   assert.deepEqual(await rollover(),['reader1','book']);
   assert.equal(await which(),'s0');
   await press('end');assert.equal(await which(),'s0');
   await press('section:s0');
   await p.evaluate(()=>window.fail=true);await mark(0);
   await p.waitForFunction(()=>!document.querySelector('#s-s0 .sectionMark')?.disabled);
   assert.equal(await which(),'s0');
   assert.equal(await p.evaluate(()=>!!u.completed),false);
   await p.evaluate(()=>window.fail=false);await mark(0);
   assert.equal(await which(),'done');
   assert.deepEqual(errors,[]);
   console.log('PASS submitted, skipped, last-first, manual, reload, rollback, midnight, no questions and chapter advance');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
