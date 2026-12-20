'use strict';
// Run from Lumo-Public with Playwright and CHROME. Set LUMO_POSE_SHOTS to
// an output directory for an optional contact sheet of the actual renders.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const out=process.env.LUMO_POSE_SHOTS;
const art='.portraitShow svg.bear';
const variants=200;

// Compare the rendered artwork only, excluding labels, controls and timing.
// Report the closest pair of ink masks for human review. Different pixels
// cannot establish that two actions have different meanings.
async function compare(p,frames,width){
 const result=await p.evaluate(async ({frames,sheet})=>{
   const c=document.createElement('canvas'),d=c.getContext('2d',{willReadFrequently:true});
   const grid=document.createElement('canvas'),g=grid.getContext('2d');
   if(sheet){grid.width=1400;grid.height=3200;g.fillStyle='white';g.fillRect(0,0,grid.width,grid.height)}
   const masks=[],near=[];
   for(const {png,id,label} of frames){
     const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();
     if(!id){c.width=im.width;c.height=im.height}
     if(im.width!==c.width||im.height!==c.height)throw Error('Inconsistent crop at '+id);
     d.drawImage(im,0,0);
     if(sheet){
       const x=id%10*140,y=Math.floor(id/10)*160;
       g.drawImage(im,x,y,140,140);g.fillStyle='#15171c';g.font='13px sans-serif';
       g.textAlign='center';g.fillText(id+' '+label,x+70,y+150,138);
     }
     const rgba=d.getImageData(0,0,c.width,c.height).data;
     const mask=new Uint8Array(rgba.length/4),ink=[];
     for(let i=0;i<mask.length;i++){
       if((rgba[i*4]+2*rgba[i*4+1]+rgba[i*4+2])/4<200){mask[i]=1;ink.push(i)}
     }
     if(ink.length<40)throw Error('Empty preview '+id);
     for(const prev of masks){
       let common=0;
       for(const i of ink)common+=prev.mask[i];
       const delta=ink.length+prev.count-2*common;
       near.push({a:prev.id,b:id,delta});
     }
     masks.push({id,mask,count:ink.length});
   }
   near.sort((a,b)=>a.delta-b.delta);
   return {closest:near.slice(0,5),duplicates:near.filter(x=>x.delta===0),sheet:sheet?grid.toDataURL().split(',')[1]:null};
 },{frames,sheet:!!out});
 if(out)fs.writeFileSync(path.join(out,'poses-'+width+'.png'),Buffer.from(result.sheet,'base64'));
 console.log(width,'closest static pairs',result.closest);
 assert.deepEqual(result.duplicates,[],'identical dark-pixel masks');
}

async function verify(browser,width){
 const p=await browser.newPage({viewport:{width,height:812},reducedMotion:'reduce',hasTouch:width===320});
 p.setDefaultTimeout(3000);
 const errors=[];
 p.on('pageerror',err=>errors.push(err.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await p.route('**/*',r=>r.abort());
 await p.setContent('<!doctype html><html lang="zh"><body><section class="portraitShow"></section></body></html>');
 await p.addScriptTag({path:'Web/character.js'});
 await p.addScriptTag({path:'Web/portrait-library.js'});
 await p.addStyleTag({path:'Web/portrait-library.css'});
 await p.evaluate(()=>LumoPoses.mount(document.querySelector('.portraitShow'),0));
 const menu=p.locator('.portraitShow select'),stage=p.locator(art);
 assert.equal(await menu.locator('option').count(),10);
 const frames=[],labels=[];
 for(let group=0;group<10;group++){
   await menu.selectOption({index:group});
   const buttons=p.locator('.portraitShow [data-pose]');
   assert.equal(await buttons.count(),20);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow at '+width);
   if(out&&group===0)await p.screenshot({path:path.join(out,'preview-'+width+'.png'),fullPage:true});
   for(let id=20*group;id<20*(group+1);id++){
     const b=p.locator('[data-pose="'+id+'"]'),label=(await b.innerText()).trim();
     assert(label,'missing name at '+id);labels.push(label);
     if(width===320)await b.tap();else await b.click();
     assert.equal(await b.getAttribute('aria-pressed'),'true','control not selected '+id);
     assert.equal(await stage.getAttribute('aria-label'),label,'wrong pose rendered '+id);
     assert.equal(await stage.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.playState==='running').length),0,'unexpected motion at '+id);
     assert(await stage.isVisible(),'missing preview '+id);
     const box=await stage.boundingBox();
     assert(box.width>64&&box.height>64&&box.x>=0&&box.x+box.width<=width+1,'preview too small or clipped at '+id);
     const png=await stage.screenshot({type:'png'});
     frames.push({id,label,png:png.toString('base64')});
   }
 }
 assert.equal(frames.length,variants);
 assert.equal(new Set(labels).size,variants);
 assert.deepEqual(errors,[]);
 console.log(width,'visible controls',labels.length,'unique names',new Set(labels).size);
 await compare(p,frames,width);

 // Interrupt each action before it could finish normally, including a
 // change of theme. Retain Animation references to catch detached players.
 await p.emulateMedia({reducedMotion:'no-preference'});
 const playback=await p.evaluate(art=>{
   const menu=document.querySelector('.portraitShow select');
   const running=()=>document.querySelector(art).getAnimations({subtree:true}).filter(a=>a.playState==='running');
   const idle=[],stale=[],tracks=new Set();
   for(let id=0;id<200;id++){
     const prev=running();
     if(id%20===0){menu.selectedIndex=id/20;menu.dispatchEvent(new Event('change',{bubbles:true}))}
     document.querySelector('[data-pose="'+id+'"]').click();
     const active=running();
     if(!active.length)idle.push(id);
     const movement=active.filter(a=>a.effect.target.matches('.bear,.pawLeft,.pawRight'));
     tracks.add(JSON.stringify(movement.map(a=>a.effect.getKeyframes().map(f=>[f.transform,f.translate,f.rotate,f.scale]))));
     if(prev.some(a=>a.playState==='running'))stale.push(id);
   }
   return {idle,stale,tracks:tracks.size};
 },art);
 console.log(width,'distinct transform sequences, excluding playback speed',playback.tracks);
 assert.equal(playback.tracks,variants,'duplicate body and paw animation');
 assert.deepEqual(playback.idle,[],'poses with no motion');
 assert.deepEqual(playback.stale,[],'previous animation still playing after switch');
 assert.deepEqual(errors,[]);
 console.log('PASS',width,'all 200 controls, still images, movement and interruption');
 await p.close();
}

(async()=>{
 if(out)fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try{await Promise.all([320,1323].map(w=>verify(browser,w)))}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
