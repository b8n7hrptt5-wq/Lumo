const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
   const p=await browser.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(String(e)));
   await p.setContent('<section class="checkIn audioArrival"><button id="arrivalCaption"></button><button id="arrivalKeys"></button><button id="arrivalMic"></button><button id="retrySpeech" hidden></button><div id="arrivalPanel"><button id="closeWords"></button><div class="firstWords"></div><div id="morning"></div></div></section>');
   await p.evaluate(()=>{
     Object.assign(window,{$:q=>document.querySelector(q),Drawing:{reading:()=>false},safe:s=>s,day:()=>1,panel:{open:false},Exam:{visible:()=>false},st:{speakMorning:false,route:'start'},CloudVoice:{ready:()=>true},calls:[],notes:[],toast:s=>notes.push(s),host:async(k,r)=>{
       calls.push([k,r]);return ({aiStatus:{enabled:true,chat:100},micStart:true,micStop:'',aiCall:{reply:'这是语音回复。'}})[k];
     }});
   });
   for(const path of ['Web/guide.js','Web/dialogue.js','Web/tutor.js'])await p.addScriptTag({path});
   await p.evaluate(async()=>{
     await Tutor.init();Tutor.morning('test',false,{voice:true,spoken:true,prompt:'hi'});
     $('#arrivalKeys').click();$('#morning input').value='未发的草稿';$('#arrivalMic').click();
   });
   await p.waitForTimeout(120);
   await p.evaluate(()=>Tutor.heard({type:'final',text:'你在吗'}));
   await p.waitForTimeout(120);
   const v=await p.evaluate(()=>({calls,notes,mode:$('.checkIn').className,draft:$('#morning input').value,playing:Guide.playing()}));
   assert.deepEqual(errors,[]);assert.doesNotMatch(v.mode,/typing|showWords/);
   assert.equal(v.draft,'未发的草稿');
   const ai=v.calls.filter(([k])=>k==='aiCall');assert.equal(ai.length,1,JSON.stringify(v));
   assert.equal(JSON.parse(ai[0][1].content).input,'speech');
   assert.equal(JSON.parse(ai[0][1].content).question,'你在吗');
   assert.match(JSON.parse(ai[0][1].content).brief,/口述转写/);
   assert.equal(v.calls.find(([k])=>k==='speak')?.[1]?.text,'这是语音回复。',JSON.stringify(v));
   assert(await p.evaluate(()=>{Guide.receive({type:'error',id:Guide.playing()});return !$('#retrySpeech').hidden&&!$('.checkIn').matches('.typing,.showWords')}));
   console.log('PASS voice submits once, preserves draft, plays answer, exposes manual retry without keyboard');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
