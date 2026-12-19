'use strict';
// Separate, optional practice. Never put a generated item in the course or its review history.
const Variant=(()=>{
 const normal=s=>s.normalize('NFKC').replace(/[\s，。！？、,?]/g,'').toLowerCase();
 const clean=s=>typeof s==='string'&&normal(s)&&s.length<=500&&!/[<>]script|正确答案[：:]|【解析】/i.test(s);
 const cache=new WeakMap();
 function source(b,q){
   if(q.flagged||q.kind==='written'||q.material||!q.options?.[q.key]||!q.reason)return;
   const section=b.sections.find(s=>s.id===q.section);
   if(!section?.body?.length)return;
   return {source:q.stem,options:q.options,basis:(q.options[q.key]+'。'+q.reason+' '+(q.detail||'')).slice(0,1400),
     context:(b.subject+' · '+section.title+'\n'+section.body.join('\n')).slice(0,1600)};
 }
 async function generate(input,ask,live){
   const item=await ask('variant',input);
   if(!live()||!clean(item?.stem)||normal(item.stem)===normal(input.source)||
      !Array.isArray(item.options)||item.options.length!==4||!item.options.every(clean)||
      new Set(item.options.map(normal)).size!==4||!/^[A-D]$/.test(item.key))return;
   // Rotate the options. The verifier receives neither the proposed key nor its reasoning.
   const choices=item.options.slice(1).concat(item.options[0]);
   const check=await ask('verifyVariant',{...input,stem:item.stem,choices});
   const key='ABCD'.indexOf(item.key);
   if(check?.valid!==true||check.key!=='ABCD'[(key+3)%4]||!clean(check.reason))return;
   return {stem:item.stem,options:choices,key:(key+3)%4,reason:check.reason};
 }
 function present(node,item,slot){
   if(!item){node.textContent='这次没有可用的变式，按原题复习即可。';return;}
   node.innerHTML='<small>AI 变式 · 同一考点，不计分</small><h4>'+safe(item.stem)+'</h4>'+
     item.options.map((s,i)=>'<label><input type="radio" name="variation" value="'+i+'"><span>'+letter(i)+'　'+safe(s)+'</span></label>').join('')+
     '<button type="button" class="link">核对变式</button><p role="status"></p>';
   const out=node.querySelector('p'),button=node.querySelector('button');
   const reveal=()=>{
     for(const el of node.querySelectorAll('input'))el.disabled=true;
     button.hidden=true;
     out.textContent=(slot.pick===item.key?'答对了。':'参考答案 '+letter(item.key)+'。')+item.reason;
   };
   for(const el of node.querySelectorAll('input')){
     el.checked=slot.pick===+el.value;
     el.onchange=()=>{slot.pick=+el.value;out.textContent='';};
   }
   button.onclick=()=>{
     if(slot.pick==null){out.textContent='先选一项，或直接继续学习。';return;}
     slot.checked=true;reveal();
     if(slot.pick===item.key)globalThis.LumaMotion?.celebrate?.(node.querySelector('small'));
   };
   if(slot.checked)reveal();
 }
 function prepare(b,session){
   if(st.autoVariant===false||!Tutor.enabled('chat'))return;
   const eligible=session.qs.filter(q=>source(b,q));
   const weak=q=>Core.difficult(q,session.rec.answers[q.id])||session.rec.reviews?.[q.id]?.correct===false;
   const q=eligible.find(weak)||eligible[0];
   if(!q)return;
   const node=document.createElement('section');
   node.className='variantPractice';node.hidden=true;node.setAttribute('aria-live','polite');
   $('#panel .bad').before(node);
   const live=()=>node.isConnected&&panel.open&&day()===session.day&&st.autoVariant!==false&&Tutor.enabled('chat');
   const key=session.key+'/'+q.id;
   if(!cache.has(b))cache.set(b,new Map());
   const slots=cache.get(b);
   for(const k of slots.keys())if(!k.startsWith(session.day+'/'))slots.delete(k);
   if(!slots.has(key))slots.set(key,{result:generate(source(b,q),Tutor.ask,live).catch(()=>null)});
   const slot=slots.get(key);
   node.textContent='正在核验第 '+(session.qs.indexOf(q)+1)+' 题的变式，可以先继续学习。';
   const link=document.createElement('button');
   link.type='button';link.className='link variantJump';link.hidden=true;link.textContent='练一道变式 ↓';
   link.onclick=()=>{node.scrollIntoView({block:'center'});node.querySelector('input')?.focus({preventScroll:true});};
   $('#panel .retry').before(link);
   session.showVariant=()=>{node.hidden=false;link.hidden=!node.querySelector('input');};
   slot.result.then(item=>{
     if(!live())return;
     present(node,item,slot);link.hidden=node.hidden||!item;
   });
 }
 return {prepare,generate,source};
})();
if(typeof module!=='undefined')module.exports=Variant;
