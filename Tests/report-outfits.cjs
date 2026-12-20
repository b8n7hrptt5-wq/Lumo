'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:760,height:680},reducedMotion:'reduce'});
  const web=process.env.LUMO_WEB||'Web';
  await p.setContent('<section class="portraitShow"></section>');
  await p.addStyleTag({path:path.join(web,'portrait-library.css')});
  for(const js of ['character','keepsakes','portrait-library'])await p.addScriptTag({path:path.join(web,js+'.js')});
  const count=await p.evaluate(()=>{
   const s=document.querySelector('section');
   let n=0;
   for(let i=1;i<costumes.length;i++){
    LumoPoses.mount(s,i);
    const target=i===2?'.wornGlasses':'.accessory';
    const layer=s.querySelector(target),art=layer.innerHTML,menu=s.querySelector('select');
    if(!art||!layer.getBBox().width||getComputedStyle(layer).display==='none')throw Error(costumes[i][0]);
    for(const option of menu.options){
     menu.value=option.value;
     menu.dispatchEvent(new Event('change'));
     for(const button of s.querySelectorAll('[data-pose]')){
      button.click();
      if(!layer.isConnected||art!==layer.innerHTML||button.getAttribute('aria-pressed')!=='true')throw Error(costumes[i][0]+' '+button.innerText);
      n++;
     }
    }
   }
   return n;
  });
  assert.equal(count,34*200);
  console.log('PASS Mac 34 accessories retained through 200 selections each');
  if(process.env.LUMO_WARDROBE_SHOT){
   await p.evaluate(()=>{
    document.body.style='margin:auto;display:grid;grid-template-columns:repeat(4,1fr);font:15px system-ui;color:#32353c;padding:10px';
    document.body.replaceChildren();
    [3,2,1,4,5,6,7,8,15,18,21,24,26,30,31,34].forEach((look,i)=>{
      const section=document.createElement('section');
      section.className='portraitShow';
      document.body.append(section);
      LumoPoses.mount(section,look);
      const f=section.querySelector('.bear');
      LumoPoses.play(f,[7,1,10,20,35,44,53,67,79,87,103,132,141,166,181,199][i],true);
      f.style='width:130px;max-width:none;margin:6px auto 0';
      section.replaceChildren(f,document.createTextNode(costumes[look][0]+' · '+f.getAttribute('aria-label')));
    });
   });
   await p.screenshot({path:process.env.LUMO_WARDROBE_SHOT,fullPage:true});
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

