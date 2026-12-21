'use strict';
// Drive the shipped settings and editor against a private in-memory file list.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const C=require('../Web/core');
const id=n=>n.toString(16).padStart(64,'0');
const row=(n,subject,title,body,extra={})=>({id:id(n),name:title,ext:'json',
 raw:JSON.stringify({version:1,subject,title,source:'测试讲义',sections:[{id:'s1',title,body:[body]}],questions:[],...extra})});
const items=[row(1,'物理','运动的描述','物理原文'),row(2,'化学','运动的描述','化学原文'),
 row(3,'物理','牛顿运动定律','惯性'),row(4,'物理','电磁感应','磁通量'),
 row(5,'物理','运动的描述','保留当前讲义',{editionOf:id(1),editionLevel:'扩展'}),
 row(6,'物理','曲线运动','平抛运动')];
const initial={...C.fresh(),current:id(5),shelf:{hidden:[id(4)],levels:{物理:'扩展'},editions:{[id(1)]:{扩展:id(5)}}}};
C.unit(initial,id(5)).stars=['s1'];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try{
 const p=await browser.newPage({viewport:{width:1190,height:733},timezoneId:'Asia/Shanghai'});
 p.setDefaultTimeout(5500);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(({items,initial})=>{
   window.calls=[];
   window.webkit={messageHandlers:{luma:{postMessage:async m=>{
     if(m.op==='load')return {items:JSON.parse(localStorage.items||'null')||items,state:JSON.parse(localStorage.state||'null')||initial,quietLaunch:true,vaults:{active:'local',entries:[{id:'local',name:'测试'}]}};
     if(m.op==='save'){localStorage.state=m.json;return true}
     if(m.op==='deleteCourse'){
       calls.push(m);
       if(window.mode==='error')throw Error('写入中断');
       if(window.mode!=='ok')return false;
       localStorage.items=JSON.stringify((JSON.parse(localStorage.items||'null')||items).filter(x=>!m.ids.includes(x.id)));
       return true;
     }
     if(m.op==='saveEdition'){
       const next={raw:m.raw,id:'f'.repeat(64),ext:'json'};
       localStorage.items=JSON.stringify([...(JSON.parse(localStorage.items||'null')||items),next]);return next.id
     }
     if(m.op==='examList')return [];
     if(m.op==='aiStatus')return {};
     return false;
   }}}};
 },{items,initial});
 await p.goto('file://'+path.resolve('Web/index.html'));
 const open=()=>p.evaluate(async()=>{await window.ready;Studio.manage('物理')});
 await open();
 const ui=p.locator('#studio');
 assert.equal(await ui.locator('li').count(),4);
 assert(!/基础|拔高|版本|未生成/.test(await ui.innerText()));
 await ui.locator('[data-do=edit]').first().click();
 assert.equal(await p.locator('#manuscript textarea').first().inputValue(),'保留当前讲义');
 assert.equal(await p.locator('#sourceEdition,[data-level]').count(),0);
 await p.click('[data-do=cancel]');
 if(process.argv[2])await p.locator('#panel').screenshot({path:path.join(process.argv[2],'mac-settings.png')});
 await p.selectOption('#studioSubject','化学');assert.equal(await ui.locator('li').count(),1);
 await p.selectOption('#studioSubject','物理');
 for(const mode of ['cancel','error','ok']){
   await p.evaluate(v=>{window.mode=v},mode);
   await ui.locator('[data-do=deleteSubject]').click();
   await p.waitForFunction(n=>calls.length===n,['cancel','error','ok'].indexOf(mode)+1);
   const info=await p.evaluate(()=>calls.at(-1));
   assert.equal(info.subject,'物理');assert.equal(info.hidden,1);assert.equal(info.units,4);
   assert.deepEqual(info.ids,[1,3,4,5,6].map(id));
   if(mode==='error'){
     await p.getByText('未完成操作').waitFor();
     assert((await p.locator('#panel').innerText()).includes('写入中断'));
     await p.getByText('知道了').click();await open();
   }
   if(mode!=='ok')assert.equal(await ui.locator('li').count(),4);
 }
 await p.waitForFunction(()=>books.length===1);
 assert.deepEqual(await p.evaluate(()=>[books[0].subject,st.current,st.shelf.hidden,st.units[Object.keys(st.units).find(k=>k.endsWith('5'))].stars]),['化学',id(2),[],['s1']]);
 await p.reload();await open();
 assert.equal(await p.inputValue('#studioSubject'),'化学');
 await ui.locator('[data-do=hide]').click();
 await ui.locator('[data-do=restore]').waitFor({state:'attached'});
 assert.equal(await p.inputValue('#studioSubject'),'化学');
 await p.evaluate(()=>window.mode='ok');
 await ui.locator('[data-do=deleteSubject]').click();
 await p.waitForFunction(()=>document.querySelector('#studio')?.innerText.includes('还没有课程'));
 assert.equal(await p.evaluate(()=>calls.at(-1).hidden),1);
 await p.reload();await open();
 assert.equal(await ui.locator('li').count(),0);
 const saved=await p.evaluate(async()=>{
   const unit={version:1,subject:'地理',title:'地图',source:'练习',sections:[{id:'a',title:'比例尺',body:['读图']}],questions:[]};
   const pack=Studio.parseBatch({items:[{id:'a'.repeat(64),ext:'json',raw:JSON.stringify({...unit,advancedSections:[{...unit.sections[0],body:['比例尺的换算']}]})}],errors:[]});
   if(pack.issues.length)throw Error(pack.issues.join());
   if('advancedSections' in pack.items[0])throw Error('second version retained');
   Studio.preview(pack.items);
   return document.querySelectorAll('#sourceEdition,[data-level]').length;
 });
 assert.equal(saved,0);await p.click('[data-do=accept]');
 await p.waitForFunction(()=>books.length===1 && books[0].subject==='地理');
 await p.reload();await open();assert.equal(await p.inputValue('#studioSubject'),'地理');
 assert.deepEqual(errors,[]);
 console.log('PASS current lecture, one editor, cancel, failed move, hidden units, prior files, same title, history, restart and final subject');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
