'use strict';
// Transient tutor speech. The native bridge reports UTF-16 offsets for one
// utterance. Seeking or pausing retires its ID before another one can start.
const Guide=(()=>{
 let current=null,seq=0;
 const blocks=sid=>Array.from(document.getElementById('s-'+sid)?.querySelectorAll('.prose,.sub')||[])
   .filter(el=>!el.closest('.explanation,.explain'));
 function clear(s){
   s?.target?.classList.remove('explaining');
   s?.el?.remove();s?.owner?.el?.classList.remove('guided');
 }
 function end(stop=true){
   const s=current;if(!s)return;
   current=null;clear(s);globalThis.LumaMotion?.mood('speaking',false);
   if(stop)void host('stop').catch(()=>{});
   s.owner.soundEnded?.();s.owner.playState?.('');
 }
 function select(s){
   if(!s.el)return;
   const {index:i,steps}=s;
   const node=s.nodes[steps[i].paragraph-1];
   s.el.querySelector('output').textContent=(i+1)+' / '+steps.length;
   s.el.querySelector('.prior').disabled=i===0;
   s.el.querySelector('.next').disabled=i===steps.length-1;
   s.el.querySelector('.toggle').textContent=s.paused?'继续':'暂停';
   if(node!==s.target){
     s.target?.classList.remove('explaining');s.target=node;
     if(node?.isConnected){
       node.classList.add('explaining');
       const rect=node.getBoundingClientRect(),box=s.owner.el.getBoundingClientRect();
       if(rect.top<box.bottom+15||rect.bottom>innerHeight-55){
         page.scrollTop+=rect.top-Math.min(innerHeight*.4,box.bottom+26);
       }
     }
   }
 }
 async function play(s){
   if(current!==s)return;
   if(s.owner.el?.isConnected===false||Exam.visible()){end();return;}
   if(!CloudVoice.ready()){
     end();s.owner.speechFailed?.();toast('语音未开启，可以直接看文字。');return;
   }
   globalThis.LumaMotion?.mood('speaking',false);
   s.owner.soundEnded?.();s.owner.playState?.('准备讲解…');
   s.id='guide-'+(++seq);s.offset=-1;s.paused=false;
   s.starts=[];let text='';
   for(const part of s.steps.slice(s.index)){
     if(text)text+='\n\n';
     s.starts.push(text.length);text+=part.text;
   }
   s.base=s.index;s.text=text;
   select(s);
   const id=s.id;
   try{await host('speak',{teacher:true,readID:id,text});}
   catch(e){if(current===s&&s.id===id){end();s.owner.speechFailed?.();toast(String(e.message||e));}}
 }
 function toggle(){
   const s=current;if(!s)return;
   if(s.paused){void play(s);return;}
   globalThis.LumaMotion?.mood('speaking',false);
   s.owner.soundEnded?.();s.owner.playState?.('已暂停');s.id=null;s.paused=true;select(s);s.owner.idle?.();void host('stop').catch(()=>{});
 }
 function start(owner,result){
   end();owner.busyVoice?.();
   const detailed=Array.isArray(result.steps)&&result.steps.length>0;
   const steps=detailed?result.steps:[{text:result.reply}];
   const s=current={owner,steps,nodes:owner.sid?blocks(owner.sid):[],index:0};
   if(detailed){
     const el=s.el=document.createElement('div');el.className='guideBar';
     el.innerHTML='<button class="prior" aria-label="讲解上一步">‹</button><output></output><button class="next" aria-label="讲解下一步">›</button><button class="toggle link">暂停</button><button class="dismiss">结束讲解</button>';
     owner.el.classList.add('guided');owner.el.querySelector('header').after(el);
     const go=d=>{
       if(current!==s||s.index+d<0||s.index+d>=steps.length)return;
       s.index+=d;
       if(s.paused)select(s);else void play(s);
     };
     el.querySelector('.prior').onclick=()=>go(-1);
     el.querySelector('.next').onclick=()=>go(1);
     el.querySelector('.toggle').onclick=toggle;
     el.querySelector('.dismiss').onclick=()=>end();
   }
   return play(s);
 }
 function receive(v){
   const s=current;if(!s||!s.id||v.id!==s.id)return;
   if(v.type==='progress'){
     if(!Number.isInteger(v.offset)||v.offset<=s.offset||v.offset>=s.text.length)return;
     const length=Number.isInteger(v.length)&&v.length>0?v.length:s.text.length-v.offset;
     s.owner.spoken?.(s.text.slice(v.offset,v.offset+length));
     if(s.offset===-1){globalThis.LumaMotion?.mood('speaking',true);s.owner.playState?.('空格提问');}
     s.offset=v.offset;
     let i=s.index;
     while(i+1<s.steps.length&&v.offset>=s.starts[i+1-s.base])i++;
     if(i!==s.index){s.index=i;select(s);}
     return;
   }
   if(!['error','stopped','finished'].includes(v.type))return;
   end(false);
   if(v.type==='finished')s.owner.finished?.();
   if(v.type==='error'){
     s.owner.speechFailed?.();toast(v.message||'朗读中断，可以查看文字回答。');
   }
 }
 return {start,end,receive,toggle,blocks,active:()=>!!current,playing:()=>current?.id};
})();
