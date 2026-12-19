'use strict';
const Vaults=(()=>{
 let index,working=false;
 const title=()=>index?.entries?.find(v=>v.id===index.active)?.name||'我的课程';
 const personal=()=>index?.personal===true&&index?.active==='main';
 function init(data){index=data;}
 function display(edit=null,note=''){
   if(working||!index||Exam.visible())return;
   const rows=index.entries.map((v,i)=>{
     const current=index.active===v.id;
     return '<li><button class="vaultChoice" data-open="'+i+'" '+(current?'disabled':'')+'>'+icon('book')+
       '<span>'+safe(v.name)+'</span><small>'+(current?'当前':'打开　›')+'</small></button>'+
       '<button class="link" data-edit="'+i+'" aria-label="重命名 '+safe(v.name)+'">改名</button>'+
       (v.id==='main'&&index.protectedMain?'':'<button class="link vaultRemove" data-remove="'+i+'" aria-label="删除课程库 '+safe(v.name)+'">删除</button>')+'</li>';
   }).join('');
   show('<h2>课程库</h2><p class="dim">每个库单独保存课程、课表、笔迹和练习。下次打开会回到当前库。</p>'+
     '<ul class="vaultList">'+rows+'</ul><form id="vaultForm"><label for="vaultName">'+(edit?'更改名称':'新建空白课程库')+'</label>'+
     '<div><input id="vaultName" required autocomplete="off" placeholder="课程库名称" aria-describedby="vaultInfo" value="'+safe(edit?.name||'')+'">'+
     '<button class="primary">'+(edit?'保存':'新建')+'</button>'+(edit?'<button type="button" id="cancelRename">取消</button>':'')+'</div>'+
     '<small>新建后仍留在当前库。准备好时再点「打开」。</small></form>'+
     '<p class="bad" role="status" id="vaultInfo">'+safe(note)+'</p>');
   panel.classList.add('vaultPanel');
   const form=$('#vaultForm'),input=$('#vaultName'),info=$('#vaultInfo');
   if(edit){input.select();$('#cancelRename').onclick=()=>display();}
   panel.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>display(index.entries[+b.dataset.edit]));
   panel.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>switchTo(index.entries[+b.dataset.open],info));
   panel.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>switchTo(index.entries[+b.dataset.remove],info,true));
   form.onsubmit=async e=>{
     e.preventDefault();if(working)return;
     if(!input.value.trim()){info.textContent='请先填写课程库名称。';input.focus();return;}
     working=true;form.inert=true;
     try{
       const result=await host('vaultName',{name:input.value.trim(),...(edit?{id:edit.id}:{})});
       index=result.index;working=false;
       if(panel.open&&form.isConnected)display(null,edit?'名称已更新。':'已新建，仍在「'+title()+'」。');
     }catch(e){info.textContent=String(e.message||e);}
     finally{working=false;form.inert=false;}
   };
 }
 async function switchTo(target,info,remove=false){
   if(working||!target||(!remove&&target.id===index.active))return;
   if(Exam.visible()||st.exams?.attempts?.some(a=>a?.status==='running')){
     info.textContent='请先暂停或交卷。';return;
   }
   const draft=Drafts.status();
   if(draft?.running||draft?.phase==='checking'||draft?.phase==='saving'){
     info.textContent='请等讲义保存完成，或先停止生成。';return;
   }
   const warning=window.prepareDraftExit?.();
   if(warning){info.textContent=warning+' 请先保存或清除暂存，再切换。';return;}
   working=true;
   panel.inert=true;info.textContent='正在保存当前位置…';
   try{
     Today.cancelPending();
     await window.flush();
     if(remove){
       const current=target.id===index.active;
       const data=await host('vaultDelete',{id:target.id});
       if(!data||!current){
         working=false;panel.inert=false;info.textContent='';
         if(data){index=data;if(panel.open)display(null,'已移到废纸篓。');}
         return;
       }
     }else await host('vaultSwitch',{id:target.id});
     location.reload();
   }catch(e){working=false;panel.inert=false;info.textContent=(remove?'':'未切换。')+String(e.message||e);}
 }
 return {init,title,personal,display};
})();
